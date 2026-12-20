-- Guarded non-destructive rollback for AI Effectiveness & Cognition Companion v1.0
-- Revokes authenticated execute/select access without dropping historical evidence tables.
-- Zero existing ns_farsight_*, ns_cognitive_*, ns_governance_*, or ns_continuity_* objects were modified.

REVOKE EXECUTE ON FUNCTION public.ns_effectiveness_record_v1(text, text, text, text, text, uuid, text, text, text, text, integer, integer, integer, jsonb, uuid, uuid, text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.ns_effectiveness_assess_v1(text, text, text, uuid, text, uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.ns_effectiveness_status_v1(text, text, text, integer) FROM authenticated;
REVOKE SELECT ON public.ns_effectiveness_observations, public.ns_effectiveness_assessments FROM authenticated;
