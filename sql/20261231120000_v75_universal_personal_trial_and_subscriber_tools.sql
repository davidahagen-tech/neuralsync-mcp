-- ============================================================================
-- Migration: v75 Universal 10-Feature / 16,000 NUU Personal Trial Provisioning
--            + Runtime Reconciliation + Personal Bank Consented Update
-- Governing Authorities:
--   - See2It ed018206 v75 (19236b45): All new subscribers start with permanent
--     Core (10 capabilities, 2,500 NUU/mo) + universal 10-day / 16,000 NUU
--     Personal introductory trial (10 additional capabilities + full KeenPrompt,
--     anchored once on first qualifying successful use, no credit card, no
--     auto-billing, automatic fallback to permanent Core on expiry; Axiom LIVE
--     strictly deferred).
--   - Cross-device directive a45dad24: One subscriber account, one Bank, one
--     NUU balance across devices, supporting consented save/recall/update.
-- Security & Best Practices (supabase-postgres-best-practices):
--   - SECURITY DEFINER with SET search_path = ''
--   - Explicit REVOKE ALL FROM PUBLIC, anon, authenticated; GRANT TO service_role
--   - Preserves hold 7aaaa309 (wave1_enrollment_enabled / free_enrollment_enabled
--     NOT opened by this migration) and preserves all existing subscriber data.
-- ============================================================================

-- 1. Trigger helper: bind_new_period recognizes personal-trial-10d-v2 (16,000 NUU)
CREATE OR REPLACE FUNCTION ns_commercial_review.bind_new_period()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE pool bigint;
BEGIN
 IF NOT EXISTS(SELECT FROM public.ns_subscriber_release r WHERE singleton
  AND r.actions_enabled AND (r.action_user_ids IS NULL OR NEW.user_id = ANY(r.action_user_ids))) THEN RETURN NEW; END IF;
 pool := CASE
  WHEN NEW.kind = 'trial' AND NEW.product_version = 'personal-trial-10d-v2' THEN 16000
  WHEN NEW.kind = 'trial' AND NEW.product_version = 'multai-trial-10d-v2' THEN 6000
  WHEN NEW.kind = 'trial' AND NEW.product_version = 'multai-usd-19-monthly-v1' THEN 16000
  WHEN NEW.kind = 'trial' AND NEW.product_version = 'personal-trial-20260925-v1' THEN 40000
  WHEN NEW.kind = 'paid' AND NEW.product_version = 'multai-usd-9-monthly-v2' THEN 20000
  WHEN NEW.kind = 'paid' AND NEW.product_version = 'personal-usd-19-monthly-v2' THEN 50000
  WHEN NEW.kind = 'paid' AND NEW.product_version = 'professional-usd-49-monthly-v2' THEN 150000
  WHEN NEW.kind = 'paid' AND NEW.product_version = 'professional-complete-usd-99-monthly-v2' THEN 400000
  WHEN NEW.kind = 'paid' AND NEW.product_version = 'enterprise-usd-199-monthly-v2' THEN 600000
  WHEN NEW.kind = 'paid' AND NEW.product_version = 'organizational-usd-499-monthly-v2' THEN 1500000
  WHEN NEW.kind = 'paid' AND NEW.product_version = 'multai-usd-19-monthly-v1' THEN 50000
  WHEN NEW.kind = 'paid' AND NEW.product_version IN ('individual-usd-39-monthly-v1','individual-usd-390-yearly-v1') THEN 100000
  WHEN NEW.kind = 'paid' AND NEW.product_version IN ('individual-pro-usd-99-monthly-v1','individual-pro-usd-990-yearly-v1') THEN 300000
 END;
 IF pool IS NOT NULL THEN
  INSERT INTO ns_commercial_review.period_policy(period_id, version, included, supplier_budget_nd)
   VALUES(NEW.id, '2026-11-07.phase1.shadow', pool, 0)
   ON CONFLICT (period_id) DO NOTHING;
 END IF;
 RETURN NEW;
END $function$;

-- 2. Trigger helper: personal_trial_delivery supports personal-trial-10d-v2 (16,000 NUU) + legacy v1 (40,000 NUU)
CREATE OR REPLACE FUNCTION ns_commercial_review.personal_trial_delivery()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  r public.ns_multi_ai_spend_requests;
  p public.ns_multi_ai_periods;
  w public.ns_capacity_wallets;
  anchored timestamptz := clock_timestamp();
BEGIN
  IF NEW.outcome IS DISTINCT FROM 'delivered' OR OLD.outcome IS NOT NULL THEN RETURN NEW; END IF;
  SELECT * INTO STRICT r FROM public.ns_multi_ai_spend_requests WHERE task_id = NEW.task_id;
  SELECT * INTO STRICT p FROM public.ns_multi_ai_periods WHERE id = r.period_id;
  IF p.kind <> 'trial' OR p.product_version NOT IN ('personal-trial-10d-v2', 'personal-trial-20260925-v1') THEN
    RETURN NEW;
  END IF;
  SELECT * INTO STRICT w FROM public.ns_capacity_wallets WHERE user_id = r.user_id AND kind = 'trial' FOR UPDATE;
  IF NOT w.elapsed_clock OR w.allowance NOT IN (16000, 40000) OR w.consumed > p.used_nuu THEN
    RAISE EXCEPTION 'personal_trial_lineage_conflict';
  END IF;
  UPDATE public.ns_capacity_wallets
  SET consumed = p.used_nuu,
      first_success_at = COALESCE(first_success_at, anchored),
      expires_at = COALESCE(first_success_at, anchored) + interval '240 hours'
  WHERE id = w.id;
  UPDATE public.ns_multi_ai_periods
  SET ends_at = LEAST(ends_at, COALESCE(w.first_success_at, anchored) + interval '240 hours')
  WHERE id = p.id;
  RETURN NEW;
END $function$;

