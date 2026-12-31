/* Four more new-website calculators (body.newsite only), Dec 27, 2026 (David: get them ready for the website, he sees each one first):
   - bah:      Military housing allowance.  workspace.html?tool=bah
   - power:    Buying power.                workspace.html?tool=power
   - refi:     Future refinance.            workspace.html?tool=refi     (new: on client links it lives inside the Loan comparison)
   - reinvest: Reinvest the difference.     workspace.html?tool=reinvest
   They stay out of tool=all until David approves them (SITE4_HOLD). The staff workspace and client links keep the versions in
   calcs-more.js, with the same numbers as before. Same advertising rules as calcs-site.js: an APR beside every rate for a new loan,
   "Example only" with the loan behind the numbers, no lender names. Two rules of their own:
   - Future refinance never says rates will fall. The person picks a "what if", and it says when a refinance would NOT be worth it.
   - The military page never looks like it comes from the VA or the military (Regulation N, 12 CFR 1014.3). */

const SITE4_HOLD = ["bah", "power", "refi", "reinvest"];
SITE_PREVIEW.push(...SITE4_HOLD);
SITE_LABEL.refi = "Future refinance";

const NOT_GOV = "That Mortgage Couple is not affiliated with, endorsed by or acting for the VA, the U.S. military or any government agency.";
// Buttons with their own words (segIn puts one unit after every number)
const segPick = (k, d, opts) => `<div class="seg" data-seg="${k}" role="group">${opts.map(([v, t]) => `<button type="button" data-v="${v}" aria-pressed="${+d[k] === v}">${t}</button>`).join("")}</div><input type="hidden" data-k="${k}">`;
const askSeg = (label, k, d, opts, help) => `<div class="f wide pts-q"><span class="lab">${label}${infoBtn(label)}</span>${segPick(k, d, opts)}${helpBox(help)}</div>`;
const spanTxt = (m) => m < 24 ? `${m} month${m === 1 ? "" : "s"}` : `about ${(m / 12).toFixed(1).replace(/\.0$/, "")} years`;
// What one dollar of a loan costs a month
const perLoan = (rate, term) => { const r = rate / 1200, n = term * 12; return r ? r / (1 - Math.pow(1 + r, -n)) : 1 / n; };

// Give a calculator a website version (its own words and layout) and leave the staff and client-link version as it is
function siteVersion(kind, v) {
  const m = CALCS[kind], old = { title: m.title, intro: m.intro, note: m.note, blank: m.blank, ask: m.ask, mount: m.mount };
  ["title", "intro", "blank", "ask"].forEach((k) => { if (v[k]) m[k] = (...a) => (isNewSite() ? v[k] : old[k])(...a); });
  Object.defineProperty(m, "note", { configurable: true, enumerable: true, get: () => isNewSite() ? v.note : old.note });
  m.mount = function (sec, d, changed) { return isNewSite() ? v.mount.call(this, sec, d, changed) : old.mount.call(this, sec, d, changed); };
}

