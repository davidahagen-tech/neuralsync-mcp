"""PM-1 command hooks over the existing authenticated continuity RPCs.

Transport/denial pattern reused from S652 scripts/cie/host_entry.py. Does not
replace its protected-action broker. No transcript reading, model request,
credential persistence, implicit Bank save, or session closure.

The per-session/per-agent compaction marker pattern adapts claude-mem commit
ad682a38da4cdbd2076451f595adc7db512a626c (Apache-2.0; provenance directory).
Modified for NeuralSynch: retain the marker on failures, deny protected entry,
and clear only after fresh context was validated. No upstream runtime imported.
"""
import hashlib
import json
import os
from pathlib import Path
import stat
import sys
import urllib.request

ISOLATED = "https://ygonogordutcyjzftajk.supabase.co"
MAX_INPUT = 262144
MAX_RESPONSE = 100000
ENTRY = frozenset(("SessionStart", "UserPromptSubmit"))
CHECKPOINT = frozenset(("PreCompact", "Stop", "SessionEnd"))


class Denied(Exception):
    pass


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise Denied("redirect_denied")


def transport(function, payload):
    # The existing user-OAuth transport contract; never a supplier/service key.
    # Production remains disabled until the exact installation is authorized.
    endpoint = os.environ.get("NS_PM1_SUPABASE_URL", "")
    token = os.environ.get("NS_CIE_HOST_OAUTH_TOKEN", "")
    public_key = os.environ.get("NS_PM1_PUBLISHABLE_KEY", "")
    if endpoint != ISOLATED or not token or not public_key.startswith("sb_publishable_"):
        raise Denied("qualified_connection_required")
    if function not in ("ns_resume_brief_v1", "ns_continuity_checkpoint_v1"):
        raise Denied("operation_denied")
    request = urllib.request.Request(endpoint + "/rest/v1/rpc/" + function,
        data=json.dumps(payload).encode(), method="POST", headers={
            "Authorization": "Bearer " + token, "apikey": public_key,
            "Content-Type": "application/json"})
    with urllib.request.build_opener(NoRedirect).open(request, timeout=12) as response:
        raw = response.read(MAX_RESPONSE + 1)
        if len(raw) > MAX_RESPONSE:
            raise Denied("response_bound")
        return json.loads(raw)


def marker(event, directory):
    # Paths, prompt text, transcript paths, tool inputs and credentials are never
    # stored. Agent identity is independent; a root receipt cannot bless a child.
    values = [event.get("session_id"), event.get("agent_id"), event.get("cwd")]
    if not isinstance(values[0], str) or not values[0] or len(values[0]) > 200:
        raise Denied("host_identity_required")
    if values[1] is not None and (not isinstance(values[1], str) or len(values[1]) > 200):
        raise Denied("agent_identity_required")
    directory = Path(directory)
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    meta = directory.lstat()
    if stat.S_ISLNK(meta.st_mode) or meta.st_uid != os.getuid() or meta.st_mode & 0o077:
        raise Denied("private_marker_directory_required")
    return directory / (hashlib.sha256(json.dumps(values).encode()).hexdigest() + ".pending")


def mark(path):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "w") as stream:
        stream.write("pending\n")


def handle(event, call, directory, client_id, project_key=None):
    name = event.get("hook_event_name")
    if name not in ENTRY | CHECKPOINT | {"PostCompact", "PreToolUse", "PostToolUse"}:
        raise Denied("unsupported_hook_event")
    if not isinstance(client_id, str) or not client_id or len(client_id) > 160:
        raise Denied("tenant_selection_required")
    if not isinstance(event.get("cwd"), str) or not 1 <= len(event["cwd"]) <= 600:
        raise Denied("host_mapping_required")
    pending = marker(event, directory)
    payload = {"p_client_id": client_id, "p_project_key": project_key, "p_host_mapping": event["cwd"]}
    if name == "PostCompact":
        mark(pending)
        return {"suppressOutput": True}
    # Do not grant a subagent the root's delegated authority. Reads have the
    # user's current server authorization; automatic writes are root-only.
    if name in CHECKPOINT:
        if event.get("agent_id"):
            return {"suppressOutput": True}
        result = call("ns_continuity_checkpoint_v1", {**payload, "p_conversation_key": event["session_id"]})
        if result.get("status") == "choose_project":
            raise Denied("project_selection_required")
        if result.get("schema") != "neuralsynch.continuity-checkpoint.v1" or result.get("bank_admission") is not False or result.get("provider_calls") != 0:
            raise Denied("checkpoint_receipt_required")
        if name == "PreCompact":
            mark(pending)
        return {"suppressOutput": True}
    if name == "PostToolUse" and not pending.exists():
        return {"suppressOutput": True}
    # Fresh read on prompt entry and every protected tool gate: never rely on a
    # stale local receipt after consent revocation, process restart or compaction.
    result = call("ns_resume_brief_v1", {**payload, "p_budget": "compact"})
    if result.get("status") == "choose_project":
        raise Denied("project_selection_required")
    text = result.get("text")
    if result.get("schema") != "neuralsynch.resume-brief.v1" or result.get("read_only") is not True or result.get("provider_calls") != 0 or not isinstance(text, str):
        raise Denied("resume_receipt_required")
    if len(text.encode()) > 2400 or hashlib.sha256(text.encode()).hexdigest() != result.get("sha256"):
        raise Denied("resume_digest_or_budget_invalid")
    if pending.exists():
        if pending.is_symlink():
            raise Denied("marker_integrity_required")
        pending.unlink()
    output = {"hookSpecificOutput": {"hookEventName": name, "additionalContext": text}}
    # No "allow" decision: this receipt adds context and cannot override host
    # approvals, the existing CIE broker, or delegated-action authorization.
    return output


def main():
    event = {"hook_event_name": sys.argv[1] if len(sys.argv) == 2 else None}
    try:
        raw = sys.stdin.buffer.read(MAX_INPUT + 1)
        if len(raw) > MAX_INPUT:
            raise Denied("event_bound")
        parsed = json.loads(raw)
        if not isinstance(parsed, dict) or parsed.get("hook_event_name") != event["hook_event_name"]:
            raise Denied("event_invalid")
        event = parsed
        directory = os.environ.get("NS_PM1_MARKER_DIRECTORY")
        if not directory:
            raise Denied("private_marker_directory_required")
        print(json.dumps(handle(event, transport, directory, os.environ.get("NS_PM1_CLIENT_ID"), os.environ.get("NS_PM1_PROJECT_KEY"))))
        return 0
    except Exception:
        # Never echo raw request, credentials, service response or source text.
        if event.get("hook_event_name") in CHECKPOINT:
            print(json.dumps({"systemMessage": "NeuralSynch checkpoint was not confirmed. Existing state remains intact; no automatic retry was made."}))
            return 0  # Never send Stop back into a paid model retry loop.
        print("NeuralSynch continuity could not be confirmed. Reconnect or select the registered project before continuing.", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
