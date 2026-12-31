// ============================================================================
// NeuralSynch MCP <-> Edge Cryptographic Bridge Assertion (Zero Token Passthrough)
//
// Complies with MCP Authorization & Security Best Practices:
//   - MCP Resource Server NEVER forwards/passes through the client's inbound
//     OAuth 2.1 access token to downstream backend APIs.
//   - Instead, after strictly validating the inbound token's issuer, audience,
//     resource binding, signature/session, and tenant boundary, the MCP server
//     mints a short-lived (60s), single-audience, body-SHA-256-bound HMAC-SHA256
//     assertion (`X-NS-MCP-Assertion`) verified by the downstream Edge Function.
//   - Downstream Edge verifies signature (constant time), audience, allowlisted
//     issuer, TTL, body digest, AND live Postgres session revocation.
// ============================================================================

export const KEENPROMPT_EDGE_ASSERTION_AUDIENCE = "urn:neuralsynch:edge:keenprompt" as const;
export const MCP_ASSERTION_HEADER = "X-NS-MCP-Assertion" as const;
export const MAX_ASSERTION_TTL_SECONDS = 90;
export const DEFAULT_ASSERTION_TTL_SECONDS = 60;
export const CLOCK_SKEW_SECONDS = 10;

export interface McpBridgeAssertionPayload {
  readonly v: 1;
  readonly iss: string; // Canonical MCP resource URL (e.g. https://staging-mcp.neuralsynch.ai/mcp/keenprompt)
  readonly aud: typeof KEENPROMPT_EDGE_ASSERTION_AUDIENCE;
  readonly sub: string; // Verified Supabase Auth user UUID
  readonly sid: string; // Verified Supabase Auth session UUID
  readonly oauth_client_id: string | null; // Verified OAuth 2.1 client ID (audit provenance)
  readonly surface: "subscriber-keenprompt" | "owner-staging" | "owner-production";
  readonly iat: number; // Unix seconds
  readonly exp: number; // Unix seconds (<= iat + 90)
  readonly jti: string; // Unique assertion UUID
  readonly body_sha256: string; // Lowercase hex SHA-256 of exact UTF-8 request body
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HEX64_RE = /^[0-9a-f]{64}$/;

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replaceAll("-", "+").replaceAll("_", "/") +
    "=".repeat((4 - (input.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function sha256HexUtf8(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function signMcpBridgeAssertion(params: {
  secret: string;
  issuerResourceUrl: string;
  userId: string;
  sessionId: string;
  oauthClientId?: string | null;
  surface: McpBridgeAssertionPayload["surface"];
  rawBody: string;
  nowSeconds?: number;
  ttlSeconds?: number;
}): Promise<{ headerValue: string; payload: McpBridgeAssertionPayload }> {
  if (!params.secret || params.secret.length < 32) {
    throw new Error("MCP_BRIDGE_SECRET_UNCONFIGURED");
  }
  if (!UUID_RE.test(params.userId) || !UUID_RE.test(params.sessionId)) {
    throw new Error("MCP_BRIDGE_INVALID_SUBJECT_OR_SESSION");
  }
  const now = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  const ttl = Math.min(
    Math.max(10, Math.round(params.ttlSeconds ?? DEFAULT_ASSERTION_TTL_SECONDS)),
    MAX_ASSERTION_TTL_SECONDS,
  );
  const payload: McpBridgeAssertionPayload = {
    v: 1,
    iss: params.issuerResourceUrl,
    aud: KEENPROMPT_EDGE_ASSERTION_AUDIENCE,
    sub: params.userId,
    sid: params.sessionId,
    oauth_client_id: params.oauthClientId ?? null,
    surface: params.surface,
    iat: now,
    exp: now + ttl,
    jti: crypto.randomUUID(),
    body_sha256: await sha256HexUtf8(params.rawBody),
  };

  const encodedPayload = bytesToBase64Url(
    new TextEncoder().encode(JSON.stringify(payload)),
  );
  const key = await importHmacKey(params.secret);
  const sigBuf = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(encodedPayload),
  );
  const encodedSig = bytesToBase64Url(new Uint8Array(sigBuf));
  return { headerValue: `${encodedPayload}.${encodedSig}`, payload };
}

export async function verifyMcpBridgeAssertion(params: {
  headerValue: string;
  secret: string;
  allowedIssuers: ReadonlySet<string>;
  rawBody: string;
  nowSeconds?: number;
}): Promise<
  | { ok: true; payload: McpBridgeAssertionPayload }
  | { ok: false; reason: string }
> {
  if (!params.secret || params.secret.length < 32) {
    return { ok: false, reason: "bridge_secret_unconfigured" };
  }
  const parts = params.headerValue.trim().split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { ok: false, reason: "malformed_assertion" };
  }
  const [encodedPayload, encodedSig] = parts;

  let actualSig: Uint8Array;
  try {
    actualSig = base64UrlToBytes(encodedSig);
  } catch {
    return { ok: false, reason: "invalid_signature_encoding" };
  }

  const key = await importHmacKey(params.secret);
  const expectedSigBuf = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(encodedPayload),
  );
  if (!constantTimeEqual(actualSig, new Uint8Array(expectedSigBuf))) {
    return { ok: false, reason: "invalid_signature" };
  }

  let parsed: Record<string, unknown>;
  try {
    const json = new TextDecoder().decode(base64UrlToBytes(encodedPayload));
    parsed = JSON.parse(json) as Record<string, unknown>;
  } catch {
    return { ok: false, reason: "invalid_payload_json" };
  }

  if (parsed.v !== 1) return { ok: false, reason: "unsupported_version" };
  if (parsed.aud !== KEENPROMPT_EDGE_ASSERTION_AUDIENCE) {
    return { ok: false, reason: "audience_mismatch" };
  }
  if (typeof parsed.iss !== "string" || !params.allowedIssuers.has(parsed.iss)) {
    return { ok: false, reason: "issuer_not_allowed" };
  }
  if (typeof parsed.sub !== "string" || !UUID_RE.test(parsed.sub)) {
    return { ok: false, reason: "invalid_subject" };
  }
  if (typeof parsed.sid !== "string" || !UUID_RE.test(parsed.sid)) {
    return { ok: false, reason: "invalid_session" };
  }
  if (typeof parsed.jti !== "string" || !UUID_RE.test(parsed.jti)) {
    return { ok: false, reason: "invalid_jti" };
  }
  if (typeof parsed.body_sha256 !== "string" || !HEX64_RE.test(parsed.body_sha256)) {
    return { ok: false, reason: "invalid_body_digest_format" };
  }
  if (
    parsed.surface !== "subscriber-keenprompt" &&
    parsed.surface !== "owner-staging" &&
    parsed.surface !== "owner-production"
  ) {
    return { ok: false, reason: "invalid_surface" };
  }

  const now = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  const iat = Number(parsed.iat);
  const exp = Number(parsed.exp);
  if (!Number.isFinite(iat) || !Number.isFinite(exp)) {
    return { ok: false, reason: "invalid_timestamps" };
  }
  if (exp - iat <= 0 || exp - iat > MAX_ASSERTION_TTL_SECONDS) {
    return { ok: false, reason: "ttl_exceeds_limit" };
  }
  if (now > exp + CLOCK_SKEW_SECONDS) {
    return { ok: false, reason: "assertion_expired" };
  }
  if (now < iat - CLOCK_SKEW_SECONDS) {
    return { ok: false, reason: "assertion_not_yet_valid" };
  }

  const actualBodyDigest = await sha256HexUtf8(params.rawBody);
  if (actualBodyDigest !== parsed.body_sha256) {
    return { ok: false, reason: "body_digest_mismatch" };
  }

  return {
    ok: true,
    payload: {
      v: 1,
      iss: parsed.iss,
      aud: KEENPROMPT_EDGE_ASSERTION_AUDIENCE,
      sub: parsed.sub,
      sid: parsed.sid,
      oauth_client_id: typeof parsed.oauth_client_id === "string"
        ? parsed.oauth_client_id
        : null,
      surface: parsed.surface,
      iat,
      exp,
      jti: parsed.jti,
      body_sha256: parsed.body_sha256,
    },
  };
}
