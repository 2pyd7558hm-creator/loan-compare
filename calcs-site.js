/* Calculators for the new website (thatmortgagecouple.com on Cloudflare Pages), PREVIEW until Xpert compliance signs off.
   Open one with workspace.html?tool=keep|dscr|heloc|buydown (add &embed=1 inside the website). Affordability's
   new-site version is workspace.html?tool=aff&site=new.
   They are NOT in BUBBLES, so they don't show in tool=all (the calculator page on the current website) or in the staff workspace yet.
   Advertising rules (Regulation Z) built in: results say "Example only", list the assumptions, show an APR wherever a rate for a
   new loan appears. The person types their own rate, or taps "Calculate with an estimated rate" (Freddie Mac's weekly average + our margin from
   rates.json, labeled "Estimate only, not a quote" with its date and assumptions). Never name lenders or investors here. */

const SITE_PREVIEW = ["keep", "dscr", "heloc", "buydown"];
const SITE_LABEL = { keep: "Keep and rent, or sell?", dscr: "Will the rent cover the payment?", heloc: "HELOC or cash-out refinance?", buydown: "Temporary buydown" };
const isNewSite = () => document.body.classList.contains("newsite");

/* ---- APR ---- */
// Estimated APR: the yearly rate at which the monthly payments are worth the amount financed today (same idea as the Loan Estimate)
function aprSolve(amtFin, pays) {
  if (!(amtFin > 0) || !pays.length) return null;
  let lo = 0, hi = 0.1;
  for (let k = 0; k < 80; k++) {
    const mid = (lo + hi) / 2; let pv = 0, f = 1;
    for (let t = 0; t < pays.length; t++) { f /= 1 + mid; pv += pays[t] * f; }
    if (pv > amtFin) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2 * 1200;
}
// Fixed-rate loan: finance charges paid up front (lender fees, points, financed premiums), plus monthly mortgage insurance for miMonths
function aprFixed(loan, ratePct, years, financeCharges, miMonthly = 0, miMonths = 0) {
  const p = pmtC(loan, ratePct, years), n = years * 12, pays = new Array(n);
  for (let t = 0; t < n; t++) pays[t] = p + (t < miMonths ? miMonthly : 0);
  return aprSolve(loan - (+financeCharges || 0), pays);
}
// APR with interest-only years first (40-year option): interest-only payments, then the balance paid off over the rest of the term
function aprIO(loan, ratePct, years, io, financeCharges, miMonthly = 0, miMonths = 0) {
  if (!io) return aprFixed(loan, ratePct, years, financeCharges, miMonthly, miMonths);
  const ip = Math.round(loan * ratePct / 1200 * 100) / 100, p = pmtC(loan, ratePct, years - io), pays = new Array(years * 12);
  for (let t = 0; t < pays.length; t++) pays[t] = (t < io * 12 ? ip : p) + (t < miMonths ? miMonthly : 0);
  return aprSolve(loan - (+financeCharges || 0), pays);
}
const aprTxt = (v) => v === null || !isFinite(v) ? "–" : pct(v, 3);
const rateIs = (v) => +v > 0;

/* ---- "Example only" box with the assumptions behind the numbers ---- */
const EX_BOX = `<div class="example-box" data-ex><div class="ex-h"><span class="ex-tag">Example only</span> Not a loan offer or a rate quote</div><ul class="ex-list"></ul>
  <p class="ex-foot">Subject to credit approval. Your actual rate, APR, payment and costs depend on your credit, the property, the loan amount and the market, and can change daily. Nothing here is a commitment to lend.</p></div>`;
function setExample(sec, items) {
  const ul = sec.querySelector("[data-ex] .ex-list") || (sec._exBox && sec._exBox.querySelector(".ex-list")); if (!ul) return;
  ul.innerHTML = items.filter(Boolean).map((t) => `<li>${t}</li>`).join("");
}
// Until the person has a rate, the rate-based results stay hidden and this box asks for one (or offers an estimate)
// The button runs the numbers, so it says Calculate (David 2026-12-31: "Estimate my rate" read as the wrong next step)
const RATE_ASK = (what, many) => `<div class="rate-ask" data-rateask hidden><b>Type your interest rate above, or skip it and we'll use an estimate, to see ${what}.</b>
  <button type="button" class="btn primary est-all" data-est-all hidden>Calculate with ${many ? "estimated rates" : "an estimated rate"}</button>
  <span class="est-why" data-est-why hidden>The estimate uses Freddie Mac's weekly average rate plus a margin, for a borrower with good credit. It's not a quote. For your actual rate, use the "Let's chat about it" button below.</span>
  <span data-est-off>Use a rate you've been quoted, or one you'd like to test. Want today's rate for your situation? Use the "Let's chat about it" button below.</span></div>`;
function rateGate(sec, ok) {
  sec.classList.toggle("need-rate", !ok);
  const a = sec.querySelector("[data-rateask]"); if (a) a.hidden = ok;
}
// What the DSCR ratio means, in the (i) beside it (David 2026-12-09). No lender names, no promise of approval.
const DSCR_HELP = "DSCR is the monthly rent divided by the full monthly payment (principal, interest, taxes, insurance and HOA). At 1.00 the rent just covers the payment; at 1.25 the rent is 25% more than the payment. For an investment property loan, lenders use this ratio in place of your personal income, so it shows whether the property can carry itself. A higher ratio usually means better pricing and more choices. Below 1.00? We have programs that can go lower, often with more money down or a slightly higher rate. Use \"Let's chat about it\" below to see what fits.";
const RATE_HELP = "Type a rate you've been quoted, or tap Estimate. Your actual rate depends on your credit, down payment and loan type.";

/* ---- Estimated rates: Freddie Mac's weekly average (PMMS) + our margin per loan type, from rates.json ----
   rates.json is updated every Thursday by a GitHub Action; margins are David's. Estimate = average + margin, rounded UP to 1/8%.
   If the file can't load or the average is older than stale_days, the Estimate buttons stay hidden and the boxes work as before. */
let RATES = null;
const ratesReady = fetch("rates.json?d=" + new Date().toISOString().slice(0, 10)).then((r) => r.ok ? r.json() : null).then((j) => {
  if (!j || !j.pmms || !j.margins) return null;
  const age = (Date.now() - Date.parse(j.pmms.asof + "T12:00:00Z")) / 864e5;
  return (RATES = age <= (+j.stale_days || 21) ? j : null);
}).catch(() => null);
const ceil8 = (v) => Math.ceil(v * 8 - 1e-9) / 8;
const asofTxt = (iso) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
// 40-year estimates live in margins40 (Stephanie's pricing, Dec 14 2026), apart from the chat's list
const marginOf = (kind) => RATES && ((RATES.margins || {})[kind] || (RATES.margins40 || {})[kind]);
function rateEst(kind, pt1) {
  const m = marginOf(kind); if (!m) return null;
  if (m.fixed) return pt1 ? null : { kind, label: m.label, rate: +m.fixed, fixed: true };
  const base = +RATES.pmms[m.base]; if (!(base > 0)) return null;
  // With 1 point (David 2026-12-31): the rate from pricing with 1 point paid by the borrower, where rates.json has one ("pt1" margin)
  if (pt1) return typeof m.pt1 === "number" && !+m.points ? { kind, label: m.label, rate: ceil8(base + m.pt1), base, add: m.pt1, points: 1, pt1: true, yrs: +m.yrs || (m.base === "y15" ? 15 : 30), asof: RATES.pmms.asof } : null;
  return { kind, label: m.label, rate: ceil8(base + m.add), base, add: m.add, points: +m.points || 0, yrs: +m.yrs || (m.base === "y15" ? 15 : 30), asof: RATES.pmms.asof };
}
// The estimate to show: with 1 point when they tapped "Add 1 point" and this loan type has a 1-point price, otherwise no points
const estFor = (kind, d) => (d && d.estPt && rateEst(kind, true)) || rateEst(kind);
// Which estimate fits each calculator's rate box
const EST_KIND = {
  aff: (d) => d.program === "fha" ? "fha" : d.program === "va" ? "va" : d.program === "pro" ? "none" : d.program === "jumbo" ? (+d.term === 15 ? "none" : "jumbo") : +d.term === 15 ? "conv15" : "conv30",
  dscr: (d) => +d.term === 40 ? "dscr40" : "dscr", // 40-year: Stephanie's 40-year DSCR pricing
  buydown: (d) => +d.term === 15 ? "conv15" : "conv30",
  heloc: (d, k) => k === "helocRate" ? "heloc" : "cashout",
};
// The assumptions behind each estimate come from rates.json (David's pricing: credit score, down payment or loan-to-value, points)
function assumeTxt(kind) {
  const m = marginOf(kind) || {}, bits = [`${m.credit || 780}+ credit`];
  if (m.ltv) bits.push(`borrowing up to ${m.ltv}% of the home's value`);
  else if (m.down !== undefined) bits.push(+m.down ? `${m.down}% down` : "no down payment");
  bits.push(/^dscr/.test(kind) ? "a single-family rental" : "a single-family home you live in");
  // Points are named only when the estimate includes them (DSCR); no "no points" line (Stephanie/David 2026-12-09: points depend on the borrower)
  if (+m.points) bits.push(`${m.points} points paid at closing (counted in the APR)`);
  return bits.join(", ").replace(/, ([^,]*)$/, " and $1");
}
function estNote(e) {
  if (e.fixed) return `Estimated HELOC rate ${pct(e.rate)}: our conservative example rate for a home equity line. HELOC rates are variable and can change. Assumes ${assumeTxt(e.kind)}. Estimate only, not a quote.`;
  // Cash-out isn't priced like the Freddie Mac average, so its line doesn't mention it (David 2026-12-09, Stephanie's review)
  if (e.kind === "cashout") return `Estimated cash-out rate ${pct(e.rate)}: our example rate for a ${e.yrs}-year fixed cash-out refinance this week. Assumes excellent credit (${(RATES && RATES.margins.cashout && RATES.margins.cashout.credit) || 780}+), borrowing up to ${(RATES && RATES.margins.cashout && RATES.margins.cashout.ltv) || 80}% of the home's value and a single-family home you live in. Your rate depends on your credit and how much you borrow. Estimate only, not a quote.`;
  // 40-year (David 2026-12-15, Stephanie's pricing): tied to the 30-year average; same rate with the first 10 years interest-only
  if (e.yrs === 40) return `Estimated rate ${pct(e.rate)}: our example rate for a 40-year loan (the same rate with the first 10 years interest-only), based on Freddie Mac's 30-year average of ${pct(e.base, 2)} for the week of ${asofTxt(e.asof)}, adjusted to our 40-year pricing and rounded up to the next 1/8%. 40-year loans run higher than 30-year loans and not every borrower or property qualifies. Assumes ${assumeTxt(e.kind)}. Estimate only, not a quote.`;
  if (e.pt1) return `Estimated rate ${pct(e.rate)} with 1 point: based on Freddie Mac's ${e.yrs}-year average of ${pct(e.base, 2)} for the week of ${asofTxt(e.asof)}, adjusted to our pricing for this loan type with 1 point and rounded up to the next 1/8%. The point is 1% of the loan, paid at closing, and is counted in the APR. Assumes ${assumeTxt(e.kind)}. Estimate only, not a quote.`;
  return `Estimated rate ${pct(e.rate)}: based on Freddie Mac's ${e.yrs}-year average of ${pct(e.base, 2)} for the week of ${asofTxt(e.asof)}, adjusted to our pricing for this loan type and rounded up to the next 1/8%. Assumes ${assumeTxt(e.kind)}. Estimate only, not a quote.`;
}
// The 1-point button (beside the rate box, and in affordability's answer where the rate box sits under "Adjust loan details")
const PT_ON = "See the lower rate with 1 point (1% of the loan) paid at closing", PT_OFF = "Back to the rate with no points";
const ptBtn = (on) => ` <button type="button" class="est-btn est-pt" data-estpt aria-pressed="${on}" title="${on ? PT_OFF : PT_ON}">${on ? "No points" : "Add 1 point"}</button>`;
// Adds the Estimate buttons to a calculator's rate boxes. Filling a box sends a regular input event, so the calculator recomputes as if typed.
function wireEstimates(sec, d, kindOf, only) {
  const keys = [...sec.querySelectorAll(".calc-in input[data-k]:not([data-list])")].map((i) => i.dataset.k).filter((k) => only ? only.includes(k) : /^(rate|helocRate|coRate)$/.test(k));
  if (sec._est) sec._est.forEach(([t, f, c]) => sec.removeEventListener(t, f, c));
  sec._est = null;
  if (!keys.length) return;
  d.est = d.est || {};
  let filling = false;
  keys.forEach((k) => {
    const box = sec.querySelector(`input[data-k="${k}"]:not([data-list])`), lab = box.closest("label").querySelector(".lab") || box.closest("label");
    if (!lab.querySelector(".est-btn")) lab.insertAdjacentHTML("beforeend", `<button type="button" class="est-btn" data-est="${k}" hidden>Estimate</button>`);
    // "Add 1 point" beside the main rate (David 2026-12-31): swaps in the 1-point rate and counts the point in the APR; tap again for no points
    if (k === "rate" && !lab.querySelector("[data-estpt]")) lab.insertAdjacentHTML("beforeend", ptBtn(false).trim().replace("<button ", "<button hidden "));
  });
  const fill = (k) => {
    const e = k === "rate" ? estFor(kindOf(d, k), d) : rateEst(kindOf(d, k)), box = sec.querySelector(`input[data-k="${k}"]:not([data-list])`);
    // No estimate for this choice (a 40-year term): an estimate already in the box is cleared rather than left looking like a fit
    if (!e) { if (box && d.est[k]) { delete d.est[k]; box.value = ""; filling = true; box.dispatchEvent(new Event("input", { bubbles: true })); filling = false; } return; }
    if (!box) return;
    d.est[k] = e; box.value = e.rate;
    filling = true; box.dispatchEvent(new Event("input", { bubbles: true }));
    // An estimate priced with points (DSCR) also fills the calculator's points box, so the APR counts them
    const pts = sec.querySelector('input[data-k="points"]'); if (pts && k === "rate") { pts.value = e.points || 0; pts.dispatchEvent(new Event("input", { bubbles: true })); }
    filling = false;
  };
  const show = () => {
    sec.querySelectorAll("[data-est], [data-est-all], [data-est-why]").forEach((b) => { b.hidden = !RATES || (!!b.dataset.est && !rateEst(kindOf(d, b.dataset.est))); });
    // The 1-point button shows once the rate box holds our estimate, for loan types with a 1-point price
    sec.querySelectorAll("[data-estpt]").forEach((pt) => {
      const on = !!(d.est.rate && d.est.rate.pt1);
      pt.hidden = !RATES || !d.est.rate || !rateEst(kindOf(d, "rate"), true);
      pt.setAttribute("aria-pressed", String(on)); pt.textContent = on ? "No points" : "Add 1 point";
      pt.title = on ? PT_OFF : PT_ON;
    });
    const off = sec.querySelector("[data-est-off]"); if (off) off.hidden = !!RATES;
  };
  const onClick = (ev) => {
    const ptBtn = ev.target.closest("[data-estpt]");
    if (ptBtn) { ev.preventDefault(); ev.stopPropagation(); d.estPt = !(d.est.rate && d.est.rate.pt1); fill("rate"); show(); return; }
    const one = ev.target.closest("[data-est]"), all = ev.target.closest("[data-est-all]");
    if (!one && !all) return;
    ev.preventDefault(); ev.stopPropagation();
    (one ? [one.dataset.est] : keys.filter((k) => !(+d[k] > 0) || d.est[k])).forEach(fill);
    show();
    // Cost of waiting: today's rate is in but "Rate if you wait" is empty. Fill it 0.5% under today's, as when a rate is typed (2026-12-28)
    if (all && "rateLater" in d && +d.rate > 0 && !(+d.rateLater > 0)) {
      d.laterAuto = true; filling = true;
      sec.querySelector('input[data-k="rate"]:not([data-list])').dispatchEvent(new Event("input", { bubbles: true })); filling = false;
    }
  };
  // Typing a rate yourself replaces the estimate (before the calculator recomputes)...
  const onType = (ev) => { const k = ev.target.dataset && ev.target.dataset.k; if (!filling && keys.includes(k)) { delete d.est[k]; if (k === "rate") { d.estPt = false; Promise.resolve().then(show); } } };
  // ...and changing the loan program or term updates it (after the calculator has the new choice)
  const onChoice = (ev) => {
    const k = ev.target.dataset && ev.target.dataset.k; if (filling || !k || keys.includes(k)) return;
    keys.filter((x) => d.est[x] && (kindOf(d, x) !== d.est[x].kind || (x === "rate" && !!d.est[x].pt1 !== !!(d.estPt && rateEst(kindOf(d, x), true))))).forEach(fill);
    show();
  };
  sec._est = [["click", onClick, true], ["input", onType, true], ["input", onChoice, false]];
  sec._est.forEach(([t, f, c]) => sec.addEventListener(t, f, c));
  sec._estShow = show; // the calculator calls this after it sets an estimate itself (affordability's loan type)
  show(); ratesReady.then(show);
}
// Lines for the Example only box when a rate came from an estimate: "the X% rate you entered" reads "the estimated X% rate"
function estLines(d, items) {
  const est = Object.values(d.est || {});
  if (!est.length) return items;
  const fix = (t) => est.reduce((s, e) => s.replace(new RegExp(`the ${pct(e.rate).replace(/[.%]/g, "\\$&")} (variable |note )?rate you entered`, "g"), `the estimated ${pct(e.rate)} $1rate`), t);
  return [...est.map(estNote), ...items.map((t) => t ? fix(t) : t)];
}
const FEES_HELP = "Lender fees and any points you pay to get the loan (underwriting, processing and similar). They vary from loan to loan, so we start at a $3,000 estimate. Type your quote in dollars, or tap % to enter them as a percent of the loan. They don't change the payment, but they're part of the APR. Title, appraisal and escrow costs aren't.";
/* Lender fees: an estimate, not a hard number (Stephanie 2026-12-12: "$1,495 is not correct ... it varies depending on the scenario").
   Dollars or a percent of the loan (one switch, like the PMI box), starting at a $3,000 estimate. The calculators keep reading
   d.fees (or d.lenderFees) in dollars: with the % switch on, that value is worked out from the loan each time it's read. */
const FEE_EST = 3000;
const feeSeg = `<span class="mi-unit fee-unit" role="group" aria-label="Lender fees in dollars or as a percent of the loan"><button type="button" data-feeunit="usd">$</button><button type="button" data-feeunit="pct">% of loan</button></span>`;
// The grey line and the $ / % switch share the row under the box, so the box itself lines up with its neighbours
const feeFoot = (k) => `<span class="fee-foot"><span class="hint" data-hint="${k}"></span>${feeSeg}</span>`;
function feeIn(k, d) {
  const pctOn = d.feeUnit === "pct";
  return numIn("Lender fees", k, d, { pre: "$", step: 100, help: FEES_HELP, after: feeFoot(k) }).replace('<label class="f"', `<label class="f fee-f" data-show="feeUnit!=pct"${pctOn ? " hidden" : ""}`) +
    numIn("Lender fees", "feePct", d, { suf: "% of loan", step: 0.125, help: FEES_HELP, after: feeFoot(k) }).replace('<label class="f"', `<label class="f fee-f" data-show="feeUnit=pct"${pctOn ? "" : " hidden"}`);
}
/* Switches by itself (David 2026-12-20): a small number (10 or less) is a percent of the loan, a bigger one is dollars.
   While typing, the math and the $ / % switch already follow the number; leaving the box moves it into the matching box. */
const FEE_PCT_MAX = 10;
const feeAsPct = (d, raw) => d.feeUnit === "pct" ? !(+d.feePct > FEE_PCT_MAX) : +raw > 0 && +raw <= FEE_PCT_MAX;
const loanDown = (d) => (+d.price || 0) * (1 - (+d.downPct || 0) / 100);
const FEE_LOAN = {
  cow: ["fees", loanDown], rvb: ["fees", loanDown], equity: ["fees", loanDown], invest: ["fees", loanDown], dscr: ["fees", loanDown], cash: ["lenderFees", loanDown],
  amort: ["fees", (d) => +d.loan || 0], arm: ["fees", (d) => +d.loan || 0], buydown: ["fees", (d) => +d.loan || 0],
  debt: ["fees", (d) => (+d.mBal || 0) + (d.debts || []).filter((x) => x.payoff).reduce((a, x) => a + (+x.bal || 0), 0) + (+d.cc || 0)],
  aff: ["fees", (d) => { try { return affSolve(d).loan || 0; } catch (e) { return 0; } }]
};
const feeKind = (sec) => (sec.id || "").replace(/Sec$/, "");
// Called by wireCalc before the first compute: the fee key reads in dollars whichever way the person typed it
function feeProp(sec, d) {
  const f = FEE_LOAN[feeKind(sec)]; if (!f) return;
  const [k, loanOf] = f, cur = Object.getOwnPropertyDescriptor(d, k);
  if (cur && cur.get) return;
  if (!cur && !isNewSite()) return; // staff versions without a fees box
  let dollars = cur ? cur.value : FEE_EST;
  Object.defineProperty(d, k, { configurable: true, enumerable: true,
    get() {
      const typed = d.feeUnit === "pct" ? +d.feePct || 0 : +dollars || 0; // what's in the box that shows
      return feeAsPct(d, dollars) ? Math.round(Math.max(0, loanOf(d)) * typed / 100) : typed;
    },
    set(v) { dollars = v; } });
  Object.defineProperty(d, "_feeRaw", { configurable: true, enumerable: false, get: () => dollars });
}
// The $ / % switch and the "use our estimate" link
function feeClick(sec, d, e) {
  const f = FEE_LOAN[feeKind(sec)]; if (!f) return false;
  const [k, loanOf] = f;
  const u = e.target.closest("[data-feeunit]"), est = e.target.closest("[data-feeest]");
  if (!u && !est) return false;
  e.preventDefault();
  feeSettle(sec, d);
  if (est || u.dataset.feeunit === "usd") { const v = est ? FEE_EST : (+d[k] || 0); d.feeUnit = "usd"; d[k] = v; const b = sec.querySelector(`input[data-k="${k}"]`); if (b) b.value = v; }
  else if (d.feeUnit !== "pct") { const L = loanOf(d); d.feePct = L > 0 ? Math.round((+d[k] || 0) / L * 100 * 100) / 100 : 1; d.feeUnit = "pct"; const b = sec.querySelector('input[data-k="feePct"]'); if (b) b.value = d.feePct; }
  return true;
}
// Leaving a fees box: a percent typed in the $ box (or dollars in the % box) moves to the right box. True if it moved.
function feeSettle(sec, d) {
  const f = FEE_LOAN[feeKind(sec)]; if (!f) return false;
  const [k] = f, pctNow = d.feeUnit === "pct";
  if (pctNow && +d.feePct > FEE_PCT_MAX) { const v = +d.feePct; d.feeUnit = "usd"; d[k] = v; d.feePct = 1; }
  else if (!pctNow && feeAsPct(d, rawFee(d, k))) { d.feePct = +rawFee(d, k); d.feeUnit = "pct"; d[k] = Math.round(Math.max(0, f[1](d)) * d.feePct / 100); }
  else return false;
  const b$ = sec.querySelector(`input[data-k="${k}"]`), bp = sec.querySelector('input[data-k="feePct"]');
  if (d.feeUnit === "pct") { if (bp) bp.value = d.feePct; if (b$) b$.value = d[k]; } else { if (b$) b$.value = d[k]; if (bp) bp.value = d.feePct; }
  return true;
}
// What the $ box holds, before it is read as a percent
const rawFee = (d, k) => "_feeRaw" in d ? d._feeRaw : d[k];
// The grey line under the box: what the percent comes to, or that $3,000 is our estimate
function feeHint(sec, d) {
  const f = FEE_LOAN[feeKind(sec)]; if (!f || !sec.querySelector("[data-feeunit]")) return;
  const [k, loanOf] = f;
  const asPct = feeAsPct(d, rawFee(d, k));
  sec.querySelectorAll("[data-feeunit]").forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.feeunit === "pct") === asPct)));
  // With the 1-point estimate, the point's cost shows here too (it is counted in the APR on top of these fees)
  const e = d.est && d.est.rate, pt = e && e.pt1 ? `Plus 1 point, about ${usd.format(Math.round(Math.max(0, loanOf(d)) / 100))}, paid at closing. ` : "";
  setHints(sec, { [k]: pt + (asPct ? `About ${usd.format(+d[k] || 0)} on a ${usd.format(Math.max(0, loanOf(d)))} loan`
    : +d[k] === FEE_EST ? "Not sure? This is our estimate." : `Not sure? <button type="button" class="fee-est" data-feeest>Use our ${usd.format(FEE_EST)} estimate</button>`) });
}
const sgn = (v) => (v < 0 ? "−" : "") + usd.format(Math.abs(v));

