// Run: DRAFT_READER_TEST=1 deno test --no-check --allow-env tests/rate-estimates.test.ts
// The chat's RATE ESTIMATES block: Freddie Mac's weekly average + margin from rates.json, rounded up to 1/8%, with an APR.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { estDisclosure, loadRates, ratesNote } from "../supabase/functions/draft-reader/index.ts";

const file = JSON.parse(Deno.readTextFileSync(new URL("../rates.json", import.meta.url)));
const today = new Date().toISOString().slice(0, 10);

Deno.test("estimates from rates.json", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (() => Promise.resolve(new Response(JSON.stringify({ ...file, pmms: { asof: today, y30: 7.21, y15: 6.5 } })))) as typeof fetch;
  try {
    const r = await loadRates();
    assert(r);
    const by = Object.fromEntries(r!.est.map((e) => [e.kind, e]));
    // David's pricing for the week of Dec 3, 2026 (780 score): these must come out exactly
    // VA and FHA reset to David's Dec 31 pricing (VA 6.99, FHA 6.875, no points)
    assertEquals(by.conv30.rate, 7.375); assertEquals(by.conv15.rate, 6.75); assertEquals(by.fha.rate, 6.875);
    assertEquals(by.va.rate, 7); assertEquals(by.jumbo.rate, 7.75); assertEquals(by.dscr.rate, 7.875);
    assertEquals(by.heloc.rate, 8.5); assertEquals(by.heloc.apr, 8.5);
    assert(by.fha.apr > by.fha.rate + 0.5, "FHA APR counts mortgage insurance");
    assert(by.dscr.apr > by.dscr.rate + 0.2, "DSCR APR counts 2 points");
    assert(by.dscr.assume.includes("2 points") && by.conv30.assume.includes("780+ credit, 25% down"));
    const t = ratesNote(r);
    assert(t.includes(`conv30: 30-year fixed conventional: 7.375% rate, ${by.conv30.apr}% APR`));
    assert(estDisclosure(r!).includes("Freddie Mac"));
    for (const e of r!.est) console.log(e.kind, e.rate, e.apr);
  } finally { globalThis.fetch = real; }
});
