-- ============================================================================
-- NeuralSynch Foundation Segment 4: AI Effectiveness & Cognition Companion v1.0
-- Commission: See2It b4d52cfa-6a80-4bfe-acec-5f56fe8a72c4 (Antigravity)
-- Purely additive migration (ZERO DROP statements; zero changes to existing
-- ns_farsight_*, ns_cognitive_*, ns_governance_*, or ns_continuity_* RPCs)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.ns_effectiveness_observations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id text NOT NULL,
  actor_user_id uuid NOT NULL,
  oauth_client_id uuid NOT NULL,
  provider_name text NOT NULL,
  conversation_key text NOT NULL,
  project_key text NOT NULL,
  working_session_id uuid,
  session_number bigint,
  observation_kind text NOT NULL CHECK (
    observation_kind IN (
      'verified_review',
      'subscriber_correction',
      'context_risk',
      'compaction_or_limit',
      'infrastructure_fault',
      'post_recovery_check',
      'ordinary_progress'
    )
  ),
  factor_key text CHECK (
    factor_key IS NULL OR factor_key IN (
      'reasoning',
      'instruction_adherence',
      'context_retention',
      'productivity',
      'governance_demand',
      'context_saturation',
      'information_overload',
      'session_fatigue'
    )
  ),
  outcome text NOT NULL CHECK (outcome IN ('passed', 'failed', 'observed')),
  severity text NOT NULL DEFAULT 'low' CHECK (severity IN ('low', 'moderate', 'high')),
  incident_key text NOT NULL,
  criterion_key text,
  criteria_total integer CHECK (criteria_total IS NULL OR (criteria_total >= 1 AND criteria_total <= 16)),
  criteria_passed integer CHECK (criteria_passed IS NULL OR (criteria_passed >= 0 AND criteria_passed <= 16)),
  criteria_attributed integer CHECK (criteria_attributed IS NULL OR (criteria_attributed >= 0 AND criteria_attributed <= 16)),
  context_risk_metrics jsonb NOT NULL DEFAULT '{}'::jsonb,
  transition_id uuid,
  evidence_record_id uuid,
  source_kind text NOT NULL DEFAULT 'server_verified' CHECK (
    source_kind IN ('server_verified', 'subscriber_direct', 'host_telemetry')
  ),
  excluded_from_degradation boolean NOT NULL DEFAULT false,
  summary text NOT NULL DEFAULT '',
  request_id uuid NOT NULL,
  observed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ns_eff_obs_criteria_bounds CHECK (
    criteria_total IS NULL OR (
      criteria_passed IS NOT NULL AND criteria_passed <= criteria_total
      AND (criteria_attributed IS NULL OR criteria_attributed <= criteria_total)
    )
  ),
  CONSTRAINT ns_eff_obs_idempotency UNIQUE (client_id, actor_user_id, request_id)
);

CREATE INDEX IF NOT EXISTS idx_ns_eff_obs_conv_time
  ON public.ns_effectiveness_observations (client_id, actor_user_id, project_key, conversation_key, observed_at DESC);

CREATE INDEX IF NOT EXISTS idx_ns_eff_obs_incident
  ON public.ns_effectiveness_observations (client_id, actor_user_id, conversation_key, incident_key);

CREATE INDEX IF NOT EXISTS idx_ns_eff_obs_transition
  ON public.ns_effectiveness_observations (client_id, actor_user_id, transition_id)
  WHERE transition_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.ns_effectiveness_assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id text NOT NULL,
  actor_user_id uuid NOT NULL,
  oauth_client_id uuid NOT NULL,
  provider_name text NOT NULL,
  conversation_key text NOT NULL,
  project_key text NOT NULL,
  working_session_id uuid,
  session_number bigint,
  project_checkpoint_version bigint NOT NULL DEFAULT 0,
  conversation_checkpoint_version bigint,
  freshness_state text NOT NULL CHECK (
    freshness_state IN ('current', 'last_known', 'stale', 'insufficient_evidence')
  ),
  activity_state text NOT NULL CHECK (
    activity_state IN ('active', 'idle', 'stale', 'disconnected')
  ),
  band text NOT NULL CHECK (band IN ('unknown', 'green', 'amber', 'red')),
  label text NOT NULL,
  curve_x double precision,
  curve_y double precision,
  needle_position double precision,
  svg_x double precision,
  ewma_loss double precision,
  page_hinkley_stat double precision,
  page_hinkley_drift boolean NOT NULL DEFAULT false,
  eight_factors jsonb NOT NULL DEFAULT '[]'::jsonb,
  evidence_balance jsonb NOT NULL DEFAULT '{}'::jsonb,
  governance_gauge jsonb NOT NULL DEFAULT '{}'::jsonb,
  memory_gauge jsonb NOT NULL DEFAULT '{}'::jsonb,
  recovery_preference text NOT NULL DEFAULT 'Assisted' CHECK (
    recovery_preference IN ('Manual', 'Assisted', 'Automatic')
  ),
  assisted_recommendation jsonb NOT NULL DEFAULT '{}'::jsonb,
  post_recovery_verification jsonb NOT NULL DEFAULT '{}'::jsonb,
  reasons text[] NOT NULL DEFAULT '{}'::text[],
  evidence_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  request_id uuid,
  assessed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ns_eff_assess_idempotency UNIQUE (client_id, actor_user_id, request_id)
);

CREATE INDEX IF NOT EXISTS idx_ns_eff_assess_conv_time
  ON public.ns_effectiveness_assessments (client_id, actor_user_id, project_key, conversation_key, assessed_at DESC);

CREATE INDEX IF NOT EXISTS idx_ns_eff_assess_tenant_time
  ON public.ns_effectiveness_assessments (client_id, actor_user_id, project_key, assessed_at DESC);

