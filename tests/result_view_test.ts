import { assertEquals, assertThrows } from "jsr:@std/assert@^1.0.0";
import { callPersonalResult } from "../personal-result.ts";
import { bindToolArguments } from "../auth.ts";
import { MCPServer } from "../mcp-protocol.ts";
import { RESULT_RESOURCE } from "../result-view.ts";
const key="33333333-3333-4333-8333-333333333333";
const principal={userId:'u',accessToken:'test-oauth',tenantRoles:new Map<string,string>()};
const args=()=>bindToolArguments('personal_result',{conversation_key:key,request_key:'session:1'},principal);
async function fixture(mode='ok'){
 const payload=JSON.stringify({summary:'Exact Unicode 🌍 α \n'.repeat(4000),blocks:[{text:'<script>no execution</script>'}]});
 const bytes=new TextEncoder().encode(payload),chars=Array.from(payload);
 const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');
 const delivery={id:'r',request_key:'session:1',complete:true,sha256,byte_length:bytes.length,origin:'oauth:test'};
 let calls=0;
 const fetcher=async(_input:any,init:any)=>{calls++;const b=JSON.parse(init.body);assertEquals(b.operation,'result');assertEquals(b.payload.request_key,'session:1');assertEquals(new Headers(init.headers).get('Authorization'),'Bearer test-oauth');
 if((mode==='revoked'&&b.payload.offset>0)||(mode==='final-denial'&&b.payload.limit===1))return Response.json({code:'RESULT_WITHHELD'},{status:403});
 const offset=b.payload.offset,end=Math.min(offset+b.payload.limit,chars.length);
 return Response.json({origin:'oauth:test',conversation_key:key,delivery:{...delivery,...(mode==='identity-change'&&offset>0?{id:'different'}:{})},automation:{final_receipt_id:'receipt'},transfer:{encoding:'unicode-characters',offset,next_offset:end===chars.length?null:end,total_characters:chars.length,text:chars.slice(offset,end).join('')+(mode==='corrupt'?'x':'')}})};
 return {payload,fetcher,calls:()=>calls};
}
Deno.test('full large Unicode payload bypasses model text and verifies through shared canonical reads',async()=>{const f=await fixture();const r=await callPersonalResult(args(),f.fetcher);assertEquals(r.isError,undefined);assertEquals((r._meta?.['neuralsynch/result']as any).payload,f.payload);assertEquals(r.content[0].text.length<1500,true);assertEquals(f.calls()>4,true)});
for(const mode of ['revoked','final-denial','identity-change','corrupt'])Deno.test('no partial payload on '+mode,async()=>{const f=await fixture(mode);const r=await callPersonalResult(args(),f.fetcher);assertEquals(r.isError,true);assertEquals(r._meta,undefined);assertEquals(r.structuredContent,undefined)});
Deno.test('result reader cannot gain tenant scope or accept caller credentials',async()=>{assertThrows(()=>bindToolArguments('memory_read',{},principal));const a=args();assertEquals(JSON.stringify(a).includes('test-oauth'),false);const r=await callPersonalResult({...a,__access_token:'spoof'});assertEquals(r.isError,true)});
Deno.test('protocol advertises static credential-free view and preserves private result metadata',async()=>{const server=new MCPServer();const r:any=await server.handleRequest({jsonrpc:'2.0',id:1,method:'resources/read',params:{uri:RESULT_RESOURCE.uri}});assertEquals(r.result.contents[0].mimeType,'text/html;profile=mcp-app');assertEquals(r.result.contents[0].text.includes('innerHTML'),false);assertEquals(r.result.contents[0]._meta.ui.csp.connectDomains,[]);
 const old=globalThis.fetch;const f=await fixture();globalThis.fetch=f.fetcher;try{const wire:any=await server.handleRequest({jsonrpc:'2.0',id:2,method:'tools/call',params:{name:'personal_result',arguments:{conversation_key:key,request_key:'session:1'}}},principal);assertEquals(wire.result._meta['neuralsynch/result'].payload,f.payload);assertEquals(wire.result.structuredContent.transport_verified,true)}finally{globalThis.fetch=old}});
