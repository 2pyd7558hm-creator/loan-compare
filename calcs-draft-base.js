/* DRAFT calculators (David 2026-12-30: "draft all of those up in batch tonight ... let's take a look at those tomorrow").
   Nothing here loads on the website, on client links or in the staff workspace: workspace.html only pulls these files in when the address
   asks for one of them by name (?tool=moveup and so on). The list to review is drafts.html. When David approves one, move it into its own
   calcs-siteN.js, take it out of DRAFT_TOOLS in workspace.html and give it a website page. Tests: tests/drafts.test.js */

const TI_PCT = 1.35; // property taxes + homeowners insurance, % of value a year (0.80% + 0.55%, the workspace defaults)
const LEND_FEES = 3000; // lender fees counted in the APR of a new purchase loan (the same $3,000 estimate as the other calculators)
const COST_CO = 4600; // Stephanie's rough closing costs on a refinance or cash-out
const HELOC_ORIG = 1.5, HELOC_OTHER = 1700; // Stephanie's rough HELOC set-up costs (2026-12-09); they come out of the money borrowed
const lineFor = (need) => Math.round((need + HELOC_OTHER) / (1 - HELOC_ORIG / 100)); // the line that still leaves `need` after set-up costs
const growBy = (pctYr, yrs) => Math.pow(1 + (+pctYr || 0) / 100, yrs);
// What's still owed after m months, zero once the loan is paid off
const owedAt = (loan, rate, yrs, m) => loan <= 0 || m >= Math.round(yrs * 12) ? 0 : balAfter(loan, rate, yrs, m);
// Payments made in the first m months of a loan
const paidIn = (loan, rate, yrs, m) => loan <= 0 ? 0 : pmtC(loan, rate, yrs) * Math.min(m, Math.round(yrs * 12));
const about = (v) => usd.format(Math.round((+v || 0) / 100) * 100); // "about $12,300"
const monthly = (v) => usd.format(Math.round(+v || 0)) + "/mo";
const NOT_ADVISOR = "We're mortgage professionals, not financial, tax or legal advisors. This is general information to help you think it through, so please check your plans with a professional.";

// More room in the % boxes that can pass 30 (a small project can come back at more than 100% of its cost)
Object.assign(GUARD_MAX_PCT, { back: 300, share: 100, opex: 100, payA: 100, bracket: 50 });

/* Boxes that take dollars or a percent (David 2026-12-31: "Do the cells do $ and % automatically and allow for both, as we want on each calc?").
   The same boxes as Down payment on the live calculators (amtIn, amtRead and amtShow in calcs.js): a typed $ or % always wins, otherwise a small
   number is a percent. The math keeps the unit it always used (`as`), so amtsOf hands each calculator plain numbers in that unit.
   Boxes that cover two homes at once (taxes on both, for one) stay a percent, since one dollar amount can't fit both. */
