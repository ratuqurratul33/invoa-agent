import { DurableObject } from "cloudflare:workers";

// A single durable counter for the team, including concurrent requests across regions.
export class Budget extends DurableObject {
  async reserve(minuteLimit, dayLimit) {
    const minute = Math.floor(Date.now() / 60000);
    const day = Math.floor(minute / 1440);
    return this.ctx.storage.transaction(async tx => {
      const last = await tx.get("usage");
      const recent = last?.minute === minute ? last.recent : 0;
      const today = last?.day === day ? last.today : 0;
      if (recent >= minuteLimit || today >= dayLimit) return false;
      await tx.put("usage", { minute, day, recent: recent + 1, today: today + 1 });
      return true;
    });
  }
}

// Only deployment settings select the provider. Never follow a client URL or redirect.
function provider(env) {
  if (env.PROVIDER === "9router" && env.NINE_ROUTER_BASE && env.NINE_ROUTER_KEY) {
    const base = URL.canParse(env.NINE_ROUTER_BASE) && new URL(env.NINE_ROUTER_BASE);
    if (!base || base.protocol !== "https:" || base.origin !== env.NINE_ROUTER_BASE) return null;
    if (base.hostname.endsWith(".trycloudflare.com") &&
        !(Number(env.TUNNEL_UNTIL) > Date.now())) return null;
    return { endpoint: base.origin + "/v1/chat/completions", key: env.NINE_ROUTER_KEY,
      options: {model:"frontier", max_tokens:512} };
  }
  if (env.PROVIDER === "openai" && env.OPENAI_API_KEY && env.OPENAI_MODEL) {
    return { endpoint:"https://api.openai.com/v1/chat/completions", key:env.OPENAI_API_KEY,
      options:{model:env.OPENAI_MODEL, store:false, max_completion_tokens:512} };
  }
  return null;
}
const reply = (status, data = {error: "gateway_unavailable"}) =>
  Response.json(data, { status, headers: {"Cache-Control":"no-store"} });

function authenticated(request, key) {
  if (!key || key.length < 32) return false;
  const enc = new TextEncoder();
  const actual = enc.encode(request.headers.get("authorization") || "");
  const expected = enc.encode("Bearer " + key);
  return actual.length === expected.length && crypto.subtle.timingSafeEqual(actual, expected);
}

const pairs = [
  ["prepare_purchase_draft","read_ingredients_stock"],
  ["simulate_hpp_food_cost","prepare_expense_draft"],
];

function valid(body) {
  const {model, messages, tools, stream, tool_choice, parallel_tool_calls} = body ?? {};
  if (model !== "invoa-team" || stream !== false || tool_choice !== "auto" ||
      parallel_tool_calls !== false || !Array.isArray(messages) || messages.length > 32 ||
      messages[0]?.role !== "system" || messages.at(-1)?.role !== "user" ||
      !Array.isArray(tools) || tools.length !== 2) return false;
  const pair = pairs.find(names => names.every((name,i) =>
    tools[i]?.type === "function" && tools[i].function?.name === name &&
    tools[i].function.parameters?.type === "object"));
  if (!pair) return false;
  return messages.every((m,i) => {
    if (!m || (i && !["assistant","user","tool"].includes(m.role))) return false;
    if (m.tool_calls !== undefined) {
      return m.role === "assistant" && Array.isArray(m.tool_calls) && m.tool_calls.length === 1 &&
        pair.includes(m.tool_calls[0]?.function?.name) && m.content === null;
    }
    return typeof m.content === "string" && m.content.length <= 6000;
  });
}

async function handle(req, env) {
  if (new URL(req.url).pathname !== "/v1/chat/completions") return reply(404);
  if (req.method !== "POST") return reply(405);
  if (!authenticated(req,env.GATEWAY_KEY)) return reply(401);
  const limits = [Number(env.RPM), Number(env.DAILY)];
  const target = provider(env);
  if (env.ENABLED !== "true" || !target ||
      !limits.every(n => Number.isSafeInteger(n) && n > 0)) return reply(503);
  if (req.headers.get("content-type")?.split(";")[0] !== "application/json") return reply(415);
  if (!req.body || Number(req.headers.get("content-length")) > 32768) return reply(413);
  let body;
  try {
    const bytes = new Uint8Array(32768);
    let size = 0;
    for await (const chunk of req.body) {
      if (size + chunk.length > bytes.length) return reply(413);
      bytes.set(chunk,size);
      size += chunk.length;
    }
    body = JSON.parse(new TextDecoder().decode(bytes.subarray(0,size)));
  } catch { return reply(400); }
  if (!valid(body)) return reply(400);
  if (!await env.LIMITS.getByName("team").reserve(...limits)) return reply(429);
  const response = await fetch(target.endpoint, {
    method:"POST", redirect:"manual", signal:AbortSignal.timeout(16000),
    headers:{"Authorization":"Bearer " + target.key,"Content-Type":"application/json"},
    body:JSON.stringify({
      ...target.options, messages:body.messages, tools:body.tools,
      stream:false, tool_choice:"auto", parallel_tool_calls:false
    })
  });
  if (!response.ok) return reply(response.status === 429 ? 429 : 502);
  const message = (await response.json())?.choices?.[0]?.message;
  if (message?.role !== "assistant") return reply(502);
  const {content, tool_calls} = message;
  return reply(200, {choices:[{message:{role:"assistant",content,tool_calls}}]});
}

export default {
  async fetch(request, env) {
    try { return await handle(request,env); }
    catch { return reply(502); }
  }
};
