-- Exact Surgical Rollback for Foundation Segment 6 — See2It Taskmaster v1.0
-- Leaves ns_commitment.tasks, dependencies, evidence, deliveries, Codex route,
-- and ns_commitment.control_v1 100% untouched.

BEGIN;

DROP FUNCTION IF EXISTS public.ns_taskmaster_confirm_draft_v1(text, text, text, uuid, jsonb);
DROP FUNCTION IF EXISTS public.ns_taskmaster_prepare_draft_v1(text, text, uuid, jsonb);
DROP FUNCTION IF EXISTS public.ns_taskmaster_snapshot_v1(text, text, boolean);
DROP FUNCTION IF EXISTS ns_commitment.resolve_oauth_taskmaster_context_v1(text);

DROP TABLE IF EXISTS ns_commitment.drafts;
DROP INDEX IF EXISTS public.idx_tenant_lifecycle_commitment_task;

DELETE FROM ns_commitment.executor_routes
WHERE client_id = 'viralbrain'
  AND kind = 'organizational'
  AND executor IN ('Antigravity', 'ChatGPT', 'Claude')
  AND oauth_client_id IN (
    '88bfe68c-2f42-4558-8700-b31d823a5002'::uuid,
    '2d05bc1c-bd7a-4c6c-b142-787a49b2f48f'::uuid,
    '22bc6b96-cafc-4ab6-aeef-c9757f58f293'::uuid
  );

COMMIT;
