# Wave 1 v75 Universal Personal Trial & Subscriber Tools — Deployment & Rollback

## Deployment Separation (Important)
Publishing the frontend website in Bolt (`NeuralSynch Clean Production`) deploys **only the static Vite website bundle**. It does **not** automatically apply Supabase SQL migrations, deploy Supabase Edge Functions, or deploy the Cloudflare MCP Worker.

Backend promotion to production remains separately gated under Owner release hold (`7aaaa309` / `AUTH-7`).

## Ordered Backend Promotion Sequence (When Authorized)
1. **Supabase SQL Migrations** (idempotent `CREATE OR REPLACE FUNCTION`, zero top-level release-flag mutations):
   - `supabase/migrations/20261231115000_subscriber_guide_support_bank_rpcs.sql`
   - `supabase/migrations/20261231120000_v75_universal_personal_trial_and_subscriber_tools.sql`
2. **Supabase Edge Functions**:
   - `supabase functions deploy keenprompt --no-verify-jwt`
   - `supabase functions deploy personal-setup --no-verify-jwt`
3. **Cloudflare Subscriber MCP Worker** (from `davidahagen-tech/neuralsync-mcp`, review branch `antigravity/staging-subscriber-mcp-dec31`):
   - Deploy Worker after Edge Functions are live so the 7-tool subscriber surface (`subscriber-mcp-surface.ts`) resolves the updated `keenprompt` Edge endpoints cleanly.
4. **Release Flag Gate**:
   - `ns_subscriber_release.wave1_enrollment_enabled` and `ns_subscriber_release.free_enrollment_enabled` remain `false` until explicit Owner release authorization.

## Rollback Procedure
- **Website (Bolt)**: Revert or switch branch in `NeuralSynch Clean Production` to the previous verified release commit (`521b299` on `release/website-consolidated-20261224` or `eeb2ad4` on `antigravity/wave1-dec28-prelaunch`).
- **Cloudflare Worker**: Roll back to the prior Worker version (`wrangler rollback <previous-version-id>`).
- **Supabase Edge Functions**: Redeploy `keenprompt` and `personal-setup` from the previous clean commit.
- **Supabase SQL**: Restore the prior function definitions from `20261224_commercial_v2_runtime_reconciliation_626ce996.sql` and keep `trial_enabled = false` in `ns_subscriber_release` if reverting trial activation.
