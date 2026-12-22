// Run: DRAFT_READER_TEST=1 deno test --no-check --allow-env tests/my-version-server.test.ts
// "My version" (David 2026-12-22): only prices, down payments and priorities are ever kept, and Stephanie's email lists them.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { cleanVersion, versionLines } from "../supabase/functions/draft-reader/index.ts";

const full = { on: true, price: 480000.4, was_price: 450000, matter: "pay", downs: [{ i: 0, name: "30 Yr Fixed", was: 10, pct: 15 }], opts: [{ name: "30 Yr Fixed", pay: 3105.2, cash: 80211 }], calcs: { ab12: { price: 500000, down: 0, title: "Rent vs buy" } } };
Deno.test("income, debts and anything else are dropped", () => {
  const v = cleanVersion({ ...full, income: 95000, debts: [1], calcs: { ab12: { ...full.calcs.ab12, income: 9, rent: 2400 }, "bad id!": { price: 500000 } } });
  assertEquals(Object.keys(v!).sort(), ["calcs", "downs", "matter", "on", "opts", "price", "was_price"]);
  assertEquals(v!.calcs, { ab12: { price: 500000, down: 0, title: "Rent vs buy" } });
  assertEquals(v!.price, 480000);
});
Deno.test("silly numbers don't get in, and an empty version is null", () => {
  assertEquals(cleanVersion({ price: 12, downs: [{ i: 0, was: 10, pct: 400 }, { i: 99, was: 1, pct: 1 }, null], matter: "constructor", calcs: { a: { price: "x" }, b: null } }), null);
  assertEquals(cleanVersion(null), null); assertEquals(cleanVersion("x"), null);
});
Deno.test("looking at Stephanie's plan is remembered", () => assertEquals(cleanVersion({ on: false })!.on, false));
Deno.test("Stephanie's email", () => {
  const t = versionLines(cleanVersion(full)).join("\n");
  assert(t.includes("Home price: $480,000 (your plan: $450,000)")); assert(t.includes("option A: 15% (your plan: 10%)"));
  assert(t.includes("about $3,105/mo, $80,211 to close")); assert(t.includes("Rent vs buy: $500,000, 0% down")); assert(t.includes("the lowest monthly payment"));
  assertEquals(versionLines(cleanVersion({ on: false })), []);
});
