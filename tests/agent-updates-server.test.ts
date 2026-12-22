// Run: DRAFT_READER_TEST=1 deno test --no-check --allow-env tests/agent-updates-server.test.ts
// Buyer's agent updates + address lookup (David 2026-12-21): what the agent is told, and never told; RentCast results cleaned.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { agentOf, agentNews, agentEmail, homeKeyOf, fromRentcast, fromRentcastValue, cleanHome } from "../supabase/functions/draft-reader/index.ts";

Deno.test("agent card: hidden or nameless agents get nothing", () => {
  assertEquals(agentOf({ agent: { name: "Jenna Ruiz", show: false } }), null);
  assertEquals(agentOf({ agent: { email: "x@y.com" } }), null);
  const a = agentOf({ data: { agent: { name: " Jenna  Ruiz ", email: "Jenna@FrontRange.com", broker: "Front Range Realty" } } })!;
  assertEquals(a.first, "Jenna"); assertEquals(a.email, "jenna@frontrange.com");
  assertEquals(agentOf({ agent: { name: "Jo", email: "not an email" } })!.email, "");
});
Deno.test("home key ignores price cuts and street-type spelling noise", () => {
  assertEquals(homeKeyOf({ address: "1190 Willow Ln, Erie, CO", price: 510000 }), homeKeyOf({ address: "1190  willow ln.", price: 499000 }));
  assertEquals(homeKeyOf({ address: "", price: 450000 }), "p:450000");
});
Deno.test("news: new homes, pins and pre-approvals once each; seen homes skipped", () => {
  const homes = [cleanHome({ address: "1190 Willow Ln, Erie, CO", price: 510000, new_build: true }), cleanHome({ address: "77 Ridge View Dr", price: 499000, pinned: true }), cleanHome({ address: "5 Elm St", price: 450000 })];
  const k = homes.map(homeKeyOf);
  let n = agentNews({ homes, agent_sent: {}, agent_seen: [k[2]], agent_pre: [] });
  assertEquals(n.length, 2);
  assertEquals(n[0].what, ["added a new build"]); assertEquals(n[1].what, ["added this home", "pinned it as a favorite"]);
  n = agentNews({ homes, agent_sent: { [k[0]]: { pinned: false, pre: false }, [k[1]]: { pinned: true, pre: false } }, agent_seen: [k[2]], agent_pre: [k[0]] });
  assertEquals(n.length, 1); assertEquals(n[0].what, ["asked Stephanie to get pre-approved for it"]);
});
Deno.test("agent email: home facts and the new-build nudge, never money for the loan", () => {
  const h = cleanHome({ address: "1190 Willow Ln, Erie, CO", price: 510000, beds: 4, baths: 2.5, new_build: true, pay: 3304, cash: 111810, taxes: 4000, credit: 10000 });
  const m = agentEmail({ first: "Jenna" }, "John Jones", [{ h, key: homeKeyOf(h), what: ["added a new build"] }], "https://compare.thatmortgagecouple.com/agent.html?k=x");
  assertEquals(m.subject, "John added a new build: 1190 Willow Ln");
  assert(m.text.includes("$510,000") && m.text.includes("register"), m.text);
  for (const t of [m.text, m.html]) { assert(!/\$3,304|\$111,810|\$4,000|\$10,000|payment|cash to close/i.test(t), "no loan numbers: " + t); assert(/Equal Housing Lender/.test(t) && /NMLS #243972/.test(t)); }
});
Deno.test("RentCast: latest tax year, HOA, new build; a new build's lot-only tax bill is dropped", () => {
  const x = fromRentcast({ price: 485000, formattedAddress: "4821 Aspen Ct, Denver, CO 80220", hoa: { fee: 45 }, bedrooms: 3, bathrooms: 2, listingType: "Standard" },
    { propertyTaxes: { "2024": { total: 3010 }, "2025": { total: 3120 } } }, "4821 aspen ct denver");
  assertEquals([x.price, x.taxes, x.tax_year, x.hoa, x.new_build], [485000, 3120, "2025", 45, false]);
  const nb = fromRentcast({ price: 600000, listingType: "New Construction", builder: { development: "Erie Highlands" } }, { propertyTaxes: { "2025": { total: 600 } } }, "1 New Rd");
  assertEquals([nb.new_build, nb.taxes, nb.lot_only_tax, nb.builder], [true, 0, true, "Erie Highlands"]);
  const off = fromRentcast(null, { formattedAddress: "9 Off Market Rd", propertyTaxes: { "2025": { total: 2500 } } }, "9 off market");
  assertEquals([off.listed, off.price, off.taxes], [false, 0, 2500]);
});
Deno.test("home value: estimate, range and last sale; junk and empty answers give 0", () => {
  const v = fromRentcastValue({ price: 612345.6, priceRangeLow: 570000, priceRangeHigh: 655000, comparables: [{}, {}], subjectProperty: { lastSalePrice: 590000, lastSaleDate: "2026-04-02T00:00:00.000Z", propertyType: "Single Family", squareFootage: 2100 } });
  assertEquals([v.value, v.low, v.high, v.last_sale_price, v.last_sale_date, v.comps], [612346, 570000, 655000, 590000, "2026-04-02", 2]);
  assertEquals(fromRentcastValue(null).value, 0);
  assertEquals(fromRentcastValue({ price: 5, subjectProperty: { lastSalePrice: 10 } }).last_sale_price, 0);
});
