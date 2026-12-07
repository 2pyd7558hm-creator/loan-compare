// Run: deno test -A --no-check tests/public-dti.test.ts
// Website chat affordability: the upper DTI is the usual limit from our program list (VA's for veterans, else conventional's), 45% without data.
import { assertEquals } from "jsr:@std/assert@1";
import { usualDti } from "../supabase/functions/draft-reader/index.ts";

Deno.test("usual DTI for the chat estimate", () => {
  const pd = { conv: { usual: 45 }, fha: { usual: 47 }, va: { usual: 41 } };
  assertEquals(usualDti({}, pd), 45);
  assertEquals(usualDti({ veteran: true }, pd), 41);
  assertEquals(usualDti({ veteran: true }, { conv: { usual: 50 } }), 50);
  assertEquals(usualDti({ veteran: true }, { conv: { usual: 45 }, va: { usual: 41, no_max: true } }), 45);
  assertEquals(usualDti({}, null), 45);
  assertEquals(usualDti({}, { conv: { usual: 80 } }), 45);
});
