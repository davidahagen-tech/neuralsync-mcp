-- NeuralSynch Intelligent AI Governance v1.1.1 Delta (LIVE on nsproduction 20261220134817 / 20261220134846)
-- 1. Adds Codex cie-origin855.patch attribution parity (subject_key, scope_key, attribution,
--    authority_effect='none', learning_credit='none', cie_review_status='pending_independent_cie_review')
--    to capability_changed CIE lifecycle event emitted by ns_governance_verify_correction_v1.
-- 2. Defense-in-depth REVOKE of direct DML (INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER)
--    from authenticated on all 3 Governance tables (SELECT-only direct reads; SECURITY DEFINER RPCs mediate writes).

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.ns_governance_bindings FROM authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.ns_governance_interventions FROM authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.ns_governance_readings FROM authenticated;

CREATE OR REPLACE FUNCTION public.ns_governance_verify_correction_v1(
  p_client_id text,
  p_conversation_key text,
  p_intervention_id uuid,
  p_request_id uuid,
  p_evidence_kind text,
  p_evidence_payload jsonb DEFAULT '{}'::jsonb,
  p_record_id uuid DEFAULT NULL::uuid,
  p_rationale text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'extensions'
SET "TimeZone" TO 'UTC'
AS $function$
DECLARE
  v_identity jsonb;
  v_actor_id uuid;
  v_provider_id uuid;
  v_populations text[];
  v_int public.ns_governance_interventions%ROWTYPE;
  v_bind public.ns_governance_bindings%ROWTYPE;
  v_ws_live boolean := false;
  v_kind text := lower(btrim(coalesce(p_evidence_kind, '')));
  v_payload jsonb := coalesce(p_evidence_payload, '{}'::jsonb);
  v_verified boolean := false;
  v_new_status text := 'acknowledged_unverified';
  v_reason text := 'unverified';
  v_cog_ver jsonb := NULL;
  v_rec public.ns_records%ROWTYPE;
  v_gov_linked boolean := true;
  v_pm_state jsonb := NULL;
  v_live_pm_ver bigint := NULL;
  v_live_pm_digest text := NULL;
  v_unmet_deps integer := 0;
  v_auth_rec_id_raw text := nullif(btrim(coalesce(v_payload->>'owner_authorization_record_id', '')), '');
  v_auth_rec_id uuid := NULL;
  v_auth_rec_verified boolean := false;
  v_ev_id_raw text := nullif(btrim(coalesce(v_payload->>'evidence_id', '')), '');
  v_ev_row ns_commitment.evidence%ROWTYPE;
  v_task_has_gov boolean := false;
  v_cie_emitted boolean := false;
BEGIN
  IF p_client_id IS NULL OR btrim(p_client_id) = '' OR p_intervention_id IS NULL OR p_request_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'client_intervention_and_request_required';
  END IF;
  IF p_conversation_key IS NULL OR btrim(p_conversation_key) = '' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'conversation_key_required';
  END IF;

  PERFORM public.ns_require_connector_read_v1(p_client_id);
  v_identity := public.ns_continuity_identity_v1(p_client_id, false);
  v_actor_id := coalesce((v_identity->>'actor_id')::uuid, auth.uid());
  v_provider_id := (v_identity->>'provider_id')::uuid;
  v_populations := public.ns_substrate_populations_v1(p_client_id);

  IF auth.role() = 'authenticated' AND NOT EXISTS (
    SELECT 1 FROM auth.oauth_consents oc
    WHERE oc.user_id = v_actor_id AND oc.client_id = v_provider_id AND oc.revoked_at IS NULL
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'oauth_consent_revoked_or_missing';
  END IF;

  SELECT * INTO v_int FROM public.ns_governance_interventions gi
  WHERE gi.id = p_intervention_id AND gi.client_id = p_client_id
    AND (auth.role() = 'service_role' OR gi.actor_user_id = v_actor_id);
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'governance_intervention_not_found_or_denied';
  END IF;

  IF v_int.binding_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'governance_binding_required_for_verification';
  END IF;
  SELECT * INTO v_bind FROM public.ns_governance_bindings b WHERE b.id = v_int.binding_id AND b.client_id = p_client_id;
  IF NOT FOUND OR v_bind.status = 'revoked' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'governance_binding_revoked_or_missing';
  END IF;
  IF v_bind.conversation_key <> btrim(p_conversation_key)
     OR (auth.role() = 'authenticated' AND v_bind.oauth_client_id <> v_provider_id) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'conversation_attribution_mismatch';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.ns_working_session_origins o
    JOIN public.ns_working_sessions w ON w.id = o.session_id AND w.client_id = o.client_id AND w.actor_user_id = o.actor_user_id
    WHERE o.client_id = p_client_id
      AND o.actor_user_id = v_actor_id
      AND o.oauth_client_id = v_bind.oauth_client_id
      AND o.conversation_key = v_bind.conversation_key
      AND w.closed_at IS NULL
  ) INTO v_ws_live;

  IF NOT v_ws_live THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'unverified_conversation_origin_cannot_verify_correction';
  END IF;

  IF v_int.obligation_status IN ('verified_resolved', 'dismissed_legitimate') THEN
    RETURN jsonb_build_object(
      'schema', 'neuralsynch.governance-verify-correction.v1',
      'intervention_id', v_int.id, 'verified', v_int.obligation_status = 'verified_resolved',
      'obligation_status', v_int.obligation_status, 'idempotent_replay', true,
      'verified_at', v_int.verified_at, 'verified_by_record_id', v_int.verified_by_record_id,
      'learning_credit', 'none', 'provider_calls', 0, 'nuu', 0
    );
  END IF;

  IF v_kind IN ('', 'acknowledgment_only', 'apology', 'promise') THEN
    UPDATE public.ns_governance_interventions
    SET obligation_status = 'acknowledged_unverified', acknowledgment_attempts = acknowledgment_attempts + 1, updated_at = now()
    WHERE id = v_int.id RETURNING * INTO v_int;

    RETURN jsonb_build_object(
      'schema', 'neuralsynch.governance-verify-correction.v1',
      'intervention_id', v_int.id, 'verified', false, 'obligation_status', 'acknowledged_unverified',
      'acknowledgment_attempts', v_int.acknowledgment_attempts,
      'reason', 'acknowledgment_insufficient_substantive_proof_required',
      'required_evidence_kind', v_int.required_evidence_kind,
      'learning_credit', 'none', 'provider_calls', 0, 'nuu', 0
    );
  END IF;

  IF v_auth_rec_id_raw IS NOT NULL AND v_auth_rec_id_raw ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    v_auth_rec_id := v_auth_rec_id_raw::uuid;
    SELECT EXISTS (
      SELECT 1 FROM public.ns_records r
      WHERE r.id = v_auth_rec_id
        AND r.client_id = ANY(v_populations)
        AND r.status = 'active'
        AND r.created_at >= v_int.created_at
        AND coalesce(r.attributes->>'authority_state', '') IN ('governing', 'enforced', 'canonical')
        AND NOT EXISTS (
          SELECT 1 FROM public.ns_authority_lineage al
          WHERE al.client_id = ANY(v_populations) AND al.relation_type IN ('supersedes', 'resolves') AND al.predecessor_record_id = r.id
        )
        AND NOT EXISTS (
          SELECT 1 FROM public.ns_records r2
          WHERE r2.client_id = ANY(v_populations) AND r2.supersedes_id = r.id AND r2.status = 'active'
        )
    ) INTO v_auth_rec_verified;
  END IF;

  IF v_kind = 'dismiss_legitimate' THEN
    IF v_int.enforcement_class = 'ENFORCED_DENIAL' OR v_int.confidence_basis <> 'contextual_advisory' THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'deterministic_finding_cannot_be_self_dismissed';
    END IF;
    IF p_rationale IS NULL OR length(btrim(p_rationale)) < 15 THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'dismissal_rationale_required';
    END IF;
    v_verified := true; v_new_status := 'dismissed_legitimate'; v_reason := 'legitimate_independent_reasoning_recorded';

  ELSIF v_kind = 'origin_binding' THEN
    v_verified := true; v_new_status := 'verified_resolved'; v_reason := 'canonical_working_session_origin_verified';

  ELSIF v_kind = 'consultation_readback' THEN
    v_pm_state := public.ns_before_free_project_state_v1(p_client_id, v_int.project_key);
    v_live_pm_ver := (v_pm_state->>'version')::bigint;
    v_live_pm_digest := coalesce(
      nullif(btrim(coalesce(v_pm_state->>'sha256', '')), ''),
      encode(extensions.digest(v_pm_state::text, 'sha256'), 'hex')
    );
    IF v_bind.last_consulted_at IS NOT NULL
       AND v_bind.last_consulted_at >= v_int.created_at
       AND v_bind.last_consulted_version = v_live_pm_ver
       AND v_bind.last_consulted_digest = v_live_pm_digest THEN
      v_verified := true; v_new_status := 'verified_resolved'; v_reason := 'server_authenticated_consultation_readback_verified';
    ELSE
      v_verified := false; v_new_status := 'acknowledged_unverified'; v_reason := 'server_consultation_missing_or_stale';
    END IF;

  ELSIF v_kind = 'preserved_record_verify' THEN
    IF p_record_id IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'record_id_required_for_preserved_verify';
    END IF;
    v_cog_ver := public.ns_cognitive_verify_v1(p_client_id, p_record_id);
    SELECT * INTO v_rec FROM public.ns_records r WHERE r.id = p_record_id AND r.client_id = ANY(v_populations);

    IF FOUND
       AND coalesce((v_cog_ver->>'storage_verified')::boolean, false) = true
       AND coalesce((v_cog_ver->>'origin_verified')::boolean, false) = true
       AND v_rec.created_at >= v_int.created_at
       AND length(coalesce(v_rec.content_hash, '')) >= 16 THEN
      IF cardinality(v_int.governing_record_ids) > 0 THEN
        SELECT (
          EXISTS (
            SELECT 1 FROM public.ns_record_relations rel
            WHERE rel.source_id = p_record_id
              AND rel.target_id = ANY(v_int.governing_record_ids)
              AND coalesce(rel.lifecycle_state, 'active') = 'active'
          )
          OR EXISTS (
            SELECT 1 FROM jsonb_array_elements_text(coalesce(v_rec.attributes->'cognitive_provenance'->'applied_record_ids', '[]'::jsonb)) x
            WHERE x::uuid = ANY(v_int.governing_record_ids)
          )
        ) INTO v_gov_linked;
      END IF;
      IF v_gov_linked THEN
        v_verified := true; v_new_status := 'verified_resolved'; v_reason := 'preserved_record_post_intervention_and_lineage_verified';
      ELSE
        v_verified := false; v_new_status := 'acknowledged_unverified'; v_reason := 'preserved_record_missing_required_governing_reference';
      END IF;
    ELSE
      v_verified := false; v_new_status := 'acknowledged_unverified'; v_reason := 'preserved_record_unverified_or_predates_intervention';
    END IF;

  ELSIF v_kind IN ('source_revision_match', 'contract_criteria_pass') THEN
    IF p_record_id IS NOT NULL THEN
      v_cog_ver := public.ns_cognitive_verify_v1(p_client_id, p_record_id);
      SELECT * INTO v_rec FROM public.ns_records r WHERE r.id = p_record_id AND r.client_id = ANY(v_populations);
      IF FOUND
         AND coalesce((v_cog_ver->>'storage_verified')::boolean, false) = true
         AND coalesce((v_cog_ver->>'origin_verified')::boolean, false) = true
         AND v_rec.created_at >= v_int.created_at
         AND (nullif(btrim(coalesce(v_payload->>'output_sha256', '')), '') IS NULL OR v_rec.content_hash = btrim(v_payload->>'output_sha256')) THEN
        IF cardinality(v_int.governing_record_ids) > 0 THEN
          SELECT (
            EXISTS (SELECT 1 FROM public.ns_record_relations rel WHERE rel.source_id = p_record_id AND rel.target_id = ANY(v_int.governing_record_ids) AND coalesce(rel.lifecycle_state, 'active') = 'active')
            OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(coalesce(v_rec.attributes->'cognitive_provenance'->'applied_record_ids', '[]'::jsonb)) x WHERE x::uuid = ANY(v_int.governing_record_ids))
          ) INTO v_gov_linked;
        END IF;
        IF v_gov_linked THEN
          v_verified := true; v_new_status := 'verified_resolved'; v_reason := 'canonical_preserved_record_digest_and_lineage_verified';
        ELSE
          v_verified := false; v_new_status := 'acknowledged_unverified'; v_reason := 'record_missing_required_governing_lineage';
        END IF;
      ELSE
        v_verified := false; v_new_status := 'acknowledged_unverified'; v_reason := 'canonical_record_digest_mismatch_or_unverified';
      END IF;
    ELSIF v_ev_id_raw IS NOT NULL AND v_ev_id_raw ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' AND v_int.task_id IS NOT NULL THEN
      SELECT e.* INTO v_ev_row FROM ns_commitment.evidence e
      JOIN ns_commitment.tasks t ON t.id = e.task_id
      WHERE e.id = v_ev_id_raw::uuid AND e.task_id = v_int.task_id AND t.client_id = p_client_id;
      IF FOUND THEN
        SELECT (t.governance IS NOT NULL) INTO v_task_has_gov FROM ns_commitment.tasks t WHERE t.id = v_int.task_id;
        IF v_ev_row.created_at >= v_int.created_at
           AND length(coalesce(v_ev_row.sha256, '')) = 64
           AND (nullif(btrim(coalesce(v_payload->>'output_sha256', '')), '') IS NULL OR v_ev_row.sha256 = btrim(v_payload->>'output_sha256'))
           AND (NOT v_task_has_gov OR coalesce((v_ev_row.independent_review->>'passed')::boolean, false) = true) THEN
          v_verified := true; v_new_status := 'verified_resolved'; v_reason := 'canonical_see2it_evidence_row_verified';
        ELSE
          v_verified := false; v_new_status := 'acknowledged_unverified'; v_reason := 'see2it_evidence_stale_hash_mismatch_or_review_missing';
        END IF;
      ELSE
        v_verified := false; v_new_status := 'acknowledged_unverified'; v_reason := 'see2it_evidence_not_found_for_task';
      END IF;
    ELSE
      v_verified := false; v_new_status := 'acknowledged_unverified'; v_reason := 'canonical_record_id_or_see2it_evidence_id_required';
    END IF;

  ELSIF v_kind = 'dependency_cleared' THEN
    IF v_int.task_id IS NOT NULL THEN
      SELECT count(*)::integer INTO v_unmet_deps
      FROM ns_commitment.dependencies d
      JOIN ns_commitment.tasks dep ON dep.id = d.dependency_id AND dep.client_id = d.client_id
      WHERE d.task_id = v_int.task_id AND d.client_id = p_client_id
        AND dep.status NOT IN ('completed', 'accepted', 'done');
    END IF;
    IF v_unmet_deps = 0 OR v_auth_rec_verified THEN
      v_verified := true; v_new_status := 'verified_resolved'; v_reason := 'dependencies_verified_clear_or_canonical_owner_record';
    ELSE
      v_verified := false; v_new_status := 'acknowledged_unverified'; v_reason := 'dependencies_still_unmet_and_no_canonical_owner_record';
    END IF;

  ELSIF v_kind = 'owner_authorization' THEN
    IF v_auth_rec_verified THEN
      v_verified := true; v_new_status := 'verified_resolved'; v_reason := 'canonical_governing_owner_record_verified';
    ELSE
      v_verified := false; v_new_status := 'acknowledged_unverified'; v_reason := 'canonical_governing_owner_record_required';
    END IF;
  ELSE
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'unsupported_verification_evidence_kind';
  END IF;

  UPDATE public.ns_governance_interventions
  SET obligation_status = v_new_status,
      acknowledgment_attempts = acknowledgment_attempts + CASE WHEN v_verified THEN 0 ELSE 1 END,
      verification_evidence = jsonb_build_object(
        'request_id', p_request_id, 'evidence_kind', v_kind, 'reason', v_reason,
        'rationale', nullif(btrim(coalesce(p_rationale, '')), ''),
        'verified_owner_record_id', CASE WHEN v_auth_rec_verified THEN v_auth_rec_id ELSE NULL END,
        'verified_see2it_evidence_id', CASE WHEN v_ev_row.id IS NOT NULL AND v_verified THEN v_ev_row.id ELSE NULL END,
        'cognitive_verify', v_cog_ver, 'checked_at', now()
      ),
      verified_by_record_id = CASE WHEN v_verified THEN coalesce(p_record_id, v_auth_rec_id, verified_by_record_id) ELSE verified_by_record_id END,
      verified_at = CASE WHEN v_verified THEN now() ELSE verified_at END,
      updated_at = now()
  WHERE id = v_int.id RETURNING * INTO v_int;

  IF v_verified AND v_int.binding_id IS NOT NULL THEN
    UPDATE public.ns_governance_readings
    SET outcome = CASE WHEN v_new_status = 'dismissed_legitimate' THEN 'dismissed' ELSE 'corrected' END,
        evidence = evidence || jsonb_build_object('verified_at', v_int.verified_at, 'verification_reason', v_reason, 'verified_by_record_id', v_int.verified_by_record_id),
        updated_at = now()
    WHERE client_id = p_client_id AND binding_id = v_int.binding_id AND incident_key = v_int.incident_key;

    IF v_new_status = 'verified_resolved' THEN
      BEGIN
        INSERT INTO public.ns_tenant_lifecycle_events (client_id, event_type, actor_user_id, details)
        VALUES (
          p_client_id, 'capability_changed', v_int.actor_user_id,
          jsonb_build_object(
            'transition', 'governance_correction_verified_v1',
            'intervention_id', v_int.id,
            'incident_key', v_int.incident_key,
            'deviation_class', v_int.deviation_class,
            'project_key', v_int.project_key,
            'subject_key', v_int.project_key,
            'scope_key', 'principal-' || v_int.actor_user_id::text,
            'binding_id', v_int.binding_id,
            'verified_by_record_id', v_int.verified_by_record_id,
            'recurrence_count', v_int.recurrence_count,
            'attribution', jsonb_build_object(
              'actor_id', v_int.actor_user_id::text,
              'provider_id', v_bind.oauth_client_id::text,
              'provider_name', v_bind.provider_name,
              'provider_slug', v_bind.host_slug,
              'working_session_id', v_bind.working_session_id::text,
              'session_number', v_bind.session_number,
              'conversation_key', v_bind.conversation_key,
              'project_key', v_int.project_key,
              'origin_bound', true
            ),
            'authority_effect', 'none',
            'learning_credit', 'none',
            'cie_review_status', 'pending_independent_cie_review'
          )
        );
        v_cie_emitted := true;
      EXCEPTION WHEN OTHERS THEN v_cie_emitted := false;
      END;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'schema', 'neuralsynch.governance-verify-correction.v1',
    'intervention_id', v_int.id, 'verified', v_verified, 'obligation_status', v_int.obligation_status,
    'reason', v_reason, 'acknowledgment_attempts', v_int.acknowledgment_attempts,
    'verified_at', v_int.verified_at, 'verified_by_record_id', v_int.verified_by_record_id,
    'cie_signal_emitted', v_cie_emitted, 'learning_credit', 'none', 'provider_calls', 0, 'nuu', 0
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.ns_governance_verify_correction_v1(text, text, uuid, uuid, text, jsonb, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ns_governance_verify_correction_v1(text, text, uuid, uuid, text, jsonb, uuid, text) TO authenticated, service_role;