// One short question for the website assistant (the chat's starter question allows 200 characters)
const askCut = (t) => t.length <= 200 ? t : t.slice(0, 197).replace(/\s+\S*$/, "") + "…";

/* ---------- Keep the current home as a rental, or sell it? ---------- */
const KEEP = {
  label: "Keep and rent, or sell?", tag: "Keep and rent, or sell?", rateKeys: [],
  title: () => "Keep your home and rent it out, or sell?",
  intro: () => "Moving up? Compare selling your current home now with keeping it as a rental: the cash you'd have today, the monthly cash flow as a landlord, and where each path could leave you after a few years.",
  note: "Keep vs sell: rent, vacancy, management and repairs are a percent of rent; taxes, insurance and HOA grow with the home's value; rent grows at the rate shown. The sell-now path assumes the net sale proceeds earn the yearly return shown. The keep path counts every year's cash flow plus the equity you'd have after selling later at the same selling cost. Income taxes, depreciation and capital gains are not included.",
  blank: () => ({ st: DEFAULT_STATE, apprSrc: DEFAULT_SRC, appr: 3, price: 500000, owed: 300000, curRate: 3.5, yrsLeft: 25, rent: 2800, vacancy: 5, mgmt: 8, repairs: 8,
    taxes: 4000, insurance: 2750, taxPct: 0.008, insPct: 0.0055, hoa: 0, rentGrowth: 3, sellPct: 6, ret: 5, years: 10 }),
  ask: (d) => askCut(`I used your keep-or-sell calculator. My home is worth about ${usd.format(d.price)}, I owe ${usd.format(d.owed)}, and it could rent for ${usd.format(d.rent)}/mo. Should I keep it as a rental or sell before I buy?`),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>Your current home</h2></div>
      ${FILL_NOTE}<div class="panel fields calc-in">
        ${numIn("Current value", "price", d, { pre: "$", step: 5000, help: "Your best estimate of what it would sell for now. A recent comparable sale nearby, or an agent's opinion, is a good starting point." })}
        ${numIn("Mortgage balance", "owed", d, { pre: "$", step: 1000, help: "What you still owe. Your latest mortgage statement shows it." })}
        ${numIn("Your current mortgage rate", "curRate", d, { suf: "%", step: 0.125, help: "The rate on the loan you have now (it's on your statement). This is your existing loan, not a rate we're offering." })}
        ${numIn("Years left on it", "yrsLeft", d, { suf: "years", step: 1, min: 1 })}
        ${numIn("Cost to sell", "sellPct", d, { suf: "% of price", step: 0.5, help: "Agent commissions, title, transfer taxes and other selling costs. 6% to 8% of the price is common, but commissions are negotiable." })}
      </div>
      <div class="calc-head"><h2>If you rent it out</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Rent / mo", "rent", d, { pre: "$", step: 50, help: "What similar homes nearby rent for. Rental listings for your neighborhood, or a property manager, can tell you." })}
        ${numIn("Vacancy", "vacancy", d, { suf: "% of rent", step: 1, help: "Time between tenants with no rent coming in. 5% is about 2½ weeks a year." })}
        ${numIn("Property management", "mgmt", d, { suf: "% of rent", step: 1, help: "A manager usually charges 8% to 10% of rent. Use 0 if you'll manage it yourself." })}
        ${numIn("Repairs and reserves", "repairs", d, { suf: "% of rent", step: 1, help: "Money for repairs between tenants and big items like a roof or furnace. 5% to 10% of rent is a common set-aside." })}
        ${numIn("Property taxes / yr", "taxes", d, { pre: "$", step: 100, help: "Property taxes are set by the county and paid every year, usually as part of your monthly mortgage payment. If your taxes are paid through your mortgage (escrowed), your current mortgage statement shows what you pay. Otherwise, your county tax bill has it." })}
        ${numIn("Homeowners insurance / yr", "insurance", d, { pre: "$", step: 100, help: "Use what you pay for homeowners insurance now. If it's paid through your mortgage (escrowed), your current mortgage statement shows it. Otherwise, your policy or your insurance agent can tell you." })}
        ${numIn("HOA / mo", "hoa", d, { pre: "$", step: 10, help: HELP.hoa })}
        ${numIn("Rent increase / yr", "rentGrowth", d, { suf: "%", step: 0.5, help: HELP.rentGrowth })}
        ${stateSel(d)}${apprIn(d)}
        ${numIn("Yearly return on sale cash", "ret", d, { suf: "%", step: 0.5, help: "If you sell, what the cash could earn instead, for example in savings or investments. It's only for comparing the two paths; returns aren't guaranteed." })}
      </div>
      <div class="results-head"><h2>Today</h2></div>
      <div class="highlights" id="kpNow"></div>
      <div class="results-head"><h2 id="kpH"></h2><div><span class="seg-label">Looking ahead</span>${segIn("years", d, [3, 5, 10, 15], "yrs")}</div></div>
      <div class="highlights" id="kpHl"></div>
      ${tableMore('<div class="table-wrap"><table id="kpTable"></table></div>', "year by year")}
      <details class="good-know"><summary>Good to know before you decide</summary><ul>
        <li>When you buy your next home, lenders can usually count part of the rent from a signed lease (often 75%) toward qualifying, which offsets the rental's payment.</li>
        <li>Selling within about 3 years of moving out may keep the home-sale tax exclusion ($250,000 of gain, $500,000 for married couples). Renting longer than that can lose it. A tax professional can tell you how it applies to you.</li>
        <li>Keeping the home means keeping its equity tied up, so you may need other savings for the next down payment and the rental's reserves.</li>
      </ul></details>
      ${EX_BOX}`;
    const compute = () => {
      const g = apprOf(d) / 100, rg = d.rentGrowth / 100, sell = d.sellPct / 100, n = Math.max(1, +d.yrsLeft || 1);
      const pi = pmtC(d.owed, +d.curRate || 0, n), netNow = d.price * (1 - sell) - d.owed;
      const yr = (y) => {
        const rent = d.rent * 12 * Math.pow(1 + rg, y - 1), grow = Math.pow(1 + g, y - 1);
        const ops = rent * (d.vacancy + d.mgmt + d.repairs) / 100, fixed = (d.taxes + d.insurance) * grow + d.hoa * 12, debt = y <= n ? pi * 12 : 0;
        return { rent, ops, fixed, debt, cf: rent - ops - fixed - debt };
      };
      const y1 = yr(1);
      sec.querySelector("#kpNow").innerHTML =
        hlBox("Cash if you sell now", sgn(netNow), `${usd.format(d.price)} − ${pct(+d.sellPct, 1)} selling costs − ${usd.format(d.owed)} loan`) +
        hlBox("Cash flow if you rent it", sgn(y1.cf / 12) + "/mo", y1.cf >= 0 ? "first year, after the mortgage and every expense" : '<span class="pill warn">costs you money each month</span> first year, after the mortgage and every expense') +
        hlBox("Your mortgage payment", usd.format(pi) + "/mo", `principal and interest at your ${pct(+d.curRate || 0)}`);
      let cfSum = 0; const rows = [];
      for (let y = 1; y <= d.years; y++) {
        cfSum += yr(y).cf;
        const v = d.price * Math.pow(1 + g, y), b = balAfter(d.owed, +d.curRate || 0, n, Math.min(y, n) * 12);
        const keep = cfSum + v * (1 - sell) - b, sold = netNow * Math.pow(1 + d.ret / 100, y);
        rows.push({ y, cf: yr(y).cf, v, b, keep, sold });
      }
      const last = rows[rows.length - 1], diff = last.keep - last.sold, keepWins = diff >= 0;
      sec.querySelector("#kpH").textContent = `After ${d.years} years`;
      sec.querySelector("#kpHl").innerHTML =
        hlBox(keepWins ? "Keeping comes out ahead by" : "Selling comes out ahead by", usd.format(Math.abs(diff)), "in total money you'd have, before income taxes", "good") +
        hlBox("Keep and rent", sgn(last.keep), `${sgn(cfSum)} total cash flow + ${usd.format(last.v * (1 - sell) - last.b)} equity after selling then`, keepWins ? "good" : "") +
        hlBox("Sell now", sgn(last.sold), `${sgn(netNow)} growing ${pct(+d.ret, 1)} a year`, keepWins ? "" : "good");
      sec.querySelector("#kpTable").innerHTML = `<thead><tr><th>Year</th><th>Rental cash flow</th><th>Home value</th><th>Loan balance</th><th>Keep: total</th><th>Sell: total</th></tr></thead><tbody>
        ${rows.map((r) => `<tr><td>${r.y}</td><td>${sgn(r.cf)}</td><td>${usd.format(r.v)}</td><td>${usd.format(r.b)}</td><td${r.keep >= r.sold ? ' class="best"' : ""}>${sgn(r.keep)}</td><td${r.sold > r.keep ? ' class="best"' : ""}>${sgn(r.sold)}</td></tr>`).join("")}</tbody>`;
      setExample(sec, estLines(d, [
        `Your current loan: ${usd.format(d.owed)} at ${pct(+d.curRate || 0)} with ${n} years left (principal and interest ${usd2(pi)}/mo). This calculator doesn't offer or price a new loan.`,
        `Home value grows ${pct(apprOf(d), 2)} a year (${apprLabel(d)}); rent grows ${pct(+d.rentGrowth, 1)} a year; selling costs ${pct(+d.sellPct, 1)} now or later.`,
        `Rental expenses: vacancy ${pct(+d.vacancy, 1)}, management ${pct(+d.mgmt, 1)}, repairs and reserves ${pct(+d.repairs, 1)} of rent, plus taxes, insurance and HOA as entered.`,
        `Sale cash is assumed to earn ${pct(+d.ret, 1)} a year. Returns aren't guaranteed. Income taxes, depreciation and capital gains are not included.`
      ]));
    };
    wireCalc(sec, d, compute, changed);
  }
};

