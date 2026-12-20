-- Exact Rollback for NeuralSynch Comprehensive Intelligent AI Governance Migration (v1.0)
-- Removes only the strictly additive objects created by 20261220020000_intelligent_governance_v1.sql.
-- Zero effect on any pre-existing Governance, Continuity, Cognitive AI, CIE, or Companion objects.

DROP FUNCTION IF EXISTS public.ns_governance_status_v1(text, text, text);
DROP FUNCTION IF EXISTS public.ns_governance_verify_correction_v1(text, text, uuid, uuid, text, jsonb, uuid, text);
DROP FUNCTION IF EXISTS public.ns_governance_evaluate_v1(text, text, text, text, text, uuid, uuid, uuid[], bigint, bigint, text, text, jsonb);
DROP FUNCTION IF EXISTS public.ns_governance_revoke_binding_v1(text, uuid);
DROP FUNCTION IF EXISTS public.ns_governance_bind_v1(text, text, text, text, text, boolean, bigint, text, uuid[]);

DO $$
DECLARE
  v_tbl text;
BEGIN
  SET LOCAL lock_timeout = '5s';
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_tbl IN ARRAY ARRAY['ns_governance_readings', 'ns_governance_interventions', 'ns_governance_bindings']
    LOOP
      IF EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = v_tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime DROP TABLE public.%I', v_tbl);
      END IF;
    END LOOP;
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

DROP TABLE IF EXISTS public.ns_governance_readings;
DROP TABLE IF EXISTS public.ns_governance_interventions;
DROP TABLE IF EXISTS public.ns_governance_bindings;
