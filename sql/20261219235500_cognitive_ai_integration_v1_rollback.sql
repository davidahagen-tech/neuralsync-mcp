-- Rollback for Guarded Cognitive AI Bidirectional Integration Migration (v1.1)
-- Cleanly drops ONLY the four additive functions; zero mutation to existing tables or functions.

DROP FUNCTION IF EXISTS public.ns_cognitive_brief_v1(text, text, text, text, integer, integer);
DROP FUNCTION IF EXISTS public.ns_cognitive_verify_v1(text, uuid);
DROP FUNCTION IF EXISTS public.ns_cognitive_preserve_v1(text, text, uuid, text, text, text, text, text, text, text, uuid[], uuid[], text, jsonb, text, uuid, text[]);
DROP FUNCTION IF EXISTS public.ns_cognitive_retrieve_v1(text, text, text, text, text, text, text, text, integer, integer, boolean);
