/* DRAFT calculators, group 3: keeping the house after a divorce, buying before selling, downsizing, and a lump of money.
   Loaded only through workspace.html?tool=divorce | bridge | downsize | lump (see calcs-draft-base.js). */

// The workspace has no page section for a draft yet, so each draft file adds its own
["divorce", "bridge", "downsize", "lump"].forEach((k) => {
  if (document.getElementById(k + "Sec")) return;
  const s = document.createElement("section"); s.id = k + "Sec"; s.className = "calc-pane"; s.hidden = true;
  const at = document.getElementById("whatIf"); if (at) at.before(s);
});

/* ---------- Can I keep the house? ---------- */
function divorceAt(d) {
  const value = +d.value || 0, owed = +d.owed || 0, yrs = +d.yrsLeft || 0, sell = (+d.sellPct || 0) / 100;
  const eq = value * (+d.basis ? 1 - sell : 1) - owed, buyout = Math.max(0, eq) * (+d.share || 0) / 100;
  const now = owed > 0 ? pmtC(owed, +d.curRate || 0, yrs) : 0, tiMo = value * (+d.ti || 0) / 1200;
  const loan = owed + buyout + (+d.coCosts || 0), pay = pmtC(loan, +d.coRate || 0, 30), ltv = value > 0 ? loan / value * 100 : 0;
  const A = { loan, pay, mo: pay + tiMo, ltv, fits: ltv <= CO_MAX };
  const line = buyout > 0 ? lineFor(buyout) : 0, io = line * (+d.helocRate || 0) / 1200, pay20 = pmtC(line, +d.helocRate || 0, 20);
  const cltv = value > 0 ? (owed + line) / value * 100 : 0;
  const B = { line, io, pay20, mo: now + io + tiMo, mo20: now + pay20 + tiMo, cltv, fits: cltv <= HELOC_MAX };
  const net = value * (1 - sell) - value * concedePct(d) / 100 - owed, C = { net, you: net * (1 - (+d.share || 0) / 100), them: net * (+d.share || 0) / 100 };
  const today = now + tiMo;
  // The lower of the two ways the home could back. With nothing to buy out, keeping today's loan needs no new borrowing
  const ways = [A.fits && ["A", A.mo], B.fits && ["B", B.mo20]].filter(Boolean).sort((p, q) => p[1] - q[1]);
  const best = buyout <= 0 ? { way: "B", mo: today } : ways.length ? { way: ways[0][0], mo: ways[0][1] } : null;
  const ratio = best && +d.income > 0 ? best.mo / +d.income * 100 : null;
  return { eq, buyout, now, tiMo, today, A, B, C, best, ratio };
}
const DIVORCE = {
  label: "Keeping the house after a divorce",
  title: () => "Can I keep the house?",
  intro: () => "See what it could take to keep the home: the amount to buy out the other person, two ways to borrow it, and what each of you would get if you sold instead.",
  note: `Keeping the house: the buyout is the other person's share of the equity (home value minus the loan, after selling costs if you choose that). The new loan path is a 30-year fixed cash-out refinance with its closing costs added to the loan. The HELOC path keeps today's loan and adds a line that covers the buyout and its set-up costs. Property taxes and insurance are estimated from the home's value. Mortgage insurance and HOA dues are not included. How property is divided is a legal question for your attorney. ${NOT_ADVISOR}`,
  blank: () => ({ value: "", owed: "", curRate: "", yrsLeft: "", share: 50, basis: 0, coRate: "", helocRate: "", income: "", ti: TI_PCT, sellPct: 6, concede: "", coCosts: COST_CO }),
  ask: (d) => askCut(`I'd like to see if I can keep my home after a divorce. It's worth about ${usd.format(+d.value || 0)} and ${usd.format(+d.owed || 0)} is owed. What are my options?`),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>The home today</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Home value", "value", d, { pre: "$", step: 5000, help: "Your best estimate of what it would sell for now. An agent's opinion or an appraisal can firm it up." })}
        ${numIn("Loan balance", "owed", d, { pre: "$", step: 1000, help: "Everything still owed against the home. Your latest mortgage statement shows it. Type 0 if it's paid off." })}
        ${numIn("Your current mortgage rate", "curRate", d, { suf: "%", step: 0.125, help: "This is your existing loan, not a rate we're offering. It's on your statement." })}
        ${numIn("Years left on it", "yrsLeft", d, { suf: "years", step: 1, min: 1, help: "How many years until the loan you have now is paid off." })}
        ${numIn("Your monthly income before taxes", "income", d, { pre: "$", step: 100, opt: true, help: "Optional. It only shows how big the payment is next to your income. Include support income only if you want it counted." })}
      </div>
      <div class="calc-head"><h2>The split</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Other person's share of the equity", "share", d, { suf: "%", step: 5, help: "Equity is the home's value minus what's owed. We start at half. Your agreement may say something different." })}
        ${askSeg("How is the equity figured?", "basis", d, [[0, "Full value"], [1, "After selling costs"]], "Some agreements use the full value. Others take off what it would cost to sell first. Your attorney can tell you which fits yours.")}
        ${amtIn("Commissions and selling costs", "sellPct", d, { step: 0.5, help: "Agent commissions, title and other costs of selling. We start at 6%, and commissions are negotiable." })}
        ${concedeIn(d, " Counted only if you sell, not in the buyout.")}
      </div>
      <div class="calc-head"><h2>Borrowing the buyout</h2></div>
      <div class="panel fields calc-in">
        ${numIn("New loan rate", "coRate", d, { suf: "%", step: 0.125, help: RATE_HELP + " This is for one new 30-year loan that replaces yours." })}
        ${numIn("HELOC rate", "helocRate", d, { suf: "%", step: 0.125, help: RATE_HELP + " HELOC rates are variable, so the rate and payment can change." })}
        ${amtIn("Closing costs on a new loan", "coCosts", d, { step: 100, help: "Lender fees, appraisal, title and recording. A rough estimate, added to the new loan." })}
        ${amtIn("Taxes and insurance", "ti", d, { step: 0.05, help: "Property taxes and homeowners insurance together, as a percent of the home's value each year." })}
      </div>
      ${RATE_ASK("what keeping the home could take", true)}
      <div class="results-head"><h2>Keeping the home</h2></div>
      <div class="highlights" id="dvHl"></div>
      <div class="table-wrap"><table id="dvTable"></table></div>
      <details class="good-know"><summary>Good to know</summary><ul>
        <li>Keeping the old loan can leave the other person responsible for it until the lender releases them, whatever the decree says.</li>
        <li>Sometimes one person can take over the loan (called an assumption). It depends on the loan and the company you pay, and you would need to qualify on your own.</li>
        <li>A buyout of a co-owner under a written agreement may be treated as a regular refinance instead of cash-out, when you've both owned the home at least 12 months and you don't take any of the cash yourself. The rate may be different.</li>
        <li>Talk with your attorney before you agree to numbers.</li>
        <li>Support income can count toward a loan, but only if you want it to. Lenders often look for six months of payments received and at least three more years to come.</li>
        <li>Whether a loan works may depend on your credit, income and the property.</li>
      </ul></details>
      ${EX_BOX}`;
    const raw = d, compute = (d = amtsOf("divorce", raw, sec)) => {
      const hl = sec.querySelector("#dvHl"), tb = sec.querySelector("#dvTable");
      const value = +d.value || 0, owed = +d.owed || 0;
      const has = rateIs(d.coRate) && rateIs(d.helocRate); rateGate(sec, has);
      if (!has || !(value > 0) || (owed > 0 && !(+d.yrsLeft > 0))) {
        hl.innerHTML = ""; tb.innerHTML = "";
        setExample(sec, ["Type the home value, loan balance, rate, years left and the two new rates to see the numbers."]); return;
      }
      const x = divorceAt(d), { A, B, C, best, buyout } = x, share = +d.share || 0, cur = +d.curRate || 0, coR = +d.coRate, hR = +d.helocRate;
      const coApr = aprTxt(aprFixed(A.loan, coR, 30, +d.coCosts || 0));
      let answer;
      const incomeLine = x.ratio !== null ? ` That's about ${pct(Math.round(x.ratio), 1)} of your income before taxes. Lenders also count your other debts.` : "";
      const todayLine = `Today it's about ${monthly(x.today)} for the loan, taxes and insurance.`;
      const wayHelp = `We look at two ways to pay the buyout: one new loan, and keeping your loan with a HELOC paid off over 20 years. We show the lower monthly cost of the ones the home's value may support: up to ${CO_MAX}% of value for the new loan, ${HELOC_MAX}% counting both loans for the HELOC.`;
      if (buyout <= 0) {
        const why = share <= 0 ? "At a 0% share there's nothing to pay the other person." : x.eq < 0 ? `On these numbers, what's owed is about ${about(-x.eq)} more than the home would bring, so there's no equity to split.` : "On these numbers there's no equity to split.";
        answer = hlBox("Keeping it, with nothing to buy out", `About ${monthly(x.today)}`, `${why} That's what you pay today. Taking the other person off the loan still takes the lender's approval.${incomeLine}`, "good");
      } else if (best) {
        answer = hlBox("Keeping it would take", `About ${monthly(best.mo)}`, `${best.way === "A" ? "That's with one new loan" : "That's keeping your loan and adding a HELOC, paid off over 20 years"}. ${todayLine}${incomeLine}`, "good", wayHelp);
      } else {
        answer = hlBox("Keeping it", "It may not be possible", `The buyout may be more than the home can back. Some other paths: a different split, part of the buyout paid from savings or other things you're dividing, or selling. ${todayLine}`, "good", wayHelp);
      }
      const buyHelp = `${usd.format(value)} value${+d.basis ? ` minus ${pct(+d.sellPct || 0, 1)} selling costs` : ""} minus ${usd.format(owed)} owed, times ${pct(share, 1)}. If that comes out below zero, we show $0.`;
      hl.innerHTML = answer +
        hlBox("Buyout to the other person", usd.format(buyout), `That's ${pct(share, 1)} of ${x.eq < 0 ? "no" : usd.format(x.eq) + " in"} equity.`, "", buyHelp) +
        hlBox("One new loan", monthly(A.mo), `${parts([[`Payment on a ${usd.format(A.loan)} loan`, A.pay, `${pct(coR)} fixed · APR ${coApr}`], ["Taxes and insurance", A.mo - A.pay]])}${A.fits ? "" : ` <span class="pill warn">That's ${pct(Math.round(A.ltv), 1)} of the value. A cash-out usually stops at ${CO_MAX}%.</span>`}`) +
        (B.line > 0
          ? hlBox(owed > 0 ? "Keep your loan, add a HELOC" : "Borrow with a HELOC", monthly(B.mo), `That pays interest only on a ${usd.format(B.line)} line, ${pct(hR)} variable · APR ${pct(hR)}. Paying it off over 20 years: ${monthly(B.mo20)}. It includes ${owed > 0 ? "your loan, " : ""}taxes and insurance. Many lenders require a first draw.${B.fits ? "" : ` <span class="pill warn">That's ${pct(Math.round(B.cltv), 1)} of the value. A HELOC usually stops at ${HELOC_MAX}%.</span>`}`)
          : hlBox("Keep your loan", monthly(x.today), "nothing to borrow for a buyout. The other person may still be on the loan.")) +
        (C.net >= 0
          ? hlBox("If you sell instead", `${usd.format(C.you)} to you`, `The other person gets ${usd.format(C.them)}. Both are after paying off the loan and ${sellCostTxt(d, value)}.`)
          : hlBox("If you sell instead", `${usd.format(-C.net)} short`, `The sale may not cover the loan and selling costs. Split the same way, that's about ${usd.format(-C.you)} from you and ${usd.format(-C.them)} from the other person. Your attorney can tell you how a shortfall is handled.`));
      const row = (name, mo, owe, them, best_) => `<tr${best_ ? ' class="strong"' : ""}><td>${name}</td><td>${mo}</td><td>${owe}</td><td>${them}</td></tr>`;
      tb.innerHTML = `<thead><tr><th></th><th>A month</th><th>You'd owe</th><th>Other person gets</th></tr></thead><tbody>
        ${row("Today", usd.format(x.today), usd.format(owed), "–")}
        ${row("One new loan", usd.format(A.mo), usd.format(A.loan), usd.format(buyout), best && buyout > 0 && best.way === "A")}
        ${B.line > 0 ? row("Loan + HELOC, interest only", usd.format(B.mo), usd.format(owed + B.line), usd.format(buyout)) + row("Loan + HELOC, 20 years", usd.format(B.mo20), usd.format(owed + B.line), usd.format(buyout), best && best.way === "B") : ""}
        ${row("Sell", "Next home not counted", "$0", C.net >= 0 ? usd.format(C.them) : "Nothing, the sale falls short")}</tbody>`;
      setExample(sec, estLines(d, [
        `Home value ${usd.format(value)}, ${usd.format(owed)} owed${owed > 0 ? ` at your ${pct(cur)} rate with ${+d.yrsLeft} years left (${usd2(x.now)}/mo principal and interest)` : ""}. Buyout ${usd.format(buyout)}.`,
        `New loan: ${usd.format(A.loan)}, 30-year fixed cash-out at the ${pct(coR)} rate you entered, ${usd2(A.pay)}/mo principal and interest, APR ${coApr}, including ${usd.format(+d.coCosts || 0)} in closing costs added to the loan.`,
        B.line > 0 ? `HELOC: a ${usd.format(B.line)} line (the buyout plus estimated set-up costs) at the ${pct(hR)} variable rate you entered. ${usd2(B.io)}/mo interest only, or ${usd2(B.pay20)}/mo paid off over 20 years. APR ${pct(+d.helocRate)}. The rate can change.` : null,
        `Taxes and insurance estimated at ${pct(+d.ti || 0, 2)} of value a year (${usd.format(x.tiMo)}/mo). Selling costs ${pct(+d.sellPct || 0, 2)}${concedePct(d) > 0 ? `, plus ${pct(concedePct(d), 2)} seller concessions if you sell` : ""}. Mortgage insurance, HOA dues and legal fees are left out.`
      ]));
    };
    wireCalc(sec, d, compute, changed);
    wireEstimates(sec, d, EST_KIND.divorce);
  }
};
draftCalc("divorce", DIVORCE, {
  answer: "#dvHl", main: ["value", "owed", "curRate", "yrsLeft", "coRate", "helocRate", "income"], empty: ["value", "owed", "curRate", "yrsLeft"], req: ["value", "owed", "curRate", "yrsLeft"],
  ph: { value: "Your best estimate", owed: "From your statement", curRate: "From your statement", yrsLeft: "Years", income: "Optional" },
  groups: { value: "The home today", coRate: "Borrowing the buyout" },
  chips: (d) => [
    ["Can I keep it?", DIVORCE.ask(d)],
    ["Can I take over the loan?", "Can one person take over our current mortgage after a divorce, and what does it take?"],
    ["Does support income count?", "How do lenders count child support or spousal support, paid or received, when I apply for a mortgage?"]
  ]
}, (d, k) => k === "helocRate" ? "heloc" : k === "coRate" ? "cashout" : "conv30");

