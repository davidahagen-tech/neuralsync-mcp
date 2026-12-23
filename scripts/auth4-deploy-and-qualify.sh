#!/usr/bin/env bash
# Turnkey AUTH-4 Cloudflare Workers MCP Staging & Blue/Green Production Deploy + Smoke Qualification
# Repo: davidahagen-tech/neuralsync-mcp @ antigravity/cloudflare-mcp-migration-51e7a81d
# Prerequisite: Run `npx wrangler login` once (or export CLOUDFLARE_API_TOKEN) in your local shell.
set -euo pipefail

MODE="${1:-staging}" # staging | prod

echo "=== Verifying Cloudflare Wrangler authentication ==="
npx -y wrangler@4 whoami

if [[ "$MODE" == "staging" ]]; then
  echo "=== Deploying neuralsync-mcp-staging (bound to staging Supabase ygonogordutcyjzftajk) ==="
  npx -y wrangler@4 deploy --env staging
  echo ""
  echo "Reminder: ensure staging secrets are provisioned via:"
  echo "  npx wrangler secret put SUPABASE_PUBLISHABLE_KEY --env staging"
  echo "  npx wrangler secret put VOYAGE_API_KEY_NEURALSYNCH --env staging"
  echo "  npx wrangler secret put ANTHROPIC_API_KEY --env staging"
  echo "  npx wrangler secret put NEURALSYNC_CUSTODY_KEY --env staging"
  echo ""
  echo "Run smoke verification against the deployed staging URL:"
  echo "  STAGING_URL=https://neuralsync-mcp-staging.<your-subdomain>.workers.dev"
  echo "  curl -fsS \$STAGING_URL/health"
  echo "  curl -fsS \$STAGING_URL/ | jq '.tools | length'   # expect 62"
  echo "  curl -fsS \$STAGING_URL/.well-known/oauth-protected-resource"
  echo "  curl -sS -o /dev/null -w '%{http_code}\n' -X POST \$STAGING_URL/mcp  # expect 401"
elif [[ "$MODE" == "prod" ]]; then
  echo "=== Deploying neuralsync-mcp (production, blue/green alongside untouched Deno Deploy) ==="
  echo "Legacy rollback endpoint remains untouched: https://neuralsync-mcp.davidahagen-tech.deno.net"
  npx -y wrangler@4 deploy
  echo ""
  echo "Cutover custom domain mcp.neuralsynch.ai ONLY after:"
  echo "  1. neuralsynch.ai DNS zone is active on Cloudflare (currently Namecheap dns1/dns2.registrar-servers.com)"
  echo "  2. Uncomment [[routes]] pattern = 'mcp.neuralsynch.ai' custom_domain = true in wrangler.toml"
  echo "  3. Add https://mcp.neuralsynch.ai/mcp to Supabase Auth OAuth redirect/resource allowlist"
else
  echo "Usage: $0 [staging|prod]" >&2
  exit 1
fi
