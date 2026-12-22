// Run: deno test --no-check --allow-env tests/loan-check-note-server.test.ts
// The email Stephanie gets when someone asks for a check-in: what they asked, how to reach them, never a rate.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { note } from "../supabase/functions/loan-check-note/index.ts";

Deno.test("says what they asked for and how to reach them", () => {
  const m = note({ before: true, rates: true, closing: "2027-01-20" }, { first_name: "Pat Example\r\nBcc: x", phone: "3035550199", email: "" });
  assertEquals(m.subject, "Pat Example Bcc: x asked us to check in before closing Wednesday, January 20");
  assert(m.text.includes("They close Wednesday, January 20.") && m.text.includes("if rates drop") && m.text.includes("3035550199") && !m.text.includes("Email:") && !m.text.includes("%"));
});
Deno.test("no date, no name", () => {
  const m = note({ before: true, rates: false, closing: null }, {});
  assertEquals(m.subject, "Someone asked us to check in"); assert(m.text.includes("didn't give a closing date"));
});
