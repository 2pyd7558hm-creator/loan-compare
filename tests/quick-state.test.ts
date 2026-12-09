// Run: DRAFT_READER_TEST=1 deno test --allow-env --allow-net tests/quick-state.test.ts
// A short answer naming the property state is read on the page's first call (David 2026-12-09: "Colorado" should be quick).
import { assertEquals } from "jsr:@std/assert@1";
import { quickState } from "../supabase/functions/draft-reader/index.ts";

Deno.test("short answers that name a state", () => {
  for (const [t, c] of [["Colorado", "CO"], ["colorado.", "CO"], ["TX", "TX"], ["We're buying in New Mexico", "NM"], ["west virginia", "WV"],
    ["Probably Kansas", "KS"], ["Arkansas!", "AR"], ["in CO", "CO"], ["Washington", "WA"]]) assertEquals(quickState(t), c, t);
});
Deno.test("words that only look like states", () => {
  for (const t of ["ok", "OK", "in", "me", "Hi", "yes", "no", "Buy a home", "620 to 679", "David", "I live in Colorado but I want to buy a rental somewhere else soon"]) assertEquals(quickState(t), "", t);
});
