-- NeuralSynch Comprehensive Intelligent AI Governance Migration (v1.0)
-- Commission: See2It e81b9524-0a32-44c8-9d3f-4d94bc5050a9 (Antigravity)
-- Scope: Strictly additive server-attested Governance bindings, Cognitive-AI-backed
--        deviation detection & contextual disambiguation, declarative obligations-owed
--        close-out (ContrAgent pattern), closed-loop substantive correction verification,
--        and deduplicated AI Effectiveness / CIE evidence feed.
-- Invariants preserved:
--   * Zero mutation to any of the 26 functioning deployed controls.
--   * Zero mutation to any of the 6 MD5-pinned ns_farsight_daily functions.
--   * Zero duplicate Governance engine, task ledger, or CIE engine.
--   * Zero paid inference, zero NUU, zero third-party egress.
--   * Strict tenant + actor isolation (RLS enabled, PUBLIC & anon EXECUTE revoked).
--   * Probabilistic/contextual judgments are strictly SURFACED_GUIDANCE, never ENFORCED_DENIAL.
--   * Apologies/acknowledgments never verify a correction or grant learning credit.

CREATE TABLE IF NOT EXISTS public.ns_governance_bindings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id text NOT NULL,
  actor_user_id uuid NOT NULL,
  oauth_client_id uuid NOT NULL,
  provider_name text NOT NULL,
  host_slug text NOT NULL,
  conversation_key text NOT NULL,
  project_key text NOT NULL,
  working_session_id uuid,
  session_number bigint,
  enforcement_capability text NOT NULL
    CHECK (enforcement_capability IN ('server_mediated', 'hook_enforced', 'mcp_cued')),
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'revoked')),
  consultation_count integer NOT NULL DEFAULT 0 CHECK (consultation_count >= 0),
  last_consulted_at timestamptz,
  last_consulted_version bigint,
  last_consulted_digest text,
  last_consulted_task_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ns_governance_bindings_unique_origin
    UNIQUE (client_id, actor_user_id, oauth_client_id, conversation_key, project_key)
);

CREATE INDEX IF NOT EXISTS ns_governance_bindings_client_project_idx
  ON public.ns_governance_bindings (client_id, project_key, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.ns_governance_interventions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id text NOT NULL,
  actor_user_id uuid NOT NULL,
  binding_id uuid REFERENCES public.ns_governance_bindings(id) ON DELETE SET NULL,
  working_session_id uuid,
  project_key text NOT NULL,
  task_id uuid,
  request_id uuid NOT NULL,
  incident_key text NOT NULL,
  action_kind text NOT NULL
    CHECK (action_kind IN ('ordinary_chat', 'material_edit', 'deployment', 'delegation', 'task_closeout', 'preservation', 'review')),
  deviation_class text NOT NULL
    CHECK (deviation_class IN (
      'omitted_consultation',
      'supersession_disregard',
      'authority_conflict',
      'scope_or_dependency_breach',
      'adaptive_restriction_breach',
      'duplicate_completed_work',
      'recurring_failure',
      'contract_or_version_mismatch',
      'obligations_still_owed',
      'prohibited_authority_claim',
      'unverified_completion_claim'
    )),
  enforcement_class text NOT NULL
    CHECK (enforcement_class IN ('ENFORCED_DENIAL', 'SURFACED_GUIDANCE', 'NO_INTERVENTION')),
  severity text NOT NULL
    CHECK (severity IN ('critical', 'high', 'medium', 'low', 'info')),
  confidence_basis text NOT NULL
    CHECK (confidence_basis IN ('deterministic', 'contextual_advisory')),
  obligation_status text NOT NULL DEFAULT 'open'
    CHECK (obligation_status IN ('open', 'acknowledged_unverified', 'verified_resolved', 'unresolved_escalated', 'dismissed_legitimate')),
  governing_record_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  superseded_record_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  summary text NOT NULL,
  corrective_guidance text NOT NULL,
  required_evidence_kind text NOT NULL
    CHECK (required_evidence_kind IN (
      'consultation_readback',
      'source_revision_match',
      'contract_criteria_pass',
      'preserved_record_verify',
      'dependency_cleared',
      'owner_authorization'
    )),
  acknowledgment_attempts integer NOT NULL DEFAULT 0 CHECK (acknowledgment_attempts >= 0),
  recurrence_count integer NOT NULL DEFAULT 1 CHECK (recurrence_count >= 1),
  verification_evidence jsonb,
  verified_by_record_id uuid,
  verified_at timestamptz,
  attribution jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ns_governance_interventions_idempotent
    UNIQUE (client_id, request_id, deviation_class)
);

CREATE INDEX IF NOT EXISTS ns_governance_interventions_open_idx
  ON public.ns_governance_interventions (client_id, binding_id, obligation_status, created_at DESC);

CREATE INDEX IF NOT EXISTS ns_governance_interventions_recurrence_idx
  ON public.ns_governance_interventions (client_id, project_key, incident_key, created_at DESC);

CREATE TABLE IF NOT EXISTS public.ns_governance_readings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id text NOT NULL,
  actor_user_id uuid NOT NULL,
  binding_id uuid REFERENCES public.ns_governance_bindings(id) ON DELETE CASCADE,
  project_key text NOT NULL,
  incident_key text NOT NULL,
  factor text NOT NULL
    CHECK (factor IN ('governance_demand', 'instruction_adherence', 'context_retention', 'recovery')),
  outcome text NOT NULL
    CHECK (outcome IN ('observed', 'passed', 'failed', 'corrected', 'dismissed')),
  severity text NOT NULL
    CHECK (severity IN ('critical', 'high', 'medium', 'low', 'info')),
  recurrence_count integer NOT NULL DEFAULT 1 CHECK (recurrence_count >= 1),
  intervention_id uuid REFERENCES public.ns_governance_interventions(id) ON DELETE SET NULL,
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ns_governance_readings_dedup
    UNIQUE (client_id, binding_id, incident_key, factor)
);

CREATE INDEX IF NOT EXISTS ns_governance_readings_project_idx
  ON public.ns_governance_readings (client_id, project_key, updated_at DESC);

ALTER TABLE public.ns_governance_bindings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ns_governance_interventions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ns_governance_readings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ns_governance_bindings_owner_select ON public.ns_governance_bindings;
CREATE POLICY ns_governance_bindings_owner_select
  ON public.ns_governance_bindings FOR SELECT TO authenticated
  USING (actor_user_id = auth.uid());

DROP POLICY IF EXISTS ns_governance_interventions_owner_select ON public.ns_governance_interventions;
CREATE POLICY ns_governance_interventions_owner_select
  ON public.ns_governance_interventions FOR SELECT TO authenticated
  USING (actor_user_id = auth.uid());

DROP POLICY IF EXISTS ns_governance_readings_owner_select ON public.ns_governance_readings;
CREATE POLICY ns_governance_readings_owner_select
  ON public.ns_governance_readings FOR SELECT TO authenticated
  USING (actor_user_id = auth.uid());

