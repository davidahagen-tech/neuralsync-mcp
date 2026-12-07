import type {MCPToolResult} from './memory-tools.ts';
import {DEFAULT_SUPABASE_URL,DEFAULT_SUPABASE_PUBLISHABLE_KEY} from './auth.ts';
import {callContinuity} from './continuity-tools.ts';
export const BROWSER_COMPANION_SCHEMA={
 name:'personal_companion_connect',title:'Connect NeuralSynch',
 description:'Continue existing NeuralSynch work with the installed browser Companion. Reuse PM-1 read-only resume and its existing authorized checkpoint attachment with this conversation\'s stable conversation_key and registered project_key. Return the actual Resume Brief and, only when a browser link was requested, the one-time link unchanged. Do not ask the customer to enter identifiers, use the browser URL UUID as tool identity, create a project or attach a tenant\'s latest session. Normal continuity_resume remains strictly read-only and works independently. Connectivity is not proof that the AI received or applied intelligence. No provider invocation or Bank admission.',
 inputSchema:{type:'object',required:['conversation_key'],properties:{conversation_key:{type:'string',minLength:1,maxLength:200},project_key:{type:'string',minLength:1,maxLength:160}},additionalProperties:false},
 annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:false},
};
export async function callBrowserCompanion(args:Record<string,unknown>,fetcher:typeof fetch=fetch,attached=false):Promise<MCPToolResult>{
 const fail=(message:string):MCPToolResult=>({content:[{type:'text',text:message}],isError:true});
 if(typeof args.__access_token!=='string'||!args.__access_token||Object.keys(args).some(k=>!['conversation_key','project_key'].includes(k)))return fail('Companion connection unavailable.');
 if(typeof args.conversation_key!=='string'||!args.conversation_key.trim()||args.conversation_key.length>200||args.project_key!==undefined&&(typeof args.project_key!=='string'||!args.project_key.trim()||args.project_key.length>160))return fail('Use this conversation’s existing NeuralSynch continuity identifiers.');
 let resume:MCPToolResult|undefined;
 let project=args.project_key;
 if(!attached){
  // Explicit Connect/Continue-with-Companion invocation reuses PM-1 in order.
  // The four existing continuity tool contracts are unchanged; read-only
  // continuity_resume never creates or attaches a session as a side effect.
  const readArgs:Record<string,unknown>={client_id:null,...(args.project_key?{project_key:args.project_key}:{})};
  Object.defineProperty(readArgs,'__access_token',{value:args.__access_token});
  resume=await callContinuity('continuity_resume',readArgs,fetcher);
  if(resume.isError)return resume;
  const resumed=JSON.parse((resume.content.find(c=>c.type==='text') as {text:string}).text);
  if(resumed.status==='choose_project')return resume;
  if(typeof resumed.project_key==='string')project=resumed.project_key;
  const writeArgs={...readArgs,...(project?{project_key:project}:{}),conversation_key:args.conversation_key};
  Object.defineProperty(writeArgs,'__access_token',{value:args.__access_token});
  const checkpoint=await callContinuity('continuity_checkpoint',writeArgs,fetcher);
  if(checkpoint.isError)return checkpoint;
  const receipt=JSON.parse((checkpoint.content.find(c=>c.type==='text') as {text:string}).text);
  if(receipt.status==='choose_project')return checkpoint;
  if(typeof receipt.project_key==='string')project=receipt.project_key;
 }
 const response=await fetcher(`${Deno.env.get('SUPABASE_URL')??DEFAULT_SUPABASE_URL}/functions/v1/personal-companion`,{method:'POST',redirect:'error',signal:AbortSignal.timeout(attached?1500:15000),headers:{Authorization:`Bearer ${args.__access_token}`,'Content-Type':'application/json'},body:JSON.stringify({action:'issue',payload:{conversation_key:args.conversation_key,...(project?{project_key:project}:{})}})});
 if(!response.ok)return fail('Choose Connect NeuralSynch in the installed Chrome panel, then retry this connection. If continuity requests a project choice, use an existing authorized project. No project or intelligence was created.');
 const text=await response.text();if(text.length>3000)return fail('Companion connection unavailable.');
 const value=JSON.parse(text);
 if(value.status==='no_pending_browser')return resume??{content:[]};
 if(value?.schema!=='neuralsynch.companion-handoff.v1'||!/^[a-f0-9]{64}$/.test(value.token)||!/^[a-f0-9]{64}$/.test(value.nonce_sha256)||Date.parse(value.expires_at)<=Date.now())return fail('Companion connection unavailable.');
 const link=`https://neuralsync-mcp.davidahagen-tech.deno.net/companion/connect#${new URLSearchParams({receipt:value.token,request:value.nonce_sha256})}`;
 return {content:[...(resume?.content??[]),{type:'text',text:`[Connect NeuralSynch to this conversation](${link})\nThis one-time link connects the browser tab you selected. It expires in five minutes. It does not save conversation content or grant new intelligence permissions.`}],structuredContent:{schema:'neuralsynch.companion.v1',association:'awaiting_customer_link',expires_at:value.expires_at}};
}

/** Normal PM-1 structured checkpoint/update already supplies a trusted provider
 * conversation. Add a browser link only if the customer requested one there.
 * Never called from resume/projects/resources/prompts or another provider's read.
 */
export async function companionAfterCheckpoint(args:Record<string,unknown>,fetcher:typeof fetch=fetch):Promise<MCPToolResult>{
 if(typeof args.__access_token!=='string'||typeof args.conversation_key!=='string'||args.hook_event||
   args.client_id!==null&&!(typeof args.client_id==='string'&&args.client_id.startsWith('personal.')))return {content:[]};
 try{
  // Optimization only, never an authorization decision. The SQL gate still
  // verifies the original token/session/consent. Other providers and Org PM-1
  // must not acquire a browser dependency or any additional network call.
  const claims=JSON.parse(atob(args.__access_token.split('.')[1].replaceAll('-','+').replaceAll('_','/')));
  if(claims.client_id!=='2d05bc1c-bd7a-4c6c-b142-787a49b2f48f')return {content:[]};
  const base=Deno.env.get('SUPABASE_URL')??DEFAULT_SUPABASE_URL;
  const refresh=await fetcher(`${base}/rest/v1/rpc/ns_browser_companion_refresh_source_v1`,{method:'POST',redirect:'error',signal:AbortSignal.timeout(1500),headers:{Authorization:`Bearer ${args.__access_token}`,apikey:Deno.env.get('SUPABASE_PUBLISHABLE_KEY')??DEFAULT_SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json'},body:JSON.stringify({p_conversation_key:args.conversation_key})});
  if(!refresh.ok)return {content:[]};
  const text=await refresh.text();if(text.length>1000)return {content:[]};
  const status=JSON.parse(text);
  // Advisory only. Issue still checks the exact current authority and pending
  // request independently. Absent, malformed or denied status never issues.
  if(status?.schema!=='neuralsynch.companion-source-refresh.v1'||status.provider_called!==false||status.pending_browser!==true)return {content:[]};
  const input:Record<string,unknown>={conversation_key:args.conversation_key,...(args.project_key?{project_key:args.project_key}:{})};
  Object.defineProperty(input,'__access_token',{value:args.__access_token});
  const result=await callBrowserCompanion(input,fetcher,true);
  return result.isError?{content:[]}:result;
 }catch{return {content:[]};}
}
