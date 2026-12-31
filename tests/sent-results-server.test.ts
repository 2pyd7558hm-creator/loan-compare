// Run: DRAFT_READER_TEST=1 deno test --no-check --allow-env --allow-read tests/sent-results-server.test.ts
// "Send to my agent" on the server: only known lines as numbers get saved, the page closes when stopped or expired, and Stephanie's emails.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { cleanSent, SENT_KEYS, sentEmail, sentTurn } from "../supabase/functions/draft-reader/index.ts";

Deno.test("the server and sent-lines.js allow the same calculators, lines and number counts", async () => {
  const mod = { exports: {} as any }; new Function("module", "window", await Deno.readTextFile(new URL("../sent-lines.js", import.meta.url)))(mod, undefined);
  const page = Object.fromEntries(Object.entries(mod.exports.SENT as any).map(([k, m]: any) => [k, Object.fromEntries(Object.entries(m.lines).map(([l, x]: any) => [l, x.n]))]));
  assertEquals(page, Object.fromEntries(Object.entries(SENT_KEYS).map(([k, m]) => [k, Object.fromEntries(Object.entries(m.lines).map(([l, x]) => [l, x[0]]))])));
});
Deno.test("only known lines, as numbers", () => {
  assertEquals(cleanSent("aff", { price: [836489.123456], income: ["<b>144000"], note: ["call me"], down: [1, 2], debts: [NaN], cash: null }), { price: [836489.123] });
  assertEquals(cleanSent("aff", { note: [1] }), null); assertEquals(cleanSent("nope", { price: [1] }), null); assertEquals(cleanSent("constructor", { price: [1] }), null); assertEquals(cleanSent("aff", { price: [1e12] }), null);
});
Deno.test("Stephanie's email has the agent and only what was shared", () => {
  const m = sentEmail({ kind: "vadebt", first_name: "Sam", agent_name: "Jenna Ross", agent_phone: "(303) 555-0142", lines: { offer: [521100, 500000], credit: [20000], loan: [1] } }, "made");
  assertEquals(m.subject, "Sam is sending a VA offer to agent Jenna Ross");
  assert(/Agent: Jenna Ross, \(303\) 555-0142/.test(m.text) && /Offer price: \$521,100/.test(m.text) && /Loan type: VA/.test(m.text) && /mailing list/.test(m.text)); assert(!/income|Total debts|undefined|NaN/i.test(m.text));
  assert(/no longer shared/.test(sentEmail({ kind: "aff", first_name: "Sam", agent_name: "J R", lines: {} }, "page").text));
});

// A tiny stand-in for the database: one table, the limits rpc, and the filters this code uses
Deno.test("make, open, ask, stop, expire", async () => {
  Deno.env.set("SUPABASE_URL", "https://db.test"); Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "x"); Deno.env.delete("TURNSTILE_SECRET_KEY"); Deno.env.delete("GMAIL_APP_PASSWORD");
  let rows: any[] = [], gate = "ok"; const real = globalThis.fetch;
  globalThis.fetch = async (input: any, init: any = {}) => {
    const u = new URL(typeof input === "string" ? input : input.url || String(input)), J = (x: unknown, s = 200) => new Response(JSON.stringify(x), { status: s, headers: { "Content-Type": "application/json" } });
    if (u.pathname.endsWith("/rpc/ask_gate")) return J(gate);
    const one = /vnd\.pgrst\.object/.test(new Headers(init.headers).get("Accept") || ""), str = (v: any) => v && typeof v === "object" ? JSON.stringify(v) : v;
    const hit = rows.filter((r) => [...u.searchParams].every(([k, f]) => { if (["select", "columns", "order", "limit"].includes(k)) return true; const [op, ...v] = f.split("."), x = v.join("."), c = str(r[k]);
      return op === "eq" ? String(c) === x : op === "neq" ? String(c) !== x : op === "is" ? c == null : op === "lt" ? Date.parse(c) < Date.parse(x) : op === "gt" ? Date.parse(c) > Date.parse(x) : false; }));
    const m = init.method || "GET";
    if (m === "POST") { const r = { id: crypto.randomUUID(), token: crypto.randomUUID(), stop_key: crypto.randomUUID(), created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 5184e6).toISOString(), stopped_at: null, first_opened_at: null, page_asked_at: null, status: "new", ...JSON.parse(init.body) }; rows.push(r); return J(one ? r : [r], 201); }
    if (m === "PATCH") hit.forEach((r) => Object.assign(r, JSON.parse(init.body))); if (m === "DELETE") rows = rows.filter((r) => !hit.includes(r));
    return J(one ? hit[0] || null : hit);
  };
  const S = "https://compare.thatmortgagecouple.com", go = async (b: any, o: string | null = S) => { let out: any; await sentTurn(new Request("https://x.test"), o, b, (x: any, s = 200) => { out = { ...x, status: s }; return new Response(""); }); return out; };
  const base = { action: "create", session: crypto.randomUUID(), kind: "aff", audience: "agent", first_name: "Sam <script>", agent_name: "Jenna Ross", agent_phone: "1 (303) 555-0142", lines: { price: [500000], income: [99], secret: [7] } };
  try {
    assertEquals((await go(base, "https://evil.test")).error, "origin");
    for (const [x, e] of [[{ first_name: "123" }, "first_name"], [{ agent_name: "" }, "agent_name"], [{ agent_phone: "" }, "contact"], [{ agent_phone: "303" }, "bad_phone"], [{ agent_phone: "", agent_email: "a@b" }, "bad_email"], [{ lines: { secret: [1] } }, "bad"], [{ audience: "x" }, "bad"]] as const) assertEquals((await go({ ...base, ...x })).error, e);
    gate = "ip"; assertEquals((await go(base)).status, 429); gate = "ok"; assertEquals(rows.length, 0);
    const a = await go(base); assert(a.ok); assertEquals(rows[0].lines, { price: [500000], income: [99] }); assertEquals([rows[0].first_name, rows[0].agent_phone], ["Sam script", "(303) 555-0142"]);
    let o = await go({ action: "open", token: a.token, own: true }); assertEquals(rows[0].first_opened_at, null); assertEquals(Object.keys(o).sort(), ["asked", "at", "aud", "from", "kind", "lines", "status"]); // no agent contact, no stop key
    o = await go({ action: "open", token: a.token }); assert(rows[0].first_opened_at); assertEquals(o.lines.price, [500000]);
    assert((await go({ action: "page", token: a.token })).ok && rows[0].page_asked_at); assert((await go({ action: "open", token: a.token })).asked);
    await go({ action: "stop", token: a.token, stop: crypto.randomUUID() }); assert((await go({ action: "open", token: a.token })).kind, "a wrong key doesn't stop it");
    await go({ action: "stop", token: a.token, stop: a.stop }); assertEquals((await go({ action: "open", token: a.token })).error, "gone"); assertEquals(rows[0].lines, {}); assertEquals(rows[0].agent_name, "Jenna Ross");
    const c = await go({ ...base, kind: "giftkids", audience: "child", lines: { gift: [100000] } }); assertEquals(rows[1].agent_name, undefined, "the family version never keeps a contact"); assertEquals((await go({ action: "page", token: c.token })).error, "bad");
    rows[1].expires_at = new Date(Date.now() - 1000).toISOString(); assertEquals((await go({ action: "open", token: c.token })).error, "gone");
    const d = await go({ ...base, audience: "other" }); assertEquals(rows.length, 2, "an expired family page is deleted"); await go({ action: "stop", token: d.token, stop: d.stop }); assertEquals(rows.length, 1);
  } finally { globalThis.fetch = real; }
});