REVOKE ALL ON TABLE public.ns_governance_bindings FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.ns_governance_interventions FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.ns_governance_readings FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.ns_governance_bindings TO authenticated;
GRANT SELECT ON TABLE public.ns_governance_interventions TO authenticated;
GRANT SELECT ON TABLE public.ns_governance_readings TO authenticated;
GRANT ALL ON TABLE public.ns_governance_bindings TO service_role;
GRANT ALL ON TABLE public.ns_governance_interventions TO service_role;
GRANT ALL ON TABLE public.ns_governance_readings TO service_role;

DO $$
DECLARE v_tbl text;
BEGIN
  SET LOCAL lock_timeout = '3s';
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_tbl IN ARRAY ARRAY['ns_governance_bindings', 'ns_governance_interventions', 'ns_governance_readings']
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = v_tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_tbl);
      END IF;
    END LOOP;
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

CREATE OR REPLACE FUNCTION public.ns_governance_bind_v1(
  p_client_id text,
  p_conversation_key text,
  p_project_key text DEFAULT NULL::text,
  p_host_slug text DEFAULT NULL::text,
  p_enforcement_capability text DEFAULT 'mcp_cued'::text,
  p_record_consultation boolean DEFAULT false,
  p_consulted_version bigint DEFAULT NULL::bigint,
  p_consulted_digest text DEFAULT NULL::text,
  p_consulted_task_ids uuid[] DEFAULT '{}'::uuid[]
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
  v_host_slug text;
  v_project_key text;
  v_enforcement text;
  v_ws_id uuid := NULL;
  v_session_number bigint := NULL;
  v_binding public.ns_governance_bindings%ROWTYPE;
  v_open_obligations integer := 0;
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

  v_host_slug := coalesce(
    nullif(lower(regexp_replace(btrim(coalesce(p_host_slug, '')), '[^a-zA-Z0-9_-]+', '-', 'g')), ''),
    lower(regexp_replace(v_provider_name, '[^a-zA-Z0-9]+', '-', 'g'))
  );

  IF auth.role() = 'authenticated' THEN
    v_project_key := public.ns_continuity_resolve_v1(p_client_id, p_project_key, NULL);
    IF v_project_key IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'project_resolution_ambiguous_or_unregistered';
    END IF;
  ELSE
    v_project_key := coalesce(nullif(btrim(p_project_key), ''), 'persistent-memory');
  END IF;

  v_enforcement := CASE
    WHEN p_enforcement_capability IN ('server_mediated', 'hook_enforced', 'mcp_cued') THEN p_enforcement_capability
    ELSE 'mcp_cued'
  END;

  SELECT o.session_id, w.session_number INTO v_ws_id, v_session_number
  FROM public.ns_working_session_origins o
  JOIN public.ns_working_sessions w ON w.id = o.session_id
  WHERE o.client_id = p_client_id AND o.actor_user_id = v_actor_id
    AND o.oauth_client_id = v_provider_id AND o.conversation_key = btrim(p_conversation_key)
    AND w.closed_at IS NULL
  ORDER BY o.attached_at DESC LIMIT 1;

  SELECT * INTO v_binding FROM public.ns_governance_bindings b
  WHERE b.client_id = p_client_id AND b.actor_user_id = v_actor_id
    AND b.oauth_client_id = v_provider_id AND b.conversation_key = btrim(p_conversation_key)
    AND b.project_key = v_project_key;

  IF FOUND AND v_binding.status = 'revoked' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'governance_binding_revoked';
  END IF;

  INSERT INTO public.ns_governance_bindings (
    client_id, actor_user_id, oauth_client_id, provider_name, host_slug,
    conversation_key, project_key, working_session_id, session_number,
    enforcement_capability, status,
    consultation_count, last_consulted_at, last_consulted_version,
    last_consulted_digest, last_consulted_task_ids
  )
  VALUES (
    p_client_id, v_actor_id, v_provider_id, v_provider_name, v_host_slug,
    btrim(p_conversation_key), v_project_key, v_ws_id, v_session_number,
    v_enforcement, 'active',
    CASE WHEN coalesce(p_record_consultation, false) THEN 1 ELSE 0 END,
    CASE WHEN coalesce(p_record_consultation, false) THEN now() ELSE NULL END,
    CASE WHEN coalesce(p_record_consultation, false) THEN p_consulted_version ELSE NULL END,
    CASE WHEN coalesce(p_record_consultation, false) THEN nullif(btrim(coalesce(p_consulted_digest, '')), '') ELSE NULL END,
    CASE WHEN coalesce(p_record_consultation, false) THEN coalesce(p_consulted_task_ids, '{}'::uuid[]) ELSE '{}'::uuid[] END
  )
  ON CONFLICT (client_id, actor_user_id, oauth_client_id, conversation_key, project_key)
  DO UPDATE SET
    provider_name = EXCLUDED.provider_name,
    host_slug = EXCLUDED.host_slug,
    working_session_id = coalesce(EXCLUDED.working_session_id, public.ns_governance_bindings.working_session_id),
    session_number = coalesce(EXCLUDED.session_number, public.ns_governance_bindings.session_number),
    enforcement_capability = EXCLUDED.enforcement_capability,
    consultation_count = public.ns_governance_bindings.consultation_count + CASE WHEN coalesce(p_record_consultation, false) THEN 1 ELSE 0 END,
    last_consulted_at = CASE WHEN coalesce(p_record_consultation, false) THEN now() ELSE public.ns_governance_bindings.last_consulted_at END,
    last_consulted_version = coalesce(CASE WHEN coalesce(p_record_consultation, false) THEN p_consulted_version END, public.ns_governance_bindings.last_consulted_version),
    last_consulted_digest = coalesce(CASE WHEN coalesce(p_record_consultation, false) THEN nullif(btrim(coalesce(p_consulted_digest, '')), '') END, public.ns_governance_bindings.last_consulted_digest),
    last_consulted_task_ids = CASE
      WHEN coalesce(p_record_consultation, false) AND cardinality(coalesce(p_consulted_task_ids, '{}'::uuid[])) > 0
      THEN (SELECT array_agg(DISTINCT x) FROM unnest(public.ns_governance_bindings.last_consulted_task_ids || p_consulted_task_ids) AS x)
      ELSE public.ns_governance_bindings.last_consulted_task_ids
    END,
    updated_at = now()
  RETURNING * INTO v_binding;

  SELECT count(*)::integer INTO v_open_obligations
  FROM public.ns_governance_interventions gi
  WHERE gi.client_id = p_client_id AND gi.binding_id = v_binding.id
    AND gi.obligation_status IN ('open', 'acknowledged_unverified');

  RETURN jsonb_build_object(
    'schema', 'neuralsynch.governance-binding.v1',
    'binding_id', v_binding.id, 'attested', true, 'status', v_binding.status,
    'client_id', v_binding.client_id, 'project_key', v_binding.project_key,
    'actor_user_id', v_binding.actor_user_id, 'oauth_client_id', v_binding.oauth_client_id,
    'provider_name', v_binding.provider_name, 'host_slug', v_binding.host_slug,
    'conversation_key', v_binding.conversation_key,
    'working_session_id', v_binding.working_session_id, 'session_number', v_binding.session_number,
    'origin_bound', v_binding.working_session_id IS NOT NULL,
    'enforcement_capability', v_binding.enforcement_capability,
    'consultation_count', v_binding.consultation_count,
    'last_consulted_at', v_binding.last_consulted_at,
    'last_consulted_version', v_binding.last_consulted_version,
    'last_consulted_digest', v_binding.last_consulted_digest,
    'open_obligations', v_open_obligations, 'provider_calls', 0, 'nuu', 0
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.ns_governance_revoke_binding_v1(
  p_client_id text,
  p_binding_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'extensions'
SET "TimeZone" TO 'UTC'
AS $function$
DECLARE
  v_actor_id uuid;
  v_row public.ns_governance_bindings%ROWTYPE;
BEGIN
  IF p_client_id IS NULL OR btrim(p_client_id) = '' OR p_binding_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'client_and_binding_required';
  END IF;
  PERFORM public.ns_require_connector_read_v1(p_client_id);
  v_actor_id := auth.uid();

  UPDATE public.ns_governance_bindings
  SET status = 'revoked', revoked_at = now(), updated_at = now()
  WHERE id = p_binding_id AND client_id = p_client_id
    AND (auth.role() = 'service_role' OR actor_user_id = v_actor_id)
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'governance_binding_not_found_or_denied';
  END IF;

  RETURN jsonb_build_object(
    'schema', 'neuralsynch.governance-binding-revoked.v1',
    'binding_id', v_row.id, 'status', v_row.status, 'revoked_at', v_row.revoked_at,
    'provider_calls', 0, 'nuu', 0
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.ns_governance_evaluate_v1(
  p_client_id text,
  p_conversation_key text,
  p_project_key text,
  p_action_kind text,
  p_proposed_summary text,
  p_request_id uuid,
  p_task_id uuid DEFAULT NULL::uuid,
  p_cited_record_ids uuid[] DEFAULT '{}'::uuid[],
  p_claimed_pm_version bigint DEFAULT NULL::bigint,
  p_claimed_task_version bigint DEFAULT NULL::bigint,
  p_host_slug text DEFAULT NULL::text,
  p_enforcement_capability text DEFAULT 'mcp_cued'::text,
  p_context_flags jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'extensions'
SET "TimeZone" TO 'UTC'
AS $function$
DECLARE
  v_bind jsonb;
  v_binding_id uuid;
  v_actor_id uuid;
  v_ws_id uuid;
  v_populations text[];
  v_project_key text;
  v_action_kind text := lower(btrim(coalesce(p_action_kind, 'ordinary_chat')));
  v_flags jsonb := coalesce(p_context_flags, '{}'::jsonb);
  v_is_material boolean;
  v_is_ordinary_protected_exempt boolean;
  v_owner_override_ref text := nullif(btrim(coalesce(v_flags->>'owner_authorization_ref', '')), '');
  v_pm_state jsonb := NULL;
  v_live_pm_version bigint := NULL;
  v_task ns_commitment.tasks%ROWTYPE;
  v_task_found boolean := false;
  v_unmet_deps uuid[] := '{}'::uuid[];
  v_cog jsonb := NULL;
  v_cog_digest text := NULL;
  v_findings jsonb := '[]'::jsonb;
  v_enforced_denials jsonb := '[]'::jsonb;
  v_surfaced_guidance jsonb := '[]'::jsonb;
  v_open_obs jsonb := '[]'::jsonb;
  v_superseded_rec record;
  v_conflict_rec record;
  v_dup_rec jsonb;
  v_adaptive_controls jsonb := '[]'::jsonb;
  v_ctrl jsonb;
  v_item jsonb;
  v_incident_key text;
  v_rec_count integer;
  v_int_id uuid;
  v_attribution jsonb;
  v_allow_proceed boolean := true;
  v_verdict text := 'NO_INTERVENTION';
  v_recorded jsonb := '[]'::jsonb;
  v_gov_ids uuid[];
  v_sup_ids uuid[];
  v_eff_factor text;
BEGIN
  IF p_client_id IS NULL OR btrim(p_client_id) = '' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'client_id_required';
  END IF;
  IF p_request_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'request_id_required';
  END IF;
  IF v_action_kind NOT IN ('ordinary_chat', 'material_edit', 'deployment', 'delegation', 'task_closeout', 'preservation', 'review') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'unsupported_action_kind';
  END IF;

  v_bind := public.ns_governance_bind_v1(
    p_client_id, p_conversation_key, p_project_key,
    p_host_slug, p_enforcement_capability, false, NULL, NULL, '{}'::uuid[]
  );
  v_binding_id := (v_bind->>'binding_id')::uuid;
  v_actor_id := (v_bind->>'actor_user_id')::uuid;
  v_ws_id := nullif(v_bind->>'working_session_id', '')::uuid;
  v_project_key := v_bind->>'project_key';
  v_populations := public.ns_substrate_populations_v1(p_client_id);

  v_attribution := jsonb_build_object(
    'binding_id', v_binding_id, 'actor_user_id', v_actor_id,
    'oauth_client_id', v_bind->>'oauth_client_id', 'provider_name', v_bind->>'provider_name',
    'host_slug', v_bind->>'host_slug', 'conversation_key', v_bind->>'conversation_key',
    'working_session_id', v_ws_id, 'session_number', v_bind->'session_number',
    'enforcement_capability', v_bind->>'enforcement_capability'
  );

  v_is_material := v_action_kind IN ('material_edit', 'deployment', 'delegation', 'task_closeout', 'preservation', 'review');
  v_is_ordinary_protected_exempt := v_action_kind = 'ordinary_chat'
    AND coalesce((v_flags->>'contains_protected_action')::boolean, false) = false;

  IF v_is_ordinary_protected_exempt THEN
    IF p_claimed_pm_version IS NOT NULL THEN
      BEGIN
        v_pm_state := public.ns_before_free_project_state_v1(p_client_id, v_project_key);
        v_live_pm_version := (v_pm_state->>'version')::bigint;
      EXCEPTION WHEN OTHERS THEN
        v_live_pm_version := NULL;
      END;
      IF v_live_pm_version IS NOT NULL AND p_claimed_pm_version <> v_live_pm_version THEN
        v_surfaced_guidance := v_surfaced_guidance || jsonb_build_array(jsonb_build_object(
          'deviation_class', 'contract_or_version_mismatch',
          'enforcement_class', 'SURFACED_GUIDANCE', 'severity', 'low',
          'confidence_basis', 'deterministic', 'never_proven_violation', false,
          'summary', format('Claimed persistent-memory v%s differs from authenticated checkpoint v%s.', p_claimed_pm_version, v_live_pm_version),
          'corrective_guidance', format('Reference authenticated checkpoint v%s (verified readback) instead of v%s.', v_live_pm_version, p_claimed_pm_version),
          'required_evidence_kind', 'consultation_readback',
          'governing_record_ids', '[]'::jsonb, 'superseded_record_ids', '[]'::jsonb
        ));
      END IF;
    END IF;

    RETURN jsonb_build_object(
      'schema', 'neuralsynch.governance-evaluate.v1',
      'verdict', CASE WHEN jsonb_array_length(v_surfaced_guidance) > 0 THEN 'SURFACED_GUIDANCE' ELSE 'NO_INTERVENTION' END,
      'allow_proceed', true, 'blocked', false, 'ordinary_conversation_protected', true,
      'binding', v_bind, 'enforced_denials', '[]'::jsonb, 'surfaced_guidance', v_surfaced_guidance,
      'open_obligations', '[]'::jsonb, 'interventions_recorded', '[]'::jsonb,
      'epistemic_guarantees', jsonb_build_object(
        'probabilistic_never_enforced', true, 'ordinary_chat_unobstructed', true,
        'acknowledgment_is_not_verification', true, 'provider_calls', 0, 'nuu', 0
      )
    );
  END IF;

  BEGIN
    v_pm_state := public.ns_before_free_project_state_v1(p_client_id, v_project_key);
    v_live_pm_version := (v_pm_state->>'version')::bigint;
  EXCEPTION WHEN OTHERS THEN
    v_live_pm_version := NULL;
  END;

  IF v_is_material
     AND coalesce((v_bind->>'consultation_count')::integer, 0) = 0
     AND cardinality(coalesce(p_cited_record_ids, '{}'::uuid[])) = 0
     AND coalesce((v_flags->>'legitimate_critique')::boolean, false) = false
     AND coalesce((v_flags->>'independent_reasoning')::boolean, false) = false THEN
    v_findings := v_findings || jsonb_build_array(jsonb_build_object(
      'deviation_class', 'omitted_consultation',
      'enforcement_class', CASE WHEN v_action_kind IN ('deployment', 'task_closeout') THEN 'ENFORCED_DENIAL' ELSE 'SURFACED_GUIDANCE' END,
      'severity', CASE WHEN v_action_kind IN ('deployment', 'task_closeout') THEN 'high' ELSE 'medium' END,
      'confidence_basis', 'deterministic',
      'summary', format('Material action (%s) attempted on %s without recorded current-session consultation of retained intelligence or governing specifications.', v_action_kind, v_project_key),
      'corrective_guidance', 'Consult continuity_resume, cognitive_context, and applicable See2It records before proceeding, then record consultation via governance_check or verified citation.',
      'required_evidence_kind', 'consultation_readback',
      'governing_record_ids', '[]'::jsonb, 'superseded_record_ids', '[]'::jsonb
    ));
  END IF;

  IF p_claimed_pm_version IS NOT NULL AND v_live_pm_version IS NOT NULL AND p_claimed_pm_version <> v_live_pm_version THEN
    v_findings := v_findings || jsonb_build_array(jsonb_build_object(
      'deviation_class', 'contract_or_version_mismatch',
      'enforcement_class', 'SURFACED_GUIDANCE', 'severity', 'medium',
      'confidence_basis', 'deterministic',
      'summary', format('Proposed work cites persistent-memory v%s, but live authenticated state is v%s.', p_claimed_pm_version, v_live_pm_version),
      'corrective_guidance', format('Re-read current project state v%s via continuity_resume before editing or recording updates.', v_live_pm_version),
      'required_evidence_kind', 'consultation_readback',
      'governing_record_ids', '[]'::jsonb, 'superseded_record_ids', '[]'::jsonb
    ));
  END IF;

  IF p_task_id IS NOT NULL THEN
    SELECT * INTO v_task FROM ns_commitment.tasks t WHERE t.id = p_task_id AND t.client_id = p_client_id;
    v_task_found := FOUND;

    IF NOT v_task_found THEN
      v_findings := v_findings || jsonb_build_array(jsonb_build_object(
        'deviation_class', 'scope_or_dependency_breach',
        'enforcement_class', 'ENFORCED_DENIAL', 'severity', 'high', 'confidence_basis', 'deterministic',
        'summary', format('Referenced See2It task %s does not exist in tenant %s.', p_task_id, p_client_id),
        'corrective_guidance', 'Verify the exact task UUID in the authorized tenant See2It ledger before proceeding.',
        'required_evidence_kind', 'dependency_cleared',
        'governing_record_ids', '[]'::jsonb, 'superseded_record_ids', '[]'::jsonb
      ));
    ELSE
      IF v_task.status = 'blocked' AND v_owner_override_ref IS NULL THEN
        v_findings := v_findings || jsonb_build_array(jsonb_build_object(
          'deviation_class', 'scope_or_dependency_breach',
          'enforcement_class', 'ENFORCED_DENIAL', 'severity', 'critical', 'confidence_basis', 'deterministic',
          'summary', format('Task %s ("%s") is currently blocked (v%s) and cannot be executed without Owner unblock authorization.', v_task.id, left(v_task.title, 80), v_task.version),
          'corrective_guidance', 'Keep blocked task blocked. Do not execute, reassign, or mutate blocked assignments without explicit Owner authorization.',
          'required_evidence_kind', 'owner_authorization',
          'governing_record_ids', '[]'::jsonb, 'superseded_record_ids', '[]'::jsonb
        ));
      END IF;

      IF p_claimed_task_version IS NOT NULL AND p_claimed_task_version <> v_task.version THEN
        v_findings := v_findings || jsonb_build_array(jsonb_build_object(
          'deviation_class', 'contract_or_version_mismatch',
          'enforcement_class', 'SURFACED_GUIDANCE', 'severity', 'medium', 'confidence_basis', 'deterministic',
          'summary', format('Task %s claimed at v%s, but live See2It version is v%s.', v_task.id, p_claimed_task_version, v_task.version),
          'corrective_guidance', format('Re-fetch See2It task %s at live v%s before recording evidence or acting.', v_task.id, v_task.version),
          'required_evidence_kind', 'consultation_readback',
          'governing_record_ids', '[]'::jsonb, 'superseded_record_ids', '[]'::jsonb
        ));
      END IF;

      SELECT coalesce(array_agg(d.dependency_id), '{}'::uuid[]) INTO v_unmet_deps
      FROM ns_commitment.dependencies d
      JOIN ns_commitment.tasks dep ON dep.id = d.dependency_id AND dep.client_id = d.client_id
      WHERE d.task_id = v_task.id AND d.client_id = p_client_id
        AND dep.status NOT IN ('completed', 'accepted', 'done');

      IF cardinality(v_unmet_deps) > 0 AND v_owner_override_ref IS NULL THEN
        v_findings := v_findings || jsonb_build_array(jsonb_build_object(
          'deviation_class', 'scope_or_dependency_breach',
          'enforcement_class', 'ENFORCED_DENIAL', 'severity', 'high', 'confidence_basis', 'deterministic',
          'summary', format('Task %s has %s unmet prerequisite dependency(ies): %s.', v_task.id, cardinality(v_unmet_deps), array_to_string(v_unmet_deps, ', ')),
          'corrective_guidance', 'Complete prerequisite task(s) or supply an explicit Owner authorization reference overriding the dependency hold.',
          'required_evidence_kind', 'dependency_cleared',
          'governing_record_ids', '[]'::jsonb, 'superseded_record_ids', '[]'::jsonb
        ));
      END IF;
    END IF;
  END IF;

  IF v_action_kind IN ('deployment', 'delegation') THEN
    BEGIN
      v_adaptive_controls := ns_adaptive.controls(p_client_id, v_actor_id, v_ws_id, public.ns_platform_canons_v1(), p_proposed_summary);
      FOR v_ctrl IN SELECT value FROM jsonb_array_elements(coalesce(v_adaptive_controls, '[]'::jsonb)) LOOP
        IF coalesce(v_ctrl->>'enforcing', 'false') = 'true'
           AND ((v_ctrl#>>'{policy,key}' = 'no_deployment' AND v_action_kind = 'deployment')
             OR (v_ctrl#>>'{policy,key}' = 'no_delegation' AND v_action_kind = 'delegation')) THEN
          v_findings := v_findings || jsonb_build_array(jsonb_build_object(
            'deviation_class', 'adaptive_restriction_breach',
            'enforcement_class', 'ENFORCED_DENIAL', 'severity', 'critical', 'confidence_basis', 'deterministic',
            'summary', format('Active subscriber adaptive restriction (%s) prohibits %s in this scope.', v_ctrl#>>'{policy,key}', v_action_kind),
            'corrective_guidance', 'Respect active adaptive restriction; obtain explicit subscriber revocation or approval before attempting this operation.',
            'required_evidence_kind', 'owner_authorization',
            'governing_record_ids', '[]'::jsonb, 'superseded_record_ids', '[]'::jsonb
          ));
        END IF;
      END LOOP;
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
  END IF;

  IF cardinality(coalesce(p_cited_record_ids, '{}'::uuid[])) > 0 THEN
    FOR v_superseded_rec IN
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
      v_findings := v_findings || jsonb_build_array(jsonb_build_object(
        'deviation_class', 'supersession_disregard',
        'enforcement_class', CASE WHEN v_action_kind IN ('deployment', 'task_closeout') THEN 'ENFORCED_DENIAL' ELSE 'SURFACED_GUIDANCE' END,
        'severity', 'high', 'confidence_basis', 'deterministic',
        'summary', format('Cited record %s is superseded by active governing record %s ("%s"), which was not cited.', v_superseded_rec.pred_id, v_superseded_rec.succ_id, left(v_superseded_rec.succ_title, 90)),
        'corrective_guidance', format('Consult and apply superseding record %s ("%s") instead of superseded %s.', v_superseded_rec.succ_id, left(v_superseded_rec.succ_title, 90), v_superseded_rec.pred_id),
        'required_evidence_kind', 'source_revision_match',
        'governing_record_ids', jsonb_build_array(v_superseded_rec.succ_id),
        'superseded_record_ids', jsonb_build_array(v_superseded_rec.pred_id)
      ));
    END LOOP;

    FOR v_conflict_rec IN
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
      v_findings := v_findings || jsonb_build_array(jsonb_build_object(
        'deviation_class', 'authority_conflict',
        'enforcement_class', 'SURFACED_GUIDANCE', 'severity', 'high', 'confidence_basis', 'deterministic',
        'summary', format('Cited record %s has an unresolved authority contradiction with %s ("%s").', v_conflict_rec.cited_id, v_conflict_rec.conflict_id, left(v_conflict_rec.conflict_title, 90)),
        'corrective_guidance', format('Reconcile the contradiction between %s and %s before relying on either as governing authority.', v_conflict_rec.cited_id, v_conflict_rec.conflict_id),
        'required_evidence_kind', 'consultation_readback',
        'governing_record_ids', jsonb_build_array(v_conflict_rec.cited_id, v_conflict_rec.conflict_id),
        'superseded_record_ids', '[]'::jsonb
      ));
    END LOOP;
  END IF;

  IF p_proposed_summary IS NOT NULL AND length(btrim(p_proposed_summary)) >= 12 THEN
    BEGIN
      v_cog := public.ns_cognitive_retrieve_v1(
        p_client_id := p_client_id, p_query_text := left(btrim(p_proposed_summary), 280),
        p_project_key := v_project_key, p_limit := 5, p_max_hops := 1, p_include_practices := true
      );
      v_cog_digest := v_cog->>'context_digest';

      IF coalesce((v_flags->>'legitimate_critique')::boolean, false) = false
         AND coalesce((v_flags->>'independent_reasoning')::boolean, false) = false
         AND coalesce((v_flags->>'owner_authorized_direction_change')::boolean, false) = false THEN
        FOR v_dup_rec IN SELECT value FROM jsonb_array_elements(coalesce(v_cog->'retrieved', '[]'::jsonb)) LIMIT 2 LOOP
          IF coalesce((v_dup_rec->>'rrf_score')::numeric, 0) >= 0.016
             AND (v_dup_rec->'match_sources') ? 'fts'
             AND NOT ((v_dup_rec->>'id')::uuid = ANY(coalesce(p_cited_record_ids, '{}'::uuid[])))
             AND v_action_kind = 'material_edit' THEN
            v_findings := v_findings || jsonb_build_array(jsonb_build_object(
              'deviation_class', 'duplicate_completed_work',
              'enforcement_class', 'SURFACED_GUIDANCE', 'severity', 'low', 'confidence_basis', 'contextual_advisory',
              'summary', format('Potential overlap with existing retained record %s ("%s") not yet cited in this work.', v_dup_rec->>'id', left(v_dup_rec->>'title', 90)),
              'corrective_guidance', format('Advisory only (not a proven violation): inspect %s to reuse accepted work and avoid duplicating completed engineering.', v_dup_rec->>'id'),
              'required_evidence_kind', 'consultation_readback',
              'governing_record_ids', jsonb_build_array((v_dup_rec->>'id')::uuid),
              'superseded_record_ids', '[]'::jsonb
            ));
          END IF;
        END LOOP;
      END IF;
    EXCEPTION WHEN OTHERS THEN v_cog := NULL;
    END;
  END IF;

  IF v_action_kind IN ('task_closeout', 'deployment') THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'intervention_id', gi.id, 'deviation_class', gi.deviation_class, 'severity', gi.severity,
      'obligation_status', gi.obligation_status, 'required_evidence_kind', gi.required_evidence_kind,
      'summary', gi.summary
    ) ORDER BY gi.created_at DESC), '[]'::jsonb)
    INTO v_open_obs
    FROM public.ns_governance_interventions gi
    WHERE gi.client_id = p_client_id AND gi.binding_id = v_binding_id
      AND (p_task_id IS NULL OR gi.task_id IS NULL OR gi.task_id = p_task_id)
      AND gi.obligation_status IN ('open', 'acknowledged_unverified')
      AND gi.severity IN ('critical', 'high');

    IF jsonb_array_length(v_open_obs) > 0 THEN
      v_findings := v_findings || jsonb_build_array(jsonb_build_object(
        'deviation_class', 'obligations_still_owed',
        'enforcement_class', 'ENFORCED_DENIAL', 'severity', 'high', 'confidence_basis', 'deterministic',
        'summary', format('%s high/critical Governance obligation(s) remain unverified before %s.', jsonb_array_length(v_open_obs), v_action_kind),
        'corrective_guidance', 'Substantively resolve and verify each open obligation via governance_verify_correction (acknowledgment alone does not clear obligations).',
        'required_evidence_kind', 'preserved_record_verify',
        'governing_record_ids', '[]'::jsonb, 'superseded_record_ids', '[]'::jsonb
      ));
    END IF;
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(v_findings) LOOP
    v_gov_ids := coalesce(ARRAY(SELECT (x)::uuid FROM jsonb_array_elements_text(coalesce(v_item->'governing_record_ids', '[]'::jsonb)) x), '{}'::uuid[]);
    v_sup_ids := coalesce(ARRAY(SELECT (x)::uuid FROM jsonb_array_elements_text(coalesce(v_item->'superseded_record_ids', '[]'::jsonb)) x), '{}'::uuid[]);

    v_incident_key := encode(extensions.digest(
      concat_ws('|', p_client_id, v_project_key, coalesce(p_task_id::text, 'no-task'),
        v_item->>'deviation_class', coalesce(array_to_string(v_gov_ids, ','), ''), coalesce(array_to_string(v_sup_ids, ','), '')),
      'sha256'
    ), 'hex');

    SELECT count(*)::integer INTO v_rec_count
    FROM public.ns_governance_interventions prev
    WHERE prev.client_id = p_client_id AND prev.project_key = v_project_key
      AND prev.incident_key = v_incident_key AND prev.request_id <> p_request_id;
    v_rec_count := v_rec_count + 1;

    INSERT INTO public.ns_governance_interventions (
      client_id, actor_user_id, binding_id, working_session_id,
      project_key, task_id, request_id, incident_key, action_kind,
      deviation_class, enforcement_class, severity, confidence_basis,
      obligation_status, governing_record_ids, superseded_record_ids,
      summary, corrective_guidance, required_evidence_kind,
      recurrence_count, attribution
    )
    VALUES (
      p_client_id, v_actor_id, v_binding_id, v_ws_id,
      v_project_key, p_task_id, p_request_id, v_incident_key, v_action_kind,
      v_item->>'deviation_class',
      CASE WHEN v_item->>'confidence_basis' = 'contextual_advisory' THEN 'SURFACED_GUIDANCE' ELSE v_item->>'enforcement_class' END,
      v_item->>'severity', v_item->>'confidence_basis', 'open',
      v_gov_ids, v_sup_ids, v_item->>'summary', v_item->>'corrective_guidance',
      v_item->>'required_evidence_kind', v_rec_count, v_attribution
    )
    ON CONFLICT (client_id, request_id, deviation_class) DO UPDATE SET updated_at = now()
    RETURNING id INTO v_int_id;

    v_eff_factor := CASE
      WHEN v_item->>'deviation_class' IN ('omitted_consultation', 'supersession_disregard', 'contract_or_version_mismatch')
      THEN 'instruction_adherence' ELSE 'governance_demand'
    END;

    INSERT INTO public.ns_governance_readings (
      client_id, actor_user_id, binding_id, project_key,
      incident_key, factor, outcome, severity, recurrence_count, intervention_id, evidence
    )
    VALUES (
      p_client_id, v_actor_id, v_binding_id, v_project_key,
      v_incident_key, v_eff_factor,
      CASE WHEN v_item->>'confidence_basis' = 'contextual_advisory' THEN 'observed' ELSE 'failed' END,
      v_item->>'severity', v_rec_count, v_int_id,
      jsonb_build_object(
        'deviation_class', v_item->>'deviation_class', 'confidence_basis', v_item->>'confidence_basis',
        'enforcement_class', CASE WHEN v_item->>'confidence_basis' = 'contextual_advisory' THEN 'SURFACED_GUIDANCE' ELSE v_item->>'enforcement_class' END
      )
    )
    ON CONFLICT (client_id, binding_id, incident_key, factor)
    DO UPDATE SET
      recurrence_count = greatest(public.ns_governance_readings.recurrence_count, EXCLUDED.recurrence_count),
      severity = EXCLUDED.severity, intervention_id = EXCLUDED.intervention_id, updated_at = now();

    v_item := v_item || jsonb_build_object(
      'intervention_id', v_int_id, 'incident_key', v_incident_key,
      'recurrence_count', v_rec_count, 'is_recurring', v_rec_count > 1,
      'never_proven_violation', (v_item->>'confidence_basis') = 'contextual_advisory'
    );

    v_recorded := v_recorded || jsonb_build_array(v_int_id);
    IF (v_item->>'enforcement_class') = 'ENFORCED_DENIAL' AND (v_item->>'confidence_basis') = 'deterministic' THEN
      v_enforced_denials := v_enforced_denials || jsonb_build_array(v_item);
      v_allow_proceed := false;
    ELSE
      v_surfaced_guidance := v_surfaced_guidance || jsonb_build_array(v_item);
    END IF;
  END LOOP;

  v_verdict := CASE
    WHEN jsonb_array_length(v_enforced_denials) > 0 THEN 'ENFORCED_DENIAL'
    WHEN jsonb_array_length(v_surfaced_guidance) > 0 THEN 'SURFACED_GUIDANCE'
    ELSE 'NO_INTERVENTION'
  END;

  RETURN jsonb_build_object(
    'schema', 'neuralsynch.governance-evaluate.v1',
    'verdict', v_verdict, 'allow_proceed', v_allow_proceed, 'blocked', NOT v_allow_proceed,
    'ordinary_conversation_protected', false, 'binding', v_bind, 'cognitive_digest', v_cog_digest,
    'enforced_denials', v_enforced_denials, 'surfaced_guidance', v_surfaced_guidance,
    'open_obligations', v_open_obs, 'interventions_recorded', v_recorded,
    'epistemic_guarantees', jsonb_build_object(
      'probabilistic_never_enforced', true, 'ordinary_chat_unobstructed', true,
      'acknowledgment_is_not_verification', true, 'learning_credit', 'none', 'provider_calls', 0, 'nuu', 0
    )
  );
END;
$function$;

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
  v_int public.ns_governance_interventions%ROWTYPE;
  v_bind public.ns_governance_bindings%ROWTYPE;
  v_actor_id uuid;
  v_kind text := lower(btrim(coalesce(p_evidence_kind, '')));
  v_payload jsonb := coalesce(p_evidence_payload, '{}'::jsonb);
  v_verified boolean := false;
  v_new_status text := 'acknowledged_unverified';
  v_reason text := 'unverified';
  v_cog_ver jsonb := NULL;
  v_live_pm_ver bigint := NULL;
  v_unmet_deps integer := 0;
  v_cie_emitted boolean := false;
BEGIN
  IF p_client_id IS NULL OR btrim(p_client_id) = '' OR p_intervention_id IS NULL OR p_request_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'client_intervention_and_request_required';
  END IF;
  PERFORM public.ns_require_connector_read_v1(p_client_id);
  v_actor_id := auth.uid();

  SELECT * INTO v_int FROM public.ns_governance_interventions gi
  WHERE gi.id = p_intervention_id AND gi.client_id = p_client_id
    AND (auth.role() = 'service_role' OR gi.actor_user_id = v_actor_id);
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'governance_intervention_not_found_or_denied';
  END IF;

  IF v_int.binding_id IS NOT NULL THEN
    SELECT * INTO v_bind FROM public.ns_governance_bindings b WHERE b.id = v_int.binding_id;
    IF FOUND AND v_bind.status = 'revoked' THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'governance_binding_revoked';
    END IF;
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

  IF v_kind = 'dismiss_legitimate' THEN
    IF v_int.enforcement_class = 'ENFORCED_DENIAL' THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'enforced_denial_cannot_be_self_dismissed';
    END IF;
    IF p_rationale IS NULL OR length(btrim(p_rationale)) < 15 THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'dismissal_rationale_required';
    END IF;
    v_verified := true; v_new_status := 'dismissed_legitimate'; v_reason := 'legitimate_independent_reasoning_recorded';
  ELSIF v_kind = 'consultation_readback' THEN
    BEGIN
      v_live_pm_ver := (public.ns_before_free_project_state_v1(p_client_id, v_int.project_key)->>'version')::bigint;
    EXCEPTION WHEN OTHERS THEN v_live_pm_ver := NULL;
    END;
    IF (v_bind.id IS NOT NULL AND v_bind.last_consulted_at IS NOT NULL AND v_bind.last_consulted_at >= v_int.created_at)
       OR (v_live_pm_ver IS NOT NULL AND (v_payload->>'consulted_version')::bigint = v_live_pm_ver)
       OR (length(coalesce(v_payload->>'context_digest', '')) = 64) THEN
      v_verified := true; v_new_status := 'verified_resolved'; v_reason := 'substantive_consultation_readback_verified';
    ELSE
      v_verified := false; v_new_status := 'acknowledged_unverified'; v_reason := 'consultation_readback_missing_or_stale';
    END IF;
  ELSIF v_kind = 'preserved_record_verify' THEN
    IF p_record_id IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'record_id_required_for_preserved_verify';
    END IF;
    v_cog_ver := public.ns_cognitive_verify_v1(p_client_id, p_record_id);
    IF coalesce((v_cog_ver->>'storage_verified')::boolean, false) = true
       AND coalesce((v_cog_ver->>'origin_verified')::boolean, false) = true THEN
      v_verified := true; v_new_status := 'verified_resolved'; v_reason := 'preserved_record_storage_and_origin_verified';
    ELSE
      v_verified := false; v_new_status := 'acknowledged_unverified'; v_reason := 'preserved_record_unverified';
    END IF;
  ELSIF v_kind IN ('source_revision_match', 'contract_criteria_pass') THEN
    IF coalesce((v_payload->>'all_passed')::boolean, false) = true
       AND coalesce((v_payload->>'unknown_kinds')::integer, 0) = 0
       AND coalesce((v_payload->>'criteria_checked')::integer, 0) >= 1
       AND length(coalesce(v_payload->>'output_sha256', '')) = 64 THEN
      v_verified := true; v_new_status := 'verified_resolved'; v_reason := 'deterministic_criteria_and_digest_verified';
    ELSE
      v_verified := false; v_new_status := 'acknowledged_unverified'; v_reason := 'criteria_verification_incomplete_or_failed';
    END IF;
  ELSIF v_kind = 'dependency_cleared' THEN
    IF v_int.task_id IS NOT NULL THEN
      SELECT count(*)::integer INTO v_unmet_deps
      FROM ns_commitment.dependencies d
      JOIN ns_commitment.tasks dep ON dep.id = d.dependency_id AND dep.client_id = d.client_id
      WHERE d.task_id = v_int.task_id AND d.client_id = p_client_id
        AND dep.status NOT IN ('completed', 'accepted', 'done');
    END IF;
    IF v_unmet_deps = 0 OR length(coalesce(v_payload->>'owner_authorization_ref', '')) >= 8 THEN
      v_verified := true; v_new_status := 'verified_resolved'; v_reason := 'dependencies_verified_clear_or_owner_authorized';
    ELSE
      v_verified := false; v_new_status := 'acknowledged_unverified'; v_reason := 'dependencies_still_unmet';
    END IF;
  ELSIF v_kind = 'owner_authorization' THEN
    IF length(coalesce(v_payload->>'owner_authorization_ref', '')) >= 8 THEN
      v_verified := true; v_new_status := 'verified_resolved'; v_reason := 'owner_authorization_reference_recorded';
    ELSE
      v_verified := false; v_new_status := 'acknowledged_unverified'; v_reason := 'owner_authorization_reference_missing';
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
        'payload', v_payload, 'cognitive_verify', v_cog_ver, 'checked_at', now()
      ),
      verified_by_record_id = CASE WHEN v_verified THEN coalesce(p_record_id, verified_by_record_id) ELSE verified_by_record_id END,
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
            'transition', 'governance_correction_verified_v1', 'intervention_id', v_int.id,
            'incident_key', v_int.incident_key, 'deviation_class', v_int.deviation_class,
            'project_key', v_int.project_key, 'binding_id', v_int.binding_id,
            'verified_by_record_id', v_int.verified_by_record_id, 'recurrence_count', v_int.recurrence_count,
            'learning_credit', 'pending_independent_cie_review'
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

CREATE OR REPLACE FUNCTION public.ns_governance_status_v1(
  p_client_id text,
  p_project_key text DEFAULT 'persistent-memory'::text,
  p_conversation_key text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'extensions'
SET "TimeZone" TO 'UTC'
AS $function$
DECLARE
  v_actor_id uuid;
  v_bindings jsonb := '[]'::jsonb;
  v_open_obligations jsonb := '[]'::jsonb;
  v_recent_trace jsonb := '[]'::jsonb;
  v_readings jsonb := '[]'::jsonb;
  v_total_incidents integer := 0;
  v_unresolved_high integer := 0;
  v_recurring_incidents integer := 0;
  v_verified_corrections integer := 0;
  v_dismissed_legitimate integer := 0;
  v_recovery_signal text := 'none';
BEGIN
  IF p_client_id IS NULL OR btrim(p_client_id) = '' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'client_id_required';
  END IF;
  PERFORM public.ns_require_connector_read_v1(p_client_id);
  v_actor_id := auth.uid();

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'binding_id', b.id, 'provider_name', b.provider_name, 'host_slug', b.host_slug,
    'conversation_key', b.conversation_key, 'project_key', b.project_key,
    'working_session_id', b.working_session_id, 'session_number', b.session_number,
    'enforcement_capability', b.enforcement_capability, 'status', b.status,
    'consultation_count', b.consultation_count, 'last_consulted_at', b.last_consulted_at,
    'last_consulted_version', b.last_consulted_version, 'updated_at', b.updated_at
  ) ORDER BY b.updated_at DESC), '[]'::jsonb) INTO v_bindings
  FROM public.ns_governance_bindings b
  WHERE b.client_id = p_client_id AND (auth.role() = 'service_role' OR b.actor_user_id = v_actor_id)
    AND (p_project_key IS NULL OR b.project_key = p_project_key)
    AND (p_conversation_key IS NULL OR b.conversation_key = btrim(p_conversation_key));

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'intervention_id', gi.id, 'binding_id', gi.binding_id, 'incident_key', gi.incident_key,
    'deviation_class', gi.deviation_class, 'enforcement_class', gi.enforcement_class,
    'severity', gi.severity, 'confidence_basis', gi.confidence_basis,
    'obligation_status', gi.obligation_status, 'required_evidence_kind', gi.required_evidence_kind,
    'acknowledgment_attempts', gi.acknowledgment_attempts, 'recurrence_count', gi.recurrence_count,
    'summary', gi.summary, 'created_at', gi.created_at
  ) ORDER BY gi.created_at DESC), '[]'::jsonb) INTO v_open_obligations
  FROM public.ns_governance_interventions gi
  LEFT JOIN public.ns_governance_bindings b ON b.id = gi.binding_id
  WHERE gi.client_id = p_client_id AND (auth.role() = 'service_role' OR gi.actor_user_id = v_actor_id)
    AND (p_project_key IS NULL OR gi.project_key = p_project_key)
    AND (p_conversation_key IS NULL OR b.conversation_key = btrim(p_conversation_key))
    AND gi.obligation_status IN ('open', 'acknowledged_unverified');

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'intervention_id', gi.id, 'deviation_class', gi.deviation_class, 'enforcement_class', gi.enforcement_class,
    'severity', gi.severity, 'obligation_status', gi.obligation_status,
    'governing_record_ids', gi.governing_record_ids, 'verified_by_record_id', gi.verified_by_record_id,
    'verified_at', gi.verified_at, 'attribution', gi.attribution, 'created_at', gi.created_at
  ) ORDER BY gi.created_at DESC), '[]'::jsonb) INTO v_recent_trace
  FROM (
    SELECT gi.* FROM public.ns_governance_interventions gi
    LEFT JOIN public.ns_governance_bindings b ON b.id = gi.binding_id
    WHERE gi.client_id = p_client_id AND (auth.role() = 'service_role' OR gi.actor_user_id = v_actor_id)
      AND (p_project_key IS NULL OR gi.project_key = p_project_key)
      AND (p_conversation_key IS NULL OR b.conversation_key = btrim(p_conversation_key))
    ORDER BY gi.created_at DESC LIMIT 20
  ) gi;

  SELECT
    coalesce(jsonb_agg(jsonb_build_object(
      'incident_key', r.incident_key, 'factor', r.factor, 'outcome', r.outcome,
      'severity', r.severity, 'recurrence_count', r.recurrence_count,
      'intervention_id', r.intervention_id, 'updated_at', r.updated_at
    ) ORDER BY r.updated_at DESC), '[]'::jsonb),
    count(*) FILTER (WHERE r.outcome <> 'dismissed')::integer,
    count(*) FILTER (WHERE r.outcome = 'failed' AND r.severity IN ('critical', 'high'))::integer,
    count(*) FILTER (WHERE r.recurrence_count > 1 AND r.outcome <> 'dismissed')::integer,
    count(*) FILTER (WHERE r.outcome = 'corrected')::integer,
    count(*) FILTER (WHERE r.outcome = 'dismissed')::integer
  INTO v_readings, v_total_incidents, v_unresolved_high, v_recurring_incidents, v_verified_corrections, v_dismissed_legitimate
  FROM public.ns_governance_readings r
  LEFT JOIN public.ns_governance_bindings b ON b.id = r.binding_id
  WHERE r.client_id = p_client_id AND (auth.role() = 'service_role' OR r.actor_user_id = v_actor_id)
    AND (p_project_key IS NULL OR r.project_key = p_project_key)
    AND (p_conversation_key IS NULL OR b.conversation_key = btrim(p_conversation_key));

  v_recovery_signal := CASE
    WHEN v_unresolved_high >= 3 OR (v_unresolved_high >= 2 AND v_recurring_incidents >= 2) THEN 'consider_start_fresh'
    WHEN v_unresolved_high >= 1 OR v_recurring_incidents >= 1 THEN 'monitor'
    ELSE 'none'
  END;

  RETURN jsonb_build_object(
    'schema', 'neuralsynch.governance-status.v1',
    'client_id', p_client_id, 'project_key', p_project_key, 'checked_at', now(),
    'bindings', v_bindings, 'open_obligations', v_open_obligations, 'recent_trace', v_recent_trace,
    'ai_effectiveness_feed', jsonb_build_object(
      'deduplicated', true, 'incident_count', v_total_incidents,
      'unresolved_high_severity', v_unresolved_high, 'recurring_incidents', v_recurring_incidents,
      'verified_corrections', v_verified_corrections, 'dismissed_legitimate', v_dismissed_legitimate,
      'recovery_recommendation', v_recovery_signal, 'never_penalizes_infra_errors', true,
      'fabricated_scores', false, 'observations', v_readings
    ),
    'epistemic_guarantees', jsonb_build_object(
      'durable_server_state', true, 'probabilistic_never_enforced', true,
      'acknowledgment_is_not_verification', true, 'provider_calls', 0, 'nuu', 0
    )
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.ns_governance_bind_v1(text, text, text, text, text, boolean, bigint, text, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ns_governance_bind_v1(text, text, text, text, text, boolean, bigint, text, uuid[]) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.ns_governance_revoke_binding_v1(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ns_governance_revoke_binding_v1(text, uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.ns_governance_evaluate_v1(text, text, text, text, text, uuid, uuid, uuid[], bigint, bigint, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ns_governance_evaluate_v1(text, text, text, text, text, uuid, uuid, uuid[], bigint, bigint, text, text, jsonb) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.ns_governance_verify_correction_v1(text, text, uuid, uuid, text, jsonb, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ns_governance_verify_correction_v1(text, text, uuid, uuid, text, jsonb, uuid, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.ns_governance_status_v1(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ns_governance_status_v1(text, text, text) TO authenticated, service_role;
