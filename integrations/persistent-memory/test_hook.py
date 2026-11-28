import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('pm1_hook',ROOT/'hook.py')
hook=importlib.util.module_from_spec(spec);spec.loader.exec_module(hook)

class HookTests(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
  self.directory=Path(self.temp.name)/'markers';self.calls=[]
  self.event={'session_id':'host-one','cwd':'/work/alpha','hook_event_name':'SessionStart','transcript_path':'/must/not/read','prompt':'must not persist','tool_output':'must not persist'}
 def call(self,fn,args):
  self.calls.append((fn,args))
  if fn=='ns_resume_brief_v1':
   text='Current authorized project alpha; version 4.'
   return {'schema':'neuralsynch.resume-brief.v1','status':'ready','read_only':True,'provider_calls':0,'text':text,'sha256':hashlib.sha256(text.encode()).hexdigest()}
  return {'schema':'neuralsynch.continuity-checkpoint.v1','bank_admission':False,'provider_calls':0}
 def run_event(self,name,**kw):
  return hook.handle({**self.event,'hook_event_name':name,**kw},self.call,self.directory,'fixture-a','alpha')
 def test_entry_without_model_tool_call(self):
  self.assertIn('Current authorized',self.run_event('SessionStart')['hookSpecificOutput']['additionalContext'])
  self.assertEqual(len(self.calls),1)
  self.assertNotIn('transcript',json.dumps(self.calls))
 def test_prompt_fallback_and_fresh_gate(self):
  self.run_event('UserPromptSubmit');self.run_event('PreToolUse');self.assertEqual(len(self.calls),2)
 def test_compaction_recovery_and_marker_consumption(self):
  self.run_event('PostCompact');self.assertEqual(len(self.calls),0)
  self.run_event('PostToolUse');self.assertEqual(len(self.calls),1)
  self.run_event('PostToolUse');self.assertEqual(len(self.calls),1)
 def test_child_marker_is_separate(self):
  self.run_event('PostCompact',agent_id='child')
  self.run_event('PostToolUse');self.assertEqual(len(self.calls),0)
  self.run_event('PostToolUse',agent_id='child');self.assertEqual(len(self.calls),1)
 def test_failure_retains_marker(self):
  self.run_event('PostCompact')
  def fail(*_):raise TimeoutError()
  with self.assertRaises(TimeoutError):hook.handle({**self.event,'hook_event_name':'PreToolUse'},fail,self.directory,'fixture-a')
  self.assertEqual(len(list(self.directory.glob('*.pending'))),1)
 def test_model_forgot_stop_still_checkpoints_existing_state(self):
  self.run_event('Stop');self.assertEqual(self.calls[0][0],'ns_continuity_checkpoint_v1')
  self.assertEqual(self.calls[0][1]['p_conversation_key'],'host-one')
  self.assertNotIn('changes',self.calls[0][1])
 def test_subagent_does_not_write_as_root(self):
  self.run_event('Stop',agent_id='child');self.assertFalse(self.calls)
 def test_closed_or_revoked_connection_blocks(self):
  with self.assertRaises(hook.Denied):hook.handle(self.event,lambda *_:{'error':'revoked'},self.directory,'fixture-a')
 def test_digest_mismatch_blocks(self):
  def bad(fn,args):return {**self.call(fn,args),'sha256':'0'*64}
  with self.assertRaises(hook.Denied):hook.handle(self.event,bad,self.directory,'fixture-a')
 def test_ambiguous_project_blocks_no_guess(self):
  with self.assertRaises(hook.Denied):hook.handle(self.event,lambda *_:{'status':'choose_project'},self.directory,'fixture-a')
 def test_session_end_never_closes_shared_session(self):
  self.run_event('SessionEnd');self.assertNotIn('close',json.dumps(self.calls))
 def test_world_readable_marker_store_denied(self):
  self.directory.mkdir(mode=0o755)
  with self.assertRaises(hook.Denied):self.run_event('SessionStart')
 def test_missing_transport_configuration_blocks_exit_two(self):
  result=subprocess.run([sys.executable,str(ROOT/'hook.py'),'SessionStart'],input=json.dumps(self.event),text=True,capture_output=True,env={'PATH':os.environ['PATH']})
  self.assertEqual(result.returncode,2);self.assertNotIn('must not',result.stderr)
 def test_stop_failure_does_not_restart_model(self):
  result=subprocess.run([sys.executable,str(ROOT/'hook.py'),'Stop'],input='{malformed',text=True,capture_output=True,env={'PATH':os.environ['PATH']})
  self.assertEqual(result.returncode,0);self.assertIn('not confirmed',result.stdout)
 def test_manifest_hook_contract(self):
  for host in ('claude','codex'):
   value=json.loads((ROOT/'hooks'/f'{host}-guarded.json').read_text())
   self.assertIn('UserPromptSubmit',value['hooks'])
   for event,rules in value['hooks'].items():
    self.assertEqual(rules[0]['hooks'][0]['type'],'command')
    self.assertTrue(rules[0]['hooks'][0]['command'].endswith(event))
   connected=json.loads((ROOT/'hooks'/f'{host}.json').read_text())
   self.assertNotIn('SessionEnd',connected['hooks'])
   for rules in connected['hooks'].values():
    self.assertEqual(rules[0]['hooks'][0]['type'],'mcp_tool')

if __name__=='__main__':unittest.main()
