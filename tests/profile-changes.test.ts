// Run: DRAFT_READER_TEST=1 deno test --allow-env --allow-net tests/profile-changes.test.ts
// The chat AI writes only what changed; the server keeps everything else (David 2026-12-09, speed).
import { assertEquals } from "jsr:@std/assert@1";
import { mergeProfile } from "../supabase/functions/draft-reader/index.ts";

Deno.test("first turn fills every field with its blank value", () => {
  const p = mergeProfile({}, []);
  assertEquals([p.first_name, p.price, p.veteran, p.credit, p.debts_known, p.product_tags, p.good_to_know], ["", 0, -1, "unknown", false, [], []]);
});
Deno.test("changes are typed and the rest is kept", () => {
  const known = { first_name: "(known)", state: "CO", price: 450000, good_to_know: ["Mentioned: new job"], product_check: "may_fit", lo_summary: "x" };
  const p = mergeProfile(known, [{ field: "credit", value: "680_739" }, { field: "down_payment", value: "$90,000" }, { field: "veteran", value: "1" },
    { field: "debts_known", value: "true" }, { field: "product_tags", value: "dscr, str, nope" }, { field: "good_to_know", value: "Mentioned: buying with mom" },
    { field: "savings", value: "40k" }, { field: "credit", value: "not a code" }, { field: "bogus", value: "1" }]);
  assertEquals([p.first_name, p.state, p.price, p.credit, p.down_payment, p.veteran, p.debts_known, p.savings], ["(known)", "CO", 450000, "680_739", 90000, 1, true, 40000]);
  assertEquals(p.product_tags, ["dscr", "str"]);
  assertEquals(p.good_to_know, ["Mentioned: new job", "Mentioned: buying with mom"]);
  assertEquals([p.product_check, p.lo_summary, p.bogus], ["may_fit", "x", undefined]);
});
