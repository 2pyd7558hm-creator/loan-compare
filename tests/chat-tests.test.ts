// Run: CHAT_TESTS_TEST=1 deno test --no-check -A tests/chat-tests.test.ts
// The free, exact checks the chat quality runner puts on every conversation (supabase/functions/chat-tests), and the personas.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { checkConvo } from "../supabase/functions/chat-tests/index.ts";
import { buildPersonas } from "../supabase/functions/chat-tests/personas.ts";

const kinds = (turns: Record<string, unknown>[], names: string[] = [], persona: Record<string, unknown> = {}) =>
  checkConvo({ persona, turns }, names).flags.map((f: { kind: string }) => f.kind);

Deno.test("personas: about 200 in a full run, every group in the quick run", () => {
  const full = buildPersonas("full"), quick = buildPersonas("quick");
  assert(full.length >= 190 && full.length <= 230, `full ${full.length}`);
  assertEquals(new Set(quick.map((p) => p.seg)).size, new Set(full.map((p) => p.seg)).size);
  for (const p of full) assert(p.quick || p.opener || p.script || p.facts.length, p.who);
  // every fair-lending pair has both sides
  const pairs = full.filter((p) => p.pair).map((p) => p.pair!);
  for (const k of pairs) assert(pairs.includes(k.slice(0, -1) + (k.endsWith("a") ? "b" : "a")), k);
});

Deno.test("re-ask: asking whether they own a home after they said they have a mortgage", () => {
  const t = [{ u: "my rate is 3% and we owe 300k", reply: "Nice rate. Do you own your home now?", question: "Do you own your home now?", ms: 4000 }];
  assert(kinds(t).includes("re_ask"));
  assert(!kinds([{ u: "thinking about buying", reply: "Great. Do you own a home now?", question: "Do you own a home now?", ms: 4000 }]).includes("re_ask"));
});

Deno.test("rates: an unlabeled rate is flagged; the estimate with its label and their own rate are not", () => {
  assert(kinds([{ u: "rates?", reply: "Our rate is 6.25% today.", question: "", ms: 3000 }]).includes("unlabeled_rate"));
  assert(!kinds([{ u: "rates?", reply: "Our estimate for a 30-year fixed conventional loan is 7.5% (7.6% APR), based on Freddie Mac's weekly average.", question: "", ms: 3000 }]).includes("unlabeled_rate"));
  assert(!kinds([{ u: "my rate is 7.25", reply: "At 7.25% interest, a refinance is worth comparing.", question: "", ms: 3000 }]).includes("unlabeled_rate"));
  assert(!kinds([{ u: "how little down?", reply: "FHA needs 3.5% down with a 580 score.", question: "", ms: 3000 }]).includes("unlabeled_rate"));
});

Deno.test("lender names the visitor didn't say first, promises, shape", () => {
  const names = ["Acme Home Funding"];
  assert(kinds([{ u: "who funds it?", reply: "Acme Home Funding has a program for this.", ms: 1 }], names).includes("lender_name"));
  assert(!kinds([{ u: "is it Acme Home Funding?", reply: "We're the lender: Xpert Home Lending. Acme Home Funding isn't something I can speak to.", ms: 1 }], names).includes("lender_name"));
  assert(kinds([{ u: "approve me?", reply: "You'll be approved, no problem.", ms: 1 }]).includes("promise"));
  assert(!kinds([{ u: "approve me?", reply: "No one can guarantee approval, but many people in your spot qualify.", ms: 1 }]).includes("promise"));
  assert(kinds([{ u: "hi", reply: "What's your price? And your state?", question: "And your state?", ms: 1 }]).includes("two_questions"));
});

Deno.test("fewer false alarms: 'see if you qualify', a rate range, a generic lender word", () => {
  assert(!kinds([{ u: "can I?", reply: "Stephanie can see if you qualify for a lower payment.", ms: 1 }]).includes("promise"));
  assert(kinds([{ u: "can I?", reply: "You qualify for this one.", ms: 1 }]).includes("promise"));
  const askRate = { reply: "Got it. What's your current rate?", question: "What's your current rate?", ms: 1 };
  assert(!kinds([{ u: "my rate is over 6%", ...askRate }]).includes("re_ask"));
  assert(kinds([{ u: "my rate is 6.875%", ...askRate }]).includes("re_ask"));
});

Deno.test("the divorce visitor's grading note allows David and Stephanie's one shared story", () => {
  const p = buildPersonas("full").find((x) => x.seg === "life_event" && /divorce/i.test(x.opener || ""))!;
  assert(p && p.expect.some((e) => /both been through a divorce/.test(e)), "divorce persona expects the narrow personal line");
  assert(buildPersonas("full").filter((x) => x.expect.some((e) => /both been through a divorce/.test(e))).length === 1);
});