/* ---------- Military housing allowance ---------- */
// Everything the page shows, for the home price the allowance covers (rounded down to the nearest $1,000)
function bahAt(d) {
  const budget = (+d.bah || 0) + (+d.extra || 0), rate = +d.rate || 0, term = +d.term || 30, fee = +d.fee || 0;
  const ti = ((+d.tax || 0) + (+d.ins || 0)) / 1200, hoa = +d.hoa || 0;
  const price = Math.max(0, Math.floor((budget - hoa) / ((1 + fee / 100) * perLoan(rate, term) + ti) / 1000) * 1000), loan = price * (1 + fee / 100);
  const pi = pmtC(loan, rate, term), tax = price * (+d.tax || 0) / 1200, ins = price * (+d.ins || 0) / 1200;
  const yrs = +d.yrs || 3, value = price * Math.pow(1 + (+d.appr || 0) / 100, yrs), owe = balAfter(loan, rate, term, yrs * 12), sell = value * (+d.sell || 0) / 100;
  return { budget, rate, term, fee, price, loan, feeUsd: loan - price, pi, tax, ins, hoa, total: pi + tax + ins + hoa, yrs, value, owe, sell, keep: value - owe - sell,
    cash: (+d.closing || 0) + price * (+d.ins || 0) / 100 + (tax + ins) * 3 };
}
siteVersion("bah", {
  title: () => "What home could your housing allowance cover?",
  intro: () => "Your Basic Allowance for Housing (BAH) can go toward rent, or toward a home of your own. See the price it could cover with a VA loan, what you'd still need in cash, and what you might walk away with when it's time to move.",
  note: "Military housing allowance: a VA loan with no down payment and the VA funding fee added to the loan. Payment = principal and interest, estimated property taxes, homeowners insurance and HOA. VA loans have no monthly mortgage insurance. Home value growth and selling costs are estimates, and repairs aren't included. The military sets BAH by duty station, pay grade and whether you have dependents. " + NOT_GOV,
  blank: () => ({ bah: "", extra: 0, rate: "", term: 30, fee: 2.15, tax: 0.8, ins: 0.55, hoa: 0, closing: CLOSE_CC, appr: 3, sell: 6, yrs: 3 }),
  ask: (d) => askCut(`My housing allowance (BAH) is ${usd.format(+d.bah || 0)} a month. What home could I buy with a VA loan?`),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>Your allowance</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Monthly allowance (BAH)", "bah", d, { pre: "$", step: 50, help: `It's on your Leave and Earnings Statement (LES). To look up a new duty station, use the official <a href="https://www.travel.dod.mil/Allowances/Basic-Allowance-for-Housing/BAH-Rate-Lookup/" target="_blank" rel="noopener">BAH rate lookup</a>. Rates change every January 1.` })}
        ${numIn("Extra you'd add each month", "extra", d, { pre: "$", step: 50, help: "Optional: anything you'd put toward the house payment on top of your BAH." })}
        ${selIn("VA funding fee", "fee", d, [[2.15, "First VA loan · 2.15%"], [3.3, "Used VA before · 3.3%"], [0, "Exempt · none"]], "A one-time VA fee, added to the loan here. With less than 5% down it's 2.15% the first time you use a VA loan and 3.3% after that. You don't pay it if you receive VA compensation for a service-connected disability, are on active duty with a Purple Heart, or in a few other cases.")}
        ${numIn("Interest rate", "rate", d, { suf: "%", step: 0.125, help: "x" })}
        ${termIn(d, [[30, "30 years"], [20, "20 years"], [15, "15 years"]])}
        ${askSeg("How long until you might move?", "yrs", d, [[2, "2 yrs"], [3, "3 yrs"], [5, "5 yrs"], [7, "7 yrs"], [10, "10 yrs"]], "Your best estimate at your next set of orders. A short stay leaves less time to build equity and earn back the cost of selling.")}
        ${numIn("Property taxes", "tax", d, { suf: "% / yr", step: 0.05, help: "A year of property taxes as a percent of the price. It varies a lot by county and state." })}
        ${numIn("Homeowners insurance", "ins", d, { suf: "% / yr", step: 0.05, help: "A year of homeowners insurance as a percent of the price." })}
        ${numIn("HOA per month", "hoa", d, { pre: "$", step: 25, help: "Monthly homeowners association dues, if the home has them." })}
        ${numIn("Closing costs", "closing", d, { pre: "$", step: 100, help: "Lender fees, appraisal, title and recording. $4,800 is a rough estimate. The seller can agree to pay some or all of it." })}
        ${numIn("Home value growth", "appr", d, { suf: "% / yr", step: 0.25, min: -10, help: "An estimate. Home values can also fall: try 0% or a negative number to see what that does." })}
        ${numIn("Cost to sell", "sell", d, { suf: "% of price", step: 0.5, help: "Agents, title and other costs when you sell. 6% is a common estimate." })}
      </div>
      <div class="results-head"><h2>What your allowance could cover</h2></div>
      <div class="highlights" id="bhHl"></div>
      <div class="results-head"><h2>Where the monthly payment goes</h2></div>
      <div class="table-wrap"><table id="bhTable"></table></div>`;
    const compute = () => {
      const hl = sec.querySelector("#bhHl"), tb = sec.querySelector("#bhTable"), x = bahAt(d);
      if (!rateIs(d.rate) || !(x.budget > 0)) { hl.innerHTML = ""; tb.innerHTML = ""; return; }
      if (!(x.price > 0)) { hl.innerHTML = hlBox("Home price it could cover", "Not enough yet", "The HOA dues use up the whole amount. Try lower dues or add to your monthly amount.", "good"); tb.innerHTML = ""; return; }
      hl.innerHTML =
        hlBox("Home price it could cover", `About ${usd.format(x.price)}`, `with a VA loan and no down payment, for ${usd.format(x.total)}/mo including taxes and insurance`, "good", `This is what ${usd.format(x.budget)} a month pays for, not a loan approval. How much you qualify for also depends on your other income, debts and credit, and your Certificate of Eligibility from the VA.`) +
        hlBox("Cash you'd still need", `About ${usd.format(x.cash)}`, "closing costs, the first year of insurance and starting your escrow account. The seller may agree to pay some of it.") +
        hlBox(`If you sell in ${x.yrs} years`, x.keep >= 0 ? `About ${usd.format(x.keep)}` : `About ${usd.format(-x.keep)} short`,
          x.keep >= 0 ? `yours after paying off the loan and ${usd.format(x.sell)} in selling costs, if values grow ${pct(+d.appr || 0, 2)} a year` : `you'd owe more than the sale brings in after ${usd.format(x.sell)} in selling costs. Staying longer or renting it out may work better.`) +
        hlBox("If you rent instead", "No equity", `about ${usd.format(x.budget * 12 * x.yrs)} goes to rent over ${x.yrs} years. You also skip repairs, closing costs and selling costs.`);
      const row = (k, v, c) => `<tr${c ? ` class="${c}"` : ""}><td>${k}</td><td>${v}</td></tr>`;
      tb.innerHTML = `<thead><tr><th>Each month</th><th>Amount</th></tr></thead><tbody>${row("Principal and interest", usd2(x.pi)) + row("Property taxes (estimate)", usd2(x.tax)) + row("Homeowners insurance (estimate)", usd2(x.ins)) + (x.hoa ? row("HOA", usd2(x.hoa)) : "") + row("Mortgage insurance", "None on VA loans") + row("Total", usd2(x.total), "strong")}</tbody>`;
    };
    wireCalc(sec, d, compute, changed);
  }
});
FEE_LOAN.bah = ["fees", (d) => bahAt(d).loan];
siteify("bah", {
  rateKeys: ["rate"], what: "what your allowance could cover", est: () => "va",
  loans: (d) => { const x = bahAt(d); return x.price > 0 ? [{ k: "rate", loan: x.loan, term: x.term, fin: x.feeUsd, what: `on a ${usd.format(x.price)} home with no down payment${x.feeUsd ? `, including the ${usd.format(x.feeUsd)} VA funding fee` : ""}` }] : []; },
  lines: (d, loans) => [...loans.map((L) => loanLine("VA loan", L, d.rate)), feesLine(d, "fees", loans[0] && loans[0].fin ? " and the VA funding fee" : ""),
    `Assumes full VA entitlement, property taxes of ${pct(+d.tax || 0, 2)} and homeowners insurance of ${pct(+d.ins || 0, 2)} of the price a year. Home values are not guaranteed to grow.`, NOT_GOV]
});

