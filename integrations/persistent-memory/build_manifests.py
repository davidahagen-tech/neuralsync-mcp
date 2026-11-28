"""Materialize both host manifests from one hook implementation; no installation."""
from pathlib import Path
import json, argparse
ROOT=Path(__file__).resolve().parent
parser=argparse.ArgumentParser();parser.add_argument('--server',default='neuralsynch_phase_b_qualification');parser.add_argument('--client-id');args=parser.parse_args()
PROTECTED=r"^(Bash|Write|Edit|exec_command|apply_patch|mcp__.*neuralsynch.*personal_capability)$"
def write(path,value):
 p=ROOT/path;p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(value,indent=2)+'\n')
for host in ('claude','codex'):
 events={}
 for name in ('SessionStart','UserPromptSubmit','PreCompact','PostCompact','PreToolUse','PostToolUse','Stop','SessionEnd'):
  handler={'type':'command','command':'python3 "${CLAUDE_PLUGIN_ROOT}/hook.py" '+name,'timeout':20}
  if host=='claude':handler['onFailure']='block'
  if host=='codex':handler['additionalContextLimit']=2500
  rule={'hooks':[handler]}
  if name=='PreToolUse':rule['matcher']=PROTECTED
  events[name]=[rule]
 write('hooks/'+host+'-guarded.json',{'description':'Isolated command-hook qualification. Requires the already-authorized user OAuth transport; not a new credential store.','hooks':events})
 # Normal automatic continuity uses the host's existing OAuth connection and
 # refresh lifecycle. It does not copy its tokens into a second store.
 connected={}
 scope={'client_id':args.client_id} if args.client_id else {}
 for name in ('SessionStart','UserPromptSubmit','PreCompact','Stop'):
  tool='continuity_resume' if name in ('SessionStart','UserPromptSubmit') else 'continuity_checkpoint'
  payload={**scope,'host_mapping':'${cwd}','hook_event':name}
  if tool=='continuity_checkpoint':payload['conversation_key']='${session_id}'
  handler={'type':'mcp_tool','server':args.server,'tool':tool,'input':payload,'timeout':15}
  if host=='codex':handler['additionalContextLimit']=2500
  connected[name]=[{'hooks':[handler]}]
 write('hooks/'+host+'.json',{'description':'Automatic continuity via the host-managed OAuth connection. Connection failures do not establish trusted entry. Existing server action gates remain authoritative.','hooks':connected})
 write('.'+host+'-plugin/plugin.json',{'name':'neuralsynch-continuity','version':'0.1.0','description':'Shared deterministic project continuity for NeuralSynch.','hooks':'./hooks/'+host+'.json'})