/* ---------- DSCR: will the rent cover the payment? ---------- */
const DSCR = {
  label: "Will the rent cover the payment?", tag: "DSCR rent check", rateKeys: ["rate"],
  title: () => "Will the rent cover the payment?",
  intro: () => "Investor loans called DSCR loans qualify the property on its rent instead of your income. Lenders divide the rent by the full monthly payment (principal, interest, taxes, insurance and HOA). This shows that ratio and the rent you'd need.",
  note: "DSCR = monthly rent ÷ monthly principal, interest, taxes, insurance and HOA. Lenders usually use the lower of the lease and the appraiser's market rent. Minimum ratios, down payments and pricing vary by program.",
  blank: () => ({ price: 400000, downPct: 25, rate: "", term: 30, points: 0, fees: FEE_EST, rent: 2900, taxes: 3200, insurance: 2200, taxPct: 0.008, insPct: 0.0055, hoa: 0 }),
  ask: (d) => askCut(`I ran your DSCR rent check: ${usd.format(d.price)} rental, ${pct(+d.downPct, 1)} down, rent ${usd.format(d.rent)}/mo${rateIs(d.rate) ? `, at a ${pct(+d.rate)} test rate` : ""}. Would this qualify for a DSCR loan?`),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>The property and the loan</h2></div>
      ${FILL_NOTE}<div class="panel fields calc-in">
        ${numIn("Price or value", "price", d, { pre: "$", step: 5000 })}
        ${numIn("Down payment", "downPct", d, { suf: "%", step: 1, help: "Investor loans usually need 20% to 25% down. Some allow 15%." })}
        ${numIn("Your interest rate", "rate", d, { suf: "%", step: 0.125, help: RATE_HELP })}
        ${termIn(d, [[30, "30 years"], [15, "15 years"], ...TERM40])}
        ${numIn("Points", "points", d, { suf: "% of loan", step: 0.125, help: "Points are an upfront fee to lower the rate. Investor loans often have some. They count in the APR." })}
        ${feeIn("fees", d)}
      </div>
      <div class="calc-head"><h2>Rent and costs</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Monthly rent", "rent", d, { pre: "$", step: 50, help: "The lease rent, or what similar homes nearby rent for. The appraiser also estimates market rent, and lenders usually use the lower of the two." })}
        ${numIn("Property taxes / yr", "taxes", d, { pre: "$", step: 100, help: HELP.taxes })}
        ${numIn("Insurance / yr", "insurance", d, { pre: "$", step: 100, help: "A landlord (dwelling) policy. We start at 0.55% of the price a year. An insurance agent can quote the real cost." })}
        ${numIn("HOA / mo", "hoa", d, { pre: "$", step: 10, help: HELP.hoa })}
      </div>
      <div class="results-head rate-free"><h2>What this rent supports</h2></div>
      <div class="highlights rate-free" id="dsFree"></div>
      ${RATE_ASK("the payment, the ratio and the APR")}
      <div class="results-head"><h2>The ratio lenders look at</h2></div>
      <div class="highlights" id="dsHl"></div>
      <div class="table-wrap"><table id="dsTable"></table></div>
      ${EX_BOX}`;
    const compute = () => {
      const has = rateIs(d.rate), loan = d.price * (1 - d.downPct / 100), tia = (d.taxes + d.insurance) / 12 + (+d.hoa || 0);
      const maxAt = (x) => d.rent / x;
      sec.querySelector("#dsFree").innerHTML =
        hlBox("Taxes, insurance and HOA", usd.format(tia) + "/mo", "these come out before principal and interest") +
        hlBox("Most total payment at 1.00", usd.format(maxAt(1)) + "/mo", `rent covers the payment exactly, leaving ${usd.format(Math.max(0, maxAt(1) - tia))} for principal and interest`) +
        hlBox("Most total payment at 1.25", usd.format(maxAt(1.25)) + "/mo", "a stronger ratio, which often gets better pricing");
      rateGate(sec, has);
      const rate = +d.rate || 0, io = ioYrs(d), pi = io ? Math.round(loan * rate / 1200 * 100) / 100 : pmtC(loan, rate, d.term), later = pmtC(loan, rate, d.term - io), total = pi + tia, ratio = total > 0 ? d.rent / total : 0;
      const fc = loan * (+d.points || 0) / 100 + (+d.fees || 0), apr = has ? aprIO(loan, rate, d.term, io, fc) : null;
      const pill = ratio >= 1.25 ? '<span class="pill">Strong</span>' : ratio >= 1 ? '<span class="pill">Rent covers it</span>' : '<span class="pill warn">Below 1.00</span>';
      sec.querySelector("#dsHl").innerHTML =
        hlBox("Debt service coverage", ratio ? ratio.toFixed(2) : "–", `${pill} ${usd.format(d.rent)} rent ÷ ${usd.format(total)} payment`, ratio >= 1 ? "good" : "", DSCR_HELP) +
        hlBox("Total monthly payment", usd.format(total), `${usd.format(pi)} ${io ? `interest only (then ${usd.format(later)})` : "principal and interest"} + ${usd.format(tia)} taxes, insurance, HOA`) +
        hlBox("Rent needed", `${usd.format(total)} / ${usd.format(total * 1.25)}`, "for a 1.00 / 1.25 ratio") +
        hlBox(d.est && d.est.rate ? "Estimated rate and APR" : "Rate and APR", has ? `${pct(rate)}${+d.points ? ` with ${d.points} pts` : ""} · APR ${aprTxt(apr)}` : "–", `${d.term}-year fixed${io ? `, first ${io} interest-only` : ""}, ${usd.format(loan)} loan, ${pct(+d.downPct, 1)} down`);
      const row = (l, v, cls = "") => `<tr class="${cls}"><td>${l}</td><td>${v}</td></tr>`;
      sec.querySelector("#dsTable").innerHTML = `<thead><tr><th></th><th>Per month</th></tr></thead><tbody>
        ${row(io ? `Interest only, first ${io} years (${usd.format(loan)} at ${pct(rate)}; then ${usd.format(later)} principal and interest)` : `Principal and interest (${usd.format(loan)} at ${pct(rate)}, ${d.term} years)`, usd.format(pi))}
        ${row("Property taxes", usd.format(d.taxes / 12))}${row("Insurance", usd.format(d.insurance / 12))}${row("HOA", usd.format(+d.hoa || 0))}
        ${row("Total payment", usd.format(total), "strong")}${row("Rent", usd.format(d.rent))}
        ${row("Rent left after the payment", sgn(d.rent - total), "strong")}</tbody>`;
      setExample(sec, estLines(d, [
        has ? `Loan: ${usd.format(loan)} (${pct(+d.downPct, 1)} down on ${usd.format(d.price)}), ${d.term}-year fixed at the ${pct(rate)} rate you entered. ${io ? `Interest only ${usd2(pi)}/mo for ${io * 12} months, then principal and interest ${usd2(later)}/mo for ${(d.term - io) * 12} months. 40-year and interest-only loans are shown as an illustration, not an offer; not every property or borrower qualifies.` : `Principal and interest ${usd2(pi)}/mo for ${d.term * 12} months.`}` : "Type a rate to see the payment and APR.",
        has ? `Estimated APR ${aprTxt(apr)}, counting ${pct(+d.points || 0)} in points and ${usd.format(+d.fees || 0)} in lender fees as finance charges.` : "",
        `Taxes ${usd.format(d.taxes)}/yr, insurance ${usd.format(d.insurance)}/yr and HOA ${usd.format(+d.hoa || 0)}/mo as entered. The payment with them is higher than principal and interest alone.`,
        "Investment property loans are for business purposes. Minimum ratio, credit, reserves and down payment depend on the program."
      ]));
    };
    wireCalc(sec, d, compute, changed);
    wireEstimates(sec, d, EST_KIND.dscr);
  }
};

/* ---------- HELOC or cash-out refinance? ----------
   Stephanie's review (2026-12-09): the HELOC minimum is interest only (draw × rate ÷ 12, variable); closing costs come out of the
   cash on both paths (nothing out of pocket); HELOC costs ≈ $1,700 + a 1–2% origination fee; cash-out other costs ≈ $4,600 (no escrows);
   home equity lines go up to 90% of the value (both loans together), cash-out refinances up to 80%. The HELOC details live in the (i).
   Her 2026-12-09 follow-ups: HELOC costs are "roughly" (could be up to); cash-out closing costs are one $4,600 figure; the current payment box
   is the TOTAL payment (principal, interest, taxes and insurance) and the cash-out payment adds the same escrow, so both sides compare apples to apples. */
// A loan paid at a set monthly payment: what's paid and what's still owed after m months (stops once it's paid off)
function amortAt(bal, ratePct, pay, m) {
  const r = ratePct / 1200; let paid = 0;
  for (let t = 0; t < m && bal > 0.005; t++) { const due = Math.min(pay, bal * (1 + r)); bal = bal * (1 + r) - due; paid += due; }
  return { paid, end: Math.max(0, bal) };
}
const HELOC_MAX = 90, CO_MAX = 80;
const HELOC = {
  label: "HELOC or cash-out refinance?", tag: "HELOC vs cash-out", rateKeys: ["helocRate", "coRate"],
  title: () => "HELOC or cash-out refinance?",
  intro: () => "Two ways to turn equity into cash: keep your current mortgage and add a home equity line (HELOC), or replace it with one bigger new loan. Which costs less depends mostly on your current rate.",
  note: "HELOC vs cash-out: the HELOC path keeps your current loan as it is and shows the HELOC's interest-only minimum payment. HELOC rates are variable and shown here at today's rate for the whole period. On both paths the closing costs come out of the cash you take, so nothing comes out of your pocket. Cost over the period = every payment made + what's still owed at the end − what you owe today and the cash you actually receive.",
  blank: () => ({ value: 600000, owed: 300000, curRate: 3.5, yrsLeft: 25, curPI: "", cash: 75000, helocRate: "", helocOrig: 1.5, helocFees: 1700, helocPay: "io", coRate: "", coTerm: 30, coFees: 0, coOther: 4600, years: 10 }),
  ask: (d) => askCut(`I compared a HELOC with a cash-out refi: home ${usd.format(d.value)}, owe ${usd.format(d.owed)} at ${pct(+d.curRate || 0)}, need ${usd.format(d.cash)}. Which makes more sense for me?`),
  mount(sec, d, changed) {
    if (d.helocOrig === undefined) d.helocOrig = 1.5;
    if (+d.coFees === 1495) d.coFees = 0; // links made before Dec 9, 2026: the $4,600 is now the whole closing cost
    sec.innerHTML = `
      <div class="calc-head"><h2>Your home and the cash you need</h2></div>
      ${FILL_NOTE}<div class="panel fields calc-in">
        ${numIn("Current value", "value", d, { pre: "$", step: 5000 })}
        ${numIn("Mortgage balance", "owed", d, { pre: "$", step: 1000 })}
        ${numIn("Your current mortgage rate", "curRate", d, { suf: "%", step: 0.125, help: "The rate on the loan you have now (it's on your statement). This is your existing loan, not a rate we're offering." })}
        ${numIn("Years left on it", "yrsLeft", d, { suf: "years", step: 1, min: 1 })}
        ${numIn("Current total monthly payment", "curPI", d, { pre: "$", step: 10, hint: true, opt: true, help: "Your whole monthly payment from your statement: principal, interest, property taxes and homeowners insurance. The taxes and insurance part stays with you either way, so we add it to the cash-out payment too. Leave it blank and we'll estimate it from your balance, rate, years left and the home's value." })}
        ${numIn("Cash to take out", "cash", d, { pre: "$", step: 5000, help: "The amount you'd borrow: drawn on the HELOC, or added to the new loan with a cash-out refinance. The closing costs come out of this amount, so nothing comes out of your pocket." })}
      </div>
      <div class="calc-head"><h2>Home equity line (HELOC)</h2></div>
      <div class="panel fields calc-in">
        ${numIn("HELOC rate", "helocRate", d, { suf: "%", step: 0.125, help: RATE_HELP + " HELOC rates are variable, so the rate and the payment can go up or down." })}
        ${selIn("How you'd pay it", "helocPay", d, [["io", "Interest only (the minimum)"], ["10", "Pay off in 10 years"], ["20", "Pay off in 20 years"]], "During the draw period (often 10 years) the minimum payment is usually interest only: the amount drawn × the rate ÷ 12. Paying principal too costs more each month but clears the debt.")}
        ${numIn("Origination fee", "helocOrig", d, { suf: "%", step: 0.25, help: "The fee to open the line, as a percent of the line. Roughly 1.5%; it's often 1% to 2% and can be more. It comes out of the draw." })}
        ${numIn("Other HELOC costs", "helocFees", d, { pre: "$", step: 100, help: "Appraisal, title, recording and similar costs to open the line: roughly $1,700, and they can be more or less. They come out of the draw, so nothing comes out of your pocket." })}
      </div>
      <div class="calc-head"><h2>Cash-out refinance</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Cash-out rate", "coRate", d, { suf: "%", step: 0.125, help: RATE_HELP + " Cash-out rates are usually a bit higher than a regular refinance." })}
        ${selIn("Term", "coTerm", d, [[30, "30 years"], [20, "20 years"], [15, "15 years"]])}
        ${numIn("Closing costs", "coOther", d, { pre: "$", step: 100, help: "Everything together: lender fees, appraisal, title and recording, roughly $4,600. Setting up escrow for taxes and insurance isn't included. They come out of the cash you take, so nothing comes out of your pocket." })}
      </div>
      <div class="results-head rate-free"><h2>Your equity</h2></div>
      <div class="highlights rate-free" id="hcFree"></div>
      ${RATE_ASK("which option costs less (it takes both rates)", true)}
      <div class="results-head"><h2 id="hcH"></h2><div><span class="seg-label">Over</span>${segIn("years", d, [3, 5, 10, 15], "yrs")}</div></div>
      <div class="highlights" id="hcHl"></div>
      <div class="table-wrap"><table id="hcTable" class="wordy"></table></div>
      ${EX_BOX}`;
    const compute = () => {
      const n0 = Math.max(1, +d.yrsLeft || 1), cur = +d.curRate || 0, cash = +d.cash || 0, owed = +d.owed || 0, value = +d.value || 0;
      const tot = owed + cash, cltv = value > 0 ? tot / value * 100 : 0;
      const hCosts = Math.round(cash * (+d.helocOrig || 0) / 100) + (+d.helocFees || 0), coCosts = (+d.coFees || 0) + (+d.coOther || 0);
      const hNet = Math.max(0, cash - hCosts), coNet = Math.max(0, cash - coCosts), coLoan = tot;
      const maxH = Math.max(0, value * HELOC_MAX / 100 - owed), maxCo = Math.max(0, value * CO_MAX / 100 - owed);
      sec.querySelector("#hcFree").innerHTML =
        hlBox("Equity today", usd.format(Math.max(0, value - owed)), `${pct(value > 0 ? (value - owed) / value * 100 : 0, 1)} of the home's value`) +
        hlBox("Most you could take out", usd.format(maxH), `with a HELOC, up to ${HELOC_MAX}% of the value counting both loans · about ${usd.format(maxCo)} with a cash-out refinance, up to ${CO_MAX}%`, "", "These are the usual limits for a home you live in. What you can actually borrow depends on your credit, income, the property and the appraisal. Closing costs come out of the amount you take.") +
        hlBox("After taking the cash", pct(cltv, 1) + " borrowed", "of the home's value, both loans together", cltv <= CO_MAX ? "good" : "") +
        hlBox("Good to know", cltv > HELOC_MAX ? '<span class="pill warn">Over 90%</span>' : cltv > CO_MAX ? '<span class="pill warn">Over 80%</span>' : '<span class="pill">Within 80%</span>',
          cltv > HELOC_MAX ? `That's more than most home equity lines allow (up to ${HELOC_MAX}% of the value). Try a smaller amount.` : cltv > CO_MAX ? `A cash-out refinance usually tops out at ${CO_MAX}% of the value. A home equity line can go up to ${HELOC_MAX}%.` : "Both options are often possible at this level.");
      const has = rateIs(d.helocRate) && rateIs(d.coRate); rateGate(sec, has);
      const hr = +d.helocRate || 0, cr = +d.coRate || 0, m = d.years * 12, io = d.helocPay === "io";
      // Current loan: the payment they typed, or the one figured from balance, rate and years left
      // The box is the TOTAL payment (Stephanie 2026-12-09). Principal and interest come from balance, rate and years left; the rest is
      // taxes and insurance (escrow), which stays the same either way and is added to both sides. Blank: escrow estimated from the value.
      const typed = +d.curPI > 0, piCalc = pmtC(owed, cur, n0), escEst = Math.round(value * (0.008 + 0.0055) / 12 * 100) / 100;
      const curPay = typed ? Math.min(+d.curPI, piCalc) : piCalc, escrow = typed ? Math.max(0, +d.curPI - piCalc) : escEst;
      const curA = amortAt(owed, cur, curPay, m);
      setHints(sec, { curPI: typed ? (escrow > 0 ? `About ${usd2(curPay)} principal and interest + ${usd2(escrow)} taxes and insurance.` : `That's about the principal and interest alone, so we added no taxes and insurance.`)
        : `We estimated ${usd2(piCalc + escEst)}/mo: ${usd2(piCalc)} principal and interest + about ${usd2(escEst)} taxes and insurance.` });
      const hPay = io ? Math.round(cash * hr / 12) / 100 : pmtC(cash, hr, +d.helocPay);
      const hA = io ? { paid: hPay * m, end: cash } : amortAt(cash, hr, hPay, m);
      const helocCost = curA.paid + curA.end + hA.paid + hA.end - (owed + hNet);
      const coPay = pmtC(coLoan, cr, d.coTerm), coA = amortAt(coLoan, cr, coPay, m);
      const coCost = coA.paid + coA.end - (owed + coNet);
      const blended = tot > 0 ? (owed * cur + cash * hr) / tot : 0;
      // APR counts the whole closing cost (we don't split lender fees out of it), so it may read a little high
      const coApr = has ? aprFixed(coLoan, cr, d.coTerm, coCosts) : null;
      const helocWins = helocCost <= coCost;
      const hWhat = io ? "interest-only minimum" : `paid off over ${d.helocPay} years`;
      const hEst = d.est && d.est.helocRate;
      const hInfo = `The HELOC's ${io ? "minimum payment is interest only" : "payment pays it off"}: ${io ? `${usd.format(cash)} × ${pct(hr)} ÷ 12 = ${usd2(hPay)} a month. The balance stays ${usd.format(cash)} until you pay it down` : `${usd2(hPay)} a month for ${d.helocPay} years`}. HELOC rates are variable: the rate and payment can change, and the payment can rise when the draw period ends. For a home equity line the APR is the interest rate and doesn't include fees. ${hEst ? `${pct(hr)} is our conservative example rate for a home equity line, assuming ${(RATES && RATES.margins.heloc && RATES.margins.heloc.credit) || 780}+ credit, borrowing up to ${HELOC_MAX}% of the home's value and a single-family home you live in. Estimate only, not a quote. ` : ""}Costs to open it (roughly ${usd.format(hCosts)} here, and they can be more) come out of the draw.`;
      sec.querySelector("#hcH").textContent = `Over ${d.years} years`;
      sec.querySelector("#hcHl").innerHTML =
        hlBox(helocWins ? "HELOC costs less by" : "Cash-out costs less by", usd.format(Math.abs(coCost - helocCost)), `over ${d.years} years, counting interest and costs`, "good") +
        hlBox("Keep your loan + HELOC", usd.format(curPay + escrow + hPay) + "/mo", `${usd.format(curPay + escrow)} current payment with taxes and insurance + ${usd.format(hPay)} HELOC (${hWhat}, variable) · blended rate ${pct(blended, 2)}`, helocWins ? "good" : "") +
        hlBox("Cash-out refinance", usd.format(coPay + escrow) + "/mo", `${usd.format(coPay)} principal and interest + ${usd.format(escrow)} taxes and insurance · ${usd.format(coLoan)} new loan at ${pct(cr)} · APR ${aprTxt(coApr)}`, helocWins ? "" : "good") +
        hlBox("HELOC rate and APR", `${pct(hr)} · APR ${pct(hr)}`, "variable: the rate and payment can change", "", hInfo);
      const row = (l, a, b, cls = "", help = "") => `<tr class="${cls}"><td>${l}${help ? infoBtn(l) + helpBox(help) : ""}</td><td>${a}</td><td>${b}</td></tr>`;
      sec.querySelector("#hcTable").innerHTML = `<thead><tr><th></th><th>Keep loan + HELOC</th><th>Cash-out refinance</th></tr></thead><tbody>
        ${row("Rate", `${pct(cur)} on ${usd.format(owed)} + ${pct(hr)} on ${usd.format(cash)} (APR ${pct(hr)}, variable)`, `${pct(cr)} on ${usd.format(coLoan)} (APR ${aprTxt(coApr)})`)}
        ${row("New loan amount", `${usd.format(cash)} HELOC (your ${usd.format(owed)} loan stays as it is)`, `${usd.format(coLoan)} (your ${usd.format(owed)} balance + ${usd.format(cash)} cash out)`)}
        ${row("Current loan payment", `${usd.format(curPay)} principal and interest${typed ? "" : " (figured from your balance, rate and years left)"}`, "Paid off by the new loan")}
        ${row("New payment", `${usd.format(hPay)} HELOC ${hWhat} (variable)`, `${usd.format(coPay)} principal and interest`)}
        ${row("Taxes and insurance", `${usd.format(escrow)}${typed ? "" : " (estimated)"}`, `${usd.format(escrow)} (the same)`)}
        ${row("Total monthly payment", usd.format(curPay + escrow + hPay), usd.format(coPay + escrow), "strong", "Principal, interest, taxes and insurance. Taxes and insurance stay the same with either option, so they're added to both sides.")}
        ${row("Costs to get the cash", `roughly ${usd.format(hCosts)} (${pct(+d.helocOrig || 0, 2)} origination + ${usd.format(+d.helocFees || 0)} other; could be more), taken out of the draw`, `roughly ${usd.format(coCosts)}${+d.coFees ? ` (${usd.format(+d.coFees)} lender fees + ${usd.format(+d.coOther || 0)} other)` : ""}, taken out of the cash`)}
        ${row("Cash in your pocket", `${usd.format(hNet)}, nothing out of pocket`, `${usd.format(coNet)}, nothing out of pocket`)}
        ${row(`Payments over ${d.years} years`, `${usd.format(curA.paid + hA.paid)}`, usd.format(coA.paid), "", `Every principal and interest payment added up over ${d.years} years (${m} months). For the HELOC path that's your current loan's payment plus the HELOC payment. Taxes and insurance are left out here because they're the same either way.`)}
        ${row(`Still owed after ${d.years} years`, `${usd.format(curA.end + hA.end)} (${usd.format(curA.end)} current loan + ${usd.format(hA.end)} HELOC)`, usd.format(coA.end), "", `Your current loan keeps going down with its normal payments. ${io ? "An interest-only HELOC balance doesn't go down unless you pay extra." : "The HELOC goes down with its payments."}`)}
        ${row(`Cost over ${d.years} years`, usd.format(helocCost), usd.format(coCost), "strong", "Every payment made + what's still owed at the end − what you owe today − the cash you actually receive. It counts interest and closing costs, so the two paths compare fairly.")}</tbody>`;
      setExample(sec, estLines({ est: Object.fromEntries(Object.entries(d.est || {}).filter(([k]) => k !== "helocRate")) }, [
        `Your current loan: ${usd.format(owed)} at ${pct(cur)} with ${n0} years left, ${usd2(curPay)}/mo principal and interest${typed ? " (as you entered)" : " (figured from your balance, rate and years left)"}.`,
        has ? `Cash-out refinance: ${usd.format(coLoan)} new loan (your ${usd.format(owed)} balance + ${usd.format(cash)} cash out). Closing costs of ${usd.format(coCosts)} come out of the cash, so you'd receive about ${usd.format(coNet)} with nothing out of pocket. ${d.coTerm}-year fixed at the ${pct(cr)} rate you entered, ${usd2(coPay)}/mo principal and interest for ${d.coTerm * 12} months. Estimated APR ${aprTxt(coApr)}, which counts all ${usd.format(coCosts)} of closing costs, so it may read a little high.` : "Type both rates to compare the two options.",
        has ? `Home equity line: see the (i) beside "HELOC rate and APR" for its details. Its costs of roughly ${usd.format(hCosts)} come out of the draw, so you'd receive about ${usd.format(hNet)}.` : "",
        `Monthly payments include ${usd2(escrow)} of taxes and insurance on both sides${typed ? ", the part of your total payment above principal and interest" : ", estimated at 0.80% (taxes) and 0.55% (insurance) of the home's value a year"}. The HELOC shows ${io ? "its interest-only minimum" : "principal and interest"}. Taxes and insurance are left out of the cost over time because they're the same either way.`
      ]));
    };
    wireCalc(sec, d, compute, changed);
    wireEstimates(sec, d, EST_KIND.heloc);
  }
};

