-- Exact Guarded Rollback for NeuralSynch Persistent AI Memory & Conversation Continuity v1.0
-- Reverts ONLY the additive Segment 3 tables and 4 RPCs; leaves all prior Continuity,
-- Cognitive AI, Governance, and ns_farsight_daily functions 100% untouched.

DO $$
BEGIN
  SET LOCAL lock_timeout = '5s';
  IF EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'ns_continuity_transitions') THEN
    ALTER PUBLICATION supabase_realtime DROP TABLE public.ns_continuity_transitions;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'ns_continuity_compaction_events') THEN
    ALTER PUBLICATION supabase_realtime DROP TABLE public.ns_continuity_compaction_events;
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

DROP FUNCTION IF EXISTS public.ns_continuity_reconcile_compaction_v1(text, text, text, text, uuid, bigint, text, jsonb, uuid[], uuid[]);
DROP FUNCTION IF EXISTS public.ns_continuity_start_fresh_recover_v1(text, text, uuid, text, bigint, text, text);
DROP FUNCTION IF EXISTS public.ns_continuity_start_fresh_prepare_v1(text, text, text, uuid, text, boolean, boolean, jsonb, integer, uuid);
DROP FUNCTION IF EXISTS public.ns_continuity_assess_readiness_v1(text, text, text, text, uuid[]);

DROP TABLE IF EXISTS public.ns_continuity_compaction_events;
DROP TABLE IF EXISTS public.ns_continuity_transitions;
