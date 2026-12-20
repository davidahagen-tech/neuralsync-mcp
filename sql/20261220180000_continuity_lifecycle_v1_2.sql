-- NeuralSynch Persistent AI Memory & Conversation Continuity v1.2
-- Applied live to nsproduction as migration 20261220173656 (continuity_lifecycle_v1_2_scope_and_companion_parity)
-- Zero DROP statements; 100% identical RPC signatures (zero PGRST202 drift).
-- Live prosrc_md5 verified on nsproduction:
--   ns_continuity_assess_readiness_v1      = 147b6477135e5fd5c680462400dfe76e
--   ns_continuity_start_fresh_prepare_v1   = bd6b162c709dfecbfebc61c52a3b92d1
--   ns_continuity_reconcile_compaction_v1  = d9cb0ecd8c2ffca3b983b72df97d3cc1
-- Rollback target (v1.1): 6cebec6173573e1654cea6ce5ac9dc62 / 45aadd0931bf3dcb38eab92c523fdb74 / 1ae06c702c6959b0ca16a75563bc58cb

CREATE OR REPLACE FUNCTION public.ns_continuity_assess_readiness_v1(
  p_client_id text,
  p_conversation_key text,
  p_project_key text DEFAULT NULL::text,
  p_destination_project_key text DEFAULT NULL::text,
  p_check_custody_version_ids uuid[] DEFAULT '{}'::uuid[]
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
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
    'transition_id', tr.id, 'status', tr.status, 'transition_mode', tr.transition_mode,
    'source_provider', tr.source_provider_name, 'destination_provider', tr.destination_provider_name,
    'source_checkpoint_version', tr.source_checkpoint_version,
    'model_recovery_verified', tr.model_recovery_verified,
    'created_at', tr.created_at, 'recovered_at', tr.recovered_at
  ) ORDER BY tr.created_at DESC), '[]'::jsonb)
  INTO v_recent_transitions
  FROM (
    SELECT * FROM public.ns_continuity_transitions
    WHERE client_id = p_client_id AND actor_user_id = v_actor_id AND project_key = v_project_key
    ORDER BY created_at DESC LIMIT 8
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
      'origin_exclusive', v_origin_provider_count <= 1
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
      'model_recovery_verified', false,
      'learning_credit', 'none',
      'authority_effect', 'none',
      'provider_calls', 0,
      'nuu', 0
    ),
    'checked_at', now()
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.ns_continuity_start_fresh_prepare_v1(
  p_client_id text,
  p_conversation_key text,
  p_project_key text,
  p_request_id uuid,
  p_transition_mode text DEFAULT 'assisted'::text,
  p_same_window boolean DEFAULT true,
  p_include_cognitive_orientation boolean DEFAULT true,
  p_preserve_missing_changes jsonb DEFAULT '[]'::jsonb,
  p_ttl_seconds integer DEFAULT 900,
  p_owner_authorization_record_id uuid DEFAULT NULL::uuid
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
  v_provider_name text;
  v_populations text[];
  v_project_key text;
  v_mode text := lower(btrim(coalesce(p_transition_mode, 'assisted')));
  v_ttl integer := greatest(60, least(coalesce(p_ttl_seconds, 900), 1800));
  v_existing public.ns_continuity_transitions%ROWTYPE;
  v_readiness jsonb;
  v_ws_id uuid;
  v_session_number bigint;
  v_auth_ok boolean := false;
  v_live_version bigint;
  v_live_sha256 text;
  v_preserved_wb_id uuid := NULL;
  v_delta_preserved boolean := false;
  v_preserve_req_id uuid;
  v_update_res jsonb;
  v_verify_res jsonb;
  v_pm_state jsonb;
  v_resume_brief jsonb;
  v_cog_brief jsonb := NULL;
  v_gov_lessons jsonb := '[]'::jsonb;
  v_custody_ptrs jsonb := '[]'::jsonb;
  v_pinned_custody_ids uuid[] := '{}'::uuid[];
  v_orientation jsonb := '{}'::jsonb;
  v_ticket_nonce text;
  v_ticket_hash text;
  v_expires_at timestamptz;
  v_row public.ns_continuity_transitions%ROWTYPE;
BEGIN
  IF p_client_id IS NULL OR btrim(p_client_id) = '' OR p_request_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'client_id_and_request_id_required';
  END IF;
  IF p_conversation_key IS NULL OR btrim(p_conversation_key) = '' OR length(btrim(p_conversation_key)) > 200 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'valid_conversation_key_required';
  END IF;
  IF v_mode NOT IN ('manual', 'assisted', 'automatic') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid_transition_mode';
  END IF;
  IF p_preserve_missing_changes IS NOT NULL AND jsonb_typeof(p_preserve_missing_changes) <> 'array' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'preserve_missing_changes_must_be_array';
  END IF;

  PERFORM public.ns_require_connector_read_v1(p_client_id);
  v_identity := public.ns_continuity_identity_v1(p_client_id, true);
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

  SELECT * INTO v_existing FROM public.ns_continuity_transitions t
  WHERE t.client_id = p_client_id AND t.actor_user_id = v_actor_id AND t.request_id = p_request_id;
  IF FOUND THEN
    RETURN jsonb_build_object(
      'schema', 'neuralsynch.continuity-start-fresh-prepare.v1',
      'transition_id', v_existing.id,
      'status', v_existing.status,
      'idempotent_replay', true,
      'readiness_status', v_existing.readiness_status,
      'missing_delta_preserved', v_existing.missing_delta_preserved,
      'preserved_writeback_id', v_existing.preserved_writeback_id,
      'transition_mode', v_existing.transition_mode,
      'source_checkpoint_version', v_existing.source_checkpoint_version,
      'source_state_sha256', v_existing.source_state_sha256,
      'ticket_hash', v_existing.ticket_hash,
      'ticket_expires_at', v_existing.ticket_expires_at,
      'model_recovery_verified', v_existing.model_recovery_verified,
      'orientation_bundle', v_existing.orientation_bundle,
      'safeguards', jsonb_build_object(
        'automatic_transition_enabled', false,
        'preserve_drafts', v_existing.preserve_drafts,
        'preserve_attachments', v_existing.preserve_attachments,
        'preserve_prior_conversation', v_existing.preserve_prior_conversation,
        'same_window_requested', v_existing.same_window_requested,
        'learning_credit', 'none', 'authority_effect', 'none', 'provider_calls', 0, 'nuu', 0
      )
    );
  END IF;

  IF v_mode = 'automatic' THEN
    IF p_owner_authorization_record_id IS NOT NULL THEN
      SELECT EXISTS (
        SELECT 1 FROM public.ns_records r
        WHERE r.id = p_owner_authorization_record_id
          AND r.client_id = ANY(v_populations)
          AND r.status = 'active'
          AND coalesce(r.attributes->>'authority_state', '') IN ('governing', 'enforced', 'canonical')
          AND NOT EXISTS (
            SELECT 1 FROM public.ns_authority_lineage al
            WHERE al.client_id = ANY(v_populations)
              AND al.relation_type IN ('supersedes', 'resolves')
              AND al.predecessor_record_id = r.id
          )
          AND NOT EXISTS (
            SELECT 1 FROM public.ns_records r2
            WHERE r2.client_id = ANY(v_populations)
              AND r2.supersedes_id = r.id AND r2.status = 'active'
          )
      ) INTO v_auth_ok;
    END IF;
    IF NOT v_auth_ok THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'automatic_start_fresh_disabled_by_policy';
    END IF;
  END IF;

  v_readiness := public.ns_continuity_assess_readiness_v1(
    p_client_id, p_conversation_key, p_project_key, NULL, '{}'::uuid[]
  );
  v_project_key := v_readiness->>'project_key';
  v_provider_name := v_readiness#>>'{origin,provider_name}';
  v_ws_id := NULLIF(v_readiness#>>'{origin,working_session_id}', '')::uuid;
  v_session_number := NULLIF(v_readiness#>>'{origin,session_number}', '')::bigint;

  IF coalesce((v_readiness#>>'{origin,origin_verified}')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'unverified_conversation_origin_cannot_prepare_start_fresh';
  END IF;
  IF coalesce((v_readiness#>>'{governance_gate,open_high_severity_obligations}')::integer, 0) > 0 THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'governance_obligations_block_start_fresh';
  END IF;

  v_live_version := (v_readiness#>>'{working_state,version}')::bigint;
  v_live_sha256 := v_readiness#>>'{working_state,sha256}';

  IF p_preserve_missing_changes IS NOT NULL AND jsonb_array_length(p_preserve_missing_changes) > 0 THEN
    v_preserve_req_id := substring(
      encode(extensions.digest(p_request_id::text || ':missing-delta', 'sha256'), 'hex')
      FROM 1 FOR 32
    )::uuid;
    v_update_res := public.ns_continuity_update_v1(
      p_client_id, v_project_key, btrim(p_conversation_key),
      v_preserve_req_id, v_live_version, p_preserve_missing_changes, NULL
    );
    v_live_version := (v_update_res->>'version')::bigint;
    v_preserved_wb_id := NULLIF(v_update_res->>'writeback_id', '')::uuid;
    v_delta_preserved := true;

    v_verify_res := public.ns_continuity_verify_v1(
      p_client_id, v_project_key, btrim(p_conversation_key), v_live_version
    );
    IF v_verify_res->>'status' <> 'storage_verified' THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'post_preservation_verification_failed';
    END IF;
    v_pm_state := public.ns_project_state_v1(p_client_id, v_project_key);
    v_live_sha256 := coalesce(
      nullif(btrim(coalesce(v_pm_state->>'sha256', '')), ''),
      encode(extensions.digest(v_pm_state::text, 'sha256'), 'hex')
    );

    BEGIN
      PERFORM public.ns_governance_bind_v1(
        p_client_id,
        btrim(p_conversation_key),
        v_project_key,
        lower(regexp_replace(v_provider_name, '[^a-zA-Z0-9]+', '-', 'g')),
        CASE WHEN lower(v_provider_name) LIKE '%antigravity%' OR lower(v_provider_name) LIKE '%codex%' OR lower(v_provider_name) LIKE '%claude code%'
          THEN 'hook_enforced' ELSE 'mcp_cued' END,
        true,
        v_live_version,
        v_live_sha256,
        '{}'::uuid[]
      );
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  ELSE
    v_pm_state := public.ns_project_state_v1(p_client_id, v_project_key);
  END IF;

  v_resume_brief := public.ns_resume_brief_v1(p_client_id, v_project_key, 'compact', NULL);

  IF coalesce(p_include_cognitive_orientation, true) THEN
    BEGIN
      v_cog_brief := public.ns_cognitive_brief_v1(
        p_client_id := p_client_id,
        p_project_key := v_project_key,
        p_topic := left(coalesce(v_pm_state->>'objective', v_project_key), 240),
        p_host_mapping := NULL,
        p_limit := 5,
        p_max_hops := 1
      );
    EXCEPTION WHEN OTHERS THEN
      v_cog_brief := NULL;
    END;

    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'intervention_id', gi.id, 'deviation_class', gi.deviation_class,
      'summary', left(gi.summary, 160), 'corrective_guidance', left(gi.corrective_guidance, 160),
      'verified_at', gi.verified_at
    ) ORDER BY gi.verified_at DESC), '[]'::jsonb)
    INTO v_gov_lessons
    FROM (
      SELECT id, deviation_class, summary, corrective_guidance, verified_at
      FROM public.ns_governance_interventions
      WHERE client_id = p_client_id AND actor_user_id = v_actor_id
        AND project_key = v_project_key
        AND obligation_status = 'verified_resolved'
        AND disposition_kind = 'verified_correction'
      ORDER BY verified_at DESC NULLS LAST LIMIT 5
    ) gi;

    SELECT coalesce(array_agg(DISTINCT (e.value->>'custody_version_id')::uuid), '{}'::uuid[])
    INTO v_pinned_custody_ids
    FROM jsonb_each(coalesce(v_pm_state->'artifacts', '{}'::jsonb)) e
    WHERE (e.value->>'custody_version_id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'artifact_name', v.name, 'project', v.project,
      'version_id', v.id, 'sha256', v.sha256,
      'pinned_in_project_state', v.is_pinned
    ) ORDER BY v.is_pinned DESC, v.created_at DESC), '[]'::jsonb)
    INTO v_custody_ptrs
    FROM (
      SELECT *
      FROM (
        SELECT DISTINCT ON (a2.id)
          a2.name, a2.project, v2.id, v2.sha256, v2.created_at,
          (v2.id = ANY(v_pinned_custody_ids)) AS is_pinned
        FROM public.ns_artifacts a2
        JOIN public.ns_artifact_versions v2 ON v2.artifact_id = a2.id
        WHERE a2.client_id = ANY(v_populations)
        ORDER BY a2.id, (v2.id = ANY(v_pinned_custody_ids)) DESC, v2.created_at DESC
      ) dedup
      ORDER BY dedup.is_pinned DESC, dedup.created_at DESC
      LIMIT 8
    ) v;

    v_orientation := jsonb_build_object(
      'schema', 'neuralsynch.cognitive-orientation.v1',
      'project_key', v_project_key,
      'checkpoint_version', v_live_version,
      'state_sha256', v_live_sha256,
      'objective', left(coalesce(v_pm_state->>'objective', ''), 500),
      'status', v_pm_state->>'status',
      'resume_brief', jsonb_build_object(
        'text', v_resume_brief->>'text',
        'sha256', v_resume_brief->>'sha256',
        'size_bytes', v_resume_brief->'size_bytes'
      ),
      'platform_canons', coalesce(v_pm_state->'platform_canons'->'canons', '[]'::jsonb),
      'decisions_in_force_count', jsonb_array_length(coalesce(v_pm_state->'decisions_in_force', '[]'::jsonb)),
      'authority_conflicts_count', jsonb_array_length(coalesce(v_pm_state->'authority_conflicts', '[]'::jsonb)),
      'assignments_summary', jsonb_build_object(
        'active_count', coalesce((v_readiness#>>'{assignments_audit,active_count}')::integer, 0),
        'blocked_count', coalesce((v_readiness#>>'{assignments_audit,blocked_count}')::integer, 0),
        'reported_complete_count', coalesce((v_readiness#>>'{assignments_audit,reported_complete_count}')::integer, 0),
        'included_count', coalesce((v_readiness#>>'{assignments_audit,included_count}')::integer, 0),
        'truncated', coalesce((v_readiness#>>'{assignments_audit,truncated}')::boolean, false),
        'sha256', v_readiness#>>'{assignments_audit,sha256}',
        'scope_predicate', v_readiness#>>'{assignments_audit,scope_predicate}'
      ),
      'active_tasks', coalesce(v_readiness->'assignments_audit'->'active_tasks', '[]'::jsonb),
      'ratified_practices', coalesce(v_cog_brief->'practices', '[]'::jsonb),
      'relevant_cognitive_records', coalesce(v_cog_brief->'retrieved', '[]'::jsonb),
      'cognitive_digest', v_cog_brief->>'context_digest',
      'verified_governance_lessons', v_gov_lessons,
      'custody_originals', v_custody_ptrs,
      'bounded_no_raw_transcripts', true
    );
  ELSE
    v_orientation := jsonb_build_object(
      'schema', 'neuralsynch.resume-brief-only.v1',
      'project_key', v_project_key,
      'checkpoint_version', v_live_version,
      'state_sha256', v_live_sha256,
      'resume_brief', jsonb_build_object(
        'text', v_resume_brief->>'text',
        'sha256', v_resume_brief->>'sha256',
        'size_bytes', v_resume_brief->'size_bytes'
      )
    );
  END IF;

  v_ticket_nonce := gen_random_uuid()::text || ':' || p_request_id::text;
  v_ticket_hash := encode(extensions.digest(
    concat_ws('|', p_client_id, v_actor_id::text, v_project_key, btrim(p_conversation_key), v_live_version::text, v_live_sha256, v_ticket_nonce),
    'sha256'
  ), 'hex');
  v_expires_at := now() + make_interval(secs => v_ttl);

  INSERT INTO public.ns_continuity_transitions (
    client_id, actor_user_id, project_key,
    source_oauth_client_id, source_provider_name, source_conversation_key,
    source_working_session_id, source_session_number,
    source_checkpoint_version, source_state_sha256,
    transition_mode, same_window_requested,
    preserve_drafts, preserve_attachments, preserve_prior_conversation,
    readiness_status, missing_delta_preserved, preserved_writeback_id,
    ticket_hash, ticket_expires_at, orientation_bundle,
    status, model_recovery_verified, request_id
  )
  VALUES (
    p_client_id, v_actor_id, v_project_key,
    v_provider_id, v_provider_name, btrim(p_conversation_key),
    v_ws_id, v_session_number,
    v_live_version, v_live_sha256,
    v_mode, coalesce(p_same_window, true),
    true, true, true,
    CASE WHEN v_delta_preserved THEN 'preserved_missing_delta' ELSE 'sufficient' END,
    v_delta_preserved, v_preserved_wb_id,
    v_ticket_hash, v_expires_at, v_orientation,
    'prepared', false, p_request_id
  )
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'schema', 'neuralsynch.continuity-start-fresh-prepare.v1',
    'transition_id', v_row.id,
    'status', v_row.status,
    'idempotent_replay', false,
    'readiness_status', v_row.readiness_status,
    'missing_delta_preserved', v_row.missing_delta_preserved,
    'preserved_writeback_id', v_row.preserved_writeback_id,
    'transition_mode', v_row.transition_mode,
    'source_checkpoint_version', v_row.source_checkpoint_version,
    'source_state_sha256', v_row.source_state_sha256,
    'ticket_hash', v_row.ticket_hash,
    'ticket_expires_at', v_row.ticket_expires_at,
    'model_recovery_verified', false,
    'orientation_bundle', v_row.orientation_bundle,
    'safeguards', jsonb_build_object(
      'automatic_transition_enabled', false,
      'preserve_drafts', true,
      'preserve_attachments', true,
      'preserve_prior_conversation', true,
      'same_window_requested', v_row.same_window_requested,
      'learning_credit', 'none', 'authority_effect', 'none', 'provider_calls', 0, 'nuu', 0
    )
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.ns_continuity_reconcile_compaction_v1(
  p_client_id text,
  p_conversation_key text,
  p_project_key text,
  p_event_kind text,
  p_request_id uuid,
  p_claimed_pm_version bigint DEFAULT NULL::bigint,
  p_claimed_state_sha256 text DEFAULT NULL::text,
  p_claimed_task_versions jsonb DEFAULT '{}'::jsonb,
  p_cited_record_ids uuid[] DEFAULT '{}'::uuid[],
  p_custody_version_ids uuid[] DEFAULT '{}'::uuid[]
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
  v_provider_name text;
  v_populations text[];
  v_project_key text;
  v_kind text := lower(btrim(coalesce(p_event_kind, 'post_compact')));
  v_ws_id uuid := NULL;
  v_origin_verified boolean := false;
  v_pm_state jsonb;
  v_live_version bigint;
  v_live_sha256 text;
  v_drifted text[] := '{}'::text[];
  v_stale_records uuid[] := '{}'::uuid[];
  v_superseded_details jsonb := '[]'::jsonb;
  v_contradicted_details jsonb := '[]'::jsonb;
  v_task_drifts jsonb := '[]'::jsonb;
  v_active_assignments_total integer := 0;
  v_reported_complete_count integer := 0;
  v_assignments_sha256 text;
  v_missing_tasks uuid[] := '{}'::uuid[];
  v_pinned_custody_ids uuid[] := '{}'::uuid[];
  v_all_custody_ids uuid[] := '{}'::uuid[];
  v_missing_artifacts uuid[] := '{}'::uuid[];
  v_verified_artifacts jsonb := '[]'::jsonb;
  v_open_gov jsonb := '[]'::jsonb;
  v_cog_brief jsonb := NULL;
  v_resume_brief jsonb;
  v_status text := 'current';
  v_gov_synced boolean := false;
  v_restoration jsonb;
  v_restoration_digest text;
  v_rec record;
  v_ev_id uuid;
BEGIN
  IF p_client_id IS NULL OR btrim(p_client_id) = '' OR p_request_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'client_id_and_request_id_required';
  END IF;
  IF p_conversation_key IS NULL OR btrim(p_conversation_key) = '' OR length(btrim(p_conversation_key)) > 200 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'valid_conversation_key_required';
  END IF;
  IF v_kind NOT IN ('pre_compact', 'post_compact', 'interruption_recovery', 'restart_recovery', 'cross_device_resume') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid_compaction_event_kind';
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

  SELECT o.session_id INTO v_ws_id
  FROM public.ns_working_session_origins o
  JOIN public.ns_working_sessions w
    ON w.id = o.session_id AND w.client_id = o.client_id AND w.actor_user_id = o.actor_user_id
  WHERE o.client_id = p_client_id AND o.actor_user_id = v_actor_id
    AND o.oauth_client_id = v_provider_id AND o.conversation_key = btrim(p_conversation_key)
    AND w.closed_at IS NULL
  ORDER BY o.attached_at DESC LIMIT 1;
  v_origin_verified := (v_ws_id IS NOT NULL);

  v_pm_state := public.ns_project_state_v1(p_client_id, v_project_key);
  v_live_version := coalesce((v_pm_state->>'version')::bigint, 0);
  v_live_sha256 := coalesce(
    nullif(btrim(coalesce(v_pm_state->>'sha256', '')), ''),
    encode(extensions.digest(v_pm_state::text, 'sha256'), 'hex')
  );

  IF p_claimed_pm_version IS NOT NULL AND p_claimed_pm_version <> v_live_version THEN
    v_drifted := array_append(v_drifted, 'project_state_version');
  END IF;
  IF p_claimed_state_sha256 IS NOT NULL AND btrim(p_claimed_state_sha256) <> ''
     AND btrim(p_claimed_state_sha256) <> v_live_sha256 THEN
    v_drifted := array_append(v_drifted, 'project_state_sha256');
  END IF;

  IF p_claimed_task_versions IS NOT NULL AND jsonb_typeof(p_claimed_task_versions) = 'object' THEN
    FOR v_rec IN
      SELECT kv.key AS task_id_txt, kv.value AS claimed_ver,
             t.id, t.title, t.status, t.version AS live_ver
      FROM jsonb_each_text(p_claimed_task_versions) kv
      LEFT JOIN ns_commitment.tasks t
        ON t.client_id = p_client_id
       AND t.id::text = kv.key
    LOOP
      IF v_rec.id IS NULL THEN
        v_task_drifts := v_task_drifts || jsonb_build_array(jsonb_build_object(
          'task_id', v_rec.task_id_txt, 'issue', 'task_not_found_in_tenant'
        ));
        v_drifted := array_append(v_drifted, 'task_not_found');
      ELSIF v_rec.claimed_ver ~ '^[0-9]+$' AND v_rec.claimed_ver::bigint <> v_rec.live_ver THEN
        v_task_drifts := v_task_drifts || jsonb_build_array(jsonb_build_object(
          'task_id', v_rec.id, 'title', left(v_rec.title, 80), 'status', v_rec.status,
          'claimed_version', v_rec.claimed_ver::bigint, 'live_version', v_rec.live_ver
        ));
        IF NOT ('task_versions' = ANY(v_drifted)) THEN
          v_drifted := array_append(v_drifted, 'task_versions');
        END IF;
      END IF;
    END LOOP;
  END IF;

  SELECT
    count(*) FILTER (WHERE t.status IN ('assigned', 'in_progress', 'blocked'))::integer,
    count(*) FILTER (WHERE t.status = 'reported_complete')::integer,
    encode(extensions.digest(
      coalesce(
        string_agg(t.id::text || ':' || t.status || ':' || t.version::text, '|' ORDER BY t.id)
          FILTER (WHERE t.status IN ('assigned', 'in_progress', 'blocked')),
        ''
      ),
      'sha256'
    ), 'hex'),
    coalesce(array_agg(t.id) FILTER (
      WHERE t.status IN ('assigned', 'in_progress', 'blocked')
        AND (p_claimed_task_versions IS NULL OR NOT (p_claimed_task_versions ? t.id::text))
    ), '{}'::uuid[])
  INTO v_active_assignments_total, v_reported_complete_count, v_assignments_sha256, v_missing_tasks
  FROM ns_commitment.tasks t
  WHERE t.client_id = p_client_id
    AND (auth.role() = 'service_role' OR t.owner_id = v_actor_id)
    AND t.status IN ('assigned', 'in_progress', 'blocked', 'reported_complete');

  IF cardinality(v_missing_tasks) > 0 THEN
    v_drifted := array_append(v_drifted, 'omitted_active_tasks');
  END IF;

  IF cardinality(coalesce(p_cited_record_ids, '{}'::uuid[])) > 0 THEN
    FOR v_rec IN
      SELECT DISTINCT sup.pred_id, sup.succ_id, r.title AS succ_title
      FROM (
        SELECT al.predecessor_record_id AS pred_id, al.successor_record_id AS succ_id
        FROM public.ns_authority_lineage al
        WHERE al.client_id = ANY(v_populations) AND al.relation_type IN ('supersedes', 'resolves')
          AND al.predecessor_record_id = ANY(p_cited_record_ids)
        UNION
        SELECT r2.supersedes_id, r2.id FROM public.ns_records r2
        WHERE r2.client_id = ANY(v_populations) AND r2.supersedes_id = ANY(p_cited_record_ids) AND r2.status = 'active'
      ) sup
      JOIN public.ns_records r ON r.id = sup.succ_id AND r.client_id = ANY(v_populations)
      WHERE NOT (sup.succ_id = ANY(p_cited_record_ids))
    LOOP
      v_stale_records := array_append(v_stale_records, v_rec.pred_id);
      v_superseded_details := v_superseded_details || jsonb_build_array(jsonb_build_object(
        'stale_record_id', v_rec.pred_id,
        'superseded_by_record_id', v_rec.succ_id,
        'superseded_by_title', left(v_rec.succ_title, 90)
      ));
    END LOOP;

    FOR v_rec IN
      SELECT DISTINCT
        CASE WHEN al.successor_record_id = ANY(p_cited_record_ids) THEN al.successor_record_id ELSE al.predecessor_record_id END AS cited_id,
        CASE WHEN al.successor_record_id = ANY(p_cited_record_ids) THEN al.predecessor_record_id ELSE al.successor_record_id END AS conflict_id,
        r.title AS conflict_title
      FROM public.ns_authority_lineage al
      JOIN public.ns_records r
        ON r.id = CASE WHEN al.successor_record_id = ANY(p_cited_record_ids) THEN al.predecessor_record_id ELSE al.successor_record_id END
       AND r.client_id = ANY(v_populations)
      WHERE al.client_id = ANY(v_populations) AND al.relation_type = 'contradicts'
        AND (al.successor_record_id = ANY(p_cited_record_ids) OR al.predecessor_record_id = ANY(p_cited_record_ids))
    LOOP
      v_contradicted_details := v_contradicted_details || jsonb_build_array(jsonb_build_object(
        'cited_record_id', v_rec.cited_id,
        'contradicts_record_id', v_rec.conflict_id,
        'contradicts_title', left(v_rec.conflict_title, 90)
      ));
    END LOOP;

    IF cardinality(v_stale_records) > 0 THEN
      v_drifted := array_append(v_drifted, 'superseded_records_in_summary');
    END IF;
    IF jsonb_array_length(v_contradicted_details) > 0 THEN
      v_drifted := array_append(v_drifted, 'authority_contradictions');
    END IF;
  END IF;

  SELECT coalesce(array_agg(DISTINCT (e.value->>'custody_version_id')::uuid), '{}'::uuid[])
  INTO v_pinned_custody_ids
  FROM jsonb_each(coalesce(v_pm_state->'artifacts', '{}'::jsonb)) e
  WHERE (e.value->>'custody_version_id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

  SELECT coalesce(array_agg(DISTINCT x), '{}'::uuid[])
  INTO v_all_custody_ids
  FROM unnest(coalesce(p_custody_version_ids, '{}'::uuid[]) || v_pinned_custody_ids) x;

  IF cardinality(v_all_custody_ids) > 0 THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'version_id', v.id, 'artifact_name', a.name, 'project', a.project, 'sha256', v.sha256
    )), '[]'::jsonb)
    INTO v_verified_artifacts
    FROM public.ns_artifact_versions v
    JOIN public.ns_artifacts a ON a.id = v.artifact_id
    WHERE a.client_id = ANY(v_populations) AND v.id = ANY(v_all_custody_ids);

    SELECT coalesce(array_agg(x), '{}'::uuid[])
    INTO v_missing_artifacts
    FROM unnest(v_all_custody_ids) x
    WHERE NOT EXISTS (
      SELECT 1 FROM public.ns_artifact_versions v
      JOIN public.ns_artifacts a ON a.id = v.artifact_id
      WHERE a.client_id = ANY(v_populations) AND v.id = x
    );
    IF cardinality(v_missing_artifacts) > 0 THEN
      v_drifted := array_append(v_drifted, 'unverified_custody_originals');
    END IF;
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'intervention_id', gi.id, 'deviation_class', gi.deviation_class,
    'severity', gi.severity, 'obligation_status', gi.obligation_status,
    'disposition_kind', gi.disposition_kind,
    'summary', left(gi.summary, 140)
  ) ORDER BY gi.created_at DESC), '[]'::jsonb)
  INTO v_open_gov
  FROM public.ns_governance_interventions gi
  JOIN public.ns_governance_bindings gb ON gb.id = gi.binding_id
  WHERE gi.client_id = p_client_id AND gi.actor_user_id = v_actor_id
    AND gi.project_key = v_project_key
    AND gb.conversation_key = btrim(p_conversation_key)
    AND gi.obligation_status IN ('open', 'acknowledged_unverified')
    AND gi.disposition_kind = 'active_obligation';

  v_resume_brief := public.ns_resume_brief_v1(p_client_id, v_project_key, 'compact', NULL);
  BEGIN
    v_cog_brief := public.ns_cognitive_brief_v1(
      p_client_id := p_client_id, p_project_key := v_project_key,
      p_topic := left(coalesce(v_pm_state->>'objective', v_project_key), 240),
      p_host_mapping := NULL, p_limit := 4, p_max_hops := 1
    );
  EXCEPTION WHEN OTHERS THEN
    v_cog_brief := NULL;
  END;

  IF jsonb_array_length(v_contradicted_details) > 0
     OR jsonb_array_length(coalesce(v_pm_state->'authority_conflicts', '[]'::jsonb)) > 0 THEN
    v_status := 'conflict_detected';
  ELSIF v_kind = 'pre_compact' THEN
    v_status := CASE WHEN cardinality(v_drifted) > 0 THEN 'preservation_recommended' ELSE 'current' END;
  ELSIF cardinality(v_drifted) > 0 THEN
    v_status := 'reconciled_from_originals';
  ELSE
    v_status := 'current';
  END IF;

  IF v_origin_verified AND v_status IN ('current', 'reconciled_from_originals') THEN
    BEGIN
      PERFORM public.ns_governance_bind_v1(
        p_client_id,
        btrim(p_conversation_key),
        v_project_key,
        lower(regexp_replace(v_provider_name, '[^a-zA-Z0-9]+', '-', 'g')),
        CASE WHEN lower(v_provider_name) LIKE '%antigravity%' OR lower(v_provider_name) LIKE '%codex%' OR lower(v_provider_name) LIKE '%claude code%'
          THEN 'hook_enforced' ELSE 'mcp_cued' END,
        true,
        v_live_version,
        v_live_sha256,
        '{}'::uuid[]
      );
      v_gov_synced := true;
    EXCEPTION WHEN OTHERS THEN
      v_gov_synced := false;
    END;
  END IF;

  v_restoration := jsonb_build_object(
    'live_version', v_live_version,
    'live_state_sha256', v_live_sha256,
    'objective', left(coalesce(v_pm_state->>'objective', ''), 400),
    'status', v_pm_state->>'status',
    'resume_brief_text', v_resume_brief->>'text',
    'resume_brief_sha256', v_resume_brief->>'sha256',
    'superseded_corrections', v_superseded_details,
    'authority_contradictions', v_contradicted_details,
    'task_version_drifts', v_task_drifts,
    'active_assignments_total', v_active_assignments_total,
    'reported_complete_count', v_reported_complete_count,
    'omitted_active_task_count', cardinality(v_missing_tasks),
    'omitted_active_task_ids', v_missing_tasks,
    'assignments_sha256', v_assignments_sha256,
    'scope_predicate', 'status IN (''assigned'', ''in_progress'', ''blocked'')',
    'verified_custody_originals', v_verified_artifacts,
    'missing_custody_version_ids', v_missing_artifacts,
    'open_governance_obligations', v_open_gov,
    'ratified_practices', coalesce(v_cog_brief->'practices', '[]'::jsonb),
    'cognitive_digest', v_cog_brief->>'context_digest',
    'governance_consultation_synced', v_gov_synced
  );
  v_restoration_digest := encode(extensions.digest(v_restoration::text, 'sha256'), 'hex');

  INSERT INTO public.ns_continuity_compaction_events (
    client_id, actor_user_id, oauth_client_id, provider_name,
    conversation_key, project_key, working_session_id,
    event_kind, request_id, claimed_pm_version, live_pm_version, live_state_sha256,
    drifted_fields, stale_record_ids, missing_task_ids, missing_artifact_versions,
    reconciliation_status, restoration_digest
  )
  VALUES (
    p_client_id, v_actor_id, v_provider_id, v_provider_name,
    btrim(p_conversation_key), v_project_key, v_ws_id,
    v_kind, p_request_id, p_claimed_pm_version, v_live_version, v_live_sha256,
    v_drifted, v_stale_records, v_missing_tasks, v_missing_artifacts,
    v_status, v_restoration_digest
  )
  ON CONFLICT (client_id, actor_user_id, request_id)
  DO UPDATE SET reconciliation_status = EXCLUDED.reconciliation_status
  RETURNING id INTO v_ev_id;

  RETURN jsonb_build_object(
    'schema', 'neuralsynch.continuity-reconcile.v1',
    'event_id', v_ev_id,
    'event_kind', v_kind,
    'reconciliation_status', v_status,
    'origin_verified', v_origin_verified,
    'governance_consultation_synced', v_gov_synced,
    'client_id', p_client_id,
    'project_key', v_project_key,
    'drifted_fields', v_drifted,
    'restoration_digest', v_restoration_digest,
    'authoritative_restoration', v_restoration,
    'epistemic_guarantees', jsonb_build_object(
      'reconciled_against_originals_only', true,
      'recursive_summary_stored', false,
      'learning_credit', 'none',
      'authority_effect', 'none',
      'provider_calls', 0,
      'nuu', 0
    ),
    'checked_at', now()
  );
END;
$function$;
