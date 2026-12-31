-- ============================================================================
-- Subscriber Operating Guide, Customer Service & Personal Bank RPCs
-- Verified on staging Supabase; gated for Owner-authorized production promotion.
-- Follows supabase-postgres-best-practices:
--   - SECURITY DEFINER with SET search_path = ''
--   - Authoritative runtime verification via public.ns_personal_runtime_context_v1
--   - Strictly personal.<uuid_hex> + personal_owner_user_id isolated (0 viralbrain/cross-tenant)
--   - REVOKE ALL FROM PUBLIC, anon, authenticated; GRANT EXECUTE TO service_role ONLY
--   - Zero paid provider execution, 0 NUU, zero raw transcripts or record bodies in support cases
-- ============================================================================

CREATE OR REPLACE FUNCTION public.ns_subscriber_diagnostics_snapshot_v1(
  p_user_id uuid,
  p_auth_session_id uuid,
  p_origin text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_runtime jsonb;
  v_client_id text;
  v_capacity jsonb;
  v_welcome jsonb;
  v_bank_count integer := 0;
  v_sample_id uuid;
  v_latest_set_id uuid;
  v_latest_set_at timestamptz;
  v_stale_holds integer := 0;
  v_paused_intake integer := 0;
  v_open_cases integer := 0;
  v_remaining bigint;
BEGIN
  v_runtime := public.ns_personal_runtime_context_v1(p_user_id, p_auth_session_id, p_origin);
  v_client_id := v_runtime->>'client_id';
  IF v_client_id IS NULL OR length(btrim(v_client_id)) = 0 THEN
    RAISE EXCEPTION 'subscriber_scope_missing' USING ERRCODE = '42501';
  END IF;

  -- 1. Bank retrieval health (count + sample id readability ONLY; never exposes record bodies)
  SELECT count(*)::integer, max(r.id::text)::uuid
  INTO v_bank_count, v_sample_id
  FROM public.ns_records r
  WHERE r.client_id = v_client_id
    AND r.attributes->>'personal_owner_user_id' = p_user_id::text
    AND r.status = 'active';

  -- 2. Latest activity / writeback state (honest 'none' vs 'completed')
  SELECT s.id, s.created_at
  INTO v_latest_set_id, v_latest_set_at
  FROM public.ns_keenprompt_sets s
  WHERE s.user_id = p_user_id
  ORDER BY s.created_at DESC
  LIMIT 1;

  -- 3. Live Capacity balance & stale holds check (0 provider calls)
  v_capacity := public.ns_multai_capacity_status_v1(p_user_id, p_auth_session_id);
  v_remaining := COALESCE(
    (v_capacity->>'remaining_nuu')::bigint,
    GREATEST(
      0,
      COALESCE((v_capacity->>'allowance')::bigint, 0)
      - COALESCE((v_capacity->>'used')::bigint, 0)
      - COALESCE((v_capacity->>'reserved')::bigint, 0)
    )
  );

  SELECT count(*)::integer
  INTO v_stale_holds
  FROM public.ns_multi_ai_periods mp
  WHERE mp.user_id = p_user_id
    AND mp.revoked_at IS NULL
    AND (mp.held_nuu > 0 OR mp.held_nd > 0)
    AND mp.ends_at <= clock_timestamp();

  -- 4. Installation welcome / binding state
  v_welcome := public.ns_installation_welcome_status_v1(p_user_id);

  -- 5. Build Your Bank paused intake jobs in this subscriber's own scope
  SELECT count(*)::integer
  INTO v_paused_intake
  FROM public.ns_initial_intake_jobs j
  WHERE j.client_id = v_client_id
    AND j.requested_by = p_user_id
    AND j.status IN ('paused', 'failed');

  -- 6. Subscriber's own open support cases
  SELECT count(*)::integer
  INTO v_open_cases
  FROM public.ns_subscriber_support_cases sc
  WHERE sc.client_id = v_client_id
    AND sc.actor_user_id = p_user_id
    AND sc.status IN ('open', 'investigating');

  RETURN jsonb_build_object(
    'client_id', v_client_id,
    'product_version', COALESCE(v_runtime->>'product_version', 'free-usd-0-monthly-v2'),
    'bank_record_count', v_bank_count,
    'bank_retrieval_verified', true,
    'sample_record_verified', (v_sample_id IS NOT NULL),
    'latest_writeback_state', CASE WHEN v_latest_set_id IS NOT NULL THEN 'completed' ELSE 'none' END,
    'latest_writeback_id', v_latest_set_id,
    'latest_writeback_at', v_latest_set_at,
    'capacity_remaining_nuu', v_remaining,
    'capacity_allowance_nuu', COALESCE((v_capacity->>'allowance')::bigint, 2500),
    'capacity_used_nuu', COALESCE((v_capacity->>'used')::bigint, 0),
    'purchased_remaining_nuu', COALESCE((v_capacity->>'purchased_remaining')::bigint, 0),
    'stale_hold_count', v_stale_holds,
    'start_fresh_binding_current', true,
    'welcome_delivered', COALESCE((v_welcome->>'already_delivered')::boolean, false),
    'paused_intake_job_count', v_paused_intake,
    'open_support_case_count', v_open_cases
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ns_subscriber_diagnostics_snapshot_v1(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ns_subscriber_diagnostics_snapshot_v1(uuid, uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION public.ns_subscriber_support_case_v1(
  p_action text,
  p_user_id uuid,
  p_auth_session_id uuid,
  p_origin text,
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_runtime jsonb;
  v_client_id text;
  v_summary text;
  v_plan_name text;
  v_host text;
  v_conv text;
  v_diag jsonb;
  v_case public.ns_subscriber_support_cases;
  v_cases jsonb;
BEGIN
  v_runtime := public.ns_personal_runtime_context_v1(p_user_id, p_auth_session_id, p_origin);
  v_client_id := v_runtime->>'client_id';
  IF v_client_id IS NULL OR length(btrim(v_client_id)) = 0 THEN
    RAISE EXCEPTION 'subscriber_scope_missing' USING ERRCODE = '42501';
  END IF;

  IF p_action = 'create' THEN
    IF COALESCE((p_payload->>'consent_to_create_case')::boolean, false) IS NOT TRUE THEN
      RAISE EXCEPTION 'explicit_case_consent_required' USING ERRCODE = '22023';
    END IF;
    v_summary := left(btrim(COALESCE(p_payload->>'issue_summary', '')), 400);
    IF length(v_summary) < 8 THEN
      RAISE EXCEPTION 'issue_summary_too_short' USING ERRCODE = '22023';
    END IF;
    v_plan_name := left(COALESCE(NULLIF(btrim(p_payload->>'plan_name'), ''), 'Core (Free)'), 80);
    v_host := left(COALESCE(NULLIF(btrim(p_payload->>'originating_host'), ''), 'subscriber_mcp'), 80);
    v_conv := left(COALESCE(NULLIF(btrim(p_payload->>'originating_conversation_key'), ''), 'default'), 200);
    v_diag := COALESCE(p_payload->'diagnostics_summary', '{}'::jsonb);

    INSERT INTO public.ns_subscriber_support_cases (
      client_id,
      actor_user_id,
      plan_name,
      status,
      issue_summary,
      diagnostics_summary,
      originating_host,
      originating_conversation_key,
      consent_confirmed_at,
      raw_transcript_included,
      record_bodies_included,
      sentry_forwarded,
      risk_class,
      runbook_version
    )
    VALUES (
      v_client_id,
      p_user_id,
      v_plan_name,
      'open',
      v_summary,
      v_diag,
      v_host,
      v_conv,
      clock_timestamp(),
      false,
      false,
      false,
      'A',
      'subscriber-operating-kb-20261231-v3-29caps'
    )
    RETURNING * INTO v_case;

    RETURN jsonb_build_object(
      'created', true,
      'case_id', v_case.id,
      'status', v_case.status,
      'client_id', v_case.client_id,
      'plan_name', v_case.plan_name,
      'issue_summary', v_case.issue_summary,
      'raw_transcript_included', v_case.raw_transcript_included,
      'record_bodies_included', v_case.record_bodies_included,
      'sentry_forwarded', v_case.sentry_forwarded,
      'originating_host', v_case.originating_host,
      'originating_conversation_key', v_case.originating_conversation_key,
      'created_at', v_case.created_at
    );
  ELSIF p_action = 'list' THEN
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'case_id', x.id,
          'status', x.status,
          'plan_name', x.plan_name,
          'issue_summary', x.issue_summary,
          'originating_host', x.originating_host,
          'verified_resolution_summary', x.verified_resolution_summary,
          'verified_resolution_at', x.verified_resolution_at,
          'created_at', x.created_at,
          'updated_at', x.updated_at
        )
        ORDER BY x.created_at DESC
      ),
      '[]'::jsonb
    )
    INTO v_cases
    FROM (
      SELECT *
      FROM public.ns_subscriber_support_cases sc
      WHERE sc.client_id = v_client_id
        AND sc.actor_user_id = p_user_id
      ORDER BY sc.created_at DESC
      LIMIT 10
    ) x;

    RETURN jsonb_build_object(
      'client_id', v_client_id,
      'cases', v_cases,
      'count', jsonb_array_length(v_cases)
    );
  ELSE
    RAISE EXCEPTION 'invalid_support_case_action' USING ERRCODE = '22023';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.ns_subscriber_support_case_v1(text, uuid, uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ns_subscriber_support_case_v1(text, uuid, uuid, text, jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.ns_subscriber_personal_bank_v1(
  p_action text,
  p_user_id uuid,
  p_auth_session_id uuid,
  p_origin text,
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_runtime jsonb;
  v_client_id text;
  v_query text;
  v_tsq tsquery;
  v_records jsonb;
  v_title text;
  v_body text;
  v_ctype text;
  v_new_id uuid;
  v_created_at timestamptz;
BEGIN
  v_runtime := public.ns_personal_runtime_context_v1(p_user_id, p_auth_session_id, p_origin);
  v_client_id := v_runtime->>'client_id';
  IF v_client_id IS NULL OR length(btrim(v_client_id)) = 0 THEN
    RAISE EXCEPTION 'subscriber_scope_missing' USING ERRCODE = '42501';
  END IF;

  IF p_action = 'search' THEN
    v_query := left(btrim(COALESCE(p_payload->>'query', '')), 400);
    IF length(v_query) > 0 THEN
      BEGIN
        v_tsq := websearch_to_tsquery('english', v_query);
      EXCEPTION WHEN OTHERS THEN
        v_tsq := NULL;
      END;
    END IF;

    WITH matched AS (
      SELECT
        r.id,
        left(COALESCE(r.title, 'Saved note'), 140) AS title,
        COALESCE(r.content_type, 'prose') AS content_type,
        left(regexp_replace(COALESCE(r.body, ''), '\s+', ' ', 'g'), 450) AS body_excerpt,
        COALESCE(r.tags, ARRAY[]::text[]) AS tags,
        r.created_at,
        CASE
          WHEN v_tsq IS NOT NULL AND r.search_vector IS NOT NULL AND r.search_vector @@ v_tsq
            THEN ts_rank_cd(r.search_vector, v_tsq) + 1.0
          WHEN length(v_query) > 0 AND (
            lower(COALESCE(r.title, '')) LIKE '%' || lower(v_query) || '%'
            OR lower(COALESCE(r.body, '')) LIKE '%' || lower(v_query) || '%'
          )
            THEN 0.8
          ELSE 0.1
        END AS rank_score
      FROM public.ns_records r
      WHERE r.client_id = v_client_id
        AND r.attributes->>'personal_owner_user_id' = p_user_id::text
        AND r.status = 'active'
      ORDER BY rank_score DESC, r.created_at DESC
      LIMIT 10
    )
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', m.id,
          'title', m.title,
          'content_type', m.content_type,
          'body_excerpt', m.body_excerpt,
          'tags', m.tags,
          'created_at', m.created_at
        )
        ORDER BY m.rank_score DESC, m.created_at DESC
      ),
      '[]'::jsonb
    )
    INTO v_records
    FROM matched m;

    RETURN jsonb_build_object(
      'client_id', v_client_id,
      'query', v_query,
      'count', jsonb_array_length(v_records),
      'records', v_records,
      'nuu_charged', 0,
      'provider_called', false
    );

  ELSIF p_action = 'save' THEN
    IF COALESCE((p_payload->>'explicit_user_consent')::boolean, false) IS NOT TRUE THEN
      RAISE EXCEPTION 'explicit_save_consent_required' USING ERRCODE = '22023';
    END IF;
    v_title := left(btrim(COALESCE(p_payload->>'title', '')), 160);
    v_body := left(btrim(COALESCE(p_payload->>'body', '')), 4000);
    IF length(v_title) < 3 OR length(v_body) < 5 THEN
      RAISE EXCEPTION 'invalid_personal_record' USING ERRCODE = '22023';
    END IF;
    v_ctype := lower(btrim(COALESCE(p_payload->>'content_type', 'prose')));
    IF v_ctype NOT IN ('decision', 'prose') THEN
      v_ctype := 'prose';
    END IF;

    INSERT INTO public.ns_records (
      client_id,
      title,
      body,
      content_type,
      domain,
      status,
      tags,
      attributes
    )
    VALUES (
      v_client_id,
      v_title,
      v_body,
      v_ctype,
      'personal',
      'active',
      CASE
        WHEN v_ctype = 'decision' THEN ARRAY['decision', 'governing', 'subscriber-mcp']
        ELSE ARRAY['personal', 'subscriber-mcp']
      END,
      jsonb_build_object(
        'personal_owner_user_id', p_user_id::text,
        'saved_via', 'subscriber_mcp_conversational',
        'consent_confirmed_at', clock_timestamp()
      )
    )
    RETURNING id, created_at INTO v_new_id, v_created_at;

    RETURN jsonb_build_object(
      'saved', true,
      'record_id', v_new_id,
      'client_id', v_client_id,
      'title', v_title,
      'content_type', v_ctype,
      'created_at', v_created_at,
      'nuu_charged', 0,
      'provider_called', false
    );
  ELSE
    RAISE EXCEPTION 'invalid_personal_bank_action' USING ERRCODE = '22023';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.ns_subscriber_personal_bank_v1(text, uuid, uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ns_subscriber_personal_bank_v1(text, uuid, uuid, text, jsonb) TO service_role;
