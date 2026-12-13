import { callContinuity } from "./continuity-tools.ts";

// Reuse the Bank receipt as the journal idempotency key. Never guess a project
// from task labels, the highest session number, or the current provider.
export async function checkpointBank(
  args: any,
  bank: any,
  invoke = callContinuity,
) {
  const id = bank?.ns_session_writebacks_id;
  const pending = (reason: string) => ({
    status: "pending",
    reason,
    bank_writeback_id: id ?? null,
    recovery:
      "Hold dependent work. Read project state and reconcile the oldest pending Bank receipt with its exact summary and structured changes. Never replay a paid action.",
  });
  if (
    !id || !bank.success || bank.session_identity_verified !== true ||
    bank.canonical_session_number !== args.session_number ||
    !Array.isArray(bank.errors) ||
    bank.errors.length || !bank.ns_records_ids?.length
  ) return pending("bank_receipt_incomplete");
  const c = args.continuity;
  if (
    !args.working_session_id || !c?.project_key || !c.conversation_key ||
    !Array.isArray(c.changes) || !args.outcome_summary?.trim()
  ) return pending("binding_required");
  const { project_key, conversation_key, expected_version } = c;
  const call = async (name: string, fields: Record<string, unknown>) => {
    const params = {
      client_id: args.client_id || "viralbrain",
      project_key,
      ...fields,
    };
    Object.defineProperty(params, "__access_token", {
      value: args.__access_token,
    });
    const result = await invoke(name, params);
    if (result.isError) throw Error("continuity_unavailable");
    return JSON.parse((result.content[0] as { text: string }).text);
  };
  try {
    const initial = await call("continuity_resume", { detail: "state" });
    if (
      initial.project_key !== project_key ||
      initial.last_checkpoint?.session_id !== args.working_session_id
    ) {
      return pending("session_mismatch");
    }
    const value = "Bank " + id + ": " + args.outcome_summary;
    const changes = [{ op: "progress", value }, ...c.changes];
    let receipt = initial.last_checkpoint.writeback_id;
    let digest: string;
    if (initial.pending_bank === id && initial.version === expected_version) {
      const update = await call("continuity_update", {
        conversation_key,
        expected_version,
        request_id: id,
        changes,
      });
      receipt = update.writeback_id;
      digest = update.retention_receipt.changes_sha256;
    } else if (
      initial.pending_bank === null && initial.version === expected_version + 1
    ) {
      // Only exact idempotent replay can prove this was our checkpoint.
      const replay = await call("continuity_update", {
        conversation_key,
        expected_version,
        request_id: id,
        changes,
      });
      digest = replay.retention_receipt.changes_sha256;
      if (replay.writeback_id !== receipt) return pending("receipt_mismatch");
    } else return pending("binding_order_or_version");
    const current = await call("continuity_resume", { detail: "state" });
    const verified = await call("continuity_verify", {
      conversation_key,
      expected_version: expected_version + 1,
    });
    if (
      !receipt || !/^[0-9a-f]{64}$/.test(digest) ||
      verified.changes_sha256 !== digest ||
      verified.project_key !== project_key ||
      verified.version !== expected_version + 1 ||
      verified.assignments?.complete !== true ||
      current.project_key !== project_key ||
      current.pending_bank !== null ||
      current.version !== expected_version + 1 ||
      current.last_checkpoint?.writeback_id !== receipt ||
      current.last_checkpoint?.session_id !== args.working_session_id ||
      verified.status !== "storage_verified" ||
      verified.writeback_id !== receipt ||
      verified.working_session_id !== args.working_session_id ||
      verified.assignments?.all_checked !== true
    ) {
      return pending("readback_mismatch");
    }
    return {
      status: "storage_verified",
      bank_writeback_id: id,
      project_key,
      version: current.version,
      writeback_id: receipt,
      model_recovery: "unverified",
      authority_effect: "none",
    };
  } catch {
    return pending("checkpoint_or_readback_unavailable");
  }
}