/* ---------- Temporary buydown: early-year savings and break-even ---------- */
const BUYDOWN = {
  label: "Temporary buydown", tag: "Temporary buydown", rateKeys: ["rate"],
  title: () => "Is a temporary buydown worth it?",
  intro: () => "A temporary buydown lowers your rate for the first one to three years, paid for up front, often by the seller or builder. See what it saves each year, what it costs, and how it compares with paying the same money for a permanently lower rate.",
  note: "Temporary buydown: the payment is lowered by 1 to 3 points of rate in the first years and then returns to the full note rate. Its cost equals the total of those payment reductions and is paid at closing into an account that covers the difference. You qualify at the full note rate.",
  blank: () => ({ loan: 400000, rate: "", term: 30, kind: "21", fees: FEE_EST, payer: "seller", permRate: "", years: 7 }),
  ask: (d) => askCut(`I looked at a ${d.kind === "321" ? "3-2-1" : d.kind === "21" ? "2-1" : "1-0"} temporary buydown on a ${usd.format(d.loan)} loan${d.payer === "seller" ? " paid by the seller" : ""}. Is it worth it compared with a permanent buydown?`),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>The loan</h2></div>
      ${FILL_NOTE}<div class="panel fields calc-in">
        ${numIn("Loan amount", "loan", d, { pre: "$", step: 5000 })}
        ${numIn("Your interest rate", "rate", d, { suf: "%", step: 0.125, help: RATE_HELP + " This is the full rate you'd pay after the buydown ends." })}
        ${selIn("Term", "term", d, [[30, "30 years"], [20, "20 years"], [15, "15 years"]])}
        ${selIn("Buydown", "kind", d, [["10", "1-0 (1% lower in year 1)"], ["21", "2-1 (2% lower year 1, 1% year 2)"], ["321", "3-2-1 (3%, 2%, 1% lower)"]])}
        ${selIn("Who pays for it", "payer", d, [["seller", "Seller or builder"], ["you", "You"]])}
        ${feeIn("fees", d)}
        ${numIn("Optional: permanent rate", "permRate", d, { suf: "%", step: 0.125, wide: true, help: "If your Mortgage Broker quotes a permanently lower rate for paying the same amount as points, type it here to see which saves more and when the permanent rate pulls ahead." })}
      </div>
      ${RATE_ASK("the savings and the APR")}
      <div class="results-head"><h2>Your payments year by year</h2></div>
      <div class="highlights" id="bdHl"></div>
      <div class="table-wrap"><table id="bdTable"></table></div>
      <div class="results-head" id="bdPermH"><h2>Temporary vs permanent buydown</h2><div><span class="seg-label">If you keep the loan</span>${segIn("years", d, [3, 5, 7, 10], "yrs")}</div></div>
      <div class="highlights" id="bdPerm"></div>
      ${EX_BOX}`;
    const compute = () => {
      const has = rateIs(d.rate); rateGate(sec, has);
      const r = +d.rate || 0, steps = d.kind === "321" ? [3, 2, 1] : d.kind === "21" ? [2, 1] : [1];
      const full = pmtC(d.loan, r, d.term);
      // The buydown lowers the payment; the balance still follows the full note rate's schedule
      const yrs = steps.map((s, i) => { const rr = Math.max(0, r - s), p = pmtC(d.loan, rr, d.term); return { y: i + 1, rr, p, save: full - p }; });
      const cost = yrs.reduce((a, x) => a + x.save * 12, 0);
      const estPts = d.est && d.est.rate && d.est.rate.pt1 ? 1 : 0; // the 1-point estimate's point counts in the APR
      const apr = has ? aprFixed(d.loan, r, d.term, (+d.fees || 0) + d.loan * estPts / 100) : null;
      sec.querySelector("#bdHl").innerHTML =
        hlBox("Year 1 savings", usd.format(yrs[0].save) + "/mo", `${usd.format(yrs[0].p)} instead of ${usd.format(full)} at ${pct(yrs[0].rr)}`, "good") +
        // Stephanie 2026-12-12: show where the total comes from (each year's monthly savings × 12, added up)
        hlBox("Total saved", usd.format(cost), `${yrs.map((x) => `${usd.format(x.save * 12)} in year ${x.y}`).join(" + ")}. This is also what the buydown costs.`, "",
          `Each year of the buydown, your payment is lower than the full payment of ${usd.format(full)}/mo. ${yrs.map((x) => `Year ${x.y}: ${usd.format(x.save)}/mo less × 12 months = ${usd.format(x.save * 12)}`).join(". ")}. Added up, that's ${usd.format(cost)}. The buydown costs the same amount, because that money is set aside at closing to cover the lower payments.`) +
        hlBox("Who pays the cost", d.payer === "seller" ? "Seller or builder" : "You, at closing", d.payer === "seller" ? "you keep the savings without paying for them" : "you get the money back as lower payments") +
        hlBox("Full payment from year " + (steps.length + 1), usd.format(full) + "/mo", `${pct(r)} note rate · APR ${aprTxt(apr)}`);
      if (has && +d.loan > 0) sec._out = { cost: [cost, d.payer === "seller" ? 1 : 2], kind: [steps.length], pays: apr ? [yrs[0].p, yrs[1] ? yrs[1].p : 0, yrs[2] ? yrs[2].p : 0, full, r, apr, +d.loan, +d.term, d.est && d.est.rate ? 1 : 0] : null, loan: [+d.loan] }; // "Send to my agent"
      sec.querySelector("#bdTable").innerHTML = `<thead><tr><th>Year</th><th>Rate you pay</th><th>Principal &amp; interest</th><th>Savings / mo</th><th>Savings / yr</th></tr></thead><tbody>
        ${yrs.map((x) => `<tr><td>${x.y}</td><td>${pct(x.rr)}</td><td>${usd.format(x.p)}</td><td>${usd.format(x.save)}</td><td>${usd.format(x.save * 12)}</td></tr>`).join("")}
        <tr class="strong"><td>${steps.length + 1}+</td><td>${pct(r)}</td><td>${usd.format(full)}</td><td>–</td><td>–</td></tr></tbody>`;
      // Permanent buydown for the same money: savings every month for as long as you keep the loan
      const pr = +d.permRate || 0, hasPerm = has && pr > 0 && pr < r;
      sec.querySelector("#bdPermH").hidden = !hasPerm; sec.querySelector("#bdPerm").hidden = !hasPerm;
      if (hasPerm) {
        const pPay = pmtC(d.loan, pr, d.term), pSave = full - pPay, m = d.years * 12;
        let tCum = 0, pCum = 0, cross = null;
        for (let t = 1; t <= d.term * 12; t++) { const yi = Math.ceil(t / 12) - 1; tCum += yrs[yi] ? yrs[yi].save : 0; pCum += pSave; if (cross === null && pCum >= tCum && t > 1) cross = t; if (t === m) var at = { tCum, pCum }; }
        const pApr = aprFixed(d.loan, pr, d.term, (+d.fees || 0) + d.loan * estPts / 100 + cost);
        sec.querySelector("#bdPerm").innerHTML =
          hlBox("Permanent payment", usd.format(pPay) + "/mo", `${pct(pr)} for the life of the loan · APR ${aprTxt(pApr)} (with ${usd.format(cost)} in points)`) +
          hlBox("Permanent pulls ahead", cross ? `Month ${cross}` : "Not within the term", cross ? `about ${(cross / 12).toFixed(1)} years in` : "", "good") +
          hlBox(`Savings after ${d.years} years`, `${usd.format(at.pCum)} vs ${usd.format(at.tCum)}`, `permanent vs temporary · ${at.pCum >= at.tCum ? "permanent" : "temporary"} saves more`);
      }
      setExample(sec, estLines(d, [
        has ? `Loan: ${usd.format(d.loan)}, ${d.term}-year fixed at the ${pct(r)} note rate you entered. Full principal and interest ${usd2(full)}/mo; ${steps.map((s, i) => `year ${i + 1}: ${pct(Math.max(0, r - s))}, ${usd2(yrs[i].p)}/mo`).join("; ")}; then ${usd2(full)}/mo for the remaining ${d.term * 12 - steps.length * 12} months.` : "Type your note rate to see the payments.",
        has ? `Estimated APR ${aprTxt(apr)}, figured at the note rate with ${usd.format(+d.fees || 0)} in lender fees${estPts ? ` and 1 point (${usd.format(d.loan / 100)})` : ""} as finance charges. The buydown's ${usd.format(cost)} cost is ${d.payer === "seller" ? "paid by the seller or builder" : "paid by you at closing"}.` : "",
        hasPerm ? `Permanent buydown: the ${pct(pr)} rate you entered, bought with points equal to the temporary buydown's cost.` : "",
        "You qualify at the full note rate. Seller and builder contributions are subject to program limits. Payments shown are principal and interest only; taxes and insurance are extra."
      ]));
    };
    wireCalc(sec, d, compute, changed);
    wireEstimates(sec, d, EST_KIND.buydown);
  }
};

