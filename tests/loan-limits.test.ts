// Run: DRAFT_READER_TEST=1 deno test --no-check --allow-env tests/loan-limits.test.ts
// The chat's LOAN LIMITS block: built-in 2027 figures until a send carries conforming_loan_limits, then the synced ones.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { limitsFromSync, loanLimitsText } from "../supabase/functions/draft-reader/index.ts";

Deno.test("built-in 2027 figures", () => {
  const t = loanLimitsText(null);
  assert(t.includes("1 unit $855,400, 2 units $1,095,250, 3 units $1,323,900, 4 units $1,645,350"));
  assert(t.includes("Adams, Arapahoe, Broomfield, Clear Creek, Denver, Douglas, Elbert, Gilpin, Jefferson, Park $862,500"));
  assert(t.includes("Eagle, Lake, Summit $1,283,100"));
  assert(t.includes("$556,010"));
  assert(!/832,750/.test(t));
});
Deno.test("synced limits win, only licensed counties listed", () => {
  const U = (a: number, b: number, c: number, d: number) => ({ "1": a, "2": b, "3": c, "4": d });
  const t = loanLimitsText({ baseline: U(900000, 1100000, 1400000, 1700000), ceiling_most_high_cost: U(1350000, 1700000, 2100000, 2600000),
    high_cost: [{ state: "CO", county: "Denver County", licensed: true, limits: U(910000, 1110000, 1410000, 1710000) },
      { state: "NY", county: "Kings County", licensed: false, limits: U(1350000, 1700000, 2100000, 2600000) }] });
  assert(t.includes("1 unit $900,000"));
  assert(t.includes("CO: Denver $910,000"));
  assert(!t.includes("Kings"));
});
Deno.test("broken sync falls back", () => {
  assertEquals(limitsFromSync({ baseline: { "1": 5 } }), null);
  assert(loanLimitsText({ baseline: { "1": 5 } }).includes("$855,400"));
});
Deno.test("Colorado 2-4 unit figures", () => {
  assert(loanLimitsText(null).includes("Park: 2 units $1,104,150, 3 units $1,334,700, 4 units $1,658,700"));
});
