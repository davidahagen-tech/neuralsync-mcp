import { callContinuity, validateCheckpoint } from "../continuity-tools.ts";
import { bindToolArguments } from "../auth.ts";
import { strict as assert } from "node:assert";

const base = () => ({ project_key: "alpha", conversation_key: "https://chatgpt.com/c/11111111-1111-4111-8111-111111111111",
  request_id: "22222222-2222-4222-8222-222222222222", expected_version: 2,
  changes: [{ op: "progress", value: "Material progress preserved." }] });
const principal = {userId:"fixture",accessToken:"fixture-oauth",tenantRoles:new Map([["test-tenant","owner"]])};
const bound = (name:string,args:Record<string,unknown>) => bindToolArguments(name,args,principal);
const receipt = (args:ReturnType<typeof base>) => ({schema:"neuralsynch.continuity-checkpoint.v1",project_key:args.project_key,
  version:args.expected_version+(args.changes.length?1:0),bank_admission:false,provider_calls:0,
  writeback_id:"33333333-3333-4333-8333-333333333333",retention_receipt:{writeback_id:"33333333-3333-4333-8333-333333333333",
    request_id:args.request_id,events:args.changes.length,complete:true,changes_sha256:"a".repeat(64)}});
function denied(args:Record<string,unknown>,reason:string) {
  assert.throws(()=>validateCheckpoint(args),(e:Error)=>{
    const result=JSON.parse(e.message);assert.equal(result.code,"INVALID_CHECKPOINT");assert.equal(result.reason,reason);
    assert.equal(result.written,false);assert.ok(result.recovery);assert.ok(!e.message.includes("Material progress preserved."));return true;
  });
}
Deno.test("invalid checkpoint schema exposes safe recovery details",()=>{
  denied({...base(),expected_version:"2"},"VERSION_REQUIRED");denied({...base(),expected_version:-1},"VERSION_REQUIRED");
  denied({...base(),request_id:"prose-label"},"UUID_REQUIRED");denied({...base(),changes:{}},"ARRAY_REQUIRED");
  denied({...base(),changes:[{op:"progress",value:""}]},"VALUE_REQUIRED");validateCheckpoint(base());
});
Deno.test("formerly oversized updates use one intact authenticated atomic RPC",async()=>{
  for(const lengths of [[273,509,452,472],Array(60).fill(10000)]) {
    const args=base();args.changes=lengths.map(n=>({op:"progress",value:"x".repeat(n)}));
    const original=JSON.stringify(args);let calls=0;
    const result=await callContinuity("continuity_update",bound("continuity_update",args),async(url,init)=>{
      calls++;assert.ok(String(url).endsWith("/ns_continuity_update_v1"));
      assert.equal((init?.headers as Record<string,string>).Authorization,"Bearer fixture-oauth");
      assert.deepEqual(JSON.parse(String(init?.body)).p_changes,args.changes);return Response.json(receipt(args));
    });
    assert.equal(calls,1);assert.equal(result.isError,false);assert.equal(JSON.stringify(args),original);
  }
});
Deno.test("uncertain transport recovers once using identical request, never a new session or UUID",async()=>{
  const args=base();const bodies:string[]=[];
  const result=await callContinuity("continuity_update",bound("continuity_update",args),async(_url,init)=>{
    bodies.push(String(init?.body));if(bodies.length===1)throw Error("connection lost after commit");
    return Response.json({...receipt(args),idempotent_replay:true});
  });
  assert.equal(result.isError,false);assert.equal(bodies.length,2);assert.equal(bodies[0],bodies[1]);
});
Deno.test("terminal uncertainty and incomplete receipts cannot claim successful preservation",async()=>{
  const args=base();let calls=0;
  await assert.rejects(()=>callContinuity("continuity_update",bound("continuity_update",args),async()=>{
    calls++;throw Error("offline");}),/CONTINUITY_TRANSPORT_UNCERTAIN/);assert.equal(calls,2);
  for(const result of [{provider_calls:0},{...receipt(args),retention_receipt:{...receipt(args).retention_receipt,events:0}},
    {...receipt(args),retention_receipt:{...receipt(args).retention_receipt,request_id:"wrong"}}]) {
    await assert.rejects(()=>callContinuity("continuity_update",bound("continuity_update",args),async()=>Response.json(result)),/CONTINUITY_RETENTION_RECEIPT_REQUIRED/);
  }
});
Deno.test("authorization and version denial are terminal with no automatic rewrite",async()=>{
  for(const status of [403,409]) {let calls=0;
    const result=await callContinuity("continuity_update",bound("continuity_update",base()),async()=>{calls++;return Response.json({message:"denied"},{status});});
    assert.equal(calls,1);assert.equal(result.isError,true);
  }
});
Deno.test("bounded recovery reads preserve the original user authorization and retrieval cursor",async()=>{
  for(const [name,args,path] of [
    ["continuity_read",{project_key:"alpha",writeback_id:"33333333-3333-4333-8333-333333333333",offset:16000,limit:100,section:"changes"},"ns_continuity_read_v2"],
    ["continuity_items",{project_key:"alpha",field:"next_actions",after:"item-40",expected_version:3},"ns_continuity_items_v2"]
  ] as const) {
    let calls=0;await callContinuity(name,bound(name,args),async(url,init)=>{
      calls++;assert.ok(String(url).endsWith(path));assert.equal((init?.headers as Record<string,string>).Authorization,"Bearer fixture-oauth");
      const body=JSON.parse(String(init?.body));assert.equal(body.p_project_key,"alpha");
      if(name==="continuity_read")assert.equal(body.p_offset,16000);else assert.equal(body.p_after,"item-40");
      return Response.json({read_only:true,provider_calls:0});
    });assert.equal(calls,1);
    assert.throws(()=>bound(name,{...args,client_id:"foreign"}));
  }
});
Deno.test("verification uses the exact existing conversation and expected version without creating a binding",async()=>{
 const args={project_key:"alpha",conversation_key:base().conversation_key,expected_version:3};let calls=0;
 await callContinuity("continuity_verify",bound("continuity_verify",args),async(url,init)=>{
  calls++;assert.ok(String(url).endsWith("/ns_continuity_verify_v1"));
  assert.equal((init?.headers as Record<string,string>).Authorization,"Bearer fixture-oauth");
  const body=JSON.parse(String(init?.body));assert.equal(body.p_conversation_key,args.conversation_key);assert.equal(body.p_expected_version,3);
  assert.equal(body.p_session_id,undefined);return Response.json({status:"storage_verified",provider_calls:0});
 });assert.equal(calls,1);
 assert.throws(()=>bound("continuity_verify",{...args,client_id:"foreign"}));
 await assert.rejects(()=>callContinuity("continuity_verify",bound("continuity_verify",{...args,expected_version:-1}),async()=>{throw Error("must not call network");}),/INVALID_VERIFICATION/);
});
