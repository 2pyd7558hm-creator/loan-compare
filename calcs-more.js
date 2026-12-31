/* Three calculators added Dec 16, 2026 (David), so nothing is lost when MBS Highway is cancelled:
   - power:    Buying power. The payment at a range of rates for one loan amount, and the loan amount that one
               payment buys at each rate. Handy for buyers and agents when rates move.
   - bah:      Military housing allowance (BAH). What home a service member's monthly housing allowance could buy
               with a VA loan and no money down, and the equity it could build compared with spending it on rent.
   - reinvest: Reinvest the savings. What a monthly savings (like a lower payment) and any lump sum could grow to.
   Staff workspace "Add a calculator" menu. Rates are the ones typed here, never a quote. */

/* ---------- Buying power ---------- */
const POWER_STEPS = [-0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75];
const POWER = {
  label: "Buying power", tag: "Buying power", rateKeys: ["rate"],
  title: () => "Buying power at different rates",
  intro: () => "See how a change in rate moves the monthly payment, and how much loan the same payment buys at each rate.",
  note: "Buying power: principal and interest on a fixed-rate loan at each rate shown. Taxes, insurance, mortgage insurance and HOA are not included. Rates shown are examples, not a rate quote.",
  blank: (b = {}) => ({ loan: b.price && b.downPct != null ? Math.round(b.price * (1 - b.downPct / 100)) : "", rate: b.rate || "", term: [15, 20, 30].includes(+b.term) ? +b.term : 30, step: 0.25 }),
  ask: (d) => `How much does my payment change on a ${usd.format(+d.loan || 0)} loan if rates move from ${pct(+d.rate || 0)}?`,
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>Your loan</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Loan amount", "loan", d, { pre: "$", step: 5000 })}
        ${numIn("Interest rate today", "rate", d, { suf: "%", step: 0.125, help: "The rate in the middle of the table. We show the payment a little above and below it." })}
        ${termIn(d, [[30, "30 years"], [20, "20 years"], [15, "15 years"]])}
        <div class="f"><span class="lab">Rate steps</span>${segIn("step", d, [0.125, 0.25, 0.5], "%")}<input type="hidden" data-k="step"></div>
      </div>
      <div class="rate-ask" data-rateask hidden><b>Type a rate above to see the table.</b></div>
      <div class="highlights" id="pwHl"></div>
      <div class="results-head"><h2>Payment and buying power by rate</h2></div>
      <div class="table-wrap"><table id="pwTable"></table></div>`;
    const compute = () => {
      const loan = +d.loan || 0, rate = +d.rate || 0, term = +d.term || 30, step = +d.step || 0.25;
      const has = rateIs(d.rate); rateGate(sec, has);
      const hl = sec.querySelector("#pwHl"), tb = sec.querySelector("#pwTable");
      if (!has || !(loan > 0)) { hl.innerHTML = ""; tb.innerHTML = ""; return; }
      const pay0 = pmtC(loan, rate, term);
      const rows = POWER_STEPS.map((k) => rate + k / 0.25 * step).filter((r) => r > 0.5);
      const loanFor = (r) => { const i = r / 1200, n = term * 12; return i ? pay0 * (1 - Math.pow(1 + i, -n)) / i : pay0 * n; };
      const up = rate + step * 2, dn = Math.max(0.5, rate - step * 2);
      hl.innerHTML =
        hlBox("Payment today", usd2(pay0) + "/mo", `${usd.format(loan)} at ${pct(rate)} · principal and interest`) +
        hlBox(`If rates rise to ${pct(up)}`, `+${usd.format(pmtC(loan, up, term) - pay0)}/mo`, `or about ${usd.format(loan - loanFor(up))} less loan for the same payment`) +
        hlBox(`If rates drop to ${pct(dn)}`, `−${usd.format(pay0 - pmtC(loan, dn, term))}/mo`, `or about ${usd.format(loanFor(dn) - loan)} more loan for the same payment`, "good");
      tb.innerHTML = `<thead><tr><th>Rate</th><th>Payment on ${usd.format(loan)}</th><th>Change</th><th>Loan the same ${usd.format(pay0)} buys</th></tr></thead><tbody>
        ${rows.map((r) => { const p = pmtC(loan, r, term), same = Math.abs(r - rate) < 1e-9;
          return `<tr${same ? ' class="strong"' : ""}><td>${pct(r)}${same ? " (today)" : ""}</td><td>${usd2(p)}</td><td>${same ? "—" : (p > pay0 ? "+" : "−") + usd.format(Math.abs(p - pay0))}</td><td class="${r < rate ? "best" : ""}">${usd.format(loanFor(r))}</td></tr>`; }).join("")}</tbody>`;
    };
    wireCalc(sec, d, compute, changed);
  }
};

/* ---------- Military housing allowance (BAH) ---------- */
const BAH = {
  label: "Military housing allowance", tag: "Military housing allowance (BAH)", rateKeys: ["rate"],
  title: () => "What your housing allowance could buy",
  intro: () => "Your Basic Allowance for Housing (BAH) is paid either way. Put it toward rent, or toward a home of your own with a VA loan and no money down, and build equity as you go.",
  note: "Military housing allowance: VA loan with no money down, the VA funding fee added to the loan, principal and interest at the rate shown, plus estimated property taxes, homeowners insurance and HOA. VA loans have no monthly mortgage insurance. Home value growth is an estimate. BAH rates are set by the Department of Defense by duty station and rank. Not a rate quote.",
  blank: (b = {}) => ({ bah: "", extra: 0, rate: b.rate || "", term: 30, fee: 2.15, tax: 0.8, ins: 0.55, hoa: 0, appr: 3, yrs: 5 }),
  ask: (d) => `My housing allowance (BAH) is ${usd.format(+d.bah || 0)} a month. What home could I buy with a VA loan?`,
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>Your allowance</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Monthly housing allowance (BAH)", "bah", d, { pre: "$", step: 50, help: "Find yours on the Defense Travel Management Office BAH calculator for your duty station and rank." })}
        ${numIn("Extra you'd add each month", "extra", d, { pre: "$", step: 50, help: "Optional: anything you'd add on top of your BAH for the house payment." })}
        ${numIn("Interest rate", "rate", d, { suf: "%", step: 0.125 })}
        ${termIn(d, [[30, "30 years"], [20, "20 years"], [15, "15 years"]])}
        ${selIn("VA funding fee", "fee", d, [[2.15, "2.15% · first use"], [3.3, "3.3% · used VA before"], [0, "None · exempt"]], "Added to the loan, not paid in cash. 2.15% is the fee the first time you use VA with no money down; 3.3% if you've used it before. Veterans with a VA disability rating and some others are exempt and don't pay it.")}
        ${numIn("Property taxes", "tax", d, { suf: "% / yr", step: 0.05 })}
        ${numIn("Homeowners insurance", "ins", d, { suf: "% / yr", step: 0.05 })}
        ${numIn("HOA", "hoa", d, { pre: "$", step: 25 })}
        ${numIn("Home value growth", "appr", d, { suf: "% / yr", step: 0.25, min: -10 })}
        <div class="f"><span class="lab">Stay in the home</span>${segIn("yrs", d, [3, 5, 7, 10], "yrs")}<input type="hidden" data-k="yrs"></div>
      </div>
      <div class="rate-ask" data-rateask hidden><b>Type a rate above to see what your allowance could buy.</b></div>
      <div class="highlights" id="bhHl"></div>
      <div class="table-wrap"><table id="bhTable"></table></div>`;
    const compute = () => {
      const budget = (+d.bah || 0) + (+d.extra || 0), rate = +d.rate || 0, term = +d.term || 30, fee = +d.fee || 0;
      const has = rateIs(d.rate); rateGate(sec, has);
      const hl = sec.querySelector("#bhHl"), tb = sec.querySelector("#bhTable");
      if (!has || !(budget > 0)) { hl.innerHTML = ""; tb.innerHTML = ""; return; }
      // Monthly cost per dollar of price: P&I on (1 + fee) of the price, plus taxes and insurance
      const r = rate / 1200, n = term * 12, k = r ? r / (1 - Math.pow(1 + r, -n)) : 1 / n;
      const perDollar = (1 + fee / 100) * k + ((+d.tax || 0) + (+d.ins || 0)) / 1200;
      const price = Math.max(0, (budget - (+d.hoa || 0)) / perDollar), loan = price * (1 + fee / 100);
      const pi = pmtC(loan, rate, term), tax = price * (+d.tax || 0) / 1200, ins = price * (+d.ins || 0) / 1200;
      const yrs = +d.yrs || 5, value = price * Math.pow(1 + (+d.appr || 0) / 100, yrs), owe = balAfter(loan, rate, term, yrs * 12);
      const equity = value - owe, paidDown = loan - owe;
      hl.innerHTML =
        hlBox("Home price your allowance covers", usd.format(Math.floor(price / 1000) * 1000), `VA loan, no money down · ${usd.format(budget)}/mo all in`, "good") +
        hlBox(`Equity after ${yrs} years`, usd.format(Math.max(0, equity)), `${usd.format(paidDown)} paid down + ${usd.format(value - price)} value growth (estimate)`) +
        hlBox(`Renting with your allowance`, "$0 equity", `the same ${usd.format(budget * 12 * yrs)} over ${yrs} years goes to rent`);
      tb.innerHTML = `<thead><tr><th>Monthly payment</th><th>Amount</th></tr></thead><tbody>
        <tr><td>Principal and interest (${usd.format(loan)} loan${fee ? `, incl. ${usd.format(loan - price)} funding fee` : ""})</td><td>${usd2(pi)}</td></tr>
        <tr><td>Property taxes</td><td>${usd2(tax)}</td></tr>
        <tr><td>Homeowners insurance</td><td>${usd2(ins)}</td></tr>
        ${+d.hoa ? `<tr><td>HOA</td><td>${usd2(+d.hoa)}</td></tr>` : ""}
        <tr><td>Mortgage insurance</td><td>None on VA loans</td></tr>
        <tr class="strong"><td>Total</td><td>${usd2(pi + tax + ins + (+d.hoa || 0))}</td></tr></tbody>`;
    };
    wireCalc(sec, d, compute, changed);
  }
};

