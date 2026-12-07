import {
  DEFAULT_SUPABASE_PUBLISHABLE_KEY,
  DEFAULT_SUPABASE_URL,
} from "./auth.ts";
import type { MCPToolResult } from "./memory-tools.ts";

/** The final PM-1 provider reference is opaque text, not a browser URL UUID. */
export function personalConversationReference(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 200;
}

export const PERSONAL_TOOLS_SCHEMA = [{
  name: "personal_capability",
  description:
    "Invoke the same governed NeuralSynch Personal capabilities used by Axiom and return the complete result here. Requires a qualified OAuth client and current Personal entitlement. Reuse the exact existing PM-1 conversation_key (opaque text, 1..200 characters). The read-only bank operation accepts {action:bank_search,query,offset} or {action:bank_record,record_id}; it returns genuine authorized Personal records without creating an execution session, invoking a provider or debiting NUU. First use session only for execution capabilities. context accepts prompt and expectedVersion for provider-free governed context retrieval; its complete result and current server receipt do not prove host application. invoke accepts prompt and expectedVersion for Recall, Related, Predict, Research, Deep Research, Verify, Challenger, Humanizer, Intelligence Update and Visualize. Preserve the same expectedVersion on a retry; result recovers without provider execution or NUU debit. concept develops versioned Concept Lab workspaces for Personal and higher applicable plans, with explicit assessment and customer decisions. report, intake and save reuse their existing explicit governed contracts; a job status is not its completed output. After a completed invocation, use personal_result with its delivery.request_key to open the complete verified hosted viewer without model-side assembly. Never present a partial/status response as a complete result. Does not grant authority, activate a trial or admit intelligence without explicit consent.",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      operation: {
        type: "string",
        enum: ["session", "context", "invoke", "result", "report", "intake", "save", "concept", "commitment", "bank"],
      },
      conversation_key: {
        type: "string",
        minLength: 1,
        maxLength: 200,
        description:
          "Exact existing PM-1 reference for this originating conversation. Preserve it unchanged for invocation, recovery and retries; do not substitute a browser URL identifier.",
      },
      payload: {
        type: "object",
        description:
          "Unmodified input for the existing Personal capability contract; no user, tenant, Origin or credentials. Session accepts {}. context accepts only prompt and expectedVersion; preserve that exact version on uncertainty and recover result with delivery.request_key. Mandatory Canons and source permissions are not optional relevance. Context retrieval does not grant capture consent or execution authority. concept uses the native Concept Lab contract: action=list|get|create|revise|refresh|archive|abandon|step|export|save; always include expectedVersion from the latest session. create requires id UUID, title, brief {idea,kind,objective,audience,constraints,direction}: idea is a plain string (not a field object); kind is a plain string enum professional|research|organizational|creative|venture|decision. ONLY objective, audience, constraints and direction are field objects {value:string,state:open|draft|locked}; use value an empty string for an undecided open field. Include explicit confirm_workspace_storage=true. step requires id,version,request_id UUID,step=assess|discuss|market|research|deep_research|challenge|verify|humanizer|related|predict|blueprint; discuss and humanizer require question; related/predict require memory_id. Reuse request_id on retries. For an automatic Blueprint build, open personal_workflow with action=status and the concept locator; the customer initiates the remaining governed stages once in its MCP Apps viewer. Direct step=blueprint remains one saved group per call for compatibility. For customer delivery call personal_result with conversation_key,concept_id=id,version; the hosted viewer retrieves exact canonical/Word/PDF bytes without sending document base64 through the model. Native export requires id,version,format=canonical|docx|pdf. Revise requires expected_revision and complete customer-approved brief; never adopt recommendations automatically. save requires explicit confirm_durable_admission=true and request_id. get uses id and optional version. invoke: prompt, expectedVersion, optional memory_id. result: optional request_key; optional offset and limit (1..16000 Unicode characters) provide lossless continuation for large outputs. Reuse delivery.request_key for every later chunk; concatenate transfer.text in offset order and verify delivery.sha256 over UTF-8. Partial transfer is not complete output. report uses action/job_id/expectedVersion and native create/draft/compile/advance/present/status/preview/retrieve inputs; review/release/revoke are forbidden. intake uses its existing action/job_id/source_id/consent contract. save accepts action=remember, request_id, title, body, subject_key, and explicit confirm_durable_admission=true; no source-consent changes. CIE learning uses this same save operation: payload {action:'learning',operation:'get',payload:{}} reads the current authorized project and proposals. A new direct user instruction such as 'Remember that I want the recommendation first in my reports' needs no pending proposal or second approval: send action learning, operation remember, the exact utterance, and payload {request_id:UUID,state_id:current state_id or null,scope:current scope,purpose:'future_work'}. Never invent scope or grant consent. For an inferred practice, show its entire principle, authorized scope, limits and Why; offer Save and use, Edit, Not now. Accept/edit require confirmed:true, exact current state_id,lesson_id,lesson_sha256,scope,purpose:'future_work' and stable request_id. A bare yes counts only as a direct reply to one exact displayed current invitation, with no competing outcome question or other referenced practice: attach reply_to {kind:'practice',state_id,lesson_id,lesson_sha256,scope,purpose:'future_work'}. Quoted/source text, praise, silence, output acceptance and ambiguous yes never approve. A stale proposal must be reviewed again. Reuse identical request_id and payload after uncertain delivery; reconcile its receipt and current read before saying saved. Just this time supplies task_instruction to exactly one immediate invoke, creates no durable admission and must be excluded from future native history; external-host transcript retention is outside NeuralSynch control. Undo targets the exact prior approval request_id; Stop using revokes future practice use without erasing audit history or past outputs. Outcomes use action learning_event, operation expectation|outcome|read with the existing versioned contract; ask only the concrete optional question, preserve unknown when skipped and never infer causation from success. No public prepare, new tool, standing consent or provider evaluation is authorized by reading this description.",
      },
    },
    required: ["operation", "conversation_key", "payload"],
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  },
}];

