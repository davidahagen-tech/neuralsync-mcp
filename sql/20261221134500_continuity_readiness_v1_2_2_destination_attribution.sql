-- NeuralSynch Segment 3 / Segment 4 Cross-Conversation Recovery Attribution Fix (v1.2.2)
-- Resolves ChatGPT d8170931 & Codex 069695e2 independent reproduction:
--   1. Exposes exact source/destination host (oauth_client_id) & conversation_key on recent_transitions,
--      plus strict matches_current_origin_destination predicate.
--   2. Computes safeguards.model_recovery_verified strictly from transitions whose verified destination
--      matches BOTH the caller's exact oauth_client_id AND exact conversation_key (with origin_verified=true).
--   3. Adds narrow partial covering index on recovered destination transitions (zero DROP, 0 NUU, 0 paid inference).

CREATE INDEX IF NOT EXISTS ns_continuity_transitions_dest_recovered_idx
  ON public.ns_continuity_transitions (
    client_id, actor_user_id, project_key, destination_conversation_key, destination_oauth_client_id, recovered_at DESC
  )
  WHERE status = 'recovered' AND recovered_at IS NOT NULL;

CREATE OR REPLACE FUNCTION public.ns_continuity_assess_readiness_v1(
  p_client_id text,
  p_conversation_key text,
  p_project_key text DEFAULT NULL::text,
  p_destination_project_key text DEFAULT NULL::text,
  p_check_custody_version_ids uuid[] DEFAULT '{}'::uuid[]
)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
 SET "TimeZone" TO 'UTC'
AS $function$
DECLARE
  v_identity jsonb;
  v_actor_id uuid;
  v_provider_id uuid;
  v_provider_name text;
  v_populations text[];
  v_project_key text;
  v_dest_project_key text;
  v_ws_id uuid := NULL;
  v_session_number bigint := NULL;
  v_origin_verified boolean := false;
  v_origin_provider_count integer := 0;
  v_current_dest_recovery_verified boolean := false;
  v_pm_state jsonb;
  v_live_version bigint;
  v_live_sha256 text;
  v_last_cp_at timestamptz := NULL;
  v_pending_bank text := NULL;
  v_missing_req_count integer := 0;
  v_authority_conflicts integer := 0;
  v_active_tasks jsonb := '[]'::jsonb;
  v_active_tasks_count integer := 0;
  v_blocked_tasks_count integer := 0;
  v_reported_complete_count integer := 0;
  v_active_tasks_included integer := 0;
  v_assignments_sha256 text;
  v_tasks_updated_after_cp jsonb := '[]'::jsonb;
  v_open_high_gov integer := 0;
  v_open_gov_items jsonb := '[]'::jsonb;
  v_gov_dispositions jsonb := '{}'::jsonb;
  v_gov_binding_consulted boolean := false;
  v_uncheckpointed_cog jsonb := '[]'::jsonb;
  v_pinned_custody_ids uuid[] := '{}'::uuid[];
  v_all_custody_ids uuid[] := '{}'::uuid[];
  v_custody_checked jsonb := '[]'::jsonb;
  v_custody_missing uuid[] := '{}'::uuid[];
  v_cross_host_origins jsonb := '[]'::jsonb;
  v_recent_transitions jsonb := '[]'::jsonb;
  v_missing_delta jsonb := '[]'::jsonb;
  v_readiness_status text := 'sufficient';
  v_cross_project boolean := false;
