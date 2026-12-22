// Run: DRAFT_READER_TEST=1 deno test --no-check --allow-env tests/partner-email-server.test.ts
import { assert } from "jsr:@std/assert@1";
import { partnerEmail } from "../supabase/functions/draft-reader/index.ts";

Deno.test("partner note: first name and tool only", () => {
  const m = partnerEmail({ name: "Jenna Ross", email: "j@x.com" }, "Sam", "Affordability");
  assert(m.subject === "Sam from your page asked Stephanie to reach out");
  assert(m.text.startsWith("Hi Jenna,"));
  assert(/Affordability tool/.test(m.text));
  assert(/NMLS #243972/.test(m.text) && /Equal Housing Lender/.test(m.text));
  assert(!/\$|\d{3}-\d{3}|@/.test(m.text), "no money, phone numbers or emails");
});
Deno.test("partner note: no first name given", () => {
  const m = partnerEmail({ name: "Jenna Ross" }, "", "");
  assert(m.subject.startsWith("A buyer from your page"));
});
