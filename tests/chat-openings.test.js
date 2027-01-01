// Run: node tests/chat-openings.test.js
// The corner chat's opening for every page on the website: each choice has an instant answer, and the wording keeps to our rules.
const assert = require("assert"), fs = require("fs"), path = require("path");
const { OPENINGS, DEFAULT_OPENING, openingFor } = require("../chat-openings.js"), { cardFor, cardMessage } = require("../chat-cards.js"), { BY } = require("../calc-finder.js");
const chat = fs.readFileSync(path.join(__dirname, "../chat.html"), "utf8");
const starts = ["buy a home", "refinance", "tap my home's equity", "pay off debt", "keep or sell my home"]; starts.forEach((s) => assert(chat.includes(`  "${s}": {`), s));
// Which answer each choice must open (so a changed card pattern can't quietly send a choice to the wrong answer)
const want = { heloc: "equity-amount heloc-vs-cashout heloc-payment heloc-offer", "rental-equity": "rental-equity dscr", debt: "consolidate heloc-vs-cashout", refinance: "refinance heloc-vs-cashout", pmi: "drop-pmi how-much-down va",
  overpaying: "look-at-offers heloc-offer", past: "refinance buy-before-sell", behind: "behind letter", "keep-house": "buyout keep-alone", reverse: "reverse reverse-own reverse-buy", renovate: "renovation equity-amount", build: "construction cash-needed",
  manufactured: "manufactured dpa", condo: "condo how-much-down", va: "va-who va-zero va-rate fha-or-va", fha: "fha low-score loan-limit-fha fha-or-va", conventional: "conventional how-much-down loan-limit-conv fixed-or-arm", usda: "usda cash-needed",
  jumbo: "jumbo loan-limit-conv fixed-or-arm", limits: "loan-limit-conv loan-limit-fha jumbo", "rate-type": "fixed-or-arm arm-adjust", "interest-only": "interest-only lower-payment", buydown: "buydown seller-buydown temp-or-perm", "down-help": "chfa-metro cash-needed first-home",
  credit: "low-score credit dpa", "self-employed": "self-employed bank-stmt pnl asset", income: "asset no-income bank-stmt", cannabis: "cannabis self-employed", doctor: "doctor how-much-down", "attorney-pilot": "attorney-pilot how-much-down", itin: "itin cash-needed",
  dscr: "dscr dscr-credit dscr-or-conv", "short-term": "str investor-down", flip: "fix-flip investor-down dscr", 1031: "1031", "house-hack": "house-hack dpa", "second-home": "second-home investor", "first-home": "first-home dpa", "move-up": "buy-before-sell",
  together: "together cash-needed", afford: "afford cash-needed", closing: "seller-costs lower-cash-to-close", "pre-approval": "preapproval cash-needed", city: "dpa", colorado: "dpa", agents: "" };
for (const o of OPENINGS) {
  const got = [];
  for (const [label, to] of o.picks) {
    assert(label.length <= 34, `${o.id}: "${label}" is too long for one button`);
    if (typeof to === "string") { const c = cardFor(to); assert(c && cardMessage(c).rec, `${o.id}: "${to}" has no ready-made answer`); got.push(c.id); }
    else if (to.calc) assert(BY[to.calc], `${o.id}: no calculator ${to.calc}`); else assert(starts.includes(to.start), `${o.id}: ${label}`);
  }
  assert.strictEqual(got.join(" "), want[o.id], o.id); assert(o.picks.length <= 4 && new Set(o.picks.map((p) => p[0])).size === o.picks.length, o.id);
  assert(!/calculator/i.test(o.h + (o.s || "")), `${o.id}: only the Calculators page talks about calculators`);
  assert(!/[$%—]/.test(o.h + o.picks.map((p) => p[0]).join()), o.id);
}
assert.deepStrictEqual(Object.keys(want).sort(), OPENINGS.map((o) => o.id).sort());
const pages = { "/": "general", "/heloc-loans/": "heloc", "/heloc-loans": "heloc", "/loan-programs/va-loans/": "va", "/loan-programs/": "general", "/parker/": "city", "/about/": "general", "/self-employed-mortgages-in-denver/": "self-employed", "/renovation-heloc/": "renovate",
  "/blog/heloc-vs-cash-out-refinance/": "heloc", "/blog/what-is-a-non-warrantable-condo/": "condo", "/mortgage-basics/foreclosure/": "behind", "/attorney-and-pilot-loans/": "attorney-pilot", "/reverse-mortgage-for-purchase/": "reverse", "/blog/": "general", "/legal/": "general" };
for (const [p, id] of Object.entries(pages)) assert.strictEqual(openingFor(p).id, id, p);
assert.strictEqual(openingFor("/castle-rock/").h, "Buying or refinancing in Castle Rock?"); assert(!/calculator/i.test(DEFAULT_OPENING.h + DEFAULT_OPENING.s));
// PATHS=<file with the sitemap's paths>: list every page with its opening
if (process.env.PATHS) { const used = new Set(); for (const p of fs.readFileSync(process.env.PATHS, "utf8").split(/\s+/).filter((x) => x && !/^\/calculators\//.test(x))) { const o = openingFor(p); used.add(o.id); console.log(o.id.padEnd(15), p); } OPENINGS.forEach((o) => assert(used.has(o.id), o.id + " matches no page")); }
console.log("all passed:", OPENINGS.length, "kinds of page");
