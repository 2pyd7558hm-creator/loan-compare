// Run: DRAFT_READER_TEST=1 deno test --no-check --allow-env tests/not-yet.test.ts
// New agency changes aren't a yes yet: the marked part of a lender note is kept apart from the standing rule. Made-up notes only.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { lenderCards, splitNotYet } from "../supabase/functions/lender-ask/index.ts";
import { PLAN_SYSTEM } from "../supabase/functions/draft-reader/index.ts";

const NEW = 'NEW CHANGE, NOT A YES YET (no lender confirmed): one year could be enough. Lenders may adopt it now. Say: "This is a recent change. Let Stephanie check which lender can do it for you."';
Deno.test("the marked part comes out; the rule before and after it stays", () => {
  const s = splitNotYet(`Two years of returns. ${NEW} DTI up to 50%. ${NEW.replace("one year", "a buyout")} Floor 620.`);
  assertEquals(s.text, "Two years of returns. DTI up to 50%. Floor 620.");
  assertEquals(s.notYet.length, 2);
});
Deno.test("a cut-off or back-to-back label never leaks into the rule", () => {
  assertEquals(splitNotYet(`Two years. ${NEW.slice(0, 90)}`).text, "Two years.");
  assertEquals(splitNotYet(`Two years. ${NEW.slice(0, 90)} ${NEW} End.`).text, "Two years. End.");
});
Deno.test("notes without the label are unchanged", () => assertEquals(splitNotYet("Two  years.\nOK"), { text: "Two  years.\nOK", notYet: [] }));
Deno.test("Ask the AEs cards carry the change separately", () => {
  const c = lenderCards(["lender a|conv"], ["lender a|conv"], [{ lender: "Lender A", program: "Conv" }], { "lender a|conv": { notes: `Two years. ${NEW} Floor 620.`, docs: ["W-2", "returns"] } });
  assertEquals(c[0].programs[0].notes, "Two years. Floor 620.");
  assertEquals(c[0].programs[0].docs, "W-2, returns");
  assert(/NOT A YES YET/.test(c[0].programs[0].new_change_not_a_yes_yet[0]));
});
Deno.test("the client-link AI knows the rule", () => assert(/April 25, 2027/.test(PLAN_SYSTEM) && /isn't a yes yet/.test(PLAN_SYSTEM)));
