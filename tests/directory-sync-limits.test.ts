// Run: deno test tests/directory-sync-limits.test.ts
// The receiver saves conforming_loan_limits like approved_states: new when valid, otherwise the saved copy is kept.
import { assertEquals } from "jsr:@std/assert@1";
import { cleanLoanLimits, handle } from "../supabase/functions/directory-sync/index.ts";

const U = (a: number, b: number, c: number, d: number) => ({ "1": a, "2": b, "3": c, "4": d });
const LIMITS = {
  baseline: U(855400, 1095250, 1323900, 1645350),
  ceiling_most_high_cost: U(1283100, 1642875, 1985850, 2468025),
  highest: U(1299500, 1663600, 2010950, 2499100),
  high_cost: [
    { state: "CO", county: "Denver County", fips: "08031", area: "Denver-Aurora", licensed: true, limits: U(862500, 1104150, 1334700, 1658700) },
    { state: "HI", county: "Maui County", fips: "15009", area: "Kahului", licensed: true, limits: U(1299500, 1663600, 2010950, 2499100) },
  ],
};
const prog = (i: number) => ({ lender: "L" + i, program: "P" + i, tags: [], min_fico: 620, max_ltv: 80, max_cltv: 80, ltv_at_min_fico: 80, min_loan: 0,
  max_loan: 1000000, occupancy: [], docs: "", credit_seasoning: "", min_dscr: null, states: [], notes: "", source_url: "", captured: "2026-12-07", status: "agency", top30: false });
async function send(body: unknown, saved: unknown = null) {
  const bytes = new TextEncoder().encode(JSON.stringify(body));
  const sha = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))).map((x) => x.toString(16).padStart(2, "0")).join("");
  let stored: any = null;
  const res = await handle(new Request("https://x/", { method: "POST", body: bytes, headers: { authorization: "Bearer t", "x-programs-sha256": sha } }),
    "t", async (d) => { stored = d; }, async () => null, async () => saved);
  return { res: await res.json(), stored };
}
const programs = Array.from({ length: 120 }, (_, i) => prog(i));

Deno.test("saves conforming_loan_limits from a send", async () => {
  const { res, stored } = await send({ tags: {}, programs, conforming_loan_limits: LIMITS });
  assertEquals(res.conforming_loan_limits, 2);
  assertEquals(stored.conforming_loan_limits.baseline["1"], 855400);
  assertEquals(stored.conforming_loan_limits.high_cost[0].limits["2"], 1104150);
});
Deno.test("a send without the key keeps the saved limits", async () => {
  const { res, stored } = await send({ tags: {}, programs }, LIMITS);
  assertEquals(res.conforming_loan_limits, "kept previous");
  assertEquals(stored.conforming_loan_limits.high_cost.length, 2);
});
Deno.test("a broken key keeps the saved limits", async () => {
  const bad = { ...LIMITS, baseline: U(855400, 800000, 1323900, 1645350) };
  const { res, stored } = await send({ tags: {}, programs, conforming_loan_limits: bad }, LIMITS);
  assertEquals(res.conforming_loan_limits, "rejected, kept previous");
  assertEquals(stored.conforming_loan_limits.baseline["2"], 1095250);
});
Deno.test("nothing saved and nothing sent", async () => {
  const { res, stored } = await send({ tags: {}, programs });
  assertEquals(res.conforming_loan_limits, "none yet");
  assertEquals(stored.conforming_loan_limits, undefined);
});
Deno.test("cleanLoanLimits accepts dollar strings and arrays", () => {
  const c = cleanLoanLimits({ ...LIMITS, baseline: ["$855,400", "$1,095,250", "$1,323,900", "$1,645,350"] });
  assertEquals(c?.baseline["1"], 855400);
  assertEquals(cleanLoanLimits({ ...LIMITS, high_cost: [{ state: "CO", county: "X", limits: U(500000, 1, 2, 3) }] }), null);
});
