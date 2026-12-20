// NeuralSynch Deterministic Contract Criteria Engine (v2 — R2 / Controls 17, 27–30)
// Zero external dependencies, zero paid inference, fail-closed on unknown kinds or malformed input
// (preserving Cedar fail-closed diagnostics discipline).

export type CriterionKind =
  | "independent_review"
  | "text_contains"
  | "json_equals"
  | "mp4_duration"
  | "source_revision_equals"
  | "text_absent"
  | "regex_absent"
  | "byte_length_range"
  | "media_type_equals"
  | "json_pointer_exists"
  | "artifact_count_equals";

export interface GovernanceCriterion {
  id: string;
  kind: string; // intentionally widened to string so unknown kinds are caught fail-closed
  value?: string | number | boolean;
  pointer?: string;
  pattern?: string;
  min_bytes?: number;
  max_bytes?: number;
  target_seconds?: number;
  tolerance_seconds?: number;
  expected_count?: number;
  required_revision?: string;
}

export interface GovernanceContract {
  version?: string;
  instructions?: string;
  source_bindings: Array<{ id: string; revision: string }>;
  criteria: GovernanceCriterion[];
}

export interface CriteriaEvaluationInput {
  text?: string;
  bytes_length?: number;
  json?: unknown;
  media_type?: string;
  mp4_duration_seconds?: number;
  mp4_malformed?: boolean;
  source_revisions?: Record<string, string>;
  artifact_count?: number;
  independent_review?: {
    reviewer_id?: string;
    executor_id?: string;
    note?: string;
    distinct_receipt?: boolean;
  };
}

export interface CriterionResult {
  id: string;
  kind: string;
  passed: boolean;
  reason: string;
  unknown_kind?: boolean;
  malformed?: boolean;
}

export interface ContractEvaluationReport {
  schema: "neuralsynch.governance-criteria.v2";
  all_passed: boolean;
  contract_valid: boolean;
  criteria_checked: number;
  passed_count: number;
  failed_count: number;
  unknown_kinds: number;
  diagnostics: string[];
  results: CriterionResult[];
}

const KNOWN_KINDS = new Set<string>([
  "independent_review",
  "text_contains",
  "json_equals",
  "mp4_duration",
  "source_revision_equals",
  "text_absent",
  "regex_absent",
  "byte_length_range",
  "media_type_equals",
  "json_pointer_exists",
  "artifact_count_equals",
]);

export const CONTRACT_LIMITS = {
  MAX_SOURCES: 16,
  MIN_SOURCES: 1,
  MAX_CRITERIA: 16,
  MIN_CRITERIA: 1,
  MAX_INSTRUCTIONS_CHARS: 4000,
  MAX_CONTRACT_BYTES: 16384,
  MAX_REGEX_CHARS: 200,
  MAX_REGEX_SUBJECT_CHARS: 262144,
  MAX_REVIEW_NOTE_CHARS: 2000,
  MAX_MP4_TOLERANCE_SECONDS: 1.0,
} as const;

