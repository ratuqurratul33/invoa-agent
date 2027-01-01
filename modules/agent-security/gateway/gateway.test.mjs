import test from "node:test";
import assert from "node:assert/strict";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import {readFileSync} from "node:fs";
import {parseEnv} from "node:util";

const key = "synthetic".repeat(5);
const settings = { ENABLED:"true", GATEWAY_KEY:key, OPENAI_API_KEY:"test-provider",
  OPENAI_MODEL:"gpt-5.4-mini", RPM:"10", DAILY:"100" };
const payload = {
  model:"invoa-team", stream:false, tool_choice:"auto", parallel_tool_calls:false,
  messages:[{role:"system",content:"Pilih satu tool sesuai maksud. Panggil dengan {}."},
    {role:"user",content:"Simulasi HPP menu dengan harga jual [NOMINAL_1]"}],
  tools:["simulate_hpp_food_cost","prepare_expense_draft"].map(name =>
    ({type:"function",function:{name,parameters:{type:"object",properties:{},additionalProperties:false}}}))
};
const url = "http://localhost/v1/chat/completions";
function setup(t, vars={}, upstream) {
  const worker = new Miniflare(convertV4MiniflareOptions({
    modules:true, scriptPath:"gateway.mjs", compatibilityDate:"2026-06-01",
    bindings:{...settings,...vars},durableObjects:{LIMITS:{className:"Budget",useSQLite:true}},
    ...(upstream ? {outboundService:upstream} : {})
  }));
  t.after(()=>worker.dispose());
  return (body=payload, token=key) => worker.dispatchFetch(url,{
    method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
    body:JSON.stringify(body)
  });
}
const ok = () => Response.json({choices:[{message:{role:"assistant",content:"OK"}}]});
test("allow only backend requests, bound payload and pin upstream",async t=>{
  let calls=0, received;
  const post=setup(t,{},async req=>{
    calls++;
    received=[req.url,req.headers.get("Authorization"),await req.json()];
    return ok();
  });
  assert.equal((await post(payload,"wrong")).status,401);
  assert.equal((await post({...payload,model:"frontier"})).status,400);
  assert.equal((await post({...payload,tools:[]})).status,400);
  assert.equal((await post({...payload,messages:[]})).status,400);
  assert.equal((await post({...payload,pad:"a".repeat(33000)})).status,413);
  const r=await post({...payload,extra:"ignored"});
  assert.equal(r.status,200);
  assert.equal((await r.json()).choices[0].message.content,"OK");
  assert.equal(calls,1);
  assert.deepEqual(received,["https://api.openai.com/v1/chat/completions","Bearer test-provider",
    {...payload,model:settings.OPENAI_MODEL,store:false,max_completion_tokens:512}]);
});
for(const limit of ["RPM","DAILY"])test(limit+" is atomic",async t=>{
  const post=setup(t,{[limit]:"2"},ok);
  const statuses=await Promise.all(Array.from({length:5},async()=> (await post()).status));
  assert.deepEqual(statuses.sort(),[200,200,429,429,429]);
});
test("disabled by configuration",async t=>{
  assert.equal((await setup(t,{ENABLED:"false"},ok)()).status,503);
});
test("provider error stays private",async t=>{
  const r=await setup(t,{},()=>new Response("private",{status:401}))();
  assert.equal(r.status,502);
  assert.deepEqual(await r.json(),{error:"gateway_unavailable"});
});
test("official OpenAI tool call",{skip:process.env.LIVE_OPENAI!=="1"},async t=>{
  const {OPENAI_API_KEY}=parseEnv(readFileSync(".dev.vars","utf8"));
  assert.ok(OPENAI_API_KEY);
  const r=await setup(t,{OPENAI_API_KEY})();
  assert.equal(r.status,200);
  assert.equal((await r.json()).choices[0].message.tool_calls[0].function.name,"simulate_hpp_food_cost");
});
