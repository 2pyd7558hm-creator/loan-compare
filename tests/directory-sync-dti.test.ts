// Run: deno test tests/directory-sync-dti.test.ts
// The Investor Directory's max DTI fields (2026-12-07) survive the trim: max_dti, dti_std, dti_type in programs, dti_notes in staff_details.
import { assertEquals } from "jsr:@std/assert@1";
import { dtiFields, trimDirectory } from "../supabase/functions/directory-sync/index.ts";

Deno.test("keeps DTI numbers and type, drops empties", () => {
  assertEquals(dtiFields({ max_dti: 55, dti_std: 50, dti_type: "limit" }), { max_dti: 55, dti_std: 50, dti_type: "limit" });
  assertEquals(dtiFields({ max_dti: "50%", dti_std: "", dti_type: "Limit" }), { max_dti: 50, dti_type: "limit" });
  assertEquals(dtiFields({ max_dti: null, dti_std: 41, dti_type: "no set max" }), { dti_std: 41, dti_type: "no set max" });
  assertEquals(dtiFields({ max_dti: 0, dti_type: "" }), {});
  assertEquals(dtiFields({ dti_type: "not used" }), { dti_type: "not used" });
  assertEquals(dtiFields({ dti_type: "something else" }), {});
});
Deno.test("trim carries DTI into programs and dti_notes into staff_details", () => {
  const t = trimDirectory({ programs: [
    { lender: "A", program: "Conv", status: "verified", max_dti: 50, dti_std: 45, dti_type: "limit", dti_notes: "Over 45% needs 6 months reserves.", captured: "2026-12-07" },
    { lender: "B", program: "DSCR", status: "verified", max_dti: null, dti_std: null, dti_type: "not used", dti_notes: "", captured: "2026-12-07" },
  ] }, "2026-12-07");
  assertEquals(t.programs[0].max_dti, 50);
  assertEquals(t.programs[0].dti_std, 45);
  assertEquals(t.programs[0].dti_type, "limit");
  assertEquals(t.programs[1].dti_type, "not used");
  assertEquals(t.programs[1].max_dti, undefined);
  assertEquals(t.staff_details["a|conv"].dti_notes, "Over 45% needs 6 months reserves.");
  assertEquals(t.staff_details["b|dscr"]?.dti_notes, undefined);
});