/* ---------- Buying power ----------
   Holds the whole payment (principal, interest, taxes, insurance, HOA) and the down payment in dollars, and moves the rate. */
const powDownRead = (d) => amtRead(d.downPct, +d.price || 0, 100);
const powDown = (d) => { const p = +d.price || 0, r = powDownRead(d); return Math.min(p, r.unit === "pct" ? p * Math.min(100, r.num) / 100 : r.usd); };
function powAt(d, rate) {
  const price = +d.price || 0, down = powDown(d), term = +d.term || 30, ti = ((+d.tax || 0) + (+d.ins || 0)) / 1200, hoa = +d.hoa || 0, loan = price - down;
  const pay = pmtC(loan, rate, term) + price * ti + hoa, budget = pmtC(loan, +d.rate || 0, term) + price * ti + hoa, k = perLoan(rate, term);
  return { rate, price, down, loan, term, pay, budget, buys: Math.max(0, (budget - hoa + down * k) / (k + ti)) };
}
const near1k = (v) => usd.format(Math.round(v / 1000) * 1000);
siteVersion("power", {
  title: () => "How much home does your payment buy?",
  intro: () => "When rates move, so does the price you can shop at. Type a home price you have in mind and see what the same monthly payment could buy if rates were a little higher or lower.",
  note: "Buying power: keeps the same monthly payment (principal, interest, property taxes, homeowners insurance and HOA) and the same down payment in dollars, and changes only the rate. Mortgage insurance is not included. The higher and lower rates are what-ifs, not a forecast.",
  blank: () => ({ price: "", downPct: "", rate: "", term: 30, step: 0.25, tax: 0.8, ins: 0.55, hoa: 0 }),
  ask: (d) => askCut(`I'm looking at homes around ${usd.format(+d.price || 0)} with ${usd.format(powDown(d))} down. How would a change in rates affect what I can buy?`),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>The home you have in mind</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Home price", "price", d, { pre: "$", step: 5000 })}
        ${amtIn("Down payment", "downPct", d, { help: "A dollar amount (like 40,000) or a percent of the price (like 10). We keep the same dollars down at every rate." })}
        ${numIn("Interest rate today", "rate", d, { suf: "%", step: 0.125, help: "x" })}
        ${termIn(d, [[30, "30 years"], [20, "20 years"], [15, "15 years"]])}
        <div class="f"><span class="lab">Rate steps in the table</span>${segPick("step", d, [[0.125, "1/8%"], [0.25, "1/4%"], [0.5, "1/2%"]])}</div>
        ${numIn("Property taxes", "tax", d, { suf: "% / yr", step: 0.05, help: "A year of property taxes as a percent of the price." })}
        ${numIn("Homeowners insurance", "ins", d, { suf: "% / yr", step: 0.05, help: "A year of homeowners insurance as a percent of the price." })}
        ${numIn("HOA per month", "hoa", d, { pre: "$", step: 25, help: "Monthly homeowners association dues, if the home has them." })}
      </div>
      <div class="results-head"><h2>Same payment, different rate</h2></div>
      <div class="highlights" id="pwHl"></div>
      <div class="results-head"><h2>Rate by rate</h2></div>
      <div class="table-wrap"><table id="pwTable"></table></div>`;
    const compute = () => {
      const hl = sec.querySelector("#pwHl"), tb = sec.querySelector("#pwTable"), price = +d.price || 0, dr = powDownRead(d), rate = +d.rate || 0;
      amtShow(sec, "downPct", dr.blank || !price ? "" : dr.unit === "pct" ? `= ${usd.format(powDown(d))}` : `= ${pct(powDown(d) / price * 100, 1)} of the price`,
        dr.blank || !price ? "" : dr.usd > price ? "That's more than the home price. Please check this number." : dr.guessed && dr.unit === "usd" && dr.num < 1000 ? `Did you mean $${dr.num.toLocaleString("en-US")} down? Please check this number.` : "");
      const now = powAt(d, rate);
      if (!rateIs(d.rate) || !(now.loan > 0)) { hl.innerHTML = ""; tb.innerHTML = ""; return; }
      const up = powAt(d, rate + 0.5), dn = powAt(d, Math.max(0.5, rate - 0.5));
      hl.innerHTML =
        hlBox("A 0.5% rate change moves your price by", `About ${near1k((dn.buys - up.buys) / 2)}`, `At ${pct(rate)}, a ${usd.format(price)} home is ${usd.format(now.budget)}/mo with taxes and insurance. That same payment buys about ${near1k(up.buys)} at ${pct(up.rate)} or ${near1k(dn.buys)} at ${pct(dn.rate)}.`, "good") +
        hlBox(`If rates were ${pct(up.rate)}`, `${near1k(price - up.buys)} less home`, `or ${usd.format(up.pay - now.pay)}/mo more for the same home`) +
        hlBox(`If rates were ${pct(dn.rate)}`, `${near1k(dn.buys - price)} more home`, `or ${usd.format(now.pay - dn.pay)}/mo less for the same home`);
      const fees = +d.fees || 0, step = +d.step || 0.25, rows = [-3, -2, -1, 0, 1, 2, 3].map((k) => rate + k * step).filter((r) => r > 0.5).map((r) => powAt(d, r));
      tb.innerHTML = `<thead><tr><th>Rate</th><th>Payment on ${usd.format(price)}</th><th>Change</th><th>Price the same payment buys</th></tr></thead><tbody>
        ${rows.map((x) => { const same = Math.abs(x.rate - rate) < 1e-9, df = x.pay - now.pay;
          return `<tr${same ? ' class="strong"' : ""}><td>${pct(x.rate)}${same ? " (today)" : ""}<span class="est">APR ${aprTxt(aprFixed(x.loan, x.rate, x.term, fees))}</span></td><td>${usd.format(x.pay)}/mo</td><td>${same ? "–" : (df > 0 ? "+" : "−") + usd.format(Math.abs(df))}</td><td>${same ? usd.format(price) : near1k(x.buys)}</td></tr>`; }).join("")}</tbody>`;
    };
    wireCalc(sec, d, compute, changed);
  }
});
FEE_LOAN.power = ["fees", (d) => powAt(d, +d.rate || 0).loan];
siteify("power", {
  rateKeys: ["rate"], what: "what your payment buys", est: (d) => termKind(d.term),
  loans: (d) => { const x = powAt(d, +d.rate || 0); return x.loan > 0 ? [{ k: "rate", loan: x.loan, term: x.term, what: `on a ${usd.format(x.price)} home with ${usd.format(x.down)} (${pct(x.price ? x.down / x.price * 100 : 0, 1)}) down` }] : []; },
  lines: (d, loans) => [...loans.map((L) => loanLine("The loan", L, d.rate)), feesLine(d, "fees"),
    loans[0] && powDown(d) < (+d.price || 0) * 0.2 - 0.5 ? "With less than 20% down, many loans also have mortgage insurance, which would raise the payment. It isn't included here." : "",
    "The other rates in the table are what-ifs, not a forecast or an offer. Buying power is about the payment, not a loan approval."]
});

/* ---------- Future refinance ----------
   Everything is compared as money out plus what's still owed, so starting a new 30 years never looks better than it is. */
const REFI_DROPS = [0.5, 0.75, 1, 1.5, 2];
function refiAt(d, drop) {
  const bal = +d.bal || 0, cur = +d.curRate || 0, left = Math.max(1, Math.round((+d.yrsLeft || 0) * 12)), at = Math.round((+d.when || 0) * 12), old = left - at;
  if (!(bal > 0) || !(cur > 0) || old < 12) return null;
  const pay = bal * perLoan(cur, left / 12), run = (b, r, p, m) => { const i = r / 1200, g = Math.pow(1 + i, m); return Math.max(0, i ? b * g - p * (g - 1) / i : b - p * m); };
  const owed = run(bal, cur, pay, at), cost = +d.cost || 0, roll = String(d.roll) !== "0", rate = cur - drop, term = +d.term || 30, n = term * 12;
  if (!(rate > 0)) return null;
  const loan = owed + (roll ? cost : 0), p2 = loan * perLoan(rate, term), cash = roll ? 0 : cost;
  // Ahead after m months of the new loan: what the old loan would have taken (paid + still owed) less what the new one takes
  const ahead = (m) => { const a = Math.min(m, old), b = Math.min(m, n); return pay * a + run(owed, cur, pay, a) - (cash + p2 * b + run(loan, rate, p2, b)); };
  let be = null; for (let m = 1; m <= Math.max(old, n); m++) if (ahead(m) >= 0) { be = m; break; }
  return { pay, owed, cost, roll, rate, term, loan, p2, save: pay - p2, ahead, be, old, n, intOld: pay * old - owed, intNew: p2 * n - loan + cost, apr: aprFixed(loan, rate, term, cost) };
}
// The highest rate (in eighths) that comes out ahead by the time they'd be done with the new loan
function refiTarget(d) {
  const cur = +d.curRate || 0, H = (+d.keep || 5) * 12;
  for (let r = Math.ceil(cur * 8 - 1e-9) / 8 - 0.125; r >= 1; r -= 0.125) { const x = refiAt(d, cur - r); if (!x) return null; if (x.ahead(H) >= 0 && x.save > 0) return r; }
  return null;
}
const REFI = {
  label: "Future refinance", tag: "Future refinance", rateKeys: ["curRate"],
  title: () => "When would a refinance be worth it?",
  intro: () => "Nobody knows where rates will go. What you can know is the rate that would make refinancing worth it for your loan. See that number, what a lower rate could save, and how long the costs take to earn back.",
  note: "Future refinance: compares keeping your loan with replacing it by a new fixed-rate loan, counting closing costs, every payment and what's still owed. Principal and interest only; taxes, insurance and mortgage insurance are left out. The lower rates are what-ifs, not a forecast. Refinancing depends on your credit, income and home value at that time.",
  blank: () => ({ bal: "", curRate: "", yrsLeft: "", when: 0, drop: 1, keep: 5, term: 30, cost: 4000, roll: 1 }),
  ask: (d) => askCut(`I owe ${usd.format(+d.bal || 0)} at ${pct(+d.curRate || 0)} with ${+d.yrsLeft || 0} years left. What rate would make a refinance worth it?`),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>Your loan</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Loan balance", "bal", d, { pre: "$", step: 5000, help: "What you owe now, from your mortgage statement. Buying a home? Use the loan amount you're planning." })}
        ${numIn("Your interest rate", "curRate", d, { suf: "%", step: 0.125, help: "The rate on the loan you have, or the one you're planning to take." })}
        ${numIn("Years left on the loan", "yrsLeft", d, { suf: "years", step: 1, help: "Buying now? Use the full term, like 30." })}
        ${askSeg("When might you refinance?", "when", d, [[0, "Now"], [1, "1 yr"], [2, "2 yrs"], [3, "3 yrs"], [5, "5 yrs"]], "We pay your balance down to that point first. It's only a what-if: pick any time you like.")}
        ${askSeg("What if your new rate were lower by", "drop", d, REFI_DROPS.map((v) => [v, v + "%"]), "Compared with the rate you have. This isn't a prediction: rates may not fall this much, or at all.")}
        ${askSeg("How long would you keep the new loan?", "keep", d, [[3, "3 yrs"], [5, "5 yrs"], [7, "7 yrs"], [10, "10 yrs"]], "Until you'd sell, move or refinance again. The longer you keep it, the more time it has to earn back the closing costs.")}
        ${termIn(d, [[30, "30 years"], [20, "20 years"], [15, "15 years"]])}
        ${numIn("Closing costs", "cost", d, { pre: "$", step: 100, help: "Lender fees, appraisal, title and recording. $4,000 is a rough estimate for a refinance with no points. Money for a new escrow account isn't counted, because it stays yours." })}
        ${selIn("Paying the closing costs", "roll", d, [[1, "Added to the new loan"], [0, "Paid in cash"]], "Adding them to the loan means less cash now, and you pay interest on them.")}
      </div>
      <div class="rate-ask" data-rateask hidden><b>Type your interest rate above to see when a refinance would be worth it.</b></div>
      <div class="results-head"><h2>When it would be worth it</h2></div>
      <div class="highlights" id="rfHl"></div>
      <div class="results-head"><h2>What different rates would do</h2></div>
      <div class="table-wrap"><table id="rfTable"></table></div>
      ${EX_BOX}`;
    const compute = () => {
      const hl = sec.querySelector("#rfHl"), tb = sec.querySelector("#rfTable"), has = rateIs(d.curRate); rateGate(sec, has);
      const cur = +d.curRate || 0, x = has ? refiAt(d, +d.drop || 1) : null;
      if (!x) {
        const short = has && +d.bal > 0 && +d.yrsLeft > 0; tb.innerHTML = "";
        hl.innerHTML = short ? hlBox("Refinancing then", "Not a fit", +d.yrsLeft - +d.when < 1 ? "The loan would be paid off, or nearly, by then. Try an earlier time." : "That would take the rate below zero. Pick a smaller drop.", "good") : "";
        setExample(sec, ["Type your balance, rate and years left to see when a refinance would be worth it."]); return;
      }
      const t = refiTarget(d), H = (+d.keep || 5) * 12, a = x.ahead(H), when = +d.when ? `in ${d.when} year${+d.when === 1 ? "" : "s"}` : "now", more = x.intNew - x.intOld;
      const longer = x.n > x.old + 1;
      hl.innerHTML =
        hlBox("A refinance starts to be worth it at", t ? `About ${pct(t)}` : "Hard to say yes", t ? `${pct(cur - t)} below your ${pct(cur)}. At that rate or lower, you'd come out ahead within ${d.keep} years, closing costs included.` : `With this balance, a lower rate doesn't earn back ${usd.format(x.cost)} in closing costs within ${d.keep} years.`, "good",
          `We look for the highest rate where the new loan costs you less than keeping your old one, ${d.keep} years after refinancing. We count the closing costs, every payment and what you'd still owe, so a lower payment that only comes from stretching out the loan doesn't count as savings. This isn't a prediction that rates will get there.`) +
        hlBox(`At ${pct(x.rate)}, refinancing ${when}`, x.save > 0.5 ? `${usd.format(x.save)}/mo lower` : `${usd.format(-x.save)}/mo higher`, `${usd.format(x.pay)} now, ${usd.format(x.p2)} after (principal and interest)<br>APR ${aprTxt(x.apr)}`) +
        hlBox("Earning back the costs", x.be ? `${spanTxt(x.be)[0].toUpperCase() + spanTxt(x.be).slice(1)}` : "Never", a >= 0 ? `Keep it ${d.keep} years and you're about ${usd.format(a)} ahead.` : `Keep it only ${d.keep} years and you're about ${usd.format(-a)} behind.`) +
        hlBox("Interest if you keep it to the end", more > 0 ? `${usd.format(more)} more` : `${usd.format(-more)} less`, more > 0 ? `${longer ? `because you'd be paying for ${spanTxt(x.n - x.old).replace("about ", "")} longer. ` : ""}Pay extra each month, or pick a shorter term, to avoid it.` : "in interest and closing costs than your loan has left");
      const rows = [...new Set([...REFI_DROPS, +d.drop || 1])].sort((p, q) => p - q).map((v) => [v, refiAt(d, v)]).filter((r) => r[1]);
      tb.innerHTML = `<thead><tr><th>If the new rate were</th><th>Payment</th><th>Change</th><th>Costs earned back in</th></tr></thead><tbody>
        ${rows.map(([v, y]) => `<tr${v === +d.drop ? ' class="strong"' : ""}><td>${pct(y.rate)}<span class="est">APR ${aprTxt(y.apr)}</span></td><td>${usd.format(y.p2)}/mo</td><td>${y.save > 0 ? "−" : "+"}${usd.format(Math.abs(y.save))}</td><td>${y.be ? spanTxt(y.be) : "Never"}</td></tr>`).join("")}</tbody>`;
      setExample(sec, [
        `The loan you have: ${usd.format(+d.bal)} at the ${pct(cur)} rate you entered, ${+d.yrsLeft} years left, ${usd2(x.pay)}/mo principal and interest.${+d.when ? ` In ${d.when} year${+d.when === 1 ? "" : "s"} you'd owe about ${usd.format(x.owed)}.` : ""}`,
        `The what-if refinance: ${usd.format(x.loan)}, ${x.term}-year fixed at ${pct(x.rate)}${x.roll && x.cost ? `, including ${usd.format(x.cost)} in closing costs` : ""}. ${x.n} payments of ${usd2(x.p2)} principal and interest. Estimated APR ${aprTxt(x.apr)}, counting ${usd.format(x.cost)} in closing costs.`,
        "The lower rates are what-ifs, not offers and not a forecast. Rates may stay the same or go up.",
        "Taxes, homeowners insurance and mortgage insurance are extra and aren't in these payments. FHA and VA refinances can have their own fees."
      ]);
    };
    wireCalc(sec, d, compute, changed);
  }
};
CALCS.refi = REFI;

/* ---------- Reinvest the difference ---------- */
const growTo = (mo, lump, yearly, yrs) => { const r = yearly / 1200, n = yrs * 12, g = Math.pow(1 + r, n); return lump * g + (r ? mo * (g - 1) / r : mo * n); };
siteVersion("reinvest", {
  title: () => "What could the difference grow to?",
  intro: () => "Choosing a lower payment, paying off a debt or refinancing can free up money every month. See what it could add up to in savings, or invested over time.",
  note: "Reinvest the difference: monthly deposits and any one-time amount grow at the yearly rates shown, compounded monthly. Growth is hypothetical, not a promise. Investments can lose value. Taxes, investment fees and inflation are not included. This is general information, not investment advice; we're mortgage professionals, so please talk with a financial advisor about investing.",
  blank: () => ({ monthly: "", lump: "", yrs: 10, save: 2, ret: 6 }),
  ask: (d) => askCut(`If my mortgage payment were ${usd.format(+d.monthly || 0)} a month lower, what would you do with the difference?`),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>The money you'd free up</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Freed up each month", "monthly", d, { pre: "$", step: 25, help: "For example, how much lower one loan's payment is than another's." })}
        ${numIn("One-time amount", "lump", d, { pre: "$", step: 500, help: "Optional: cash you keep by bringing less to closing, for example." })}
        ${askSeg("How long would you keep it up?", "yrs", d, [[5, "5 yrs"], [10, "10 yrs"], [15, "15 yrs"], [20, "20 yrs"], [30, "30 yrs"]], "Time does most of the work: growth earns its own growth.")}
        ${numIn("Savings account earns", "save", d, { suf: "% / yr", step: 0.25, help: "We start at 2%. Your bank's rate may be higher or lower." })}
        ${numIn("Investments earn", "ret", d, { suf: "% / yr", step: 0.25, min: -10, help: "An estimate, and never guaranteed. We start at 6%. Investments go up and down, so try a lower number too, even a negative one." })}
      </div>
      <div class="results-head"><h2>What it could grow to</h2></div>
      <div class="highlights" id="riHl"></div>
      <div class="results-head"><h2>Year by year</h2></div>
      <div class="table-wrap"><table id="riTable"></table></div>`;
    const compute = () => {
      const hl = sec.querySelector("#riHl"), tb = sec.querySelector("#riTable"), mo = +d.monthly || 0, lump = +d.lump || 0, yrs = +d.yrs || 10, s = +d.save || 0, r = +d.ret || 0;
      if (!(mo > 0) && !(lump > 0)) { hl.innerHTML = ""; tb.innerHTML = ""; return; }
      const put = (y) => lump + mo * y * 12, inv = growTo(mo, lump, r, yrs), sav = growTo(mo, lump, s, yrs), gain = inv - put(yrs);
      hl.innerHTML =
        hlBox(`Invested for ${yrs} years`, `About ${usd.format(inv)}`, `${usd.format(put(yrs))} from you ${gain >= 0 ? "+" : "−"} ${usd.format(Math.abs(gain))} ${gain >= 0 ? "growth" : "lost"}, if it earned ${pct(r, 2)} a year. Not guaranteed.`, "good") +
        hlBox("In a savings account", `About ${usd.format(sav)}`, `at ${pct(s, 2)} a year, easy to reach when you need it`) +
        hlBox("Spent as you go", "Nothing set aside", `the same ${usd.format(put(yrs))} goes to everyday spending`);
      const rows = [1, 3, 5, 10, 15, 20, 30];
      tb.innerHTML = `<thead><tr><th>After</th><th>You put in</th><th>Savings at ${pct(s, 2)}</th><th>Invested at ${pct(r, 2)}</th></tr></thead><tbody>
        ${rows.map((y) => `<tr${y === yrs ? ' class="strong"' : ""}><td>${y} year${y === 1 ? "" : "s"}</td><td>${usd.format(put(y))}</td><td>${usd.format(growTo(mo, lump, s, y))}</td><td>${usd.format(growTo(mo, lump, r, y))}</td></tr>`).join("")}</tbody>`;
    };
    wireCalc(sec, d, compute, changed);
  }
});

Object.assign(COMPACT, {
  bah: {
    answer: "#bhHl", main: ["bah", "extra", "fee", "rate", "yrs"], empty: ["bah"], req: ["bah"],
    ph: { bah: "From your LES", extra: "0" },
    chips: (d) => [
      ["What could I qualify for?", CALCS.bah.ask(d)],
      ["Can I rent it out when I move?", "If I buy with a VA loan and get orders to move, can I rent the home out and use a VA loan again?"],
      ["Can the seller pay my costs?", "On a VA loan, can the seller pay my closing costs and the funding fee?"]
    ]
  },
  power: {
    answer: "#pwHl", main: ["price", "downPct", "rate"], empty: ["price", "downPct"], req: ["price", "downPct"],
    ph: { price: "A price you're looking at", downPct: "Like 40,000 or 10%" },
    chips: (d) => [
      ["What could I get approved for?", CALCS.power.ask(d)],
      ["Should I wait for lower rates?", `I'm looking at homes around ${usd.format(+d.price || 0)}. Should I buy now or wait to see if rates change?`],
      ["How can I lower my rate?", "What are my options to get a lower rate or payment when I buy?"]
    ]
  },
  refi: {
    answer: "#rfHl", main: ["bal", "curRate", "yrsLeft", "when", "drop", "keep"], empty: ["bal", "curRate", "yrsLeft"], req: ["bal", "curRate", "yrsLeft"],
    ph: { bal: "From your statement", curRate: "From your statement", yrsLeft: "Like 28" },
    chips: (d) => [
      ["Would it be worth it now?", CALCS.refi.ask(d)],
      ["What does a refinance cost?", `What closing costs should I expect to refinance a ${usd.format(+d.bal || 0)} loan?`],
      ["Can I drop mortgage insurance?", "Could refinancing get rid of my mortgage insurance?"]
    ]
  },
  reinvest: {
    moreText: "Adjust the details", answer: "#riHl", main: ["monthly", "lump", "yrs"], empty: ["monthly", "lump"], req: ["monthly"],
    ph: { monthly: "How much lower", lump: "Optional" },
    chips: (d) => [
      ["How could I lower my payment?", "What are my options to lower my monthly mortgage payment?"],
      ["Pay extra on the loan instead?", `I could put ${usd.format(+d.monthly || 0)} a month toward my mortgage or save it. How do I decide?`],
      ["Could I pay off debts first?", "Would it make sense to use my home's equity to pay off higher-rate debts?"]
    ]
  }
});
