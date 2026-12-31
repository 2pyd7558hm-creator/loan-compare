/* The current website's calculators in their new-website versions (workspace.html?tool=<kind>&site=new, or tool=all&site=new).
   David, Dec 7 2026: every public calculator should match at launch (compact layout + Estimate my rate).
   Same advertising rules as calcs-site.js: rate boxes for a new loan start empty, the person types a rate or taps Estimate,
   an estimated APR sits under every such rate, results that need a rate stay hidden until there is one, and an
   "Example only" box lists the loan behind the numbers. Without site=new (the current website and the staff workspace)
   these calculators are exactly as before. */

// Months of conventional mortgage insurance: until the balance reaches 78% of the price
function miMonthsConv(loan, rate, term, price) {
  if (!(loan > 0) || !(price > 0)) return 0;
  let t = 0; while (t < term * 12 && balAfter(loan, rate, term, t) > price * 0.78) t++;
  return t;
}
const termKind = (term) => +term === 40 ? "conv40" : +term === 15 ? "conv15" : "conv30"; // 40-year: Stephanie's 40-year pricing (Dec 14 2026)
// One loan described in words for the Example only box
function loanLine(lead, L, rate) {
  const pay = L.io ? `Interest only ${usd2(Math.round(L.loan * rate / 1200 * 100) / 100)}/mo for ${L.io * 12} months, then principal and interest ${usd2(pmtC(L.loan, +rate, L.term - L.io))}/mo for ${(L.term - L.io) * 12} months` : `Principal and interest ${usd2(pmtC(L.loan, +rate, L.term))}/mo for ${L.term * 12} months`;
  return `${lead}: ${L.term}-year fixed at the ${pct(+rate)} rate you entered, ${usd.format(L.loan)} loan${L.what ? " " + L.what : ""}. ${pay}. Estimated APR ${aprTxt(L.apr)}.${L.term === 40 ? " 40-year and interest-only loans are shown as an illustration, not an offer; not every borrower or property qualifies." : ""}`;
}
const feesLine = (d, k, extra) => `APRs count ${usd.format(+d[k] || 0)} in lender fees${extra || ""} as finance charges. Taxes, insurance and HOA are not finance charges.`;

