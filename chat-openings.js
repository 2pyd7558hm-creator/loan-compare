/* ---- What the corner chat says when it opens, page by page (David 2027-01-01) ----
   "Shouldn't that match the page it's on and tailor itself to that page and what can be done there? And the bubbles should also change."
   EDIT THE WORDING HERE. One block per kind of page; the first one whose `on` matches the page's address is used, and DEFAULT is for every other page.
     h      the greeting (a question about the topic, never about the visitor: no "since you're a veteran", "your divorce", "your low score")
     s      the line under it (left out = LINE; "" = no line)
     picks  the choices, 2 to 4: [what the button says, what it opens]
              "a question"            a ready-made answer from chat-cards.js, shown at once with no AI (the full question is what the assistant remembers)
              { calc: "page-name" }   one of our calculators (names as in calc-finder.js)
              { start: "refinance" }  the quick questions for that goal (INTAKE in chat.html): buy a home, refinance, tap my home's equity, pay off debt, keep or sell my home
   Only the Calculators page offers to find a calculator. Left out on purpose: single calculators and the Calculators list keep their own opening.
   Colorado city pages: {place} becomes the city's name. Check with: node tests/chat-openings.test.js (every page on the website, every choice). */
const LINE = "Tap one, or just type your question.";
const AFFORD = { calc: "how-much-can-i-afford" };
const CITY = /^\/(parker|castle-pines|englewood|greenwood-village|aurora|centennial|littleton|castle-rock|lone-tree|highlands-ranch|denver|colorado-springs|fort-collins|elizabeth)\/$/;
const OPENINGS = [
  // ---- Using equity, refinancing, a loan they already have ----
  { id: "heloc", on: /^\/heloc-loans\/|^\/blog\/heloc-/, h: "Thinking about using your equity?", picks: [
    ["How much can I get?", "How much equity could I borrow?"], ["HELOC or cash-out?", "HELOC or cash-out refi?"],
    ["What would it cost a month?", "What would a HELOC cost a month?"], ["Look over my HELOC offer", "I have a HELOC offer. Can you look it over?"]] },
  { id: "rental-equity", on: /^\/rental-equity-loans\//, h: "Thinking about using a rental's equity?", picks: [
    ["How does it work?", "Can I borrow against the equity in my rental?"], ["Will the rent cover it?", { calc: "dscr" }], ["How do DSCR loans work?", "How does a DSCR loan work?"]] },
  { id: "debt", on: /^\/blog\/debt-consolidation/, h: "Thinking about rolling debts together?", picks: [
    ["Does it make sense?", "Does rolling my debts into a refinance make sense?"], ["See the numbers", { calc: "debt-consolidation" }], ["HELOC or cash-out?", "HELOC or cash-out refi?"]] },
  { id: "refinance", on: /^\/mortgage-basics\/refinance\//, h: "Wondering if a refinance makes sense?", picks: [
    ["Should I refinance?", "Should I refinance?"], ["When would it pay off?", { calc: "when-to-refinance" }], ["Check my situation", { start: "refinance" }], ["HELOC or cash-out?", "HELOC or cash-out refi?"]] },
  { id: "pmi", on: /^\/mortgage-basics\/private-mortgage-insurance\//, h: "Questions about mortgage insurance?", picks: [
    ["How do I get rid of it?", "How do I get rid of mortgage insurance?"], ["How much should I put down?", "How much should I put down?"], ["Does a VA loan have it?", "Can I use my VA loan benefit?"]] },
  { id: "overpaying", on: /^\/are-you-overpaying\//, h: "Have questions about a loan offer?", picks: [
    ["Can you look it over?", "I have loan offers. Could you look at them and tell me what you think?"], ["Compare two offers", { calc: "compare-loan-offers" }], ["Should I pay points?", { calc: "should-i-pay-points" }], ["It's a HELOC offer", "I have a HELOC offer. Can you look it over?"]] },
  { id: "past", on: /^\/past-clients\//, h: "What can we help with next?", picks: [
    ["Should I refinance?", "Should I refinance?"], ["Use my equity", { start: "tap my home's equity" }], ["Buy my next home", "Can I buy my next home before I sell this one?"], ["Pay my loan off faster", { calc: "pay-off-faster" }]] },
  { id: "behind", on: /^\/mortgage-basics\/foreclosure\//, h: "Want to talk through your options?", picks: [
    ["What should I do first?", "I'm behind on my mortgage. What should I do first?"], ["Is this letter real?", "I got a letter about my mortgage. Is it real?"]] },
  { id: "keep-house", on: /^\/keep-the-house\//, h: "Questions about keeping the house?", picks: [
    ["How does a buyout work?", "How do I buy out the other owner?"], ["Could I do it on my own?", "Could I keep the house on my own?"], ["Keep it or sell it?", { calc: "keep-or-sell" }]] },
  { id: "reverse", on: /^\/reverse-mortgage/, h: "Questions about reverse mortgages?", picks: [
    ["How does it work?", "Is a reverse mortgage right for me?"], ["Would I still own my home?", "Would I still own my home with a reverse mortgage?"], ["Can it help me buy a home?", "Can I use a reverse mortgage to buy a home?"]] },
  // ---- Remodeling, building, unusual homes ----
  { id: "renovate", on: /^\/renovation-(loans|heloc)\//, h: "Thinking about renovating?", picks: [
    ["Can repairs go in my mortgage?", "Can I finance repairs with my mortgage?"], ["Keep my loan or replace it?", { calc: "renovation-keep-or-replace" }], ["How much can I borrow?", "How much equity could I borrow?"]] },
  { id: "build", on: /^\/(construction|land)-loans\//, h: "Thinking about land or a new build?", picks: [
    ["How does it work?", "Can you help me build a home or buy land?"], ["What can I afford?", AFFORD], ["How much cash will I need?", "How much cash would I need to buy a home?"]] },
  { id: "manufactured", on: /^\/manufactured-home-loans\//, h: "Questions about manufactured homes?", picks: [
    ["Can I get a loan on one?", "Can I get a loan on a manufactured home?"], ["Is there down payment help?", "Can I get down payment assistance?"], ["What can I afford?", AFFORD]] },
  { id: "condo", on: /non-warrantable-condo/, h: "Questions about a condo?", picks: [
    ["It isn't approved. Now what?", "The condo I want isn't approved by my lender. What can I do?"], ["How much should I put down?", "How much should I put down?"], ["What can I afford?", AFFORD]] },
  // ---- Loan programs ----
  { id: "va", on: /^\/loan-programs\/va-loans\//, h: "Questions about VA loans?", picks: [
    ["Do I qualify?", "Who can get a VA loan?"], ["Can I buy with no money down?", "Can I buy with no money down on a VA loan?"], ["Can I lower my VA rate?", "Can I lower the rate on my VA loan?"], ["FHA or VA?", "Should I use FHA or VA?"]] },
  { id: "fha", on: /^\/loan-programs\/fha-loans\//, h: "Questions about FHA loans?", picks: [
    ["Is FHA right for me?", "Should I look at an FHA loan?"], ["What credit score do I need?", "My credit score is low. Can I still buy?"], ["What's the FHA limit?", "What's the FHA loan limit in my county?"], ["FHA or VA?", "Should I use FHA or VA?"]] },
  { id: "conventional", on: /^\/loan-programs\/conventional-loans\//, h: "Questions about conventional loans?", picks: [
    ["Is it right for me?", "Is a conventional loan right for me?"], ["How much should I put down?", "How much should I put down?"], ["How high can the loan go?", "What's the conventional loan limit in my county?"], ["Fixed or adjustable?", "Should I get a fixed rate or an adjustable rate?"]] },
  { id: "usda", on: /^\/loan-programs\/usda-loans\//, h: "Questions about USDA loans?", picks: [
    ["Could it work for me?", "Could a USDA loan work for me?"], ["How much cash will I need?", "How much cash would I need to buy a home?"], ["What can I afford?", AFFORD]] },
  { id: "jumbo", on: /^\/loan-programs\/jumbo-loans\/|^\/blog\/what-is-a-jumbo/, h: "Questions about jumbo loans?", picks: [
    ["What are my options?", "I need a jumbo loan. What are my options?"], ["When is a loan jumbo?", "What's the conventional loan limit in my county?"], ["Fixed or adjustable?", "Should I get a fixed rate or an adjustable rate?"]] },
  { id: "limits", on: /^\/blog\/2027-loan-limits/, h: "Questions about loan limits?", picks: [
    ["Conventional limits", "What's the conventional loan limit in my county?"], ["FHA limits", "What's the FHA loan limit in my county?"], ["What if I need more?", "I need a jumbo loan. What are my options?"]] },
  { id: "rate-type", on: /^\/loan-programs\/(fixed-rate|adjustable-rate)-mortgage\//, h: "Fixed or adjustable?", picks: [
    ["Which one fits me?", "Should I get a fixed rate or an adjustable rate?"], ["Compare the payments", { calc: "arm-vs-fixed" }], ["When does an ARM change?", "How do ARM rate changes and caps work?"]] },
  { id: "interest-only", on: /^\/loan-programs\/interest-only/, h: "Questions about interest-only loans?", picks: [
    ["How does it work?", "How does an interest-only loan work?"], ["Other ways to lower a payment", "How could I lower the monthly payment?"], ["What can I afford?", AFFORD]] },
  { id: "buydown", on: /^\/temporary-buydowns\//, h: "Questions about buydowns?", picks: [
    ["Would one help me?", "Would a temporary buydown help me?"], ["Can the seller pay for it?", "Can the seller or builder pay for a temporary buydown?"], ["Temporary or permanent?", "Should I get a temporary buydown or a permanently lower rate?"], ["See the payments", { calc: "temporary-buydown" }]] },
  { id: "down-help", on: /^\/(chfa-loans|down-payment-assistance-loans)\/|^\/blog\/buying-with-chfa/, h: "Questions about down payment help?", picks: [
    ["How do CHFA and metroDPA work?", "Can I get CHFA or metroDPA down payment help?"], ["How much cash will I need?", "How much cash would I need to buy a home?"], ["Where do I start?", "We're buying our first home. Where do we start?"]] },
  { id: "credit", on: /^\/500-credit-score|^\/mortgage-basics\/credit\/|^\/buying-after-bankruptcy/, h: "Questions about credit?", picks: [
    ["Can I buy with a low score?", "My credit score is low. Can I still buy?"], ["After a bankruptcy or foreclosure?", "Can I buy after a bankruptcy or foreclosure?"], ["Is there down payment help?", "Can I get down payment assistance?"]] },
  // ---- How income is shown ----
  { id: "self-employed", on: /^\/self-employed-|^\/bank-statement-loans\/|^\/profit-and-loss-loans\/|^\/blog\/bank-statement/, h: "Questions about self-employed loans?", picks: [
    ["How can I qualify?", "I'm self-employed. How can I qualify?"], ["Can I use bank statements?", "Can I qualify with bank statements?"], ["Can I use a P&L?", "Can I qualify with a P&L?"], ["Can my savings count?", "Can my savings help me qualify?"]] },
  { id: "income", on: /^\/(asset-based-loans|no-income-verification-mortgages)\//, h: "Questions about showing income?", picks: [
    ["Can my savings count?", "Can my savings help me qualify?"], ["Without showing income?", "Can I get a loan without showing my income?"], ["Can I use bank statements?", "Can I qualify with bank statements?"]] },
  { id: "cannabis", on: /^\/cannabis-/, h: "Questions about cannabis income?", picks: [
    ["Can it count?", "Can I get a mortgage with cannabis income?"], ["If I own the business?", "I'm self-employed. How can I qualify?"], ["What can I afford?", AFFORD]] },
  { id: "doctor", on: /^\/doctor-loans\//, h: "Questions about doctor loans?", picks: [
    ["How do they work?", "I'm a medical professional. What are my home loan options?"], ["How much should I put down?", "How much should I put down?"], ["What can I afford?", AFFORD]] },
  { id: "attorney-pilot", on: /^\/(attorney|pilot|attorney-and-pilot)-loans\//, h: "Questions about this loan?", picks: [
    ["How does it work?", "Could the attorney and pilot loan work for me?"], ["How much should I put down?", "How much should I put down?"], ["What can I afford?", AFFORD]] },
  { id: "itin", on: /^\/itin-/, h: "Questions about ITIN loans?", picks: [
    ["How does it work?", "Can I get a mortgage with an ITIN?"], ["How much cash will I need?", "How much cash would I need to buy a home?"], ["What can I afford?", AFFORD]] },
  // ---- Rentals and second homes ----
  { id: "dscr", on: /^\/dscr-loans\/|^\/blog\/what-is-a-dscr/, h: "Questions about DSCR loans?", picks: [
    ["How does it work?", "How does a DSCR loan work?"], ["Will the rent cover it?", { calc: "dscr" }], ["What credit do I need?", "What credit score and reserves do DSCR loans usually need?"], ["DSCR or conventional?", "Should I get a DSCR loan or a conventional loan?"]] },
  { id: "short-term", on: /^\/airbnb-/, h: "Questions about short-term rentals?", picks: [
    ["Can the bookings count?", "Can short-term rental income help me qualify?"], ["What could it earn?", { calc: "rental-income" }], ["How much do I need down?", "How much do I need down on an investment property?"]] },
  { id: "flip", on: /^\/(fix-and-flip|hard-money)-loans\//, h: "Have a project in mind?", picks: [
    ["How do these loans work?", "How do fix and flip loans work?"], ["How much do I need down?", "How much do I need down on an investment property?"], ["What if I keep it as a rental?", "How does a DSCR loan work?"]] },
  { id: "1031", on: /^\/1031-exchange\//, h: "Questions about a 1031 exchange?", picks: [
    ["How does the loan work?", "We're thinking about a 1031 exchange. How does the loan side work?"], ["Will the rent cover it?", { calc: "dscr" }], ["What could a rental earn?", { calc: "rental-income" }]] },
  { id: "house-hack", on: /^\/house-hacking\//, h: "Thinking about living in one and renting the rest?", picks: [
    ["Will the rent count?", "Can I live in one unit and rent the others?"], ["What could it earn?", { calc: "rental-income" }], ["Is there down payment help?", "Can I get down payment assistance?"], ["What can I afford?", AFFORD]] },
  { id: "second-home", on: /^\/second-homes\/|^\/blog\/thinking-about-a-second-home/, h: "Thinking about a second home or a rental?", picks: [
    ["Buying a second home", "We're thinking about a second home. What should we know?"], ["Buying a rental", "How do investor loans work?"], ["What could a rental earn?", { calc: "rental-income" }]] },
  // ---- Buying ----
  { id: "first-home", on: /^\/first-time-home-buyers\//, h: "Thinking about a first home?", picks: [
    ["Where do I start?", "We're buying our first home. Where do we start?"], ["What can I afford?", AFFORD], ["Is there down payment help?", "Can I get down payment assistance?"], ["Rent or buy?", { calc: "rent-vs-buy" }]] },
  { id: "move-up", on: /^\/(moving-up|bridge-loans)\//, h: "Thinking about your next home?", picks: [
    ["Can I buy before I sell?", "Can I buy my next home before I sell this one?"], ["Keep it or sell it?", { calc: "keep-or-sell" }], ["What can I afford?", AFFORD]] },
  { id: "together", on: /^\/buying-together\//, h: "Questions about buying together?", picks: [
    ["How does it work?", "How does buying a home together work?"], ["What can we afford?", AFFORD], ["How much cash will we need?", "How much cash would I need to buy a home?"]] },
  { id: "afford", on: /^\/mortgage-basics\/how-much-house/, h: "Wondering what you can afford?", picks: [
    ["Run my numbers", AFFORD], ["What decides it?", "How much house can I afford?"], ["How much cash will I need?", "How much cash would I need to buy a home?"]] },
  { id: "closing", on: /^\/mortgage-basics\/closing-costs\//, h: "Questions about closing costs?", picks: [
    ["Add mine up", { calc: "cash-to-close" }], ["Can the seller pay some?", "Can the seller pay some of my closing costs?"], ["How can I need less cash?", "How much cash will I need to close, and how can I lower it?"]] },
  { id: "pre-approval", on: /^\/(pre-qualify|loan-process)\/|^\/blog\/how-mortgage-pre-approval/, h: "Questions about getting pre-approved?", picks: [
    ["What will I need?", "What would I need to get pre-approved?"], ["What can I afford?", AFFORD], ["How much cash will I need?", "How much cash would I need to buy a home?"]] },
  { id: "city", on: CITY, co: true, h: "Buying or refinancing in {place}?", picks: [
    ["I'm buying", { start: "buy a home" }], ["I'm refinancing", { start: "refinance" }], ["Use my equity", { start: "tap my home's equity" }], ["Down payment help", "Can I get down payment assistance?"]] },
  { id: "colorado", on: /^\/colorado\/|^\/blog\/(what-500k|overlooked)/, co: true, h: "Buying or refinancing in Colorado?", picks: [
    ["I'm buying", { start: "buy a home" }], ["I'm refinancing", { start: "refinance" }], ["Use my equity", { start: "tap my home's equity" }], ["Down payment help", "Can I get down payment assistance?"]] },
  // ---- Agents: they ask for a buyer, not for themselves, so nothing to tap ----
  { id: "agents", on: /^\/for-real-estate-agents\//, h: "How can we help you and your buyers?", s: "Type your question, or tap below to have Stephanie reach out.", picks: [] },
];
// Every other page, the home page included: the same four choices as always (buying, owning, investing, a question)
const DEFAULT_OPENING = { id: "general", h: "What are you trying to do?", s: LINE, picks: null };

function openingFor(path) {
  const p = String(path || "/").toLowerCase().replace(/\/index\.html$/, "/").replace(/([^/])$/, "$1/"), o = OPENINGS.find((x) => x.on.test(p));
  if (!o) return DEFAULT_OPENING;
  const place = p.split("/")[1].split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  return { ...o, h: o.h.replace("{place}", place), s: o.s === undefined ? LINE : o.s };
}
if (typeof module !== "undefined") module.exports = { OPENINGS, DEFAULT_OPENING, LINE, openingFor };
