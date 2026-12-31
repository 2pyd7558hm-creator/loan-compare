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

// Registers one draft: the calculator, its website layout (compact.js) and its estimated rates
function draftCalc(kind, m, layout, est) {
  SITE_PREVIEW.push(kind); SITE_LABEL[kind] = m.label;
  if (est) EST_KIND[kind] = est;
  m.rateKeys = m.rateKeys || []; m.tag = m.tag || m.label;
  CALCS[kind] = m; COMPACT[kind] = layout;
}
window.DRAFT_TAG = "Draft for David and Stephanie · not a rate quote"; // the small line above the title (workspace.html)

// Made-up numbers for the "filled in" links on drafts.html (&sample=1), typed into the boxes the way a person would
const DRAFT_SAMPLES = {
  moveup: { value: 600000, owed: 300000, curRate: 3.25, yrsLeft: 25, project: 120000, newPrice: 750000, helocRate: 8.5, rate: 7.375 },
  adu: { value: 600000, owed: 300000, curRate: 3.25, yrsLeft: 25, project: 165000, rent: 1700, helocRate: 8.5 },
  proceeds: { value: 600000, owed: 300000, owed2: 20000, paid: 380000, improve: 40000 },
  giftkids: { gift: 100000, assets: 900000, newPrice: 450000, own: 22500, homeEq: 500000, spend: 30000, rate: 7.375 },
  famloan: { amount: 100000, helocRate: 8.5, famRate: 5.5 },
  inherited: { value: 500000, owed: 0, rent: 2600, rate: 7.75 },
  divorce: { value: 600000, owed: 250000, curRate: 3, yrsLeft: 25, coRate: 7.75, helocRate: 8.5 },
  bridge: { value: 600000, owed: 250000, curRate: 3.25, yrsLeft: 25, newPrice: 700000, cash: 40000, helocRate: 8.5, rate: 7.375 },
  downsize: { value: 700000, owed: 0, newPrice: 420000, curRate: 0, yrsLeft: 0, draw: 2000, paid: 310000 },
  lump: { amount: 80000, owed: 300000, curRate: 3.25, yrsLeft: 25 },
  commute: { priceA: 600000, priceB: 520000, milesA: 8, milesB: 35, rate: 7.375, minsA: 16, minsB: 70 },
  parents: { newPrice: 400000, rate: 7.375, nowRent: 2200, theyPay: 1200 },
  college: { newPrice: 380000, rentMo: 1200, rate: 7.375, mateRent: 800 },
  cobuy: { newPrice: 500000, downA: 70000, downB: 30000, rate: 7.375 }
};
(function () {
  const q = new URLSearchParams(location.search), set = q.get("sample") === "1" && DRAFT_SAMPLES[q.get("tool")];
  if (!set) return;
  window.DRAFT_TAG = "Draft with made-up numbers · not a rate quote";
  addEventListener("load", () => {
    const pane = document.querySelector(".calc-pane:not([hidden])"), see = pane && pane.querySelector(".c-see");
    if (!see) return;
    Object.entries(set).forEach(([k, v]) => { const el = pane.querySelector(`input[data-k="${k}"]:not([type=hidden])`); if (el) { el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); } });
    see.click(); setTimeout(() => scrollTo(0, 0), 600);
  });
})();

// Seller concessions stop at 6% (David 2026-12-31). What a buyer may take depends on their loan. For a home they'll live in, by down payment:
// under 10% down 3%, 10% to under 25% 6%, 25% or more 9% (Fannie Mae B3-4.1-02, Freddie Mac 5501.6(b)); FHA 6% (HUD Handbook 4000.1).
const CONCEDE_MAX = 6;
const concedePct = (d) => Math.min(CONCEDE_MAX, Math.max(0, +d.concede || 0));
const concedeIn = (d, more = "") => numIn("Seller concessions", "concede", d, { suf: "% of value", step: 0.5, opt: true, help: `Optional, up to ${CONCEDE_MAX}%. Money you agree to give your buyer from the sale, such as help with their closing costs or a lower rate. It's on top of the selling costs above. The buyer's loan sets the limit. With less than 10% down, many conventional loans stop at 3%.${more}` });
// "6% selling costs", plus the concessions and what they come to when there are any
const sellCostTxt = (d, value) => `${pct(+d.sellPct || 0, 2)} selling costs${concedePct(d) > 0 ? ` and ${pct(concedePct(d), 2)} seller concessions (${usd.format(value * concedePct(d) / 100)})` : ""}`;