/* ---------- Buy the next home before you sell this one? ---------- */
function bridgeAt(d) {
  const value = +d.value || 0, owed = +d.owed || 0, cur = +d.curRate || 0, yrs = +d.yrsLeft || 0, newPrice = +d.newPrice || 0;
  const cash = +d.cash || 0, gap = +d.gap || 1, closing = +d.closing || 0, rate = +d.rate || 0, ti = +d.ti || 0;
  const down = newPrice * (+d.downPct || 0) / 100, need = Math.max(0, down + closing - cash), line = need ? lineFor(need) : 0;
  const room = value * HELOC_MAX / 100 - owed, fits = !line || line <= room, loan = Math.max(0, newPrice - down);
  const oldPay = owed > 0 ? pmtC(owed, cur, yrs) : 0, newPay = pmtC(loan, rate, 30), oldTi = value * ti / 1200, newTi = newPrice * ti / 1200;
  const io = line * (+d.helocRate || 0) / 1200;
  const monthlyBoth = oldPay + oldTi + newPay + newTi + io, setup = line - need;
  const principal = (owed > 0 ? owed - owedAt(owed, cur, yrs, gap) : 0) + (loan > 0 ? loan - owedAt(loan, rate, 30, gap) : 0);
  const first = { monthly: monthlyBoth, setup, principal, cost: monthlyBoth * gap + setup - principal };
  const sellFirst = { cost: (+d.rentMo || 0) * gap + (+d.moving || 0) };
  // Selling costs (agent commissions included) come out of the sale either way, so they're in both "left after" figures and not in the cost of waiting
  const sellCost = value * (+d.sellPct || 0) / 100, givePct = concedePct(d), give = value * givePct / 100, cashAfter = value - sellCost - give - (owed > 0 ? owedAt(owed, cur, yrs, gap) : 0) - line;
  const cashFirst = value - sellCost - give - owed;
  return { sellCost, givePct, give, cashFirst, down, need, line, room, fits, loan, oldPay, newPay, oldTi, newTi, io, first, sellFirst, diff: first.cost - sellFirst.cost, cashAfter };
}
const BRIDGE = {
  label: "Buy before you sell?",
  title: () => "Buy the next home before you sell this one?",
  intro: () => "Buying first means owning two homes for a while. Selling first can mean renting and moving twice. See what each could cost.",
  note: `Buy first or sell first: buying first counts both homes' payments, taxes and insurance, plus interest only on a HELOC, for the months you own both, adds the HELOC set-up costs, and takes off the loan principal you'd pay down. Selling first counts rent and one extra move. Price and rate changes while you wait, utilities, upkeep, HOA dues and mortgage insurance are not included. Selling costs, including agent commissions, any seller concessions, and closing costs on the new home are paid either way, so they aren't in that comparison. Selling costs and concessions do come out of what's left after the sale. ${NOT_ADVISOR}`,
  blank: () => ({ value: "", owed: "", curRate: "", yrsLeft: "", newPrice: "", cash: "", gap: 3, downPct: 20, helocRate: "", rate: "", rentMo: 3000, moving: 3000, closing: 4800, sellPct: 6, concede: "", ti: TI_PCT }),
  ask: (d) => askCut(`My home is worth about ${usd.format(+d.value || 0)} and I owe ${usd.format(+d.owed || 0)}. Can I buy a ${usd.format(+d.newPrice || 0)} home before I sell this one?`),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>Your home now</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Current value", "value", d, { pre: "$", step: 5000, help: "Your best estimate of what it would sell for now. An agent's opinion is a good start." })}
        ${numIn("Loan balance", "owed", d, { pre: "$", step: 1000, help: "Everything still owed against this home. Type 0 if it's paid off." })}
        ${numIn("Your current mortgage rate", "curRate", d, { suf: "%", step: 0.125, help: "This is your existing loan, not a rate we're offering. It's on your statement." })}
        ${numIn("Years left on it", "yrsLeft", d, { suf: "years", step: 1, min: 1, help: "How many years until the loan you have now is paid off." })}
      </div>
      <div class="calc-head"><h2>The next home</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Price of the next home", "newPrice", d, { pre: "$", step: 5000, help: "The price you're looking at." })}
        ${numIn("Savings for the down payment", "cash", d, { pre: "$", step: 5000, opt: true, help: "Optional. Cash you'd put in without borrowing from this home." })}
        ${amtIn("Down payment", "downPct", d, { step: 1, help: "The share of the price you'd pay up front. We start at 20%." })}
        ${numIn("New loan rate", "rate", d, { suf: "%", step: 0.125, help: RATE_HELP })}
        ${numIn("HELOC rate", "helocRate", d, { suf: "%", step: 0.125, help: RATE_HELP + " This is a line on your current home to cover the down payment. The rate is variable." })}
        ${amtIn("Closing costs on the next home", "closing", d, { step: 100, help: "A rough figure for lender fees, appraisal, title and other costs of buying." })}
      </div>
      <div class="calc-head"><h2>The time in between</h2></div>
      <div class="panel fields calc-in">
        ${askSeg("How long might you own both, or rent in between?", "gap", d, [[1, "1 mo"], [2, "2 mo"], [3, "3 mo"], [6, "6 mo"]], "Buying first, it's how long until the old home sells. Selling first, it's how long you'd rent.")}
        ${numIn("Rent if you sell first / mo", "rentMo", d, { pre: "$", step: 50, help: "What a short rental between homes might cost. We start at $3,000, a rounded estimate for a furnished two-bedroom in the Denver area in 2026. Three bedrooms run closer to $3,800. Change it to fit your family." })}
        ${numIn("Extra move and storage", "moving", d, { pre: "$", step: 100, help: "Selling first can mean moving twice and storing things in between." })}
        ${amtIn("Commissions and selling costs", "sellPct", d, { step: 0.5, help: "Agent commissions plus title and other costs of selling. We start at 6% for all of it. Commissions are negotiable, so type your own number if you know it." })}
        ${concedeIn(d)}
        ${numIn("Taxes and insurance", "ti", d, { suf: "% of value a year", step: 0.05, help: "Property taxes and homeowners insurance together, used for both homes." })}
      </div>
      ${RATE_ASK("what buying first could cost", true)}
      <div class="results-head"><h2>Buy first or sell first</h2></div>
      <div class="highlights" id="brHl"></div>
      <div class="table-wrap"><table id="brTable"></table></div>
      <details class="good-know"><summary>Good to know</summary><ul>
        <li>Talk with us before you list. Many lenders won't open a HELOC on a home that's for sale, and you'd need to tell them your plans.</li>
        <li>Lenders usually count both house payments. This home's payment may be left out once you have a signed sale contract and the buyer's financing is cleared.</li>
        <li>A short-term loan made for this, called a bridge loan, is another way. Terms may differ.</li>
        <li>An offer that depends on your home selling is a third way. A seller may or may not take it.</li>
        <li>Prices or rates can move while you wait, in either direction.</li>
        <li>A home can take longer to sell than planned, so it helps to look at the 6-month numbers too.</li>
      </ul></details>
      ${EX_BOX}`;
    const raw = d, compute = (d = amtsOf("bridge", raw, sec)) => {
      const hl = sec.querySelector("#brHl"), tb = sec.querySelector("#brTable");
      const value = +d.value || 0, owed = +d.owed || 0, newPrice = +d.newPrice || 0;
      const has = rateIs(d.rate) && rateIs(d.helocRate); rateGate(sec, has);
      if (!has || !(value > 0) || !(newPrice > 0) || (owed > 0 && !(+d.yrsLeft > 0))) {
        hl.innerHTML = ""; tb.innerHTML = "";
        setExample(sec, ["Type both homes' numbers and the two new rates to see the comparison."]); return;
      }
      const x = bridgeAt(d), gap = +d.gap || 1, rate = +d.rate, hR = +d.helocRate, mos = `${gap} month${gap === 1 ? "" : "s"}`;
      const apr = x.loan > 0 ? aprTxt(aprFixed(x.loan, rate, 30, LEND_FEES)) : "";
      const close = Math.abs(x.diff) < 1500, each = x.first.monthly - x.first.principal / gap;
      const fitLine = x.fits ? "" : " This counts on borrowing from your home, and on these numbers it may not support that much.";
      const roomTxt = x.room > 0 ? `You may be able to borrow up to ${HELOC_MAX}% of your home's value${owed > 0 ? `, counting the loan you have now. That leaves about ${usd.format(x.room)}` : `, about ${usd.format(x.room)}`}.` : `The loan you have now already uses up ${HELOC_MAX}% of your home's value, the most we count on here.`;
      const sellTxt = `${pct(+d.sellPct || 0, 2)} selling costs, including agent commissions (${usd.format(x.sellCost)})${x.give > 0 ? `, ${pct(x.givePct, 2)} seller concessions (${usd.format(x.give)})${+d.concede > CONCEDE_MAX ? ", the most we count" : ""}` : ""}`, sellFix = ` <button type="button" class="br-sell">${x.give > 0 ? "Change selling costs or concessions" : "Change selling costs or add concessions"}</button>`;
      hl.innerHTML =
        hlBox(close ? `Over ${mos}` : `Buying first, over ${mos}`, close ? "It's close" : `About ${about(Math.abs(x.diff))} ${x.diff > 0 ? "more" : "less"}`,
          `${close ? `The two are within about ${about(Math.abs(x.diff))} of each other. ` : ""}Buying first would cost about ${about(x.first.cost)} to carry both homes for ${mos}. Selling first would cost about ${about(x.sellFirst.cost)} for a short-term rental and moving.${fitLine}`, "good",
          `Buying first: both homes' payments, taxes and insurance for ${mos}, plus the HELOC's interest and set-up, minus the loan principal you'd pay down. Each extra month costs about ${usd.format(each)}. Selling first: rent for ${mos} plus one extra move.`) +
        hlBox("A month while you own both", monthly(x.first.monthly),
          `${parts([["This home", x.oldPay + x.oldTi], ["Next home", x.newPay + x.newTi, x.loan > 0 ? `${pct(rate)} fixed · APR ${apr}` : ""], x.line ? ["HELOC, interest only", x.io, `${pct(hR)} variable · APR ${pct(hR)}`] : null])}Both homes include taxes and insurance.`) +
        (x.line
          ? hlBox("Borrowed from this home", usd.format(x.line), `${x.fits ? '<span class="pill" style="margin-left:0">This might work</span>' : '<span class="pill warn" style="margin-left:0">This might not work</span>'}<br>${roomTxt} Set it up before you list, since many lenders won't open a HELOC on a home that's for sale.`)
          : hlBox("Borrowed from this home", "$0", "Your savings cover the down payment and closing costs.")) +
        (x.cashAfter >= 0
          ? hlBox("Left after this home sells", usd.format(x.cashAfter), `${owed > 0 || x.line ? `That's after ${sellTxt}, and paying off ${owed > 0 ? "your current loan" : ""}${owed > 0 && x.line ? " and " : ""}${x.line ? "the HELOC" : ""}` : `That's after ${sellTxt}`}.${sellFix}`)
          : hlBox("Short when this home sells", usd.format(-x.cashAfter), `The sale may not cover ${sellTxt}${owed > 0 ? ", plus your current loan" : ""}${x.line ? `${owed > 0 ? " and" : ", plus"} the HELOC` : ""}. You'd need to bring this much.${sellFix}`)) +
        hlBox("Sell first instead", about(x.sellFirst.cost), `${parts([["Short-term rental", (+d.rentMo || 0) * gap, `${mos} at ${usd.format(+d.rentMo || 0)}`], ["Moving and storage", +d.moving || 0]])}Selling costs${x.give > 0 ? " and concessions" : ""} aren't in this number because you pay them either way. ${x.cashFirst >= 0 ? `The sale would leave about ${usd.format(x.cashFirst)}` : `The sale would come up about ${usd.format(-x.cashFirst)} short`} after ${sellTxt}${owed > 0 ? " and your current loan" : ""}, before the next down payment.<button type="button" class="br-sell" data-to="rentMo">Change the rent</button>${sellFix}`);
      const row = (name, a, b, cls = "") => `<tr${cls}><td>${name}</td><td>${a}</td><td>${b}</td></tr>`;
      tb.innerHTML = `<thead><tr><th>Over ${mos}</th><th>Buy first</th><th>Sell first</th></tr></thead><tbody>
        ${row("Both homes' payments", usd.format(x.first.monthly * gap), "–")}
        ${row("HELOC set-up", usd.format(x.first.setup), "–")}
        ${row("Loan paid down (comes off)", sgn(-x.first.principal), "–")}
        ${row("Rent", "–", usd.format((+d.rentMo || 0) * gap))}
        ${row("Extra move and storage", "–", usd.format(+d.moving || 0))}
        ${row("Cost of the time in between", usd.format(x.first.cost), usd.format(x.sellFirst.cost), ' class="strong"')}
        ${row("Paid either way: selling costs, with commissions", usd.format(x.sellCost), usd.format(x.sellCost))}
        ${x.give > 0 ? row("Paid either way: seller concessions", usd.format(x.give), usd.format(x.give)) : ""}</tbody>`;
      setExample(sec, estLines(d, [
        x.loan > 0 ? `Next home ${usd.format(newPrice)}, ${usd.format(x.down)} down. A ${usd.format(x.loan)} 30-year fixed loan at the ${pct(rate)} rate you entered, ${usd2(x.newPay)}/mo principal and interest, APR ${apr}, counting about ${usd.format(LEND_FEES)} in lender fees.` : `Next home ${usd.format(newPrice)}, paid without a new mortgage.`,
        x.line ? `A ${usd.format(x.line)} HELOC on this home (${usd.format(x.need)} for the down payment and closing costs, plus estimated set-up) at the ${pct(hR)} variable rate you entered, interest only, ${usd2(x.io)}/mo. APR ${pct(+d.helocRate)}. It's paid off when this home sells.` : "No borrowing from this home.",
        `This home: ${usd.format(value)} value, ${usd.format(owed)} owed${owed > 0 ? ` at your ${pct(+d.curRate || 0)} rate, ${+d.yrsLeft} years left` : ""}, sold at that value with ${pct(+d.sellPct || 0, 2)} selling costs, including agent commissions${x.give > 0 ? `, and ${pct(x.givePct, 2)} seller concessions` : ". No seller concessions are counted"}.`,
        `Taxes and insurance ${pct(+d.ti || 0, 2)} of value a year on each home. ${mos} in between. Price and rate changes, utilities, HOA dues${(+d.downPct || 0) < 20 ? " and mortgage insurance (likely with under 20% down)" : " and upkeep"} are left out.`
      ]));
    };
    moreLink(sec);
    wireCalc(sec, d, compute, changed);
    wireEstimates(sec, d, EST_KIND.bridge);
  }
};
draftCalc("bridge", BRIDGE, {
  answer: "#brHl", main: ["value", "owed", "curRate", "yrsLeft", "newPrice", "cash", "gap", "helocRate", "rate"], empty: ["value", "owed", "curRate", "yrsLeft", "newPrice"], req: ["value", "owed", "curRate", "yrsLeft", "newPrice"],
  ph: { value: "Your best estimate", owed: "From your statement", curRate: "From your statement", yrsLeft: "Years", newPrice: "A price you're looking at", cash: "Optional" },
  groups: { value: "Your home now", newPrice: "The next home" },
  chips: (d) => [
    ["Can I buy before I sell?", BRIDGE.ask(d)],
    ["What is a bridge loan?", "What is a bridge loan, and how is it different from using a HELOC to buy before I sell?"],
    ["Would both payments count?", "If I buy before I sell, do lenders count both house payments when I apply?"]
  ]
}, (d, k) => k === "helocRate" ? "heloc" : k === "coRate" ? "cashout" : "conv30");

