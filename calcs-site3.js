/* Two more new-website calculators (body.newsite only), added Dec 8, 2026 for the Surefire emails:
   - offers: compare two loan offers side by side (the website's version of the staff Loan comparison).
     workspace.html?tool=offers, and tool=compare&site=new opens it too.
   - close: estimated cash to close for a purchase. workspace.html?tool=close
   No rate is suggested in either. The offers calculator shows an APR for each offer the person types (Regulation Z);
   the cash-to-close calculator uses no rate at all. Never name lenders or investors here. */

SITE_PREVIEW.push("offers", "close");
Object.assign(SITE_LABEL, { offers: "Compare loan offers", close: "Cash to close" });

const rowsHtml = (list) => `<div class="rows">${list.filter(Boolean).map(([k, v, cls]) => `<div class="row ${cls || ""}"><span>${k}</span><span>${v}</span></div>`).join("")}</div>`;

/* ---------- Compare two loan offers ---------- */
const OFFER_COST_HELP = "Add up the points and lender fees on this offer. On a Loan Estimate that's section A, Origination Charges. Leave out title, appraisal and escrow costs, which are usually about the same for both offers. Put 0 if there are none.";
// Interest paid in the first m months (principal you pay down is still yours)
// Interest paid in the first m months (io: interest-only years at the start, 40-year option)
const interestIn = (loan, r, term, m, io = 0) => {
  if (!io) return pmtC(loan, r, term) * m - (loan - balAfter(loan, r, term, m));
  const ioM = io * 12, ip = Math.round(loan * r / 1200 * 100) / 100;
  return m <= ioM ? ip * m : ip * ioM + interestIn(loan, r, term - io, m - ioM);
};
const OFFERS = {
  label: "Compare loan offers", tag: "Compare loan offers", rateKeys: ["rateA", "rateB"],
  title: () => "Compare two loan offers",
  intro: () => "Got two quotes? Type each one's rate and what it costs up front. See the monthly payment, when paying more up front pays off, and which offer costs less for as long as you expect to keep the loan.",
  note: "Compare loan offers: payments are principal and interest on a fixed-rate loan. Cost over time = points and lender fees paid up front plus the interest paid in that time (principal you pay down is yours either way). Title, appraisal, escrow and taxes are left out because they're usually about the same for both offers.",
  blank: () => ({ loan: "", term: 30, rateA: "", costA: "", rateB: "", costB: "", years: 7 }),
  ask: (d) => askCut(`I'm comparing two loan offers on a ${usd.format(+d.loan || 0)} loan: ${pct(+d.rateA || 0)} with ${usd.format(+d.costA || 0)} in points and fees, or ${pct(+d.rateB || 0)} with ${usd.format(+d.costB || 0)}. Which is better if I keep it ${d.years} years?`),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>The two offers</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Loan amount", "loan", d, { pre: "$", step: 5000 })}
        ${numIn("Offer A: interest rate", "rateA", d, { suf: "%", step: 0.125, help: "The rate on the first quote you got. This is the rate on your quote, not a rate we're offering." })}
        ${numIn("Offer A: points and lender fees", "costA", d, { pre: "$", step: 100, help: OFFER_COST_HELP })}
        ${numIn("Offer B: interest rate", "rateB", d, { suf: "%", step: 0.125, help: "The rate on the second quote. Often one offer has a lower rate with more points, and the other a higher rate with fewer costs." })}
        ${numIn("Offer B: points and lender fees", "costB", d, { pre: "$", step: 100, help: OFFER_COST_HELP })}
        ${termIn(d, [[30, "30 years"], [20, "20 years"], [15, "15 years"], ...TERM40])}
      </div>
      <div class="rate-ask" data-rateask hidden><b>Type both offers' rates above to compare them.</b></div>
      <div class="results-head"><h2>Which offer costs less</h2><div><span class="seg-label">If you keep the loan</span>${segIn("years", d, [3, 5, 7, 10], "yrs")}</div></div>
      <div class="highlights" id="ofHl"></div>
      <div class="results-head"><h2>Cost over time</h2></div>
      <div class="table-wrap"><table id="ofTable"></table></div>
      ${EX_BOX}`;
    const compute = () => {
      const loan = +d.loan || 0, term = +d.term || 30, rA = +d.rateA || 0, rB = +d.rateB || 0, cA = +d.costA || 0, cB = +d.costB || 0;
      const has = rateIs(d.rateA) && rateIs(d.rateB); rateGate(sec, has);
      sec.querySelectorAll(".apr-h").forEach((e) => e.remove());
      if (!has || !(loan > 0)) { sec.querySelector("#ofHl").innerHTML = ""; sec.querySelector("#ofTable").innerHTML = ""; setExample(sec, ["Type the loan amount and both rates to compare the offers."]); return; }
      const io = ioYrs(d), first = (r) => io ? Math.round(loan * r / 1200 * 100) / 100 : pmtC(loan, r, term), later = (r) => pmtC(loan, r, term - io);
      const pA = first(rA), pB = first(rB), aA = aprIO(loan, rA, term, io, cA), aB = aprIO(loan, rB, term, io, cB);
      [["rateA", aA], ["rateB", aB]].forEach(([k, a]) => sec.querySelector(`input[data-k="${k}"]`)?.closest("label.f")?.querySelector(".affix")?.insertAdjacentHTML("afterend", `<span class="apr-h">Estimated APR ${aprTxt(a)}</span>`));
      const cost = (r, c, m) => c + interestIn(loan, r, term, m, io);
      const m = Math.min(+d.years * 12, term * 12), tA = cost(rA, cA, m), tB = cost(rB, cB, m), diff = Math.abs(tA - tB);
      const win = Math.abs(tA - tB) < 1 ? "" : tA < tB ? "A" : "B";
      // Break-even: the month the offer that costs more up front catches up through its lower payment
      let be = null;
      const hiUp = cA > cB ? "A" : cB > cA ? "B" : "", lowPay = pA < pB ? "A" : pB < pA ? "B" : "";
      if (hiUp && hiUp === lowPay) for (let t = 1; t <= term * 12; t++) { const a = cost(rA, cA, t), b = cost(rB, cB, t); if (hiUp === "A" ? a <= b : b <= a) { be = t; break; } }
      const yrsTxt = (t) => t < 24 ? `${t} months` : `about ${(t / 12).toFixed(1).replace(/\.0$/, "")} years`;
      sec.querySelector("#ofHl").innerHTML =
        hlBox(`Keeping it ${d.years} years`, win ? `Offer ${win} costs less` : "About the same", win ? `by about ${usd.format(diff)} in up-front costs and interest` : "in up-front costs and interest", "good") +
        hlBox("Offer A", usd.format(pA) + "/mo", `${io ? `interest only, then ${usd.format(later(rA))}/mo<br>` : ""}${pct(rA)} rate · APR ${aprTxt(aA)}<br>${usd.format(cA)} up front`) +
        hlBox("Offer B", usd.format(pB) + "/mo", `${io ? `interest only, then ${usd.format(later(rB))}/mo<br>` : ""}${pct(rB)} rate · APR ${aprTxt(aB)}<br>${usd.format(cB)} up front`) +
        hlBox("Paying more up front pays off", be ? `Month ${be}` : hiUp && hiUp === lowPay ? "Not within the term" : "Right away",
          be ? `${yrsTxt(be)} in: keep the loan longer than that and Offer ${hiUp} wins` : hiUp && lowPay && hiUp !== lowPay ? `Offer ${lowPay} has the lower payment and costs less up front` : "no trade-off between payment and up-front cost");
      const rowsY = [3, 5, 7, 10, 15, term].filter((y, i, a) => y <= term && a.indexOf(y) === i);
      sec.querySelector("#ofTable").innerHTML = `<thead><tr><th>If you keep it</th><th>Offer A</th><th>Offer B</th><th>Difference</th></tr></thead><tbody>
        ${rowsY.map((y) => { const a = cost(rA, cA, y * 12), b = cost(rB, cB, y * 12), w = Math.abs(a - b) < 1 ? "" : a < b ? "A" : "B";
          return `<tr${y === +d.years ? ' class="strong"' : ""}><td>${y} years</td><td class="${w === "A" ? "best" : ""}">${usd.format(a)}</td><td class="${w === "B" ? "best" : ""}">${usd.format(b)}</td><td>${w ? `Offer ${w} saves ${usd.format(Math.abs(a - b))}` : "–"}</td></tr>`; }).join("")}</tbody>`;
      setExample(sec, [
        `Offer A: ${usd.format(loan)}, ${term}-year fixed at the ${pct(rA)} rate you entered, ${usd.format(cA)} in points and lender fees. ${io ? `${io * 12} interest-only payments of ${usd2(pA)}, then ${(term - io) * 12} payments of ${usd2(later(rA))} principal and interest` : `${term * 12} payments of ${usd2(pA)} principal and interest`}. Estimated APR ${aprTxt(aA)}.`,
        `Offer B: ${usd.format(loan)}, ${term}-year fixed at the ${pct(rB)} rate you entered, ${usd.format(cB)} in points and lender fees. ${io ? `${io * 12} interest-only payments of ${usd2(pB)}, then ${(term - io) * 12} payments of ${usd2(later(rB))} principal and interest` : `${term * 12} payments of ${usd2(pB)} principal and interest`}. Estimated APR ${aprTxt(aB)}.`,
        "Each APR counts that offer's points and lender fees as finance charges. Payments shown are principal and interest only; taxes, insurance and any mortgage insurance are extra.",
        "These are the offers you typed, not offers from us. To see what we can do, use the chat questions or the \"Let's chat about it\" button."
      ]);
    };
    wireCalc(sec, d, compute, changed);
  }
};

/* ---------- Cash to close (purchase) ----------
   Stephanie's review (2026-12-09): down payment in $ or %; Jumbo and DSCR loan types; opens in the detailed view; one closing-cost box
   ($4,800 rough estimate); taxes and insurance in dollars a year; an "Escrow account" box explained in plain words (3 months of taxes
   + 3 months of insurance on a purchase); one breakdown box with the total at the bottom. */
const CLOSE_PROG = { conv: ["Conventional", 3], fha: ["FHA", 3.5], va: ["VA", 0], jumbo: ["Jumbo", 10], dscr: ["DSCR", 20] };
const CLOSE_CC = 4800;
// Down payment in dollars, whichever way it was typed
const closeDown = (d) => { const price = +d.price || 0, v = Math.max(0, +d.downPct || 0); return Math.min(price, +d.downUsd ? v : price * Math.min(100, v) / 100); };
const CLOSE = {
  label: "Cash to close", tag: "Cash to close", rateKeys: [],
  title: () => "How much cash you'll need to close",
  intro: () => "Your down payment is only part of it. Add closing costs, the first year of homeowners insurance and the money that starts your escrow account, take off any seller credit, and see about how much to bring to closing.",
  note: "Cash to close is an estimate for buying a home. Closing costs start at a rough $4,800 (lender fees, appraisal, credit report, title, closing and recording, with owner's title insurance paid by the seller, as is usual in Colorado); they vary by state, lender, title company and loan, and your Loan Estimate shows the real figure. Escrows: the first year of homeowners insurance plus about 3 months of property taxes and 3 months of insurance to start your escrow account. Daily interest from closing to the end of that month isn't included because it depends on your rate and closing date. FHA's upfront premium and the VA funding fee are usually added to the loan, not paid in cash. DSCR loans are for rental properties.",
  blank: () => ({ price: "", downPct: 5, downUsd: 0, program: "conv", closing: CLOSE_CC, taxes: "", insurance: "", taxPct: 0.008, insPct: 0.0055, escrow: "", escAuto: true, sellerCredit: 0, deposit: 0 }),
  ask: (d) => askCut(`I'm buying a ${usd.format(+d.price || 0)} home with ${usd.format(closeDown(d))} down. How much cash will I need to close, and how could I lower it?`),
  mount(sec, d, changed) {
    // Links made before Dec 9, 2026 carried itemized fees and taxes/insurance as a percent: carry them over
    const price0 = +d.price || 0;
    if (d.closing === undefined) d.closing = d.lenderFees !== undefined ? (+d.lenderFees || 0) + (+d.thirdParty || 0) + (+d.title || 0) : CLOSE_CC;
    if (d.insPct > 0.05) d.insPct = d.insPct / 100;
    if (d.taxRate !== undefined && d.taxes === undefined) { d.taxPct = (+d.taxRate || 0) / 100; d.taxes = ""; }
    if (d.escAuto === undefined) d.escAuto = true;
    if (price0 && d.taxPct && (d.taxes === "" || d.taxes === undefined)) d.taxes = Math.round(price0 * d.taxPct);
    if (price0 && d.insPct && (d.insurance === "" || d.insurance === undefined)) d.insurance = Math.round(price0 * d.insPct);
    sec.innerHTML = `
      <div class="calc-head"><h2>Your purchase</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Home price", "price", d, { pre: "$", step: 5000 })}
        ${numIn("Down payment", "downPct", d, { suf: "%", step: 0.5, help: "Type it in dollars or as a percent of the price. VA can be 0% down, conventional loans for first-time buyers as little as 3%, FHA 3.5%. Down payment help can cover some or all of it, depending on the area and your qualifications.",
          after: `<div class="pts-unit"><div class="seg" data-seg="downUsd" role="group"><button type="button" data-v="1" aria-pressed="${!!+d.downUsd}">$</button><button type="button" data-v="0" aria-pressed="${!+d.downUsd}">%</button></div><span class="pts-eq" data-hint="downPct"></span></div>` })}
        ${selIn("Loan type", "program", d, Object.entries(CLOSE_PROG).map(([k, [t]]) => [k, t]), "If you're not sure, choose Conventional. Jumbo is for loans above the usual loan limit for the county. DSCR is for a rental property, qualified on its rent.")}
        ${numIn("Closing costs", "closing", d, { pre: "$", step: 100, help: "Everything together: lender fees, appraisal, credit report, title, closing and recording. Your Loan Estimate shows the total. If you don't know it yet, $4,800 is a rough estimate." })}
        ${numIn("Property taxes per year", "taxes", d, { pre: "$", step: 100, help: "Property taxes for a year. If you don't know them, we start at about 0.80% of the price. The listing or the county often shows the real amount." })}
        ${numIn("Homeowners insurance per year", "insurance", d, { pre: "$", step: 100, help: "Homeowners insurance for a year. You pay the first year before closing. If you don't know it, we start at about 0.55% of the price; an insurance agent can quote the real cost." })}
        ${numIn("Escrow account", "escrow", d, { pre: "$", step: 50, hint: true, help: "Most loans have an escrow account. Part of each monthly payment goes into it, and your lender uses it to pay your property taxes and homeowners insurance when they're due. At closing you start it off with about 3 months of taxes and 3 months of insurance, so the money is there when the first bills come. We figure it from your taxes and insurance; change it if your Loan Estimate shows a different amount." })}
        ${numIn("Seller credit", "sellerCredit", d, { pre: "$", step: 500, help: "Money the seller agrees to pay toward your closing costs and escrows, written into the purchase contract. Each loan type limits how much the seller can pay." })}
        ${numIn("Earnest money already paid", "deposit", d, { pre: "$", step: 500, help: "The deposit you paid when your offer was accepted. It counts toward your cash to close, so you bring that much less at closing." })}
      </div>
      <div class="results-head"><h2>What to bring to closing</h2></div>
      <div class="highlights" id="clHl"></div>
      <div class="results-head"><h2>The breakdown</h2></div>
      <div class="charts"><div class="chart"><h3>Cash to close</h3><div id="clRows"></div></div></div>
      ${EX_BOX}`;
    const compute = () => {
      const price = +d.price || 0, prog = CLOSE_PROG[d.program] ? d.program : "conv", [pName, minDown] = CLOSE_PROG[prog];
      // Down payment in dollars or percent: switching converts what's in the box
      const inUsd = !!+d.downUsd, box = sec.querySelector('input[data-k="downPct"]'), af = box && box.closest(".affix");
      if (d._dUnit !== undefined && d._dUnit !== inUsd && price > 0 && d.downPct !== "") {
        d.downPct = inUsd ? Math.round(price * (+d.downPct || 0) / 100) : +((+d.downPct || 0) / price * 100).toFixed(2);
        if (box) box.value = d.downPct;
      }
      d._dUnit = inUsd;
      if (af) { af.classList.toggle("pre", inUsd); af.querySelector("span").textContent = inUsd ? "$" : "%"; box.step = inUsd ? 1000 : 0.5; }
      const down = closeDown(d), dp = price > 0 ? down / price * 100 : 0, base = price - down;
      const up = prog === "fha" ? base * 0.0175 : prog === "va" ? base * (dp >= 10 ? 0.0125 : dp >= 5 ? 0.015 : 0.0215) : 0;
      const loan = base + up;
      const taxYr = d.taxes === "" ? price * (d.taxPct || 0) : +d.taxes || 0, insYr = d.insurance === "" ? price * (d.insPct || 0) : +d.insurance || 0;
      // Escrow account follows taxes and insurance (3 months of each) until someone types their own amount
      const escBox = sec.querySelector('input[data-k="escrow"]');
      if (escBox && document.activeElement === escBox) d.escAuto = false;
      const escAutoAmt = Math.round((taxYr + insYr) * 3 / 12);
      if (d.escAuto) { d.escrow = escAutoAmt; if (escBox) escBox.value = price ? d.escrow : ""; }
      const esc = +d.escrow || 0, cc = +d.closing || 0, escrows = insYr + esc;
      const credit = Math.min(+d.sellerCredit || 0, cc + escrows), total = down + cc + escrows - credit, dep = Math.min(+d.deposit || 0, total);
      setHints(sec, {
        downPct: price > 0 && +d.downPct > 0 ? (inUsd ? `= ${pct(dp, 1)} of the price` : `= ${usd.format(down)}`) : "",
        escrow: d.escAuto ? `3 months of taxes + 3 months of insurance` : `About ${usd.format(escAutoAmt)} for 3 months of each`
      });
      sec.querySelector("#clHl").innerHTML =
        hlBox("Estimated cash to close", usd.format(total), dep ? `bring about ${usd.format(total - dep)} at closing, after your ${usd.format(dep)} earnest money` : "down payment, closing costs and escrows, less any seller credit", "good") +
        hlBox("Down payment", usd.format(down), `${pct(dp, 1)} of ${usd.format(price)}${dp < minDown ? `<br><span class="pill warn">${pName} usually needs at least ${minDown}%</span>` : ""}`) +
        hlBox("Closing costs", usd.format(cc), +d.closing === CLOSE_CC ? "rough estimate: lender, appraisal, title and recording" : "lender, appraisal, title and recording") +
        hlBox("Escrows", usd.format(escrows), d.escAuto ? "1 year of insurance + 3 months of taxes and insurance" : "1 year of insurance + your escrow account");
      sec.querySelector("#clRows").innerHTML = rowsHtml([["Down payment", usd.format(down)], ["Closing costs", usd.format(cc)],
        ["Homeowners insurance, first year", usd.format(insYr)], ["Escrow account (taxes and insurance)", usd.format(esc)],
        credit ? ["Seller credit", "−" + usd.format(credit)] : null, ["Estimated cash to close", usd.format(total), "total"],
        dep ? ["Earnest money already paid", "−" + usd.format(dep)] : null, dep ? ["Bring to closing", usd.format(total - dep), "total"] : null]);
      setExample(sec, [
        `A ${usd.format(price)} home with ${usd.format(down)} (${pct(dp, 1)}) down. ${pName} loan of ${usd.format(loan)}${up ? `, including the ${usd.format(up)} ${prog === "fha" ? "FHA upfront premium" : "VA funding fee"} added to the loan` : ""}${prog === "dscr" ? ", for a rental property" : ""}.`,
        `Closing costs of ${usd.format(cc)}${+d.closing === CLOSE_CC ? ", a rough estimate" : ""}: lender fees, appraisal, credit report, title, closing and recording. Owner's title insurance is assumed paid by the seller.`,
        `Escrows: the first year of homeowners insurance (${usd.format(insYr)}) plus ${usd.format(esc)} to start the escrow account${d.escAuto ? ` (3 months of ${usd.format(taxYr)} a year in property taxes and 3 months of insurance)` : ""}. Daily interest from closing to month end is not included.`,
        credit < (+d.sellerCredit || 0) ? `Seller credit limited to ${usd.format(credit)}, the closing costs and escrows it can pay for.` : "Seller credits are subject to loan program limits."
      ]);
    };
    wireCalc(sec, d, compute, changed);
  }
};

Object.assign(CALCS, { offers: OFFERS, close: CLOSE });
