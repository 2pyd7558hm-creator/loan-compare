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

Deno.test("public DTI summary: usual limit per loan type, agency primary purchase programs only", async () => {
  const { publicDti } = await import("../supabase/functions/directory-sync/index.ts");
  const P = (program: string, o: Record<string, unknown>) => ({ lender: "X", program, status: "verified", tags: ["agency"], ...o });
  const out = publicDti([
    P("Conventional (agency guidelines)", { dti_type: "limit", max_dti: 50, dti_std: 45 }),
    P("Conventional conforming / high balance", { dti_type: "limit", max_dti: 50 }),
    P("Conventional (agency guidelines)", { dti_type: "limit", max_dti: 50, dti_std: 45 }),
    P("Conventional, investment, purchase", { dti_type: "limit", max_dti: 36 }),
    P("FHA standard", { dti_type: "limit", max_dti: 56.9, dti_std: 46.9 }),
    P("Blended Credit Score (FHA)", { dti_type: "limit", max_dti: 40 }),
    P("VA purchase", { dti_type: "no set max", dti_std: 41 }),
    { lender: "Y", program: "Bank statement", status: "verified", tags: ["bank_stmt"], dti_type: "limit", max_dti: 55 },
    { lender: "Z", program: "Prime Jumbo", status: "verified", tags: [], dti_type: "limit", max_dti: 45, dti_std: 43 },
    { lender: "Z", program: "Jumbo Select", status: "verified", tags: [], dti_type: "limit", max_dti: 49.99 },
    { lender: "Z", program: "Jumbo Elite", status: "verified", tags: [], dti_type: "limit", max_dti: 43 },
    { lender: "Q", program: "Non-QM Jumbo bank statement", status: "verified", tags: ["non_qm"], dti_type: "limit", max_dti: 55 },
    { lender: "Q", program: "Jumbo", status: "verified", tags: ["dscr"], dti_type: "not used" },
  ], "2026-12-07");
  assertEquals(out.jumbo, { usual: 45, programs: 3 });
  assertEquals(out.conv, { usual: 45, programs: 3 });
  assertEquals(out.fha, { usual: 57, programs: 1 });
  assertEquals(out.va, { usual: 50, programs: 1, no_max: true, benchmark: 41 });
  assertEquals(JSON.stringify(out).includes("X"), false);
  assertEquals(JSON.stringify(out).includes("Prime"), false);
});
