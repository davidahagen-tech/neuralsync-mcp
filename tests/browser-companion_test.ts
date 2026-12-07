import assert from 'node:assert/strict';
const assertEquals:(a:unknown,b:unknown)=>void=assert.deepEqual;
const assertStringIncludes=(s:string,v:string)=>assert(s.includes(v));
import {callBrowserCompanion,companionAfterCheckpoint,BROWSER_COMPANION_SCHEMA} from '../browser-companion.ts';
import {callPersonalCompanion,PERSONAL_COMPANION_SCHEMA,COMPANION_RESOURCE} from '../personal-companion.ts';
import {callContinuity} from '../continuity-tools.ts';
import {companionConnectResponse} from '../companion-connect.ts';
const token='fixture.'+btoa(JSON.stringify({client_id:'2d05bc1c-bd7a-4c6c-b142-787a49b2f48f'}))+'.signature';
const args=(values:Record<string,unknown>)=>Object.defineProperty(values,'__access_token',{value:token});
const brief={schema:'neuralsynch.resume-brief.v1',status:'ready',text:'Existing retained objective. Existing decision. Existing next action.',project_key:'registered-project'};
const handoff={schema:'neuralsynch.companion-handoff.v1',token:'a'.repeat(64),nonce_sha256:'b'.repeat(64),expires_at:new Date(Date.now()+300000).toISOString()};
Deno.test('private Companion handler remains private without unsupported automatic widget rendering',()=>{
 assertEquals(PERSONAL_COMPANION_SCHEMA._meta,{ui:{visibility:['app']}});
 assertEquals(COMPANION_RESOURCE.uri,'ui://neuralsynch/companion-v1.html');
 assertEquals(BROWSER_COMPANION_SCHEMA.name,'personal_companion_connect');
 assert(!JSON.stringify(BROWSER_COMPANION_SCHEMA).includes('resourceUri'));
 assertEquals(BROWSER_COMPANION_SCHEMA.annotations.readOnlyHint,false);
});
Deno.test('read-only PM-1 resume remains a single existing read with no browser dependency',async()=>{
 const calls:string[]=[];const r=await callContinuity('continuity_resume',args({client_id:null,project_key:'registered-project'}),async(url)=>{calls.push(String(url));return Response.json(brief);});
 assertEquals(calls.length,1);assert(calls[0].endsWith('/rpc/ns_resume_brief_v1'));assertEquals(JSON.parse((r.content[0] as any).text),brief);
});
Deno.test('explicit Continue with Companion reuses resume then checkpoint and returns genuine brief plus one link',async()=>{
 const calls:any[]=[];const r=await callBrowserCompanion(args({conversation_key:'same-stable-provider-key',project_key:'registered-project'}),async(url,init)=>{
  calls.push([String(url),JSON.parse(String(init?.body))]);
  return Response.json(String(url).endsWith('ns_resume_brief_v1')?brief:String(url).endsWith('ns_continuity_checkpoint_v1')?{schema:'neuralsynch.continuity-checkpoint.v1',provider_calls:0,bank_admission:false}:handoff);
 });
 assertEquals(calls.map(c=>c[0].split('/').at(-1)),['ns_resume_brief_v1','ns_continuity_checkpoint_v1','personal-companion']);
 assertEquals(calls[1][1].p_conversation_key,'same-stable-provider-key');assertEquals(JSON.parse((r.content[0] as any).text),brief);
 assertStringIncludes((r.content[1] as any).text,'/companion/connect#receipt=');assert(!JSON.stringify(r).includes(token));
});
Deno.test('project ambiguity stops before attachment or browser link; empty entrypoint remains unbound',async()=>{
 let calls=0;const r=await callBrowserCompanion(args({conversation_key:'stable'}),async()=>{calls++;return Response.json({status:'choose_project',choices:['a','b']});});
 assertEquals(calls,1);assertEquals(JSON.parse((r.content[0] as any).text).status,'choose_project');
 const empty=callPersonalCompanion(args({}));assertEquals(empty.structuredContent?.association,'unbound');
});
Deno.test('ordinary checkpoint addon never repeats PM-1; absent link/failure cannot fail the checkpoint',async()=>{
 const calls:string[]=[];const r=await companionAfterCheckpoint(args({client_id:null,conversation_key:'stable',project_key:'registered-project'}),async(url)=>{calls.push(String(url));return Response.json(String(url).includes('/rpc/')?{schema:'neuralsynch.companion-source-refresh.v1',provider_called:false,pending_browser:false}:{status:'no_pending_browser'});});
 assertEquals(r.content.length,0);assertEquals(calls.map(c=>c.split('/').at(-1)),['ns_browser_companion_refresh_source_v1']);
 assertEquals((await companionAfterCheckpoint(args({client_id:null,conversation_key:'stable'}),async()=>{throw Error('fixture offline');})).content,[]);
 for(const values of [{client_id:'viralbrain',conversation_key:'stable'},{client_id:null,conversation_key:'stable',hook_event:'Stop'}])assertEquals((await companionAfterCheckpoint(args(values),async()=>{throw Error('must not call');})).content,[]);
});
Deno.test('public bridge has fixed recipient, clears fragments and contains no OAuth or intelligence content',async()=>{
 const r=companionConnectResponse(),html=await r.text();assertEquals(r.headers.get('Cache-Control'),'no-store');assertEquals(r.headers.get('Referrer-Policy'),'no-referrer');
 assertStringIncludes(r.headers.get('Content-Security-Policy')!,"default-src 'none'");assertStringIncludes(html,"history.replaceState(null,'',location.pathname)");
 assertStringIncludes(html,"sendMessage('okgbjljfidaponnbmcmjlofahilpione'");for(const forbidden of ['access_token','refresh_token','localStorage','fetch(','innerHTML'])assert(!html.includes(forbidden));
});


Deno.test('pending status is bounded advisory data; only exact positive status permits independently authorized issue',async()=>{
 for(const status of [null,{}, {pending_browser:true}, {schema:'neuralsynch.companion-source-refresh.v1',provider_called:false,pending_browser:false}, {schema:'neuralsynch.companion-source-refresh.v1',provider_called:true,pending_browser:true}]){
  let calls=0;const r=await companionAfterCheckpoint(args({client_id:null,conversation_key:'stable'}),async()=>{calls++;return Response.json(status);});assertEquals(calls,1);assertEquals(r.content,[]);
 }
 for(const response of [Response.json({pending_browser:true},{status:403}),new Response('x'.repeat(1001)),new Response('not json')]){
  let calls=0;assertEquals((await companionAfterCheckpoint(args({client_id:null,conversation_key:'stable'}),async()=>{calls++;return response;})).content,[]);assertEquals(calls,1);
 }
 const calls:string[]=[];
 const result=await companionAfterCheckpoint(args({client_id:null,conversation_key:'stable',project_key:'registered-project'}),async(url)=>{calls.push(String(url));return Response.json(calls.length===1?{schema:'neuralsynch.companion-source-refresh.v1',provider_called:false,pending_browser:true}:handoff);});
 assertEquals(calls.map(x=>x.split('/').at(-1)),['ns_browser_companion_refresh_source_v1','personal-companion']);assertStringIncludes((result.content[0] as any).text,'/companion/connect#receipt=');
 const other=Object.defineProperty({client_id:null,conversation_key:'stable'},'__access_token',{value:'fixture.'+btoa(JSON.stringify({client_id:'another-existing-provider'}))+'.signature'});
 assertEquals((await companionAfterCheckpoint(other,async()=>{throw Error('unexpected network');})).content,[]);
});