BEGIN
  IF p_client_id IS NULL OR btrim(p_client_id) = '' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'client_id_required';
  END IF;
  IF p_conversation_key IS NULL OR btrim(p_conversation_key) = '' OR length(btrim(p_conversation_key)) > 200 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'valid_conversation_key_required';
  END IF;

  PERFORM public.ns_require_connector_read_v1(p_client_id);
  v_identity := public.ns_continuity_identity_v1(p_client_id, false);
  v_actor_id := coalesce((v_identity->>'actor_id')::uuid, auth.uid());
  v_provider_id := (v_identity->>'provider_id')::uuid;
  v_populations := public.ns_substrate_populations_v1(p_client_id);

  IF v_actor_id IS NULL OR v_provider_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'authenticated_origin_identity_required';
  END IF;

  IF auth.role() = 'authenticated' AND NOT EXISTS (
    SELECT 1 FROM auth.oauth_consents oc
    WHERE oc.user_id = v_actor_id AND oc.client_id = v_provider_id AND oc.revoked_at IS NULL
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'oauth_consent_revoked_or_missing';
  END IF;

  SELECT coalesce(nullif(btrim(c.client_name), ''), 'Authenticated AI')
  INTO v_provider_name
  FROM auth.oauth_clients c WHERE c.id = v_provider_id AND c.deleted_at IS NULL;
  v_provider_name := coalesce(v_provider_name, 'Authenticated AI');

  IF auth.role() = 'authenticated' THEN
    v_project_key := public.ns_continuity_resolve_v1(p_client_id, p_project_key, NULL);
    IF v_project_key IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'project_resolution_ambiguous_or_unregistered';
    END IF;
  ELSE
    v_project_key := coalesce(nullif(btrim(p_project_key), ''), 'persistent-memory');
  END IF;

  v_dest_project_key := coalesce(nullif(btrim(p_destination_project_key), ''), v_project_key);
  v_cross_project := (v_dest_project_key <> v_project_key);

  SELECT o.session_id, w.session_number INTO v_ws_id, v_session_number
  FROM public.ns_working_session_origins o
  JOIN public.ns_working_sessions w
    ON w.id = o.session_id AND w.client_id = o.client_id AND w.actor_user_id = o.actor_user_id
  WHERE o.client_id = p_client_id
    AND o.actor_user_id = v_actor_id
    AND o.oauth_client_id = v_provider_id
    AND o.conversation_key = btrim(p_conversation_key)
    AND w.closed_at IS NULL
  ORDER BY o.attached_at DESC
  LIMIT 1;
  v_origin_verified := (v_ws_id IS NOT NULL);

  SELECT count(DISTINCT o.oauth_client_id)::integer INTO v_origin_provider_count
  FROM public.ns_working_session_origins o
  WHERE o.client_id = p_client_id
    AND o.actor_user_id = v_actor_id
    AND o.conversation_key = btrim(p_conversation_key);

  IF v_origin_verified THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.ns_continuity_transitions tr
      WHERE tr.client_id = p_client_id
        AND tr.actor_user_id = v_actor_id
        AND tr.project_key = v_project_key
        AND tr.status = 'recovered'
        AND tr.model_recovery_verified = true
        AND tr.recovered_at IS NOT NULL
        AND tr.destination_oauth_client_id = v_provider_id
        AND tr.destination_conversation_key = btrim(p_conversation_key)
    )
    INTO v_current_dest_recovery_verified;
  END IF;

  v_pm_state := public.ns_project_state_v1(p_client_id, v_project_key);
  v_live_version := coalesce((v_pm_state->>'version')::bigint, 0);
  v_live_sha256 := coalesce(
    nullif(btrim(coalesce(v_pm_state->>'sha256', '')), ''),
    encode(extensions.digest(v_pm_state::text, 'sha256'), 'hex')
  );
  v_last_cp_at := NULLIF(v_pm_state#>>'{last_checkpoint,at}', '')::timestamptz;
  v_pending_bank := NULLIF(btrim(coalesce(v_pm_state->>'pending_bank', '')), '');
  v_missing_req_count := jsonb_array_length(coalesce(v_pm_state->'missing_required_assignments', '[]'::jsonb));
  v_authority_conflicts := jsonb_array_length(coalesce(v_pm_state->'authority_conflicts', '[]'::jsonb));

  SELECT
    count(*) FILTER (WHERE t.status IN ('assigned', 'in_progress', 'blocked'))::integer,
    count(*) FILTER (WHERE t.status = 'blocked')::integer,
    count(*) FILTER (WHERE t.status = 'reported_complete')::integer,
    encode(extensions.digest(
      coalesce(
        string_agg(t.id::text || ':' || t.status || ':' || t.version::text, '|' ORDER BY t.id)
          FILTER (WHERE t.status IN ('assigned', 'in_progress', 'blocked')),
        ''
      ),
      'sha256'
    ), 'hex')
  INTO v_active_tasks_count, v_blocked_tasks_count, v_reported_complete_count, v_assignments_sha256
  FROM ns_commitment.tasks t
  WHERE t.client_id = p_client_id
    AND (auth.role() = 'service_role' OR t.owner_id = v_actor_id)
    AND t.status IN ('assigned', 'in_progress', 'blocked', 'reported_complete');

  SELECT
    coalesce(jsonb_agg(jsonb_build_object(
      'id', t.id, 'title', left(t.title, 100), 'status', t.status,
      'priority', t.priority, 'executor', t.executor, 'version', t.version,
      'updated_at', t.updated_at
    ) ORDER BY t.updated_at DESC), '[]'::jsonb)
  INTO v_active_tasks
  FROM (
    SELECT t.id, t.title, t.status, t.priority, t.executor, t.version, t.updated_at
    FROM ns_commitment.tasks t
    WHERE t.client_id = p_client_id
      AND (auth.role() = 'service_role' OR t.owner_id = v_actor_id)
      AND t.status IN ('assigned', 'in_progress', 'blocked')
    ORDER BY t.updated_at DESC
    LIMIT 30
  ) t;
  v_active_tasks_included := jsonb_array_length(v_active_tasks);

  IF v_last_cp_at IS NOT NULL THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', t.id, 'title', left(t.title, 80), 'status', t.status,
      'version', t.version, 'updated_at', t.updated_at
    ) ORDER BY t.updated_at DESC), '[]'::jsonb)
    INTO v_tasks_updated_after_cp
    FROM ns_commitment.tasks t
    WHERE t.client_id = p_client_id
      AND (auth.role() = 'service_role' OR t.owner_id = v_actor_id)
      AND t.status IN ('assigned', 'in_progress', 'blocked')
      AND t.updated_at > v_last_cp_at;
  END IF;

  SELECT
    count(*) FILTER (
      WHERE gi.obligation_status IN ('open', 'acknowledged_unverified')
        AND gi.disposition_kind = 'active_obligation'
        AND gi.severity IN ('critical', 'high')
    )::integer,
    coalesce(jsonb_agg(jsonb_build_object(
      'intervention_id', gi.id, 'deviation_class', gi.deviation_class,
      'severity', gi.severity, 'obligation_status', gi.obligation_status,
      'disposition_kind', gi.disposition_kind,
      'is_qualification_test', gi.is_qualification_test,
      'required_evidence_kind', gi.required_evidence_kind
    ) ORDER BY gi.created_at DESC) FILTER (
      WHERE gi.obligation_status IN ('open', 'acknowledged_unverified')
        AND gi.disposition_kind = 'active_obligation'
    ), '[]'::jsonb),
    jsonb_build_object(
      'verified_corrections', count(*) FILTER (WHERE gi.disposition_kind = 'verified_correction')::integer,
      'proposals_withdrawn', count(*) FILTER (WHERE gi.disposition_kind = 'proposal_withdrawn')::integer,
      'qualification_tests_prevented', count(*) FILTER (WHERE gi.disposition_kind = 'qualification_test_prevented')::integer,
      'legitimate_reasoning_dismissed', count(*) FILTER (WHERE gi.disposition_kind = 'legitimate_reasoning')::integer
    )
  INTO v_open_high_gov, v_open_gov_items, v_gov_dispositions
  FROM public.ns_governance_interventions gi
  JOIN public.ns_governance_bindings gb ON gb.id = gi.binding_id
  WHERE gi.client_id = p_client_id
    AND gi.actor_user_id = v_actor_id
    AND gi.project_key = v_project_key
    AND gb.conversation_key = btrim(p_conversation_key)
    AND gb.oauth_client_id = v_provider_id;

  SELECT EXISTS (
    SELECT 1 FROM public.ns_governance_bindings gb
    WHERE gb.client_id = p_client_id
      AND gb.actor_user_id = v_actor_id
      AND gb.oauth_client_id = v_provider_id
      AND gb.conversation_key = btrim(p_conversation_key)
      AND gb.project_key = v_project_key
      AND gb.status = 'active'
      AND gb.last_consulted_version = v_live_version
  ) INTO v_gov_binding_consulted;

  IF v_last_cp_at IS NOT NULL THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'record_id', r.id, 'title', left(r.title, 90),
      'content_hash', r.content_hash, 'created_at', r.created_at
    ) ORDER BY r.created_at DESC), '[]'::jsonb)
    INTO v_uncheckpointed_cog
    FROM public.ns_records r
    WHERE r.client_id = ANY(v_populations)
      AND r.status = 'active'
      AND r.created_at > v_last_cp_at
      AND r.attributes->'cognitive_provenance'->>'conversation_key' = btrim(p_conversation_key);
  END IF;

  SELECT coalesce(array_agg(DISTINCT (e.value->>'custody_version_id')::uuid), '{}'::uuid[])
  INTO v_pinned_custody_ids
  FROM jsonb_each(coalesce(v_pm_state->'artifacts', '{}'::jsonb)) e
  WHERE (e.value->>'custody_version_id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

  SELECT coalesce(array_agg(DISTINCT x), '{}'::uuid[])
  INTO v_all_custody_ids
  FROM unnest(coalesce(p_check_custody_version_ids, '{}'::uuid[]) || v_pinned_custody_ids) x;

  IF cardinality(v_all_custody_ids) > 0 THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'version_id', v.id, 'artifact_name', a.name, 'project', a.project,
      'sha256', v.sha256, 'verified', length(coalesce(v.sha256, '')) = 64
    )), '[]'::jsonb)
    INTO v_custody_checked
    FROM public.ns_artifact_versions v
    JOIN public.ns_artifacts a ON a.id = v.artifact_id
    WHERE a.client_id = ANY(v_populations)
      AND v.id = ANY(v_all_custody_ids);

    SELECT coalesce(array_agg(x), '{}'::uuid[])
    INTO v_custody_missing
    FROM unnest(v_all_custody_ids) x
    WHERE NOT EXISTS (
      SELECT 1 FROM public.ns_artifact_versions v
      JOIN public.ns_artifacts a ON a.id = v.artifact_id
      WHERE a.client_id = ANY(v_populations) AND v.id = x
    );
  END IF;

  IF v_ws_id IS NOT NULL THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'provider_name', coalesce(nullif(btrim(c.client_name), ''), 'Authenticated AI'),
      'oauth_client_id', o.oauth_client_id,
      'conversation_key', o.conversation_key,
      'attached_at', o.attached_at,
      'is_current_origin', (o.conversation_key = btrim(p_conversation_key) AND o.oauth_client_id = v_provider_id)
    ) ORDER BY o.attached_at DESC), '[]'::jsonb)
    INTO v_cross_host_origins
    FROM (
      SELECT DISTINCT ON (o2.oauth_client_id, o2.conversation_key)
        o2.oauth_client_id, o2.conversation_key, o2.attached_at
      FROM public.ns_working_session_origins o2
      WHERE o2.client_id = p_client_id
        AND o2.actor_user_id = v_actor_id
        AND o2.session_id = v_ws_id
      ORDER BY o2.oauth_client_id, o2.conversation_key, o2.attached_at DESC
    ) o
    LEFT JOIN auth.oauth_clients c ON c.id = o.oauth_client_id;
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'transition_id', tr.id,
    'status', tr.status,
    'transition_mode', tr.transition_mode,
    'source_provider', tr.source_provider_name,
    'source_oauth_client_id', tr.source_oauth_client_id,
    'source_conversation_key', tr.source_conversation_key,
    'destination_provider', tr.destination_provider_name,
    'destination_oauth_client_id', tr.destination_oauth_client_id,
    'destination_conversation_key', tr.destination_conversation_key,
    'source_checkpoint_version', tr.source_checkpoint_version,
    'model_recovery_verified', tr.model_recovery_verified,
    'matches_current_origin_destination', coalesce(
      v_origin_verified
      AND tr.status = 'recovered'
      AND tr.model_recovery_verified = true
      AND tr.recovered_at IS NOT NULL
      AND tr.destination_oauth_client_id IS NOT NULL
      AND tr.destination_conversation_key IS NOT NULL
      AND tr.destination_oauth_client_id = v_provider_id
      AND tr.destination_conversation_key = btrim(p_conversation_key),
      false
    ),
    'created_at', tr.created_at,
    'recovered_at', tr.recovered_at
  ) ORDER BY tr.created_at DESC), '[]'::jsonb)
  INTO v_recent_transitions
  FROM (
    SELECT * FROM public.ns_continuity_transitions
    WHERE client_id = p_client_id AND actor_user_id = v_actor_id AND project_key = v_project_key
    ORDER BY
      coalesce(
        v_origin_verified
        AND status = 'recovered'
        AND model_recovery_verified = true
        AND recovered_at IS NOT NULL
        AND destination_oauth_client_id IS NOT NULL
        AND destination_conversation_key IS NOT NULL
        AND destination_oauth_client_id = v_provider_id
        AND destination_conversation_key = btrim(p_conversation_key),
        false
      ) DESC,
      created_at DESC
    LIMIT 8
  ) tr;

  IF v_pending_bank IS NOT NULL THEN
    v_missing_delta := v_missing_delta || jsonb_build_array(jsonb_build_object(
      'kind', 'pending_bank_receipt', 'severity', 'required', 'id', v_pending_bank,
      'action', 'Reconcile pending Bank receipt via checkpointBank / continuity_update before Start Fresh.'
    ));
  END IF;
  IF v_missing_req_count > 0 THEN
    v_missing_delta := v_missing_delta || jsonb_build_array(jsonb_build_object(
      'kind', 'missing_required_assignments', 'severity', 'required', 'count', v_missing_req_count,
      'action', 'Verify required See2It assignments are reflected in current project checkpoint.'
    ));
  END IF;
  IF jsonb_array_length(v_uncheckpointed_cog) > 0 THEN
    v_missing_delta := v_missing_delta || jsonb_build_array(jsonb_build_object(
      'kind', 'uncheckpointed_cognitive_outcomes', 'severity', 'required',
      'count', jsonb_array_length(v_uncheckpointed_cog),
      'records', v_uncheckpointed_cog,
      'action', 'Preserve concise progress/artifact delta referencing these newly created Cognitive records.'
    ));
  END IF;
  IF jsonb_array_length(v_tasks_updated_after_cp) > 0 THEN
    v_missing_delta := v_missing_delta || jsonb_build_array(jsonb_build_object(
      'kind', 'see2it_tasks_updated_after_checkpoint', 'severity', 'advisory',
      'count', jsonb_array_length(v_tasks_updated_after_cp),
      'tasks', v_tasks_updated_after_cp,
      'action', 'Optional: note latest See2It task delta in project progress if consequential; See2It rows are already durably stored.'
    ));
  END IF;
  IF cardinality(v_custody_missing) > 0 THEN
    v_missing_delta := v_missing_delta || jsonb_build_array(jsonb_build_object(
      'kind', 'unverified_custody_documents', 'severity', 'required',
      'missing_version_ids', v_custody_missing,
      'action', 'Verify original custody document version IDs and SHA-256 digests before referencing.'
    ));
  END IF;

  IF NOT v_origin_verified THEN
    v_readiness_status := 'origin_unverified';
  ELSIF v_open_high_gov > 0 THEN
    v_readiness_status := 'blocked_by_governance';
  ELSIF v_pending_bank IS NOT NULL
        OR v_missing_req_count > 0
        OR jsonb_array_length(v_uncheckpointed_cog) > 0
        OR cardinality(v_custody_missing) > 0 THEN
    v_readiness_status := 'preservation_required';
  ELSE
    v_readiness_status := 'sufficient';
  END IF;

  RETURN jsonb_build_object(
    'schema', 'neuralsynch.continuity-readiness.v1',
    'readiness_status', v_readiness_status,
    'ready_for_start_fresh', v_readiness_status = 'sufficient',
    'preservation_needed', v_readiness_status = 'preservation_required',
    'client_id', p_client_id,
    'project_key', v_project_key,
    'destination_project_key', v_dest_project_key,
    'cross_project_transition', v_cross_project,
    'origin', jsonb_build_object(
      'provider_name', v_provider_name,
      'oauth_client_id', v_provider_id,
      'conversation_key', btrim(p_conversation_key),
      'working_session_id', v_ws_id,
      'session_number', v_session_number,
      'origin_verified', v_origin_verified,
      'origin_exclusive', v_origin_provider_count <= 1,
      'model_recovery_verified', (v_origin_verified AND v_current_dest_recovery_verified)
    ),
    'working_state', jsonb_build_object(
      'version', v_live_version,
      'sha256', v_live_sha256,
      'status', v_pm_state->>'status',
      'last_checkpoint_at', v_last_cp_at,
      'pending_bank', v_pending_bank,
      'authority_conflicts', v_authority_conflicts,
      'missing_required_assignments', v_missing_req_count,
      'governance_consultation_current', v_gov_binding_consulted
    ),
    'assignments_audit', jsonb_build_object(
      'active_count', v_active_tasks_count,
      'blocked_count', v_blocked_tasks_count,
      'reported_complete_count', v_reported_complete_count,
      'included_count', v_active_tasks_included,
      'truncated', v_active_tasks_count > v_active_tasks_included,
      'all_checked', true,
      'complete', true,
      'sha256', v_assignments_sha256,
      'scope_predicate', 'status IN (''assigned'', ''in_progress'', ''blocked'')',
      'updated_after_checkpoint_count', jsonb_array_length(v_tasks_updated_after_cp),
      'active_tasks', v_active_tasks
    ),
    'governance_gate', jsonb_build_object(
      'open_high_severity_obligations', v_open_high_gov,
      'open_obligations', v_open_gov_items,
      'resolved_or_withdrawn_summary', v_gov_dispositions
    ),
    'custody_audit', jsonb_build_object(
      'verified_documents', v_custody_checked,
      'missing_version_ids', v_custody_missing
    ),
    'missing_delta', v_missing_delta,
    'cross_host_origins', v_cross_host_origins,
    'cross_device_capability', jsonb_build_object(
      'single_tenant_bank', true,
      'cloud_direct_connector_supported', true,
      'native_companion_required_for_cloud', false,
      'desktop_native_companion_hooks_distinct', true,
      'supported_transport_modes', jsonb_build_array(
        'cloud_mcp_oauth',
        'desktop_native_companion',
        'browser_companion_extension'
      ),
      'mobile_hardware_verified', false,
      'current_origin_provider', v_provider_name,
      'attached_cross_host_count', jsonb_array_length(v_cross_host_origins)
    ),
    'recent_transitions', v_recent_transitions,
    'safeguards', jsonb_build_object(
      'automatic_transition_enabled', false,
      'preserve_drafts', true,
      'preserve_attachments', true,
      'preserve_prior_conversation', true,
      'same_window_supported', true,
      'model_recovery_verified', (v_origin_verified AND v_current_dest_recovery_verified),
      'learning_credit', 'none',
      'authority_effect', 'none',
      'provider_calls', 0,
      'nuu', 0
    ),
    'checked_at', now()
  );
END;
$function$;