for(const format of ['canonical','docx','pdf'])for(const revoke of [false,true,"withheld"])Deno.test(`Concept hosted ${format}, revoked=${revoke}`,async()=>{
 const id='11111111-1111-4111-8111-111111111111';
 const a=bindToolArguments('personal_result',{conversation_key:key,concept_id:id,version:1,format},principal);
 let gets=0;const payload=JSON.stringify({title:'Exact concept',sections:[{heading:'Decision',blocks:[{type:'paragraph',text:'Exact 🌍'}]}]});
 const bytes=new TextEncoder().encode(format==='canonical'?payload:'Actual binary fixture');
 const fetcher:typeof fetch=async(_input,init)=>{const b=JSON.parse(String(init?.body));
  if(b.operation==='session')return Response.json({session:{stateVersion:7}});
  assertEquals(b.operation,'concept');assertEquals(b.payload.id,id);assertEquals(b.payload.version,1);assertEquals(b.payload.expectedVersion,7);
  if(b.payload.action==='get'){gets++;return Response.json({workspace:{project:{id},version:{version:1},steps:revoke==="withheld"&&gets===2?[{status:"withheld"}]:[]}},{status:revoke===true&&gets===2?403:200});}
  assertEquals(b.payload.action,'export');return new Response(bytes,{headers:{'Content-Type':format==='canonical'?'application/json':format==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}});
 };
 const r=await callPersonalResult(a,fetcher);assertEquals(!!r.isError,!!revoke);assertEquals(gets,2);
 if(revoke){assertEquals(r._meta,undefined);return;}
 const v=r._meta?.['neuralsynch/result']as any;assertEquals(v.delivery.byte_length,bytes.length);assertEquals(v.format,format);assertEquals(r.content[0].text.includes('Actual binary'),false);
 assertEquals(format==='canonical'?v.payload:atob(v.payload),new TextDecoder().decode(bytes));
});

Deno.test('PM1 opaque references reach existing result, workflow and Task Secretary controllers unchanged',async()=>{
 const {callPersonalWorkflow,PERSONAL_WORKFLOW_SCHEMA}=await import('../personal-workflow.ts');
 const {callPersonalCommitment,PERSONAL_COMMITMENT_SCHEMA}=await import('../personal-commitments.ts');
 const {PERSONAL_RESULT_SCHEMA}=await import('../personal-result.ts');
 const concept='11111111-1111-4111-8111-111111111111';
 for(const schema of [PERSONAL_WORKFLOW_SCHEMA,PERSONAL_COMMITMENT_SCHEMA,PERSONAL_RESULT_SCHEMA]){
  assertEquals(schema.inputSchema.properties.conversation_key.maxLength,200);
  assertEquals('format' in schema.inputSchema.properties.conversation_key,false);
 }
 for(const conversation_key of ['provider:'+'x'.repeat(65),'chat:'+'x'.repeat(39),'EXACT/quote"back\\unicode🌍']){
  const received:string[]=[];const f=await fixture();
  const reader:typeof fetch=async(input,init)=>{const b=JSON.parse(String(init?.body));received.push(b.conversation_key);const response=await f.fetcher(input,init);return Response.json({...await response.json(),conversation_key});};
  const result=await callPersonalResult(bindToolArguments('personal_result',{conversation_key,request_key:'session:1'},principal),reader);
  assertEquals(result.isError,undefined);
  const controls:typeof fetch=async(_input,init)=>{const b=JSON.parse(String(init?.body));received.push(b.conversation_key);
   if(b.operation==='session')return Response.json({session:{stateVersion:1}});
   if(b.operation==='commitment'){assertEquals(b.payload,{action:'list'});return Response.json({tasks:[]});}
   assertEquals(b.operation,'concept');assertEquals(b.payload.action,'get');
   return Response.json({workspace:{project:{id:concept},version:{version:1},steps:[]}});
  };
  const workflow=await callPersonalWorkflow(bindToolArguments('personal_workflow',{conversation_key,concept_id:concept,version:1,action:'status'},principal),controls);
  assertEquals(workflow.isError,undefined);
  const commitment=await callPersonalCommitment(bindToolArguments('personal_commitment',{conversation_key,payload:{action:'list'}},principal),controls);
  assertEquals(!!commitment.isError,false);
  assertEquals(received.length>3,true);assertEquals(received.every(v=>v===conversation_key),true);
 }
 let dispatched=0;const deny:typeof fetch=async()=>{dispatched++;throw Error('must not dispatch');};
 const bad=await callPersonalWorkflow(bindToolArguments('personal_workflow',{conversation_key:'valid-PM1',concept_id:'not-a-UUID',version:1,action:'status'},principal),deny);
 assertEquals(bad.isError,true);assertEquals(dispatched,0);
});