function siteify(kind, spec) {
  const m = CALCS[kind]; if (!m) return;
  const feeKey = spec.feeKey || "fees";
  m.rateKeys = spec.rateKeys;
  const blank0 = m.blank;
  m.blank = (b) => {
    const x = blank0(b);
    if (isNewSite()) { spec.rateKeys.forEach((k) => { x[k] = ""; }); x[feeKey] = FEE_EST; if (spec.blank) spec.blank(x); }
    return x;
  };
  const mount0 = m.mount;
  m.mount = function (sec, d, changed) {
    if (!isNewSite()) return mount0.call(this, sec, d, changed);
    if (d[feeKey] === undefined || d[feeKey] === null) d[feeKey] = FEE_EST;
    let after = () => {};
    mount0.call(this, sec, d, () => { after(); changed(); });
    // Rate boxes: our short help text; a lender fees box next to them; the rate prompt; the Example only box
    spec.rateKeys.forEach((k) => {
      const lab = sec.querySelector(`.calc-in input[data-k="${k}"]:not([data-list])`)?.closest("label.f"); if (!lab) return;
      const help = RATE_HELP + (spec.rateHelp && spec.rateHelp[k] ? " " + spec.rateHelp[k] : "");
      const h = lab.querySelector(".help");
      if (h) h.textContent = help;
      else { const t = lab.firstChild; if (t && t.nodeType === 3) { const sp = document.createElement("span"); sp.className = "lab"; lab.insertBefore(sp, t); sp.appendChild(t); sp.insertAdjacentHTML("beforeend", infoBtn(sp.textContent.trim())); lab.insertAdjacentHTML("beforeend", helpBox(help)); } }
    });
    const firstRate = sec.querySelector(`.calc-in input[data-k="${spec.rateKeys[0]}"]:not([data-list])`)?.closest(".calc-in");
    if (firstRate && !firstRate.querySelector(`[data-k="${feeKey}"]`)) firstRate.insertAdjacentHTML("beforeend", feeIn(feeKey, d));
    const rh = sec.querySelector(".results-head"); if (rh) rh.insertAdjacentHTML("beforebegin", RATE_ASK(spec.what));
    sec.insertAdjacentHTML("beforeend", EX_BOX);
    after = () => {
      feeHint(sec, d);
      const need = spec.need ? spec.need(d) : spec.rateKeys;
      const has = need.every((k) => rateIs(d[k]));
      rateGate(sec, has);
      // A rate we don't estimate is still missing (ARM vs fixed): the prompt asks for that one, without the Estimate button (2026-12-28)
      const ask = sec.querySelector("[data-rateask]"), next = !has && spec.askNext ? spec.askNext(d) : "";
      if (ask) {
        const b = ask.querySelector("b"); if (!ask.dataset.first) { ask.dataset.first = b.textContent; b.setAttribute("role", "status"); b.insertAdjacentHTML("afterend", '<span class="ask-tip"></span>'); }
        const t = next ? next[0] : ask.dataset.first; if (b.textContent !== t) b.textContent = t;
        ask.querySelector(".ask-tip").textContent = next ? next[1] : ""; ask.classList.toggle("ask-next", !!next);
      }
      sec.querySelectorAll(".apr-h").forEach((e) => e.remove());
      if (!has) { setExample(sec, [`Type ${need.length > 1 ? "the rates" : "a rate"} to see ${spec.what}.`]); return; }
      const loans = spec.loans(d).filter((L) => rateIs(d[L.k]));
      loans.forEach((L) => {
        const pts = d.est && d.est[L.k] ? +d.est[L.k].points || 0 : 0;
        L.fc = (+d[feeKey] || 0) + (L.fin || 0) + L.loan * pts / 100;
        if (L.io === undefined) L.io = +L.term === 40 ? ioYrs(d) : 0;
        L.apr = L.pays ? aprSolve(L.loan - L.fc, L.pays) : aprIO(L.loan, +d[L.k], L.term, L.io, L.fc, L.mi || 0, L.miMonths || 0);
        const lab = sec.querySelector(`.calc-in input[data-k="${L.k}"]:not([data-list])`)?.closest("label.f");
        if (lab && !lab.querySelector(".apr-h")) lab.querySelector(".affix")?.insertAdjacentHTML("afterend", `<span class="apr-h">Estimated APR ${aprTxt(L.apr)}</span>`);
      });
      setExample(sec, estLines(d, spec.lines(d, loans)));
      lineUpBoxes(sec);
    };
    after();
    wireEstimates(sec, d, spec.est, spec.estKeys || spec.rateKeys);
  };
}

/* Cost of waiting (purchase; the refinance mode is staff-only) */
siteify("cow", {
  rateKeys: ["rate", "rateLater"], estKeys: ["rate"], what: "what waiting could cost",
  est: (d) => termKind(d.term),
  rateHelp: { rateLater: "No one knows where rates will be. It starts 0.5% under today's rate: try the same rate, or a little higher." },
  loans: (d) => {
    const dp = (+d.downPct || 0) / 100, term = +d.term || 30, mi = (L) => dp < 0.2 ? L * (+d.mi || 0) / 1200 : 0;
    const pLater = (+d.price || 0) * Math.pow(1 + apprOf(d) / 100, (+d.months || 0) / 12);
    const now = (+d.price || 0) * (1 - dp), later = pLater * (1 - dp);
    return [
      { k: "rate", loan: now, term, mi: mi(now), miMonths: dp < 0.2 ? miMonthsConv(now, +d.rate, term, +d.price) : 0, what: `on a ${usd.format(+d.price || 0)} home with ${pct(dp * 100, 1)} down`, lead: "Buying now" },
      { k: "rateLater", loan: later, term, mi: mi(later), miMonths: dp < 0.2 ? miMonthsConv(later, +d.rateLater, term, pLater) : 0, what: `on a ${usd.format(pLater)} home after ${+d.months || 0} months of price growth, ${pct(dp * 100, 1)} down`, lead: "If you wait" }
    ];
  },
  lines: (d, loans) => [...loans.map((L) => loanLine(L.lead, L, d[L.k])), feesLine(d, "fees", loans.some((L) => L.mi) ? " and mortgage insurance" : ""), "The rate if you wait is a what-if, not a forecast."]
});