export function isSafeBoundedRegex(pattern: string): boolean {
  if (!pattern || pattern.length > CONTRACT_LIMITS.MAX_REGEX_CHARS) return false;
  if (/\\[1-9]|\(\?[=!<]/.test(pattern)) return false;
  if (/\([^)]*[+*][^)]*\)[+*{]/.test(pattern)) return false;
  if (/[+*]\s*[+*?]/.test(pattern)) return false;
  try {
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
}

export function resolveJsonPointer(
  doc: unknown,
  pointer: string,
): { exists: boolean; value: unknown } {
  if (typeof pointer !== "string") return { exists: false, value: undefined };
  if (pointer === "") return { exists: doc !== undefined, value: doc };
  if (!pointer.startsWith("/")) return { exists: false, value: undefined };
  const parts = pointer
    .slice(1)
    .split("/")
    .map((p) => p.replace(/~1/g, "/").replace(/~0/g, "~"));
  let cur: unknown = doc;
  for (const part of parts) {
    if (cur === null || typeof cur !== "object") {
      return { exists: false, value: undefined };
    }
    if (Array.isArray(cur)) {
      if (!/^(0|[1-9][0-9]*)$/.test(part)) return { exists: false, value: undefined };
      const idx = Number(part);
      if (idx < 0 || idx >= cur.length) return { exists: false, value: undefined };
      cur = cur[idx];
    } else {
      const rec = cur as Record<string, unknown>;
      if (!Object.prototype.hasOwnProperty.call(rec, part)) {
        return { exists: false, value: undefined };
      }
      cur = rec[part];
    }
  }
  return { exists: true, value: cur };
}

export function validateContractBounds(contract: GovernanceContract): string[] {
  const errs: string[] = [];
  if (!contract || typeof contract !== "object") {
    return ["contract_must_be_object"];
  }
  const encodedLen = new TextEncoder().encode(JSON.stringify(contract)).byteLength;
  if (encodedLen > CONTRACT_LIMITS.MAX_CONTRACT_BYTES) {
    errs.push(`contract_exceeds_max_bytes:${encodedLen}>${CONTRACT_LIMITS.MAX_CONTRACT_BYTES}`);
  }
  if (
    typeof contract.instructions === "string" &&
    contract.instructions.length > CONTRACT_LIMITS.MAX_INSTRUCTIONS_CHARS
  ) {
    errs.push(`instructions_exceed_max_chars:${contract.instructions.length}`);
  }
  if (
    !Array.isArray(contract.source_bindings) ||
    contract.source_bindings.length < CONTRACT_LIMITS.MIN_SOURCES ||
    contract.source_bindings.length > CONTRACT_LIMITS.MAX_SOURCES
  ) {
    errs.push("source_bindings_count_out_of_range");
  }
  if (
    !Array.isArray(contract.criteria) ||
    contract.criteria.length < CONTRACT_LIMITS.MIN_CRITERIA ||
    contract.criteria.length > CONTRACT_LIMITS.MAX_CRITERIA
  ) {
    errs.push("criteria_count_out_of_range");
  }
  return errs;
}

function evaluateOne(
  c: GovernanceCriterion,
  input: CriteriaEvaluationInput,
): CriterionResult {
  const id = typeof c?.id === "string" && c.id.trim() ? c.id.trim() : "unnamed";
  const kind = typeof c?.kind === "string" ? c.kind : "";

  if (!KNOWN_KINDS.has(kind)) {
    return {
      id,
      kind,
      passed: false,
      unknown_kind: true,
      reason: `unknown_criterion_kind_denied:${kind || "empty"}`,
    };
  }

  switch (kind as CriterionKind) {
    case "independent_review": {
      const rev = input.independent_review;
      if (!rev || typeof rev.reviewer_id !== "string" || !rev.reviewer_id.trim()) {
        return { id, kind, passed: false, reason: "independent_reviewer_missing" };
      }
      if (rev.executor_id && rev.reviewer_id.trim() === rev.executor_id.trim()) {
        return { id, kind, passed: false, reason: "executor_cannot_self_review" };
      }
      if (rev.distinct_receipt === false) {
        return { id, kind, passed: false, reason: "distinct_review_receipt_required" };
      }
      const note = typeof rev.note === "string" ? rev.note.trim() : "";
      if (!note || note.length > CONTRACT_LIMITS.MAX_REVIEW_NOTE_CHARS) {
        return { id, kind, passed: false, reason: "review_note_empty_or_too_long" };
      }
      return { id, kind, passed: true, reason: "independent_review_verified" };
    }

    case "text_contains": {
      if (typeof c.value !== "string" || c.value.length === 0) {
        return { id, kind, passed: false, malformed: true, reason: "text_contains_value_required" };
      }
      if (typeof input.text !== "string") {
        return { id, kind, passed: false, reason: "output_text_missing" };
      }
      const ok = input.text.includes(c.value);
      return { id, kind, passed: ok, reason: ok ? "substring_present" : "substring_missing" };
    }

    case "text_absent": {
      if (typeof c.value !== "string" || c.value.length === 0) {
        return { id, kind, passed: false, malformed: true, reason: "text_absent_value_required" };
      }
      if (typeof input.text !== "string") {
        return { id, kind, passed: false, reason: "output_text_missing" };
      }
      const present = input.text.includes(c.value);
      return {
        id,
        kind,
        passed: !present,
        reason: present ? "prohibited_substring_present" : "prohibited_substring_absent",
      };
    }

    case "regex_absent": {
      if (typeof c.pattern !== "string" || !isSafeBoundedRegex(c.pattern)) {
        return {
          id,
          kind,
          passed: false,
          malformed: true,
          reason: "unsafe_or_invalid_regex_pattern_denied",
        };
      }
      if (typeof input.text !== "string") {
        return { id, kind, passed: false, reason: "output_text_missing" };
      }
      if (input.text.length > CONTRACT_LIMITS.MAX_REGEX_SUBJECT_CHARS) {
        return { id, kind, passed: false, reason: "regex_subject_exceeds_bound" };
      }
      const re = new RegExp(c.pattern);
      const matched = re.test(input.text);
      return {
        id,
        kind,
        passed: !matched,
        reason: matched ? "prohibited_pattern_matched" : "prohibited_pattern_absent",
      };
    }

    case "json_equals": {
      if (typeof c.pointer !== "string" || !c.pointer.startsWith("/")) {
        return { id, kind, passed: false, malformed: true, reason: "valid_json_pointer_required" };
      }
      if (
        typeof c.value !== "string" &&
        typeof c.value !== "number" &&
        typeof c.value !== "boolean"
      ) {
        return { id, kind, passed: false, malformed: true, reason: "scalar_expected_value_required" };
      }
      const res = resolveJsonPointer(input.json, c.pointer);
      if (!res.exists) return { id, kind, passed: false, reason: "json_pointer_not_found" };
      const ok = res.value === c.value;
      return { id, kind, passed: ok, reason: ok ? "json_value_matched" : "json_value_mismatch" };
    }

    case "json_pointer_exists": {
      if (typeof c.pointer !== "string" || !c.pointer.startsWith("/")) {
        return { id, kind, passed: false, malformed: true, reason: "valid_json_pointer_required" };
      }
      const res = resolveJsonPointer(input.json, c.pointer);
      return {
        id,
        kind,
        passed: res.exists,
        reason: res.exists ? "json_pointer_present" : "json_pointer_missing",
      };
    }

    case "source_revision_equals": {
      const sourceId = typeof c.value === "string" ? c.value.trim() : "";
      const expectedRev =
        typeof c.required_revision === "string" ? c.required_revision.trim() : "";
      if (!sourceId || !expectedRev) {
        return {
          id,
          kind,
          passed: false,
          malformed: true,
          reason: "source_id_and_required_revision_required",
        };
      }
      const actualRev = input.source_revisions?.[sourceId];
      if (typeof actualRev !== "string" || !actualRev.trim()) {
        return { id, kind, passed: false, reason: `source_revision_missing:${sourceId}` };
      }
      const ok = actualRev.trim() === expectedRev;
      return {
        id,
        kind,
        passed: ok,
        reason: ok
          ? "source_revision_matched"
          : `superseded_or_mismatched_source_revision:${actualRev}!=${expectedRev}`,
      };
    }

    case "byte_length_range": {
      const min = c.min_bytes;
      const max = c.max_bytes;
      if (
        typeof min !== "number" ||
        typeof max !== "number" ||
        !Number.isInteger(min) ||
        !Number.isInteger(max) ||
        min < 0 ||
        max < min
      ) {
        return { id, kind, passed: false, malformed: true, reason: "invalid_byte_range" };
      }
      const len =
        typeof input.bytes_length === "number"
          ? input.bytes_length
          : typeof input.text === "string"
            ? new TextEncoder().encode(input.text).byteLength
            : -1;
      if (len < 0) return { id, kind, passed: false, reason: "output_length_missing" };
      const ok = len >= min && len <= max;
      return {
        id,
        kind,
        passed: ok,
        reason: ok ? "byte_length_within_range" : `byte_length_out_of_range:${len}`,
      };
    }

    case "media_type_equals": {
      if (typeof c.value !== "string" || !/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(c.value.trim())) {
        return { id, kind, passed: false, malformed: true, reason: "invalid_expected_media_type" };
      }
      if (typeof input.media_type !== "string" || !input.media_type.trim()) {
        return { id, kind, passed: false, reason: "output_media_type_missing" };
      }
      const ok = input.media_type.trim().toLowerCase() === c.value.trim().toLowerCase();
      return { id, kind, passed: ok, reason: ok ? "media_type_matched" : "media_type_mismatch" };
    }

    case "artifact_count_equals": {
      if (typeof c.expected_count !== "number" || !Number.isInteger(c.expected_count) || c.expected_count < 0) {
        return { id, kind, passed: false, malformed: true, reason: "invalid_expected_artifact_count" };
      }
      if (typeof input.artifact_count !== "number" || !Number.isInteger(input.artifact_count)) {
        return { id, kind, passed: false, reason: "artifact_count_missing" };
      }
      const ok = input.artifact_count === c.expected_count;
      return {
        id,
        kind,
        passed: ok,
        reason: ok
          ? "artifact_count_matched"
          : `artifact_count_mismatch:${input.artifact_count}!=${c.expected_count}`,
      };
    }

    case "mp4_duration": {
      const target = c.target_seconds;
      const tol = c.tolerance_seconds ?? 1.0;
      if (
        typeof target !== "number" ||
        !Number.isFinite(target) ||
        target <= 0 ||
        typeof tol !== "number" ||
        !Number.isFinite(tol) ||
        tol < 0 ||
        tol > CONTRACT_LIMITS.MAX_MP4_TOLERANCE_SECONDS
      ) {
        return { id, kind, passed: false, malformed: true, reason: "invalid_mp4_duration_bounds" };
      }
      if (input.mp4_malformed) {
        return { id, kind, passed: false, reason: "malformed_mp4_rejected" };
      }
      if (typeof input.mp4_duration_seconds !== "number" || !Number.isFinite(input.mp4_duration_seconds)) {
        return { id, kind, passed: false, reason: "mp4_duration_missing" };
      }
      const ok = Math.abs(input.mp4_duration_seconds - target) <= tol;
      return {
        id,
        kind,
        passed: ok,
        reason: ok
          ? "mp4_duration_within_tolerance"
          : `mp4_duration_out_of_tolerance:${input.mp4_duration_seconds}`,
      };
    }
  }
}

export function evaluateGovernanceContract(
  contract: GovernanceContract,
  input: CriteriaEvaluationInput,
): ContractEvaluationReport {
  const diagnostics = validateContractBounds(contract);
  if (diagnostics.length > 0) {
    return {
      schema: "neuralsynch.governance-criteria.v2",
      all_passed: false,
      contract_valid: false,
      criteria_checked: 0,
      passed_count: 0,
      failed_count: 0,
      unknown_kinds: 0,
      diagnostics,
      results: [],
    };
  }

  const results: CriterionResult[] = [];
  let passedCount = 0;
  let failedCount = 0;
  let unknownKinds = 0;

  for (const criterion of contract.criteria) {
    const res = evaluateOne(criterion, input);
    results.push(res);
    if (res.unknown_kind) unknownKinds++;
    if (res.passed) passedCount++;
    else failedCount++;
  }

  const allPassed = failedCount === 0 && unknownKinds === 0 && results.length > 0;
  return {
    schema: "neuralsynch.governance-criteria.v2",
    all_passed: allPassed,
    contract_valid: unknownKinds === 0 && results.every((r) => !r.malformed),
    criteria_checked: results.length,
    passed_count: passedCount,
    failed_count: failedCount,
    unknown_kinds: unknownKinds,
    diagnostics: unknownKinds > 0 ? ["unknown_criterion_kind_denies_contract"] : [],
    results,
  };
}
