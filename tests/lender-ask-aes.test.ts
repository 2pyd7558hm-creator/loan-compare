// Run: deno test --no-check tests/lender-ask-aes.test.ts
// Ask the AEs helpers in lender-ask (2026-12-10). Made-up lenders and names only.
import { assertEquals } from "jsr:@std/assert@1";
import { lenderCards, privacyFlags, scrub } from "../supabase/functions/lender-ask/index.ts";

Deno.test("scrub takes the client's name out, whole words only", () => {
  assertEquals(scrub("Maria Lopez has varied hours; Mariana Bank is fine", ["Maria Lopez"]), "the client has varied hours; Mariana Bank is fine");
  assertEquals(scrub("Ann and Bo", ["Bo"]), "Ann and Bo"); // under 3 letters stays (too likely to hit normal words)
  assertEquals(scrub("José's file", ["José"]), "the client's file");
});
Deno.test("privacy flags", () => {
  assertEquals(privacyFlags("- 700 score\n- $400,000 loan"), []);
  assertEquals(privacyFlags("call 303-555-1212 or a@b.com"), ["an email address", "a phone number"]);
  assertEquals(privacyFlags("lives at 1234 Main Street"), ["a street address"]);
});
Deno.test("lender cards group matched programs by lender, skip agency guidelines", () => {
  const programs = [{ lender: "Acme", program: "Bank Stmt", min_fico: 660 }, { lender: "Acme", program: "DSCR" }, { lender: "Agency guidelines", program: "FHA" }, { lender: "Bolt", program: "Full Doc" }];
  const keys = ["acme|bank stmt", "agency guidelines|fha", "bolt|full doc", "acme|dscr"];
  const c = lenderCards(keys, ["acme|bank stmt"], programs, { "acme|bank stmt": { docs: ["12 mo", "24 mo"] } });
  assertEquals(c.map((x) => x.lender), ["Acme", "Bolt"]);
  assertEquals(c[0].programs.length, 2);
  assertEquals(c[0].programs[0].fit, true);
  assertEquals(c[0].programs[0].docs, "12 mo, 24 mo");
});