/* Rent vs buy */
siteify("rvb", {
  rateKeys: ["rate"], what: "how renting and buying compare",
  est: (d) => termKind(d.term),
  loans: (d) => {
    const dp = (+d.downPct || 0) / 100, loan = (+d.price || 0) * (1 - dp), term = +d.term || 30;
    return [{ k: "rate", loan, term, mi: dp < 0.2 ? loan * (+d.mi || 0) / 1200 : 0, miMonths: dp < 0.2 ? miMonthsConv(loan, +d.rate, term, +d.price) : 0, what: `on a ${usd.format(+d.price || 0)} home with ${pct(dp * 100, 1)} down` }];
  },
  lines: (d, loans) => [...loans.map((L) => loanLine("Buying", L, d.rate)), feesLine(d, "fees", loans[0] && loans[0].mi ? " and mortgage insurance" : "")]
});

/* Debt consolidation (cash-out refinance) */
siteify("debt", {
  rateKeys: ["rate"], what: "your payments before and after",
  est: (d) => +d.term === 40 ? "none" : "cashout",
  blank: (x) => { x.debts = [["Credit card", "revolving"], ["Car loan", "installment"], ["Other debt", "installment"]].map(([name, kind]) => ({ name, kind, bal: "", rate: "", pay: "", payoff: true })); },
  loans: (d) => {
    const debtBal = (d.debts || []).filter((x) => x.payoff).reduce((a, x) => a + (+x.bal || 0), 0);
    const loan = (+d.mBal || 0) + debtBal + (+d.cc || 0);
    return [{ k: "rate", loan, term: +d.term || 30, what: `(your ${usd.format(+d.mBal || 0)} mortgage + ${usd.format(debtBal)} in debts paid off + ${usd.format(+d.cc || 0)} closing costs)` }];
  },
  lines: (d, loans) => [...loans.map((L) => loanLine("Cash-out refinance", L, d.rate)), feesLine(d, "fees")]
});

/* Extra payments (amortization) */
siteify("amort", {
  rateKeys: ["rate"], what: "your payoff date and interest saved",
  est: (d) => termKind(d.term),
  loans: (d) => [{ k: "rate", loan: +d.loan || 0, term: +d.term || 30 }],
  lines: (d, loans) => [...loans.map((L) => loanLine("The loan", L, d.rate)), feesLine(d, "fees"), "Extra payments go to principal and are your choice; the required payment doesn't change."]
});

