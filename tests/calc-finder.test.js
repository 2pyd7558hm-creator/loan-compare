// Run: node tests/calc-finder.test.js   (free: no AI, no network)
// What visitors might type in the corner chat, and the calculator we'd pull up. "ai" = not a calculator request, the AI answers.
const fs = require("fs"), path = require("path");
const { find, LIST, GROUPS, BY } = require("../calc-finder.js");
const T = [
  ["how much house can I afford", "how-much-can-i-afford"], ["can we afford a 450k home?", "how-much-can-i-afford"], ["I want to buy a house", "how-much-can-i-afford"], ["what would my payment be on a 400k house", "how-much-can-i-afford"], ["mortgage calculator", "how-much-can-i-afford"],
  ["should I keep renting or buy", "rent-vs-buy"], ["I'm tired of renting", "rent-vs-buy"], ["is it better to rent or buy", "rent-vs-buy"],
  ["should I wait for rates to drop", "cost-of-waiting"], ["should we buy now or wait until spring", "cost-of-waiting"], ["is now a good time to buy", "cost-of-waiting"],
  ["how much money do I need to buy a house", "cash-to-close"], ["how much are closing costs", "cash-to-close"], ["what will I need to bring to closing?", "cash-to-close"], ["do I have enough saved", "cash-to-close"],
  ["I have two loan offers and don't know which is better", "compare-loan-offers"], ["compare quotes from lenders", "compare-loan-offers"], ["15 year or 30 year", "compare-loan-offers"],
  ["we're deciding between two houses", "compare-homes"], ["compare homes", "compare-homes"],
  ["should I pay points", "should-i-pay-points"], ["is buying down my rate worth it", "should-i-pay-points"],
  ["2-1 buydown", "temporary-buydown"], ["lower my payment the first few years", "temporary-buydown"],
  ["ARM or fixed?", "arm-vs-fixed"], ["should I get an adjustable rate", "arm-vs-fixed"],
  ["should I pay cash or get a mortgage", "cash-vs-financing"], ["pay cash for a house", "cash-vs-financing"],
  ["what does $2500 a month buy", "buying-power"], ["what if rates go up", "buying-power"], ["buying power", "buying-power"],
  ["how much can I buy with my BAH", "military-housing-allowance"],
  ["I want to use my equity", "heloc-vs-cash-out"], ["heloc or refinance", "heloc-vs-cash-out"], ["get cash out of my house", "heloc-vs-cash-out"], ["heloc", "heloc-vs-cash-out"],
  ["I want to remodel my kitchen", "renovation-keep-or-replace"], ["how do I pay for a new roof", "renovation-keep-or-replace"], ["finish the basement", "renovation-keep-or-replace"],
  ["pay off my credit cards", "debt-consolidation"], ["roll my car loan into my mortgage", "debt-consolidation"], ["consolidate debt", "debt-consolidation"],
  ["pay off my mortgage early", "pay-off-faster"], ["what if I pay extra each month", "pay-off-faster"], ["biweekly payments", "pay-off-faster"],
  ["how much equity will I have in 10 years", "home-equity-growth"], ["is a home a good investment", "home-equity-growth"],
  ["keep my house and rent it or sell", "keep-or-sell"], ["should I rent out my house", "keep-or-sell"],
  ["should I refinance", "when-to-refinance"], ["refinance", "when-to-refinance"], ["lower my mortgage payment", "when-to-refinance"],
  ["what if I invest the savings", "payment-savings"],
  ["I want to buy a rental property", "rental-income"], ["cash flow on a duplex", "rental-income"],
  ["will the rent cover the mortgage", "dscr"], ["dscr", "dscr"],
  // Questions: the AI answers these
  ["what is a heloc?", "ai"], ["how does a 2-1 buydown work", "ai"], ["what are points?", "ai"], ["what are rates today", "ai"], ["can I get a heloc with a 620 credit score", "ai"], ["do you do DSCR loans", "ai"],
  ["I'm self-employed, can I still buy?", "ai"], ["hello", "ai"], ["what's my house worth", "ai"], ["do you lend in Texas", "ai"], ["how long does it take to close", "ai"], ["are you a real person", "ai"], ["I went through a bankruptcy, can I buy a home", "ai"], ["what is an ARM", "ai"],
];
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log("FAIL", m); } };
for (const [t, want] of T) { const got = find(t); ok(want === "ai" ? !got.length : got[0] === want, `"${t}": wanted ${want}, got ${got.join(", ") || "ai"}`); }
// Every calculator can be reached by words, every tap answer opens a real one, and the wording makes no promises
for (const c of LIST) ok(T.some(([, w]) => w === c.s), `no test line for ${c.s}`);
const tapped = new Set();
for (const g of Object.values(GROUPS)) for (const [l, s] of g.picks) s.forEach((x) => { tapped.add(x); ok(BY[x], `${l}: no calculator ${x}`); });
for (const c of LIST) ok(!/%|\$\d|guarantee|lowest|often (lower|higher)|approved/i.test(c.t + c.d), `wording: ${c.s}`);
console.log(fail ? `${fail} failed` : `ok   all ${T.length} phrases, ${LIST.length} calculators`);
process.exit(fail ? 1 : 0);
