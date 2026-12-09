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

/* ---------- Cash to close (purchase) ---------- */
const CLOSE = {
  label: "Cash to close", tag: "Cash to close", rateKeys: [],
  title: () => "How much cash you'll need to close",
  intro: () => "Your down payment is only part of it. Add closing costs and the prepaid taxes and insurance that start your escrow account, take off any seller credit, and see about how much to bring to closing.",
  note: "Cash to close is an estimate for buying a home you'll live in. Closing costs start at typical Colorado figures (owner's title insurance paid by the seller, as is usual there); fees vary by state, lender, title company and loan. Prepaids: the first year of homeowners insurance plus months of insurance and property taxes held in escrow. Daily interest from closing to the end of that month isn't included because it depends on your rate and closing date. FHA's upfront premium and the VA funding fee are usually added to the loan, not paid in cash.",
  blank: () => ({ price: "", downPct: 5, program: "conv", lenderFees: 1495, thirdParty: 950, title: 1550, taxRate: 0.8, insPct: 0.55, reserveMo: 3, sellerCredit: 0, deposit: 0 }),
  ask: (d) => askCut(`I'm buying a ${usd.format(+d.price || 0)} home with ${pct(+d.downPct || 0, 1)} down. How much cash will I need to close, and how could I lower it?`),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>Your purchase</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Home price", "price", d, { pre: "$", step: 5000 })}
        ${numIn("Down payment", "downPct", d, { suf: "% of price", step: 0.5, help: "Some loans need very little down: VA can be 0%, conventional loans for first-time buyers as little as 3%, and FHA 3.5%. Down payment help can cover some or all of it, depending on the area and your qualifications." })}
        ${selIn("Loan type", "program", d, [["conv", "Conventional"], ["fha", "FHA"], ["va", "VA"]])}
        ${numIn("Seller credit", "sellerCredit", d, { pre: "$", step: 500, help: "Money the seller agrees to pay toward your closing costs and prepaids, written into the purchase contract. Each loan type limits how much the seller can pay." })}
        ${numIn("Earnest money already paid", "deposit", d, { pre: "$", step: 500, help: "The deposit you paid when your offer was accepted. It counts toward your cash to close, so you bring that much less at closing." })}
        ${numIn("Lender fees", "lenderFees", d, { pre: "$", step: 100, help: "Underwriting, processing and any points. Change it to match your Loan Estimate." })}
        ${numIn("Appraisal and credit report", "thirdParty", d, { pre: "$", step: 50, help: "The appraisal (often $600 to $900) and the credit report. Paid to outside companies." })}
        ${numIn("Title, closing and recording", "title", d, { pre: "$", step: 50, help: "The lender's title insurance policy, the title company's closing fee, recording the deed and loan, and small title and county fees. Transfer taxes vary by state and are low in Colorado." })}
        ${numIn("Property tax rate", "taxRate", d, { suf: "% / yr", step: 0.05, help: "Property taxes as a percent of the price each year. We start at 0.80%." })}
        ${numIn("Homeowners insurance", "insPct", d, { suf: "% of price / yr", step: 0.05, help: "We start at 0.55% of the price a year. An insurance agent can quote the real cost." })}
        ${numIn("Months held in escrow", "reserveMo", d, { suf: "months", step: 1, help: "Months of taxes and insurance the lender collects at closing to start your escrow account. Often 2 to 3 months for a purchase." })}
      </div>
      <div class="results-head"><h2>What to bring to closing</h2></div>
      <div class="highlights" id="clHl"></div>
      <div class="results-head"><h2>The breakdown</h2></div>
      <div class="charts"><div class="chart"><h3>Cash to close</h3><div id="clRows"></div></div>
        <div class="chart"><h3>Prepaids and escrow</h3><div id="clPp"></div></div></div>
      ${EX_BOX}`;
    const compute = () => {
      const price = +d.price || 0, dp = Math.max(0, Math.min(100, +d.downPct || 0)), down = price * dp / 100, base = price - down;
      const up = d.program === "fha" ? base * 0.0175 : d.program === "va" ? base * (dp >= 10 ? 0.0125 : dp >= 5 ? 0.015 : 0.0215) : 0;
      const loan = base + up;
      const cc = (+d.lenderFees || 0) + (+d.thirdParty || 0) + (+d.title || 0) + price * 0.0001; // Colorado documentary fee: $0.01 per $100
      const insYr = price * (+d.insPct || 0) / 100, taxYr = price * (+d.taxRate || 0) / 100, mo = +d.reserveMo || 0;
      const pp = insYr + insYr / 12 * mo + taxYr / 12 * mo;
      const credit = Math.min(+d.sellerCredit || 0, cc + pp), total = down + cc + pp - credit, dep = Math.min(+d.deposit || 0, total);
      const minDown = d.program === "fha" ? 3.5 : d.program === "va" ? 0 : 3;
      sec.querySelector("#clHl").innerHTML =
        hlBox("Estimated cash to close", usd.format(total), dep ? `bring about ${usd.format(total - dep)} at closing, after your ${usd.format(dep)} earnest money` : "down payment, closing costs and prepaids, less any seller credit", "good") +
        hlBox("Down payment", usd.format(down), `${pct(dp, 1)} of ${usd.format(price)}${dp < minDown ? `<br><span class="pill warn">${d.program === "fha" ? "FHA" : "Conventional"} usually needs at least ${minDown}%</span>` : ""}`) +
        hlBox("Closing costs", usd.format(cc), "lender, appraisal, title and recording") +
        hlBox("Prepaids and escrow", usd.format(pp), `1 year of insurance + ${mo} months of taxes and insurance`);
      sec.querySelector("#clRows").innerHTML = rowsHtml([["Down payment", usd.format(down)], ["Lender fees", usd.format(+d.lenderFees || 0)], ["Appraisal and credit report", usd.format(+d.thirdParty || 0)],
        ["Title, closing and recording", usd.format((+d.title || 0) + price * 0.0001)], ["Prepaids and escrow", usd.format(pp)],
        credit ? ["Seller credit", "−" + usd.format(credit)] : null, ["Estimated cash to close", usd.format(total), "total"],
        dep ? ["Earnest money already paid", "−" + usd.format(dep)] : null, dep ? ["Bring to closing", usd.format(total - dep), "total"] : null]);
      sec.querySelector("#clPp").innerHTML = rowsHtml([["Homeowners insurance, first year", usd.format(insYr)], [`Insurance held in escrow (${mo} mo)`, usd.format(insYr / 12 * mo)], [`Property taxes held in escrow (${mo} mo)`, usd.format(taxYr / 12 * mo)], ["Total", usd.format(pp), "total"]]);
      setExample(sec, [
        `A ${usd.format(price)} home with ${pct(dp, 1)} (${usd.format(down)}) down. ${d.program === "fha" ? "FHA" : d.program === "va" ? "VA" : "Conventional"} loan of ${usd.format(loan)}${up ? `, including the ${usd.format(up)} ${d.program === "fha" ? "FHA upfront premium" : "VA funding fee"} added to the loan` : ""}.`,
        `Closing costs: ${usd.format(+d.lenderFees || 0)} lender fees, ${usd.format(+d.thirdParty || 0)} appraisal and credit report, ${usd.format(+d.title || 0)} title, closing and recording, plus Colorado's documentary fee. Owner's title insurance is assumed paid by the seller.`,
        `Prepaids: homeowners insurance at ${pct(+d.insPct || 0, 2)} of the price a year, property taxes at ${pct(+d.taxRate || 0, 2)}, ${mo} months of each held in escrow. Daily interest from closing to month end is not included.`,
        credit < (+d.sellerCredit || 0) ? `Seller credit limited to ${usd.format(credit)}, the closing costs and prepaids it can pay for.` : "Seller credits are subject to loan program limits."
      ]);
    };
    wireCalc(sec, d, compute, changed);
  }
};

Object.assign(CALCS, { offers: OFFERS, close: CLOSE });