/* ---------- Reinvest the savings ---------- */
const REINVEST_YRS = [1, 3, 5, 10, 15, 20, 30];
const REINVEST = {
  label: "Reinvest the savings", tag: "Reinvest the savings",
  title: () => "What your savings could grow to",
  intro: () => "A lower payment frees up money every month. See what it could grow to if you invest it instead of spending it.",
  note: "Reinvest the savings: monthly deposits and any lump sum grow at the yearly return shown, compounded monthly. Returns are hypothetical and not guaranteed; investments can lose value. Taxes and fees are not included.",
  blank: () => ({ monthly: "", lump: 0, ret: 6, yrs: 10 }),
  ask: (d) => `If I invest ${usd.format(+d.monthly || 0)} a month at ${pct(+d.ret || 0, 2)}, what could it grow to?`,
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>Your savings</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Saved each month", "monthly", d, { pre: "$", step: 25, help: "For example, how much lower one loan's payment is than another's." })}
        ${numIn("One-time amount (optional)", "lump", d, { pre: "$", step: 500, help: "For example, cash you keep by choosing a loan with less due at closing." })}
        ${numIn("Yearly return", "ret", d, { suf: "% / yr", step: 0.25, min: -10, help: "An estimate. We start at 6%. A savings account pays less; long-term stock returns have averaged more, with ups and downs." })}
        <div class="f"><span class="lab">Highlight</span>${segIn("yrs", d, [5, 10, 15, 20, 30], "yrs")}<input type="hidden" data-k="yrs"></div>
      </div>
      <div class="highlights" id="riHl"></div>
      <div class="table-wrap"><table id="riTable"></table></div>`;
    const compute = () => {
      const mo = +d.monthly || 0, lump = +d.lump || 0, r = (+d.ret || 0) / 1200, yrs = +d.yrs || 10;
      const hl = sec.querySelector("#riHl"), tb = sec.querySelector("#riTable");
      if (!(mo > 0) && !(lump > 0)) { hl.innerHTML = ""; tb.innerHTML = ""; return; }
      const fv = (y) => { const n = y * 12, g = Math.pow(1 + r, n); return lump * g + (r ? mo * (g - 1) / r : mo * n); };
      const put = (y) => lump + mo * y * 12;
      hl.innerHTML =
        hlBox(`In ${yrs} years`, usd.format(fv(yrs)), `${usd.format(put(yrs))} put in + ${usd.format(fv(yrs) - put(yrs))} growth`, "good") +
        hlBox("Spent instead", "$0", `the same ${usd.format(put(yrs))} is gone`);
      const rows = REINVEST_YRS.concat(REINVEST_YRS.includes(yrs) ? [] : [yrs]).sort((a, z) => a - z);
      tb.innerHTML = `<thead><tr><th>After</th><th>Put in</th><th>Growth</th><th>Total</th></tr></thead><tbody>
        ${rows.map((y) => `<tr${y === yrs ? ' class="strong"' : ""}><td>${y} year${y === 1 ? "" : "s"}</td><td>${usd.format(put(y))}</td><td>${usd.format(fv(y) - put(y))}</td><td>${usd.format(fv(y))}</td></tr>`).join("")}</tbody>`;
    };
    wireCalc(sec, d, compute, changed);
  }
};

Object.assign(CALCS, { power: POWER, bah: BAH, reinvest: REINVEST });
BUBBLES.push(["power", "Buying power"], ["bah", "Military housing allowance"], ["reinvest", "Reinvest the savings"]);