Object.assign(CALCS, { keep: KEEP, dscr: DSCR, heloc: HELOC, buydown: BUYDOWN });

/* ---- Affordability on the new website, reimagined (David 2026-12-13, mockup screens/afford-rethink/) ----
   No loan type to pick. The person gives income, monthly debts and cash, answers two yes/no questions (served in the military?
   doctor, pilot or other professional?) and can pick a Colorado county. We run every loan type that applies (FHA, conventional,
   jumbo, plus VA and the professional loan on a yes), each at its usual maximum debt-to-income, its own mortgage insurance and
   its own estimated rate, and lead with the highest real price: "Homes up to", the best fit, and what limits them right now
   (income, cash or the loan limit). "See other options" lists every loan type; tapping one shows it instead.
   The rate starts as our estimate (rates.json), each loan type at its own; typing a rate uses that rate for all of them.
   Home insurance is 0.55% of the price a year, like the staff workspace. The staff workspace keeps its own Affordability tab. */
// Every US county for the county box (counties.json, loaded once), shown as "Douglas County, CO" (David 2026-12-13: not only Colorado)
let countiesP = null;
function loadCounties() {
  if (!countiesP) countiesP = fetch("counties.json?v=20261213").then((r) => r.ok ? r.json() : null).then((j) => { AFF_COUNTIES = j && j.states ? j.states : null; return AFF_COUNTIES; }).catch(() => null);
  return countiesP;
}
function countyList() {
  let dl = document.getElementById("affCounties"); if (dl) return;
  dl = document.createElement("datalist"); dl.id = "affCounties"; document.body.appendChild(dl);
  loadCounties().then((c) => { if (!c) return; dl.innerHTML = Object.keys(c).sort().flatMap((st) => c[st].map((n) => `<option value="${esc(n + ", " + st)}"></option>`)).join(""); });
}
const countyIn = (d) => `<label class="f"><span class="lab">County (optional)${infoBtn("County")}</span><div class="affix"><input type="text" data-k="county" list="affCounties" autocomplete="off" spellcheck="false" placeholder="Start typing your county" value="${esc(d.county)}"></div><span class="hint" data-hint="county"></span>${helpBox("Loan limits depend on the county. Start typing and pick yours from the list, like \"Douglas County, CO\". Not sure? We use the highest Denver-area limits.")}</label>`;
const AFF_NAME = { fha: "FHA", conv: "Conventional", va: "VA", pro: "Professional loan", jumbo: "Jumbo" };
const AFF_ORDER = ["fha", "conv", "va", "pro", "jumbo"];
// Which rates.json estimate each loan type uses (the professional loan prices near conventional; no 15-year jumbo estimate)
const affKind = (program, term) => program === "fha" ? "fha" : program === "va" ? "va" : +term === 40 && (program === "conv" || program === "jumbo") ? "conv40" : program === "jumbo" && +term !== 15 ? "jumbo" : +term === 15 ? "conv15" : "conv30";
EST_KIND.aff = (d) => affKind(d.program, d.term);
affRate = (d, program) => { if (!isNewSite() || !(d.est && d.est.rate)) return undefined; const e = estFor(affKind(program, d.term), d); return e ? e.rate : undefined; };
// Points in an estimated rate (1 with "Add 1 point" where that loan type has a 1-point price), counted in its APR
const affPts = (d, program) => { if (!isNewSite() || !(d.est && d.est.rate)) return 0; const e = estFor(affKind(program, d.term), d); return e ? +e.points || 0 : 0; };
// A yes / no question: the buttons set d[k] to 1 or 0 (wireCalc's [data-seg]); the hidden box lets the compact layout and the
// "Talk this over with Stephanie" summary find it
const ynIn = (label, k, d, hint, help) => `<div class="f yn-f"><span class="lab">${label}${help ? infoBtn(label) : ""}</span><input type="hidden" data-k="${k}" value="${esc(d[k])}"><div class="seg yn" data-seg="${k}" role="group" aria-label="${esc(label)}"><button type="button" data-v="1" aria-pressed="${+d[k] === 1}">Yes</button><button type="button" data-v="0" aria-pressed="${+d[k] !== 1}">No</button></div><span class="yn-under">${hint ? `<span class="c-hint">${hint}</span>` : ""}${help ? helpBox(help) : ""}</span></div>`;
// A tap choice with several answers (wireCalc's [data-seg] sets d[k] to the number on the button)
const pickIn = (label, k, d, opts, hint, help) => `<div class="f yn-f pick-f"><span class="lab">${label}${help ? infoBtn(label) : ""}</span><input type="hidden" data-k="${k}" value="${esc(d[k])}"><div class="seg yn" data-seg="${k}" role="group" aria-label="${esc(label)}">${opts.map(([v, t]) => `<button type="button" data-v="${v}" aria-pressed="${String(+d[k] || 0) === String(v)}">${t}</button>`).join("")}</div><span class="yn-under">${hint ? `<span class="c-hint">${hint}</span>` : ""}${help ? helpBox(help) : ""}</span></div>`;
const CREDIT_OPTS = [[0, "Not sure"], [500, "500 to 579"], [580, "580 to 619"], [620, "620 to 679"], [680, "680 to 739"], [740, "740+"]];
const creditTxt = (v) => (CREDIT_OPTS.find(([x]) => x === +v) || [0, ""])[1];
// Who qualifies for a professional loan (David 2026-12-13): every profession any of our professional programs accepts, from the
// lender list (Investor Directory, Dec 2026). No lender names. Some professions are taken by only some lenders, so Stephanie confirms.
const PRO_HELP = `<b>Professional loans can offer up to 100% financing with no monthly mortgage insurance.</b> Professions our lenders accept:
  <span class="pro-list"><b>Medical:</b> physicians (MD or DO), dentists (DDS or DMD) and oral surgeons, pharmacists (PharmD), veterinarians (DVM), podiatrists, optometrists, nurse anesthetists (CRNA), nurse practitioners, physician assistants and nurse midwives. Residents, fellows and interns count too, and a signed job contract can work before you start.</span>
  <span class="pro-list"><b>Legal:</b> attorneys with active state bar membership.</span>
  <span class="pro-list"><b>Aviation:</b> airline pilots with an ATP certificate.</span>
  Some professions qualify with only some of our lenders, so Stephanie will confirm which loan fits you.`;
