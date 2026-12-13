import { checkpointBank } from "../bank-continuity.ts";
const id = "11404290-7279-48ca-b002-43d4c6d5dc42";
const bank = {
  ns_session_writebacks_id: id,
  success: true,
  session_identity_verified: true,
  canonical_session_number: 680,
  ns_records_ids: ["record"],
  errors: [],
};
const args = {
  session_number: 680,
  client_id: "fixture",
  working_session_id: "session",
  outcome_summary: "Owner STOP-PRODUCTION",
  continuity: {
    project_key: "film",
    conversation_key: "host:one",
    expected_version: 10,
    changes: [{ op: "status", value: "paused" }],
  },
};
for (
  const scenario of [
    "verified",
    "omitted",
    "partial",
    "other session",
    "older pending",
    "stale",
    "lost readback",
    "assignment gap",
    "wrong receipt",
    "wrong digest",
    "wrong project",
    "wrong version",
    "incomplete assignments",
  ]
) {
  Deno.test("Bank checkpoint " + scenario, async () => {
    let writes = 0, reads = 0, valid = true;
    const result = await checkpointBank(
      scenario === "omitted" ? { ...args, continuity: null } : args,
      scenario === "partial" ? { ...bank, errors: ["partial"] } : bank,
      async (name, p) => {
        const reply = (data: unknown) => ({
          content: [{ type: "text" as const, text: JSON.stringify(data) }],
        });
        if (name === "continuity_resume") {
          reads++;
          if (reads === 2 && scenario === "lost readback") {
            throw Error("offline");
          }
          return reply({
            project_key: "film",
            version: scenario === "stale" ? 9 : 10 + writes,
            pending_bank: writes
              ? null
              : scenario === "older pending"
              ? "older"
              : id,
            last_checkpoint: {
              session_id: scenario === "other session" ? "other" : "session",
              writeback_id: writes ? "cp" : "old",
            },
          });
        }
        if (name === "continuity_update") {
          writes++;
          valid = p.request_id === id && p.client_id === "fixture" &&
            p.expected_version === 10 &&
            JSON.stringify(p.changes) ===
              JSON.stringify([{
                op: "progress",
                value: "Bank " + id + ": " + args.outcome_summary,
              }, ...args.continuity.changes]);
          return reply({
            writeback_id: "cp",
            retention_receipt: { changes_sha256: "a".repeat(64) },
          });
        }
        return reply({
          status: "storage_verified",
          changes_sha256: (scenario === "wrong digest" ? "b" : "a").repeat(64),
          project_key: scenario === "wrong project" ? "other" : "film",
          version: scenario === "wrong version" ? 10 : 11,
          writeback_id: scenario === "wrong receipt" ? "other" : "cp",
          working_session_id: "session",
          assignments: {
            complete: scenario !== "incomplete assignments",
            all_checked: scenario !== "assignment gap",
          },
        });
      },
    );
    if (
      !valid ||
      (scenario === "verified") !== (result.status === "storage_verified") ||
      (scenario === "verified" && reads !== 2) ||
      writes !==
        ([
            "verified",
            "lost readback",
            "assignment gap",
            "wrong receipt",
            "wrong digest",
            "wrong project",
            "wrong version",
            "incomplete assignments",
          ]
            .includes(scenario)
          ? 1
          : 0)
    ) throw Error(scenario);
  });
}
