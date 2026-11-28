import { assertEquals } from "jsr:@std/assert@^1.0.0";
import { NeuralSynchClient } from "../supabase-client.ts";

Deno.test("plain memory filters become literal substring patterns; explicit legacy patterns remain intact", async () => {
  const old = globalThis.fetch;
  const calls: any[] = [];
  globalThis.fetch = async (url, init) => {
    assertEquals(String(url).endsWith("/rpc/ns_filter_records"), true);
    calls.push(JSON.parse(String(init?.body)));
    return Response.json([]);
  };
  try {
    const c = new NeuralSynchClient();
    await c.filterRecords("viralbrain", {
      title_ilike: "capabilit",
      body_ilike: "V16",
    }, "fixture-oauth");
    await c.filterRecords("viralbrain", {
      title_ilike: "%prefix%",
      body_ilike: "file_name",
    }, "fixture-oauth");
    assertEquals(calls[0].p_title_ilike, "%capabilit%");
    assertEquals(calls[0].p_body_ilike, "%V16%");
    assertEquals(calls[1].p_title_ilike, "%prefix%");
    assertEquals(calls[1].p_body_ilike, "%file\\_name%");
    assertEquals(calls.length, 2);
  } finally {
    globalThis.fetch = old;
  }
});