const amtOf = (as, small, of, base, o = {}) => ({ as, small, of, base, ...o });
const nVal = (d) => +d.value || 0, nNew = (d) => +d.newPrice || 0;
const buyoutBase = (d) => (+d.owed || 0) + Math.max(0, nVal(d) - (+d.owed || 0)) * (d.owners !== undefined ? 1 - 1 / Math.max(1, +d.owners || 1) : (+d.share || 0) / 100);
const A_SELL = (base) => amtOf("pct", 20, "the price", base, { max: 20 }), A_GIVE = amtOf("pct", 20, "the value", nVal, { max: 6, over: (b) => `We count up to 6%, or ${usd.format(b * 0.06)}.` });
const A_DOWN = amtOf("pct", 100, "the price", nNew, { max: 100 }), A_CASH = amtOf("usd", 100, "the price", nNew, { max: 100 }), A_CLOSE = amtOf("usd", 10, "the price", nNew, { max: 10 });
const A_YR = (base, of = "the price") => amtOf("pct", 10, of, base, { max: 10, per: " a year" }), A_OPEX = amtOf("pct", 100, "the rent", (d) => +d.rent || 0, { max: 100, per: " a month" });
const A_BACK = amtOf("pct", 300, "the cost", (d) => +d.project || 0, { max: 300 }), A_LOAN = amtOf("usd", 10, "the loan", buyoutBase, { max: 10 });
const AMTS = {
  moveup: { sellPct: A_SELL(nVal), concede: A_GIVE, back: A_BACK, closing: A_CLOSE },
  adu: { back: A_BACK, sellPct: A_SELL(nVal), opex: A_OPEX, ti: A_YR((d) => (+d.project || 0) * (+d.back || 0) / 100, "the added value") },
  proceeds: { agentPct: A_SELL(nVal), otherPct: A_SELL(nVal), credit: amtOf("usd", 10, "the price", nVal, { max: 10 }) },
  giftkids: { own: A_CASH },
  inherited: { sellPct: A_SELL(nVal), concede: A_GIVE, ti: A_YR(nVal, "the value"), opex: A_OPEX, coCosts: A_LOAN },
  divorce: { sellPct: A_SELL(nVal), concede: A_GIVE, ti: A_YR(nVal, "the value"), coCosts: A_LOAN },
  bridge: { sellPct: A_SELL(nVal), concede: A_GIVE, downPct: A_DOWN, closing: A_CLOSE },
  downsize: { sellPct: A_SELL(nVal), concede: A_GIVE, downPct: A_DOWN, closing: A_CLOSE, upNow: A_YR(nVal, "the value"), upNew: A_YR(nNew) },
  commute: { downPct: amtOf("pct", 100, "the closer home's price", (d) => +d.priceA || 0, { max: 100, also: (d, r) => +d.priceB > 0 ? r.unit === "pct" ? ` closer, ${usd.format(+d.priceB * r.num / 100)} farther` : `, ${pct(r.num / +d.priceB * 100, 2)} of the farther` : "" }) },
  college: { downPct: A_DOWN, sellPct: A_SELL(nNew), closing: A_CLOSE, ti: A_YR(nNew), upkeep: A_YR(nNew) },
  parents: { downPct: A_DOWN, sellPct: A_SELL(nNew), closing: A_CLOSE, ti: A_YR(nNew), upkeep: A_YR(nNew) },
  cobuy: { downA: A_CASH, downB: A_CASH, closing: A_CLOSE, ti: A_YR(nNew), sellPct: A_SELL(nNew) }
};
const amtTxt = (r) => r.unit === "pct" ? `${+r.num.toFixed(3)}%` : usd.format(r.num);
// A copy of d with every amount box as a plain number in the unit the math uses. With `sec`, also shows what we understood beside each box
function amtsOf(kind, d, sec) {
  const n = { ...d };
  Object.entries(AMTS[kind] || {}).forEach(([k, a]) => {
    if (!(k in d)) return;
    const base = a.base(n), r = amtRead(d[k], base, a.small);
    n[k] = r.blank ? "" : r[a.as];
    if (!r.blank && r.unit === "usd") (n._usd = n._usd || {})[k] = r.num;
    if (!sec) return;
    const box = sec.querySelector(`input[data-k="${k}"]`), show = () => { if (box && !amtRead(d[k], base, a.small).blank) box.value = amtTxt(amtRead(d[k], base, a.small)); };
    if (box && document.activeElement !== box) show(); // "6" reads as 6% and "12000" as $12,000 once they leave the box
    if (box) box.onblur = show;
    amtShow(sec, k, r.blank || !(base > 0) || !r.num ? "" : r.unit === "pct" ? `= ${usd.format(r.usd)}${a.per || ""}${a.also ? a.also(n, r) : ""}` : `= ${pct(r.pct, 2)} of ${a.of}${a.per && a.per !== " a month" ? a.per : ""}${a.also ? a.also(n, r) : ""}`,
      !r.blank && base > 0 && r.pct > a.max + 0.001 ? (a.over ? a.over(base) : `That's ${pct(r.pct, 1)} of ${a.of}. Please check this number.`) : "");
  });
  return n;
}

// Registers one draft: the calculator, its website layout (compact.js) and its estimated rates
function draftCalc(kind, m, layout, est) {
  SITE_PREVIEW.push(kind); SITE_LABEL[kind] = m.label;
  if (est) EST_KIND[kind] = est;
  m.rateKeys = m.rateKeys || []; m.tag = m.tag || m.label;
  if (AMTS[kind]) { // the chat questions read the same dollars and percents as the results
    const ask = m.ask, chips = layout.chips;
    if (ask) m.ask = (d) => ask(amtsOf(kind, d));
    if (chips) layout.chips = (d) => chips(amtsOf(kind, d));
  }
  CALCS[kind] = m; COMPACT[kind] = layout;
}
window.DRAFT_TAG = "Draft for David and Stephanie · not a rate quote"; // the small line above the title (workspace.html)