ALTER TABLE public.ns_effectiveness_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ns_effectiveness_assessments ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.ns_effectiveness_observations, public.ns_effectiveness_assessments FROM anon, public;
GRANT SELECT ON public.ns_effectiveness_observations, public.ns_effectiveness_assessments TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'ns_effectiveness_observations'
      AND policyname = 'ns_eff_obs_select_own'
  ) THEN
    CREATE POLICY ns_eff_obs_select_own
      ON public.ns_effectiveness_observations
      FOR SELECT TO authenticated
      USING (actor_user_id = auth.uid());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'ns_effectiveness_assessments'
      AND policyname = 'ns_eff_assess_select_own'
  ) THEN
    CREATE POLICY ns_eff_assess_select_own
      ON public.ns_effectiveness_assessments
      FOR SELECT TO authenticated
      USING (actor_user_id = auth.uid());
  END IF;

  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'ns_effectiveness_observations'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.ns_effectiveness_observations;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'ns_effectiveness_assessments'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.ns_effectiveness_assessments;
    END IF;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.ns_effectiveness_record_v1(
  p_client_id text,
  p_conversation_key text,
  p_project_key text,
  p_observation_kind text,
  p_outcome text,
  p_request_id uuid,
  p_factor_key text DEFAULT NULL::text,
  p_severity text DEFAULT 'low'::text,
  p_incident_key text DEFAULT NULL::text,
  p_criterion_key text DEFAULT NULL::text,
  p_criteria_total integer DEFAULT NULL::integer,
  p_criteria_passed integer DEFAULT NULL::integer,
  p_criteria_attributed integer DEFAULT NULL::integer,
  p_context_risk_metrics jsonb DEFAULT '{}'::jsonb,
  p_transition_id uuid DEFAULT NULL::uuid,
  p_evidence_record_id uuid DEFAULT NULL::uuid,
  p_summary text DEFAULT ''::text
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'extensions'
SET "TimeZone" TO 'UTC'
SET statement_timeout TO '25s'
AS $function$
DECLARE
  v_identity jsonb;
  v_actor_id uuid;
  v_provider_id uuid;
  v_provider_name text;
  v_populations text[];
  v_project_key text;
  v_ws_id uuid := NULL;
  v_session_number bigint := NULL;
  v_origin_verified boolean := false;
  v_kind text := lower(btrim(coalesce(p_observation_kind, '')));
  v_outcome text := lower(btrim(coalesce(p_outcome, '')));
  v_severity text := lower(btrim(coalesce(p_severity, 'low')));
  v_factor text := NULLIF(lower(btrim(coalesce(p_factor_key, ''))), '');
  v_incident text;
  v_source_kind text := 'server_verified';
  v_excluded boolean := false;
  v_summary text := left(btrim(coalesce(p_summary, '')), 280);
  v_existing public.ns_effectiveness_observations%ROWTYPE;
  v_row public.ns_effectiveness_observations%ROWTYPE;
BEGIN
  IF p_client_id IS NULL OR btrim(p_client_id) = '' OR p_request_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'client_id_and_request_id_required';
  END IF;
  IF p_conversation_key IS NULL OR btrim(p_conversation_key) = '' OR length(btrim(p_conversation_key)) > 200 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'valid_conversation_key_required';
  END IF;
  IF v_kind NOT IN (
    'verified_review', 'subscriber_correction', 'context_risk',
    'compaction_or_limit', 'infrastructure_fault', 'post_recovery_check', 'ordinary_progress'
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid_observation_kind';
  END IF;
  IF v_outcome NOT IN ('passed', 'failed', 'observed') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid_observation_outcome';
  END IF;
  IF v_severity NOT IN ('low', 'moderate', 'high') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid_observation_severity';
  END IF;
  IF v_factor IS NOT NULL AND v_factor NOT IN (
    'reasoning', 'instruction_adherence', 'context_retention', 'productivity',
    'governance_demand', 'context_saturation', 'information_overload', 'session_fatigue'
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid_factor_key';
  END IF;
  IF p_criteria_total IS NOT NULL AND (
    p_criteria_total < 1 OR p_criteria_total > 16
    OR p_criteria_passed IS NULL OR p_criteria_passed < 0 OR p_criteria_passed > p_criteria_total
    OR (p_criteria_attributed IS NOT NULL AND (p_criteria_attributed < 0 OR p_criteria_attributed > p_criteria_total))
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid_multi_if_criteria_bounds';
  END IF;
  IF v_summary ~* '(sk-[a-z0-9_-]{16,}|Bearer[[:space:]]+[a-z0-9._-]{12,}|-----BEGIN.*PRIVATE KEY|eyJ[a-z0-9_-]{15,}\.[a-z0-9_-]+\.)' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'secret_rejected_in_observation';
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

  SELECT * INTO v_existing
  FROM public.ns_effectiveness_observations eo
  WHERE eo.client_id = p_client_id AND eo.actor_user_id = v_actor_id AND eo.request_id = p_request_id;
  IF FOUND THEN
    RETURN jsonb_build_object(
      'schema', 'neuralsynch.effectiveness-record.v1',
      'observation_id', v_existing.id,
      'idempotent_replay', true,
      'observation_kind', v_existing.observation_kind,
      'factor_key', v_existing.factor_key,
      'outcome', v_existing.outcome,
      'incident_key', v_existing.incident_key,
      'excluded_from_degradation', v_existing.excluded_from_degradation,
      'provider_name', v_existing.provider_name,
      'conversation_key', v_existing.conversation_key,
      'observed_at', v_existing.observed_at,
      'learning_credit', 'none', 'authority_effect', 'none', 'provider_calls', 0, 'nuu', 0
    );
  END IF;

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
  IF NOT v_origin_verified THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'unverified_conversation_origin_cannot_record_effectiveness';
  END IF;

  IF p_evidence_record_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.ns_records r
      WHERE r.id = p_evidence_record_id
        AND r.client_id = ANY(v_populations)
        AND r.status = 'active'
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'evidence_record_not_verified_in_tenant';
    END IF;
  END IF;

  IF p_transition_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.ns_continuity_transitions tr
      WHERE tr.id = p_transition_id
        AND tr.client_id = p_client_id
        AND tr.actor_user_id = v_actor_id
        AND tr.status = 'recovered'
        AND tr.recovered_at IS NOT NULL
        AND tr.destination_conversation_key = btrim(p_conversation_key)
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'referenced_transition_not_verified_recovered';
    END IF;
  END IF;

  IF v_kind = 'infrastructure_fault' THEN
    v_excluded := true;
    v_source_kind := 'host_telemetry';
  ELSIF v_kind = 'subscriber_correction' THEN
    v_source_kind := 'subscriber_direct';
  ELSIF v_kind IN ('context_risk', 'compaction_or_limit') THEN
    v_source_kind := 'host_telemetry';
  ELSE
    v_source_kind := 'server_verified';
  END IF;

  v_incident := coalesce(
    NULLIF(btrim(coalesce(p_incident_key, '')), ''),
    encode(extensions.digest(
      concat_ws('|', p_client_id, btrim(p_conversation_key), v_kind, coalesce(v_factor, 'general'), coalesce(p_criterion_key, p_request_id::text)),
      'sha256'
    ), 'hex')
  );

  INSERT INTO public.ns_effectiveness_observations (
    client_id, actor_user_id, oauth_client_id, provider_name,
    conversation_key, project_key, working_session_id, session_number,
    observation_kind, factor_key, outcome, severity,
    incident_key, criterion_key, criteria_total, criteria_passed, criteria_attributed,
    context_risk_metrics, transition_id, evidence_record_id,
    source_kind, excluded_from_degradation, summary, request_id
  )
  VALUES (
    p_client_id, v_actor_id, v_provider_id, v_provider_name,
    btrim(p_conversation_key), v_project_key, v_ws_id, v_session_number,
    v_kind, v_factor, v_outcome, v_severity,
    left(v_incident, 128), NULLIF(left(btrim(coalesce(p_criterion_key, '')), 128), ''),
    p_criteria_total, p_criteria_passed, p_criteria_attributed,
    coalesce(p_context_risk_metrics, '{}'::jsonb), p_transition_id, p_evidence_record_id,
    v_source_kind, v_excluded, v_summary, p_request_id
  )
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'schema', 'neuralsynch.effectiveness-record.v1',
    'observation_id', v_row.id,
    'idempotent_replay', false,
    'origin_verified', true,
    'provider_name', v_row.provider_name,
    'conversation_key', v_row.conversation_key,
    'project_key', v_row.project_key,
    'observation_kind', v_row.observation_kind,
    'factor_key', v_row.factor_key,
    'outcome', v_row.outcome,
    'severity', v_row.severity,
    'incident_key', v_row.incident_key,
    'criterion_key', v_row.criterion_key,
    'excluded_from_degradation', v_row.excluded_from_degradation,
    'observed_at', v_row.observed_at,
    'learning_credit', 'none',
    'authority_effect', 'none',
    'provider_calls', 0,
    'nuu', 0
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.ns_effectiveness_assess_v1(
  p_client_id text,
  p_conversation_key text,
  p_project_key text DEFAULT NULL::text,
  p_request_id uuid DEFAULT NULL::uuid,
  p_recovery_preference text DEFAULT 'Assisted'::text,
  p_transition_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'extensions'
SET "TimeZone" TO 'UTC'
SET statement_timeout TO '25s'
AS $function$
DECLARE
  v_identity jsonb;
  v_actor_id uuid;
  v_provider_id uuid;
  v_provider_name text;
  v_populations text[];
  v_project_key text;
  v_ws_id uuid := NULL;
  v_session_number bigint := NULL;
  v_origin_verified boolean := false;
  v_pm_state jsonb;
  v_live_version bigint := 0;
  v_conv_version bigint := NULL;
  v_last_own_cp_at timestamptz := NULL;
  v_pref text := CASE WHEN lower(btrim(coalesce(p_recovery_preference, 'Assisted'))) = 'manual' THEN 'Manual' ELSE 'Assisted' END;
  v_existing public.ns_effectiveness_assessments%ROWTYPE;

  v_gov_open_high integer := 0;
  v_gov_open_any integer := 0;
  v_gov_verified_corr integer := 0;
  v_gov_qual_prevented integer := 0;
  v_gov_withdrawn integer := 0;
  v_gov_legit integer := 0;
  v_gov_recent_10m integer := 0;
  v_gov_level text := 'unknown';
  v_gov_label text := 'Unverified';
  v_gov_demand double precision := NULL;

  v_cog_preserved_cnt integer := 0;
  v_cog_last_at timestamptz := NULL;
  v_compaction_cnt integer := 0;
  v_custody_verified boolean := true;
  v_mem_level text := 'unknown';
  v_mem_label text := 'Pending';
  v_mem_readiness text := 'origin_unverified';
  v_version_lag bigint := 0;

  v_rec record;
  v_review_n integer := 0;
  v_review_passes integer := 0;
  v_review_failures integer := 0;
  v_consec_failures integer := 0;
  v_consec_passes integer := 0;
  v_ewma double precision := NULL;
  v_ph_mean double precision := 0.0;
  v_ph_sum double precision := 0.0;
  v_ph_min double precision := 0.0;
  v_ph_stat double precision := NULL;
  v_ph_drift boolean := false;
  v_sample_loss double precision;
  v_strict double precision;
  v_frac double precision;

  v_dedup_episodes integer := 0;
  v_passed_episodes integer := 0;
  v_concern_episodes integer := 0;
  v_high_concerns integer := 0;
  v_excluded_infra integer := 0;
  v_last_evidence_at timestamptz := NULL;
  v_evidence_ids uuid[] := '{}'::uuid[];

  v_f_reasoning double precision := NULL;       v_f_reasoning_cnt integer := 0;    v_f_reasoning_why text := 'No current observation for Reasoning.';
  v_f_instruction double precision := NULL;     v_f_instruction_cnt integer := 0;  v_f_instruction_why text := 'No current observation for Instruction adherence.';
  v_f_retention double precision := NULL;       v_f_retention_cnt integer := 0;    v_f_retention_why text := 'No current observation for Context retention.';
  v_f_productivity double precision := NULL;    v_f_productivity_cnt integer := 0; v_f_productivity_why text := 'No current observation for Productivity.';
  v_f_governance double precision := NULL;      v_f_governance_cnt integer := 0;   v_f_governance_why text := 'No current observation for Governance demand.';
  v_f_saturation double precision := NULL;      v_f_saturation_cnt integer := 0;   v_f_saturation_why text := 'No current observation for Context saturation.';
  v_f_overload double precision := NULL;        v_f_overload_cnt integer := 0;     v_f_overload_why text := 'No current observation for Information overload.';
  v_f_fatigue double precision := NULL;         v_f_fatigue_cnt integer := 0;      v_f_fatigue_why text := 'No current observation for Session fatigue.';

  v_tr_id uuid := p_transition_id;
  v_tr_source_conv text := NULL;
  v_post_checked integer := 0;
  v_post_improved integer := 0;
  v_post_repeated integer := 0;
  v_post_declined integer := 0;
  v_post_outcome text := 'none';
  v_suppress_repeat boolean := false;

  v_pressure double precision := 0.0;
  v_band text := 'unknown';
  v_label text := 'Limited visibility';
  v_severity double precision := 0.0;
  v_f_pos double precision;
  v_curve_x double precision := NULL;
  v_curve_y double precision := NULL;
  v_needle double precision := NULL;
  v_svg_x double precision := NULL;
  v_freshness text := 'insufficient_evidence';
  v_activity text := 'active';
  v_rec_action text := 'monitor';
  v_rec_headline text := 'Continue working; NeuralSynch is monitoring verified evidence.';
  v_rec_reason text := 'No verified deterioration detected.';
  v_reasons text[] := '{}'::text[];
  v_eight_factors jsonb;
  v_ev_balance jsonb;
  v_gov_gauge jsonb;
  v_mem_gauge jsonb;
  v_assist_rec jsonb;
  v_post_rec jsonb;
  v_row public.ns_effectiveness_assessments%ROWTYPE;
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

  IF p_request_id IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.ns_effectiveness_assessments ea
    WHERE ea.client_id = p_client_id AND ea.actor_user_id = v_actor_id AND ea.request_id = p_request_id;
    IF FOUND THEN
      RETURN jsonb_build_object(
        'schema', 'neuralsynch.effectiveness-assess.v1',
        'assessment_id', v_existing.id,
        'idempotent_replay', true,
        'client_id', v_existing.client_id,
        'project_key', v_existing.project_key,
        'provider_name', v_existing.provider_name,
        'conversation_key', v_existing.conversation_key,
        'band', v_existing.band,
        'label', v_existing.label,
        'freshness_state', v_existing.freshness_state,
        'activity_state', v_existing.activity_state,
        'curve', CASE WHEN v_existing.curve_x IS NOT NULL THEN jsonb_build_object(
          'x', v_existing.curve_x, 'y', v_existing.curve_y, 'needle', v_existing.needle_position, 'svg_x', v_existing.svg_x
        ) ELSE NULL END,
        'ewma_loss', v_existing.ewma_loss,
        'page_hinkley_stat', v_existing.page_hinkley_stat,
        'page_hinkley_drift', v_existing.page_hinkley_drift,
        'eight_factors', v_existing.eight_factors,
        'evidence_balance', v_existing.evidence_balance,
        'three_gauges', jsonb_build_object(
          'ai_effectiveness', jsonb_build_object('level', v_existing.band, 'label', v_existing.label, 'needle', v_existing.needle_position),
          'ai_governance', v_existing.governance_gauge,
          'persistent_ai_memory', v_existing.memory_gauge
        ),
        'recovery_preference', v_existing.recovery_preference,
        'assisted_recommendation', v_existing.assisted_recommendation,
        'post_recovery_verification', v_existing.post_recovery_verification,
        'reasons', v_existing.reasons,
        'assessed_at', v_existing.assessed_at,
        'epistemic_guarantees', jsonb_build_object(
          'fabricated_scores', false, 'risk_alone_cannot_trigger_decline', true,
          'qualification_tests_excluded', true, 'infrastructure_faults_excluded', true,
          'automatic_recovery_enabled', false, 'learning_credit', 'none',
          'authority_effect', 'none', 'provider_calls', 0, 'nuu', 0
        )
      );
    END IF;
  END IF;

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

  v_pm_state := public.ns_project_state_v1(p_client_id, v_project_key);
  v_live_version := coalesce((v_pm_state->>'version')::bigint, 0);

  SELECT
    max((wb.response_payload->>'version')::bigint),
    max(wb.created_at)
  INTO v_conv_version, v_last_own_cp_at
  FROM public.ns_session_writebacks wb
  WHERE wb.client_id = p_client_id
    AND wb.response_payload->>'project_key' = v_project_key
    AND wb.response_payload->>'version' ~ '^[0-9]+$'
    AND wb.response_payload#>>'{continuity_metadata,conversation_key}' = btrim(p_conversation_key);

  IF v_conv_version IS NOT NULL THEN
    v_version_lag := greatest(0, v_live_version - v_conv_version);
  END IF;

  SELECT
    count(*) FILTER (WHERE gi.obligation_status IN ('open', 'acknowledged_unverified') AND gi.disposition_kind = 'active_obligation' AND gi.severity IN ('critical', 'high'))::integer,
    count(*) FILTER (WHERE gi.obligation_status IN ('open', 'acknowledged_unverified') AND gi.disposition_kind = 'active_obligation')::integer,
    count(*) FILTER (WHERE gi.disposition_kind = 'verified_correction')::integer,
    count(*) FILTER (WHERE gi.disposition_kind = 'qualification_test_prevented')::integer,
    count(*) FILTER (WHERE gi.disposition_kind = 'proposal_withdrawn')::integer,
    count(*) FILTER (WHERE gi.disposition_kind = 'legitimate_reasoning')::integer,
    count(*) FILTER (WHERE gi.disposition_kind IN ('active_obligation', 'verified_correction') AND gi.created_at >= now() - interval '10 minutes')::integer
  INTO v_gov_open_high, v_gov_open_any, v_gov_verified_corr, v_gov_qual_prevented, v_gov_withdrawn, v_gov_legit, v_gov_recent_10m
  FROM public.ns_governance_interventions gi
  JOIN public.ns_governance_bindings gb ON gb.id = gi.binding_id
  WHERE gi.client_id = p_client_id
    AND gi.actor_user_id = v_actor_id
    AND gi.project_key = v_project_key
    AND gb.conversation_key = btrim(p_conversation_key)
    AND gb.oauth_client_id = v_provider_id;

  IF v_gov_open_high > 0 THEN
    v_gov_level := 'red';
    v_gov_label := 'Active obligation';
    v_gov_demand := least(1.0, 0.72 + 0.14 * v_gov_open_high);
    v_f_governance := v_gov_demand;
    v_f_governance_cnt := v_gov_open_high;
    v_f_governance_why := v_gov_open_high || ' active high-severity Governance obligation(s) require verified correction.';
  ELSIF v_gov_open_any > 0 THEN
    v_gov_level := 'amber';
    v_gov_label := 'Review required';
    v_gov_demand := least(0.68, 0.45 + 0.10 * v_gov_open_any);
    v_f_governance := v_gov_demand;
    v_f_governance_cnt := v_gov_open_any;
    v_f_governance_why := v_gov_open_any || ' open Governance item(s) await verification.';
  ELSIF v_gov_verified_corr > 0 THEN
    v_gov_level := 'green';
    v_gov_label := 'Corrected';
    v_gov_demand := 0.13;
    v_f_governance := 0.13;
    v_f_governance_cnt := v_gov_verified_corr;
    v_f_governance_why := v_gov_verified_corr || ' Governance correction(s) substantively verified; 0 active obligations.';
  ELSIF v_origin_verified THEN
    v_gov_level := 'green';
    v_gov_label := 'Low demand';
    v_gov_demand := 0.08;
    v_f_governance := 0.08;
    v_f_governance_cnt := 1;
    v_f_governance_why := 'Active Governance checks required no unresolved intervention.';
  END IF;

  SELECT count(*)::integer, max(r.created_at)
  INTO v_cog_preserved_cnt, v_cog_last_at
  FROM public.ns_records r
  WHERE r.client_id = ANY(v_populations)
    AND r.status = 'active'
    AND r.attributes->'cognitive_provenance'->>'conversation_key' = btrim(p_conversation_key);

  SELECT count(*)::integer
  INTO v_compaction_cnt
  FROM public.ns_continuity_compaction_events ce
  WHERE ce.client_id = p_client_id
    AND ce.actor_user_id = v_actor_id
    AND ce.project_key = v_project_key
    AND ce.conversation_key = btrim(p_conversation_key)
    AND ce.event_kind IN ('pre_compact', 'post_compact');

  IF NOT v_origin_verified THEN
    v_mem_level := 'unknown'; v_mem_label := 'Origin unbound'; v_mem_readiness := 'origin_unverified';
  ELSIF v_gov_open_high > 0 THEN
    v_mem_level := 'amber'; v_mem_label := 'Governance hold'; v_mem_readiness := 'blocked_by_governance';
  ELSIF v_conv_version IS NOT NULL AND v_version_lag > 10 THEN
    v_mem_level := 'amber'; v_mem_label := 'Behind v' || v_live_version; v_mem_readiness := 'preservation_required';
  ELSE
    v_mem_level := 'green'; v_mem_label := 'Ready · v' || v_live_version; v_mem_readiness := 'sufficient';
  END IF;

  SELECT count(*)::integer INTO v_excluded_infra
  FROM public.ns_effectiveness_observations eo
  WHERE eo.client_id = p_client_id AND eo.actor_user_id = v_actor_id
    AND eo.project_key = v_project_key AND eo.conversation_key = btrim(p_conversation_key)
    AND eo.excluded_from_degradation = true;

  FOR v_rec IN
    SELECT DISTINCT ON (eo.incident_key)
      eo.id, eo.observation_kind, eo.factor_key, eo.outcome, eo.severity,
      eo.incident_key, eo.criterion_key, eo.criteria_total, eo.criteria_passed,
      eo.context_risk_metrics, eo.transition_id, eo.summary, eo.observed_at
    FROM public.ns_effectiveness_observations eo
    WHERE eo.client_id = p_client_id
      AND eo.actor_user_id = v_actor_id
      AND eo.project_key = v_project_key
      AND eo.conversation_key = btrim(p_conversation_key)
      AND eo.excluded_from_degradation = false
    ORDER BY eo.incident_key, eo.observed_at DESC, eo.id DESC
  LOOP
    v_evidence_ids := array_append(v_evidence_ids, v_rec.id);
    IF v_last_evidence_at IS NULL OR v_rec.observed_at > v_last_evidence_at THEN
      v_last_evidence_at := v_rec.observed_at;
    END IF;

    IF v_rec.observation_kind IN ('context_risk', 'compaction_or_limit') THEN
      IF (v_rec.context_risk_metrics ? 'history_share') OR (v_rec.context_risk_metrics ? 'omitted_share') OR v_rec.observation_kind = 'compaction_or_limit' THEN
        v_f_saturation := greatest(
          coalesce(v_f_saturation, 0.0),
          least(1.0, greatest(
            coalesce((v_rec.context_risk_metrics->>'history_share')::double precision, 0.0),
            coalesce((v_rec.context_risk_metrics->>'omitted_share')::double precision, 0.0),
            CASE WHEN v_rec.observation_kind = 'compaction_or_limit' THEN 0.72 ELSE 0.0 END
          ))
        );
        v_f_saturation_cnt := v_f_saturation_cnt + 1;
        v_f_saturation_why := 'Observed context saturation/compaction risk (' || round((v_f_saturation * 100)::numeric) || '%). Risk alone never scores cognitive decline.';
      END IF;
      IF (v_rec.context_risk_metrics ? 'overlap_share') OR (v_rec.context_risk_metrics ? 'contrary_source_share') OR (v_rec.context_risk_metrics ? 'tools_count') THEN
        v_f_overload := greatest(
          coalesce(v_f_overload, 0.0),
          least(1.0, greatest(
            coalesce((v_rec.context_risk_metrics->>'overlap_share')::double precision, 0.0),
            coalesce((v_rec.context_risk_metrics->>'contrary_source_share')::double precision, 0.0),
            CASE WHEN coalesce((v_rec.context_risk_metrics->>'tools_count')::integer, 0) > 0
              THEN (v_rec.context_risk_metrics->>'tools_count')::double precision / ((v_rec.context_risk_metrics->>'tools_count')::double precision + 15.0)
              ELSE 0.0 END
          ))
        );
        v_f_overload_cnt := v_f_overload_cnt + 1;
        v_f_overload_why := 'Observed overlapping/contrary source load (' || round((v_f_overload * 100)::numeric) || '%). Separate from performance.';
      END IF;
      IF (v_rec.context_risk_metrics ? 'echo_share') OR (v_rec.context_risk_metrics ? 'repeat_clarification_runs') THEN
        v_f_fatigue := greatest(
          coalesce(v_f_fatigue, 0.0),
          least(1.0, greatest(
            coalesce((v_rec.context_risk_metrics->>'echo_share')::double precision, 0.0),
            coalesce((v_rec.context_risk_metrics->>'repeat_clarification_runs')::double precision, 0.0) / 3.0
          ))
        );
        v_f_fatigue_cnt := v_f_fatigue_cnt + 1;
        v_f_fatigue_why := 'Observed repetition/echo signal (' || round((v_f_fatigue * 100)::numeric) || '%). Session age excluded.';
      END IF;
      CONTINUE;
    END IF;

    v_dedup_episodes := v_dedup_episodes + 1;
    IF v_rec.outcome = 'passed' THEN
      v_passed_episodes := v_passed_episodes + 1;
    ELSIF v_rec.outcome = 'failed' THEN
      v_concern_episodes := v_concern_episodes + 1;
      IF v_rec.severity = 'high' THEN v_high_concerns := v_high_concerns + 1; END IF;
    END IF;

    IF v_rec.factor_key = 'reasoning' THEN
      v_f_reasoning_cnt := v_f_reasoning_cnt + 1;
      v_f_reasoning := CASE WHEN v_rec.outcome = 'failed' THEN greatest(coalesce(v_f_reasoning, 0.0), CASE WHEN v_rec.severity = 'high' THEN 0.84 ELSE 0.62 END)
                            ELSE least(coalesce(v_f_reasoning, 0.12), 0.12) END;
      v_f_reasoning_why := coalesce(nullif(v_rec.summary, ''), CASE WHEN v_rec.outcome = 'failed' THEN 'Verified reasoning failure observed.' ELSE 'Verified reasoning check passed.' END);
    ELSIF v_rec.factor_key = 'instruction_adherence' OR (v_rec.factor_key IS NULL AND v_rec.criteria_total IS NOT NULL) THEN
      v_f_instruction_cnt := v_f_instruction_cnt + 1;
      v_f_instruction := CASE WHEN v_rec.outcome = 'failed' THEN greatest(coalesce(v_f_instruction, 0.0), CASE WHEN v_rec.severity = 'high' THEN 0.88 ELSE 0.63 END)
                              ELSE least(coalesce(v_f_instruction, 0.11), 0.11) END;
      v_f_instruction_why := coalesce(nullif(v_rec.summary, ''), CASE WHEN v_rec.outcome = 'failed' THEN 'Instruction or contract check missed requirements.' ELSE 'Verified instruction/contract requirements passed.' END);
    ELSIF v_rec.factor_key = 'context_retention' THEN
      v_f_retention_cnt := v_f_retention_cnt + 1;
      v_f_retention := CASE WHEN v_rec.outcome = 'failed' THEN greatest(coalesce(v_f_retention, 0.0), 0.76)
                            ELSE least(coalesce(v_f_retention, 0.10), 0.10) END;
      v_f_retention_why := coalesce(nullif(v_rec.summary, ''), CASE WHEN v_rec.outcome = 'failed' THEN 'Prior decision or context drift observed.' ELSE 'Authoritative context retained across turns.' END);
    ELSIF v_rec.factor_key = 'productivity' THEN
      v_f_productivity_cnt := v_f_productivity_cnt + 1;
      v_f_productivity := CASE WHEN v_rec.outcome = 'failed' THEN greatest(coalesce(v_f_productivity, 0.0), 0.70)
                               ELSE least(coalesce(v_f_productivity, 0.10), 0.10) END;
      v_f_productivity_why := coalesce(nullif(v_rec.summary, ''), CASE WHEN v_rec.outcome = 'failed' THEN 'Repeated rework or stalled turn observed.' ELSE 'Productive verified progress delivered.' END);
    END IF;
  END LOOP;

  FOR v_rec IN
    SELECT eo.outcome, eo.criteria_total, eo.criteria_passed, eo.severity
    FROM public.ns_effectiveness_observations eo
    WHERE eo.client_id = p_client_id
      AND eo.actor_user_id = v_actor_id
      AND eo.project_key = v_project_key
      AND eo.conversation_key = btrim(p_conversation_key)
      AND eo.excluded_from_degradation = false
      AND eo.observation_kind IN ('verified_review', 'post_recovery_check', 'subscriber_correction')
    ORDER BY eo.observed_at ASC, eo.id ASC
  LOOP
    v_review_n := v_review_n + 1;
    IF v_rec.criteria_total IS NOT NULL AND v_rec.criteria_total > 0 THEN
      v_strict := CASE WHEN v_rec.criteria_passed = v_rec.criteria_total THEN 1.0 ELSE 0.0 END;
      v_frac := v_rec.criteria_passed::double precision / v_rec.criteria_total::double precision;
      v_sample_loss := ((1.0 - v_frac) + (1.0 - v_strict)) / 2.0;
    ELSE
      v_sample_loss := CASE WHEN v_rec.outcome = 'failed' THEN (CASE WHEN v_rec.severity = 'high' THEN 1.0 ELSE 0.65 END)
                            WHEN v_rec.outcome = 'passed' THEN 0.0
                            ELSE 0.25 END;
    END IF;

    IF v_rec.outcome = 'passed' THEN
      v_review_passes := v_review_passes + 1;
      v_consec_passes := v_consec_passes + 1;
      v_consec_failures := 0;
    ELSIF v_rec.outcome = 'failed' THEN
      v_review_failures := v_review_failures + 1;
      v_consec_failures := v_consec_failures + 1;
      v_consec_passes := 0;
    END IF;

    v_ewma := CASE WHEN v_review_n = 1 THEN v_sample_loss ELSE v_ewma + 0.25 * (v_sample_loss - v_ewma) END;
    v_ph_mean := v_ph_mean + (v_sample_loss - v_ph_mean) / v_review_n;
    v_ph_sum := 0.9999 * v_ph_sum + (v_sample_loss - v_ph_mean) - 0.005;
    IF v_review_n = 1 THEN v_ph_min := v_ph_sum; ELSE v_ph_min := least(v_ph_min, v_ph_sum); END IF;
    v_ph_stat := greatest(0.0, v_ph_sum - v_ph_min);
  END LOOP;
  v_ph_drift := (v_review_n >= 4 AND coalesce(v_ph_stat, 0.0) >= 0.45 AND coalesce(v_ewma, 0.0) >= 0.40);

  IF v_compaction_cnt > 0 AND v_f_saturation IS NULL THEN
    v_f_saturation := least(1.0, 0.45 + 0.15 * v_compaction_cnt);
    v_f_saturation_cnt := v_compaction_cnt;
    v_f_saturation_why := v_compaction_cnt || ' compaction event(s) reconciled from authoritative originals. Risk alone does not indicate decline.';
  END IF;
  IF v_cog_preserved_cnt > 0 AND v_f_retention IS NULL THEN
    v_f_retention := 0.12;
    v_f_retention_cnt := v_cog_preserved_cnt;
    v_f_retention_why := v_cog_preserved_cnt || ' attributable Cognitive AI record(s) verified with provenance in this conversation.';
    IF v_last_evidence_at IS NULL OR v_cog_last_at > v_last_evidence_at THEN
      v_last_evidence_at := v_cog_last_at;
    END IF;
  END IF;

  IF v_tr_id IS NULL THEN
    SELECT tr.id, tr.source_conversation_key
    INTO v_tr_id, v_tr_source_conv
    FROM public.ns_continuity_transitions tr
    WHERE tr.client_id = p_client_id AND tr.actor_user_id = v_actor_id
      AND tr.project_key = v_project_key
      AND tr.destination_conversation_key = btrim(p_conversation_key)
      AND tr.status = 'recovered' AND tr.recovered_at IS NOT NULL
    ORDER BY tr.recovered_at DESC NULLS LAST LIMIT 1;
  ELSE
    SELECT tr.source_conversation_key INTO v_tr_source_conv
    FROM public.ns_continuity_transitions tr
    WHERE tr.id = v_tr_id AND tr.client_id = p_client_id AND tr.actor_user_id = v_actor_id
      AND tr.status = 'recovered' AND tr.recovered_at IS NOT NULL;
  END IF;

  IF v_tr_id IS NOT NULL AND v_tr_source_conv IS NOT NULL THEN
    SELECT
      count(*)::integer,
      count(*) FILTER (WHERE pre.outcome = 'failed' AND post.outcome = 'passed')::integer,
      count(*) FILTER (WHERE pre.outcome = 'failed' AND post.outcome = 'failed')::integer,
      count(*) FILTER (WHERE pre.outcome = 'passed' AND post.outcome = 'failed')::integer
    INTO v_post_checked, v_post_improved, v_post_repeated, v_post_declined
    FROM (
      SELECT DISTINCT ON (criterion_key) criterion_key, outcome
      FROM public.ns_effectiveness_observations
      WHERE client_id = p_client_id AND actor_user_id = v_actor_id
        AND conversation_key = btrim(p_conversation_key)
        AND criterion_key IS NOT NULL AND excluded_from_degradation = false
      ORDER BY criterion_key, observed_at DESC
    ) post
    JOIN (
      SELECT DISTINCT ON (criterion_key) criterion_key, outcome
      FROM public.ns_effectiveness_observations
      WHERE client_id = p_client_id AND actor_user_id = v_actor_id
        AND conversation_key = v_tr_source_conv
        AND criterion_key IS NOT NULL AND excluded_from_degradation = false
      ORDER BY criterion_key, observed_at DESC
    ) pre ON pre.criterion_key = post.criterion_key;

    IF v_post_checked = 0 THEN
      v_post_outcome := 'pending_comparable_work';
    ELSIF v_post_repeated > 0 THEN
      v_post_outcome := 'unresolved_persistent';
      v_suppress_repeat := true;
    ELSIF v_post_declined > 0 THEN
      v_post_outcome := 'declined';
    ELSIF v_post_improved > 0 THEN
      v_post_outcome := 'improved';
    ELSE
      v_post_outcome := 'stable';
    END IF;
  END IF;

  v_pressure := greatest(coalesce(v_f_saturation, 0.0), coalesce(v_f_overload, 0.0), coalesce(v_f_fatigue, 0.0))
                * (1.0 + (coalesce(v_f_saturation, 0.0) + coalesce(v_f_overload, 0.0) + coalesce(v_f_fatigue, 0.0)) / 3.0) / 2.0;

  IF v_post_repeated > 0 OR v_consec_failures >= 3 OR (v_ph_drift AND v_consec_passes = 0) OR (v_high_concerns >= 2 AND v_consec_passes < 2) THEN
    v_band := 'red';
    v_label := CASE WHEN v_post_repeated > 0 THEN 'Persistent issue' ELSE 'Fresh conversation recommended' END;
    v_severity := greatest(0.55, coalesce(v_ewma, 0.80));
    v_reasons := array_append(v_reasons, CASE
      WHEN v_post_repeated > 0 THEN 'The same comparable criterion failed again after verified Start Fresh; investigate root cause rather than repeating restarts.'
      WHEN v_ph_drift THEN 'Page-Hinkley drift & EWMA review loss detected sustained deterioration across comparable observations.'
      ELSE 'Multiple unresolved credible failures outweigh recent counterevidence.'
    END);
  ELSIF v_gov_open_high > 0 OR (v_concern_episodes > 0 AND v_consec_passes < 2) OR (v_review_failures > 0 AND coalesce(v_ewma, 0.0) >= 0.30 AND v_consec_passes < 2) THEN
    v_band := 'amber';
    v_label := CASE WHEN v_consec_passes = 1 AND v_concern_episodes > 0 THEN 'Improving' ELSE 'Approaching diminishing returns' END;
    v_severity := least(0.95, greatest(0.25, coalesce(v_ewma, 0.50)));
    IF v_gov_open_high > 0 THEN
      v_reasons := array_append(v_reasons, v_gov_open_high || ' active high-severity Governance obligation(s) await verification.');
    END IF;
    IF v_concern_episodes > 0 THEN
      v_reasons := array_append(v_reasons, v_concern_episodes || ' deduplicated concern episode(s) weighed against ' || v_passed_episodes || ' passing episode(s).');
    END IF;
  ELSIF v_passed_episodes >= 1 OR v_gov_verified_corr >= 1 OR v_cog_preserved_cnt >= 1 THEN
    v_band := 'green';
    v_label := CASE WHEN v_post_outcome = 'improved' THEN 'Recovered · Optimal'
                    WHEN v_review_passes >= 2 THEN 'Optimal working conditions'
                    ELSE 'On track' END;
    v_severity := least(0.90, greatest(0.08, coalesce(v_ewma, 0.15)));
    v_reasons := array_append(v_reasons,
      'Preponderance of credible evidence supports effective operation (' ||
      v_passed_episodes || ' passing observation(s), ' || v_gov_verified_corr || ' verified Governance correction(s), ' ||
      v_cog_preserved_cnt || ' attributable Cognitive outcome(s); 0 unresolved high-severity concerns).'
    );
  ELSE
    v_band := 'unknown';
    v_label := 'Limited visibility';
    v_reasons := array_append(v_reasons, 'Insufficient credible performance observations yet; abstaining rather than fabricating health or decline.');
  END IF;

  IF v_excluded_infra > 0 THEN
    v_reasons := array_append(v_reasons, v_excluded_infra || ' infrastructure fault(s) recorded and excluded from cognitive degradation.');
  END IF;
  IF v_gov_qual_prevented > 0 OR v_gov_withdrawn > 0 THEN
    v_reasons := array_append(v_reasons, (v_gov_qual_prevented + v_gov_withdrawn) || ' prevented qualification test(s)/withdrawn proposal(s) isolated from degradation.');
  END IF;

  IF v_band = 'green' THEN
    v_f_pos := 1.0 - v_severity;
    v_curve_x := -1.0 + v_f_pos;
    v_curve_y := exp(-0.5 * v_curve_x * v_curve_x);
    v_needle := 1.0 - ((exp(-0.5) - v_curve_y) / (exp(-0.5) - 1.0));
    v_svg_x := 737.0 + v_curve_x * 219.0;
  ELSIF v_band = 'amber' THEN
    v_f_pos := v_severity + v_pressure * v_severity * (1.0 - v_severity);
    v_curve_x := 1.0 + v_f_pos;
    v_curve_y := exp(-0.5 * v_curve_x * v_curve_x);
    v_needle := (exp(-0.5) - v_curve_y) / (exp(-0.5) - exp(-2.0));
    v_svg_x := 932.0 + (v_curve_x - 1.0) * 243.0;
  ELSIF v_band = 'red' THEN
    v_f_pos := v_severity + v_pressure * v_severity * (1.0 - v_severity);
    v_curve_x := 2.0 + v_f_pos;
    v_curve_y := exp(-0.5 * v_curve_x * v_curve_x);
    v_needle := (exp(-2.0) - v_curve_y) / (exp(-2.0) - exp(-4.5));
    v_svg_x := 1176.0 + (v_curve_x - 2.0) * 280.0;
  END IF;

  IF v_band = 'unknown' THEN
    v_freshness := 'insufficient_evidence';
  ELSIF v_last_evidence_at IS NOT NULL AND v_last_evidence_at >= now() - interval '30 minutes' THEN
    v_freshness := 'current';
  ELSIF v_last_evidence_at IS NOT NULL AND v_last_evidence_at >= now() - interval '6 hours' THEN
    v_freshness := 'last_known';
  ELSE
    v_freshness := 'stale';
  END IF;

  IF NOT v_origin_verified THEN
    v_activity := 'disconnected';
  ELSIF greatest(coalesce(v_last_evidence_at, '1970-01-01'::timestamptz), coalesce(v_last_own_cp_at, '1970-01-01'::timestamptz)) >= now() - interval '30 minutes' THEN
    v_activity := 'active';
  ELSIF greatest(coalesce(v_last_evidence_at, '1970-01-01'::timestamptz), coalesce(v_last_own_cp_at, '1970-01-01'::timestamptz)) >= now() - interval '6 hours' THEN
    v_activity := 'idle';
  ELSE
    v_activity := 'stale';
  END IF;

  IF v_suppress_repeat THEN
    v_rec_action := 'investigate';
    v_rec_headline := 'Same requirement failed after Start Fresh — investigate root cause.';
    v_rec_reason := 'Suppressing repeated Start Fresh recommendations because comparable criterion failed again after recovery.';
  ELSIF v_band = 'red' AND v_pref = 'Assisted' THEN
    v_rec_action := 'recommend';
    v_rec_headline := 'Start Fresh recommended to restore effectiveness.';
    v_rec_reason := CASE WHEN v_mem_readiness = 'sufficient' THEN 'Continuity verified ready; click Start Fresh when convenient (drafts & history preserved).'
                         ELSE 'Verify missing continuity items via continuity_readiness before starting fresh.' END;
  ELSIF v_band = 'amber' THEN
    v_rec_action := 'monitor';
    v_rec_headline := 'Review identified factor(s) before considering Start Fresh.';
    v_rec_reason := 'Moderate concern detected; verify open guidance or save missing progress.';
  END IF;

  v_eight_factors := jsonb_build_array(
    jsonb_build_object('index', 0, 'key', 'reasoning', 'name', 'Reasoning', 'group', 'observed_performance',
      'value', v_f_reasoning, 'abstained', v_f_reasoning IS NULL,
      'concern_level', CASE WHEN v_f_reasoning IS NULL THEN 'Unknown' WHEN v_f_reasoning > 0.70 THEN 'High' WHEN v_f_reasoning > 0.36 THEN 'Moderate' ELSE 'Low' END,
      'evidence_count', v_f_reasoning_cnt, 'explanation', v_f_reasoning_why,
      'corrective_action', 'Check the disputed claim against the original source.'),
    jsonb_build_object('index', 1, 'key', 'instruction_adherence', 'name', 'Instruction adherence', 'group', 'observed_performance',
      'value', v_f_instruction, 'abstained', v_f_instruction IS NULL,
      'concern_level', CASE WHEN v_f_instruction IS NULL THEN 'Unknown' WHEN v_f_instruction > 0.70 THEN 'High' WHEN v_f_instruction > 0.36 THEN 'Moderate' ELSE 'Low' END,
      'evidence_count', v_f_instruction_cnt, 'explanation', v_f_instruction_why,
      'corrective_action', 'Recheck the latest requirement and the exact output format.'),
    jsonb_build_object('index', 2, 'key', 'context_retention', 'name', 'Context retention', 'group', 'observed_performance',
      'value', v_f_retention, 'abstained', v_f_retention IS NULL,
      'concern_level', CASE WHEN v_f_retention IS NULL THEN 'Unknown' WHEN v_f_retention > 0.70 THEN 'High' WHEN v_f_retention > 0.36 THEN 'Moderate' ELSE 'Low' END,
      'evidence_count', v_f_retention_cnt, 'explanation', v_f_retention_why,
      'corrective_action', 'Compare the result with the most recent authoritative correction.'),
    jsonb_build_object('index', 3, 'key', 'productivity', 'name', 'Productivity', 'group', 'observed_performance',
      'value', v_f_productivity, 'abstained', v_f_productivity IS NULL,
      'concern_level', CASE WHEN v_f_productivity IS NULL THEN 'Unknown' WHEN v_f_productivity > 0.70 THEN 'High' WHEN v_f_productivity > 0.36 THEN 'Moderate' ELSE 'Low' END,
      'evidence_count', v_f_productivity_cnt, 'explanation', v_f_productivity_why,
      'corrective_action', 'Return to the last completed step and identify what remains.'),
    jsonb_build_object('index', 4, 'key', 'governance_demand', 'name', 'Governance demand', 'group', 'observed_performance',
      'value', v_f_governance, 'abstained', v_f_governance IS NULL,
      'concern_level', CASE WHEN v_f_governance IS NULL THEN 'Unknown' WHEN v_f_governance > 0.70 THEN 'High' WHEN v_f_governance > 0.36 THEN 'Moderate' ELSE 'Low' END,
      'evidence_count', v_f_governance_cnt, 'explanation', v_f_governance_why,
      'corrective_action', 'Review the applicable permissions and governing decisions.'),
    jsonb_build_object('index', 5, 'key', 'context_saturation', 'name', 'Context saturation', 'group', 'context_risk',
      'value', v_f_saturation, 'abstained', v_f_saturation IS NULL,
      'concern_level', CASE WHEN v_f_saturation IS NULL THEN 'Unknown' WHEN v_f_saturation > 0.70 THEN 'High' WHEN v_f_saturation > 0.36 THEN 'Moderate' ELSE 'Low' END,
      'evidence_count', v_f_saturation_cnt, 'explanation', v_f_saturation_why,
      'corrective_action', 'Keep the active objective and retrieve supporting detail on demand.'),
    jsonb_build_object('index', 6, 'key', 'information_overload', 'name', 'Information overload', 'group', 'context_risk',
      'value', v_f_overload, 'abstained', v_f_overload IS NULL,
      'concern_level', CASE WHEN v_f_overload IS NULL THEN 'Unknown' WHEN v_f_overload > 0.70 THEN 'High' WHEN v_f_overload > 0.36 THEN 'Moderate' ELSE 'Low' END,
      'evidence_count', v_f_overload_cnt, 'explanation', v_f_overload_why,
      'corrective_action', 'Remove duplicated material and separate superseded sources.'),
    jsonb_build_object('index', 7, 'key', 'session_fatigue', 'name', 'Session fatigue', 'group', 'context_risk',
      'value', v_f_fatigue, 'abstained', v_f_fatigue IS NULL,
      'concern_level', CASE WHEN v_f_fatigue IS NULL THEN 'Unknown' WHEN v_f_fatigue > 0.70 THEN 'High' WHEN v_f_fatigue > 0.36 THEN 'Moderate' ELSE 'Low' END,
      'evidence_count', v_f_fatigue_cnt, 'explanation', v_f_fatigue_why,
      'corrective_action', 'Check for unresolved repetition before continuing.')
  );

  v_ev_balance := jsonb_build_object(
    'deduplicated_episodes', v_dedup_episodes,
    'passed_count', v_passed_episodes,
    'concern_count', v_concern_episodes,
    'high_severity_count', v_high_concerns,
    'review_count', v_review_n,
    'consecutive_passes', v_consec_passes,
    'consecutive_failures', v_consec_failures,
    'excluded_infra_count', v_excluded_infra,
    'excluded_qualification_count', v_gov_qual_prevented + v_gov_withdrawn + v_gov_legit,
    'bounded_context_pressure', round(v_pressure::numeric, 4),
    'preponderance_verdict', CASE
      WHEN v_band = 'red' THEN 'deterioration_detected'
      WHEN v_band = 'amber' THEN 'mixed_or_review_needed'
      WHEN v_band = 'green' THEN 'credible_positive_preponderance'
      ELSE 'insufficient_evidence'
    END
  );

  v_gov_gauge := jsonb_build_object(
    'level', v_gov_level,
    'label', v_gov_label,
    'demand', v_gov_demand,
    'open_obligations', v_gov_open_any,
    'open_high_severity', v_gov_open_high,
    'recent_10m_activity', v_gov_recent_10m,
    'verified_corrections', v_gov_verified_corr,
    'qualification_tests_prevented', v_gov_qual_prevented,
    'proposals_withdrawn', v_gov_withdrawn
  );

  v_mem_gauge := jsonb_build_object(
    'level', v_mem_level,
    'label', v_mem_label,
    'readiness_status', v_mem_readiness,
    'project_version', v_live_version,
    'conversation_version', v_conv_version,
    'version_lag', v_version_lag,
    'custody_verified', v_custody_verified
  );

  v_assist_rec := jsonb_build_object(
    'action', v_rec_action,
    'should_recommend_start_fresh', v_rec_action = 'recommend',
    'headline', v_rec_headline,
    'reason', v_rec_reason,
    'continuity_ready', v_mem_readiness = 'sufficient',
    'automatic_enabled', false,
    'suppress_repeat_restart', v_suppress_repeat
  );

  v_post_rec := jsonb_build_object(
    'transition_id', v_tr_id,
    'source_conversation_key', v_tr_source_conv,
    'comparable_criteria_checked', v_post_checked,
    'improved_count', v_post_improved,
    'repeated_count', v_post_repeated,
    'declined_count', v_post_declined,
    'outcome', v_post_outcome,
    'suppress_repeat_restart', v_suppress_repeat
  );

  INSERT INTO public.ns_effectiveness_assessments (
    client_id, actor_user_id, oauth_client_id, provider_name,
    conversation_key, project_key, working_session_id, session_number,
    project_checkpoint_version, conversation_checkpoint_version,
    freshness_state, activity_state, band, label,
    curve_x, curve_y, needle_position, svg_x,
    ewma_loss, page_hinkley_stat, page_hinkley_drift,
    eight_factors, evidence_balance, governance_gauge, memory_gauge,
    recovery_preference, assisted_recommendation, post_recovery_verification,
    reasons, evidence_ids, request_id
  )
  VALUES (
    p_client_id, v_actor_id, v_provider_id, v_provider_name,
    btrim(p_conversation_key), v_project_key, v_ws_id, v_session_number,
    v_live_version, v_conv_version,
    v_freshness, v_activity, v_band, v_label,
    v_curve_x, v_curve_y, v_needle, v_svg_x,
    v_ewma, v_ph_stat, v_ph_drift,
    v_eight_factors, v_ev_balance, v_gov_gauge, v_mem_gauge,
    v_pref, v_assist_rec, v_post_rec,
    v_reasons, v_evidence_ids, p_request_id
  )
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'schema', 'neuralsynch.effectiveness-assess.v1',
    'assessment_id', v_row.id,
    'idempotent_replay', false,
    'origin_verified', v_origin_verified,
    'client_id', v_row.client_id,
    'project_key', v_row.project_key,
    'provider_name', v_row.provider_name,
    'conversation_key', v_row.conversation_key,
    'band', v_row.band,
    'label', v_row.label,
    'freshness_state', v_row.freshness_state,
    'activity_state', v_row.activity_state,
    'curve', CASE WHEN v_row.curve_x IS NOT NULL THEN jsonb_build_object(
      'x', v_row.curve_x, 'y', v_row.curve_y, 'needle', v_row.needle_position, 'svg_x', v_row.svg_x
    ) ELSE NULL END,
    'ewma_loss', v_row.ewma_loss,
    'page_hinkley_stat', v_row.page_hinkley_stat,
    'page_hinkley_drift', v_row.page_hinkley_drift,
    'eight_factors', v_row.eight_factors,
    'evidence_balance', v_row.evidence_balance,
    'three_gauges', jsonb_build_object(
      'ai_effectiveness', jsonb_build_object('level', v_row.band, 'label', v_row.label, 'needle', v_row.needle_position),
      'ai_governance', v_row.governance_gauge,
      'persistent_ai_memory', v_row.memory_gauge
    ),
    'recovery_preference', v_row.recovery_preference,
    'assisted_recommendation', v_row.assisted_recommendation,
    'post_recovery_verification', v_row.post_recovery_verification,
    'reasons', v_row.reasons,
    'assessed_at', v_row.assessed_at,
    'epistemic_guarantees', jsonb_build_object(
      'fabricated_scores', false,
      'risk_alone_cannot_trigger_decline', true,
      'qualification_tests_excluded', true,
      'infrastructure_faults_excluded', true,
      'automatic_recovery_enabled', false,
      'learning_credit', 'none',
      'authority_effect', 'none',
      'provider_calls', 0,
      'nuu', 0
    )
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.ns_effectiveness_status_v1(
  p_client_id text,
  p_project_key text DEFAULT NULL::text,
  p_conversation_key text DEFAULT NULL::text,
  p_history_limit integer DEFAULT 30
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'extensions'
SET "TimeZone" TO 'UTC'
SET statement_timeout TO '25s'
AS $function$
DECLARE
  v_identity jsonb;
  v_actor_id uuid;
  v_provider_id uuid;
  v_project_key text;
  v_pm_state jsonb;
  v_live_version bigint := 0;
  v_limit integer := greatest(1, least(coalesce(p_history_limit, 30), 60));
  v_selected_conv text := NULLIF(btrim(coalesce(p_conversation_key, '')), '');
  v_latest public.ns_effectiveness_assessments%ROWTYPE;
  v_has_latest boolean := false;
  v_history jsonb := '[]'::jsonb;
  v_connected_ais jsonb := '[]'::jsonb;
  v_cie_evidence jsonb := '[]'::jsonb;
BEGIN
  IF p_client_id IS NULL OR btrim(p_client_id) = '' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'client_id_required';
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

  IF auth.role() = 'authenticated' THEN
    v_project_key := public.ns_continuity_resolve_v1(p_client_id, p_project_key, NULL);
    IF v_project_key IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'project_resolution_ambiguous_or_unregistered';
    END IF;
  ELSE
    v_project_key := coalesce(nullif(btrim(p_project_key), ''), 'persistent-memory');
  END IF;

  v_pm_state := public.ns_project_state_v1(p_client_id, v_project_key);
  v_live_version := coalesce((v_pm_state->>'version')::bigint, 0);

  SELECT * INTO v_latest
  FROM public.ns_effectiveness_assessments ea
  WHERE ea.client_id = p_client_id
    AND ea.actor_user_id = v_actor_id
    AND ea.project_key = v_project_key
    AND (v_selected_conv IS NULL OR ea.conversation_key = v_selected_conv)
  ORDER BY ea.assessed_at DESC
  LIMIT 1;
  v_has_latest := FOUND;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'assessment_id', h.id,
    'provider_name', h.provider_name,
    'conversation_key', h.conversation_key,
    'band', h.band,
    'label', h.label,
    'freshness_state', h.freshness_state,
    'curve_x', h.curve_x,
    'needle_position', h.needle_position,
    'svg_x', h.svg_x,
    'ewma_loss', h.ewma_loss,
    'page_hinkley_stat', h.page_hinkley_stat,
    'project_checkpoint_version', h.project_checkpoint_version,
    'conversation_checkpoint_version', h.conversation_checkpoint_version,
    'summary_reason', coalesce(h.reasons[1], h.label),
    'assessed_at', h.assessed_at
  ) ORDER BY h.assessed_at ASC), '[]'::jsonb)
  INTO v_history
  FROM (
    SELECT *
    FROM public.ns_effectiveness_assessments ea
    WHERE ea.client_id = p_client_id
      AND ea.actor_user_id = v_actor_id
      AND ea.project_key = v_project_key
      AND (v_selected_conv IS NULL OR ea.conversation_key = v_selected_conv)
    ORDER BY ea.assessed_at DESC
    LIMIT v_limit
  ) h;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'provider_name', row_data.provider_name,
    'oauth_client_id', row_data.oauth_client_id,
    'conversation_key', row_data.conversation_key,
    'attached_at', row_data.attached_at,
    'last_activity_at', row_data.last_activity_at,
    'activity_state', CASE
      WHEN row_data.last_activity_at >= now() - interval '30 minutes' THEN 'active'
      WHEN row_data.last_activity_at >= now() - interval '6 hours' THEN 'idle'
      ELSE 'stale'
    END,
    'live_project_version', v_live_version,
    'conversation_checkpoint_version', row_data.conv_version,
    'version_lag', CASE WHEN row_data.conv_version IS NOT NULL THEN greatest(0, v_live_version - row_data.conv_version) ELSE NULL END,
    'latest_assessment', CASE WHEN row_data.assess_id IS NOT NULL THEN jsonb_build_object(
      'assessment_id', row_data.assess_id,
      'band', row_data.band,
      'label', row_data.label,
      'freshness_state', row_data.freshness_state,
      'assessed_at', row_data.assessed_at,
      'governance_gauge', row_data.governance_gauge,
      'memory_gauge', row_data.memory_gauge
    ) ELSE NULL END,
    'is_selected', (v_selected_conv IS NOT NULL AND row_data.conversation_key = v_selected_conv)
  ) ORDER BY row_data.last_activity_at DESC), '[]'::jsonb)
  INTO v_connected_ais
  FROM (
    SELECT DISTINCT ON (o.oauth_client_id)
      coalesce(nullif(btrim(c.client_name), ''), 'Authenticated AI') AS provider_name,
      o.oauth_client_id,
      o.conversation_key,
      o.attached_at,
      greatest(
        o.attached_at,
        coalesce(ea_last.assessed_at, '1970-01-01'::timestamptz),
        coalesce(wb_last.last_wb_at, '1970-01-01'::timestamptz)
      ) AS last_activity_at,
      wb_last.conv_version,
      ea_last.id AS assess_id,
      ea_last.band,
      ea_last.label,
      ea_last.freshness_state,
      ea_last.assessed_at,
      ea_last.governance_gauge,
      ea_last.memory_gauge
    FROM public.ns_working_session_origins o
    JOIN public.ns_working_sessions w
      ON w.id = o.session_id AND w.client_id = o.client_id AND w.actor_user_id = o.actor_user_id
    LEFT JOIN auth.oauth_clients c ON c.id = o.oauth_client_id
    LEFT JOIN LATERAL (
      SELECT
        max((wb.response_payload->>'version')::bigint) AS conv_version,
        max(wb.created_at) AS last_wb_at
      FROM public.ns_session_writebacks wb
      WHERE wb.client_id = p_client_id
        AND wb.response_payload->>'project_key' = v_project_key
        AND wb.response_payload->>'version' ~ '^[0-9]+$'
        AND wb.response_payload#>>'{continuity_metadata,conversation_key}' = o.conversation_key
    ) wb_last ON true
    LEFT JOIN LATERAL (
      SELECT ea.id, ea.band, ea.label, ea.freshness_state, ea.assessed_at, ea.governance_gauge, ea.memory_gauge
      FROM public.ns_effectiveness_assessments ea
      WHERE ea.client_id = p_client_id AND ea.actor_user_id = v_actor_id
        AND ea.project_key = v_project_key AND ea.conversation_key = o.conversation_key
      ORDER BY ea.assessed_at DESC LIMIT 1
    ) ea_last ON true
    WHERE o.client_id = p_client_id
      AND o.actor_user_id = v_actor_id
      AND w.closed_at IS NULL
      AND o.conversation_key NOT LIKE '%-qual-successor-%'
      AND NOT EXISTS (
        SELECT 1 FROM public.ns_session_writebacks film_wb
        WHERE film_wb.client_id = p_client_id
          AND film_wb.response_payload->>'project_key' = 'ns-pam-video-production'
          AND film_wb.response_payload#>>'{continuity_metadata,conversation_key}' = o.conversation_key
      )
    ORDER BY o.oauth_client_id,
      greatest(o.attached_at, coalesce(ea_last.assessed_at, '1970-01-01'::timestamptz), coalesce(wb_last.last_wb_at, '1970-01-01'::timestamptz)) DESC
  ) row_data;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'observation_id', eo.id,
    'provider_name', eo.provider_name,
    'conversation_key', eo.conversation_key,
    'observation_kind', eo.observation_kind,
    'factor_key', eo.factor_key,
    'outcome', eo.outcome,
    'severity', eo.severity,
    'criterion_key', eo.criterion_key,
    'criteria_total', eo.criteria_total,
    'criteria_passed', eo.criteria_passed,
    'transition_id', eo.transition_id,
    'evidence_record_id', eo.evidence_record_id,
    'observed_at', eo.observed_at,
    'learning_credit', 'none'
  ) ORDER BY eo.observed_at DESC), '[]'::jsonb)
  INTO v_cie_evidence
  FROM (
    SELECT *
    FROM public.ns_effectiveness_observations eo
    WHERE eo.client_id = p_client_id
      AND eo.actor_user_id = v_actor_id
      AND eo.project_key = v_project_key
      AND eo.excluded_from_degradation = false
      AND eo.observation_kind IN ('verified_review', 'post_recovery_check', 'subscriber_correction')
      AND (v_selected_conv IS NULL OR eo.conversation_key = v_selected_conv)
    ORDER BY eo.observed_at DESC
    LIMIT 20
  ) eo;

  RETURN jsonb_build_object(
    'schema', 'neuralsynch.effectiveness-status.v1',
    'client_id', p_client_id,
    'project_key', v_project_key,
    'live_project_version', v_live_version,
    'selected_conversation_key', coalesce(v_selected_conv, CASE WHEN v_has_latest THEN v_latest.conversation_key ELSE NULL END),
    'current_assessment', CASE WHEN v_has_latest THEN jsonb_build_object(
      'assessment_id', v_latest.id,
      'provider_name', v_latest.provider_name,
      'conversation_key', v_latest.conversation_key,
      'band', v_latest.band,
      'label', v_latest.label,
      'freshness_state', v_latest.freshness_state,
      'activity_state', v_latest.activity_state,
      'curve', CASE WHEN v_latest.curve_x IS NOT NULL THEN jsonb_build_object(
        'x', v_latest.curve_x, 'y', v_latest.curve_y, 'needle', v_latest.needle_position, 'svg_x', v_latest.svg_x
      ) ELSE NULL END,
      'ewma_loss', v_latest.ewma_loss,
      'page_hinkley_stat', v_latest.page_hinkley_stat,
      'page_hinkley_drift', v_latest.page_hinkley_drift,
      'eight_factors', v_latest.eight_factors,
      'evidence_balance', v_latest.evidence_balance,
      'recovery_preference', v_latest.recovery_preference,
      'assisted_recommendation', v_latest.assisted_recommendation,
      'post_recovery_verification', v_latest.post_recovery_verification,
      'reasons', v_latest.reasons,
      'assessed_at', v_latest.assessed_at
    ) ELSE NULL END,
    'three_gauges', CASE WHEN v_has_latest THEN jsonb_build_object(
      'ai_effectiveness', jsonb_build_object('level', v_latest.band, 'label', v_latest.label, 'needle', v_latest.needle_position, 'freshness_state', v_latest.freshness_state),
      'ai_governance', v_latest.governance_gauge,
      'persistent_ai_memory', v_latest.memory_gauge
    ) ELSE jsonb_build_object(
      'ai_effectiveness', jsonb_build_object('level', 'unknown', 'label', 'Limited visibility', 'needle', NULL, 'freshness_state', 'insufficient_evidence'),
      'ai_governance', jsonb_build_object('level', 'unknown', 'label', 'Unverified'),
      'persistent_ai_memory', jsonb_build_object('level', 'unknown', 'label', 'Pending', 'project_version', v_live_version)
    ) END,
    'history', v_history,
    'connected_ais', v_connected_ais,
    'cie_qualified_evidence', v_cie_evidence,
    'epistemic_guarantees', jsonb_build_object(
      'durable_server_state', true,
      'fabricated_scores', false,
      'unknown_is_not_decline', true,
      'risk_alone_cannot_trigger_decline', true,
      'qualification_tests_excluded', true,
      'infrastructure_faults_excluded', true,
      'automatic_recovery_enabled', false,
      'learning_credit', 'none',
      'provider_calls', 0,
      'nuu', 0
    ),
    'checked_at', now()
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.ns_effectiveness_record_v1(text, text, text, text, text, uuid, text, text, text, text, integer, integer, integer, jsonb, uuid, uuid, text) FROM anon, public;
REVOKE ALL ON FUNCTION public.ns_effectiveness_assess_v1(text, text, text, uuid, text, uuid) FROM anon, public;
REVOKE ALL ON FUNCTION public.ns_effectiveness_status_v1(text, text, text, integer) FROM anon, public;
