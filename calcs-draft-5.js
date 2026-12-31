/* DRAFT calculator, group 5: parents (David 2026-12-31: "Buying for your senior parents can be counted just like a kiddy condo").
   Loaded only by name (see calcs-draft-base.js). Rules checked 2026-12-31 (down payments also match Freddie Mac's own LTV page;
   the FHA rule was read in HUD's own handbook, Update 18 of 08/12/2026; Freddie Mac 4201.11 and 5103.1 on guide.freddiemac.com):
   - Fannie Mae B2-1.1-01 (11/04/2026): when a parent can't work or doesn't have enough income to qualify alone, the child buying for them is
     treated as the owner-occupant. Income and ability to work decide it, not age. A student child is NOT covered (only a disabled adult child).
   - Freddie Mac 4201.11 (11/04/2026): a home the borrower's parent lives in as a primary residence is treated as a primary residence.
     It has no test of whether the parent could qualify alone, so a parent who could isn't ruled out.
   - One-unit minimums, Fannie Mae Eligibility Matrix (08/05/2026): main home 5% down (3% with a first-time buyer), second home 10%, rental 15%.
     A co-borrower who won't live there: 5% down (B2-2-04; Freddie Mac 5103.1: 95% LTV
     with an Accept, 90% manual, purchase or no cash-out, and never the seller, builder or agent on the deal).
   - FHA Handbook 4000.1 II.A.2.b: one borrower lives there; 3.5% down with a family member who won't (one unit, score 580+), otherwise 25%.
     Not when a family member is selling to a family member who will be the co-borrower living elsewhere. */
const PAR_MIN = { main: 5, fha: 3.5, second: 10, rental: 15 };
function parentsAt(d, years = +d.years || 7) {
  const price = +d.newPrice || 0, rate = +d.rate || 0, dp = +d.downPct || 0, m = years * 12;
  const down = price * dp / 100, loan = Math.max(0, price - down), pay = pmtC(loan, rate, 30);
  const miPct = loan > 0 ? convPmi(dp, 30, false) : 0, mi = loan * miPct / 1200, miMonths = mi > 0 ? miMonthsConv(loan, rate, 30, price) : 0;
  const base = pay + price * ((+d.ti || 0) + (+d.upkeep || 0)) / 1200 + (+d.hoa || 0), mo = base + mi;
  const help = +d.theyPay || 0, out = mo - help, cashIn = down + (+d.closing || 0), owed = owedAt(loan, rate, 30, m);
  const value = price * growBy(d.appr, years), back = value * (1 - (+d.sellPct || 0) / 100) - owed;
  const paid = base * m + mi * Math.min(m, miMonths), ownCost = cashIn + paid - back, nowCost = (+d.nowRent || 0) * m;
  return { years, m, down, loan, pay, miPct, mi, miMonths, mo, help, out, cashIn, owed, value, back, ownCost, nowCost, diff: nowCost - ownCost,
    apr: loan > LEND_FEES ? aprFixed(loan, rate, 30, LEND_FEES, mi, miMonths) : null };
}