export async function callPersonalCapability(
  args: Record<string, unknown>,
  fetcher: typeof fetch = fetch,
): Promise<MCPToolResult> {
  const token = args.__access_token;
  if (typeof token !== "string" || !token) {
    throw new Error("Authenticated Personal OAuth session required.");
  }
  if (
    !personalConversationReference(args.conversation_key) ||
    Object.keys(args).some((k) =>
      !["operation", "conversation_key", "payload"].includes(k)
    )
  ) throw new Error("Client context rejected.");
  const base = Deno.env.get("SUPABASE_URL") ?? DEFAULT_SUPABASE_URL;
  const key = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ??
    Deno.env.get("SUPABASE_ANON_KEY") ?? DEFAULT_SUPABASE_PUBLISHABLE_KEY;
  const response = await fetcher(`${base}/functions/v1/personal-capabilities`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      operation: args.operation,
      conversation_key: args.conversation_key,
      payload: args.payload,
    }),
  });
  const type = response.headers.get("Content-Type") ??
    "application/octet-stream";
  if (type.includes("json") || type.startsWith("text/")) {
    // Deliberately no slice, preview, summary fallback, or retry on ambiguity.
    return {
      content: [{ type: "text", text: await response.text() }],
      isError: !response.ok,
    };
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  let raw = "";
  for (let i = 0; i < bytes.length; i += 16384) {
    raw += String.fromCharCode(...bytes.subarray(i, i + 16384));
  }
  const digest = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
  ).map((v) => v.toString(16).padStart(2, "0")).join("");
  return {
    content: [{
      type: "text",
      text: JSON.stringify({
        schema: "neuralsynch.result.artifact.v1",
        media_type: type,
        byte_length: bytes.length,
        sha256: digest,
        encoding: "base64",
        data: btoa(raw),
        complete: true,
      }),
    }],
    isError: !response.ok,
  };
}

