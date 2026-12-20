// NeuralSynch Governance Resident Predicate Microsecond Latency Benchmark (Closes D6 / Test 21)
// Mirrors governance-latency.ts: 20,000 warmup iterations, 100,000 timed samples,
// p50 / p95 / p99 in microseconds against v332 targets (execution <= 10/25/50 us,
// review admission <= 15/40/75 us). Sets non-zero exit code on budget breach.

import {
  evaluateGovernanceContract,
  type GovernanceContract,
} from "../governance-criteria.ts";
import {
  DEFAULT_GOVERNANCE_ORDERING,
  GovernanceObligationMonitor,
} from "../governance-obligations.ts";

const WARMUP = 20_000;
const SAMPLES = 100_000;

function percentileUs(sortedUs: Float64Array, p: number): number {
  const idx = Math.min(sortedUs.length - 1, Math.floor((p / 100) * sortedUs.length));
  return Math.round(sortedUs[idx] * 1000) / 1000;
}

function measure(name: string, fn: () => void, targets: { p50: number; p95: number; p99: number }) {
  for (let i = 0; i < WARMUP; i++) fn();
  const samples = new Float64Array(SAMPLES);
  for (let i = 0; i < SAMPLES; i++) {
    const t0 = performance.now();
    fn();
    samples[i] = (performance.now() - t0) * 1000;
  }
  samples.sort();
  const p50 = percentileUs(samples, 50);
  const p95 = percentileUs(samples, 95);
  const p99 = percentileUs(samples, 99);
  const pass = p50 <= targets.p50 && p95 <= targets.p95 && p99 <= targets.p99;
  return { name, samples: SAMPLES, p50_us: p50, p95_us: p95, p99_us: p99, targets_us: targets, pass };
}

const contract: GovernanceContract = {
  version: "neuralsynch.assignment-governance.v2",
  source_bindings: [{ id: "master-film", revision: "rev-2026-12-19" }],
  criteria: [
    { id: "c1", kind: "source_revision_equals", value: "master-film", required_revision: "rev-2026-12-19" },
    { id: "c2", kind: "text_contains", value: "Professional" },
    { id: "c3", kind: "text_absent", value: "DRAFT" },
    { id: "c4", kind: "json_equals", pointer: "/edition", value: "professional" },
    { id: "c5", kind: "mp4_duration", target_seconds: 42, tolerance_seconds: 0.5 },
  ],
};
const input = {
  text: "NeuralSynch Professional Edition",
  bytes_length: 32,
  json: { edition: "professional" },
  source_revisions: { "master-film": "rev-2026-12-19" },
  mp4_duration_seconds: 42.0,
};

const monitor = new GovernanceObligationMonitor(DEFAULT_GOVERNANCE_ORDERING);
monitor.guardAfter({ step: "consult_substrate", at: 1, actor: "bench" });

const execResult = measure(
  "resident_ordering_dfa_guardBefore",
  () => {
    const r = monitor.guardBefore("material_edit");
    if (!r.allowed) throw new Error("unexpected deny");
  },
  { p50: 10, p95: 25, p99: 50 },
);

const reviewResult = measure(
  "resident_contract_criteria_5kinds",
  () => {
    const r = evaluateGovernanceContract(contract, input);
    if (!r.all_passed) throw new Error("unexpected fail");
  },
  { p50: 15, p95: 40, p99: 75 },
);

const output = {
  schema: "neuralsynch.governance-latency-bench.v1",
  scope_disclaimer:
    "Resident predicate only; network, authority/source preparation and transactional SQL are measured separately.",
  warmup_iterations: WARMUP,
  timed_samples: SAMPLES,
  results: [execResult, reviewResult],
  all_passed: execResult.pass && reviewResult.pass,
};

console.log(JSON.stringify(output, null, 2));
if (!output.all_passed) {
  Deno.exit(1);
}