const PARENTS = {
  label: "Buy a home for your parents",
  title: () => "Buy a home for your parents?",
  intro: () => "The home you buy for your parents may count as a main home if they live there, even if you live somewhere else. See what it could take.",
  note: `Home for your parents: a 30-year fixed loan plus estimated property taxes, homeowners insurance, upkeep, any HOA and estimated mortgage insurance under 20% down. The comparison counts the cash to buy, every monthly cost and what you'd get back from a sale. Home value growth is an estimate, not a promise. Income taxes, care costs and what your cash could have earned elsewhere are not included. How a loan treats the home depends on the loan, your parents' situation and the property. ${NOT_ADVISOR}`,
  blank: () => ({ newPrice: "", downPct: 5, rate: "", alone: 1, nowRent: "", theyPay: "", years: 7, appr: 3, sellPct: 6, closing: 4800, ti: TI_PCT, upkeep: 1, hoa: 0 }),
  ask: (d) => askCut(`I'd like to buy a ${usd.format(+d.newPrice || 0)} home for my parents to live in. Could it count as a main home, and how much down would I need?`),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>The home</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Price of the home", "newPrice", d, { pre: "$", step: 5000, help: "A one-unit home, condo or townhome where your parents would live full time." })}
        ${amtIn("Down payment", "downPct", d, { step: 0.5, help: "When it counts as a main home, it can be as little as 5%. See the table below for the other ways." })}
        ${numIn("Interest rate", "rate", d, { suf: "%", step: 0.125, help: "The rate on a new 30-year loan. The estimate is for a main home. A second home or rental may have different terms." })}
      </div>
      <div class="calc-head"><h2>Your parents</h2></div>
      <div class="panel fields calc-in">
        ${askSeg("Could they qualify for a mortgage alone?", "alone", d, [[1, "No"], [2, "Yes"], [3, "Not sure"]], "Some loans look at whether your parents can work and whether their income is enough to qualify without you.")}
        ${numIn("Their rent today / mo", "nowRent", d, { pre: "$", step: 50, opt: true, help: "What they pay for housing now. Add it to compare renting with owning." })}
        ${numIn("What they'd pay you / mo", "theyPay", d, { pre: "$", step: 50, opt: true, help: "Anything they'd put toward the new home each month." })}
      </div>
      <div class="calc-head"><h2>Costs of owning</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Home value growth / yr", "appr", d, { suf: "%", step: 0.5, min: -10, help: "An estimate, not a promise. Prices can fall. Try 0 or a negative number too." })}
        ${amtIn("Commissions and selling costs", "sellPct", d, { step: 0.5, help: "Agent commissions, title and other selling costs. Commissions are negotiable." })}
        ${amtIn("Closing costs to buy", "closing", d, { step: 100, help: "Lender fees, appraisal, title and recording. This is a rough estimate." })}
        ${amtIn("Taxes and insurance", "ti", d, { step: 0.05, help: "Property taxes plus homeowners insurance, as a share of the price each year. It's an estimate." })}
        ${amtIn("Upkeep", "upkeep", d, { step: 0.25, help: "Money for repairs and wear. About 1% a year is a common set-aside." })}
        ${numIn("HOA / mo", "hoa", d, { pre: "$", step: 10, help: "Monthly homeowners association dues. Use 0 if there are none." })}
      </div>
      ${RATE_ASK("what a home for your parents could cost")}
      <div class="results-head"><h2>What it could take</h2><div><span class="seg-label">Looking ahead</span>${segIn("years", d, [3, 5, 7, 10], "yrs")}</div></div>
      <div class="highlights" id="paHl"></div>
      <div class="calc-head"><h2>How the home could count</h2></div>
      <div class="table-wrap"><table id="paTable"></table></div>
      <details class="good-know"><summary>Good to know</summary><ul>
        <li>Being a senior doesn't decide it. Some loans only ask that your parents live there. Others also ask whether they can't work or don't have enough income to qualify alone.</li>
        <li>Your parents would need to live there as their main home.</li>
        <li>You'd qualify with your own housing payment and this one together.</li>
        <li>With FHA, everyone on the loan also goes on the title.</li>
        <li>If the home counts as a rental, gift money usually can't go toward it.</li>
        <li>A home for a college student follows different rules. Usually the student is on the loan with you and lives there.</li>
        <li>If you don't live there, the tax break on selling a main home may not cover your gain. Rent from family has its own tax rules. Ask a tax professional.</li>
        <li>If your parents help with the down payment, or may need Medicaid later, talk with an elder law attorney first.</li>
        <li>Decide early whose name is on the title, and talk it over with your brothers and sisters.</li>
      </ul></details>
      ${EX_BOX}`;
    const raw = d, compute = (d = amtsOf("parents", raw, sec)) => {
      const hl = sec.querySelector("#paHl"), tb = sec.querySelector("#paTable"), has = rateIs(d.rate); rateGate(sec, has);
      if (!has || !(+d.newPrice > 0)) { hl.innerHTML = ""; tb.innerHTML = ""; setExample(sec, []); return; }
      const x = parentsAt(d), rate = +d.rate, price = +d.newPrice, alone = +d.alone, yrs = `${x.years} years`, close = Math.abs(x.diff) < 3000;
      const loanTxt = x.loan > 0 ? `Loan payment ${usd.format(x.pay)} at ${pct(rate)}${x.apr ? `, APR ${aprTxt(x.apr)}` : ""}` : "No loan needed";
      const low = x.loan > 0 && +d.downPct < PAR_MIN.main, big = x.loan > CLL_BASE;
      hl.innerHTML =
        hlBox(x.out >= 0 ? "Your cost each month" : "Left over each month", monthly(Math.abs(x.out)), `${x.help > 0 ? `That's after the ${monthly(x.help)} your parents would pay` : "That's for the whole home"}.<br>${loanTxt}`, "good",
          `The home costs ${monthly(x.mo)}: loan payment, taxes, insurance, upkeep${+d.hoa > 0 ? ", HOA" : ""}${x.mi > 0 ? ` and about ${monthly(x.mi)} of mortgage insurance. That insurance is an estimate for good credit and usually comes off later` : ""}.`) +
        hlBox("Could it count as a main home?", alone === 1 ? "It may" : alone === 2 ? "It may, on some loans" : "Let's find out",
          alone === 1 ? "When a parent can't work or can't qualify alone, some loans treat the home as if you lived there." : alone === 2 ? "Some loans only ask that your parents live there. Others also need them to be unable to qualify alone. Your parents might also buy it themselves, or with you on the loan." : "Some loans only ask that your parents live there. Others look at whether they could qualify alone. We can look at that with you.") +
        hlBox("Cash to buy", usd.format(x.cashIn), `That's ${usd.format(x.down)} down and ${usd.format(+d.closing || 0)} in closing costs.${low ? `<br><b>${pct(PAR_MIN.main, 1)} down is a more usual starting point</b> when you're buying for them.` : ""}${big ? "<br>This loan is above the standard limit in most counties, so the down payment may differ." : ""}`) +
        hlBox(x.back >= 0 ? `Yours if you sold after ${yrs}` : `You'd need to bring after ${yrs}`, about(Math.abs(x.back)), `That's a sale price of about ${about(x.value)}, less selling costs and ${about(x.owed)} still owed. Growth is an estimate.`) +
        (x.nowCost > 0 ? hlBox(close ? `Compared with their rent, ${yrs}` : `Owning instead of renting, ${yrs}`, close ? "It's close" : `${about(Math.abs(x.diff))} ${x.diff > 0 ? "less" : "more"}`,
          `Owning ${x.ownCost >= 0 ? `costs about ${about(x.ownCost)}` : `leaves you about ${about(-x.ownCost)} ahead`}. Rent costs about ${about(x.nowCost)}.`, "",
          `Owning: the cash to buy, plus ${x.m} months of costs, minus what you'd get back from a sale. This is for the whole family, so what your parents pay you isn't counted as savings. Rent is held flat. Under $3,000 apart, we call it close.`) : "");
      const row = (name, who, p) => `<tr><td>${name}</td><td>${who}</td><td>${pct(p, 1)}</td><td>${usd.format(price * p / 100)}</td></tr>`;
      tb.innerHTML = `<thead><tr><th></th><th>When it may fit</th><th>Down, at least</th><th>On this home</th></tr></thead><tbody>
        ${row("Main home, in your name", "Your parents live there. Some loans also need them to be unable to qualify alone", PAR_MIN.main)}
        ${row("FHA, together with a parent", "A parent on the loan lives there", PAR_MIN.fha)}
        ${row("Second home", "You'd stay there part of the year too", PAR_MIN.second)}
        ${row("Rental", "None of the others fit", PAR_MIN.rental)}</tbody>`;
      setExample(sec, estLines(d, [
        x.loan > 0 ? `${usd.format(x.loan)} loan on a ${usd.format(price)} home (${pct(+d.downPct || 0, 1)} down), 30-year fixed at the ${pct(rate)} rate you entered, ${usd2(x.pay)}/mo principal and interest.${x.apr ? ` APR ${aprTxt(x.apr)}, counting ${usd.format(LEND_FEES)} in lender fees${x.mi > 0 ? " and mortgage insurance" : ""}.` : ""}` : `The ${usd.format(price)} home is paid in cash, so there is no loan.`,
        x.mi > 0 ? `Mortgage insurance: ${pct(x.miPct, 2)} of the loan a year, ${usd2(x.mi)}/mo for ${x.miMonths} months. It's an estimate for good credit.` : "No mortgage insurance is counted.",
        `Taxes and insurance ${pct(+d.ti || 0, 2)} and upkeep ${pct(+d.upkeep || 0, 2)} of the price a year, HOA ${monthly(+d.hoa || 0)}. These are held flat.`,
        `Sold after ${yrs}, with value changing ${pct(+d.appr || 0, 1)} a year (an estimate, not a promise) and ${pct(+d.sellPct || 0, 1)} selling costs.`,
        "Smallest down payments are for a one-unit home and a qualified buyer. FHA at 3.5% down needs a 580 score or higher, and has its own mortgage insurance.",
        "Left out: income taxes, care costs and what your cash could have earned elsewhere."
      ]));
    };
    wireCalc(sec, d, compute, changed);
    wireEstimates(sec, d, EST_KIND.parents);
  }
};

draftCalc("parents", PARENTS, {
  answer: "#paHl",
  main: ["newPrice", "downPct", "rate", "alone", "nowRent", "theyPay"],
  empty: ["newPrice", "nowRent", "theyPay"],
  req: ["newPrice"],
  ph: { newPrice: "A home that fits them", nowRent: "Optional", theyPay: "Optional" },
  groups: { newPrice: "The home", alone: "Your parents" },
  chips: (d) => [
    ["Could it count as a main home?", PARENTS.ask(d)],
    ["Can a parent be on the loan?", "Can my parent and I be on a loan together if they live in the home and I don't? What would a lender look at?"],
    ["Can I qualify for both homes?", `I have my own home and want to buy a ${usd.format(+d.newPrice || 0)} home for my parents. How do lenders look at both payments?`]
  ]
}, () => "conv30");

["parents"].forEach((k) => {
  if (document.getElementById(k + "Sec")) return;
  const s = document.createElement("section"); s.id = k + "Sec"; s.className = "calc-pane"; s.hidden = true;
  const at = document.getElementById("whatIf"); if (at) at.before(s);
});
