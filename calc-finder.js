/* Calculator finder (David 2027-01-01): "Not sure which calculator to use? Tell me what you're trying to do and I'll pull it up."
 * Used by chat.html?find=1 (the corner chat site-chat.js puts on the website). The visitor's own words pick the calculator
 * right here on the page: instant, no AI call, nothing sent anywhere. What this can't place goes to the AI as usual.
 * strong: what someone trying to DO this would say. topic: only mentions it, so a question about it ("can I get a HELOC with
 * a 620 score?") still goes to the AI. Order matters: the first match is shown first.
 * When the website adds a calculator, add it here and a line in tests/calc-finder.test.js. No rates, no promises in the wording. */
(function (root) {
  const LIST = [
    { s: "military-housing-allowance", t: "What home could your housing allowance cover?", d: "See the price your BAH could cover with a VA loan, and the cash you'd still need.",
      strong: /\bbah\b|housing allowance/i },
    { s: "dscr", t: "Will the rent cover the payment?", d: "Put in the rent, taxes, insurance and HOA, and see whether the rent covers the full payment.",
      strong: /rent(al)?( income)? (to )?(cover|pay for|pays for)|cover(s|ed)? .{0,25}\bwith (the )?rent\b|debt service coverage/i, topic: /\bdscr\b/i },
    { s: "renovation-keep-or-replace", t: "Renovating? Keep your loan or replace it", d: "See whether to keep your mortgage and borrow for the project, or roll it all into one new loan.",
      strong: /\b(pay for|finance|fund|borrow|money for|afford|cost of)\b.{0,40}\b(remodel|renovat|addition|new (kitchen|roof|bath\w*|windows|deck)|basement|repairs?|home (project|improvement)s?)|^(i('m| am)?|we('re| are)?|my|our)?\s*(want(ing)? to|trying to|thinking (about|of)|looking to|plan(ning)? (to|on)|need to)?\s*(a )?(remodel|renovat|finish(ing)? (my|our|the) basement|redo(ing)? (my|our|the)|updat(e|ing) (my|our|the) (kitchen|bath|home|house)|add(ing)? (on|an? (room|addition|bath|bedroom)))/i,
      topic: /\bremodel|\brenovat|home (improvement|project)s?|\badu\b/i },
    { s: "debt-consolidation", t: "Rolling your debts into your mortgage", d: "Compare what you pay on your debts now with paying them off through your mortgage, including the total cost over time.",
      strong: /consolidat|(pay(ing)? (off|down)|get rid of|get out of|roll|wipe out|clear)\b.{0,35}\b(debts?|credit cards?|cards|car( loan)?|auto loan|student loans?|medical bills?)|(drowning|too much) (in )?(credit card )?debt/i },
    { s: "should-i-pay-points", t: "Should I pay points?", d: "See what paying points could save each month and how long it takes to break even.",
      strong: /(pay|buy|paying|buying)(ing)? .{0,12}\bpoints?\b|points? (worth|break)|break ?even on .{0,12}points?|buy(ing)? down (my|the|our) rate|permanent(ly)? buy/i, topic: /\b(discount )?points\b/i },
    { s: "temporary-buydown", t: "Is a temporary buydown worth it?", d: "See what you save in the early years and when the buydown pays for itself.",
      strong: /(2|3)\s?[-\/]\s?(2\s?[-\/]\s?)?1\b|temporary buy ?-?down|lower (my |our |the )?payments? (at first|in the (first|early)|the first)|seller .{0,20}buy ?-?down/i, topic: /\bbuy ?-?downs?\b/i },
    { s: "arm-vs-fixed", t: "Adjustable rate or fixed rate?", d: "Compare an adjustable rate with a fixed rate and see when the adjustable one could start costing more.",
      strong: /(adjustable|\barm\b|variable).{0,25}\b(or|vs\.?|versus|than|compared?)\b.{0,20}fixed|fixed.{0,20}\b(or|vs\.?|versus|than)\b.{0,20}(adjustable|\barm\b|variable)|should (i|we) (get|take|do) an? (arm|adjustable)/i, topic: /\bARMs?\b|adjustable[- ]rate|\b(5|7|10)\/(1|6)\b/ },
    { s: "cash-vs-financing", t: "Paying cash vs financing", d: "Compare paying cash for a home with financing it and keeping your money working.",
      strong: /pay(ing)? (all )?(in )?cash\b|cash (or|vs\.?|versus) (financ|loan|a loan|mortgage|a mortgage)|buy(ing)? .{0,20}(with|in) cash|all[- ]cash/i },
    { s: "cash-to-close", t: "How much cash will I need to close?", d: "Add up your down payment, closing costs and credits to see the cash you would bring to closing.",
      strong: /cash to close|(how much|what) .{0,45}\b(at closing|to close|closing costs?|up ?front|out of pocket|bring)|(how much|what) (cash|money|savings) .{0,25}\bneed|how much .{0,25}\b(need|have) (saved|to save|for a down payment|to put down)|enough .{0,20}(saved|to close|cash|for closing)/i, topic: /closing costs?|cash to close/i },
    { s: "compare-loan-offers", t: "Compare loan offers side by side", d: "Type in two loan offers and see the payment, cash to close and total cost next to each other.",
      strong: /compar\w* .{0,35}\b(loans?|offers?|quotes?|lenders?|estimates?)\b|(two|2|three|3|different|another|other) (loan )?(offers?|quotes?|lenders?|loan estimates?)|(which|better) (loan|offer|lender|quote)\b|(15|20)[- ]?(year|yr)?s? (or|vs\.?|versus) (a )?30/i },
    { s: "compare-homes", t: "Compare Homes Side by Side", d: "Snap the listings you like or type in an address, and see the payment and cash to close for each home side by side. It asks for your name and contact info first.",
      strong: /compar\w* .{0,25}\b(homes?|houses?|listings?|properties|condos?)\b|(two|2|three|3|few|couple( of)?|different|between) .{0,12}\b(homes|houses|listings|properties)\b|which (home|house|one of these homes)|\b(zillow|redfin|listing)\b/i },
    { s: "rent-vs-buy", t: "Renting vs buying", d: "Compare renting with owning over the years, including the equity you could build.",
      strong: /\brent(ing)?\b.{0,15}\b(or|vs\.?|versus|than)\b.{0,15}\b(buy|own|purchas)|\b(buy|own)(ing)?\b.{0,15}\b(or|vs\.?|versus|than)\b.{0,20}\b(rent|keep renting)|(tired|sick|done) (of|with) (renting|paying rent|my landlord)|stop renting|keep renting|throw(ing)? (away )?.{0,15}\brent\b/i },
    { s: "cost-of-waiting", t: "What waiting to buy could cost", d: "See how a few months of rising prices or rates could change what you pay.",
      strong: /\bwait(ing)?\b.{0,40}\b(buy|purchase|rates?|prices?|year|spring|summer|market)|(buy|purchase) .{0,25}\b(now|today)\b.{0,12}\b(or|vs\.?)\b|(good|right|bad) time to buy|should (i|we) wait|cost of waiting/i },
    { s: "when-to-refinance", t: "When would a refinance be worth it?", d: "Find the rate that would make refinancing worth it for your loan.",
      strong: /(when|should|worth|does it make sense|is it time|good time|thinking (about|of)|want(ing)? to|looking to|trying to|need to)\b.{0,30}\brefi(nanc\w*)?\b|^(i('m| am)? |we('re| are)? )?refi(nanc\w*)?( my (home|house|loan|mortgage))?[.!?]*$|(lower|reduce|drop) (my|our) (current |mortgage |house |interest )*(payment|rate|interest)|get a (lower|better) rate on my/i },
    { s: "heloc-vs-cash-out", t: "HELOC or cash-out refinance?", d: "Keep your mortgage and add a HELOC, or replace it with a cash-out refinance, and compare the total cost.",
      strong: /(heloc|home equity (loan|line)).{0,25}\b(or|vs\.?|versus|better)\b|\b(or|vs\.?|versus)\b.{0,15}\bheloc\b|(tap|use|using|access|pull|take|borrow|get|cash)\b.{0,25}\b(equity|(money|cash) (out )?(of|from) (my|our|the) (home|house))|borrow against|cash[- ]?out/i, topic: /\bheloc\b|home equity (loan|line)/i },
    { s: "pay-off-faster", t: "Paying your loan off faster", d: "See how extra payments could shorten your loan and cut the interest you pay.",
      strong: /(pay|paying|get|getting) .{0,30}\b(off|paid off|done)\b.{0,12}\b(fast|faster|early|sooner|quick\w*|ahead)|extra (principal|payments?|money (to|on|toward))|pay(ing)? (a little )?extra\b|bi-?weekly|pay(ing)? off (my|our|the) (mortgage|home|house|loan)\b/i },
    { s: "keep-or-sell", t: "Keep your home and rent it out, or sell?", d: "Compare keeping your current home as a rental with selling it before you buy the next one.",
      strong: /\b(keep|rent)\b.{0,35}\b(or|vs\.?|versus)\b.{0,12}\bsell|\bsell\b.{0,20}\b(or|vs\.?|versus)\b.{0,15}\b(keep|rent)|rent(ing)? (out )?(my|our|the) (current |old |first )?(home|house|condo|place|townhome)|rent it out|turn (my|our) .{0,20}into a rental/i },
    { s: "rental-income", t: "What a rental could earn", d: "Estimate a rental's monthly cash flow and return before you buy.",
      strong: /(buy|buying|purchas\w*|get|getting|looking (at|for)|want)\b.{0,25}\b(rental|investment|income|airbnb|vrbo|duplex|short[- ]term)\b|cash ?flow|cap rate|cash[- ]on[- ]cash|rental .{0,25}(earn|make|return|profit)|(invest|investing) in (real estate|property|a (home|house|rental))/i, topic: /\brental propert|investment propert/i },
    { s: "buying-power", t: "How much home does your payment buy?", d: "See what the same payment could buy if rates were higher or lower.",
      strong: /(buying|purchasing) power|what (can|could|would|does|will) .{0,12}\$?[\d,.]+k? ?(a|per|\/|each) ?(month|mo\b)|if rates? (go|went|drop|dropp|fall|fell|ris|rose|chang|were)|(payment|month(ly)?) (buy|get me)\b|same payment/i },
    { s: "payment-savings", t: "What if you invested your payment savings?", d: "If a lower payment freed up money every month, see what it could add up to over time.",
      strong: /invest(ed|ing)? .{0,20}\b(savings|difference|extra|what (i|we) save)|sav(e|ings?) .{0,25}\b(and )?invest/i },
    { s: "home-equity-growth", t: "The wealth a home can build", d: "See how your equity could grow over time as you pay down the loan and the home changes in value.",
      strong: /(build|grow|growing|building|how much)\b.{0,15}\b(wealth|equity)|home as an investment|good investment|appreciat|equity .{0,20}(years|grow|build)|net worth/i },
    { s: "how-much-can-i-afford", t: "How much home can I afford?", d: "Enter your income, debts and savings to see a comfortable price range and monthly payment.",
      strong: /\bafford|price range|how much (house|home|can (i|we) (buy|borrow|get|spend))|(what|how much) .{0,20}\b(qualify|approved) for\b|(what|how much) .{0,25}\b(monthly |mortgage |house |the )?payment\b|what would .{0,30}\bcost (me|us|per|a) |mortgage calculator|payment calculator|(calculate|estimate|figure out) .{0,20}payment|budget|^(i('m| am)?|we('re| are)?)?\s*(want(ing)? to |trying to |looking to |thinking (about|of) |ready to )?(buy|buying|purchas\w*) (a |my |our )?(first |new |next )?(home|house|condo|place|townhome)[.!]*$/i },
  ];
  const BY = Object.fromEntries(LIST.map((c) => [c.s, c]));
  // Asking to understand something, not to work out their own numbers: the AI answers, and its reply can still offer a calculator
  const DEFINE = /^(so )?(what('?s| is| are| does)|explain|tell me (about|what)|how (do|does|long)|who|can you explain)\b(?!.{0,20}\b(better|best|cost me|my|our)\b).{0,40}\b(heloc|helocs|arm|arms|adjustable[- ]rate( mortgage| loan)?|points?|buy ?-?downs?|dscr|bah|closing costs?|cash[- ]?out( refinance| refi)?|refinanc\w*|equity|consolidation|cap rate|appreciation|cash ?flow)\b( loans?| mortgages?)?( mean| work)?[?.! ]*$/i;
  // A question about getting approved, or about our rates, is for the AI even if it names a calculator's topic
  const ADVICE = /\b(rates? (today|right now|now|like)|(today'?s?|current|your) (mortgage )?rates?|credit score|fico|bankrupt\w*|foreclos\w*|self[- ]?employ\w*|1099|itin|do you (do|offer|have|lend)|can (i|we) (get|qualify|still)|(am|are) (i|we) (eligible|able)|requirements?|qualify with|how (long|soon) (does|do|will|can))\b/i;
  /** Calculators that fit what they typed, best first (at most 3). [] = not sure, let the AI answer. */
  function find(text) {
    const t = String(text || "").replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim();
    if (!t || DEFINE.test(t) || ADVICE.test(t)) return [];
    let hit = LIST.filter((c) => c.strong.test(t));
    if (!hit.length && !/\?|^(what|how|can|could|do|does|is|are|will|would|why|who|where|when)\b/i.test(t)) hit = LIST.filter((c) => c.topic && c.topic.test(t));
    // "Afford" and "payment" turn up in plenty of sentences that are about something more exact
    if (hit.length > 1 && !/how much (house|home)|what .{0,12}afford/i.test(t)) hit = hit.filter((c) => c.s !== "how-much-can-i-afford");
    return hit.slice(0, 3).map((c) => c.s);
  }
  /* The tap answers. Each group: what we ask back, then [what they tap, the calculators it opens] */
  const GROUPS = {
    "I'm buying": { q: "What would help most right now?", picks: [["See what I can afford", ["how-much-can-i-afford"]], ["Rent or buy?", ["rent-vs-buy"]], ["Buy now or wait?", ["cost-of-waiting"]], ["Cash I'll need at closing", ["cash-to-close"]],
      ["Compare homes I like", ["compare-homes"]], ["Compare loan offers", ["compare-loan-offers"]], ["Ways to lower my payment", ["temporary-buydown", "should-i-pay-points", "arm-vs-fixed"]], ["Use my BAH", ["military-housing-allowance"]]] },
    "I own a home": { q: "What are you thinking about doing?", picks: [["Use my equity", ["heloc-vs-cash-out"]], ["Pay off debt", ["debt-consolidation"]], ["Remodel", ["renovation-keep-or-replace"]], ["Refinance", ["when-to-refinance"]],
      ["Pay my loan off faster", ["pay-off-faster"]], ["Keep it or sell it", ["keep-or-sell"]], ["See my equity grow", ["home-equity-growth"]]] },
    "I'm investing": { q: "What would you like to figure out?", picks: [["What a rental could earn", ["rental-income"]], ["Will rent cover the payment?", ["dscr"]], ["Rent out my current home", ["keep-or-sell"]], ["Pay cash or finance", ["cash-vs-financing"]]] },
  };
  const api = { LIST, BY, find, GROUPS };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.CALC_FINDER = api;
})(typeof window !== "undefined" ? window : globalThis);
