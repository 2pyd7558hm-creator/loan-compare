// Run: DRAFT_READER_TEST=1 deno test --allow-env --allow-net tests/state-availability.test.ts
// Program availability by property state (David 2026-12-07). Made-up programs using the same "states" / "notes" wording the
// Investor Directory sends; no real lender names.
import { assertEquals } from "jsr:@std/assert@1";
import { availabilityNote, capabilitiesText, excludedIn, matchPrograms, onlyStates, scenarioOf, stateAvailability } from "../supabase/functions/draft-reader/index.ts";

const P = (lender: string, program: string, tags: string[], extra: Record<string, unknown> = {}) => ({ lender, program, tags, status: "verified", min_fico: 660, max_ltv: 80, max_loan: 3000000, ...extra });
const programs = [
  P("Lender A", "DSCR", ["dscr", "str"], { states: "Not AK, ND, SD" }),
  P("Lender B", "Investor DSCR", ["dscr"], { states: "Not MA" }),
  P("Lender C", "Bridge 11-month", ["bridge"], { states: "Not CO, IL, MA, NY", notes: "Not available in Colorado." }),
  P("Lender D", "Reverse jumbo", ["reverse", "jumbo"], { notes: "Not available in Colorado: the guide lists California only." }),
  P("Lender E", "Home Equity 50(a)(6) cash-out", ["agency"], { states: "Texas only", status: "agency" }),
  P("Lender F", "HELOC", ["second"], { states: "Not HI or NY" }),
  P("Lender G", "Medical Professional (doctors, up to 100%)", ["jumbo"]),
  P("Lender H", "Bank Statement", ["bank_stmt"], { states: "Not HI or NY" }),
  P("Lender I", "Equity no score", ["no_income"], { states: "NOT AVAILABLE IN COLORADO. Also not in AK, HI, LA; not Puerto Rico, Baltimore MD." }),
];

Deno.test("only lists", () => {
  assertEquals(onlyStates("Texas only"), ["TX"]);
  assertEquals(onlyStates("Not available in Colorado: the guide lists California only."), ["CA"]);
  assertEquals(onlyStates("only available in Florida and Georgia").sort(), ["FL", "GA"]);
  assertEquals(onlyStates("P&L only, 12 months"), []);
  assertEquals(onlyStates("Not HI or NY"), []);
});

Deno.test("excludedIn", () => {
  assertEquals(excludedIn(programs[2], "CO"), true);
  assertEquals(excludedIn(programs[2], "TX"), false);
  assertEquals(excludedIn(programs[3], "CO"), true);
  assertEquals(excludedIn(programs[3], "TX"), true); // California only
  assertEquals(excludedIn(programs[3], "CA"), false);
  assertEquals(excludedIn(programs[4], "FL"), true);
  assertEquals(excludedIn(programs[4], "TX"), false);
  assertEquals(excludedIn(programs[8], "MD"), false); // only Baltimore MD, not all of Maryland
  assertEquals(excludedIn(programs[8], "CO"), true);
});

Deno.test("availability verdicts", () => {
  const co = stateAvailability(programs, ["bridge", "dscr", "doctor", "low_fico", "cannabis"], "CO");
  assertEquals(co.map((a) => [a.type, a.verdict]), [["bridge", "not_offered"], ["dscr", "offered"], ["doctor", "offered"], ["cannabis", "varies"]]);
  assertEquals(co[0].alternatives, ["a home equity line or second mortgage", "a cash-out refinance"]);
  const ny = stateAvailability(programs, ["second", "bank_stmt"], "NY");
  assertEquals(ny.map((a) => a.verdict), ["not_offered", "not_offered"]);
  assertEquals(ny[0].alternatives, ["a cash-out refinance"]);
  const none = stateAvailability(programs, ["dscr"], null);
  assertEquals(none[0].verdict, "no_state");
  assertEquals(availabilityNote(none, null).includes("don't mention availability yet"), true);
  const note = availabilityNote(co, "CO");
  assertEquals(note.includes("a bridge loan: not_offered for a home in Colorado"), true);
  assertEquals(/Lender/.test(note + availabilityNote(ny, "NY")), false);
  assertEquals(availabilityNote([], "CO"), "");
});

Deno.test("doctor loans: product check and capabilities", () => {
  const m = matchPrograms(programs, scenarioOf({ product_tags: ["doctor"], credit: "740_plus", state: "CO" }));
  assertEquals(m.fits.length + m.call.length, 1);
  const n = matchPrograms(programs, scenarioOf({ product_tags: ["jumbo"], credit: "740_plus", state: "CA" }));
  assertEquals(n.fits.concat(n.call).some((x) => /Medical/.test(x)), false);
  assertEquals(/physician \(doctor\) loan/.test(capabilitiesText(programs)), true);
});

Deno.test("product check skips programs not offered in the state", () => {
  const m = matchPrograms(programs, scenarioOf({ product_tags: ["bridge"], credit: "740_plus", state: "CO" }));
  assertEquals(m.fits.length + m.call.length, 0);
});

Deno.test("cannabis income: every occupancy, even when the program row says Primary (David 2026-12-14)", () => {
  const cann = [P("Lender J", "Cannabis Income", ["cannabis", "bank_stmt"], { occupancy: "Primary" }), P("Lender K", "Primary Only Bank Statement", ["bank_stmt"], { occupancy: "Primary" })];
  for (const occupancy of ["primary", "second_home", "investment"]) {
    const m = matchPrograms(cann, scenarioOf({ product_tags: ["cannabis"], occupancy, credit: "740_plus", state: "CO" }));
    assertEquals(m.fits.concat(m.call).some((x) => /Cannabis/.test(x)), true, occupancy);
  }
  // other programs still follow their occupancy
  const inv = matchPrograms(cann, scenarioOf({ product_tags: ["bank_stmt"], occupancy: "investment", credit: "740_plus", state: "CO" }));
  assertEquals(inv.fits.concat(inv.call).some((x) => /Primary Only/.test(x)), false);
  assertEquals(/cannabis[^\n]*second home or an investment property/i.test(capabilitiesText(cann)), true);
});