-- 3. Core runtime context: replace legacy 'neuralsynch-free-20261205-v1' + 2-choice restriction with Core v2 (10 foundations)
CREATE OR REPLACE FUNCTION public.ns_personal_native_runtime_context_v1(
  p_user_id uuid,
  p_auth_session_id uuid,
  p_origin text,
  p_now timestamp with time zone DEFAULT clock_timestamp()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  s public.ns_personal_subscribers;
  config jsonb;
BEGIN
  PERFORM public.ns_payment_personal_identity_v1(p_user_id, p_auth_session_id);
  IF p_origin IS NULL
    OR p_origin NOT IN ('https://neuralsynch.ai','https://www.neuralsynch.ai','https://davidahagen-tech-neu-pygn.bolt.host','tauri://localhost','https://tauri.localhost')
    OR (p_origin IN ('tauri://localhost','https://tauri.localhost') AND EXISTS(SELECT 1 FROM auth.sessions WHERE id = p_auth_session_id AND oauth_client_id IS NOT NULL))
  THEN
    RAISE EXCEPTION 'personal_identity_denied' USING ERRCODE = '42501';
  END IF;

  PERFORM ns_commercial_review.free_trial_fallback(p_user_id);
  IF NOT ns_commercial_review.free_current(p_user_id, p_now) THEN
    RETURN public.ns_personal_before_free_runtime_context_v1(p_user_id, p_auth_session_id, p_origin, p_now);
  END IF;

  SELECT * INTO STRICT s FROM public.ns_personal_subscribers WHERE user_id = p_user_id;
  config := jsonb_build_object(
    'schema', 'personal-temporary-v1',
    'allowed_origins', jsonb_build_array(p_origin),
    'idle_seconds', 1800,
    'absolute_seconds', 86400,
    'free_authority_reference', s.free_authority_reference
  );

  RETURN jsonb_build_object(
    'identity_kind', 'personal',
    'client_id', s.client_id,
    'user_id', p_user_id,
    'name', 'Personal Intelligence Bank',
    'role', 'reader',
    'configuration', config,
    'configuration_hash', encode(extensions.digest(config::text, 'sha256'), 'hex'),
    'product_version', 'free-usd-0-monthly-v2',
    'entitlement_set_version', 'commercial_v2_free_10caps',
    'subscription_event_id', NULL,
    'free_subscription', true,
    'capabilities', jsonb_build_object(
      'personal_memory', true,
      'intelligence_bank', true,
      'save_to_bank', true,
      'recall_earlier_work', true,
      'continue_across_conversations', true,
      'capture_useful_information', true,
      'ai_rules_and_approvals', true,
      'your_authority', true,
      'privacy_and_permissions', true,
      'subscriber_control_center', true,
      'usage_and_subscription', true,
      'keenprompt_suggest', true,
      'keenprompt_full', public.ns_user_has_addon_entitlement_v1(p_user_id, 'keenprompt'),
      'axiom', public.ns_user_has_addon_entitlement_v1(p_user_id, 'ask-axiom'),
      'multi_ai', public.ns_user_has_addon_entitlement_v1(p_user_id, 'multi_ai'),
      'verify', public.ns_user_has_addon_entitlement_v1(p_user_id, 'verify'),
      'related_intelligence', public.ns_user_has_addon_entitlement_v1(p_user_id, 'related_intelligence'),
      'challenger', public.ns_user_has_addon_entitlement_v1(p_user_id, 'challenger'),
      'current_information', public.ns_user_has_addon_entitlement_v1(p_user_id, 'current_information'),
      'predict', public.ns_user_has_addon_entitlement_v1(p_user_id, 'predict'),
      'build_your_bank', public.ns_user_has_addon_entitlement_v1(p_user_id, 'build-your-bank'),
      'trusted_sources', public.ns_user_has_addon_entitlement_v1(p_user_id, 'use-trusted-sources'),
      'humanizer', public.ns_user_has_addon_entitlement_v1(p_user_id, 'humanizer'),
      'concept_lab', public.ns_user_has_addon_entitlement_v1(p_user_id, 'concept_lab'),
      'live_axiom', false
    ),
    'organizational_authority', false,
    'durable_admission', 'explicit-personal-consent-required'
  );
END $function$;

-- 4. Personal 10-day Trial runtime context: full 10 Core + 10 Personal trial + full KeenPrompt; Axiom LIVE strictly false
CREATE OR REPLACE FUNCTION public.ns_personal_pre_multai_runtime_context_v1(
  p_user_id uuid,
  p_auth_session_id uuid,
  p_origin text,
  p_now timestamp with time zone DEFAULT clock_timestamp()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  wallet public.ns_capacity_wallets;
  config jsonb;
BEGIN
  IF EXISTS(SELECT 1 FROM public.ns_personal_subscription_events WHERE user_id = p_user_id) THEN
    RETURN public.ns_personal_paid_runtime_context_v1(p_user_id, p_auth_session_id, p_origin, p_now);
  END IF;
  IF (p_origin IS NULL OR p_origin NOT IN ('https://neuralsynch.ai','https://www.neuralsynch.ai','tauri://localhost','https://tauri.localhost','https://davidahagen-tech-neu-pygn.bolt.host')) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'personal_identity_denied';
  END IF;
  PERFORM public.ns_payment_personal_identity_v1(p_user_id, p_auth_session_id);
  SELECT w.* INTO wallet
  FROM public.ns_capacity_wallets w
  JOIN public.ns_personal_subscribers s ON s.user_id = w.user_id AND s.client_id = w.client_id
  JOIN public.ns_clients c ON c.slug = w.client_id AND c.is_active
  WHERE w.user_id = p_user_id AND w.kind = 'trial';

  IF NOT FOUND OR wallet.starts_at > p_now OR wallet.expires_at <= p_now THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'personal_trial_expired_or_missing';
  END IF;

  config := jsonb_build_object(
    'schema', 'personal-temporary-v1',
    'allowed_origins', jsonb_build_array(p_origin),
    'idle_seconds', 1800,
    'absolute_seconds', 86400,
    'trial_id', wallet.id
  );

  RETURN jsonb_build_object(
    'identity_kind', 'personal',
    'client_id', wallet.client_id,
    'user_id', p_user_id,
    'name', 'Personal Intelligence Bank',
    'role', 'reader',
    'configuration', config,
    'configuration_hash', encode(extensions.digest(config::text, 'sha256'), 'hex'),
    'product_version', 'personal-trial-10d-v2',
    'entitlement_set_version', 'commercial_v2_personal_20caps',
    'subscription_event_id', NULL,
    'trial_id', wallet.id,
    'trial_allowance', wallet.allowance,
    'trial_consumed', wallet.consumed,
    'trial_first_success_at', wallet.first_success_at,
    'trial_expires_at', nullif(wallet.expires_at, 'infinity'::timestamptz),
    'capabilities', jsonb_build_object(
      'personal_memory', true,
      'intelligence_bank', true,
      'save_to_bank', true,
      'recall_earlier_work', true,
      'continue_across_conversations', true,
      'capture_useful_information', true,
      'ai_rules_and_approvals', true,
      'your_authority', true,
      'privacy_and_permissions', true,
      'subscriber_control_center', true,
      'usage_and_subscription', true,
      'multi_ai', true,
      'verify', true,
      'axiom', true,
      'related_intelligence', true,
      'challenger', true,
      'current_information', true,
      'predict', true,
      'build_your_bank', true,
      'trusted_sources', true,
      'humanizer', true,
      'keenprompt_suggest', true,
      'keenprompt_full', true,
      'concept_lab', public.ns_user_has_addon_entitlement_v1(p_user_id, 'concept_lab'),
      'live_axiom', false
    ),
    'organizational_authority', false,
    'durable_admission', 'explicit-personal-consent-required'
  );
END $function$;

-- 5. Core state reconciliation: support personal-trial-10d-v2 (16,000 NUU), ignore superseded free period, fix spendNd=0 false exhaustion
CREATE OR REPLACE FUNCTION public.ns_personal_before_free_core_state_v1(
  p_user uuid,
  p_session uuid,
  p_origin text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  ctx jsonb;
  pol public.ns_multi_ai_policies;
  per public.ns_multi_ai_periods;
  t public.ns_multai_trials;
  reason text;
  lim jsonb;
  wallet public.ns_capacity_wallets;
  qualified boolean := false;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('ns-personal:' || p_user::text, 0));
  ctx := public.ns_personal_runtime_context_v1(p_user, p_session, p_origin);
  SELECT * INTO pol FROM public.ns_multi_ai_policies WHERE client_id = ctx->>'client_id';

  IF pol.enabled
    AND pol.configuration->>'spend_version' IN ('multai-operational-20260927-v1', 'multai-operational-20261031-v2')
    AND EXISTS(
      SELECT 1 FROM public.ns_subscriber_release
      WHERE singleton AND actions_enabled
        AND (action_user_ids IS NULL OR p_user = ANY(action_user_ids))
        AND (action_client_ids IS NULL OR ctx->>'client_id' = ANY(action_client_ids))
    )
  THEN
    qualified := true;
    PERFORM pg_advisory_xact_lock(hashtextextended('multi-ai-spend:' || p_user::text, 0));
    IF ctx->>'subscription_event_id' IS NOT NULL THEN
      PERFORM public.ns_paid_capacity_wallet_v1('personal', p_user, p_session, p_origin);
    ELSIF ctx->>'product_version' IN ('personal-trial-10d-v2', 'personal-trial-20260925-v1') THEN
      SELECT * INTO STRICT wallet
      FROM public.ns_capacity_wallets
      WHERE id = (ctx->>'trial_id')::uuid
        AND user_id = p_user
        AND client_id = ctx->>'client_id'
        AND kind = 'trial'
      FOR UPDATE;

      IF wallet.elapsed_clock IS DISTINCT FROM true OR wallet.allowance NOT IN (16000, 40000) THEN
        RAISE EXCEPTION 'personal_trial_lineage_conflict';
      END IF;

      IF NOT EXISTS(
        SELECT 1 FROM public.ns_multi_ai_periods
        WHERE user_id = p_user AND billing_period_key = 'personal-trial:' || wallet.id::text
      ) THEN
        -- Ignore superseded kind='free' rows when transitioning an existing Core account to its 10-day Personal trial.
        IF EXISTS(
          SELECT 1 FROM public.ns_multi_ai_periods
          WHERE user_id = p_user
            AND kind <> 'free'
            AND revoked_at IS NULL
            AND starts_at <= clock_timestamp()
            AND ends_at > clock_timestamp()
        ) THEN
          RAISE EXCEPTION 'personal_trial_period_reconciliation_required';
        END IF;

        INSERT INTO public.ns_multi_ai_periods(
          user_id, product_version, billing_period_key, stripe_authority_reference,
          starts_at, ends_at, verified_at, kind, capacity_policy_id, capacity_allowance, used_nuu
        )
        VALUES(
          p_user,
          ctx->>'product_version',
          'personal-trial:' || wallet.id::text,
          COALESCE(NULLIF(wallet.authority_reference, ''), 'v75-personal-trial'),
          wallet.starts_at,
          wallet.expires_at,
          clock_timestamp(),
          'trial',
          wallet.policy_id,
          wallet.allowance,
          wallet.consumed
        );
      END IF;
    END IF;
  END IF;

  IF NOT qualified
    AND ctx->>'product_version' <> 'multai-usd-19-monthly-v1'
    AND NOT EXISTS(
      SELECT 1 FROM public.ns_multi_ai_periods p
      JOIN ns_commercial_review.period_policy cp ON cp.period_id = p.id
      WHERE p.user_id = p_user
        AND p.product_version = ctx->>'product_version'
        AND p.revoked_at IS NULL
        AND p.verified_at <= clock_timestamp()
        AND p.starts_at <= clock_timestamp()
        AND p.ends_at > clock_timestamp()
    )
  THEN
    RETURN jsonb_build_object('multai', false, 'runtime', ctx);
  END IF;

  SELECT * INTO pol FROM public.ns_multi_ai_policies WHERE client_id = ctx->>'client_id';
  IF pol.enabled IS DISTINCT FROM true
    OR COALESCE(pol.configuration->>'spend_version', '') NOT IN ('multai-operational-20260927-v1', 'multai-operational-20261031-v2')
    OR NOT EXISTS(
      SELECT 1 FROM public.ns_subscriber_release
      WHERE singleton AND actions_enabled
        AND (action_user_ids IS NULL OR p_user = ANY(action_user_ids))
        AND (action_client_ids IS NULL OR ctx->>'client_id' = ANY(action_client_ids))
    )
    OR EXISTS(
      SELECT 1 FROM public.ns_tenant_capabilities
      WHERE client_id = ctx->>'client_id' AND capability = 'multi_ai' AND NOT enabled
    )
  THEN
    reason := 'release_or_policy_unavailable';
  END IF;

  IF (
    SELECT count(*) FROM public.ns_multi_ai_periods
    WHERE user_id = p_user
      AND product_version = ctx->>'product_version'
      AND revoked_at IS NULL
      AND verified_at <= clock_timestamp()
      AND starts_at <= clock_timestamp()
      AND ends_at > clock_timestamp()
  ) <> 1 THEN
    reason := 'verified_period_required';
  ELSE
    SELECT * INTO per FROM public.ns_multi_ai_periods
    WHERE user_id = p_user
      AND product_version = ctx->>'product_version'
      AND revoked_at IS NULL
      AND verified_at <= clock_timestamp()
      AND starts_at <= clock_timestamp()
      AND ends_at > clock_timestamp();
  END IF;

  lim := public.ns_multai_period_limits_v1(per.id);
  IF per.kind = 'trial' AND per.product_version = 'multai-usd-19-monthly-v1' THEN
    SELECT * INTO STRICT t FROM public.ns_multai_trials WHERE period_id = per.id;
    IF t.canceled_at IS NOT NULL OR t.ends_at <= clock_timestamp() THEN
      reason := 'trial_expired_or_canceled';
    END IF;
  END IF;

  IF reason IS NULL AND (
    per.used_nuu + per.held_nuu >= (lim->>'periodNuu')::bigint
    OR ((lim->>'spendNd')::bigint > 0 AND per.settled_nd + per.held_nd >= (lim->>'spendNd')::bigint)
  ) THEN
    reason := 'capacity_exhausted';
  END IF;

  IF reason IS NULL AND (
    SELECT count(*) FROM public.ns_multi_ai_spend_requests
    WHERE user_id = p_user AND status = 'active' AND expires_at > clock_timestamp()
  ) >= (lim->>'concurrency')::int THEN
    reason := 'concurrency_exhausted';
  END IF;

  RETURN jsonb_build_object('multai', true, 'runtime', ctx, 'policy', to_jsonb(pol), 'period', to_jsonb(per), 'limits', lim, 'reason', reason);
END $function$;

-- 6. Capacity status RPC: read active Personal trial wallet (16,000 NUU) cleanly with awaiting_first_success vs active
CREATE OR REPLACE FUNCTION public.ns_multai_capacity_status_v1(p_user uuid, p_session uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  result jsonb;
  a public.ns_multai_auto_reload;
  auto_offer jsonb;
  receipts jsonb;
  spent bigint;
  v_wallet public.ns_capacity_wallets;
  v_v2 public.ns_multi_ai_periods;
  v_lim jsonb;
  v_allowance bigint;
  v_bought bigint;
  v_bought_held bigint;
  v_trial_status text;
BEGIN
  result := public.ns_multai_capacity_base_status_v1(p_user, p_session);
  IF result->>'status' = 'no_active_period' THEN
    v_bought := COALESCE((result->>'purchased_remaining')::bigint, 0);
    v_bought_held := COALESCE((result->>'purchased_reserved')::bigint, 0);

    -- First check active 10-day Personal trial wallet (universal v75 starting offer: 16,000 NUU)
    SELECT * INTO v_wallet
    FROM public.ns_capacity_wallets w
    WHERE w.user_id = p_user
      AND w.kind = 'trial'
      AND w.starts_at <= clock_timestamp()
      AND w.expires_at > clock_timestamp()
      AND NOT EXISTS (
        SELECT 1 FROM public.ns_personal_subscription_events e
        WHERE e.user_id = p_user
          AND e.effective_at <= clock_timestamp()
          AND e.permits_access
          AND e.expires_at > clock_timestamp()
      )
    ORDER BY w.starts_at DESC
    LIMIT 1;

    IF FOUND THEN
      v_trial_status := CASE
        WHEN v_wallet.elapsed_clock AND v_wallet.first_success_at IS NULL THEN 'awaiting_first_success'
        WHEN v_wallet.expires_at <= clock_timestamp() THEN 'expired'
        WHEN v_wallet.consumed + v_wallet.held >= v_wallet.allowance THEN 'exhausted'
        ELSE 'active'
      END;
      RETURN jsonb_build_object(
        'status', CASE
          WHEN v_wallet.consumed + v_wallet.held >= v_wallet.allowance THEN 'exhausted'
          WHEN v_wallet.consumed + v_wallet.held >= (0.8 * v_wallet.allowance) THEN 'approaching_limit'
          ELSE 'available'
        END,
        'period_kind', 'trial',
        'product_version', 'personal-trial-10d-v2',
        'trial_id', v_wallet.id,
        'trial_status', v_trial_status,
        'first_success_at', v_wallet.first_success_at,
        'expires_at', nullif(v_wallet.expires_at, 'infinity'::timestamptz),
        'allowance', v_wallet.allowance,
        'used', v_wallet.consumed,
        'reserved', v_wallet.held,
        'remaining_nuu', GREATEST(0, v_wallet.allowance - v_wallet.consumed - v_wallet.held) + GREATEST(0, v_bought - v_bought_held),
        'renews_at', nullif(v_wallet.expires_at, 'infinity'::timestamptz),
        'included_allowance', v_wallet.allowance,
        'included_used', v_wallet.consumed,
        'included_reserved', v_wallet.held,
        'purchased_remaining', v_bought,
        'purchased_reserved', v_bought_held,
        'offers', '[]'::jsonb,
        'recommend_personal', false,
        'options', jsonb_build_array('view_plans', 'continue_on_core'),
        'automatic_overage', false,
        'auto_reload', jsonb_build_object('enabled', false, 'receipts', '[]'::jsonb)
      );
    END IF;

    PERFORM ns_commercial_review.free_trial_fallback(p_user);
    SELECT * INTO v_v2
    FROM public.ns_multi_ai_periods
    WHERE user_id = p_user
      AND product_version IN (
        'free-usd-0-monthly-v2',
        'neuralsynch-free-20261205-v1',
        'multai-usd-9-monthly-v2',
        'personal-usd-19-monthly-v2',
        'professional-usd-49-monthly-v2',
        'professional-complete-usd-99-monthly-v2',
        'enterprise-usd-199-monthly-v2',
        'organizational-usd-499-monthly-v2'
      )
      AND revoked_at IS NULL
      AND verified_at <= clock_timestamp()
      AND starts_at <= clock_timestamp()
      AND ends_at > clock_timestamp()
      AND (
        kind <> 'trial'
        OR EXISTS (
          SELECT 1 FROM public.ns_multai_trials t
          WHERE t.period_id = public.ns_multi_ai_periods.id
            AND t.canceled_at IS NULL
            AND (t.ends_at IS NULL OR t.ends_at > clock_timestamp())
        )
      )
    ORDER BY starts_at DESC
    LIMIT 1;

    IF NOT FOUND AND ns_commercial_review.free_current(p_user) THEN
      PERFORM ns_commercial_review.free_period(p_user);
      SELECT * INTO v_v2
      FROM public.ns_multi_ai_periods
      WHERE user_id = p_user
        AND kind = 'free'
        AND revoked_at IS NULL
        AND starts_at <= clock_timestamp()
        AND ends_at > clock_timestamp()
      ORDER BY starts_at DESC
      LIMIT 1;
    END IF;

    IF FOUND THEN
      v_lim := public.ns_multai_period_limits_v1(v_v2.id);
      v_allowance := COALESCE((v_lim->>'periodNuu')::bigint, v_v2.capacity_allowance, 2500);
      RETURN jsonb_build_object(
        'status', CASE
          WHEN v_v2.used_nuu + v_v2.held_nuu >= v_allowance THEN 'exhausted'
          WHEN v_v2.used_nuu + v_v2.held_nuu >= (0.8 * v_allowance) THEN 'approaching_limit'
          ELSE 'available'
        END,
        'period_kind', v_v2.kind,
        'product_version', v_v2.product_version,
        'allowance', v_allowance,
        'used', v_v2.used_nuu,
        'reserved', v_v2.held_nuu,
        'remaining_nuu', GREATEST(0, v_allowance - v_v2.used_nuu - v_v2.held_nuu) + GREATEST(0, v_bought - v_bought_held),
        'renews_at', v_v2.ends_at,
        'included_allowance', v_allowance,
        'included_used', LEAST(v_v2.used_nuu, v_allowance),
        'included_reserved', GREATEST(0, v_v2.held_nuu - v_v2.purchased_held_nuu),
        'purchased_remaining', v_bought,
        'purchased_reserved', v_bought_held,
        'offers', '[]'::jsonb,
        'recommend_personal', false,
        'options', jsonb_build_array('view_plans', 'wait_for_renewal'),
        'automatic_overage', false,
        'auto_reload', jsonb_build_object('enabled', false, 'receipts', '[]'::jsonb)
      );
    END IF;
  END IF;

  IF result->>'period_kind' = 'free' THEN
    RETURN result || jsonb_build_object('auto_reload', jsonb_build_object('enabled', false, 'receipts', '[]'::jsonb));
  END IF;

  SELECT * INTO a FROM public.ns_multai_auto_reload WHERE user_id = p_user;
  SELECT jsonb_build_object('id', f.id, 'capacity', f.capacity, 'amount_minor', f.amount_minor) INTO auto_offer
  FROM public.ns_multai_capacity_offers f
  WHERE f.enabled AND f.purchase_mode = 'auto' AND f.amount_minor = 810 AND f.capacity = 12500
    AND EXISTS (
      SELECT 1 FROM public.ns_multi_ai_periods p
      WHERE p.user_id = p_user
        AND ns_commercial_review.refill_identity(p.id)->>'account' = f.account_id
        AND ns_commercial_review.refill_identity(p.id)->>'auto_eligible' = 'true'
        AND (NOT (ns_commercial_review.refill_identity(p.id) ? 'environment') OR (ns_commercial_review.refill_identity(p.id)->>'environment' = 'live') = f.livemode)
    )
  ORDER BY f.id LIMIT 1;

  SELECT COALESCE(sum((offer->>'amount_minor')::bigint), 0) INTO spent
  FROM public.ns_multai_capacity_orders
  WHERE user_id = p_user
    AND auto_month = date_trunc('month', clock_timestamp() AT TIME ZONE 'UTC')::date
    AND auto_state IN ('reserved', 'dispatched', 'paid');

  SELECT COALESCE(jsonb_agg(x ORDER BY x.created_at DESC), '[]') INTO receipts
  FROM (
    SELECT id, created_at, credited_at, auto_state, (offer->>'amount_minor')::int amount_minor, (offer->>'capacity')::int capacity
    FROM public.ns_multai_capacity_orders
    WHERE user_id = p_user AND auto_state IS NOT NULL
    ORDER BY created_at DESC LIMIT 20
  ) x;

  RETURN result || jsonb_build_object(
    'auto_reload', jsonb_build_object(
      'enabled', COALESCE(a.enabled, false),
      'monthly_cap_minor', COALESCE(a.monthly_cap_minor, 0),
      'threshold', 1000,
      'month_committed_minor', spent,
      'paused_reason', a.paused_reason,
      'offer', auto_offer,
      'receipts', receipts
    )
  );
END $function$;

-- 7. Window capacity label for personal-trial-10d-v2
CREATE OR REPLACE FUNCTION public.ns_subscriber_window_before_free_capacity_v1(
  p_kind text,
  p_user uuid,
  p_session uuid,
  p_origin text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET "TimeZone" = 'UTC'
AS $function$
DECLARE
  ctx jsonb;
  bound jsonb;
  wallet public.ns_capacity_wallets;
  reading jsonb;
  plan text;
  checked timestamptz;
  week_start timestamptz;
  total numeric;
  weekly numeric;
BEGIN
  IF p_kind = 'personal' THEN ctx := public.ns_personal_runtime_context_v1(p_user, p_session, p_origin);
  ELSIF p_kind = 'organizational' THEN ctx := public.ns_organizational_runtime_context_v1(p_user, p_session, p_origin);
  ELSE RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'capacity_identity_denied'; END IF;
  IF ctx->>'client_id' IS NULL THEN RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'capacity_scope_denied'; END IF;

  bound := public.ns_paid_capacity_wallet_v1(p_kind, p_user, p_session, p_origin);
  IF bound IS NOT NULL THEN
    SELECT * INTO STRICT wallet FROM public.ns_capacity_wallets WHERE id = (bound->>'id')::uuid AND client_id = ctx->>'client_id';
  ELSIF p_kind = 'personal' AND ctx->>'trial_id' IS NOT NULL THEN
    SELECT * INTO STRICT wallet FROM public.ns_capacity_wallets WHERE id = (ctx->>'trial_id')::uuid AND client_id = ctx->>'client_id' AND user_id = p_user AND kind = 'trial';
  END IF;

  IF p_kind = 'personal' AND ctx->>'trial_id' IS NULL AND ctx->>'product_version' = 'multai-usd-19-monthly-v1' AND
    (wallet.id IS NULL OR EXISTS(
      SELECT 1 FROM public.ns_multi_ai_periods p
      WHERE p.paid_wallet_id = wallet.id AND p.user_id = p_user
        AND p.product_version = ctx->>'product_version' AND p.revoked_at IS NULL
        AND p.starts_at <= clock_timestamp() AND p.ends_at > clock_timestamp()
    )) THEN
    reading := public.ns_multai_capacity_status_v1(p_user, p_session);
  END IF;

  checked := clock_timestamp();
  IF wallet.id IS NOT NULL AND (wallet.starts_at > checked OR wallet.expires_at <= checked) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'capacity_period_expired';
  END IF;

  IF COALESCE(reading->>'status', '') NOT IN ('available', 'approaching_limit', 'exhausted') AND wallet.id IS NOT NULL THEN
    IF COALESCE(wallet.settled_plan, wallet.allocation_plan) = 'multai' THEN
      reading := jsonb_build_object('status', 'unavailable');
    ELSE
      reading := jsonb_build_object(
        'status', CASE WHEN wallet.consumed + wallet.held >= wallet.allowance THEN 'exhausted' ELSE 'available' END,
        'period_kind', wallet.kind,
        'trial_status', CASE
          WHEN wallet.kind <> 'trial' THEN NULL
          WHEN wallet.elapsed_clock AND wallet.first_success_at IS NULL THEN 'awaiting_first_success'
          WHEN wallet.expires_at <= checked THEN 'expired'
          WHEN wallet.consumed + wallet.held >= wallet.allowance THEN 'exhausted'
          ELSE 'active'
        END,
        'first_success_at', wallet.first_success_at,
        'included_allowance', wallet.allowance,
        'included_used', wallet.consumed,
        'included_reserved', wallet.held,
        'purchased_remaining', 0,
        'purchased_reserved', 0,
        'renews_at', CASE WHEN isfinite(wallet.expires_at) THEN wallet.expires_at END
      );
    END IF;
  END IF;

  IF wallet.allocation_review_required THEN
    reading := jsonb_build_object('status', 'allocation_review_required');
  END IF;

  plan := CASE COALESCE(wallet.settled_plan, wallet.allocation_plan, ctx->>'product_version')
    WHEN 'multai' THEN 'Multai'
    WHEN 'multai_v2' THEN 'Multai'
    WHEN 'personal' THEN 'Personal'
    WHEN 'personal_v2' THEN 'Personal'
    WHEN 'personal_pro' THEN 'Personal Pro'
    WHEN 'professional' THEN 'Professional'
    WHEN 'professional_complete' THEN 'Professional Complete'
    WHEN 'organization' THEN 'Organization'
    WHEN 'organizational' THEN 'Organizational'
    WHEN 'enterprise' THEN 'Enterprise'
    WHEN 'enterprise_v2' THEN 'Enterprise'
    WHEN 'multai-usd-19-monthly-v1' THEN 'Multai'
    WHEN 'multai-usd-9-monthly-v2' THEN 'Multai'
    WHEN 'individual-usd-39-monthly-v1' THEN 'Personal'
    WHEN 'individual-usd-390-yearly-v1' THEN 'Personal'
    WHEN 'personal-usd-19-monthly-v2' THEN 'Personal'
    WHEN 'individual-pro-usd-99-monthly-v1' THEN 'Personal Pro'
    WHEN 'individual-pro-usd-990-yearly-v1' THEN 'Personal Pro'
    WHEN 'personal-trial-10d-v2' THEN 'Personal (10-Day Trial)'
    WHEN 'personal-trial-20260925-v1' THEN 'Personal'
  END;

  IF wallet.id IS NOT NULL THEN
    week_start := GREATEST(wallet.starts_at, date_trunc('week', checked));
    SELECT COALESCE(sum(e.quantity), 0), COALESCE(sum(e.quantity) FILTER (WHERE e.occurred_at >= week_start), 0)
    INTO total, weekly
    FROM public.ns_tenant_usage_events e
    WHERE e.client_id = wallet.client_id
      AND e.unit = 'nuu'
      AND e.metadata->>'wallet_id' = wallet.id::text
      AND e.occurred_at <= checked
      AND (
        e.operation IN ('paid_delivery', 'paid_period_delta', 'keenprompt_set_generated')
        OR (e.operation = 'intake_delivery' AND e.metadata->>'period_id' IS NULL)
      );
    IF total = wallet.consumed AND weekly >= 0 AND weekly = trunc(weekly) THEN
      reading := COALESCE(reading, '{}') || jsonb_build_object('weekly_used', weekly, 'weekly_start', week_start, 'weekly_timezone', 'UTC');
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'schema', 'neuralsynch.subscriber-window-capacity.v1',
    'checked_at', checked,
    'scope', jsonb_build_object('kind', p_kind, 'client_id', ctx->>'client_id', 'user_id', p_user),
    'plan', plan,
    'upgrades', COALESCE((
      SELECT jsonb_agg(entry ORDER BY settled_at DESC)
      FROM (
        SELECT q.settled_at, jsonb_build_object(
          'id', q.id,
          'settled_at', q.settled_at,
          'added_capacity', q.granted_nuu,
          'previous_available', GREATEST(0, (q.context#>>'{wallet_before,allowance}')::bigint - (q.context#>>'{wallet_before,consumed}')::bigint - (q.context#>>'{wallet_before,held}')::bigint),
          'source', CASE WHEN q.internal_authority_record_id IS NOT NULL THEN 'approved_internal_agreement' ELSE 'verified_payment' END
        ) entry
        FROM public.ns_payment_plan_changes q
        WHERE q.wallet_id = wallet.id AND q.state = 'settled' AND q.granted_nuu > 0
        ORDER BY q.settled_at DESC LIMIT 10
      ) history
    ), '[]'::jsonb),
    'capacity', COALESCE(reading, jsonb_build_object('status', 'unavailable'))
  );
END $function$;

-- 8. KeenPrompt atomic ledger: debit active Personal trial wallet (16,000 NUU) + anchor 240h clock ONCE on first qualifying non-replay charge!
CREATE OR REPLACE FUNCTION public.ns_keenprompt_record_or_replay_set_v1(
  p_user_id uuid,
  p_conversation_key text,
  p_reply_turn_digest text,
  p_mode text,
  p_nuu_charge integer,
  p_suggestions_jsonb jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_existing public.ns_keenprompt_sets;
  v_wallet public.ns_capacity_wallets;
  v_has_trial_wallet boolean := false;
  v_period public.ns_multi_ai_periods;
  v_lim jsonb;
  v_allowance bigint := NULL;
  v_used bigint := NULL;
  v_held bigint := 0;
  v_remaining bigint := NULL;
  v_client_id text;
  v_set_id uuid;
  v_corr_id text;
  v_now timestamptz := clock_timestamp();
  v_first_success timestamptz := NULL;
  v_expires_at timestamptz := NULL;
  v_trial_status text := NULL;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'keenprompt_user_required' USING ERRCODE = '22023';
  END IF;
  IF p_mode NOT IN ('suggest', 'improve', 'compose') THEN
    RAISE EXCEPTION 'keenprompt_invalid_mode' USING ERRCODE = '22023';
  END IF;
  IF p_conversation_key IS NULL OR length(btrim(p_conversation_key)) = 0 OR length(p_conversation_key) > 256 THEN
    RAISE EXCEPTION 'keenprompt_invalid_conversation_key' USING ERRCODE = '22023';
  END IF;
  IF p_reply_turn_digest IS NULL OR length(btrim(p_reply_turn_digest)) = 0 OR length(p_reply_turn_digest) > 256 THEN
    RAISE EXCEPTION 'keenprompt_invalid_turn_digest' USING ERRCODE = '22023';
  END IF;
  IF p_nuu_charge IS NULL OR p_nuu_charge < 0 OR p_nuu_charge > 100 THEN
    RAISE EXCEPTION 'keenprompt_invalid_nuu_charge' USING ERRCODE = '22023';
  END IF;
  IF p_suggestions_jsonb IS NULL THEN
    RAISE EXCEPTION 'keenprompt_suggestions_required' USING ERRCODE = '22023';
  END IF;

  -- Serialize with NeuralSynch core multi-ai / personal capacity spend lock
  PERFORM pg_advisory_xact_lock(hashtextextended('multi-ai-spend:' || p_user_id::text, 0));

  -- Check active 10-day Personal trial wallet first (unless an active paid subscription supersedes it)
  SELECT * INTO v_wallet
  FROM public.ns_capacity_wallets w
  WHERE w.user_id = p_user_id
    AND w.kind = 'trial'
    AND w.starts_at <= v_now
    AND w.expires_at > v_now
    AND NOT EXISTS (
      SELECT 1 FROM public.ns_personal_subscription_events e
      WHERE e.user_id = p_user_id
        AND e.effective_at <= v_now
        AND e.permits_access
        AND e.expires_at > v_now
    )
  ORDER BY w.starts_at DESC
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    v_has_trial_wallet := true;
    v_allowance := v_wallet.allowance;
    v_used := v_wallet.consumed;
    v_held := v_wallet.held;
    v_remaining := GREATEST(0, v_allowance - v_used - v_held);
    v_first_success := v_wallet.first_success_at;
    v_expires_at := nullif(v_wallet.expires_at, 'infinity'::timestamptz);
    v_trial_status := CASE
      WHEN v_wallet.elapsed_clock AND v_wallet.first_success_at IS NULL THEN 'awaiting_first_success'
      WHEN v_wallet.expires_at <= v_now THEN 'expired'
      WHEN v_used + v_held >= v_allowance THEN 'exhausted'
      ELSE 'active'
    END;
  ELSE
    -- Locate current active non-expired period (Core free or paid)
    SELECT * INTO v_period
    FROM public.ns_multi_ai_periods
    WHERE user_id = p_user_id
      AND revoked_at IS NULL
      AND verified_at <= v_now
      AND starts_at <= v_now
      AND ends_at > v_now
      AND (
        kind <> 'trial'
        OR EXISTS (
          SELECT 1 FROM public.ns_multai_trials t
          WHERE t.period_id = public.ns_multi_ai_periods.id
            AND t.canceled_at IS NULL
            AND (t.ends_at IS NULL OR t.ends_at > v_now)
        )
      )
    ORDER BY starts_at DESC
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND AND ns_commercial_review.free_current(p_user_id) THEN
      PERFORM ns_commercial_review.free_period(p_user_id);
      SELECT * INTO v_period
      FROM public.ns_multi_ai_periods
      WHERE user_id = p_user_id
        AND kind = 'free'
        AND revoked_at IS NULL
        AND starts_at <= v_now
        AND ends_at > v_now
      ORDER BY starts_at DESC
      LIMIT 1
      FOR UPDATE;
    END IF;

    IF FOUND THEN
      v_lim := public.ns_multai_period_limits_v1(v_period.id);
      v_allowance := COALESCE((v_lim->>'periodNuu')::bigint, v_period.capacity_allowance, 2500);
      v_used := v_period.used_nuu;
      v_held := v_period.held_nuu;
      v_remaining := GREATEST(0, v_allowance - v_used - v_held);
    END IF;
  END IF;

  -- Idempotency check: same user + conversation + turn digest + mode NEVER double-charges and NEVER anchors trial clock
  SELECT * INTO v_existing
  FROM public.ns_keenprompt_sets
  WHERE user_id = p_user_id
    AND conversation_key = p_conversation_key
    AND reply_turn_digest = p_reply_turn_digest
    AND mode = p_mode;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'idempotent_replay', true,
      'set_id', v_existing.id,
      'nuu_charged', 0,
      'original_nuu_charged', v_existing.nuu_charged,
      'suggestions', v_existing.suggestions_jsonb,
      'wallet_id', CASE WHEN v_has_trial_wallet THEN v_wallet.id ELSE NULL END,
      'period_id', v_period.id,
      'allowance_nuu', v_allowance,
      'used_nuu', v_used,
      'remaining_nuu', v_remaining,
      'trial_status', v_trial_status,
      'first_success_at', v_first_success,
      'expires_at', v_expires_at,
      'no_daily_quota', true
    );
  END IF;

  -- Debit active trial wallet or active period balance & emit immutable usage ledger row
  IF v_has_trial_wallet AND p_nuu_charge > 0 THEN
    IF v_remaining < p_nuu_charge THEN
      RAISE EXCEPTION 'keenprompt_insufficient_nuu' USING ERRCODE = 'P0001';
    END IF;

    IF v_wallet.elapsed_clock AND v_wallet.first_success_at IS NULL THEN
      v_first_success := v_now;
      v_expires_at := v_now + interval '240 hours';
      UPDATE public.ns_capacity_wallets
      SET consumed = consumed + p_nuu_charge,
          first_success_at = v_first_success,
          expires_at = v_expires_at
      WHERE id = v_wallet.id;
    ELSE
      UPDATE public.ns_capacity_wallets
      SET consumed = consumed + p_nuu_charge
      WHERE id = v_wallet.id;
    END IF;

    v_used := v_used + p_nuu_charge;
    v_remaining := GREATEST(0, v_allowance - v_used - v_held);
    v_trial_status := CASE
      WHEN v_used + v_held >= v_allowance THEN 'exhausted'
      ELSE 'active'
    END;

    -- Keep any materialized personal-trial period row in sync
    UPDATE public.ns_multi_ai_periods
    SET used_nuu = v_used,
        ends_at = CASE WHEN v_expires_at IS NOT NULL THEN LEAST(ends_at, v_expires_at) ELSE ends_at END
    WHERE user_id = p_user_id
      AND billing_period_key = 'personal-trial:' || v_wallet.id::text;

    v_corr_id := 'keenprompt:' || p_user_id::text || ':' || encode(extensions.digest(p_conversation_key || '|' || p_reply_turn_digest || '|' || p_mode, 'sha256'), 'hex');
    INSERT INTO public.ns_tenant_usage_events(
      client_id, capability, operation, quantity, unit, correlation_id, metadata
    )
    VALUES (
      v_wallet.client_id,
      'keenprompt',
      'keenprompt_set_generated',
      p_nuu_charge,
      'nuu',
      v_corr_id,
      jsonb_build_object(
        'keenprompt_version', 'v1',
        'wallet_id', v_wallet.id,
        'mode', p_mode,
        'conversation_key', left(p_conversation_key, 128),
        'reply_turn_digest', left(p_reply_turn_digest, 128),
        'trial_anchored_on_this_turn', (v_wallet.first_success_at IS NULL),
        'no_daily_quota', true
      )
    );
  ELSIF v_period.id IS NOT NULL AND p_nuu_charge > 0 THEN
    IF v_remaining < p_nuu_charge THEN
      RAISE EXCEPTION 'keenprompt_insufficient_nuu' USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.ns_multi_ai_periods
    SET used_nuu = used_nuu + p_nuu_charge
    WHERE id = v_period.id;

    v_used := v_used + p_nuu_charge;
    v_remaining := GREATEST(0, v_allowance - v_used - v_held);

    SELECT client_id INTO v_client_id
    FROM public.ns_personal_subscribers
    WHERE user_id = p_user_id;

    IF v_client_id IS NOT NULL THEN
      v_corr_id := 'keenprompt:' || p_user_id::text || ':' || encode(extensions.digest(p_conversation_key || '|' || p_reply_turn_digest || '|' || p_mode, 'sha256'), 'hex');
      INSERT INTO public.ns_tenant_usage_events(
        client_id, capability, operation, quantity, unit, correlation_id, metadata
      )
      VALUES (
        v_client_id,
        'keenprompt',
        'keenprompt_set_generated',
        p_nuu_charge,
        'nuu',
        v_corr_id,
        jsonb_build_object(
          'keenprompt_version', 'v1',
          'period_id', v_period.id,
          'mode', p_mode,
          'conversation_key', left(p_conversation_key, 128),
          'reply_turn_digest', left(p_reply_turn_digest, 128),
          'no_daily_quota', true
        )
      );
    END IF;
  END IF;

  INSERT INTO public.ns_keenprompt_sets(
    user_id, conversation_key, reply_turn_digest, mode, nuu_charged, suggestions_jsonb
  )
  VALUES (
    p_user_id, p_conversation_key, p_reply_turn_digest, p_mode, p_nuu_charge, p_suggestions_jsonb
  )
  RETURNING id INTO v_set_id;

  RETURN jsonb_build_object(
    'idempotent_replay', false,
    'set_id', v_set_id,
    'nuu_charged', p_nuu_charge,
    'original_nuu_charged', p_nuu_charge,
    'suggestions', p_suggestions_jsonb,
    'wallet_id', CASE WHEN v_has_trial_wallet THEN v_wallet.id ELSE NULL END,
    'period_id', v_period.id,
    'allowance_nuu', v_allowance,
    'used_nuu', v_used,
    'remaining_nuu', v_remaining,
    'trial_status', v_trial_status,
    'first_success_at', v_first_success,
    'expires_at', v_expires_at,
    'no_daily_quota', true
  );
END $function$;

-- 9. Runtime snapshot: surface live trial_status, first_success_at, expires_at, active_capability_count, keenprompt_full_trial_active
CREATE OR REPLACE FUNCTION public.ns_keenprompt_runtime_snapshot_v1(
  p_user_id uuid,
  p_auth_session_id uuid,
  p_origin text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_runtime jsonb;
  v_capacity jsonb;
  v_pref jsonb;
  v_welcome jsonb;
  v_has_addon boolean;
  v_pv text;
  v_allowance bigint;
  v_used bigint;
  v_reserved bigint;
  v_purchased bigint;
  v_remaining bigint;
  v_cap_count integer;
  v_in_trial boolean;
BEGIN
  v_runtime := public.ns_personal_runtime_context_v1(p_user_id, p_auth_session_id, p_origin);
  v_capacity := public.ns_multai_capacity_status_v1(p_user_id, p_auth_session_id);
  v_pref := public.ns_keenprompt_get_preference_v1(p_user_id);
  v_welcome := public.ns_installation_welcome_status_v1(p_user_id);
  v_has_addon := public.ns_user_has_addon_entitlement_v1(p_user_id, 'keenprompt');
  v_pv := COALESCE(v_runtime->>'product_version', 'free-usd-0-monthly-v2');
  v_in_trial := (v_runtime->>'trial_id') IS NOT NULL OR position('trial' in lower(v_pv)) > 0;

  v_cap_count := CASE
    WHEN v_pv IN ('professional-complete-usd-99-monthly-v2', 'enterprise-usd-199-monthly-v2', 'organizational-usd-499-monthly-v2') THEN 28
    WHEN v_pv = 'professional-usd-49-monthly-v2' THEN 27
    WHEN v_pv IN ('personal-trial-10d-v2', 'personal-usd-19-monthly-v2', 'individual-usd-39-monthly-v1', 'individual-usd-390-yearly-v1', 'personal-trial-20260925-v1') THEN 20
    WHEN v_pv IN ('multai-usd-9-monthly-v2', 'multai-trial-10d-v2', 'multai-usd-19-monthly-v1') THEN 14
    ELSE 10
  END;

  v_allowance := COALESCE((v_capacity->>'allowance')::bigint, (v_capacity->>'included_allowance')::bigint, 0);
  v_used := COALESCE((v_capacity->>'used')::bigint, (v_capacity->>'included_used')::bigint, 0);
  v_reserved := COALESCE((v_capacity->>'reserved')::bigint, (v_capacity->>'included_reserved')::bigint, 0);
  v_purchased := GREATEST(0, COALESCE((v_capacity->>'purchased_remaining')::bigint, 0) - COALESCE((v_capacity->>'purchased_reserved')::bigint, 0));
  v_remaining := GREATEST(0, v_allowance - v_used - v_reserved) + v_purchased;

  RETURN jsonb_build_object(
    'schema', 'neuralsynch.companion-runtime-snapshot.v1',
    'origin', p_origin,
    'client_id', v_runtime->>'client_id',
    'product_version', v_pv,
    'entitlement_set_version', v_runtime->>'entitlement_set_version',
    'active_capability_count', v_cap_count,
    'total_catalog_capabilities', 29,
    'trial_active', v_in_trial,
    'trial_id', COALESCE(v_runtime->>'trial_id', v_capacity->>'trial_id'),
    'trial_status', v_capacity->>'trial_status',
    'first_success_at', COALESCE(v_runtime->>'trial_first_success_at', v_capacity->>'first_success_at'),
    'expires_at', COALESCE(v_runtime->>'trial_expires_at', v_capacity->>'expires_at'),
    'keenprompt_addon_active', v_has_addon,
    'keenprompt_full_trial_active', v_in_trial,
    'keenprompt_preference', v_pref,
    'welcome_delivery', v_welcome,
    'capacity', v_capacity || jsonb_build_object('remaining_nuu', v_remaining),
    'runtime_capabilities', v_runtime->'capabilities'
  );
END $function$;

-- 10. Diagnostics snapshot: surface live trial_status, first_success_at, expires_at, active_capability_count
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
  v_pv text;
BEGIN
  v_runtime := public.ns_personal_runtime_context_v1(p_user_id, p_auth_session_id, p_origin);
  v_client_id := v_runtime->>'client_id';
  IF v_client_id IS NULL OR length(btrim(v_client_id)) = 0 THEN
    RAISE EXCEPTION 'subscriber_scope_missing' USING ERRCODE = '42501';
  END IF;
  v_pv := COALESCE(v_runtime->>'product_version', 'free-usd-0-monthly-v2');

  SELECT count(*)::integer, max(r.id::text)::uuid
  INTO v_bank_count, v_sample_id
  FROM public.ns_records r
  WHERE r.client_id = v_client_id
    AND r.attributes->>'personal_owner_user_id' = p_user_id::text
    AND r.status = 'active';

  SELECT s.id, s.created_at
  INTO v_latest_set_id, v_latest_set_at
  FROM public.ns_keenprompt_sets s
  WHERE s.user_id = p_user_id
  ORDER BY s.created_at DESC
  LIMIT 1;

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

  v_welcome := public.ns_installation_welcome_status_v1(p_user_id);

  SELECT count(*)::integer
  INTO v_paused_intake
  FROM public.ns_initial_intake_jobs j
  WHERE j.client_id = v_client_id
    AND j.requested_by = p_user_id
    AND j.status IN ('paused', 'failed');

  SELECT count(*)::integer
  INTO v_open_cases
  FROM public.ns_subscriber_support_cases sc
  WHERE sc.client_id = v_client_id
    AND sc.actor_user_id = p_user_id
    AND sc.status IN ('open', 'investigating');

  RETURN jsonb_build_object(
    'client_id', v_client_id,
    'product_version', v_pv,
    'trial_status', v_capacity->>'trial_status',
    'first_success_at', v_capacity->>'first_success_at',
    'expires_at', v_capacity->>'expires_at',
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

-- 11. Automated Personal trial onboarding (new AND qualified existing accounts):
--     Permanent Core fallback wired from day 1, ns_multi_ai_policies provisioned, all 10 Personal trial capabilities enabled, Axiom LIVE disabled.
CREATE OR REPLACE FUNCTION public.ns_start_personal_trial_v1(
  p_user uuid,
  p_session uuid,
  p_origin text,
  p_accept boolean,
  p_actor uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  release public.ns_subscriber_release;
  cid text;
  trial uuid := gen_random_uuid();
  started timestamptz := clock_timestamp();
  v_guard jsonb;
  v_cap text;
BEGIN
  IF p_origin IS NULL
    OR p_origin NOT IN ('https://neuralsynch.ai','https://www.neuralsynch.ai','https://davidahagen-tech-neu-pygn.bolt.host')
    OR p_accept IS DISTINCT FROM true
  THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'trial_explicit_verified_identity_required';
  END IF;
  PERFORM public.ns_payment_personal_identity_v1(p_user, p_session);
  IF NOT public.ns_is_platform_provisioner(p_actor) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'trial_provisioning_authority_required';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('ns-personal:' || p_user::text, 0));
  IF EXISTS(SELECT 1 FROM public.ns_capacity_wallets WHERE user_id = p_user AND kind = 'trial') THEN
    RETURN public.ns_trial_status_v1(p_user, p_session, p_origin);
  END IF;

  SELECT * INTO STRICT release FROM public.ns_subscriber_release WHERE singleton FOR UPDATE;
  IF NOT release.trial_enabled OR release.policy_id IS NULL
    OR (
      NOT COALESCE(release.wave1_enrollment_enabled, false)
      AND (release.trial_user_ids IS NULL OR NOT p_user = ANY(release.trial_user_ids))
    )
  THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'trial_not_qualified';
  END IF;

  IF COALESCE(release.wave1_enrollment_enabled, false) THEN
    v_guard := public.ns_wave1_cohort_guard_v1(p_user, 'personal_trial', false, true);
    IF COALESCE((v_guard->>'allowed')::boolean, false) IS NOT TRUE THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = COALESCE(v_guard->>'reason', 'wave1_cohort_capacity_reached');
    END IF;
  END IF;

  IF to_regprocedure('public.ns_commercial_wave1_circuit_breaker_v1(bigint,uuid,boolean)') IS NOT NULL THEN
    IF COALESCE((public.ns_commercial_wave1_circuit_breaker_v1(GREATEST(0, COALESCE(release.free_supplier_budget_nd, 250000000)), p_user, true)->>'circuit_breaker_tripped')::boolean, false) THEN
      RAISE EXCEPTION 'wave1_subsidy_circuit_breaker_tripped' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT s.client_id INTO cid FROM public.ns_personal_subscribers s WHERE s.user_id = p_user;
  IF FOUND THEN
    IF (NOT COALESCE(release.wave1_enrollment_enabled, false) AND (release.trial_user_ids IS NULL OR NOT p_user = ANY(release.trial_user_ids)))
      OR EXISTS(SELECT 1 FROM public.ns_personal_subscription_events WHERE user_id = p_user)
    THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'existing_personal_trial_not_qualified';
    END IF;
    cid := public.ns_substrate_storage_client_v1(cid);
    IF NOT EXISTS(SELECT 1 FROM public.ns_substrate_banks b WHERE b.storage_client_id = cid) THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'existing_personal_bank_unresolved';
    END IF;
    -- Preserve existing subscriber account, Bank, and notes; clear legacy 2-capability restriction while retaining Core fallback.
    UPDATE public.ns_personal_subscribers
    SET free_enrolled_at = COALESCE(free_enrolled_at, started),
        free_authority_reference = COALESCE(free_authority_reference, release.free_authority_reference),
        free_capabilities = '{}'::text[]
    WHERE user_id = p_user;
  ELSE
    cid := 'personal.' || replace(p_user::text, '-', '');
    PERFORM public.ns_provision_tenant_v1(cid, 'Personal Intelligence Bank', p_user, false, 'managed', trial, p_actor);
    UPDATE public.ns_tenant_memberships SET role = 'reader', active = false WHERE client_id = cid AND auth_user_id = p_user;
    UPDATE public.ns_mcp_custody_grants SET active = false WHERE client_id = cid;
    -- Wire permanent free Core fallback from day 1; active trial wallet takes precedence until 240h expiry.
    INSERT INTO public.ns_personal_subscribers(user_id, client_id, free_enrolled_at, free_authority_reference, free_capabilities)
    VALUES(p_user, cid, started, release.free_authority_reference, '{}'::text[]);
  END IF;

  -- Ensure Multi-AI / governed execution policy is attached for every Personal trial subscriber
  INSERT INTO public.ns_multi_ai_policies(client_id, enabled, version, capacity_policy_id, configuration)
  VALUES(cid, true, release.version, release.policy_id, release.free_provider_configuration)
  ON CONFLICT (client_id) DO NOTHING;

  -- Enable all 10 Personal trial capabilities on tenant; keep Axiom LIVE and organizational_memory strictly disabled
  FOREACH v_cap IN ARRAY ARRAY['related_intelligence','predict','multi_ai','verify','humanizer','challenger','current_information','trusted_sources','build_your_bank'] LOOP
    INSERT INTO public.ns_tenant_capabilities(client_id, capability, enabled, configuration, updated_by)
    VALUES(cid, v_cap, true, '{}'::jsonb, p_actor)
    ON CONFLICT (client_id, capability) DO UPDATE SET enabled = true, updated_at = clock_timestamp(), updated_by = p_actor;
  END LOOP;
  INSERT INTO public.ns_tenant_capabilities(client_id, capability, enabled, configuration, updated_by)
  VALUES(cid, 'live_axiom', false, '{}'::jsonb, p_actor), (cid, 'organizational_memory', false, '{}'::jsonb, p_actor)
  ON CONFLICT (client_id, capability) DO UPDATE SET enabled = false, updated_at = clock_timestamp(), updated_by = p_actor;

  -- Universal 10-day Personal Trial wallet (16,000 NUU; 240h clock starts ONLY on first_success_at)
  INSERT INTO public.ns_capacity_wallets(id, user_id, client_id, kind, policy_id, allowance, starts_at, expires_at, elapsed_clock, authority_reference)
  VALUES(trial, p_user, cid, 'trial', release.policy_id, 16000, started, 'infinity', true, release.authority_reference);

  IF COALESCE(release.wave1_enrollment_enabled, false) THEN
    PERFORM public.ns_wave1_cohort_guard_v1(p_user, 'personal_trial', true, true);
  END IF;

  UPDATE public.ns_subscriber_release SET
    action_user_ids = CASE WHEN action_user_ids IS NULL OR p_user = ANY(action_user_ids) THEN action_user_ids ELSE array_append(action_user_ids, p_user) END,
    action_client_ids = CASE WHEN action_client_ids IS NULL OR cid = ANY(action_client_ids) THEN action_client_ids ELSE array_append(action_client_ids, cid) END,
    continuity_user_ids = CASE WHEN continuity_user_ids IS NULL OR p_user = ANY(continuity_user_ids) THEN continuity_user_ids ELSE array_append(continuity_user_ids, p_user) END,
    continuity_client_ids = CASE WHEN continuity_client_ids IS NULL OR cid = ANY(continuity_client_ids) THEN continuity_client_ids ELSE array_append(continuity_client_ids, cid) END,
    paid_capacity_client_ids = CASE WHEN paid_capacity_client_ids IS NULL OR cid = ANY(paid_capacity_client_ids) THEN paid_capacity_client_ids ELSE array_append(paid_capacity_client_ids, cid) END
  WHERE singleton = true;

  INSERT INTO public.ns_tenant_lifecycle_events(client_id, event_type, actor_user_id, details)
  VALUES(cid, 'capability_changed', p_user, jsonb_build_object(
    'transition', 'personal_trial_ready',
    'product_version', 'personal-trial-10d-v2',
    'trial_id', trial,
    'allowance_nuu', 16000,
    'trial_days', 10,
    'core_fallback_wired', true,
    'provisioning_actor', p_actor,
    'authorization_kind', 'owner_authorized_trial',
    'stripe_receipt', NULL,
    'credit_card_required', false
  ));

  RETURN public.ns_trial_status_v1(p_user, p_session, p_origin);
END $function$;

-- 12. Automated Free/Core enrollment path: removes legacy 2-capability picker gate and grants universal starter Personal trial automatically!
CREATE OR REPLACE FUNCTION public.ns_start_free_subscription_v1(
  p_user uuid,
  p_session uuid,
  p_origin text,
  p_actor uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  r public.ns_subscriber_release;
  s public.ns_personal_subscribers;
  pref public.ns_activation_preferences;
  cid text;
  activation uuid := gen_random_uuid();
  trial uuid := gen_random_uuid();
  started timestamptz := clock_timestamp();
  per uuid;
  v_guard jsonb;
  v_cap text;
BEGIN
  PERFORM public.ns_payment_personal_identity_v1(p_user, p_session);
  IF p_origin IS NULL
    OR p_origin NOT IN ('https://neuralsynch.ai','https://www.neuralsynch.ai','https://davidahagen-tech-neu-pygn.bolt.host')
    OR NOT public.ns_is_platform_provisioner(p_actor)
  THEN
    RAISE EXCEPTION 'free_provisioning_authority_required' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('multi-ai-spend:' || p_user::text, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended('ns-personal:' || p_user::text, 0));

  SELECT * INTO STRICT r FROM public.ns_subscriber_release WHERE singleton FOR UPDATE;
  SELECT * INTO STRICT pref FROM public.ns_activation_preferences WHERE user_id = p_user AND plan = 'free';
  -- Core v2 includes all 10 Core capabilities + universal 10-day Personal trial; legacy 2-choice selection is no longer required.
  IF pref.consent_version IS DISTINCT FROM 'ns-activation-terms-20261123-v1'
    OR pref.consent_at IS NULL
    OR pref.primary_ai IS NULL
  THEN
    RAISE EXCEPTION 'free_explicit_setup_required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO s FROM public.ns_personal_subscribers WHERE user_id = p_user FOR UPDATE;
  IF s.free_enrolled_at IS NOT NULL THEN
    IF EXISTS(SELECT 1 FROM public.ns_capacity_wallets WHERE user_id = p_user AND kind = 'trial' AND expires_at > clock_timestamp()) THEN
      RETURN jsonb_build_object('client_id', s.client_id, 'trial_active', true, 'reused', true);
    END IF;
    per := ns_commercial_review.free_period(p_user);
    RETURN jsonb_build_object('client_id', s.client_id, 'period_id', per, 'reused', true);
  END IF;

  IF NOT r.free_enrollment_enabled OR NOT r.free_servicing_enabled OR r.free_funding_expires_at <= clock_timestamp() OR r.policy_id IS NULL
    OR r.free_supplier_budget_nd <= 0 OR r.free_max_accounts::bigint * r.free_supplier_budget_nd > r.free_cohort_budget_nd
    OR r.free_provider_configuration->>'spend_version' IS DISTINCT FROM 'multai-operational-20261031-v2'
    OR r.free_provider_configuration->>'cognitive_provider' IS DISTINCT FROM 'openai'
    OR NOT COALESCE(r.free_provider_configuration->'providers' ? 'openai', false)
    OR NOT COALESCE(r.free_provider_configuration->'cognitive_roles' ? 'cognitive_consolidate', false)
  THEN
    RAISE EXCEPTION 'free_release_not_authorized' USING ERRCODE = '42501';
  END IF;

  v_guard := public.ns_wave1_cohort_guard_v1(p_user, 'free_core', false, true);
  IF COALESCE((v_guard->>'allowed')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = COALESCE(v_guard->>'reason', 'wave1_cohort_capacity_reached');
  END IF;

  IF (SELECT count(*) FROM public.ns_personal_subscribers WHERE free_enrolled_at IS NOT NULL) >= r.free_max_accounts THEN
    RAISE EXCEPTION 'free_pilot_full' USING ERRCODE = '42501';
  END IF;
  IF s.user_id IS NOT NULL THEN
    RAISE EXCEPTION 'existing_account_transition_required' USING ERRCODE = '42501';
  END IF;

  cid := 'personal.' || replace(p_user::text, '-', '');
  PERFORM public.ns_provision_tenant_v1(cid, 'Personal Intelligence Bank', p_user, false, 'managed', activation, p_actor);
  UPDATE public.ns_tenant_memberships SET role = 'reader', active = false WHERE client_id = cid AND auth_user_id = p_user;
  UPDATE public.ns_mcp_custody_grants SET active = false WHERE client_id = cid;
  INSERT INTO public.ns_personal_subscribers(user_id, client_id, free_enrolled_at, free_authority_reference, free_capabilities)
  VALUES(p_user, cid, started, r.free_authority_reference, '{}'::text[]);
  INSERT INTO public.ns_multi_ai_policies(client_id, enabled, version, capacity_policy_id, configuration)
  VALUES(cid, true, r.version, r.policy_id, r.free_provider_configuration)
  ON CONFLICT (client_id) DO NOTHING;

  FOREACH v_cap IN ARRAY ARRAY['related_intelligence','predict','multi_ai','verify','humanizer','challenger','current_information','trusted_sources','build_your_bank'] LOOP
    INSERT INTO public.ns_tenant_capabilities(client_id, capability, enabled, configuration, updated_by)
    VALUES(cid, v_cap, true, '{}'::jsonb, p_actor)
    ON CONFLICT (client_id, capability) DO UPDATE SET enabled = true, updated_at = clock_timestamp(), updated_by = p_actor;
  END LOOP;
  INSERT INTO public.ns_tenant_capabilities(client_id, capability, enabled, configuration, updated_by)
  VALUES(cid, 'live_axiom', false, '{}'::jsonb, p_actor), (cid, 'organizational_memory', false, '{}'::jsonb, p_actor)
  ON CONFLICT (client_id, capability) DO UPDATE SET enabled = false, updated_at = clock_timestamp(), updated_by = p_actor;

  -- Universal v75 starting offer: issue 10-day / 16,000 NUU Personal trial wallet automatically on first signup
  IF r.trial_enabled AND NOT EXISTS(SELECT 1 FROM public.ns_capacity_wallets WHERE user_id = p_user AND kind = 'trial') THEN
    INSERT INTO public.ns_capacity_wallets(id, user_id, client_id, kind, policy_id, allowance, starts_at, expires_at, elapsed_clock, authority_reference)
    VALUES(trial, p_user, cid, 'trial', r.policy_id, 16000, started, 'infinity', true, r.authority_reference);
  END IF;

  PERFORM public.ns_wave1_cohort_guard_v1(p_user, 'free_core', true, true);
  UPDATE public.ns_subscriber_release SET
    action_user_ids = CASE WHEN action_user_ids IS NULL OR p_user = ANY(action_user_ids) THEN action_user_ids ELSE array_append(action_user_ids, p_user) END,
    action_client_ids = CASE WHEN action_client_ids IS NULL OR cid = ANY(action_client_ids) THEN action_client_ids ELSE array_append(action_client_ids, cid) END,
    continuity_user_ids = CASE WHEN continuity_user_ids IS NULL OR p_user = ANY(continuity_user_ids) THEN continuity_user_ids ELSE array_append(continuity_user_ids, p_user) END,
    continuity_client_ids = CASE WHEN continuity_client_ids IS NULL OR cid = ANY(continuity_client_ids) THEN continuity_client_ids ELSE array_append(continuity_client_ids, cid) END,
    paid_capacity_client_ids = CASE WHEN paid_capacity_client_ids IS NULL OR cid = ANY(paid_capacity_client_ids) THEN paid_capacity_client_ids ELSE array_append(paid_capacity_client_ids, cid) END
  WHERE singleton;

  IF NOT EXISTS(SELECT 1 FROM public.ns_capacity_wallets WHERE user_id = p_user AND kind = 'trial' AND expires_at > clock_timestamp()) THEN
    per := ns_commercial_review.free_period(p_user);
  END IF;

  INSERT INTO public.ns_tenant_lifecycle_events(client_id, event_type, actor_user_id, details)
  VALUES(cid, 'capability_changed', p_user, jsonb_build_object(
    'transition', 'free_subscription_with_universal_personal_trial',
    'period_id', per,
    'trial_id', CASE WHEN r.trial_enabled THEN trial ELSE NULL END,
    'trial_allowance_nuu', CASE WHEN r.trial_enabled THEN 16000 ELSE NULL END,
    'authority_reference', r.free_authority_reference,
    'credit_card_required', false,
    'provisioning_actor', p_actor
  ));

  RETURN jsonb_build_object(
    'client_id', cid,
    'period_id', per,
    'trial_id', CASE WHEN r.trial_enabled THEN trial ELSE NULL END,
    'trial_allowance_nuu', CASE WHEN r.trial_enabled THEN 16000 ELSE NULL END,
    'reused', false
  );
END $function$;

-- 13. Personal Bank RPC: add consented 'update' mode for bidirectional cross-device updates (0 NUU, strictly tenant+owner isolated)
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
  v_record_id uuid;
  v_updated public.ns_records;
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
        r.updated_at,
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
          'created_at', m.created_at,
          'updated_at', m.updated_at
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
      client_id, title, body, content_type, domain, status, tags, attributes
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

  ELSIF p_action = 'update' THEN
    IF COALESCE((p_payload->>'explicit_user_consent')::boolean, false) IS NOT TRUE THEN
      RAISE EXCEPTION 'explicit_update_consent_required' USING ERRCODE = '22023';
    END IF;
    BEGIN
      v_record_id := (p_payload->>'record_id')::uuid;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'invalid_record_id' USING ERRCODE = '22023';
    END;
    IF v_record_id IS NULL THEN
      RAISE EXCEPTION 'invalid_record_id' USING ERRCODE = '22023';
    END IF;
    v_title := NULLIF(left(btrim(COALESCE(p_payload->>'title', '')), 160), '');
    v_body := NULLIF(left(btrim(COALESCE(p_payload->>'body', '')), 4000), '');
    IF (v_title IS NULL OR length(v_title) < 3) AND (v_body IS NULL OR length(v_body) < 5) THEN
      RAISE EXCEPTION 'invalid_personal_record_update' USING ERRCODE = '22023';
    END IF;

    UPDATE public.ns_records r
    SET title = COALESCE(v_title, r.title),
        body = COALESCE(v_body, r.body),
        updated_at = clock_timestamp(),
        attributes = COALESCE(r.attributes, '{}'::jsonb) || jsonb_build_object(
          'updated_via', 'subscriber_mcp_conversational',
          'update_consent_confirmed_at', clock_timestamp()
        )
    WHERE r.id = v_record_id
      AND r.client_id = v_client_id
      AND r.attributes->>'personal_owner_user_id' = p_user_id::text
      AND r.status = 'active'
    RETURNING * INTO v_updated;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'personal_record_not_found_or_denied' USING ERRCODE = '42501';
    END IF;

    RETURN jsonb_build_object(
      'updated', true,
      'record_id', v_updated.id,
      'client_id', v_client_id,
      'title', v_updated.title,
      'body_excerpt', left(regexp_replace(COALESCE(v_updated.body, ''), '\s+', ' ', 'g'), 450),
      'updated_at', v_updated.updated_at,
      'nuu_charged', 0,
      'provider_called', false
    );
  ELSE
    RAISE EXCEPTION 'invalid_personal_bank_action' USING ERRCODE = '22023';
  END IF;
END;
$$;

-- 14. Support case RPC: update runbook_version label to v4 universal trial KB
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
    v_plan_name := left(COALESCE(NULLIF(btrim(p_payload->>'plan_name'), ''), 'Personal (10-Day Trial)'), 80);
    v_host := left(COALESCE(NULLIF(btrim(p_payload->>'originating_host'), ''), 'subscriber_mcp'), 80);
    v_conv := left(COALESCE(NULLIF(btrim(p_payload->>'originating_conversation_key'), ''), 'default'), 200);
    v_diag := COALESCE(p_payload->'diagnostics_summary', '{}'::jsonb);

    INSERT INTO public.ns_subscriber_support_cases (
      client_id, actor_user_id, plan_name, status, issue_summary, diagnostics_summary,
      originating_host, originating_conversation_key, consent_confirmed_at,
      raw_transcript_included, record_bodies_included, sentry_forwarded, risk_class, runbook_version
    )
    VALUES (
      v_client_id, p_user_id, v_plan_name, 'open', v_summary, v_diag,
      v_host, v_conv, clock_timestamp(),
      false, false, false, 'A', 'subscriber-operating-kb-20261231-v4-29caps-universal-trial'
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

-- Strict least-privilege grants (service_role ONLY)
REVOKE ALL ON FUNCTION public.ns_personal_native_runtime_context_v1(uuid, uuid, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ns_personal_native_runtime_context_v1(uuid, uuid, text, timestamptz) TO service_role;

REVOKE ALL ON FUNCTION public.ns_personal_pre_multai_runtime_context_v1(uuid, uuid, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ns_personal_pre_multai_runtime_context_v1(uuid, uuid, text, timestamptz) TO service_role;

REVOKE ALL ON FUNCTION public.ns_personal_before_free_core_state_v1(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ns_personal_before_free_core_state_v1(uuid, uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.ns_multai_capacity_status_v1(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ns_multai_capacity_status_v1(uuid, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.ns_subscriber_window_before_free_capacity_v1(text, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ns_subscriber_window_before_free_capacity_v1(text, uuid, uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.ns_keenprompt_record_or_replay_set_v1(uuid, text, text, text, integer, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ns_keenprompt_record_or_replay_set_v1(uuid, text, text, text, integer, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.ns_keenprompt_runtime_snapshot_v1(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ns_keenprompt_runtime_snapshot_v1(uuid, uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.ns_subscriber_diagnostics_snapshot_v1(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ns_subscriber_diagnostics_snapshot_v1(uuid, uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.ns_start_personal_trial_v1(uuid, uuid, text, boolean, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ns_start_personal_trial_v1(uuid, uuid, text, boolean, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.ns_start_free_subscription_v1(uuid, uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ns_start_free_subscription_v1(uuid, uuid, text, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.ns_subscriber_personal_bank_v1(text, uuid, uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ns_subscriber_personal_bank_v1(text, uuid, uuid, text, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.ns_subscriber_support_case_v1(text, uuid, uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ns_subscriber_support_case_v1(text, uuid, uuid, text, jsonb) TO service_role;
