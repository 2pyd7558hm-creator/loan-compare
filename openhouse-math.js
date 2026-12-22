/* Open house sheet math (David 2026-12-22). Same assumptions as our calculators:
 * taxes 0.80% of price if unknown, insurance 0.55% a year, conventional PMI = convPmi() (good credit), FHA annual MIP = HUD
 * table (fhaMip) + 1.75% upfront added to the loan, VA funding fee (first use) added to the loan, cash to close =
 * down payment + about $4,800 closing costs + first year of insurance + 3 months of taxes and insurance for escrow.
 * APR counts lender fees ($1,495), FHA/VA upfront fees and monthly mortgage insurance as finance charges. */
(function (root) {
  const CLOSE_CC = 4800, LENDER_FEES = 1495, INS_PCT = 0.0055, TAX_PCT = 0.008, TERM = 30;
  function convPmi(downPct) { // borrower-paid monthly, good credit, 30-year (same table as the workspace)
    if (downPct >= 20) return 0;
    if (downPct < 5) return 0.45; // first-time-buyer pricing under 5% down
    return downPct < 10 ? 0.55 : downPct < 15 ? 0.45 : 0.3;
  }
  function fhaMip(baseLoan, value) { const ltv = value > 0 ? baseLoan / value : 1, big = baseLoan > 726200; return { rate: big ? (ltv > 0.95 ? 0.75 : 0.70) : (ltv > 0.95 ? 0.55 : 0.50), years: ltv <= 0.90 ? 11 : TERM }; }
  function vaFee(downPct) { return downPct >= 10 ? 1.25 : downPct >= 5 ? 1.5 : 2.15; }
  const pmt = (loan, ratePct, n) => { const i = ratePct / 1200; return i ? loan * i / (1 - Math.pow(1 + i, -n)) : loan / n; };
  // APR: the yearly rate at which the payments (P&I + mortgage insurance while it lasts) are worth the amount financed
  function apr(amountFinanced, payments) {
    let lo = 0, hi = 0.5 / 12;
    const pv = (i) => payments.reduce((a, p, k) => a + p / Math.pow(1 + i, k + 1), 0);
    for (let k = 0; k < 80; k++) { const mid = (lo + hi) / 2; if (pv(mid) > amountFinanced) lo = mid; else hi = mid; }
    return Math.round((lo + hi) / 2 * 1200 * 1000) / 1000;
  }
  // home: { price, taxes (yearly, 0 = estimate), hoa (monthly) }; opt: { program: conv|fha|va, downPct, rate }
  function option(home, opt) {
    const P = +home.price || 0, dp = Math.max(0, +opt.downPct || 0), down = Math.round(P * dp / 100), base = P - down, n = TERM * 12;
    const taxYr = +home.taxes > 0 ? +home.taxes : Math.round(P * TAX_PCT), insYr = Math.round(P * INS_PCT), hoa = +home.hoa || 0;
    let loan = base, upfront = 0, miRate = 0, miMonths = 0;
    if (opt.program === "fha") { upfront = Math.round(base * 0.0175); loan = base + upfront; const m = fhaMip(base, P); miRate = m.rate; miMonths = m.years * 12; }
    else if (opt.program === "va") { upfront = Math.round(base * vaFee(dp) / 100); loan = base + upfront; }
    else { miRate = convPmi(dp); }
    const pi = pmt(loan, +opt.rate, n), miMo = opt.program === "fha" ? loan * miRate / 1200 : base * miRate / 1200;
    // Conventional PMI stops when the balance reaches 78% of the price
    if (opt.program === "conv" && miRate) { let b = loan, i = +opt.rate / 1200; miMonths = 0; while (b > P * 0.78 && miMonths < n) { b -= pi - b * i; miMonths++; } }
    const pays = Array.from({ length: n }, (_, k) => pi + (k < miMonths ? miMo : 0));
    const fin = loan - upfront - LENDER_FEES;
    const monthly = pi + miMo + taxYr / 12 + insYr / 12 + hoa;
    const cash = down + CLOSE_CC + insYr + Math.round(taxYr / 4) + Math.round(insYr / 4);
    return { program: opt.program, downPct: dp, down, loan: Math.round(loan), rate: +opt.rate, apr: apr(fin, pays), pi: Math.round(pi), mi: Math.round(miMo), miRate,
      taxYr, insYr, hoa, monthly: Math.round(monthly), cash: Math.round(cash), upfront, n };
  }
  const api = { option, convPmi, fhaMip, vaFee, apr, CLOSE_CC, LENDER_FEES };
  if (typeof module !== "undefined") module.exports = api; else root.tmcOpenHouse = api;
})(typeof window !== "undefined" ? window : globalThis);
