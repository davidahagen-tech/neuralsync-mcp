# `neuralsynch.ai` Authoritative DNS Backup & Cloudflare Migration Preflight (2026-12-23)

**Audited Authoritative Server:** `dns1.registrar-servers.com` (SOA serial `1796924476`)  
**Current Nameservers:** `dns1.registrar-servers.com.`, `dns2.registrar-servers.com.`  
**Cloudflare Account:** `4b329a1f3b4ad19958fab752b270830f` (zone `neuralsynch.ai` not yet created; Wrangler OAuth has `zone:read` + `email_routing:write`).

---

## 1. Complete Live Records Audited on Namecheap (2026-12-23 17:06 UTC)

| Host | Type | Current Value | TTL | Cloudflare Migration Disposition |
| --- | :---: | --- | :---: | --- |
| `neuralsynch.ai` (`@`) | `CNAME` (ALIAS) | `site-dns.bolt.host.` | `1799` | **Preserve verbatim — DNS only (grey cloud)** (Cloudflare auto-flattens apex CNAME; grey cloud preserves Bolt/Netlify TLS renewal) |
| `www.neuralsynch.ai` | `CNAME` | `site-dns.bolt.host.` | `1799` | **Preserve verbatim — DNS only (grey cloud)** |
| `resend._domainkey.neuralsynch.ai` | `TXT` | `"p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDNE/U09kVkA88F9uh1LaWwwm15uEWfi1Z5Xr3VpI+6nZDRKs+3ZfX3siWwYU0F5Q0MxAcYPUDUMHlydtbEbSwwFBGenNdxwn6IjUde942KkBWhR7nSqEvbXESczRHvqcnbvHgao+CLeu2FEqhEvvoi12PNILC8R3jX5OJ/H/ro0wIDAQAB"` | `1799` | **Preserve verbatim (Resend DKIM — do not alter)** |
| `send.neuralsynch.ai` | `CNAME` | `send.forge.rmta.net.` | `1799` | **Preserve verbatim — DNS only (grey cloud)** (Resend outbound return-path/SPF) |
| `neuralsynch.ai` (`@`) | `MX` (×5) | `10 eforward1..3`, `15 eforward4`, `20 eforward5.registrar-servers.com.` | `1800` | **CRITICAL: Replace with Cloudflare Email Routing BEFORE switching Namecheap NS** (Namecheap disables `eforward` once domain leaves BasicDNS!) |
| `neuralsynch.ai` (`@`) | `TXT` | `"v=spf1 include:spf.efwd.registrar-servers.com ~all"` | `1800` | **Replace with Cloudflare Email Routing SPF** (`include:_spf.mx.cloudflare.net`) once Email Routing is enabled |

---

## 2. Zero-Downtime Cutover Sequence (Preserving Website, Resend Outbound & Inbound Email)

1. **In Cloudflare Dashboard (`4b329a1f3b4ad19958fab752b270830f`):** Click **"+ Add a domain"** → enter `neuralsynch.ai` → choose **Free** plan.
2. **Verify imported DNS records BEFORE changing Namecheap NS:**
   - `@` → `CNAME site-dns.bolt.host` (**DNS only / grey cloud**)
   - `www` → `CNAME site-dns.bolt.host` (**DNS only / grey cloud**)
   - `resend._domainkey` → exact `TXT` value above
   - `send` → `CNAME send.forge.rmta.net` (**DNS only / grey cloud**)
3. **Configure Cloudflare Email Routing BEFORE switching Namecheap NS:**
   - Check Namecheap → Domain List → `neuralsynch.ai` → Manage → **Redirect Email** for all existing aliases (e.g., `info@`, `support@`, `david@`).
   - Add destination address(es) & matching forwarding rules in Cloudflare Email Routing (can be executed via `wrangler email routing` once zone exists), installing Cloudflare's MX + SPF records in the pending Cloudflare zone.
4. **Switch Namecheap Nameservers** from `Namecheap BasicDNS` to **Custom DNS** using the **exact two `<name>.ns.cloudflare.com` nameservers** Cloudflare assigns on zone creation.
5. **Post-Activation (`status: active`):**
   - Verify `https://neuralsynch.ai` (`200`), `https://www.neuralsynch.ai` (`301`), Resend DKIM/`send` CNAME, and test inbound email forwarding.
   - Activate `mcp.neuralsynch.ai` (`custom_domain = true` in `wrangler.toml`), bind optional Worker secrets (`VOYAGE_API_KEY_NEURALSYNCH`, `ANTHROPIC_API_KEY`), add `https://mcp.neuralsynch.ai/mcp` to Supabase Auth OAuth redirect allowlist, and verify end-to-end before retiring Deno Deploy.
