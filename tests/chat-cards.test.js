// Run: node tests/chat-cards.test.js
// Every button question (website loan programs page + calculator buttons) gets its ready-made card; typed-style questions don't.
const assert = require("assert");
const { cardFor, cardMessage, CARDS } = require("../chat-cards.js");
const want = {
  // corner chat openings (chat-openings.js, 2027-01-01)
  "Who can get a VA loan?": "va-who", "Can I buy with no money down on a VA loan?": "va-zero", "Can I lower the rate on my VA loan?": "va-rate", "What would a HELOC cost a month?": "heloc-payment",
  "Can I borrow against the equity in my rental?": "rental-equity", "Can I live in one unit and rent the others?": "house-hack", "How do I buy out the other owner?": "buyout", "Could I keep the house on my own?": "keep-alone",
  "How does buying a home together work?": "together", "How do I get rid of mortgage insurance?": "drop-pmi", "I'm behind on my mortgage. What should I do first?": "behind", "I got a letter about my mortgage. Is it real?": "letter",
  "Would I still own my home with a reverse mortgage?": "reverse-own", "Can I use a reverse mortgage to buy a home?": "reverse-buy",
  // thatmortgagecouple.com/loan-programs/ "Is this right for you? Ask us" links (2026-12-11)
  "Is a conventional loan right for me?": "conventional", "Should I look at an FHA loan?": "fha", "Can I use my VA loan benefit?": "va",
  "Could a USDA loan work for me?": "usda", "Can I get down payment assistance?": "dpa", "I need a jumbo loan. What are my options?": "jumbo",
  "Can I buy my next home before I sell this one?": "buy-before-sell", "The condo I want isn't approved by my lender. What can I do?": "condo",
  "Can I get a loan on a manufactured home?": "manufactured", "I'm self-employed. How can I qualify?": "self-employed",
  "I'm a medical professional. What are my home loan options?": "doctor", "I'm an attorney or airline pilot. Could the attorney and pilot loan work for me?": "attorney-pilot",
  "Can I still qualify after a credit problem?": "credit", "Can I get a mortgage with an ITIN?": "itin", "Is a reverse mortgage right for me?": "reverse",
  "Can you help me build a home or buy land?": "construction", "How do investor loans work?": "investor",
  "We're thinking about a 1031 exchange. How does the loan side work?": "1031", "We're thinking about a second home. What should we know?": "second-home",
  "How do fix and flip loans work?": "fix-flip", "Should I refinance?": "refinance", "HELOC or cash-out refi?": "heloc-vs-cashout",
  "Can I finance repairs with my mortgage?": "renovation", "I have a HELOC offer. Can you look it over?": "heloc-offer",
  // calculator buttons (compact.js chips, calcs-*.js ask())
  "I used your affordability calculator: $95,000 a year income, $500/mo in debts, $25,000 saved. What price range fits me?": "aff-fit",
  "I have $25,000 saved to buy a home. Is there down payment help I could use?": "dpa",
  "I'm looking at homes around $410,000. How could I lower the monthly payment?": "lower-payment",
  "I used your keep-or-sell calculator. My home is worth about $500,000, I owe $300,000, and it could rent for $2,800/mo. Should I keep it as a rental or sell before I buy?": "keep-or-sell",
  "I own a home worth about $500,000 and owe $300,000. Can I buy my next home before I sell or rent this one?": "buy-before-sell",
  "If I rent out my current home for $2,800/mo, how do lenders count that rent when I buy my next home?": "rent-counted",
  "I ran your DSCR rent check: $520,000 rental, 25% down, rent $3,400/mo, at a 7.5% test rate. Would this qualify for a DSCR loan?": "dscr-qualify",
  "What credit score and reserves do DSCR loans usually need?": "dscr-credit",
  "I'm looking at a $520,000 rental. Can I put less than 25% down with a DSCR loan?": "dscr-less-down",
  "I compared a HELOC with a cash-out refi: home $600,000, owe $300,000 at 3%, need $50,000. Which makes more sense for me?": "heloc-vs-cashout",
  "My home is worth about $600,000 and I owe $300,000 at 3%. How much equity could I borrow?": "equity-amount",
  "How long does a HELOC take compared with a cash-out refinance?": "heloc-speed",
  "I'm looking at a $450,000 home and wondering whether to buy now or wait 12 months. What would you weigh?": "buy-or-wait",
  "If I buy now and rates drop later, how does refinancing work and what does it cost?": "refi-later",
  "What would I need to get pre-approved to buy now?": "preapproval", "What would I need to get pre-approved?": "preapproval",
  "I pay $2,000/mo in rent and I'm looking at $400,000 homes. Is buying a good move for me?": "rent-or-buy",
  "How much cash would I need to buy a $400,000 home?": "cash-needed",
  "Are there first-time home buyer programs or down payment help I could use?": "dpa",
  "My home is worth about $500,000 and I owe $250,000 at 6%. Does rolling my debts into a refinance make sense?": "consolidate",
  "Would a HELOC be better than a cash-out refinance to pay off my debts?": "heloc-vs-cashout",
  "How much cash could I take out of a $500,000 home that has a $250,000 mortgage?": "equity-amount",
  "On a $300,000 mortgage, should I pay extra each month or invest the money instead?": "extra-or-invest",
  "Would a 15-year loan save me more than paying extra on a 30-year $300,000 loan?": "15-year",
  "If I pay extra, can my lender recast the loan to lower my monthly payment?": "recast",
  "I'm comparing a 5-year ARM with a 30-year fixed on a $400,000 loan. Which fits me better?": "arm-fit",
  "How do ARM rate changes and caps work after the fixed period?": "arm-adjust",
  "Could I refinance an ARM before the rate adjusts, and what would that cost?": "arm-refi",
  "Once I build equity, what are my options to use it?": "equity-later",
  "On a $400,000 home, how much should I put down?": "how-much-down",
  "I'm looking at a $400,000 rental that would rent for $2,500/mo. What loan options would fit?": "investor",
  "Should I use a DSCR loan or a conventional investment property loan?": "dscr-or-conv",
  "How much do I need down on an investment property?": "investor-down",
  "I could pay cash for a $400,000 home. Is it better to pay cash or take a mortgage?": "cash-or-finance",
  "If I buy with cash, can I take a mortgage out afterward to get my cash back?": "cash-then-finance",
  "What would my payment be on a $400,000 home if I finance it?": "payment-if-financed",
  "I'm comparing two loan offers on a $400,000 loan: 6.5% with $2,000 in points and fees, or 6.25% with $6,000. Which is better if I keep it 7 years?": "which-offer",
  "On a $400,000 loan, how do I decide whether paying points for a lower rate is worth it?": "pay-points",
  "I have two loan offers. Could you look at them and tell me what you could do?": "look-at-offers",
  "I'm buying a $400,000 home with $20,000 down. How much cash will I need to close, and how could I lower it?": "lower-cash-to-close",
  "I'm buying a $400,000 home. Can the seller pay some of my closing costs, and how much?": "seller-costs",
  "Is there down payment help I could use where I'm buying?": "dpa",
  "Can I get CHFA or MMA down payment help?": "chfa-metro",
  "Do I qualify for metroDPA in Denver?": "chfa-metro",
  "I looked at a 2-1 temporary buydown on a $400,000 loan paid by the seller. Is it worth it compared with a permanent buydown?": "buydown-worth",
  "Can the seller or builder pay for a temporary buydown, and how much can they pay?": "seller-buydown",
  "On a $400,000 loan, is a temporary buydown or a permanently lower rate better if I keep the loan 7 years?": "temp-or-perm",
  "I could pay $8,000 in points to lower my rate from 6.5% to 6.125% on a $400,000 loan. I plan to own the home about 7 years. Should I pay the points or keep the cash?": "pay-points",
  "Explain what the math says for my numbers on this calculator, and why paying points does or doesn't make sense for me.": "pay-points",
  "Explain what the math says for my numbers and why points do or don't make sense. I'm under 20% down, so also cover my mortgage insurance options.": "pay-points",
  "If I might refinance in a couple of years, does paying points still make sense?": "points-refi-later",
  "Is it better to use $8,000 for points or for a bigger down payment?": "points-or-down",
  "I used your Amortization calculator and have a question about my numbers.": "ask-numbers",
  // New site buttons (2026-12-13): every /ask/?q= link on thatmortgagecouple.pages.dev
  "How much home could I qualify for?": "afford",
  "What's the conventional loan limit in my county?": "loan-limit-conv",
  "What's the FHA loan limit in my county?": "loan-limit-fha",
  "How do reverse mortgages work?": "reverse",
  "FHA or VA: which is better for me?": "fha-or-va",
  "Could a conventional loan work for me?": "conventional",
  "Could an FHA loan work for me?": "fha",
  "I'm a veteran or service member. Could a VA loan work for me?": "va",
  "Does this address qualify for a USDA loan?": "usda",
  "Do I need a jumbo loan?": "jumbo",
  "Should I choose a fixed rate or an adjustable rate?": "fixed-or-arm",
  "Would an adjustable-rate mortgage make sense for me?": "fixed-or-arm",
  "Could an interest-only mortgage work for me?": "interest-only",
  "Could I qualify for CHFA down payment help?": "chfa-metro",
  "Can I get down payment assistance?": "dpa",
  "My credit score is low. What are my options?": "low-score",
  "I'm self-employed. What can I qualify for?": "self-employed",
  "Could I qualify with bank statements?": "bank-stmt",
  "Could I qualify with a P&L statement?": "pnl",
  "Could my savings help me qualify for a mortgage?": "asset",
  "Could I qualify without showing my income?": "no-income",
  "I earn income in the cannabis industry. Can I get a mortgage?": "cannabis",
  "I'm a doctor or medical professional. Could a doctor loan work for me?": "doctor",
  "Can I get a mortgage with an ITIN or as a foreign national?": "itin",
  "Could a DSCR loan work for my rental?": "dscr",
  "Could I qualify on short-term rental income?": "str",
  "I have a fix and flip project. Can you help finance it?": "fix-flip",
  "Could a hard money loan work for my deal?": "fix-flip",
  "Can I buy or refinance and renovate in one loan?": "renovation",
  "I want to build a home. How does the financing work?": "construction",
  "I want to buy land. Can you help me finance it?": "construction",
  "Can you help me finance a manufactured home?": "manufactured",
  "Can you finance a non-warrantable condo or condo-tel?": "condo",
  "I'm 62 or older. Could a reverse mortgage help me buy my next home?": "reverse",
  "I'm 62 or older. Would a reverse mortgage make sense for me?": "reverse",
  "Should I get a HELOC or a home equity loan?": "heloc-or-heloan",
  "Would a temporary buydown help me?": "buydown",
  "I'm self-employed in Parker. Would I fit one of your programs?": "self-employed",
  "I'm self-employed in Castle Rock. Would I fit one of your programs?": "self-employed",
  "I'm self-employed in Denver. Would I fit one of your programs?": "self-employed",
  "How much house can I afford?": "afford",
  "I had a bankruptcy or foreclosure. When can I buy again?": "credit",
  "Do you lend in my area?": "area",
  "We're buying our first home. Where do we start?": "first-home",
  "We want to buy our next home before we sell this one. What are our options?": "buy-before-sell",
  "We're thinking about a second home or a rental. What should we know?": "second-home",
  "I'm an attorney. Could the attorney home loan work for me?": "attorney-pilot",
  "I'm an airline pilot. Could the pilot home loan work for me?": "attorney-pilot",
};
let bad = 0;
for (const [q, id] of Object.entries(want)) { const c = cardFor(q); if (!c || c.id !== id) { bad++; console.log("WRONG:", q, "->", c && c.id, "want", id); } }
// Typed-style or unknown questions get no card
for (const q of ["We're moving to Colorado. Where should we look?", "Can you help me run the numbers on my situation?", "Hi", "What's my rate?", "Can I afford a home in Castle Rock?", "I'm a veteran with a 640 score in Texas", ""]) if (cardFor(q)) { bad++; console.log("SHOULD BE AI:", q, cardFor(q).id); }
// Every card is used, and no card text has rates, dollar amounts or percents (Reg Z trigger terms) or lender names
const used = new Set(Object.values(want));
for (const c of CARDS) {
  if (!used.has(c.id)) { bad++; console.log("UNTESTED CARD:", c.id); }
  const all = [c.h, ...c.d].join(" ");
  if (!c.figures && /[$%]|\d+(\.\d+)?\s*(percent|points?\b)/i.test(all)) { bad++; console.log("FIGURE IN CARD:", c.id); }
  const m = cardMessage(c); assert(!m.quick.includes("Ask a question") && m.rec.headline && m.q, c.id);
  // Every card offers Stephanie, except a soft one (HELOC offer, David 2026-12-30), where chat.html offers her if they hesitate
  assert.strictEqual(m.quick.includes("Talk to Stephanie"), !c.soft, c.id);
}
assert.strictEqual(bad, 0, bad + " problem(s)");
console.log("ok:", Object.keys(want).length, "button questions,", CARDS.length, "cards");

// Colorado page region cards (Website, David 2026-12-13): a short "what are you looking to do?" card with choices
{
  const { REGION_CHOICES } = require("../chat-cards.js");
  const areas = { "the Denver metro": "the Denver metro", "Douglas County": "Douglas County", "Northern Colorado": "Northern Colorado",
    "Colorado Springs and Pueblo": "Colorado Springs and Pueblo", "the mountains": "the mountains", "the Western Slope": "the Western Slope", "the Eastern Plains": "the Eastern Plains" };
  for (const [a, want] of Object.entries(areas)) {
    const prep = /Slope|Plains/.test(a) ? "on" : "in";
    const c = cardFor(`We're looking at homes ${prep} ${a}. What loan options fit?`);
    assert.ok(c && c.id === "region", a);
    const m = cardMessage(c);
    assert.strictEqual(m.rec.headline, `Buying or refinancing in ${want}?`);
    assert.ok(m.quick.includes("Buy my first home") && m.quick.includes("Talk to Stephanie"));
  }
  assert.strictEqual(REGION_CHOICES.length, 5);
  console.log("ok: region cards");
}
