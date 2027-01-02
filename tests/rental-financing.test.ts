// Run: DRAFT_READER_TEST=1 deno test --no-check --allow-env tests/rental-financing.test.ts
// A rental or second home only gets the financing our program list shows for it (David 2027-01-02). Made-up programs.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { capabilitiesText, equityFigures, financingBy, financingSlips, otherUse } from "../supabase/functions/draft-reader/index.ts";
const P = (tags: string[], max_ltv: number, occupancy: string, occ_caps?: Record<string, number>, program = "P") => ({ lender: "L", program, tags, status: "verified", min_fico: 620, max_ltv, max_loan: 1000000, occupancy, ...(occ_caps ? { occ_caps } : {}) });
const ALL = "Primary, Second, Investment";
const LIST = [P(["reno"], 100, "Primary"), P(["reno"], 97, ALL, { Second: 90, Investment: 85 }), P(["dscr"], 80, "Investment"), P(["itin"], 95, ALL), P([], 100, "Primary", undefined, "Physician")];
const line = (w: string) => capabilitiesText(LIST).split("\n").find((l) => l.includes(w)) || "";
Deno.test("the program summary splits financing by use", () => {
  assert(line("renovation").includes("up to 100% financing on a home they'll live in, up to 90% on a second home, up to 85% on a rental"), line("renovation"));
  assert(line("DSCR").includes(": up to 80% financing on a rental"), line("DSCR"));
  assert(line("ITIN").includes("95% financing on a home they'll live in, no financing figure for a rental"), "a program-wide maximum is not a rental figure: " + line("ITIN"));
  assert(line("physician").includes("no financing figure for a rental"));
  assertEquals(financingBy(LIST, "Investment"), 85);
});
const rental = { occupancy: "investment", product_tags: ["reno"] };
Deno.test("the line David's chat gave is caught", () => {
  const t = "Our renovation loans offer up to 100% financing. Rules for a rental you won't live in are stricter. What would it rent for?";
  assertEquals(financingSlips(t, rental, LIST), ["Our renovation loans offer up to 100% financing."]);
  assertEquals(financingSlips(t, { occupancy: "primary", product_tags: ["reno"] }, LIST), []);
  assertEquals(financingSlips("Up to 85% financing is possible on a rental.", rental, LIST), []);
  assertEquals(financingSlips("Up to 85% financing is possible.", { goal: "investment", product_tags: ["dscr"] }, LIST).length, 1);
  assertEquals(financingSlips("You can put 3.5% down.", rental, LIST).length, 1);
  assertEquals(financingSlips("Plan on 20% down. Renovation loans go to 100% financing only on a home you'll live in.", rental, LIST), []);
  assertEquals(financingSlips("There's no down payment.", rental, LIST).length, 1);
});
Deno.test("which home, and equity on a rental", () => {
  assertEquals([otherUse({ occupancy: "investment" }), otherUse({ occupancy: "second_home" }), otherUse({ goal: "investment" }), otherUse({ occupancy: "primary", goal: "investment" }), otherUse({})], ["Investment", "Second", "Investment", "", ""]);
  assertEquals(equityFigures({ goal: "heloc", occupancy: "investment", home_value: 500000, current_balance: 200000 }), null);
  assertEquals(equityFigures({ goal: "heloc", home_value: 500000, current_balance: 200000 })?.heloc, 250000);
});
