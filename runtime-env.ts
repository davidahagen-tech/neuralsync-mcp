/**
 * Dual-runtime environment bridge for Cloudflare Workers and Deno Deploy (See2It 51e7a81d).
 *
 * - On Cloudflare Workers (`compatibility_flags = ["nodejs_compat"]`):
 *   `globalThis.Deno` is absent. Importing this module first in `main.ts` installs
 *   a read-only `globalThis.Deno.env.get(key)` facade backed by `AsyncLocalStorage`,
 *   bound per request by `runWithRuntimeEnv(env, ...)` inside `export default { fetch(req, env, ctx) }`.
 *   All 17 existing runtime modules continue reading `Deno.env.get(...)` without any
 *   invasive diff or merge-conflict surface, while remaining 100% request-isolated on workerd.
 * - On Deno Deploy / Deno CLI:
 *   Native `globalThis.Deno.env` is preserved untouched. When `runWithRuntimeEnv(env, ...)`
 *   is explicitly invoked (e.g., in dual-runtime tests), `getEnv(key)` checks the active
 *   `AsyncLocalStorage` store first and falls back to native `Deno.env.get(key)`.
 *
 * No secrets are hardcoded here. Provision Workers secrets via `wrangler secret put`.
 */
import { AsyncLocalStorage } from "node:async_hooks";

export type RuntimeEnv = Record<string, unknown>;

const envStorage = new AsyncLocalStorage<RuntimeEnv>();

const nativeDenoEnvGet: ((key: string) => string | undefined) | undefined = (() => {
  const d = (globalThis as unknown as {
    Deno?: { env?: { get?: (k: string) => string | undefined } };
  }).Deno;
  return typeof d?.env?.get === "function" ? d.env.get.bind(d.env) : undefined;
})();

export function getEnv(key: string): string | undefined {
  const store = envStorage.getStore();
  if (store && key in store) {
    const val = store[key];
    if (typeof val === "string") return val;
    if (val !== undefined && val !== null) return String(val);
  }
  if (nativeDenoEnvGet) {
    return nativeDenoEnvGet(key);
  }
  const procEnv = (globalThis as unknown as {
    process?: { env?: Record<string, string | undefined> };
  }).process?.env;
  if (procEnv && typeof procEnv[key] === "string") {
    return procEnv[key];
  }
  return undefined;
}

export function runWithRuntimeEnv<T>(
  env: RuntimeEnv | undefined,
  fn: () => T,
): T {
  if (!env || typeof env !== "object") {
    return fn();
  }
  return envStorage.run(env, fn);
}

// Install read-only Cloudflare Workers shim ONLY when native Deno runtime is absent.
export const CLOUDFLARE_ENV_SHIM_ACTIVE: boolean = (() => {
  if (typeof (globalThis as unknown as { Deno?: unknown }).Deno !== "undefined") {
    return false;
  }
  Object.defineProperty(globalThis, "Deno", {
    value: Object.freeze({
      env: Object.freeze({
        get: (key: string): string | undefined => getEnv(key),
        toObject: (): Record<string, string> => {
          const store = envStorage.getStore() ?? {};
          const out: Record<string, string> = {};
          for (const [k, v] of Object.entries(store)) {
            if (typeof v === "string") out[k] = v;
          }
          return out;
        },
      }),
    }),
    configurable: false,
    writable: false,
  });
  return true;
})();
