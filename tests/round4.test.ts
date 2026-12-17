// Run: DRAFT_READER_TEST=1 deno test --allow-env --allow-net tests/round4.test.ts
// Round 4 (David 2026-12-16): the server does the equity math, and the chat never re-asks a question they skipped.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { equityFigures, equityMathSlips, fillEquity, reAskSkipped } from "../supabase/functions/draft-reader/index.ts";

const p = { home_value: 695000, current_balance: 305000 };
Deno.test("equity figures: 90% line and 80% cash-out, minus what they owe", () => {
  const f = equityFigures(p)!;
  assertEquals(f.heloc, 321000);
  assertEquals(f.cashout, 251000);
});
Deno.test("a wrong equity figure is caught, the right ones pass", () => {
  assertEquals(equityMathSlips("A home equity line could go up to about $321,000 total, so roughly $16,000 in new cash.", p, "worth 695k, owe 305k"), [321000, 16000].filter((n) => n === 16000));
  assertEquals(equityMathSlips("A home equity line could give you up to about $321,000 in cash.", p, ""), []);
  assertEquals(equityMathSlips("Your home equity is about $390,000.", p, ""), []);
  assertEquals(equityMathSlips("You could take out about $450,000 in cash.", p, ""), [450000]);
});
Deno.test("placeholders are filled, or dropped when the numbers aren't known", () => {
  assertEquals(fillEquity("A home equity line could give up to about {equity_heloc}. Want Stephanie to call?", p), "A home equity line could give up to about $321,000. Want Stephanie to call?");
  assertEquals(fillEquity("Up to about {equity_heloc}. Want Stephanie to call?", {}), "Want Stephanie to call?");
});
Deno.test("re-asking a skipped question is caught", () => {
  const hist = [{ who: "u", text: "I want to buy my first home, around $350,000 in Aurora" }, { who: "a", text: "Great. Roughly what is your yearly household income before taxes?" }];
  assertEquals(reAskSkipped("Here are your options... Roughly what's your household's yearly income before taxes?", hist, "What are our options?"), "income");
  assertEquals(reAskSkipped("Thanks! Roughly what's your credit score range?", hist, "About 85k"), "");
  assert(reAskSkipped("Got it. About how much do you make a year?", hist, "not sure") === "income");
});
Deno.test("saved real chats never keep contact details", async () => {
  const { scrubContact } = await import("../supabase/functions/draft-reader/index.ts");
  assertEquals(scrubContact("call me at (720) 555-0134 or a@b.com, ssn 123-45-6789"), "call me at [phone] or [email], ssn [removed]");
  assertEquals(scrubContact("about 85k a year, 680 score"), "about 85k a year, 680 score");
});