/* ---------- What would downsizing free up? ---------- */
function downsizeAt(d) {
  const value = +d.value || 0, owed = +d.owed || 0, newPrice = +d.newPrice || 0, sell = (+d.sellPct || 0) / 100, ti = +d.ti || 0;
  const give = value * concedePct(d) / 100, net = value * (1 - sell) - give - owed, put = +d.payHow === 2 ? newPrice * (+d.downPct || 0) / 100 : newPrice;
  const free = net - (+d.closing || 0) - (+d.moving || 0) - put, loan = Math.max(0, newPrice - put);
  const nowPay = owed > 0 ? pmtC(owed, +d.curRate || 0, +d.yrsLeft || 0) : 0, newPay = loan > 0 ? pmtC(loan, +d.rate || 0, 30) : 0;
  const nowMo = nowPay + value * (ti + (+d.upNow || 0)) / 1200, newMo = newPay + newPrice * (ti + (+d.upNew || 0)) / 1200 + (+d.hoaNew || 0);
  // Months until the freed cash runs out, taking `draw` each month while the rest earns `ret`; null if there's no draw or it never does
  let last = null; const draw = +d.draw || 0;
  if (draw > 0) {
    let bal = Math.max(0, free), m = 0; const r = (+d.ret || 0) / 1200;
    while (bal > 0 && m < 1200) { bal = bal * (1 + r) - draw * growBy(d.drawUp, Math.floor(m / 12)); m++; } // goes up once a year with the cost of living
    if (bal <= 0) last = m;
  }
  const gain = +d.paid > 0 ? value * (1 - sell) - give - +d.paid : null;
  return { net, put, free, loan, nowPay, newPay, nowMo, newMo, save: nowMo - newMo, last, gain };
}
const downsizeSpan = (m) => m < 24 ? `${m} month${m === 1 ? "" : "s"}` : `${(m / 12).toFixed(1).replace(/\.0$/, "")} years`;
const DOWNSIZE = {
  label: "What would downsizing free up?",
  title: () => "What would downsizing free up?",
  intro: () => "Sell this home, buy a smaller or simpler one, and see the cash it could free up and how your monthly costs could change.",
  note: `Downsizing: the cash freed is the sale price minus selling costs, any seller concessions, your loan, closing costs, moving and what you put into the next home. Monthly costs are principal and interest, taxes, insurance, upkeep and the new HOA dues. Utilities, mortgage insurance, income taxes and any current HOA dues are not included. Money left in the bank can earn more or less than shown, and that's not a promise. ${NOT_ADVISOR}`,
  blank: () => ({ value: "", owed: "", newPrice: "", curRate: "", yrsLeft: "", payHow: 1, downPct: 50, rate: "", sellPct: 6, concede: "", closing: 4800, moving: 5000, ti: TI_PCT, upNow: 1, upNew: 1, hoaNew: 0, draw: "", drawUp: 3, ret: 4, paid: "" }),
  ask: (d) => askCut(`I'm thinking about downsizing. My home is worth about ${usd.format(+d.value || 0)}, I owe ${usd.format(+d.owed || 0)}, and the next one is about ${usd.format(+d.newPrice || 0)}. What should I look at?`),
  mount(sec, d, changed) {
    const onlyLoan = (html) => html.replace('<label class="f', '<label data-show="payHow=2" class="f');
    sec.innerHTML = `
      <div class="calc-head"><h2>Your home now</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Current value", "value", d, { pre: "$", step: 5000, help: "Your best estimate of what it would sell for now. An agent's opinion is a good start." })}
        ${numIn("Loan balance", "owed", d, { pre: "$", step: 1000, help: "Everything still owed against this home. Type 0 if it's paid off." })}
        ${numIn("Your current mortgage rate", "curRate", d, { suf: "%", step: 0.125, help: "This is your existing loan, not a rate we're offering. Only needed if you still owe." })}
        ${numIn("Years left on it", "yrsLeft", d, { suf: "years", step: 1, min: 1, help: "Only needed if you still owe." })}
        ${numIn("What you paid for it", "paid", d, { pre: "$", step: 5000, opt: true, help: "Optional. It's only used to check the gain against the tax limit for a home sale." })}
      </div>
      <div class="calc-head"><h2>The next home</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Price of the next home", "newPrice", d, { pre: "$", step: 5000, help: "The price of the kind of place you have in mind." })}
        ${askSeg("How would you pay for it?", "payHow", d, [[1, "Pay cash"], [2, "Take a loan"]], "Paying cash means no house payment. A loan leaves more money in the bank.")}
        ${onlyLoan(amtIn("Down payment", "downPct", d, { step: 5, help: "The share of the price you'd pay up front." }))}
        ${onlyLoan(numIn("New loan rate", "rate", d, { suf: "%", step: 0.125, help: RATE_HELP }))}
        ${numIn("HOA dues at the new home / mo", "hoaNew", d, { pre: "$", step: 25, help: "Condos and townhomes often have monthly dues. Type 0 if there are none." })}
      </div>
      <div class="calc-head"><h2>Costs and your money</h2></div>
      <div class="panel fields calc-in">
        ${amtIn("Commissions and selling costs", "sellPct", d, { step: 0.5, help: "Agent commissions, title and other costs of selling. Commissions are negotiable." })}
        ${concedeIn(d)}
        ${amtIn("Closing costs to buy", "closing", d, { step: 100, help: "A rough figure for the costs of buying the next home." })}
        ${numIn("Moving", "moving", d, { pre: "$", step: 250, help: "Movers, and things you might need for the new place." })}
        ${numIn("Taxes and insurance", "ti", d, { suf: "% of value a year", step: 0.05, help: "Property taxes and homeowners insurance together, used for both homes." })}
        ${amtIn("Upkeep on this home", "upNow", d, { step: 0.25, help: "Repairs and maintenance. About 1% of the value a year is a common rough guess." })}
        ${amtIn("Upkeep on the next home", "upNew", d, { step: 0.25, help: "A newer or smaller place may need less." })}
        ${numIn("You'd use each month", "draw", d, { pre: "$", step: 100, opt: true, help: "Optional. How much you'd take from the freed cash each month, to see how long it could last." })}
        ${numIn("Cost of living increase a year", "drawUp", d, { suf: "%", step: 0.5, help: "We start at 3% a year for the rising cost of living, so you take out a little more each year. Type 0 to keep it the same every year." })}
        ${numIn("What the freed cash earns", "ret", d, { suf: "% a year", step: 0.5, help: "We start at 4%. It's an estimate about savings or investments, not a promise." })}
      </div>
      ${RATE_ASK("what the next home could cost each month")}
      <div class="results-head"><h2>What it could free up</h2></div>
      <div class="highlights" id="dzHl"></div>
      <div class="table-wrap"><table id="dzTable"></table></div>
      <details class="good-know"><summary>Good to know</summary><ul>
        <li>A lender can't turn you down because of your age, and retirement income can count.</li>
        <li>When you sell a home you've owned and lived in for 2 of the last 5 years, up to $250,000 of gain ($500,000 married filing jointly) can be left out of income. Improvements add to what you paid. Repairs generally don't. Ask a tax professional.</li>
        <li>It can help to try the smaller life first, like a few weeks in a similar place or using only the rooms you'd keep.</li>
        <li>A smaller home isn't always a cheaper one. Check the taxes, insurance and dues on the actual place.</li>
      </ul></details>
      ${EX_BOX}`;
    const raw = d, compute = (d = amtsOf("downsize", raw, sec)) => {
      const hl = sec.querySelector("#dzHl"), tb = sec.querySelector("#dzTable");
      const value = +d.value || 0, owed = +d.owed || 0, newPrice = +d.newPrice || 0, loanWay = +d.payHow === 2;
      const has = !loanWay || rateIs(d.rate); rateGate(sec, has);
      const needOld = owed > 0 && (d.curRate === "" || !(+d.yrsLeft > 0));
      if (!has || !(value > 0) || !(newPrice > 0) || needOld) {
        tb.innerHTML = ""; hl.innerHTML = needOld && value > 0 && newPrice > 0 ? hlBox("One more thing", "Add your rate and years left", "Since you still owe on this home, we need both to figure what you pay now.", "good") : "";
        setExample(sec, ["Type both homes' numbers to see what downsizing could free up."]); return;
      }
      const x = downsizeAt(d), rate = +d.rate || 0, draw = +d.draw || 0, ret = +d.ret || 0;
      const apr = x.loan > 0 ? aprTxt(aprFixed(x.loan, rate, 30, LEND_FEES)) : "";
      const same = Math.abs(x.save) < 25, moTxt = same ? "about the same a month" : `${usd.format(Math.abs(x.save))} ${x.save > 0 ? "less" : "more"} a month`;
      const answer = x.free >= 0 ? `About ${about(x.free)}` : `About ${about(-x.free)} short`;
      let taxBox = "";
      if (x.gain !== null) {
        const g = x.gain;
        taxBox = hlBox("Tax check on the sale", g <= 0 ? "No gain showing" : g <= 250000 ? "Looks under $250,000" : g <= 500000 ? "Over $250,000" : `About ${about(g - 500000)} over $500,000`,
          g <= 0 ? "The sale after costs comes to no more than you paid." : g <= 250000 ? `You'd have a gain of about ${about(g)}. Ask a tax professional.` : g <= 500000 ? `You'd have a gain of about ${about(g)}. It may be covered if married filing jointly ($500,000). Otherwise part may be taxable. Ask a tax professional.` : `You'd have a gain of about ${about(g)}. Part may be taxable. Ask a tax professional.`, "",
          "Sale price minus selling costs, any seller concessions and what you paid. Improvements you've made could lower it. The limits apply to a home owned and lived in 2 of the last 5 years.");
      }
      const upTxt = +d.drawUp ? `, rising ${pct(+d.drawUp, 2)} a year for the cost of living` : "";
      const lastBox = x.free <= 0 ? hlBox("How long it lasts", "No cash left over", "On these numbers there's no freed cash to draw from.")
        : !(draw > 0) ? hlBox("How long it lasts", "Add a monthly amount", "Type what you'd use each month to see how long the money could last.")
        : x.last === null ? hlBox("How long it lasts", "Over 100 years", `That's using ${usd.format(draw)} a month${upTxt}, with the rest earning ${pct(ret, 1)} a year. It's an estimate, not a promise.`)
        : hlBox("How long it lasts", `About ${downsizeSpan(x.last)}`, `That's using ${usd.format(draw)} a month${upTxt}, with the rest earning ${pct(ret, 1)} a year. It's an estimate, not a promise.`);
      hl.innerHTML =
        hlBox(x.free >= 0 ? "Cash left after downsizing" : "Cash to downsize", answer, `${x.free >= 0 ? "That's after selling, buying and moving." : "The sale may not cover the next home and the costs of getting there."} Your housing would cost ${moTxt}.`, "good",
          `Sale price minus selling costs, any seller concessions and your loan, then minus closing costs, moving and ${loanWay ? "the down payment" : "the price of the next home"}. Monthly costs include taxes, insurance and upkeep.`) +
        hlBox(x.free >= 0 ? "Cash freed up" : "Cash still needed", usd.format(Math.abs(x.free)), `${parts([["From the sale", x.net, `after ${sellCostTxt(d, value)}${owed > 0 ? " and your loan" : ""}`], ["Into the next home", -x.put], ["Closing costs", -(+d.closing || 0)], ["Moving", -(+d.moving || 0)]])}`) +
        hlBox("Each month", `${usd.format(x.nowMo)} → ${usd.format(x.newMo)}`, x.loan > 0 ? `That's this home now, then the next one. It includes a ${usd.format(x.newPay)} payment at ${pct(rate)}, APR ${apr}.` : "That's this home now, then the next one, which has no house payment.") +
        lastBox + taxBox;
      const row = (name, a, b, cls = "") => `<tr${cls}><td>${name}</td><td>${a}</td><td>${b}</td></tr>`, ti = +d.ti || 0;
      tb.innerHTML = `<thead><tr><th>A month</th><th>Now</th><th>Next home</th></tr></thead><tbody>
        ${row("Loan payment", usd.format(x.nowPay), usd.format(x.newPay))}
        ${row("Taxes and insurance", usd.format(value * ti / 1200), usd.format(newPrice * ti / 1200))}
        ${row("Upkeep", usd.format(value * (+d.upNow || 0) / 1200), usd.format(newPrice * (+d.upNew || 0) / 1200))}
        ${row("HOA dues", "Not counted", usd.format(+d.hoaNew || 0))}
        ${row("Total", usd.format(x.nowMo), usd.format(x.newMo), ' class="strong"')}</tbody>`;
      setExample(sec, estLines(d, [
        `This home sells for ${usd.format(value)} with ${sellCostTxt(d, value)}; ${usd.format(owed)} owed${owed > 0 ? ` at your ${pct(+d.curRate || 0)} rate, ${+d.yrsLeft} years left` : ""}.`,
        x.loan > 0 ? `Next home ${usd.format(newPrice)}, ${usd.format(x.put)} down. A ${usd.format(x.loan)} 30-year fixed loan at the ${pct(rate)} rate you entered, ${usd2(x.newPay)}/mo principal and interest, APR ${apr}, counting about ${usd.format(LEND_FEES)} in lender fees.` : `Next home ${usd.format(newPrice)}, paid in cash.`,
        `${usd.format(+d.closing || 0)} closing costs and ${usd.format(+d.moving || 0)} moving. Taxes and insurance ${pct(ti, 2)} of value a year; upkeep ${pct(+d.upNow || 0, 2)} now and ${pct(+d.upNew || 0, 2)} after.`,
        "Utilities, mortgage insurance, income taxes and any HOA dues you pay now are left out. Growth on savings is an estimate, not a promise."
      ]));
    };
    wireCalc(sec, d, compute, changed);
    wireEstimates(sec, d, EST_KIND.downsize);
  }
};
draftCalc("downsize", DOWNSIZE, {
  answer: "#dzHl", main: ["value", "owed", "curRate", "yrsLeft", "newPrice", "payHow", "downPct", "rate", "hoaNew", "draw", "drawUp", "ret", "paid"], empty: ["value", "owed", "newPrice"], req: ["value", "owed", "newPrice"],
  ph: { value: "Your best estimate", owed: "0 if paid off", curRate: "If you still owe", yrsLeft: "If you still owe", newPrice: "A price you have in mind", draw: "Optional", paid: "Optional" },
  groups: { value: "Your home now", newPrice: "The next home", draw: "Optional" },
  chips: (d) => [
    ["Should I look at downsizing?", DOWNSIZE.ask(d)],
    ["Does retirement income count?", "I'm retired or about to be. How do lenders count retirement income and savings for a mortgage?"],
    ["Buy first or sell first?", "If I downsize, can I buy the smaller home before I sell my current one?"]
  ]
}, (d, k) => k === "helocRate" ? "heloc" : k === "coRate" ? "cashout" : "conv30");