/* ARM vs fixed */
function armPays(d) {
  const n = (+d.term || 30) * 12, step = +d.adjMonths || 12, first = (+d.fixedYrs || 7) * 12, pays = [];
  const ioM = ioYrs(d) * 12; // 40-year option: interest only at first
  let b = +d.loan || 0, rate = +d.armRate, pay = ioM ? Math.round(b * rate / 1200 * 100) / 100 : pmtC(b, rate, n / 12);
  for (let m = 1; m <= n; m++) {
    if (ioM && m === ioM + 1) pay = pmtC(b, rate, (n - m + 1) / 12);
    if (m > first && (m - first - 1) % step === 0) {
      const cap = Math.floor((m - first - 1) / step) === 0 ? +d.capFirst : +d.capEach;
      const ceil = +d.armRate + +d.capLife, floor = Math.max(+d.floor || 0, 0);
      const target = Math.min(ceil, Math.max(floor, +d.flatRate || rate));
      rate = target > rate ? Math.min(target, rate + cap) : Math.max(target, rate - cap);
      pay = m <= ioM ? Math.round(b * rate / 1200 * 100) / 100 : pmtC(b, rate, (n - m + 1) / 12);
    }
    const i = b * rate / 1200, p = Math.min(pay, b + i); b = Math.max(0, b - (p - i)); pays.push(p);
  }
  return pays;
}
siteify("arm", {
  rateKeys: ["fixedRate", "armRate"], estKeys: ["fixedRate"], what: "how the two loans compare",
  est: (d) => termKind(d.term),
  // We don't estimate ARM rates (that needs Stephanie's pricing), so say plainly it's still needed
  askNext: (d) => rateIs(d.fixedRate) && !rateIs(d.armRate) ? ["Now type the ARM starting rate above to see how the two loans compare.", "We don't estimate ARM rates here. Use one you've been quoted, or one you'd like to test. Want today's rate for your situation? Use the \"Let's chat about it\" button below."] : "",
  rateHelp: { armRate: "The rate for the first years, before it can change. Your Mortgage Broker can quote it." },
  loans: (d) => {
    const loan = +d.loan || 0, term = +d.term || 30;
    return [
      { k: "fixedRate", loan, term, lead: "Fixed" },
      { k: "armRate", loan, term, pays: armPays(d), lead: "ARM" }
    ];
  },
  lines: (d, loans) => {
    const out = [];
    loans.forEach((L) => {
      if (L.k === "fixedRate") out.push(loanLine("Fixed", L, d.fixedRate));
      else out.push(`ARM: ${d.fixedYrs}-year fixed then adjusts every ${+d.adjMonths === 6 ? "6 months" : "year"}, ${usd.format(L.loan)} loan, ${L.term} years. Starts at the ${pct(+d.armRate)} rate you entered, ${ioYrs(d) ? `interest only for the first ${ioYrs(d)} years (${usd2(Math.round(L.loan * d.armRate / 1200 * 100) / 100)}/mo at that rate)` : `principal and interest ${usd2(pmtC(L.loan, +d.armRate, L.term))}/mo for the first ${d.fixedYrs * 12} months`}; then it moves toward ${pct(+d.flatRate)} within the caps (${d.capFirst}/${d.capEach}/${d.capLife}), so the payment can change. Estimated APR ${aprTxt(L.apr)}, figured with that reset rate.`);
    });
    out.push(feesLine(d, "fees"));
    return out;
  }
});

/* Equity and appreciation (the bid-over-asking mode is staff-only) */
siteify("equity", {
  rateKeys: ["rate"], what: "how your equity grows",
  est: (d) => termKind(d.term),
  loans: (d) => { const dp = (+d.downPct || 0) / 100; return [{ k: "rate", loan: (+d.price || 0) * (1 - dp), term: +d.term || 30, what: `on a ${usd.format(+d.price || 0)} home with ${pct(dp * 100, 1)} down` }]; },
  lines: (d, loans) => [...loans.map((L) => loanLine("The loan", L, d.rate)), feesLine(d, "fees"), "Mortgage insurance, if any, isn't included here; it doesn't change your equity."]
});

/* Investment property */
siteify("invest", {
  rateKeys: ["rate"], what: "the cash flow and return",
  est: (d) => +d.term === 40 ? "dscr40" : "dscr",
  loans: (d) => { const dp = (+d.downPct || 0) / 100; return [{ k: "rate", loan: (+d.price || 0) * (1 - dp), term: +d.term || 30, what: `on a ${usd.format(+d.price || 0)} rental with ${pct(dp * 100, 1)} down` }]; },
  lines: (d, loans) => [...loans.map((L) => loanLine("Investment property loan", L, d.rate)), feesLine(d, "fees", d.est && d.est.rate && d.est.rate.points ? ` and ${d.est.rate.points} points` : "")]
});

/* Cost of paying cash */
siteify("cash", {
  rateKeys: ["rate"], feeKey: "lenderFees", what: "the cost of each way",
  est: (d) => termKind(d.term),
  blank: (x) => { x.stepsDone = true; },
  loans: (d) => { const dp = (+d.downPct || 0) / 100; return [{ k: "rate", loan: (+d.price || 0) * (1 - dp), term: +d.term || 30, what: `on a ${usd.format(+d.price || 0)} home with ${pct(dp * 100, 1)} down` }]; },
  lines: (d, loans) => [...loans.map((L) => loanLine("Financing", L, d.rate)), feesLine(d, "lenderFees")]
});