const AFF_NOTE_SITE = "We compare FHA, conventional and jumbo loans, plus VA and doctor / professional loans when you say they apply, each at the most debt-to-income it usually allows under loan guidelines and at this week's estimated rate for that loan type (or the rate you type), and show the highest price. Conventional mortgage insurance is estimated for good credit and none at 20% down; FHA adds a 1.75% upfront premium to the loan and annual MIP from HUD's current table; VA adds the funding fee for first use (2.15% with less than 5% down, 1.5% with 5% or more, 1.25% with 10% or more) to the loan, with no monthly mortgage insurance. Jumbo assumes at least 10% down and no mortgage insurance. Doctor / professional assumes up to 100% financing, no monthly mortgage insurance and loans up to $2 million. Loan limits are the 2027 limits for the county you pick, or the highest Denver-area limits if you don't. FHA limits use our Colorado county table; in other high-cost counties FHA is taken to match the conforming limit, and elsewhere FHA's national floor. Property taxes and home insurance are estimated as a percent of the price (0.80% and 0.55% a year), closing costs and prepaids as a percent of price.";
AFF.rateKeys = ["rate"];
AFF.ask = (d) => {
  let best = "", price = 0;
  try { const s = affAt(d, d.program); price = s.price; best = AFF_NAME[d.program] || ""; } catch (e) { /* no numbers yet */ }
  return askCut(`I used your affordability calculator: ${usd.format(+d.income || 0)} a year income, ${usd.format(+d.debts || 0)}/mo in debts, ${usd.format(+d.down || 0)} saved${+d.mil === 1 ? ", I've served in the military" : ""}${+d.pro === 1 ? ", I'm a medical professional, attorney or pilot" : ""}${+d.credit > 0 ? `, credit score about ${creditTxt(d.credit)}` : ""}.${price ? ` It showed homes up to ${usd.format(price)} with ${best}.` : ""} What price range fits me?`);
};
(function affNewSite() {
  const mount0 = AFF.mount, note0 = AFF.note;
  Object.defineProperty(AFF, "note", { configurable: true, get: () => isNewSite() ? AFF_NOTE_SITE : note0 });
  const intro0 = AFF.intro;
  AFF.intro = (...a) => isNewSite() ? "Tell us a few numbers. We check every loan type for you and show the highest price you could shop for, with the payment that goes with it." : intro0(...a);
  AFF.mount = function (sec, d, changed) {
    if (!isNewSite()) return mount0.call(this, sec, d, changed);
    // Older links and saved numbers: fill in what this version needs
    const def = { fees: FEE_EST, mil: 0, pro: 0, county: "", credit: 0, insRate: 0.55, miAuto: true, capConf: true, progAuto: true, dtiAuto: true };
    Object.entries(def).forEach(([k, v]) => { if (d[k] === undefined) d[k] = v; });
    if (!AFF_NAME[d.program]) d.program = "fha";
    sec.innerHTML = `
      <div class="calc-head"><h2>Your numbers</h2></div>
      ${FILL_NOTE}<div class="panel fields calc-in" id="affIn">
        ${numIn("Annual income (before taxes)", "income", d, { pre: "$", step: 1000 })}
        ${numIn("Monthly debt payments", "debts", d, { pre: "$", step: 25 })}
        ${numIn("Cash for down payment", "down", d, { pre: "$", step: 1000 })}
        ${ynIn("Served in the military?", "mil", d, "Veterans, service members and some surviving spouses")}
        ${ynIn("Medical professional, attorney or pilot?", "pro", d, "Doctors, dentists, pharmacists, vets, nurse practitioners, attorneys, airline pilots and more", PRO_HELP)}
        ${countyIn(d)}
        ${pickIn("Rough credit score? (optional)", "credit", d, CREDIT_OPTS, "", "A rough range is fine; we don't check your credit. It sharpens the estimate: conventional mortgage insurance is priced to your score, and loan types that usually need a higher score drop out. Not sure? We assume good credit.")}
        ${numIn("Interest rate", "rate", d, { suf: "%", step: 0.125, help: RATE_HELP })}
        ${selIn("Term", "term", d, [[30, "30 years"], [20, "20 years"], [15, "15 years"]])}
        ${numIn("Target debt-to-income", "dti", d, { suf: "%", step: 1, help: "Debt-to-income is your monthly debt payments, including the new house payment, as a share of your monthly income before taxes. We start at the most each loan type usually allows, so you see the full price range you could shop in. Type a lower number to see a smaller monthly budget." })}
        ${numIn("Property tax rate", "taxRate", d, { suf: "% / yr", step: 0.05, help: "Property taxes are set by the county and paid every year, usually as part of your monthly mortgage payment. We start at 0.80% of the price a year." })}
        ${numIn("Home insurance", "insRate", d, { suf: "% / yr", step: 0.05, help: HELP.insurance })}
        ${numIn("HOA dues / mo", "hoa", d, { pre: "$", step: 10, help: HELP.hoa })}
        ${miIn(d, { show: "program=conv" })}
        ${numIn("Closing costs", "cc", d, { suf: "% of price", step: 0.25, help: "One-time fees to get the loan and buy the home: lender and appraisal fees, title insurance and recording. Prepaids are in the next box. Sometimes the seller pays part of these." })}
        ${numIn("Prepaids &amp; escrows", "pp", d, { suf: "% of price", step: 0.25, help: "Money paid at closing to start your escrow account: the first year of homeowners insurance, a few months of property taxes and insurance held for future bills, and interest until your first payment." })}
        ${feeIn("fees", d)}
      </div>
      ${RATE_ASK("your price range")}
      <div class="results-head"><h2>The most you may qualify for</h2></div>
      <div class="highlights" id="affHl"></div>
      <div class="charts"><div class="chart"><h3>Monthly payment</h3><div id="affPay"></div><span class="help" data-helpid="affMi" hidden></span></div>
        <div class="chart"><h3>Cash to close</h3><div id="affCash"></div></div></div>
      <p class="aff-est">This is a general estimate. It includes property taxes, home insurance and mortgage insurance where it applies. Your real numbers depend on your credit, the home and the county. You can change any of them under Adjust loan details.</p>
      <button type="button" class="aff-more" aria-expanded="${sec._affOpts ? "true" : "false"}"><span class="pm" aria-hidden="true">${sec._affOpts ? "−" : "+"}</span>See other options</button>
      <div class="table-wrap aff-opts" id="affOptsW"${sec._affOpts ? "" : " hidden"}><table id="affOpts"></table></div>
      ${EX_BOX}`;
    const rateBox = () => sec.querySelector('input[data-k="rate"]');
    const setRate = (e) => { d.est = d.est || {}; d.est.rate = e; d.rate = e.rate; const b = rateBox(); if (b) b.value = e.rate; };
    const miMonthsOf = (x, program, rate) => program === "conv" ? (() => { if (!x.mi) return 0; let t = 0; while (t < d.term * 12 && balAfter(x.loan, rate, d.term, t) > x.price * 0.78) t++; return t; })()
      : program === "fha" ? (x.price > 0 && x.down / x.price >= 0.1 ? 132 : d.term * 12) : 0;
    const aprOf = (x, program, rate) => aprFixed(x.loan, rate, d.term, (+d.fees || 0) + x.loan * affPts(d, program) / 100 + (x.loan - Math.max(0, x.price - x.down)), x.mi, miMonthsOf(x, program, rate));
    const rateOf = (program) => affRate(d, program) ?? +d.rate;
    const compute = () => {
      // A loan type they picked that no longer applies (answered No, or Jumbo out of reach): back to the best fit
      if ((d.program === "va" && +d.mil !== 1) || (d.program === "pro" && +d.pro !== 1) || !affOk(d, d.program)) d.progAuto = true;
      // The rate starts as our estimate (each loan type at its own) until they type one
      if (!rateIs(d.rate) && RATES) { const e = estFor(affKind(d.program, d.term), d); if (e) setRate(e); }
      affProgram(sec, d);
      if (d.est && d.est.rate && (d.est.rate.kind !== affKind(d.program, d.term) || !!d.est.rate.pt1 !== !!(d.estPt && rateEst(affKind(d.program, d.term), true)))) { const e = estFor(affKind(d.program, d.term), d); if (e) setRate(e); }
      const lim = usualDti(d.program), progName = { conv: "conventional", fha: "FHA", va: "VA", jumbo: "jumbo", pro: "professional" }[d.program];
      if (d.dtiAuto && +d.dti !== lim) { d.dti = lim; const box = sec.querySelector('input[data-k="dti"]'); if (box) box.value = lim; }
      feeHint(sec, d); if (sec._estShow) sec._estShow();
      const has = rateIs(d.rate); rateGate(sec, has);
      if (!has) { setExample(sec, ["Type a rate to see your price range."]); return; }
      const s0 = affAt(d, d.program), all = {};
      AFF_ORDER.forEach((k) => {
        if ((k === "va" && +d.mil !== 1) || (k === "pro" && +d.pro !== 1) || !affOk(d, k) || (k === "jumbo" && !jumboWorks(d))) return;
        all[k] = k === d.program ? s0 : affAt(d, k);
      });
      all[d.program] = s0;
      // Cash holds the price down (David 2026-12-13): lead with what their income qualifies for, with the down payment that takes.
      // People often find more cash (a gift, savings, down payment help) once they see the home. The price with today's cash comes second.
      const reach = (k, x) => {
        if (!x || x.by !== "cash") return null;
        const m = affMinDown(d, k); let dn = x.incomePrice * m, y = x;
        for (let i = 0; i < 12; i++) { y = affAt({ ...d, down: Math.ceil(dn) + 10 }, k); if (y.by !== "cash") break; dn = y.incomePrice * m; }
        return y.by === "cash" || y.price <= x.price + 1 ? null : y;
      };
      const reachOf = {}; Object.keys(all).forEach((k) => { reachOf[k] = reach(k, all[k]); });
      const s = reachOf[d.program] || s0, today = s !== s0;
      const ptCost = affPts(d, d.program) === 1 ? Math.round(s.loan / 100) : 0; // "Add 1 point": the point is paid at closing
      miLoan.set(d, Math.max(0, s.price - s.down));
      miNone(sec, d.program === "conv" && s.price > 0 && s.down / s.price >= 0.2 - 1e-9 && !s.mi);
      const best = bestProgram(d), name = AFF_NAME[d.program], rate = +d.rate, dp = s.price > 0 ? s.down / s.price : 0;
      const cty = affCounty(d), confL = affConfLim(d), fhaL = affFhaLim(d), where = cty ? ` in ${String(d.county).trim()}` : " in the Denver area";
      setHints(sec, { county: cty ? `Loan limits here: ${usd.format(confL)} conforming, ${usd.format(fhaL)} FHA` : String(d.county || "").trim() ? "Pick your county from the list to use its loan limits." : "" });
      const fit = { fha: "lets you shop the highest with a small down payment", conv: +d.credit >= 680 ? (s.mi ? "with your credit, usually the lower-cost choice, and the mortgage insurance comes off later" : "with your credit and 20% down, no mortgage insurance") : s.mi ? "gives you the most room, and the mortgage insurance comes off later" : "no mortgage insurance with 20% down", va: "no down payment needed and no monthly mortgage insurance", pro: "up to 100% financing with no monthly mortgage insurance", jumbo: `for loans above the ${usd.format(confL)} conforming limit` }[d.program];
      const whyOf = (k, x, x0) => {
        const nm = AFF_NAME[k], lk = usualDti(k), dk = d.dtiAuto ? lk : +d.dti, ov = dk > lk + 1e-9, pn = { conv: "conventional", fha: "FHA", va: "VA", jumbo: "jumbo", pro: "professional" }[k];
        if (x !== x0) return `<b>Limited by cash, not income.</b> ${usd.format(x.price)} with ${nm} takes about ${usd.format(x.down)} down (${+(affMinDown(d, k) * 100).toFixed(1)}%${k === "fha" && affMinDown(d, "fha") > 0.05 ? " with a score under 580" : ""}).</li><li><b>With your ${usd.format(x0.down)} today:</b> homes up to ${usd.format(x0.price)}. A gift, more savings or down payment help can close the gap once you find the home.`;
        if (x0.by === "cash") return `<b>Limited by cash.</b> ${nm} needs at least ${+(affMinDown(d, k) * 100).toFixed(1)}% down.`;
        if (x.by === "limit") return `<b>Limited by the loan limit.</b> ${k === "pro" ? `Professional loans go up to about ${usd.format(AFF_PROGRAMS.pro.maxLoan)}.` : `${nm} loans top out at ${usd.format(k === "fha" ? fhaL : confL)}${where}.`}${!cty && k !== "pro" ? " Pick your county to check yours." : ""}`;
        return `<b>Limited by income.</b> Your debts plus the new payment come to about ${+dk.toFixed(1)}% of your income before taxes${ov ? `, above the ${lk}% most ${pn} loans allow` : d.dtiAuto ? `, the most ${pn} loans usually allow` : ""}.`;
      };
      // Lower credit ranges: a path forward, never a dead end (David 2026-12-13)
      const credTip = +d.credit > 0 && +d.credit < 680 ? `<li class="tip">${today && +d.credit < 580 ? "" : `With a ${creditTxt(d.credit)} score, ${+d.credit < 580 ? "FHA works with 10% down" : +d.credit < 620 ? "FHA is often the best path" : "FHA and conventional are both open"}. `}Stephanie can help, and simple steps can raise your score before you buy.</li>` : "";
      const tip = credTip + (s0.by === "cash" ? `<li class="tip">Down payment help can cover some or all of the down payment. Stephanie can check what you qualify for.</li>` : "");
      // Conventional and FHA side by side (David 2026-12-13: a loan officer weighs both), each a tap to show it
      const shownOf = (k) => reachOf[k] || all[k];
      const duo = all.fha && all.conv && (d.program === "fha" || d.program === "conv") ? `<span class="aff-duo">${["conv", "fha"].map((k) => {
        const x = shownOf(k), o = shownOf(k === "conv" ? "fha" : "conv");
        const tag = k === best ? "Best fit" : x.price > o.price + 1 ? "Could reach higher" : x.total < o.total - 1 ? "Lower payment" : "Also an option";
        return `<button type="button" class="aff-tile${k === d.program ? " on" : ""}" data-prog="${k === best ? "best" : k}" aria-pressed="${k === d.program}"><span class="t-tag">${tag}</span><span class="t-name">${AFF_NAME[k]}</span><span class="t-price">${usd.format(x.price)}</span><span class="t-pay">${usd.format(x.total)}/mo${reachOf[k] ? ` · ${usd.format(x.down)} down` : ""}</span></button>`;
      }).join("")}</span>` : "";
      const other = !duo && best !== d.program && all[best] ? `<li><b>Best fit is ${AFF_NAME[best]}:</b> homes up to ${usd.format(all[best].price)}. <button type="button" class="aff-link" data-prog="best">Show the best fit</button></li>` : "";
      const up = s.loan - Math.max(0, s.price - s.down), est = d.est && d.est.rate;
      // David 2026-12-13: the higher amount goes in the big print; the best fit sits in the tiles below
      const alt = duo ? (d.program === "conv" ? "fha" : "conv") : null, top = alt && shownOf(alt).price > s.price + 1 ? alt : null;
      // David 2026-12-13: tiles right under the big number, then short bullets instead of sentences
      const pts = (list) => `<ul class="aff-pts">${list.filter(Boolean).map((x) => x.startsWith("<li") ? x : `<li>${x}</li>`).join("")}</ul>`;
      let head;
      if (top) {
        const t = shownOf(top);
        head = hlBox(t !== all[top] ? "You may qualify for up to" : "Homes up to", usd.format(t.price), `<span class="pill aff-fit">With ${AFF_NAME[top]}</span> <span class="aff-fitwhy">the most you can reach</span>${duo}` + pts([
          best === d.program ? `<b>Best fit: ${name}.</b> ${fit.charAt(0).toUpperCase() + fit.slice(1)}.` : `<b>Showing ${name}.</b>`,
          `<b>${AFF_NAME[top]}:</b> ${whyOf(top, t, all[top]).replace(/^<b>([^<]*)<\/b>/, (m, a) => a.charAt(0).toLowerCase() + a.slice(1))}`,
          `The payment and cash to close below are for ${name}. Tap ${AFF_NAME[top]} to see it.`, tip]), "good");
      } else head = hlBox(today ? "You may qualify for up to" : "Homes up to", usd.format(s.price), `<span class="pill aff-fit">${best === d.program ? "Best fit" : "Showing"}: ${name}</span> <span class="aff-fitwhy">${fit}</span>${duo}` + pts([whyOf(d.program, s, s0), tip, other]), "good");
      sec.querySelector("#affHl").innerHTML = head +
        hlBox("Total monthly payment", usd.format(s.total), `at ${est ? "an estimated " : ""}${pct(rate)}${affPts(d, d.program) === 1 ? " with 1 point" : ""} · APR ${aprTxt(aprOf(s, d.program, rate))}${est && rateEst(affKind(d.program, d.term), true) ? ptBtn(affPts(d, d.program) === 1) : ""}`) +
        hlBox("Estimated cash to close", usd.format(s.down + s.cc + s.pp + ptCost), `down payment, closing costs${ptCost ? ", 1 point" : ""}, prepaids`) +
        hlBox("Loan amount", usd.format(s.loan), (s.price ? pct(dp * 100, 1) + " down" : "") + (up > 0.5 ? `, includes ${usd.format(up)} ${d.program === "va" ? "VA funding fee" : "FHA upfront mortgage insurance"}` : ""));
      // What "Send to my agent" can offer: the price in the big print, with that loan type's own payment. VA and professional loans aren't named
      { const k = top || d.program, t = top ? shownOf(top) : s, r = top ? rateOf(top) : rate, code = { conv: 1, fha: 2, jumbo: 3 }[k] || 0, yrs = +d.term || 30, apr = aprOf(t, k, r);
        if (t.price > 0) sec._out = { price: [t.price], loan: code ? [code, yrs] : null, pay: apr ? [t.total, t.pi, r, apr, t.loan, t.down, yrs, code, est ? 1 : 0] : null, income: [+d.income || 0], debts: [+d.debts || 0], down: [t.down], cash: [t.down + t.cc + t.pp] }; }
      const rows = (list) => `<div class="rows">${list.map(([k, v, cls]) => `<div class="row ${cls || ""}"><span>${k}</span><span>${v}</span></div>`).join("")}</div>`;
      const miLbl = d.program === "fha" ? "FHA mortgage insurance" : d.program === "conv" ? "Mortgage insurance (PMI)" : "Mortgage insurance";
      const miVal = d.program === "va" ? "None (VA)" : d.program === "jumbo" ? "None (jumbo)" : d.program === "pro" ? "Usually none" : s.mi ? usd.format(s.mi) : "None";
      sec.querySelector("#affPay").innerHTML = rows([["Principal &amp; interest", usd.format(s.pi)], ["Property taxes", usd.format(s.tx)], ["Home insurance", usd.format(s.ins)], [miLbl + infoBtn("mortgage insurance"), miVal], ...(s.hoa ? [["HOA dues", usd.format(s.hoa)]] : []), ["Total", usd.format(s.total), "total"], ["Debt-to-income with this home", pct(s.dtiOut * 100, 1)]]);
      setHelp(sec, "affMi", {
        fha: `FHA mortgage insurance is ${pct(s.miRate, 2)} of the loan a year, plus 1.75% added to the loan up front. With 10% or more down it comes off after 11 years; otherwise refinancing later is the usual way to drop it.`,
        conv: "Conventional mortgage insurance (PMI) is estimated for good credit. It comes off once you owe 78% of the price, or sooner as your home's value grows. None with 20% or more down.",
        va: "VA loans have no monthly mortgage insurance. A one-time funding fee is added to the loan instead (many veterans with a disability rating don't pay it).",
        pro: "Doctor and professional loans usually have no monthly mortgage insurance, even with little or nothing down.",
        jumbo: "Jumbo loans have no monthly mortgage insurance."
      }[d.program]);
      sec.querySelector("#affCash").innerHTML = rows([["Down payment", usd.format(s.down)], ["Closing costs", usd.format(s.cc)], ...(ptCost ? [["1 point (1% of the loan)", usd.format(ptCost)]] : []), ["Prepaids &amp; escrows", usd.format(s.pp)], ["Estimated cash to close", usd.format(s.down + s.cc + s.pp + ptCost), "total"]]);
      // Every loan type, side by side
      const optWhy = (k, x) => ({ fha: `${affMinDown(d, "fha") > 0.05 ? "10%" : "3.5%"} down or more, mortgage insurance included`, conv: x.mi ? "3% down or more, mortgage insurance comes off later" : "No mortgage insurance with 20% down", va: "No down payment, no monthly mortgage insurance", pro: "Up to 100% financing, no monthly mortgage insurance", jumbo: "10% down or more, no mortgage insurance" }[k])
        + (x.by === "limit" ? `. Stops at the ${usd.format(k === "fha" ? fhaL : k === "pro" ? AFF_PROGRAMS.pro.maxLoan : confL)} loan limit` : "")
        + (reachOf[k] ? `. Takes about ${usd.format(reachOf[k].down)} down; with today's ${usd.format(all[k].down)}, up to ${usd.format(all[k].price)}` : all[k] && all[k].by === "cash" ? ". Limited by your cash" : "");
      const credOff = (k) => `Usually needs a ${AFF_MIN_SCORE[k]}+ credit score.${k === "jumbo" ? " A few programs start at 660." : ""} Stephanie can help you get there.`;
      const offWhy = { va: "For veterans and service members. Answer yes above if you've served.", pro: "Up to 100% financing for medical professionals, attorneys and airline pilots. Answer yes above if that's you.", jumbo: `For loans over ${usd.format(confL)}. Needs 10% down, so it doesn't fit these numbers yet.` };
      sec.querySelector("#affOpts").innerHTML = `<thead><tr><th>Loan type</th><th>Homes up to</th><th>Monthly payment</th><th></th></tr></thead><tbody>${AFF_ORDER.map((k) => {
        const x = all[k] && shownOf(k);
        if (!x) return `<tr class="off"><td><b>${AFF_NAME[k]}</b><span class="est">${!affOk(d, k) && !((k === "va" && +d.mil !== 1) || (k === "pro" && +d.pro !== 1)) ? credOff(k) : offWhy[k]}</span></td><td>–</td><td>–</td><td></td></tr>`;
        const r = rateOf(k);
        return `<tr class="${k === d.program ? "best" : ""}"><td><b>${AFF_NAME[k]}</b>${k === best ? ' <span class="pill">Best fit</span>' : ""}<span class="est">${optWhy(k, x)}</span></td><td><b>${usd.format(x.price)}</b></td><td>${usd.format(x.total)}/mo<span class="est">at ${pct(r)}${affPts(d, k) === 1 ? " with 1 point" : ""} · APR ${aprTxt(aprOf(x, k, r))}</span></td><td>${k === d.program ? '<span class="aff-on">Showing</span>' : `<button type="button" class="btn aff-pick" data-prog="${k}">Show this</button>`}</td></tr>`;
      }).join("")}</tbody>`;
      setExample(sec, estLines(d, [
        `${name} ${d.term}-year fixed at the ${pct(rate)} rate you entered: ${usd.format(s.loan)} loan on a ${usd.format(s.price)} home with ${usd.format(s.down)} down (${pct(dp * 100, 1)}). Principal and interest ${usd2(s.pi)}/mo for ${d.term * 12} months.`,
        `Estimated APR ${aprTxt(aprOf(s, d.program, rate))}, counting ${usd.format(+d.fees || 0)} in lender fees${affPts(d, d.program) ? `, 1 point (${usd.format(s.loan / 100)})` : ""}${up > 0.5 ? `, the ${usd.format(up)} ${d.program === "va" ? "VA funding fee" : "FHA upfront premium"}` : ""}${s.mi ? " and mortgage insurance" : ""} as finance charges.`,
        `Total payment includes property taxes at ${pct(+d.taxRate, 2)} and home insurance at ${pct(+d.insRate, 2)} of the price a year${s.mi ? ", mortgage insurance" : ""}${d.hoa ? " and HOA" : ""}. Price range keeps all monthly debts at ${pct(+d.dti, 1)} of income.`,
        +d.credit > 0 ? `Credit range you picked: ${creditTxt(d.credit)}.${d.program === "conv" && s.mi ? " Mortgage insurance is estimated for that range." : ""} The estimated rate assumes excellent credit; your rate depends on your actual score.` : "",
        est ? "Other loan types under \"See other options\" use this week's estimated rate for that loan type, figured the same way." : "Other loan types under \"See other options\" use the rate you entered."
      ]));
    };
    wireCalc(sec, d, compute, changed);
    // Showing another loan type, and the "See other options" drawer
    if (sec._affOff) sec._affOff.abort();
    const ac = new AbortController(); sec._affOff = ac;
    sec.addEventListener("click", (e) => {
      const more = e.target.closest(".aff-more");
      if (more) { e.preventDefault(); sec._affOpts = !sec._affOpts; more.setAttribute("aria-expanded", String(sec._affOpts)); more.querySelector(".pm").textContent = sec._affOpts ? "−" : "+"; sec.querySelector("#affOptsW").hidden = !sec._affOpts; return; }
      const b = e.target.closest("[data-prog]"); if (!b) return;
      e.preventDefault();
      if (b.dataset.prog === "best") d.progAuto = true; else { d.program = b.dataset.prog; d.progAuto = false; }
      const box = sec.querySelector('input[data-k="mil"]'); if (box) box.dispatchEvent(new Event("input", { bubbles: true }));
    }, { signal: ac.signal });
    wireEstimates(sec, d, EST_KIND.aff);
    countyList();
    const again = () => { if (sec.isConnected) { const box = sec.querySelector('input[data-k="mil"]'); if (box) box.dispatchEvent(new Event("input", { bubbles: true })); } };
    if (!DTI_USUAL) loadDtiUsual().then(again);
    if (!RATES) ratesReady.then((r) => { if (r) again(); });
    if (!AFF_COUNTIES && d.county) loadCounties().then(again);
  };
  const blank0 = AFF.blank;
  AFF.blank = (b) => { const x = blank0(b); if (isNewSite()) Object.assign(x, { rate: "", fees: FEE_EST, mil: 0, pro: 0, county: "", credit: 0, insRate: 0.55, miAuto: true, capConf: true }); return x; };
})();