/* ---------- You came into some money ---------- */
function lumpAt(d) {
  const amount = +d.amount || 0, owed = +d.owed || 0, cur = +d.curRate || 0, yrs = +d.yrsLeft || 0, fee = +d.fee || 0;
  const r = cur / 1200, g = (+d.ret || 0) / 1200, n = Math.max(1, Math.round(yrs * 12)), H = Math.round((+d.years || 10) * 12);
  const P = owed > 0 ? pmtC(owed, cur, yrs) : 0, x = Math.min(amount, owed), spare = amount - x, left = owed - x;
  const PB = left > 0 ? pmtC(left, cur, yrs) : 0;
  // One month at a time: the loan takes its payment, whatever is left of P is invested
  const walk = (start, pay, invested) => {
    let bal = start, inv = invested, interest = 0, payoff = start > 0 ? null : 0; const at = [{ inv, bal }];
    for (let m = 1; m <= Math.max(n, H, 240); m++) {
      let paid = 0;
      if (bal > 0) {
        const i = bal * r; interest += i;
        paid = m >= n ? bal + i : Math.min(pay, bal + i);
        bal = bal + i - paid; if (bal < 0.005) { bal = 0; payoff = m; }
      }
      inv = inv * (1 + g) + (P - paid);
      at.push({ inv, bal });
    }
    return { interest, payoff, at };
  };
  const none = walk(owed, P, 0), a = walk(left, P, spare), feeShort = left > 0 && spare < fee;
  const b = walk(left, PB, left > 0 ? Math.max(0, spare - fee) : spare), c = walk(owed, P, amount);
  const end = (w, m = H) => ({ invested: w.at[m].inv, bal: w.at[m].bal, have: w.at[m].inv - w.at[m].bal });
  const A = end(a), B = end(b), C = end(c), diff = A.have - C.have;
  return { P, PB, x, spare, left, feeShort, nA: a.payoff, soonerMonths: none.payoff - a.payoff, intSaved: none.interest - a.interest, A, B, C, diff,
    close: Math.abs(diff) < Math.max(1000, 0.005 * amount), at: (y) => ({ A: end(a, y * 12).have, B: end(b, y * 12).have, C: end(c, y * 12).have }) };
}
const lumpSpan = (m) => m < 24 ? `${m} month${m === 1 ? "" : "s"}` : `${(m / 12).toFixed(1).replace(/\.0$/, "")} years`;
const LUMP = {
  label: "A lump of money: pay down or keep it?",
  title: () => "You came into some money. Pay down the house, or keep it?",
  intro: () => "Compare three choices: pay the loan down, pay it down and lower your payment, or keep the money invested.",
  note: `Pay down or keep it: all three choices spend the same amount each month, the payment you make today. Whatever the loan doesn't take gets invested. Each result is what you'd have invested minus what you'd still owe. Investment returns are an estimate, not a promise, and investments can lose value. Income taxes, investment fees and inflation are not included. ${NOT_ADVISOR}`,
  blank: () => ({ amount: "", owed: "", curRate: "", yrsLeft: "", ret: 5, fee: 250, years: 10 }),
  ask: (d) => askCut(`I have ${usd.format(+d.amount || 0)} and owe ${usd.format(+d.owed || 0)} on my home at ${pct(+d.curRate || 0)}. Should I look at paying it down, recasting, or keeping the money?`),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>The money and your loan</h2></div>
      <div class="panel fields calc-in">
        ${numIn("The amount you have", "amount", d, { pre: "$", step: 1000, help: "The money you're thinking of putting toward the house, after anything you need to set aside." })}
        ${numIn("Loan balance", "owed", d, { pre: "$", step: 1000, help: "What you still owe. Your latest mortgage statement shows it." })}
        ${numIn("Your current mortgage rate", "curRate", d, { suf: "%", step: 0.125, help: "This is your existing loan, not a rate we're offering. It's on your statement." })}
        ${numIn("Years left on it", "yrsLeft", d, { suf: "years", step: 1, min: 1, help: "How many years until the loan is paid off." })}
        ${numIn("If you invested it, it might earn", "ret", d, { suf: "% a year", step: 0.5, help: "An estimate, not a promise. Try a lower number too." })}
        ${numIn("Fee to lower the payment", "fee", d, { pre: "$", step: 50, help: "Re-figuring your payment after a big principal payment is called a recast. Many servicers charge a few hundred dollars." })}
      </div>
      <div class="results-head"><h2 id="lpH">How they compare</h2><div><span class="seg-label">Looking ahead</span>${segIn("years", d, [5, 10, 15, 20], "yrs")}</div></div>
      <div class="highlights" id="lpHl"></div>
      <div class="results-head"><h2>Savings minus what you'd still owe</h2></div>
      <div class="table-wrap"><table id="lpTable"></table></div>
      <details class="good-know"><summary>Good to know</summary><ul>
        <li>Money put into the house is hard to get back out without a loan or a sale.</li>
        <li>It helps to keep an emergency fund you can reach quickly.</li>
        <li>Debts with higher rates, like credit cards, cost more than a mortgage. Many people pay those first.</li>
        <li>Not every loan can be recast. FHA and VA loans usually can't. Ask the company you make your payment to (your servicer).</li>
        <li>Before you send extra money, ask your servicer to apply it to principal.</li>
        <li>A minus number in the table means you'd still owe more than you have invested.</li>
      </ul></details>
      ${EX_BOX}`;
    const compute = () => {
      const hl = sec.querySelector("#lpHl"), tb = sec.querySelector("#lpTable"), h = sec.querySelector("#lpH");
      const amount = +d.amount || 0, owed = +d.owed || 0, years = +d.years || 10;
      if (!(amount > 0) || !(owed > 0) || d.curRate === "" || !(+d.yrsLeft > 0)) {
        tb.innerHTML = ""; h.textContent = "How they compare";
        hl.innerHTML = d.owed !== "" && !(owed > 0) && amount > 0 ? hlBox("Your loan balance is $0", "No mortgage to pay down", "Type what you still owe to compare the choices.", "good") : "";
        setExample(sec, ["Type the amount, your loan balance, rate and years left to compare."]); return;
      }
      const x = lumpAt(d), cur = +d.curRate || 0, ret = +d.ret || 0, fee = +d.fee || 0;
      h.textContent = `After ${years} years`;
      const win = x.diff > 0;
      const head = x.close ? "It's close" : `${about(Math.abs(x.diff))} ahead`;
      const sure = `Paying down is a sure ${pct(cur)}. Investing at ${pct(ret, 2)} is an estimate. It would have to earn more than ${pct(cur)} to come out ahead.`;
      const paid = x.left <= 0;
      hl.innerHTML =
        hlBox(x.close ? `After ${years} years` : `${win ? "Paying it down" : "Keeping it"}, after ${years} years`, head, sure + (x.spare > 0 ? ` You have ${usd.format(x.spare)} more than you owe, and that part is invested.` : ""), "good",
          `All three choices spend ${usd2(x.P)} a month, your payment today. What the loan doesn't take is invested. We compare what you'd have invested minus what you'd still owe.`) +
        hlBox("Pay it down", paid ? "Paid off now" : x.soonerMonths > 0 ? `${lumpSpan(x.soonerMonths)} sooner` : "A little less interest", `${paid ? "No more house payment." : `You'd keep the same ${usd.format(x.P)} payment and be done in ${lumpSpan(x.nA)}.`} You'd pay about ${about(x.intSaved)} less interest over the life of the loan.`) +
        hlBox("Lower my payment", paid ? "No payment" : `${usd.format(x.PB)}/mo`, paid ? "The loan would be paid off, so there's nothing to recast." : `That's about ${usd.format(x.P - x.PB)} less than today's ${usd.format(x.P)}, for principal and interest.${x.feeShort && fee > 0 ? ` The ${usd.format(fee)} fee would come from other money and isn't counted here.` : ""} Not every loan can do this.`) +
        hlBox("Keep it", `About ${about(amount * Math.pow(1 + ret / 1200, years * 12))}`, `That's what ${usd.format(amount)} could grow to in ${years} years at ${pct(ret, 2)} a year. It's an estimate, not a promise. ${x.C.bal > 0 ? `You'd still owe about ${about(x.C.bal)}.` : "The loan would be paid off on its regular schedule by then."}`);
      const yrs = [...new Set([1, 3, 5, 10, 15, 20, years])].sort((p, q) => p - q);
      tb.innerHTML = `<thead><tr><th>After</th><th>Pay it down</th><th>Lower payment</th><th>Keep it</th></tr></thead><tbody>
        ${yrs.map((y) => { const v = x.at(y); return `<tr${y === years ? ' class="strong"' : ""}><td>${y} year${y === 1 ? "" : "s"}</td><td>${sgn(Math.round(v.A))}</td><td>${sgn(Math.round(v.B))}</td><td>${sgn(Math.round(v.C))}</td></tr>`; }).join("")}</tbody>`;
      setExample(sec, [
        `Your loan: ${usd.format(owed)} at your ${pct(cur)} rate, ${+d.yrsLeft} years left, ${usd2(x.P)}/mo principal and interest. Amount: ${usd.format(amount)}.`,
        paid ? `Paying it down pays off the loan and invests the other ${usd.format(x.spare)}.` : `Lowering the payment: ${usd.format(x.left)} re-figured over the same years at the same rate, ${usd2(x.PB)}/mo, with a ${usd.format(fee)} fee${x.feeShort ? " paid from other money and not counted" : ""}.`,
        `Invested money earns ${pct(ret, 2)} a year, added monthly. That's an estimate, not a promise, and investments can lose value.`,
        "Property taxes, insurance, mortgage insurance, income taxes and any prepayment rules on your loan are left out."
      ]);
    };
    wireCalc(sec, d, compute, changed);
  }
};
draftCalc("lump", LUMP, {
  answer: "#lpHl", main: ["amount", "owed", "curRate", "yrsLeft", "ret"], empty: ["amount", "owed", "curRate", "yrsLeft"], req: ["amount", "owed", "curRate", "yrsLeft"],
  ph: { amount: "What you came into", owed: "From your statement", curRate: "From your statement", yrsLeft: "Years" },
  chips: (d) => [
    ["Pay down or keep it?", LUMP.ask(d)],
    ["Can my loan be recast?", "What is a mortgage recast, which loans allow it, and how do I ask for one?"],
    ["Would a refinance be better?", "I have extra money to put toward my mortgage. How is a recast different from refinancing?"]
  ]
});