// Made-up numbers for the "filled in" links on drafts.html (&sample=1), typed into the boxes the way a person would
const DRAFT_SAMPLES = {
  moveup: { p_kitchen: 1, p_bath: 1, p_windows: 1, c_kitchen: 80000, c_bath: 25000, c_windows: 15000, value: 600000, owed: 300000, curRate: 3.25, yrsLeft: 25, newPrice: 750000, helocRate: 8.5, rate: 7.375 },
  adu: { value: 600000, owed: 300000, curRate: 3.25, yrsLeft: 25, project: 165000, rent: 1700, helocRate: 8.5 },
  proceeds: { value: 600000, owed: 300000, owed2: 20000, paid: 380000, improve: 40000 },
  giftkids: { gift: 100000, assets: 900000, spend: 50000, ageA: 70, planA: 90, ageB: 72, planB: 90, value: 650000, owed: 150000, newPrice: 450000, own: 22500, rate: 7.375 },
  famloan: { amount: 100000, helocRate: 8.5, famRate: 5.5 },
  inherited: { value: 500000, owed: 0, rent: 2600, rate: 7.75 },
  divorce: { value: 600000, owed: 250000, curRate: 3, yrsLeft: 25, coRate: 7.75, helocRate: 8.5 },
  bridge: { value: 600000, owed: 250000, curRate: 3.25, yrsLeft: 25, newPrice: 700000, cash: 40000, helocRate: 8.5, rate: 7.375 },
  downsize: { value: 700000, owed: 0, newPrice: 420000, curRate: 0, yrsLeft: 0, draw: 2000, paid: 310000 },
  lump: { amount: 80000, owed: 300000, curRate: 3.25, yrsLeft: 25 },
  commute: { priceA: 600000, priceB: 520000, milesA: 8, milesB: 35, rate: 7.375, minsA: 16, minsB: 70 },
  parents: { newPrice: 400000, rate: 7.375, nowRent: 2200, theyPay: 1200 },
  college: { newPrice: 380000, rentMo: 1200, rate: 7.375, mateRent: 800 },
  cobuy: { newPrice: 500000, downA: 70000, downB: 30000, rate: 7.375 },
  vadebt: { price: 500000, appr: 530000, income: 120000, rate: 6.625, n0: "Credit card", b0: 12000, m0: 360, n1: "Car loan", b1: 19000, m1: 420, n2: "Personal loan", b2: 8000, m2: 250, n3: "Store card", b3: 6000, m3: 180 }
};
(function () {
  const q = new URLSearchParams(location.search), set = q.get("sample") === "1" && DRAFT_SAMPLES[q.get("tool")];
  if (!set) return;
  window.DRAFT_TAG = "Draft with made-up numbers · not a rate quote";
  addEventListener("load", () => {
    const pane = document.querySelector(".calc-pane:not([hidden])"), see = pane && pane.querySelector(".c-see");
    if (!see) return;
    Object.entries(set).forEach(([k, v]) => { const el = pane.querySelector(`input[data-k="${k}"]:not([type=hidden]), input[data-pv="${k}"]`); if (el) { if (el.type === "checkbox") el.checked = !!v; else el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); } });
    see.click(); setTimeout(() => scrollTo(0, 0), 600);
  });
})();

// Seller concessions stop at 6% (David 2026-12-31). What a buyer may take depends on their loan. For a home they'll live in, by down payment:
// under 10% down 3%, 10% to under 25% 6%, 25% or more 9% (Fannie Mae B3-4.1-02, Freddie Mac 5501.6(b)); FHA 6% (HUD Handbook 4000.1).
const CONCEDE_MAX = 6;
const concedePct = (d) => Math.min(CONCEDE_MAX, Math.max(0, +d.concede || 0));
const concedeIn = (d, more = "") => amtIn("Seller concessions", "concede", d, { step: 0.5, opt: true, help: `Optional, up to ${CONCEDE_MAX}%. Money you agree to give your buyer from the sale, such as help with their closing costs or a lower rate. It's on top of the selling costs above. The buyer's loan sets the limit. With less than 10% down, many conventional loans stop at 3%.${more}` });
// "6% selling costs", plus the concessions and what they come to when there are any
// Amounts on a results card, one line each: name on the left, amount on the right, a rate and its APR in small text under the name
const parts = (rows) => `<span class="mu-parts">${rows.filter(Boolean).map(([k, v, small]) => `<span><span>${k}${small ? `<small>${small}</small>` : ""}</span><b>${v < 0 ? "−" : ""}${usd.format(Math.abs(Math.round(v)))}</b></span>`).join("")}</span>`;
// A "Change…" link on a results card (class br-sell, data-to = the box) opens every box and lands on that one
function moreLink(sec) {
  sec.querySelector(".highlights").addEventListener("click", (e) => {
    const b = e.target.closest(".br-sell"); if (!b) return;
    sec.querySelector(".c-more")?.click();
    const box = sec.querySelector(`input[data-k="${b.dataset.to || "sellPct"}"]`); if (!box) return;
    setTimeout(() => { showSpot(box.closest("label") || box); box.focus({ preventScroll: true }); box.select(); }, 80);
  });
}
const sellCostTxt = (d, value) => `${pct(+d.sellPct || 0, 2)} selling costs${concedePct(d) > 0 ? ` and ${pct(concedePct(d), 2)} seller concessions (${usd.format(value * concedePct(d) / 100)})` : ""}`;
