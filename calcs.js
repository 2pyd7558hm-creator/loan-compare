/* ===== Borrower calculators for the hub (loaded after the loan comparison script; uses $, usd, pct, lineChart, MONTHS) =====
   Each calculator: { label, tag, title, intro, note, blank(basics), mount(el, data, changed), refresh() }
   - mount builds the inputs and results inside its section and keeps `data` up to date as the loan officer types
   - changed() is called after every edit so the hub can save and broadcast live
*/

/* FHFA purchase-only house price index by state, annualized change to 2026 Q2 (not seasonally adjusted, same quarter compared).
   [last 1 yr, 5-yr average, 10-yr average], in % per year. Source: fhfa.gov/data/hpi/datasets (hpi_po_state.txt), pulled 2026-11-19. */
const FHFA_ASOF = "2026 Q2";
const FHFA = {"AK":[8.3,6.5,5.1],"AL":[2.8,6.4,6.9],"AR":[1.1,6.6,6.5],"AZ":[0.5,5,7.9],"CA":[-0.3,3.2,5.8],"CO":[-0.6,3,6.2],"CT":[4.6,8.4,7.1],"DC":[1.5,-0.6,2.7],"DE":[3.2,6.4,6.2],"FL":[0.9,6.6,8.1],"GA":[1.8,6.8,7.8],"HI":[5.9,6.8,6.9],"IA":[2.3,5.8,5.6],"ID":[3.5,4.4,10],"IL":[5.5,7.6,6.2],"IN":[3.5,6.9,7.6],"KS":[3.2,6.4,6.8],"KY":[4.3,6.9,7],"LA":[1.6,3.1,3.6],"MA":[3.6,6.2,7],"MD":[0.9,4.6,4.9],"ME":[1,8,8.8],"MI":[3.7,6.7,7.7],"MN":[2.4,4.5,5.9],"MO":[3.7,6.7,7.3],"MS":[0.6,6.3,5.6],"MT":[2.6,7,8.1],"NC":[0.4,7.2,8],"ND":[4.8,5.8,4.5],"NE":[2,6,6.8],"NH":[3.1,7.9,8.4],"NJ":[4.5,8.5,7.5],"NM":[-1.2,6.1,6.5],"NV":[2.7,5.1,7.9],"NY":[3.5,7.7,7.4],"OH":[4.3,7.2,7.7],"OK":[1.9,5.7,5.8],"OR":[0.2,3,5.9],"PA":[3.9,6.5,6.7],"RI":[4.6,7.8,8.5],"SC":[2.3,7.7,8.1],"SD":[1.1,6.3,6.7],"TN":[0.9,6.7,8.1],"TX":[0.4,4.6,6.1],"UT":[1,4.4,8.3],"VA":[3,6.5,6.6],"VT":[7.2,8.7,8],"WA":[-1,3.6,7.4],"WI":[4.8,7.9,7.9],"WV":[5.7,7,5.4],"WY":[3.2,6.4,6]};
const APPR_SRC = [["1", "Last 12 months"], ["5", "5-yr average"], ["10", "10-yr average"], ["custom", "Custom"]];
const DEFAULT_STATE = "CO", DEFAULT_SRC = "5";
function fhfaRate(st, src) { const r = FHFA[st]; return r ? r[src === "1" ? 0 : src === "10" ? 2 : 1] : null; }
function apprOf(d) { if (d.apprSrc === "custom") return +d.appr || 0; const v = fhfaRate(d.st, d.apprSrc); return v === null ? (+d.appr || 0) : v; }
function apprLabel(d) {
  if (d.apprSrc === "custom" || !FHFA[d.st]) return pct(apprOf(d), 2) + " / yr";
  return `${pct(apprOf(d), 2)} / yr <span class="est">FHFA ${d.st}, ${APPR_SRC.find((x) => x[0] === d.apprSrc)[1].toLowerCase()}</span>`;
}

const usd2 = (v) => "$" + (+v || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pmt = (loan, ratePct, years) => { const n = years * 12, r = ratePct / 1200; return loan <= 0 ? 0 : r ? loan * r / (1 - Math.pow(1 + r, -n)) : loan / n; };
// Lenders round the monthly payment to the cent, so balances here match a printed amortization schedule to the penny
const pmtC = (loan, ratePct, years) => Math.round(pmt(loan, ratePct, years) * 100) / 100;
const balAfter = (loan, ratePct, years, m) => { const r = ratePct / 1200, p = pmtC(loan, ratePct, years); return r ? Math.max(0, loan * Math.pow(1 + r, m) - p * (Math.pow(1 + r, m) - 1) / r) : Math.max(0, loan - p * m); };
/* 40-year loans (David 2026-12-09): on our lender list they are all non-QM, and most have the first 10 years interest-only,
   then the balance is paid off over the last 30 years. The Term box offers "40 years" and "40 years, first 10 interest-only"
   (value "40io": d.term = 40, d.io = 10). Shown mostly to illustrate how much more a 40-year loan costs. */
const TERM40 = [[40, "40 years"], ["40io", "40 years, first 10 interest-only"]];
const ioKey = (k) => k === "term" ? "io" : k + "Io"; // where a term box keeps its interest-only years
const ioYrs = (d, k = "term") => +d[k] === 40 ? +d[ioKey(k)] || 0 : 0;
const termSelVal = (d, k = "term") => ioYrs(d, k) ? "40io" : d[k];
// First payment (interest only when io), and the payment once the interest-only years end
const payFirst = (loan, ratePct, years, io) => io ? loan * ratePct / 1200 : pmt(loan, ratePct, years);
const payLater = (loan, ratePct, years, io) => pmt(loan, ratePct, years - io);
const ioLine = (loan, ratePct, years, io) => io ? `interest only for ${io} years, then ${usd.format(payLater(loan, ratePct, years, io))}/mo` : "";
// Month-by-month payoff: interest-only years first (if any), and optionally a fixed amount paid each month when it's more than the payment due
function schedIO(loan, ratePct, years, io, pay = 0) {
  const r = ratePct / 1200, n = years * 12; let b = loan, int = 0, p = io ? 0 : pmt(loan, ratePct, years), m = 0;
  while (b > 0.005 && m < n) {
    m++; if (io && m === io * 12 + 1) p = pmt(b, ratePct, years - io);
    const i = b * r, due = io && m <= io * 12 ? i : p; b -= Math.min(Math.max(due, pay) - i, b); int += i;
  }
  return { months: m, interest: int };
}
// Balance after m payments when the first io years are interest-only
const balAfterIO = (loan, ratePct, years, io, m) => !io ? balAfter(loan, ratePct, years, m) : m <= io * 12 ? loan : balAfter(loan, ratePct, years - io, m - io * 12);
function termIn(d, opts, k = "term", label = "Term") { return selIn(label, k, { [k]: termSelVal(d, k) }, opts, HELP.term).replace("<select ", '<select data-term="1" '); }
const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/* Impossible numbers (Stephanie 2026-12-09: rate typed "3500", years left "240" made the keep-or-sell results overflow).
   Each number box gets a sensible ceiling from its unit. Over it, the calculator uses the likely meaning right away
   (3500% -> 3.5%, 240 years -> 20 years as months) and a short note under the box says so; when the person leaves
   the box, the box itself is changed to that number. Without a likely meaning (a price of $5 billion) it uses the
   ceiling and asks them to check the box. */
const GUARD_MAX_PCT = { downPct: 100, gainPct: 100, dti: 65, deduct: 50, capLife: 15, capFirst: 10, capEach: 10 };
function guardRule(t) {
  if (!t || t.type !== "number" || !t.dataset) return null;
  const k = t.dataset.k, af = t.closest(".affix"), sp = af && af.querySelector("span"), unit = sp ? sp.textContent.trim() : "";
  if (!af || k === "feePct" || k === "mi" || k in PRICE_PCT) return null; // lender fees: a big number in the % box moves to the $ box instead (feeSettle)
  if (af.classList.contains("pre") && unit === "$") return { max: 100000000, kind: "usd" };
  if (unit === "years") return { max: 40, kind: "years" };
  if (unit === "months") return { max: 36, kind: "months" };
  if (k === "months") return { max: 120, kind: "months" }; // cost of waiting: up to 10 years
  if (unit.startsWith("%")) {
    if (t.dataset.list === "debts") return { max: 36, kind: "pct" }; // credit cards can run near 30%
    return { max: GUARD_MAX_PCT[k] ?? 30, kind: "pct", noFix: k in GUARD_MAX_PCT && GUARD_MAX_PCT[k] >= 100 };
  }
  return null;
}
const guardFmt = (v, r) => r.kind === "usd" ? usd.format(v) : r.kind === "pct" ? `${+v.toFixed(3)}%` : `${+v.toFixed(1)} ${r.kind}`;
function guardNote(t, html) {
  const lab = t.closest("label, td"); if (!lab) return;
  let n = lab.querySelector(".guard-note");
  if (!html) { if (n) n.remove(); t.classList.remove("guard-bad"); return; }
  if (!n) { n = document.createElement("span"); n.className = "guard-note"; n.setAttribute("role", "status"); const u = lab.querySelector(":scope > .f-under"); if (u) u.prepend(n); else (t.closest(".affix") || t).after(n); }
  n.innerHTML = html;
}
// The number to calculate with for box t holding v (and the note under the box)
function guardVal(t, v) {
  const r = guardRule(t); if (!r || !isFinite(v)) { if (!isFinite(v)) return 0; guardNote(t, ""); t._fix = null; return v; }
  if (v <= r.max) { if (!t._fixedNote) guardNote(t, ""); t._fixedNote = false; t._fix = null; t.classList.remove("guard-bad"); return v; }
  let fix = null;
  if (r.kind === "pct" && !r.noFix) { fix = v; while (fix > r.max) fix /= 10; fix = +fix.toFixed(3); }
  if (r.kind === "years" && v <= r.max * 12) fix = Math.round(v / 12 * 10) / 10;
  if (fix !== null && fix > 0) {
    t._fix = fix; t.classList.remove("guard-bad");
    guardNote(t, r.kind === "years" ? `That's a lot of years. Did you mean ${v} months? We're using ${guardFmt(fix, r)}.` : `That looks high. Did you mean ${guardFmt(fix, r)}? We're using ${guardFmt(fix, r)}.`);
    return fix;
  }
  t._fix = null; t.classList.add("guard-bad");
  guardNote(t, `That looks too high. Please check this number. We're using ${guardFmt(r.max, r)} for now.`);
  return r.max;
}
// Leaving a box: put the likely number in the box itself
document.addEventListener("change", (e) => {
  const t = e.target; if (!t || t._fix == null || t.type !== "number") return;
  const r = guardRule(t), from = t.value, fix = t._fix; t._fix = null;
  t.value = fix; t._fixedNote = true;
  t.dispatchEvent(new Event("input", { bubbles: true }));
  guardNote(t, `We changed ${esc(from)} to ${guardFmt(fix, r)}${r.kind === "years" ? ` (${esc(from)} months)` : ""}. Change it back if that's not right.`);
}, true);
// A saved or linked calculator with an impossible number: fix the boxes before the first results show
function guardAll(sec) {
  sec.querySelectorAll('input[type="number"][data-k], input.money[data-k]').forEach((t) => {
    if (t.value === "" || !guardRule(t)) return;
    const v = +t.value, g = guardVal(t, v);
    if (g !== v && t._fix != null) t.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
// Last line of defense: never show an overflowed or broken number in the results
function guardResults(sec) {
  sec.querySelectorAll(".hl .v, .hl .s, .help, td, .c-answer, .answer").forEach((el) => {
    if (el.querySelector("input, select, textarea, button")) return;
    if (/NaN|Infinity|∞|\$[\d,]{17,}|\d{1,3}(,\d{3}){5,}/.test(el.textContent)) el.textContent = "Check your numbers";
  });
}

/* Boxes that take dollars OR a percent (David 2026-12-09: no switch, the box figures it out).
   A typed $ or % (or "k" for thousands, "pts" for points) always wins. Otherwise a small number is a percent
   (down payment: up to 100; points: up to 5) and a bigger one is dollars. What we understood shows beside the box,
   and a number that doesn't make sense gets a short question under it. */
function amtParse(raw) {
  const s = String(raw ?? "").trim().toLowerCase().replace(/,/g, "");
  if (!s) return { num: 0, unit: null, blank: true };
  let unit = /\$|dollar/.test(s) ? "usd" : /%|percent|pt|point/.test(s) ? "pct" : null;
  const m = s.replace(/[$\s]/g, "").match(/\d*\.?\d+/); let num = m ? +m[0] : 0;
  if (/\d\s*k\b/.test(s)) { num *= 1000; unit = "usd"; }
  return { num: Math.max(0, num), unit, blank: false };
}
// raw: what's in the box; base: the price or loan the percent is of; small: the largest number read as a percent;
// legacy: an older saved switch (1 = dollars, 0 = percent) for a plain number with no symbol
function amtRead(raw, base, small, legacy) {
  const p = amtParse(raw), unit = p.unit || (typeof raw === "number" && legacy != null ? (+legacy ? "usd" : "pct") : p.num <= small ? "pct" : "usd");
  const usd = unit === "pct" ? base * p.num / 100 : p.num;
  return { ...p, unit, guessed: !p.unit, usd, pct: unit === "pct" ? p.num : base > 0 ? usd / base * 100 : 0 };
}
// Draws an amount box: what we understood beside it (data-hint) and, when it doesn't add up, a question under it
function amtShow(sec, k, html, ask) {
  setHints(sec, { [k]: html || "" });
  const box = sec.querySelector(`input[data-k="${k}"]`); if (!box) return;
  guardNote(box, ask || "");
  // What we understood, the question and the (i) text stack in one spot under the box, so they never overlap
  const lab = box.closest("label"), wrap = lab && lab.querySelector(".amt-wrap"); if (!wrap) return;
  [lab.querySelector(".guard-note"), lab.querySelector(":scope > .help")].forEach((el) => { if (el) wrap.appendChild(el); });
}
// An amount box: a text box (so $ and % can be typed) with a spot beside it for what we understood
const amtIn = (label, k, d, o = {}) => numIn(label, k, d, { ...o, after: `<span class="amt-wrap"><span class="hint amt-eq" data-hint="${k}"></span></span>${o.after || ""}` })
  .replace('type="number"', 'type="text" data-money inputmode="decimal" autocomplete="off"');

/* Small form builders. Inputs carry data-k so one listener can update the calculator's data. */
function numIn(label, k, d, o = {}) {
  const pre = o.pre ? `<div class="affix pre"><span>${o.pre}</span>` : `<div class="affix"><span>${o.suf || ""}</span>`;
  const lab = o.help ? `<span class="lab">${label}${infoBtn(label)}</span>` : label;
  return `<label class="f${o.wide ? " wide" : ""}">${lab}${pre}<input type="number" step="${o.step || "any"}" min="${o.min ?? 0}" data-k="${k}"${o.opt ? ' data-opt="1"' : ""} value="${esc(d[k])}"></div>` +
    `${o.hint ? `<span class="hint" data-hint="${k}"></span>` : ""}${o.after || ""}${o.help ? helpBox(o.help) : ""}</label>`;
}
/* (i) buttons: tap to open a short plain-words explanation under the box (works on phones, no hover needed) */
const infoBtn = (about) => `<button type="button" class="info" aria-expanded="false" aria-label="What is ${esc(String(about).replace(/<[^>]*>/g, "").replace(/&amp;/g, "&"))}?">i</button>`;
// A short explanation stays in its own column when opened; a longer one gets two columns to read
const helpBox = (html) => `<span class="help"${String(html).length < 70 ? " data-short" : ""} hidden>${html}</span>`;
// Fill the small grey lines under boxes: { key: "text" }
function setHints(sec, map) { Object.entries(map).forEach(([k, t]) => { sec.querySelectorAll(`[data-hint="${k}"]`).forEach((el) => { el.innerHTML = t; }); }); }
const FILL_NOTE = `<p class="fill-note public-only">We filled in typical numbers to get you started. Change any box you know, and tap <span class="info static">i</span> to see what a box means.</p>`;
// Live text for an (i) on a results box: set after each compute
function setHelp(sec, id, html) { const el = sec.querySelector(`[data-helpid="${id}"]`); if (el) el.innerHTML = html; }
function selIn(label, k, d, opts, help) {
  return `<label class="f">${help ? `<span class="lab">${label}${infoBtn(label)}</span>` : label}<select data-k="${k}">${opts.map(([v, t]) => `<option value="${v}"${String(d[k]) === String(v) ? " selected" : ""}>${t}</option>`).join("")}</select>${help ? `<span class="hint" data-hint="${k}"></span>` + helpBox(help) : ""}</label>`;
}
function stateSel(d) { return selIn("State", "st", d, Object.keys(FHFA).map((s) => [s, s])); }
function apprIn(d) {
  return selIn("Home value growth", "apprSrc", d, APPR_SRC, HELP.growth) +
    `<label class="f" data-show="custom">Custom growth<div class="affix"><span>%</span><input type="number" step="0.25" min="-10" data-k="appr" value="${esc(d.appr)}"></div></label>`;
}
function segIn(k, d, vals, unit) {
  return `<div class="seg" data-seg="${k}" role="group">${vals.map((v) => `<button type="button" data-v="${v}" aria-pressed="${+d[k] === v}">${v} ${unit}</button>`).join("")}</div>`;
}
const hlBox = (k, v, s, cls = "", help = "") => `<div class="hl ${cls}"><div class="k">${k}${help ? infoBtn(k) : ""}</div><div class="v">${v}</div><div class="s">${s || ""}</div>${help ? helpBox(help) : ""}</div>`;

/* (i) on computers (David 2026-12-11): the explanation floats in a small card with an X instead of pushing the boxes around.
   Phones and tablets (no mouse, or narrow) keep it under the box. CSS in workspace.html (body.help-pop). */
// Phones too since 2026-12-20 (David: "the Cash to take out field moved when it was clicked on"): an open explanation under the box
// pushed it into a new row on a phone; now it floats there as well and nothing moves.
const HELP_POP = matchMedia("all");
(function helpPopMode() {
  const set = () => { if (document.body) document.body.classList.toggle("help-pop", HELP_POP.matches); };
  if (document.body) set(); else addEventListener("DOMContentLoaded", set);
  if (HELP_POP.addEventListener) HELP_POP.addEventListener("change", set);
})();
const popHelp = (h) => h && document.body.classList.contains("help-pop") && h.matches("label.f > .help, .hl > .help, div.yn-f .help");
// Put the X in a floating card and keep the card on screen
function placeHelp(h) {
  if (!popHelp(h) || h.hidden) return;
  if (!h.querySelector(":scope > .help-x")) h.insertAdjacentHTML("afterbegin", '<button type="button" class="help-x" aria-label="Close">×</button>');
  h.classList.remove("pop-right");
  const r = h.getBoundingClientRect(), w = document.documentElement.clientWidth;
  if (r.right > w - 8) h.classList.add("pop-right");
}
function closeHelp(h) {
  if (!h || h.hidden) return;
  h.hidden = true;
  const box = h.parentElement, i = box && box.querySelector("button.info");
  if (i) i.setAttribute("aria-expanded", "false");
  const root = h.closest(".help-root"); if (root && root._helpOpen && i) root._helpOpen.delete(i.getAttribute("aria-label"));
  return i;
}
// A click anywhere else, or Escape, closes a floating card
document.addEventListener("click", (e) => {
  if (!document.body.classList.contains("help-pop") || e.target.closest("label.f > .help, .hl > .help, div.yn-f .help, button.info")) return;
  document.querySelectorAll("label.f > .help:not([hidden]), .hl > .help:not([hidden]), div.yn-f .help:not([hidden])").forEach(closeHelp);
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !document.body.classList.contains("help-pop")) return;
  const open = [...document.querySelectorAll("label.f > .help:not([hidden]), .hl > .help:not([hidden]), div.yn-f .help:not([hidden])")];
  const inside = open.find((h) => h.parentElement.contains(document.activeElement));
  open.forEach(closeHelp);
  if (inside) inside.parentElement.querySelector("button.info")?.focus({ preventScroll: true });
});

/* Dollars or percent, read from the number (David 2026-12-20; every cost box since 2026-12-31: "allow for both, as we want on
   each calc"). A percent box takes a number over `small` as dollars and turns it into the percent; a dollar box takes a number up to
   `small` as a percent and turns it into dollars. What is saved never changes its meaning: a percent box still saves a percent.
   The PMI box takes over 5 as dollars a month and 5 or less in the $ / mo box as a percent. While typing the math already follows;
   leaving the box puts it in the right form. Text boxes made with amtIn read both by themselves and don't come through here. */
const PRICE_PCT = { cc: 1, pp: 1, closingPct: 1, sellPct: 1 };
const PCT_AS_USD = 20, MI_PCT_MAX = 5;
const priceFor = (sec, d) => +d.price > 0 ? +d.price : (sec.id === "affSec" && typeof affSolve === "function" ? (() => { try { return affSolve(d).price || 0; } catch (e) { return 0; } })() : 0);
// What each amount is a share of. No answer (undefined) means this calculator has nothing to measure it against
const UNIT_OF = {
  price: (sec, d) => "price" in d || sec.id === "affSec" ? priceFor(sec, d) : "bah" in d && typeof bahAt === "function" && +d.rate > 0 ? bahAt(d).price : "value" in d ? +d.value || 0 : undefined,
  sale: (sec, d) => "bah" in d && typeof bahAt === "function" && +d.rate > 0 ? bahAt(d).value : UNIT_OF.price(sec, d),
  asking: (sec, d) => "asking" in d ? +d.asking || 0 : undefined,
  rent: (sec, d) => "rent" in d ? +d.rent || 0 : undefined,
  project: (sec, d) => "project" in d ? +d.project || 0 : undefined,
  loan: (sec, d) => "price" in d && "downPct" in d ? (+d.price || 0) * (1 - (+d.downPct || 0) / 100) : undefined,
  cash: (sec, d) => "cash" in d ? +d.cash || 0 : undefined,
  second: (sec, d) => "project" in d && typeof renoAt === "function" ? renoAt(d).line : undefined,
  newLoan: (sec, d) => "cash" in d ? (+d.owed || 0) + (+d.cash || 0) : "project" in d ? (+d.owed || 0) + (+d.project || 0) * (1 + (+d.cushion || 0) / 100) : undefined,
};
const uRule = (of, small, max, word, per = "") => ({ of, small, max, word, per });
const PCT_BOX = {
  cc: uRule("price", PCT_AS_USD, 100, "price"), pp: uRule("price", PCT_AS_USD, 100, "price"), closingPct: uRule("price", PCT_AS_USD, 100, "price"), sellPct: uRule("price", PCT_AS_USD, 100, "price"),
  downPct: uRule("price", 100, 100, "price"), sell: uRule("sale", 20, 100, "sale price"),
  maint: uRule("price", 10, 30, "home's value", " a year"), taxRate: uRule("price", 10, 30, "price", " a year"), insRate: uRule("price", 10, 30, "price", " a year"),
  tax: uRule("price", 10, 30, "price", " a year"), ins: uRule("price", 10, 30, "price", " a year"),
  vacancy: uRule("rent", 30, 100, "rent", " a month"), mgmt: uRule("rent", 30, 100, "rent", " a month"), repairs: uRule("rent", 30, 100, "rent", " a month"), capex: uRule("rent", 30, 100, "rent", " a month"),
  cushion: uRule("project", 100, 100, "project"), points: uRule("loan", 10, 20, "loan"), helocOrig: uRule("cash", 10, 20, "line"), orig: uRule("second", 10, 20, "loan"),
};
const USD_BOX = {
  taxes: uRule("price", 5, 0, "home's price", " a year"), insurance: uRule("price", 5, 0, "home's price", " a year"),
  closing: uRule("price", 10, 0, "price"), cashClose: uRule("price", 10, 0, "price"), sellerCredit: uRule("price", 10, 0, "price"), deposit: uRule("price", 10, 0, "price"),
  over: uRule("asking", 20, 0, "asking price"), coOther: uRule("newLoan", 10, 0, "new loan"), coCosts: uRule("newLoan", 10, 0, "new loan"),
};
const UNIT_ASK = { price: "home price", sale: "numbers above", asking: "asking price", rent: "rent", project: "project cost", loan: "price", cash: "cash you need", second: "project cost", newLoan: "loan amounts" };
const round3 = (v) => Math.round(v * 1000) / 1000;
// The rule for box t: read from the sign the box shows, so the same key can be a percent in one calculator and dollars in another
function unitRule(t, k) {
  if (t.dataset.list) return null;
  const af = t.closest(".affix"), sp = af && af.querySelector("span"), sign = sp ? sp.textContent.trim() : "";
  return sign.startsWith("%") ? (k in PCT_BOX ? { ...PCT_BOX[k], pct: true } : null) : sign === "$" && af.classList.contains("pre") && k in USD_BOX ? { ...USD_BOX[k], pct: false } : null;
}
// Dollars typed in this percent box: read here, so the "did you mean 3.5%?" guard leaves the number alone
function readsUsd(sec, d, t, k, val) { const r = unitRule(t, k); return !!r && r.pct && val > r.small && UNIT_OF[r.of](sec, d) !== undefined; }
// While typing: the value the calculator should use for box t
function unitLive(sec, d, t, k, val) {
  t._asUsd = null; t._asShare = null;
  const u = unitRule(t, k);
  if (u && u.pct && val > u.small) {
    let base = UNIT_OF[u.of](sec, d);
    if (base === 0) { t._asUsd = val; t._noBase = true; t._unitNote = true; guardNote(t, `Fill in the ${UNIT_ASK[u.of]} first, then this box can read ${usd.format(val)} as dollars.`); return 0; }
    if (base > 0) {
      // Where the price itself is worked out from this box, settle on the percent and the price together
      let p = 0; const was = d[k]; for (let i = 0; i < 25 && base > 0; i++) { p = val / base * 100; d[k] = Math.min(p, u.max); base = UNIT_OF[u.of](sec, d); } d[k] = was;
      t._asUsd = val; t._noBase = false; t._unitNote = true;
      if (!(p <= u.max)) { t._over = u.max; guardNote(t, `${usd.format(val)} is more than ${u.max === 100 ? "the whole" : `${u.max}% of the`} ${u.word}. Please check this number. We're using ${u.max}% for now.`); return u.max; }
      t._over = null; p = round3(p); guardNote(t, `Reading ${usd.format(val)}${u.per} as dollars: ${p}% of the ${u.word}.`); return p;
    }
  }
  if (u && !u.pct && val > 0 && val <= u.small) {
    const base = UNIT_OF[u.of](sec, d);
    if (base > 0) { const v = Math.round(base * val / 100); t._asShare = val; t._unitNote = true; guardNote(t, `Reading ${val}% of the ${u.word}: ${usd.format(v)}${u.per}.`); return v; }
  }
  if (k === "mi" || k === "miUsd") {
    const loan = miLoan.get(d) || 0;
    if (k === "mi" && val > MI_PCT_MAX && loan > 0) { t._asUsd = val; return round2(val * 1200 / loan * 1000) / 1000; }
    if (k === "miUsd" && val > 0 && val <= MI_PCT_MAX && loan > 0) { t._asPct = val; d.mi = val; return round2(loan * val / 1200); }
    t._asPct = null;
  }
  if (t._unitNote && t._asUsd == null && t._asShare == null) { t._unitNote = false; guardNote(t, ""); }
  return val;
}
// Leaving the box: move a dollar amount typed as a percent (or the other way) into the right box. True if anything moved.
function unitSettle(sec, d, t) {
  const k = t.dataset.k;
  if (k !== "mi" && k !== "miUsd" && t._asUsd != null) {
    const was = t._asUsd, u = unitRule(t, k); t._asUsd = null;
    if (t._noBase) { t._noBase = false; t.value = ""; guardNote(t, `Fill in the ${UNIT_ASK[u.of]} first, then type ${usd.format(was)} here again.`); return true; }
    t.value = d[k]; if (t._over == null) guardNote(t, `We changed ${usd.format(was)}${u.per} to ${d[k]}% of the ${u.word}. Change it back if that's not right.`); return true;
  }
  if (t._asShare != null) { const was = t._asShare, u = unitRule(t, k); t._asShare = null; t.value = d[k]; guardNote(t, `We changed ${was}% to ${usd.format(d[k])}${u.per}. Change it back if that's not right.`); return true; }
  if (k === "mi" && t._asUsd != null) { d.miUsd = t._asUsd; t._asUsd = null; t.value = d.mi; d.miUnit = "usd"; const b = sec.querySelector('input[data-k="miUsd"]'); if (b) b.value = d.miUsd; return true; }
  if (k === "miUsd" && t._asPct != null) { d.mi = t._asPct; t._asPct = null; t.value = d.miUsd; d.miUnit = "pct"; const b = sec.querySelector('input[data-k="mi"]'); if (b) b.value = d.mi; return true; }
  return false;
}
/* Line the boxes up (David 2026-12-20): a box with something extra under it (Estimated APR, a % / $ switch, rate chips) keeps
   its box on the same line as its neighbours; the extras stack together in the row under the boxes */
function lineUpBoxes(sec) {
  const b = document.body.classList; if (!b.contains("newsite") && !b.contains("app")) return;
  sec.querySelectorAll(".calc-in label.f").forEach((lab) => {
    const extra = [...lab.children].filter((c) => c.matches(".apr-h, .mi-unit, .chips"));
    if (!extra.length) return;
    let u = [...lab.children].find((c) => c.classList.contains("f-under"));
    if (!u) { u = document.createElement("span"); u.className = "f-under"; (lab.querySelector(":scope > .affix") || lab.lastElementChild).after(u); }
    [...lab.children].filter((c) => c.matches(".apr-h, .hint")).concat(extra.filter((c) => !c.matches(".apr-h"))).forEach((c) => u.appendChild(c));
    const ap = u.querySelector(".apr-h"); if (ap && ap !== u.firstElementChild) u.prepend(ap);
  });
}
/* The Cards on the other calculators (David 2026-12-21): staff and client links lead with the answer, then one card per choice
   with a plain reason. The inputs fold to one line. Public calculators keep their own layout, so every helper returns "" there. */
const cardsOn = () => !document.body.classList.contains("public");
const calcFold = new WeakMap(); // calculator data -> inputs folded? (loaded calculators start folded, just-added ones open)
const foldBar = (title) => cardsOn() ? `<div class="in-bar"><b>${title}</b><span class="in-sum"></span><button type="button" class="in-btn"></button></div>` : "";
function foldCalc(sec, d) {
  const bar = sec.querySelector(".in-bar"); if (!bar) { sec.classList.remove("in-fold"); return; }
  const b = bar.querySelector(".in-btn"), draw = () => {
    const on = calcFold.get(d) !== false; sec.classList.toggle("in-fold", on);
    b.innerHTML = on ? `Change<span class="wide"> the numbers</span>` : "Done"; b.setAttribute("aria-expanded", String(!on));
    if (!on) lineUpBoxes(sec);
  };
  bar.onclick = (e) => { const on = calcFold.get(d) !== false; if (!on && !e.target.closest(".in-btn")) return; calcFold.set(d, !on); draw(); };
  draw();
}
const foldLine = (sec, parts) => { const el = sec.querySelector(".in-sum"); if (el) el.innerHTML = parts.filter(Boolean).join(" · "); };
// One choice as a card: colored top, the number that answers the question, why, then a few rows
const choiceCard = (c) => `<article class="oc open ${c.cls}${c.win ? " win" : ""}"><h3 class="oc-top"><span class="oc-n"><b>${c.name}</b>${c.sub ? `<small>${c.sub}</small>` : ""}</span></h3>
  <div class="oc-b"><div class="oc-k">${c.k}</div><div class="oc-v">${c.v}</div>${c.d ? `<div class="oc-d">${c.d}</div>` : ""}${c.why ? `<p class="oc-why">${c.why}</p>` : ""}
  <div class="oc-rows">${c.rows.map(([l, v]) => `<div class="oc-r"><span>${l}</span><b>${v}</b></div>`).join("")}</div></div></article>`;
const choicePair = (a, b) => cardsOn() ? `<div class="pair-w"><div class="pair" style="--n:2">${choiceCard(a)}${choiceCard(b)}</div></div>` : "";
// Wire a calculator section: inputs live in .calc-in, results in .calc-out
function wireCalc(sec, data, compute0, changed) {
  // Results boxes are redrawn on every edit: keep any (i) explanation the person opened open
  const open = new Set();
  sec.classList.add("help-root"); sec._helpOpen = open;
  if (typeof feeProp === "function") feeProp(sec, data); // lender fees typed as a percent still read in dollars
  const compute = () => {
    sec._out = null; // the results as plain numbers, for "Send to my agent" (sent-lines.js); set by calculators that can be sent
    compute0(); fileGate(sec, data); fileLine(sec, data); guardResults(sec); if (typeof feeHint === "function") feeHint(sec, data); lineUpBoxes(sec);
    sec.querySelectorAll("button.info").forEach((i) => {
      if (!open.has(i.getAttribute("aria-label"))) return;
      const box = i.closest(".f, .hl, .chart, td, .note-row"), h = box && box.querySelector(".help");
      if (h) { h.hidden = false; i.setAttribute("aria-expanded", "true"); placeHelp(h); }
    });
  };
  const sync = () => {
    sec.querySelectorAll("[data-show]").forEach((el) => {
      el.hidden = !el.dataset.show.split("&").every((c) => {
        if (!c.includes("=")) return String(data.apprSrc) === c;
        const not = c.includes("!="), [k, v] = c.split(not ? "!=" : "=");
        return not ? String(data[k]) !== v : String(data[k]) === v;
      });
    });
    sec.querySelectorAll("[data-miunit]").forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.miunit === "usd") === (data.miUnit === "usd"))));
    sec.querySelectorAll("[data-seg]").forEach((g) => [...g.children].forEach((b) => b.setAttribute("aria-pressed", String(data[g.dataset.seg]) === b.dataset.v)));
  };
  sec.oninput = (e) => {
    const t = e.target, k = t.dataset.k; if (!k) return;
    let val = t.type === "checkbox" ? t.checked : t.tagName === "SELECT" || t.type === "text" ? t.value : (t.value === "" ? 0 : +t.value);
    if (t.type === "number" && t.value !== "") { if (readsUsd(sec, data, t, k, +val || 0)) { t._fix = null; t.classList.remove("guard-bad"); } else val = guardVal(t, val); }
    if (t.dataset.row !== undefined) { data[t.dataset.list][+t.dataset.row][k] = val; compute(); changed(); return; }
    // Taxes and insurance start as a share of the price and keep following it until someone types their own amount
    if (k === "taxes") data.taxPct = null;
    if (k === "insurance") data.insPct = null;
    if (k === "dti") data.dtiAuto = false;
    // Cost of waiting: the rate if you wait starts 0.5% under today's rate and follows it until someone sets their own (David 2026-12-18)
    if (k === "rateLater") data.laterAuto = false;
    if (k === "rate" && data.laterAuto && "rateLater" in data) {
      data.rateLater = val > 0 ? +(val - 0.5).toFixed(3) : "";
      const lb = sec.querySelector('input[data-k="rateLater"]:not([data-list])'); if (lb) lb.value = data.rateLater;
    }
    if (k === "mi" || k === "miUsd") data.miAuto = false; // Affordability (new website): their own PMI replaces the estimate
    if (k === "program") data.progAuto = false; // Affordability: their own loan type stays put // Affordability: their own DTI stops it following the loan program's maximum
    if (k === "price" && val > 0) [["taxes", "taxPct"], ["insurance", "insPct"]].forEach(([f, pk]) => {
      if (!data[pk]) return; data[f] = Math.round(val * data[pk]);
      const box = sec.querySelector(`input[data-k="${f}"]`); if (box) box.value = data[f];
    });
    if (t.dataset.term) { data[ioKey(k)] = val === "40io" ? 10 : 0; val = parseInt(val, 10) || 30; }
    if (t.type === "number" && !t.dataset.list) val = unitLive(sec, data, t, k, +val || 0);
    data[k] = val;
    sync(); compute(); changed();
  };
  // Leaving the lender fees box: 1.5 in the $ box becomes 1.5% of the loan, 3000 in the % box becomes $3,000
  sec.onchange = (e) => {
    if (e.target.closest(".fee-f") && typeof feeSettle === "function" && feeSettle(sec, data)) { sync(); compute(); changed(); return; }
    if (e.target.dataset && e.target.dataset.k && !e.target.dataset.list && unitSettle(sec, data, e.target)) { sync(); compute(); changed(); }
  };
  sec.onclick = (e) => {
    const x = e.target.closest(".help-x");
    if (x) { e.preventDefault(); const i = closeHelp(x.parentElement); if (i) i.focus({ preventScroll: true }); return; }
    if (!document.body.classList.contains("readonly") && typeof feeClick === "function" && feeClick(sec, data, e)) { sync(); compute(); changed(); return; }
    if (e.target.closest(".help, .hint")) { if (!e.target.closest("a[href]")) e.preventDefault(); return; } // reading help text shouldn't open the keyboard
    const i = e.target.closest("button.info");
    if (i) {
      e.preventDefault();
      const box = i.closest(".f, .hl, .chart, td, .note-row"), h = box && box.querySelector(".help"); if (!h) return;
      // One floating card at a time on a computer
      if (h.hidden && popHelp(h)) document.querySelectorAll("label.f > .help:not([hidden]), .hl > .help:not([hidden]), div.yn-f .help:not([hidden])").forEach((o) => { if (o !== h) closeHelp(o); });
      h.hidden = !h.hidden; i.setAttribute("aria-expanded", String(!h.hidden));
      open[h.hidden ? "delete" : "add"](i.getAttribute("aria-label"));
      placeHelp(h);
      return;
    }
    const chip = e.target.closest("[data-chip]");
    if (chip) {
      e.preventDefault();
      const [k, from, add] = chip.dataset.chip.split(":"); data[k] = +((+data[from] || 0) + +add).toFixed(3); if (k === "rateLater") data.laterAuto = false;
      const box = sec.querySelector(`input[data-k="${k}"]`); if (box) box.value = data[k];
      sync(); compute(); changed(); return;
    }
    const mu = e.target.closest("[data-miunit]");
    if (mu) {
      e.preventDefault();
      const usd = mu.dataset.miunit === "usd";
      if (usd && data.miUnit !== "usd") { const loan = miLoan.get(data) || 0; data.miUsd = Math.round(loan * (+data.mi || 0) / 1200 * 100) / 100; const box = sec.querySelector('input[data-k="miUsd"]'); if (box) box.value = data.miUsd; }
      data.miUnit = usd ? "usd" : "pct";
      sync(); compute(); changed(); return;
    }
    const b = e.target.closest("[data-seg] button"); if (!b) return; // clients can try these on their link too (nothing is saved)
    const sk = b.closest("[data-seg]").dataset.seg; data[sk] = +b.dataset.v;
    const sb = sec.querySelector(`input[data-k="${sk}"]:not([data-list])`); if (sb) { sb.value = data[sk]; sb.classList.remove("guard-bad"); }
    sync(); compute(); changed();
  };
  fileBar(sec, data); // client files: calcs-files.js
  sync(); guardAll(sec); compute();
  foldCalc(sec, data);
}

/* Plain-words help for the (i) buttons, shared by the borrower calculators */
const HELP = {
  rate: "A sample rate so you can see the math. It isn't a quote: your rate depends on your credit, down payment and loan type. Call or text us at (303) 931-6776 for today's rate.",
  rateLater: "No one knows where rates will be. It starts 0.5% under today's rate; tap the buttons to see what happens if rates stay the same or go up.",
  down: "The share of the price you pay up front. Some loans allow as little as 3% down. Putting less than 20% down usually means paying mortgage insurance.",
  taxes: "Property taxes are set by the county and paid every year, usually as part of your monthly mortgage payment. We start at 0.80% of the price a year. A home's listing shows its actual taxes, so type that in if you have it.",
  insurance: "Homeowners insurance pays to repair or rebuild after damage like fire, hail or wind, and lenders require it. We start at 0.55% of the price a year. An insurance agent can quote the real cost.",
  hoa: "Monthly dues some neighborhoods, townhomes and condos charge for shared upkeep. Leave it at $0 if the home doesn't have one. The listing will show it.",
  mi: "Mortgage insurance (PMI) is required on a conventional loan when you put less than 20% down. It protects the lender, and it comes off once you have 20% equity. The cost depends mostly on your credit score and down payment. 0.55% of the loan a year is a typical estimate. With 20% or more down, there's none.",
  growth: "How much home prices rise each year. We use the Federal Housing Finance Agency's figures for your state, and the 5-year average is a middle-of-the-road choice. Prices can also fall. Pick Custom to try your own number.",
  rentGrowth: "How much your rent goes up each year. 3% is a common estimate. If you've rented a while, compare this year's rent with last year's to see your own number.",
  closing: "One-time costs to get the loan and buy the home: lender and appraisal fees, title insurance and recording, plus some insurance and taxes paid ahead. They usually run 2% to 5% of the price, so 3% is a middle estimate. Sometimes the seller pays part of them.",
  term: "How many years you take to pay the loan off. Most loans are 15 to 30 years. A longer term lowers the monthly payment but adds a lot of interest over the life of the loan. Some specialty loans (such as bank statement and investor loans, not conventional, FHA or VA) go to 40 years, often with the first 10 years interest-only. Interest-only means the payment covers just the interest, so the balance doesn't go down. In year 11 the payment goes up, because the whole balance is then paid off over the last 30 years. <b>Shown to illustrate the cost, not as an offer.</b> 40-year and interest-only loans aren't available to every borrower or property, need full approval, and their rates are usually higher than a 30-year loan's.",
  sell: "Agent commissions, title, transfer taxes and other costs when you sell one day. 6% to 8% of the price is common, but commissions are negotiable. Set it to 0 to leave selling out.",
  upkeep: "Owners pay for repairs that a landlord covers for renters: a furnace, water heater, roof, paint and appliances. A common rule of thumb is to set aside 1% of the home's value a year. Newer homes often need less, older homes more."
};
// Mortgage insurance as a yearly percent of the loan, or (miUnit "usd") a dollar amount a month: one switch on the field
const miLoan = new WeakMap(); // the loan each calculator last figured PMI on, to turn the percent into dollars when switching
const miMo = (loan, d) => d.miUnit === "usd" ? (+d.miUsd || 0) : loan * (+d.mi || 0) / 1200;
const miSeg = `<span class="mi-unit" role="group" aria-label="Mortgage insurance as a percent or dollars a month"><button type="button" data-miunit="pct">% / yr</button><button type="button" data-miunit="usd">$ / mo</button></span>`;
function miIn(d, o = {}) {
  const show = (c) => `<label class="f" data-show="${o.show ? o.show + "&" : ""}${c}"`;
  return numIn("Mortgage insurance (PMI)", "mi", d, { suf: "% / yr", step: "any", hint: o.hint, help: HELP.mi, after: miSeg }).replace('<label class="f"', show("miUnit!=usd")) +
    numIn("Mortgage insurance (PMI) / mo", "miUsd", d, { pre: "$", step: "any", hint: o.hint, help: HELP.mi, after: miSeg }).replace('<label class="f"', show("miUnit=usd")).replace('data-hint="miUsd"', 'data-hint="mi"');
}
/* With 20% or more down there's no mortgage insurance: its box says "None" instead of showing a rate that isn't used
   (David 2026-12-11: at 20% down the PMI box still showed 0.55%). The typed rate comes back if the down payment drops below 20%. */
function miNone(sec, none) {
  sec.querySelectorAll('input[data-k="mi"], input[data-k="miUsd"]').forEach((inp) => {
    const lab = inp.closest("label.f"); if (!lab) return;
    lab.classList.toggle("mi-none", !!none);
    if (none && !inp.dataset.miNone) { inp.dataset.miNone = "1"; inp.dataset.keep = inp.value; inp.value = ""; inp.placeholder = "None"; inp.disabled = true; }
    else if (!none && inp.dataset.miNone) { delete inp.dataset.miNone; inp.disabled = false; inp.value = inp.dataset.keep ?? inp.value; inp.placeholder = ""; }
  });
}
const perMo = (yr) => usd.format((+yr || 0) / 12) + "/mo";
const miHint = (loan, dp, d) => dp >= 0.2 ? "None with 20% or more down" : d.miUnit === "usd" ? `About ${pct(loan > 0 ? (+d.miUsd || 0) * 1200 / loan : 0, 2)} of the loan a year` : `About ${usd.format(loan * (+d.mi || 0) / 1200)}/mo on this loan`;
const growthHelp = (d) => `${HELP.growth} Right now it's set to ${pct(apprOf(d), 2)} a year.`;

// Starting taxes and insurance as a share of the price, so they follow the price until typed by hand
const followPct = (b) => { const price = b.price || 450000, tx = b.taxes ?? 3600, ins = b.insurance ?? 2480; return { taxPct: price > 0 ? tx / price : null, insPct: price > 0 ? ins / price : null }; };
const RATE_CHIPS = (k, from) => `<span class="chips edit-only">${[["-0.5", "0.5% lower"], ["0", "Same"], ["0.5", "0.5% higher"]].map(([a, t]) => `<button type="button" data-chip="${k}:${from}:${a}">${t}</button>`).join("")}</span>`;

/* ---------- Cost of waiting: purchase or refinance ---------- */
const COW = {
  label: "Cost of waiting", tag: "Cost of waiting",
  title: (d) => d.mode === "refi" ? "Refinance now, or wait for a lower rate?" : "What waiting to buy could cost",
  intro: (d) => d.mode === "refi"
    ? "Compares refinancing at today's rate with waiting for a lower one: what you give up while you wait, and how long the lower rate takes to make it back."
    : "If prices keep rising, waiting means paying more for the same home. This shows the higher price, payment and down payment, and the equity you'd build by buying now.",
  note: "Cost of waiting assumes home values grow at the rate shown each year and that property taxes grow with the home's value. Refinance figures compare principal and interest only and leave out closing costs, which you'd pay either way.",
  blank: (b) => ({ mode: "purchase", st: b.st || DEFAULT_STATE, apprSrc: DEFAULT_SRC, appr: 3,
    price: b.price || 450000, downPct: b.downPct ?? 5, rate: b.rate || 6.5, rateLater: +((b.rate || 6.5) - 0.5).toFixed(3), laterAuto: true, term: 30,
    taxes: b.taxes ?? 3600, insurance: b.insurance ?? 2480, hoa: b.hoa || 0, mi: b.mi ?? 0.55, months: 12, years: 5, ...followPct(b),
    curBal: 400000, curRate: 7.5, curYears: 28, newAmt: 400000, newTerm: 30, rateNow: b.rate || 6.25, rateHope: (b.rate || 6.25) - 0.5, wait: 12 }),
  mount(sec, d, changed) {
    const purchase = d.mode !== "refi";
    sec.innerHTML = `
      ${foldBar(purchase ? "Buying now vs later" : "Refinancing now vs later")}<div class="calc-head"><h2>${purchase ? "Buying now vs later" : "Refinancing now vs later"}</h2>
        <div class="seg staff-only" id="cowMode" role="group"><button type="button" data-m="purchase" aria-pressed="${purchase}">Purchase</button><button type="button" data-m="refi" aria-pressed="${!purchase}">Refinance</button></div></div>
      ${purchase ? FILL_NOTE : ""}<div class="panel fields calc-in" id="cowIn">${purchase ? `
        ${numIn("Home price today", "price", d, { pre: "$", step: 1000 })}
        ${numIn("Down payment", "downPct", d, { suf: "%", step: 0.5, hint: 1, help: HELP.down })}
        ${numIn("Rate today", "rate", d, { suf: "%", step: 0.125, help: HELP.rate })}
        ${numIn("Rate if you wait", "rateLater", d, { suf: "%", step: 0.125, help: HELP.rateLater, after: RATE_CHIPS("rateLater", "rate") })}
        ${termIn(d, [[30, "30 years"], [20, "20 years"], [15, "15 years"], ...TERM40])}
        ${numIn("Months you'd wait", "months", d, { step: 1 })}
        ${numIn("Property taxes / yr", "taxes", d, { pre: "$", step: 100, hint: 1, help: HELP.taxes })}
        ${numIn("Home insurance / yr", "insurance", d, { pre: "$", step: 100, hint: 1, help: HELP.insurance })}
        ${numIn("HOA dues / mo", "hoa", d, { pre: "$", step: 10, help: HELP.hoa })}
        ${miIn(d, { hint: 1 })}
        ${stateSel(d)}${apprIn(d)}` : `
        ${numIn("Current loan balance", "curBal", d, { pre: "$", step: 1000 })}
        ${numIn("Current rate", "curRate", d, { suf: "%", step: 0.125 })}
        ${numIn("Years left on it", "curYears", d, { step: 1 })}
        ${numIn("New loan amount", "newAmt", d, { pre: "$", step: 1000 })}
        ${termIn(d, [[30, "30 years"], [25, "25 years"], [20, "20 years"], [15, "15 years"], ...TERM40], "newTerm", "New term")}
        ${numIn("Rate available today", "rateNow", d, { suf: "%", step: 0.125 })}
        ${numIn("Rate you're hoping for", "rateHope", d, { suf: "%", step: 0.125 })}
        ${numIn("Months you'd wait for it", "wait", d, { step: 1 })}`}
      </div>
      <div class="results-head"><h2>${purchase ? `Waiting ${d.months} months` : `Waiting ${d.wait} months for ${pct(+d.rateHope || 0)}`}</h2>
        ${purchase ? `<div><span class="seg-label">Try waiting</span>${segIn("months", d, [6, 12, 24, 36], "mo")}</div>` : ""}</div>
      <div class="highlights" id="cowHl"></div>
      <div class="table-wrap"><table id="cowTable"></table></div>`;
    sec.querySelector("#cowMode").onclick = (e) => { const b = e.target.closest("[data-m]"); if (!b || b.dataset.m === d.mode) return; d.mode = b.dataset.m; COW.mount(sec, d, changed); changed(); };
    const compute = () => {
      const h2 = sec.querySelector(".results-head h2");
      if (d.mode === "refi") {
        h2.textContent = `Waiting ${d.wait} months for ${pct(+d.rateHope || 0)}`;
        const nio = ioYrs(d, "newTerm"), cur = pmt(d.curBal, d.curRate, d.curYears), now = payFirst(d.newAmt, d.rateNow, d.newTerm, nio), later = payFirst(d.newAmt, d.rateHope, d.newTerm, nio);
        const sNow = cur - now, sLater = cur - later, cost = Math.max(0, sNow) * d.wait, gain = sLater - sNow;
        const back = gain > 0 ? Math.ceil(cost / gain) : null;
        const moLater = `${d.wait} month${+d.wait === 1 ? "" : "s"}`, helps = sNow > 0;
        foldLine(sec, [`<b>${usd.format(+d.newAmt)}</b> new loan`, `${pct(+d.rateNow || 0)} today`, `hoping for ${pct(+d.rateHope || 0)}`]);
        sec.querySelector("#cowHl").innerHTML = (cardsOn()
          ? `<div class="hl rvb-hero own"><div class="k">Cost of waiting</div><div class="v">${helps ? `Waiting ${moLater} would cost <em>${usd.format(cost)}</em> in savings you could have now.` : `Refinancing at today's rate wouldn't lower your payment yet.`}</div><div class="s">${!helps ? "Waiting costs nothing here. A lower rate is what would make this work." : back === null ? "The rate you're hoping for doesn't save more than today's." : `At the lower rate, it would take ${back} month${back === 1 ? "" : "s"} after refinancing to make that back.`}</div></div>` +
            choicePair({ cls: "c2", win: helps, name: "Refinance now", sub: "Savings start right away", k: "Payment change", v: (sNow >= 0 ? "−" : "+") + usd.format(Math.abs(sNow)) + "/mo",
              why: helps ? `Every month you wait, ${usd.format(sNow)} stays with your current loan. If rates drop later, you can look at refinancing again, though that has closing costs too.` : "",
              rows: [[nio ? "Payment (interest only at first)" : "Principal &amp; interest", usd.format(now)], [`Saved in the first ${moLater}`, usd.format(cost)]] },
            { cls: "c1", name: `Wait ${moLater}`, sub: "If the lower rate shows up", k: "Payment change", v: (sLater >= 0 ? "−" : "+") + usd.format(Math.abs(sLater)) + "/mo",
              why: gain > 0 ? `${usd.format(gain)}/mo better than refinancing today, but only if rates fall as far as you're hoping. No one knows if they will.` : "",
              rows: [[nio ? "Payment (interest only at first)" : "Principal &amp; interest", usd.format(later)], [`Saved in the first ${moLater}`, "$0"]] })
          : hlBox("Cost of waiting", usd.format(cost), `${usd.format(Math.max(0, sNow))}/mo savings you'd skip for ${d.wait} months`)) +
          hlBox("Time to make it back", back === null ? "Never" : back < 12 ? back + " months" : `${Math.floor(back / 12)} yr ${back % 12 ? (back % 12) + " mo" : ""}`, back === null ? "the hoped-for rate doesn't save more than today's" : `after the refinance, at ${usd.format(gain)}/mo extra savings`) +
          hlBox("Save by refinancing now", usd.format(sNow * 12), "per year, starting now") +
          hlBox("If rates don't drop", usd.format(Math.max(0, sNow) * 12), "lost for each year you wait");
        const row = (l, a, b, c, cls = "") => `<tr class="${cls}"><td>${l}</td><td>${a}</td><td>${b}</td><td>${c}</td></tr>`;
        sec.querySelector("#cowTable").innerHTML = `<thead><tr><th></th><th>Current loan</th><th>Refinance now</th><th>Refinance in ${d.wait} months</th></tr></thead><tbody>
          ${row("Loan amount", usd.format(d.curBal), usd.format(d.newAmt), usd.format(d.newAmt))}
          ${row("Rate", pct(+d.curRate), pct(+d.rateNow), pct(+d.rateHope))}
          ${row("Term", d.curYears + " yrs left", d.newTerm + " yrs" + (nio ? `, first ${nio} interest-only` : ""), d.newTerm + " yrs" + (nio ? `, first ${nio} interest-only` : ""))}
          ${row(nio ? "Payment (interest only at first)" : "Principal &amp; interest", usd.format(cur), usd.format(now) + (nio ? ` <span class="est">then ${usd.format(payLater(d.newAmt, d.rateNow, d.newTerm, nio))}</span>` : ""), usd.format(later) + (nio ? ` <span class="est">then ${usd.format(payLater(d.newAmt, d.rateHope, d.newTerm, nio))}</span>` : ""), "strong")}
          ${row("Monthly savings", "–", usd.format(sNow), usd.format(sLater))}</tbody>`;
        return;
      }
      h2.textContent = `Waiting ${d.months} months`;
      const g = apprOf(d) / 100, m = +d.months || 0, dp = (+d.downPct || 0) / 100;
      const pLater = d.price * Math.pow(1 + g, m / 12);
      const side = (price, rate) => {
        const loan = price * (1 - dp), pi = payFirst(loan, rate, d.term, ioYrs(d)), mi = dp < 0.2 ? miMo(loan, d) : 0;
        const tx = d.taxes * price / d.price / 12, rest = tx + d.insurance / 12 + (+d.hoa || 0);
        return { price, loan, pi, mi, rest, down: price * dp, total: pi + mi + rest };
      };
      const a = side(+d.price, +d.rate), b = side(pLater, +d.rateLater);
      const paid = a.loan - balAfterIO(a.loan, d.rate, d.term, ioYrs(d), m), rise = pLater - d.price;
      const extra = b.total - a.total, gTxt = pct(apprOf(d), 2), mTxt = `${m} month${m === 1 ? "" : "s"}`, dpTxt = pct(+d.downPct, 2);
      setHints(sec, { downPct: usd.format(a.down) + " on this price", taxes: `${perMo(d.taxes)} · ${pct(d.price ? d.taxes / d.price * 100 : 0, 2)} of the price`,
        insurance: perMo(d.insurance), mi: miHint(a.loan, dp, d) }); miLoan.set(d, a.loan); miNone(sec, dp >= 0.2);
      const equityHelp = `Equity is the part of the home you own: its value minus what you still owe. Buying now, you'd build it two ways during the ${mTxt} you'd otherwise wait. The home's value would rise about ${usd.format(rise)} (${usd.format(+d.price)} → ${usd.format(pLater)} at ${gTxt} a year), and your payments would pay ${usd.format(paid)} off the loan. Wait, and you miss both.`;
      const gives = rise + paid, up = gives > 0;
      foldLine(sec, [`<b>${usd.format(+d.price)}</b> home`, `${dpTxt} down`, `${pct(+d.rate || 0)} today`, `${pct(+d.rateLater || 0)} if you wait`, `values ${gTxt} a year`]);
      sec.querySelector("#cowHl").innerHTML = (cardsOn()
        ? `<div class="hl rvb-hero own"><div class="k">Equity you'd give up${infoBtn("Equity you'd give up")}</div><div class="v">${up ? `Waiting ${mTxt} could cost you <em>${usd.format(gives)}</em> in equity.` : `With these numbers, waiting ${mTxt} wouldn't cost you equity.`}</div><div class="s">${rise >= 0 ? `${usd.format(rise)} of price growth + ${usd.format(paid)} of loan paid down` : `The price would be ${usd.format(-rise)} lower, and you'd have paid ${usd.format(paid)} off the loan`}</div>${helpBox(equityHelp)}</div>` +
          choicePair({ cls: "c2", win: up, name: "Buy now", sub: `A ${usd.format(a.price)} home`, k: `Equity gained in ${mTxt}`, v: (up ? "+" : "−") + usd.format(Math.abs(gives)), d: a.down > 0 ? `on top of your ${usd.format(a.down)} down payment` : "",
            why: up ? `The home's growth and the loan you pay down are yours from day one.${extra < 0 ? " If rates do drop, you can look at refinancing. That has closing costs, and no one knows where rates will go." : ""}` : "",
            rows: [["Down payment", usd.format(a.down)], ["Total monthly payment", usd.format(a.total)]] },
          { cls: "c1", name: `Wait ${mTxt}`, sub: `The same home at ${usd.format(b.price)}`, k: `Equity gained in ${mTxt}`, v: "$0", d: rise > 0 ? `and the home costs ${usd.format(rise)} more` : "",
            why: extra < 0 ? `Your payment would be ${usd.format(-extra)}/mo lower, but only if rates fall to what you entered.` : extra > 0 ? `Your payment would be ${usd.format(extra)}/mo higher${+d.rateLater < +d.rate ? ", even at the lower rate you entered" : ""}.` : "",
            rows: [["Down payment", usd.format(b.down)], ["Total monthly payment", usd.format(b.total)]] })
        : hlBox("Equity you'd give up", usd.format(rise + paid), `${usd.format(rise)} price growth + ${usd.format(paid)} loan paid down, by buying now`, "", equityHelp)) +
        hlBox("Payment change", (extra >= 0 ? "+" : "−") + usd.format(Math.abs(extra)) + "/mo", `${usd.format(a.total)} now vs ${usd.format(b.total)} later`, "",
          `Your whole monthly payment (principal, interest, mortgage insurance, taxes, insurance and HOA) if you buy now, compared with buying in ${mTxt}. It changes because the home would cost ${usd.format(rise)} more${+d.rateLater !== +d.rate ? ` and the rate would be ${pct(+d.rateLater)} instead of ${pct(+d.rate)}` : ""}.`) +
        // David 2026-12-11: "Extra paid over 3/5/7 yrs" next to "Waiting 12 months" was confusing; the buttons now pick how long
        // you'd wait, and this box is always the payment change over 5 years of owning (nothing to type in)
        (extra >= 0
          ? hlBox("Higher payments over 5 years", usd.format(extra * 60), `${usd.format(extra)}/mo more × 60 payments`, "",
              `Waiting ${mTxt}, each monthly payment would be about ${usd.format(extra)} higher than buying now${+d.rateLater !== +d.rate ? ", from the higher price and the rate you'd get then" : ", because the home would cost more"}. Over your first 5 years of payments, that adds up to ${usd.format(extra * 60)}. It comes from the Payment change box, so there's nothing to type in.`)
          : hlBox("Lower payments over 5 years", usd.format(-extra * 60), `${usd.format(-extra)}/mo less × 60 payments, only if you'd never refinance today's rate`, "",
              `With the lower rate you entered for later, each monthly payment would be about ${usd.format(-extra)} less than buying now, even at the higher price. Over your first 5 years of payments that's ${usd.format(-extra * 60)}. But that's only true if you'd keep today's higher rate. Buy now and you can refinance if rates do drop: you'd get a lower payment too, and keep the equity you'd build by buying now. Refinancing has closing costs, and no one knows where rates will go.`)) +
        hlBox("More cash for the down payment", "+" + usd.format(Math.max(0, b.down - a.down)), `${dpTxt} of a ${usd.format(pLater)} price later = ${usd.format(b.down)}, vs ${usd.format(a.down)} now. Same ${dpTxt}, higher price.`, "",
          `Your down payment is a share of the price (${dpTxt}). If prices rise ${gTxt} a year, a ${usd.format(+d.price)} home would cost about ${usd.format(pLater)} in ${mTxt}. ${dpTxt} of ${usd.format(pLater)} is ${usd.format(b.down)}, vs ${dpTxt} of ${usd.format(+d.price)} = ${usd.format(a.down)} today. That's ${usd.format(Math.max(0, b.down - a.down))} more to save.`);
      const row = (l, f, cls = "") => `<tr class="${cls}"><td>${l}</td><td>${f(a)}</td><td>${f(b)}</td></tr>`;
      sec.querySelector("#cowTable").innerHTML = `<thead><tr><th></th><th>Buy now</th><th>Buy in ${m} months</th></tr></thead><tbody>
        ${row("Home price", (s) => usd.format(s.price))}
        ${row("Down payment", (s) => usd.format(s.down))}
        ${row("Loan amount", (s) => usd.format(s.loan))}
        ${row("Rate", (s) => pct(s === a ? +d.rate : +d.rateLater))}
        ${row(ioYrs(d) ? `Interest only (first ${ioYrs(d)} years)` : "Principal &amp; interest", (s) => usd.format(s.pi) + (ioYrs(d) ? ` <span class="est">then ${usd.format(payLater(s.loan, s === a ? +d.rate : +d.rateLater, d.term, ioYrs(d)))}</span>` : ""))}
        ${row("Mortgage insurance", (s) => s.mi ? usd.format(s.mi) : "None")}
        ${row("Taxes, insurance, HOA", (s) => usd.format(s.rest))}
        ${row("Total monthly payment", (s) => usd.format(s.total), "strong")}
        <tr><td>Home value growth</td><td colspan="2">${apprLabel(d)}</td></tr></tbody>`;
    };
    wireCalc(sec, d, compute, changed);
  }
};

/* ---------- Rent vs buy ---------- */
const RVB = {
  label: "Rent vs buy", tag: "Rent vs buy",
  title: () => "Renting vs buying",
  intro: () => "Compares what you'd spend on rent with the real cost of owning: everything you pay, minus the equity you build as the loan is paid down and the home's value grows. It counts what it would cost to sell, too.",
  note: "Rent vs buy counts the down payment, closing costs, principal and interest, mortgage insurance, taxes, insurance, HOA and upkeep, minus home equity (estimated value less loan balance) after the cost to sell the home at the end of the years picked. Taxes, insurance and upkeep grow with the home's value. It leaves out tax deductions, and investment returns on cash not used for the down payment.",
  blank: (b) => ({ st: b.st || DEFAULT_STATE, apprSrc: DEFAULT_SRC, appr: 3, rent: b.rent || 2400, rentGrowth: 3,
    price: b.price || 450000, downPct: b.downPct ?? 5, rate: b.rate || 6.5, term: 30, taxes: b.taxes ?? 3600, insurance: b.insurance ?? 2480,
    hoa: b.hoa || 0, mi: b.mi ?? 0.55, closingPct: 3, maint: 1, sellPct: 6, years: 7, ...followPct(b) }),
  mount(sec, d, changed) {
    if (d.sellPct === undefined) d.sellPct = 6; // files saved before selling costs were counted (David 2026-12-21)
    sec.innerHTML = `
      ${foldBar("Rent and home")}<div class="calc-head"><h2>Rent and home</h2></div>
      ${FILL_NOTE}<div class="panel fields calc-in" id="rvbIn">
        ${numIn("Rent / mo", "rent", d, { pre: "$", step: 50 })}
        ${numIn("Rent increase / yr", "rentGrowth", d, { suf: "%", step: 0.5, hint: 1, help: HELP.rentGrowth })}
        ${numIn("Home price", "price", d, { pre: "$", step: 1000 })}
        ${numIn("Down payment", "downPct", d, { suf: "%", step: 0.5, hint: 1, help: HELP.down })}
        ${numIn("Interest rate", "rate", d, { suf: "%", step: 0.125, help: HELP.rate })}
        ${termIn(d, [[30, "30 years"], [20, "20 years"], [15, "15 years"], ...TERM40])}
        ${numIn("Property taxes / yr", "taxes", d, { pre: "$", step: 100, hint: 1, help: HELP.taxes })}
        ${numIn("Home insurance / yr", "insurance", d, { pre: "$", step: 100, hint: 1, help: HELP.insurance })}
        ${numIn("HOA dues / mo", "hoa", d, { pre: "$", step: 10, help: HELP.hoa })}
        ${miIn(d, { hint: 1 })}
        ${numIn("Closing costs", "closingPct", d, { suf: "% of price", step: 0.5, hint: 1, help: HELP.closing })}
        ${numIn("Upkeep / yr", "maint", d, { suf: "% of value", step: 0.25, hint: 1, help: HELP.upkeep })}
        ${numIn("Cost to sell later", "sellPct", d, { suf: "% of price", step: 0.5, hint: 1, help: HELP.sell })}
        ${stateSel(d)}${apprIn(d)}
      </div>
      <div class="results-head"><h2 id="rvbH">How they compare</h2><div><span class="seg-label">Stay in the home for<span class="yr-ph"> (years)</span></span><div class="seg rvb-seg" data-seg="years" role="group">${[1, 3, 5, 7, 10, 15, 30].map((v) => `<button type="button" data-v="${v}" aria-pressed="${+d.years === v}" aria-label="${v} ${v === 1 ? "year" : "years"}">${v}<span class="yr-u"> ${v === 1 ? "yr" : "yrs"}</span></button>`).join("")}</div></div></div>
      <div class="highlights" id="rvbHl"></div>
      <div class="table-wrap"><table id="rvbTable"></table></div>
      <div class="charts one"><div class="chart"><h3>Your real cost over time</h3><p id="rvbChartP"></p><div id="rvbChart"></div>
        <div class="legend"><span><i style="background:var(--s4)"></i>Renting: all rent paid so far</span><span><i style="background:var(--s2)"></i>Buying: all you've paid to own, minus what you'd keep if you sold</span></div></div></div>`;
    const compute = () => {
      const g = apprOf(d) / 100, dp = (+d.downPct || 0) / 100, loan = d.price * (1 - dp), n = d.term * 12, r = d.rate / 1200;
      const io = ioYrs(d), piIO = Math.round(loan * r * 100) / 100, piAm = pmtC(loan, d.rate, d.term - io), cash0 = d.price * dp + d.price * d.closingPct / 100;
      const rentCum = [0], sellR = Math.min(Math.max(+d.sellPct || 0, 0), 100) / 100, ownNet = [cash0 - d.price * dp + d.price * sellR], value = [d.price], bal = [loan], first = {};
      let R = 0, O = cash0, b = loan;
      for (let m = 1; m <= MONTHS; m++) {
        const yr = Math.floor((m - 1) / 12), grow = Math.pow(1 + g, yr);
        const rentM = d.rent * Math.pow(1 + d.rentGrowth / 100, yr);
        let interest = 0, p = 0, mi = 0; const pi = io && m <= io * 12 ? piIO : piAm;
        if (m <= n && b > 0.005) { interest = Math.round(b * r * 100) / 100; p = Math.min(pi - interest, b); if (dp < 0.2 && b / d.price > 0.78) mi = miMo(loan, d); b -= p; }
        const own = (m <= n ? pi : 0) + mi + (d.taxes / 12 + d.insurance / 12 + d.price * d.maint / 1200) * grow + (+d.hoa || 0);
        if (m === 1) Object.assign(first, { rent: rentM, own, pi, mi, rest: own - pi - mi });
        R += rentM; O += own;
        const v = d.price * Math.pow(1 + g, m / 12);
        rentCum.push(R); value.push(v); bal.push(b); ownNet.push(O - (v * (1 - sellR) - b));
      }
      const h = d.years * 12, diff = rentCum[h] - ownNet[h];
      let be = null; for (let m = 1; m <= MONTHS; m++) if (ownNet[m] < rentCum[m]) { be = m; break; }
      const beTxt = be === null ? "Not within 30 yrs" : (be >= 12 ? Math.floor(be / 12) + " yr " : "") + (be % 12 ? (be % 12) + " mo" : "");
      const Y = +d.years === 1 ? "1 year" : `${d.years} years`, eq = value[h] - bal[h], sellCost = value[h] * sellR, back = eq - sellCost, ownPaid = ownNet[h] + back, monthly = ownPaid - cash0;
      const rentTxt = `${usd.format(+d.rent)} a month${+d.rentGrowth ? `, going up ${pct(+d.rentGrowth, 2)} a year` : ""}`;
      setHints(sec, { rentGrowth: `Next year: ${usd.format(d.rent * (1 + d.rentGrowth / 100))}/mo`, downPct: usd.format(d.price * dp) + " on this price",
        taxes: `${perMo(d.taxes)} · ${pct(d.price ? d.taxes / d.price * 100 : 0, 2)} of the price`, insurance: perMo(d.insurance), mi: miHint(loan, dp, d),
        closingPct: `About ${usd.format(d.price * d.closingPct / 100)}`, maint: `About ${usd.format(d.price * d.maint / 1200)}/mo to start`, sellPct: `About ${usd.format(sellCost)} after ${Y}` }); miLoan.set(d, loan); miNone(sec, dp >= 0.2);
      sec.querySelector("#rvbH").textContent = `After ${Y}`;
      // Results (David 2026-12-12): lead with the equity gain, show spent vs. back as bars.
      // "Ahead" already nets out equity: real cost = all paid − (value − selling costs − loan).
      const down = d.price * dp, paidDown = loan - bal[h], growth = value[h] - d.price, gain = eq - down, extra = ownPaid - rentCum[h];
      // David 2026-12-12 (2nd/3rd round): simple year bubbles; the answer below says what owning builds (equity gain)
      // and when it pulls ahead of renting, never just "renting is cheaper".
      const leadAt = (y) => rentCum[y * 12] - ownNet[y * 12];
      const ownSeg = { cost: Math.max(ownNet[h], 0), dp: Math.max(Math.min(down, back), 0), gain: Math.max(back - down, 0) };
      const scale = Math.max(rentCum[h], ownSeg.cost + ownSeg.dp + ownSeg.gain, 1), w = (v) => (v / scale * 100).toFixed(1) + "%";
      const segTxt = (v, txt, min = 0.16) => (v / scale >= min ? txt : "");
      const rentIn = (y) => d.rent * Math.pow(1 + d.rentGrowth / 100, y - 1), rent10 = rentIn(10);
      const rentWins = diff < 0, lead10 = leadAt(10);
      // Selling costs count (David 2026-12-21): "ahead" is what you'd walk away with if you sold then. Within 1% of the price is "about even".
      const even = Math.abs(diff) < d.price * 0.01, by10 = h < 120 && lead10 > 0 ? usd.format(lead10) : "", afterSell = sellR ? ", even after paying to sell" : "";
      const head = gain > 0
        ? `Owning builds <em>${usd.format(gain)}</em> in equity gain over ${Y}. <br>` + (even ? `${sellR ? "If you sold then, you'd" : "You'd"} come out about even with renting.${by10 ? ` Stay 10 years and you're ${by10} ahead.` : ""}`
          : !rentWins ? `That puts you ${usd.format(diff)} ahead of renting${afterSell}.`
          : be !== null && be > h ? `It pulls ahead of renting at about ${beTxt}${afterSell}${by10 ? `, and is ${by10} ahead by 10 years` : ""}.`
          : `With these numbers, renting still costs ${usd.format(-diff)} less, even counting that equity.`)
        : (rentWins ? `Renting comes out <em>${usd.format(-diff)}</em> ahead, after counting your equity.` : `Buying comes out <em>${usd.format(diff)} ahead</em>.`);
      const sub = "";
      const backTxt = usd.format(Math.max(back, 0)), toYou = sellR ? "comes back to you if you sell" : "comes back to you as equity", paidSell = sellR ? `, after about ${usd.format(sellCost)} in selling costs` : "";
      const net = extra > 0
        ? (rentWins ? `Early on, closing costs and interest make owning cost more. Over ${Y}, owning takes ${usd.format(extra)} more out of pocket than renting and <b>${backTxt} ${toYou}</b>${paidSell}, so owning is ${usd.format(-diff)} behind for now. Stay longer and your equity keeps growing while your principal &amp; interest stays the same.`
          : `Owning takes ${usd.format(extra)} more out of pocket than renting over ${Y}. <b>${backTxt} ${toYou}</b>${paidSell}, so owning ends up ${usd.format(diff)} ahead.`)
        : `Owning costs ${usd.format(-extra)} less out of pocket than renting over ${Y}, and <b>${backTxt} ${toYou}</b>${paidSell}.`;
      foldLine(sec, [`<b>${usd.format(+d.rent)}</b> rent`, `<b>${usd.format(+d.price)}</b> home`, `${pct(+d.downPct || 0, 2)} down`, `${pct(+d.rate || 0)} rate`, `rent up ${pct(+d.rentGrowth || 0, 2)} a year`, `values ${pct(apprOf(d), 2)} a year`]);
      const miniVals = [d.rent, rentIn(3), rentIn(7), rent10, first.pi], miniMax = Math.max(...miniVals, 1);
      const firstPrin = io ? 0 : Math.round((first.pi - Math.round(loan * r * 100) / 100) * 100) / 100;
      sec.querySelector("#rvbHl").innerHTML =
        `<div class="hl rvb-hero ${rentWins ? "build" : "own"}"><div class="k">After ${Y}${infoBtn("After " + Y)}</div><div class="v">${head}</div>${sub ? `<div class="s">${sub}</div>` : ""}
          ${cardsOn() ? "" : `<div class="rvb-why"><div><span>Equity gain</span><b>+${usd.format(Math.max(gain, 0))}</b><small>loan paid down + value growth</small></div><div><span>Rent keeps rising</span><b>${usd.format(+d.rent)} → ${usd.format(rentIn(d.years + 1))}</b><small>rent after ${Y}</small></div><div><span>Your principal &amp; interest</span><b>${usd.format(io ? piAm : first.pi)}</b><small>${io ? `after ${io} interest-only years, then` : ""} stays the same${io ? "" : ` for ${d.term} years`}</small></div></div>`}
          ${helpBox(`Over ${Y}, renting costs ${usd.format(rentCum[h])} (all the rent you'd pay). Owning costs ${usd.format(ownPaid)} in total, but you'd have ${usd.format(eq)} of home equity${sellR ? `, or ${usd.format(back)} after about ${usd.format(sellCost)} (${pct(sellR * 100, 2)}) to sell` : ""}. Its real cost is ${usd.format(ownPaid)} − ${usd.format(back)} = ${usd.format(ownNet[h])}. The difference is ${usd.format(Math.abs(diff))} in favor of ${diff >= 0 ? "buying" : "renting"}. The table below shows each piece.`)}
          <div class="rvb-bars">
            <div class="rvb-bar"><div class="lab"><span>Renting</span><b>${usd.format(rentCum[h])} spent · $0 back</b></div>
              <div class="rvb-track"><span class="rv-rent" style="width:${w(rentCum[h])}">${segTxt(rentCum[h], "Rent paid " + usd.format(rentCum[h]))}</span></div></div>
            <div class="rvb-bar"><div class="lab"><span>Owning</span><b>${usd.format(ownPaid)} spent · ${backTxt} back${sellR ? " if you sell" : " as equity"}</b></div>
              <div class="rvb-track"><span class="rv-cost" style="width:${w(ownSeg.cost)}">${segTxt(ownSeg.cost, "Real cost " + usd.format(ownNet[h]))}</span><span class="rv-dp" style="width:${w(ownSeg.dp)}"></span><span class="rv-gain" style="width:${w(ownSeg.gain)}">${segTxt(ownSeg.gain, `<span class="rvb-long">${sellR ? "Gain after selling" : "Gain in equity"}&nbsp;</span><span class="rvb-short">Gain&nbsp;</span>${usd.format(ownSeg.gain)}`, 0.25)}</span></div>
              <div class="rvb-key"><span><i class="rv-cost"></i>Real cost ${usd.format(ownNet[h])}</span><span><i class="rv-dp"></i>Your down payment back ${usd.format(ownSeg.dp)}</span><span><i class="rv-gain"></i>${sellR ? "Gain after selling" : "Gain in equity"} ${usd.format(ownSeg.gain)}</span></div></div>
          </div>
          <div class="rvb-net">${net}</div></div>` +
        choicePair({ cls: "c2", win: gain > 0, name: "Owning", sub: `A ${usd.format(+d.price)} home`, k: `Equity you'd have after ${Y}`, v: (eq < 0 ? "−" : "") + usd.format(Math.abs(eq)), d: gain > 0 ? `${usd.format(gain)} more than you put down` : "",
          why: gain > 0 ? `Part of every payment comes back to you${growth > 0 ? ", and the home's growth is yours" : ""}. Your principal &amp; interest ${io ? `is ${usd.format(piAm)} after the ${io} interest-only years` : `stays ${usd.format(first.pi)} for ${d.term} years`}.` : "",
          rows: [["Per month today, everything", usd.format(first.own)], [`Spent over ${Y}`, usd.format(ownPaid)], [sellR ? "Comes back if you sell" : "Comes back as equity", backTxt]] },
        { cls: "c4", name: "Renting", sub: `${usd.format(+d.rent)} a month today`, k: `Equity you'd have after ${Y}`, v: "$0", d: "rent isn't paid back",
          why: +d.rentGrowth > 0 ? `Rent keeps rising: about ${usd.format(rentIn(+d.years + 1))} a month after ${Y}, at ${pct(+d.rentGrowth, 2)} a year.` : "",
          rows: [["Per month today", usd.format(first.rent)], [`Spent over ${Y}`, usd.format(rentCum[h])], ["Comes back to you", "$0"]] }) +
        hlBox("Where your equity comes from", usd.format(eq), `<ul class="rvb-eq"><li><span>Your down payment</span><span>${usd.format(down)}</span></li><li><span>Loan paid down</span><span>${usd.format(paidDown)}</span></li><li><span>Value ${growth >= 0 ? "growth" : "change"} (${pct(apprOf(d), 2)}/yr)</span><span>${growth < 0 ? "−" : ""}${usd.format(Math.abs(growth))}</span></li><li><b>Gain in equity</b><b>${gain < 0 ? "−" : ""}${usd.format(Math.abs(gain))}</b></li></ul>`, "",
          `Equity is what you'd own outright: the home's value minus what you still owe. The loan starts at ${usd.format(loan)} (the ${usd.format(+d.price)} price minus your ${pct(+d.downPct, 2)} down payment). After ${Y} of payments you'd still owe ${usd.format(bal[h])}. If the home's value grows ${pct(apprOf(d), 2)} a year, it would be worth about ${usd.format(value[h])}. The gain is your equity minus the down payment you put in. ${sellR ? `If you sold then, about ${usd.format(sellCost)} in selling costs would come out of this.` : ""}`) +
        hlBox("Rent vs your payment, 10 years", `${usd.format(+d.rent)} → ${usd.format(rent10)}`,
          `Rent in year 10${+d.rentGrowth ? ` at ${pct(+d.rentGrowth, 2)} a year` : ""}. ${io ? `Your principal &amp; interest is ${usd.format(first.pi)} for the first ${io} years, then ${usd.format(piAm)}, and doesn't follow rent.` : `Your principal &amp; interest stays ${usd.format(first.pi)} for all ${d.term} years.`} Taxes and insurance can still rise.
          <span class="rvb-mini" aria-hidden="true">${miniVals.map((v, i) => `<i${i === 4 ? ' class="p"' : ""} style="height:${Math.max(8, v / miniMax * 100).toFixed(0)}%"></i>`).join("")}</span><span class="rvb-mini-key">Rent today, year 3, 7, 10 · <span class="p">P&amp;I</span></span>`, "",
          `Rent usually goes up every year. With a fixed-rate loan, the principal and interest part of your payment never changes. You can change the yearly rent increase in the questions above.`) +
        hlBox("Monthly today", `${usd.format(first.own)} <span class="vs">vs ${usd.format(first.rent)}</span>`, firstPrin > 0 ? `${usd.format(firstPrin)} of the first payment pays down your loan: that's yours, not spent.` : "owning vs rent, first month", "",
          `Owning: ${usd.format(first.pi)} ${io ? `interest only for the first ${io} years (then ${usd.format(piAm)})` : "principal and interest"} + ${first.mi ? usd.format(first.mi) + " mortgage insurance + " : ""}${usd.format(first.rest)} taxes, insurance, HOA and upkeep. Renting: your rent of ${usd.format(first.rent)}. Part of each mortgage payment pays down the loan, which comes back to you as equity.`);
      const row = (l, a, b2, cls = "") => `<tr class="${cls}"><td>${l}</td><td>${a}</td><td>${b2}</td></tr>`;
      sec.querySelector("#rvbTable").innerHTML = `<thead><tr><th></th><th>Rent</th><th>Buy</th></tr></thead><tbody>
        <tr class="group"><td colspan="3">First month</td></tr>
        ${row("Rent", usd.format(first.rent), "–")}
        ${row(io ? `Interest only (first ${io} years)` : "Principal &amp; interest", "–", usd.format(first.pi))}
        ${row("Mortgage insurance", "–", first.mi ? usd.format(first.mi) : "None")}
        ${row("Taxes, insurance, HOA, upkeep", "–", usd.format(first.rest))}
        ${row("Total per month", usd.format(first.rent), usd.format(first.own), "strong")}
        <tr class="group"><td colspan="3">Over ${Y}</td></tr>
        ${row(`Rent paid <span class="est">${rentTxt}</span>`, usd.format(rentCum[h]), "–")}
        ${row(`Down payment and closing costs <span class="est">paid once, up front</span>`, "–", usd.format(cash0))}
        ${row(`Monthly costs <span class="est">payment, taxes, insurance, HOA, upkeep</span>`, "–", usd.format(monthly))}
        ${row("Total paid", usd.format(rentCum[h]), usd.format(ownPaid), "strong")}
        ${row(`Minus home equity you'd keep <span class="est">value ${usd.format(value[h])} − loan ${usd.format(bal[h])}</span>`, "–", "−" + usd.format(eq))}
        ${sellR ? row(`Plus the cost to sell <span class="est">${pct(sellR * 100, 2)} of the value then</span>`, "–", usd.format(sellCost)) : ""}
        ${row("Real cost", usd.format(rentCum[h]), usd.format(ownNet[h]), "strong")}
        <tr><td>Home value growth</td><td colspan="2">${apprLabel(d)}</td></tr></tbody>`;
      // Zoom the chart to the years that matter: the years picked, and the crossing point when it's close
      const span = [5, 10, 15, 30].find((y) => y * 12 >= Math.max(h, be !== null && be <= 360 ? be + 12 : 0)) || 30;
      sec.querySelector("#rvbChartP").textContent = be === null
        ? `Orange is the rent you'd pay. Teal is everything you'd pay to own, minus what you'd keep${sellR ? " if you sold" : ""}. The lower line costs less.`
        : `Orange is the rent you'd pay. Teal is everything you'd pay to own, minus what you'd keep${sellR ? " if you sold" : ""}. The lower line costs less. They cross at about ${beTxt}: after that, buying costs less.`;
      lineChart(sec.querySelector("#rvbChart"), [{ color: "--s4", values: rentCum }, { color: "--s2", values: ownNet }], h, span * 12);
    };
    wireCalc(sec, d, compute, changed);
  }
};

/* ---------- Affordability (math from the website calculator) with a rate ladder ---------- */
// Program rules: minimum down and how mortgage insurance applies (conventional MI drops at 80% LTV; FHA adds 1.75% upfront MIP and
// annual MIP from HUD's table; VA adds the funding fee for the down payment). fhaMip and vaFee live in workspace.html.
// Jumbo (David 2026-12-12): loans over the county's conforming limit, 10% down minimum (same as Cash to close), no mortgage insurance.
const AFF_PROGRAMS = { conv: { minDown: 0.03, miUntilLtv: 0.80, upfront: 0 }, fha: { minDown: 0.035, miUntilLtv: 0, upfront: 0.0175 }, va: { minDown: 0, miUntilLtv: -1, upfront: 0 },
  jumbo: { minDown: 0.10, miUntilLtv: -1, upfront: 0 },
  // Doctors, pilots and other professionals (David 2026-12-13: "we'd do 100%"): no down payment needed, usually no monthly MI,
  // loans up to $2 million (the chat's physician key points from our lender list)
  pro: { minDown: 0, miUntilLtv: -1, upfront: 0, maxLoan: 2000000 } };
function affSolve(d, rateOverride) {
  // FHA's MIP and VA's fee depend on the down payment share, which depends on the price: solve, then re-solve with the rate the price lands on
  if (d.program === "fha" || d.program === "va") {
    let r = affSolveAt(d, rateOverride, d.program === "fha" ? 0.55 : 0, d.program === "va" ? 0.0215 : 0.0175);
    for (let k = 0; k < 3; k++) {
      const dp = r.price > 0 ? r.down / r.price * 100 : 0;
      const mi = d.program === "fha" ? fhaMip(Math.max(0, r.price - r.down), r.price, d.term).rate : 0, up = d.program === "va" ? vaFee(dp) / 100 : 0.0175;
      if (mi === r.miRate && up === r.upfront) break;
      r = affSolveAt(d, rateOverride, mi, up);
    }
    return r;
  }
  // New website (d.miAuto): conventional PMI follows the down payment share (convPmi, good credit) until someone types their own
  if (d.program === "conv" && d.miAuto && d.miUnit !== "usd" && typeof convPmi === "function") {
    let mi = 0.55, r = affSolveAt(d, rateOverride, mi, 0);
    for (let k = 0; k < 4; k++) {
      const m = affPmi(r.price > 0 ? r.down / r.price * 100 : 0, +d.term || 30, +d.credit || 0);
      if (m === mi) break; mi = m; r = affSolveAt(d, rateOverride, mi, 0);
    }
    return r;
  }
  return affSolveAt(d, rateOverride, d.miUnit === "usd" ? 0 : +d.mi || 0, 0);
}
function affSolveAt(d, rateOverride, miPct, upfront) {
  const prog = { ...(AFF_PROGRAMS[d.program] || AFF_PROGRAMS.conv), upfront, minDown: affMinDown(d, d.program) };
  const rate = (rateOverride ?? d.rate) / 1200, n = Math.max(1, d.term) * 12;
  // insRate (new website): home insurance as a yearly % of the price, like the workspace (0.55%), instead of a flat $ a month
  const insR = d.insRate !== undefined && d.insRate !== "" && d.insRate !== null ? Math.max(0, +d.insRate || 0) / 100 : null;
  const dti = d.dti / 100, tax = d.taxRate / 100 + (insR || 0), ins = insR !== null ? 0 : +d.ins || 0, hoa = +d.hoa || 0, miRate = miPct / 100, down = +d.down || 0, debts = +d.debts || 0;
  const f = rate > 0 ? rate / (1 - Math.pow(1 + rate, -n)) : 1 / n;
  const budget = d.income / 12 * dti - debts - ins - hoa, miFix = d.program === "conv" && d.miUnit === "usd" ? Math.max(0, +d.miUsd || 0) : 0;
  const priceFor = (withMi) => { const k = f * (1 + prog.upfront) + (withMi ? miRate / 12 : 0); return (budget - (withMi ? miFix : 0) + down * k) / (k + tax / 12); };
  let price, hasMi = false;
  if (prog.miUntilLtv < 0) price = priceFor(false);
  else if (prog.miUntilLtv === 0) { price = priceFor(true); hasMi = true; }
  else { price = priceFor(false); if ((price - down) / price > prog.miUntilLtv) { price = priceFor(true); hasMi = true; } }
  // What holds the price down (new website's "What limits you right now"): income, cash (minimum down) or the loan limit
  const incomePrice = Math.max(0, price); let by = "income";
  if (prog.minDown > 0 && down < price * prog.minDown) { price = down / prog.minDown; by = "cash"; }
  // FHA can't lend past its loan limit (David 2026-12-13): the county's when we know it, else the highest Colorado county's
  const fhaLim = affFhaLim(d);
  if (d.program === "fha" && price - down > fhaLim) { price = fhaLim + down; by = "limit"; }
  // New website (d.capConf): conventional stops at the county's conforming limit; above it the loan is jumbo
  if (d.program === "conv" && d.capConf && price - down > affConfLim(d)) { price = affConfLim(d) + down; by = "limit"; }
  if (prog.maxLoan && price - down > prog.maxLoan) { price = prog.maxLoan + down; by = "limit"; }
  price = Math.max(0, price);
  const loan = Math.max(0, price - down) * (1 + prog.upfront);
  const pi = loan * f, tx = price * (tax - (insR || 0)) / 12, insM = insR !== null ? price * insR / 12 : ins, mi = hasMi ? (miFix || Math.max(0, price - down) * miRate / 12) : 0, total = pi + tx + insM + mi + hoa;
  return { price, by, incomePrice, loan, pi, tx, ins: insM, mi, hoa, total, down, miRate: miFix && price > down ? miFix * 1200 / (price - down) : miPct, upfront, dtiOut: d.income > 0 ? (total + debts) / (d.income / 12) : 0, cc: price * d.cc / 100, pp: price * d.pp / 100 };
}
// 2027 loan limits (one unit; figures live in workspace.html): over the conforming baseline a conventional loan is high balance
// or jumbo depending on the county; over the FHA floor, FHA depends on the county's limit
function affLimitNote(d, s) {
  if (typeof CLL_BASE === "undefined") return "";
  const base = Math.max(0, s.price - s.down);
  if (d.program === "conv" && base > CLL_BASE) return `<br>Over the ${usd.format(CLL_BASE)} conforming limit in most counties: high balance or jumbo, depending on the county`;
  if (d.program === "jumbo" && base > 0 && base <= CLL_BASE) return `<br>Loans up to ${usd.format(CLL_BASE)} are usually conventional, not jumbo (higher in high-cost counties)`;
  if (d.program === "pro" && base >= 2000000 - 1) return `<br>Professional loans go up to about ${usd.format(2000000)}`;
  if (d.program === "fha" && base >= FHA_TOP_CO - 1) return `<br>FHA loans top out at ${usd.format(FHA_TOP_CO)} in Colorado (Denver area ${usd.format(862500)}), so that's the limit here`;
  if (d.program === "fha" && base > FHA_FLOOR) return `<br>Over ${usd.format(FHA_FLOOR)}, FHA depends on the county's limit (up to ${usd.format(FHA_CEIL)})`;
  return "";
}
// The usual DTI limit per loan type comes from our program list (no names), through the public database function public_dti_limits()
// (David 2026-12-07). David 2026-12-12: "Homes up to" STARTS at that loan-policy maximum (what home shoppers want to see), not a
// comfortable 36%; it follows the loan program until someone types their own DTI (d.dtiAuto). Until the list answers, or if a loan
// type has no number yet, DTI_FALLBACK is used (jumbo: most prime jumbo guidelines top out around 45%).
let DTI_USUAL = null, dtiUsualP = null;
function loadDtiUsual() {
  if (!dtiUsualP) dtiUsualP = fetch("https://qrtyewmkarwtphcoqlko.supabase.co/rest/v1/rpc/public_dti_limits", { method: "POST",
    headers: { apikey: "sb_publishable_8lBhstmey8uIbNnJelcbqQ_H8WpOHKT", "Content-Type": "application/json" }, body: "{}" })
    .then((r) => r.ok ? r.json() : null).then((j) => { DTI_USUAL = j && typeof j === "object" ? j : {}; }).catch(() => { DTI_USUAL = {}; });
  return dtiUsualP;
}
const dtiNoMax = (program) => !!(DTI_USUAL && DTI_USUAL[program] && DTI_USUAL[program].no_max);
// Loan types for the Affordability calculator pick (David 2026-12-12/13). We don't know the county, so limits stay hopeful:
// conforming = the national baseline (CLL_BASE), FHA = the highest Colorado county limit (Boulder $885,500; Denver metro $862,500).
const FHA_TOP_CO = typeof FHA_CO === "object" ? Math.max(...Object.values(FHA_CO)) : 885500;
const confBase = () => typeof CLL_BASE === "number" ? CLL_BASE : 855400;
// With a county picked (new website, d.county = "Douglas County, CO"; older links hold a Colorado name alone): that county's
// limits. Conforming: the high-cost list (CLL_HIGH) or the state's baseline (CLL_STATEWIDE for AK/HI). FHA: our Colorado table
// (FHA_CO); in other high-cost counties FHA usually matches the conforming limit (capped at FHA's ceiling); elsewhere the FHA floor.
const countyKey = (n) => String(n || "").toLowerCase().replace(/\s+(county|parish|borough|census area|city and borough|municipality)$/, "").trim();
function affCounty(d) {
  const raw = String((d && d.county) || "").trim(); if (!raw) return null;
  const m = raw.match(/^(.+?),\s*([A-Za-z]{2})$/), st = m ? m[2].toUpperCase() : "CO", key = countyKey(m ? m[1] : raw);
  const list = (typeof CLL_HIGH === "object" && CLL_HIGH[st]) || {}, hiName = Object.keys(list).find((c) => countyKey(c) === key);
  const known = typeof AFF_COUNTIES === "object" && AFF_COUNTIES ? (AFF_COUNTIES[st] || []).some((c) => countyKey(c) === key) : true;
  if (!known && !hiName) return null; // not a county we know: use the "not sure" limits
  const base = typeof CLL_STATEWIDE === "object" && CLL_STATEWIDE[st] ? CLL_STATEWIDE[st][0] : confBase();
  const fhaCo = st === "CO" && typeof FHA_CO === "object" ? Object.keys(FHA_CO).find((c) => countyKey(c) === key) : null;
  return { st, hi: hiName ? list[hiName][0] : base !== confBase() ? base : null, conf: hiName ? list[hiName][0] : base, fhaCo: fhaCo ? FHA_CO[fhaCo] : null };
}
// Rough credit score (new website, David 2026-12-13): 0 = not sure (good-credit estimate). Usual minimum score per loan type
// from our lender list: conventional 620, FHA 580 (3.5% down), professional 680, jumbo 680 (most prime jumbo; a few from 660).
const AFF_MIN_SCORE = { conv: 620, fha: 500, va: 0, pro: 680, jumbo: 680 };
// FHA: 3.5% down from 580, 10% down from 500 to 579 (HUD)
function affMinDown(d, program) { const m = (AFF_PROGRAMS[program] || AFF_PROGRAMS.conv).minDown; return program === "fha" && +d.credit > 0 && +d.credit < 580 ? 0.10 : m; }
const affOk = (d, program) => !(+d.credit > 0 && +d.credit < (AFF_MIN_SCORE[program] || 0));
// Conventional PMI by credit range (borrower-paid monthly, % of the loan a year; estimates in line with MI companies' rate cards).
// 740+ and "not sure" keep the good-credit estimate (convPmi).
function affPmi(downPct, termYrs, credit) {
  if (downPct >= 20) return 0;
  const band = downPct < 5 ? 0 : downPct < 10 ? 1 : downPct < 15 ? 2 : 3;
  if (credit >= 680 && credit < 740) return [0.90, 0.75, 0.55, 0.35][band] * (termYrs <= 15 ? 0.6 : 1);
  if (credit > 0 && credit < 680) return [1.30, 1.10, 0.85, 0.50][band] * (termYrs <= 15 ? 0.6 : 1);
  return convPmi(downPct, termYrs);
}
let AFF_COUNTIES = null; // filled from counties.json on the new website (calcs-site.js)
function affConfLim(d) { const c = affCounty(d); return c ? c.conf : confBase(); }
function affFhaLim(d) {
  const c = affCounty(d); if (!c) return FHA_TOP_CO;
  const ceil = typeof FHA_CEIL === "number" ? FHA_CEIL : 1283100, floor = typeof FHA_FLOOR === "number" ? FHA_FLOOR : 556010;
  return Math.min(ceil, c.fhaCo || c.hi || floor);
}
// Each loan type at its own rate (new website: each one's own estimate while the rate is our estimate; see calcs-site.js)
let affRate = () => undefined;
const affAt = (d, program) => affSolve({ ...d, program, miUnit: program === d.program ? d.miUnit : "pct", dti: d.dtiAuto ? usualDti(program) : d.dti }, affRate(d, program));
// Jumbo really applies only when its own result is a jumbo loan (over the conforming baseline). With little cash its 10% minimum
// down can cap the price below that (David's test: $25,000 down -> "$250,000" jumbo), and then it's not a jumbo at all.
const jumboWorks = (d) => { const j = affAt(d, "jumbo"); return j.price - j.down > affConfLim(d); };
// The highest price each loan type can really reach, for picking one: FHA and conventional stop at their loan limits
function bestProgram(d) {
  const f = affAt(d, "fha"), c = affAt(d, "conv");
  const opts = [["fha", f.price]];
  if (affOk(d, "conv")) opts.push(["conv", Math.min(c.price, affConfLim(d) + c.down)]);
  if (affOk(d, "jumbo") && jumboWorks(d)) opts.push(["jumbo", affAt(d, "jumbo").price]);
  // New website: VA and the professional loan join when they answered yes
  if (+d.mil === 1) opts.push(["va", affAt(d, "va").price]);
  if (+d.pro === 1 && affOk(d, "pro")) opts.push(["pro", affAt(d, "pro").price]);
  // With good credit a loan officer puts a buyer in conventional, not FHA (David 2026-12-13): 740+ with any down payment
  // conventional allows, or 680-739 with at least 5% down. FHA still shows beside it as the option that can reach higher.
  if (+d.credit >= 680 && affOk(d, "conv") && opts.some((o) => o[0] === "conv")) {
    const top = opts.reduce((a, b) => (b[1] > a[1] + 1 ? b : a))[0];
    if (top === "fha" && (+d.credit >= 740 || (c.price > 0 && c.down / c.price >= 0.05 - 1e-9))) return "conv";
  }
  return opts.reduce((a, b) => (b[1] > a[1] + 1 ? b : a))[0];
}
function affSetProgram(sec, d, want) {
  d.program = want;
  const sel = sec.querySelector('select[data-k="program"]'); if (sel) sel.value = want;
  sec.querySelectorAll("[data-show]").forEach((el) => { // same rule as wireCalc's sync
    el.hidden = !el.dataset.show.split("&").every((c) => { if (!c.includes("=")) return String(d.apprSrc) === c;
      const not = c.includes("!="), [k, v] = c.split(not ? "!=" : "="); return not ? String(d[k]) !== v : String(d[k]) === v; });
  });
}
// Runs before each result: picks the loan type while it's still our starting choice (d.progAuto), moves off a Jumbo that cash
// keeps below the jumbo range (with a note saying why), and offers Jumbo in the list only when it works. Safari ignores hidden
// options, so the Jumbo option is added and removed.
function affProgram(sec, d) {
  d._progNote = "";
  if (d.progAuto) { const want = bestProgram(d); if (want !== d.program) affSetProgram(sec, d, want); }
  else if (d.program === "jumbo" && !jumboWorks(d)) {
    const want = bestProgram(d); affSetProgram(sec, d, want);
    d._progNote = `Jumbo needs at least 10% down, so with ${usd.format(+d.down || 0)} the price would stay below the jumbo range. ${want === "fha" ? "FHA" : "Conventional"} lets you shop higher, so we switched to it. Doctors, pilots and other professionals can choose that loan type for up to 100% financing.`;
  }
  const sel = sec.querySelector('select[data-k="program"]'); if (!sel) return;
  const show = d.program === "jumbo" || jumboWorks(d), opt = sel.querySelector('option[value="jumbo"]');
  if (show && !opt) sel.insertAdjacentHTML("beforeend", '<option value="jumbo">Jumbo</option>');
  else if (!show && opt) opt.remove();
  if (sel.value !== d.program) sel.value = d.program;
}
const DTI_FALLBACK = { conv: 50, fha: 57, va: 50, jumbo: 45, pro: 50 };
function usualDti(program) {
  const v = Number(DTI_USUAL && DTI_USUAL[program] && DTI_USUAL[program].usual);
  return isFinite(v) && v >= 36 && v <= 57 ? v : DTI_FALLBACK[program] || 45;
}
const AFF = {
  label: "Affordability", tag: "Affordability",
  title: () => "How much home you may qualify for",
  intro: () => "Starts from income, monthly debts and the cash you have for a down payment, and works out the price that keeps your total debt payments at the target share of income.",
  note: "Affordability starts with FHA at the most debt-to-income the loan type usually allows under loan guidelines (you can choose another loan type or type a lower target). Conventional mortgage insurance is an estimate and applies above 80% loan-to-value; FHA adds a 1.75% upfront premium to the loan and annual MIP from HUD's current table; VA adds the funding fee for first use (2.15% with less than 5% down, 1.5% with 5% or more, 1.25% with 10% or more) to the loan. Jumbo assumes at least 10% down and no mortgage insurance. Doctor, pilot or professional assumes up to 100% financing, no monthly mortgage insurance and loans up to $2 million. Closing costs and prepaids are estimated as a percent of price.",
  blank: (b) => ({ income: 95000, debts: 500, down: b.price ? Math.round(b.price * (b.downPct ?? 5) / 100) : 25000, program: "fha", rate: b.rate || 6.5, term: 30,
    dti: usualDti("fha"), dtiAuto: true, progAuto: true, taxRate: b.price && b.taxes ? +(b.taxes / b.price * 100).toFixed(2) : 0.8, ins: b.insurance ? Math.round(b.insurance / 12) : 205, hoa: b.hoa || 0, mi: b.mi ?? 0.55, cc: 3, pp: 1.5, realtor: "" }),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>Income and savings</h2></div>
      ${FILL_NOTE}<div class="panel fields calc-in" id="affIn">
        ${numIn("Annual income (before taxes)", "income", d, { pre: "$", step: 1000 })}
        ${numIn("Monthly debt payments", "debts", d, { pre: "$", step: 25 })}
        ${numIn("Cash for down payment", "down", d, { pre: "$", step: 1000 })}
        ${selIn("Loan program", "program", d, [["fha", "FHA"], ["conv", "Conventional"], ["va", "VA"], ["pro", "Doctor, pilot or professional"], ["jumbo", "Jumbo"]], "We start with the loan type that shows the highest price you could shop for. Conventional can cost less each month with strong credit or more down. VA is for veterans and service members. Doctors, pilots and some other professionals can borrow up to 100% of the price with usually no monthly mortgage insurance. Jumbo appears when your cash and income reach above the usual county loan limit.")}
        ${numIn("Interest rate", "rate", d, { suf: "%", step: 0.125, help: HELP.rate })}
        ${selIn("Term", "term", d, [[30, "30 years"], [20, "20 years"], [15, "15 years"]])}
        ${numIn("Target debt-to-income", "dti", d, { suf: "%", step: 1, help: "Debt-to-income is your monthly debt payments, including the new house payment, as a share of your monthly income before taxes. We start at the most this loan type usually allows, so you see the full price range you could shop in. Type a lower number to see a smaller monthly budget." })}
        ${numIn("Property tax rate", "taxRate", d, { suf: "% / yr", step: 0.05, help: "Property taxes are set by the county and paid every year, usually as part of your monthly mortgage payment. We start at 0.80% of the price a year." })}
        ${numIn("Home insurance / mo", "ins", d, { pre: "$", step: 10, help: "Homeowners insurance pays to repair or rebuild after damage like fire, hail or wind, and lenders require it. An insurance agent can quote the real cost." })}
        ${numIn("HOA dues / mo", "hoa", d, { pre: "$", step: 10, help: HELP.hoa })}
        ${miIn(d, { show: "program=conv" })}
        ${numIn("Closing costs", "cc", d, { suf: "% of price", step: 0.25, help: "One-time fees to get the loan and buy the home: lender and appraisal fees, title insurance and recording. Prepaids are in the next box. Sometimes the seller pays part of these." })}
        ${numIn("Prepaids &amp; escrows", "pp", d, { suf: "% of price", step: 0.25, help: "Money paid at closing to start your escrow account: the first year of homeowners insurance, a few months of property taxes and insurance held for future bills, and interest until your first payment." })}
        <label class="f wide staff-only">Realtor partner shown on this tab (optional)<input type="text" data-k="realtor" value="${esc(d.realtor)}" placeholder="e.g. Jane Doe, Modern Real Estate"></label>
      </div>
      <div class="results-head"><h2>The most you may qualify for</h2></div>
      <div class="highlights" id="affHl"></div>
      <div class="charts"><div class="chart"><h3>Monthly payment</h3><div id="affPay"></div></div>
        <div class="chart"><h3>Cash to close</h3><div id="affCash"></div></div></div>
      <div class="results-head"><h2>How the rate changes your price range</h2></div>
      <div class="table-wrap ladder-wide"><table id="affLadder"></table></div>
      <div class="table-wrap ladder-ph"><table id="affLadderPh"></table></div>
      <div class="cobrand-row" id="affCo"></div>`;
    const compute = () => {
      affProgram(sec, d);
      const lim = usualDti(d.program), progName = { conv: "conventional", fha: "FHA", va: "VA", jumbo: "jumbo", pro: "professional" }[d.program] || "conventional", noMax = dtiNoMax(d.program);
      // Starts at the loan type's usual maximum and follows the program until someone types their own DTI
      if (d.dtiAuto && +d.dti !== lim) { d.dti = lim; const box = sec.querySelector('input[data-k="dti"]'); if (box) box.value = lim; }
      const s = affSolve(d); miLoan.set(d, Math.max(0, s.price - s.down));
      miNone(sec, d.program === "conv" && s.price > 0 && s.down / s.price >= 0.2 - 1e-9 && !s.mi);
      const over = +d.dti > lim + 1e-9, dtiTxt = over ? (noMax ? "Above the usual range" : "Above the usual limit") : Math.abs(+d.dti - lim) < 1e-9 ? `Max for most ${progName} loans` : `Within ${progName} limits`;
      sec.querySelector("#affHl").innerHTML =
        hlBox("Homes up to", usd.format(s.price), `<span class="pill ${over ? "warn" : ""}">${dtiTxt}</span> at ${pct(+d.dti, 1)} debt-to-income${d._progNote ? `<br>${d._progNote}` : ""}${noMax ? `<br>${progName} has no set maximum: approval depends on the whole application, and up to about ${lim}% is common` : over ? `<br>Most ${progName} loans allow up to about ${lim}%` : ""}`, "good") +
        hlBox("Total monthly payment", usd.format(s.total), `at ${pct(+d.rate)}`) +
        hlBox("Estimated cash to close", usd.format(s.down + s.cc + s.pp), "down payment, closing costs, prepaids") +
        hlBox("Loan amount", usd.format(s.loan), (s.price ? pct(s.down / s.price * 100, 1) + " down" : "") + (s.upfront ? `, includes ${usd.format(s.loan - Math.max(0, s.price - s.down))} ${d.program === "va" ? "VA funding fee" : "FHA upfront MIP"}` : "") + affLimitNote(d, s));
      const rows = (list) => `<div class="rows">${list.map(([k, v, cls]) => `<div class="row ${cls || ""}"><span>${k}</span><span>${v}</span></div>`).join("")}</div>`;
      sec.querySelector("#affPay").innerHTML = rows([["Principal &amp; interest", usd.format(s.pi)], ["Property taxes", usd.format(s.tx)], ["Home insurance", usd.format(s.ins)], [d.program === "fha" ? `FHA MIP (${pct(s.miRate, 2)} / yr)` : "Mortgage insurance", d.program === "va" ? "None (VA)" : d.program === "jumbo" ? "None (jumbo)" : d.program === "pro" ? "Usually none" : usd.format(s.mi)], ["HOA dues", usd.format(s.hoa)], ["Total", usd.format(s.total), "total"], ["Debt-to-income with this home", pct(s.dtiOut * 100, 1)]]);
      sec.querySelector("#affCash").innerHTML = rows([["Down payment", usd.format(s.down)], ["Closing costs", usd.format(s.cc)], ["Prepaids &amp; escrows", usd.format(s.pp)], ["Estimated cash to close", usd.format(s.down + s.cc + s.pp), "total"]]);
      const base = +d.rate, steps = [-1, -0.5, 0, 0.5, 1].map((x) => +(base + x).toFixed(3)).filter((x) => x > 0);
      const lad = steps.map((r) => ({ r, s: affSolve(d, r) })), sameLoanPay = (r) => s.loan * (r > 0 ? (r / 1200) / (1 - Math.pow(1 + r / 1200, -d.term * 12)) : 1 / (d.term * 12));
      sec.querySelector("#affLadder").innerHTML = `<thead><tr><th>Rate</th>${lad.map((x) => `<th${x.r === base ? ' class="best"' : ""}>${pct(x.r)}</th>`).join("")}</tr></thead><tbody>
        <tr><td>Homes up to</td>${lad.map((x) => `<td class="${x.r === base ? "best" : ""}">${usd.format(x.s.price)}</td>`).join("")}</tr>
        <tr><td>Change vs ${pct(base)}</td>${lad.map((x) => `<td>${x.r === base ? "–" : (x.s.price >= s.price ? "+" : "−") + usd.format(Math.abs(x.s.price - s.price))}</td>`).join("")}</tr>
        <tr><td>P&amp;I on a ${usd.format(s.loan)} loan</td>${lad.map((x) => `<td>${usd.format(sameLoanPay(x.r))}</td>`).join("")}</tr></tbody>`;
      // Phones (David 2026-12-11: five rate columns were cut off): the same figures with one row per rate
      sec.querySelector("#affLadderPh").innerHTML = `<thead><tr><th>Rate</th><th>Homes up to</th><th>P&amp;I on a ${usd.format(s.loan)} loan</th></tr></thead><tbody>
        ${lad.map((x) => `<tr class="${x.r === base ? "best" : ""}"><td>${pct(x.r)}</td><td>${usd.format(x.s.price)}<span class="est">${x.r === base ? "your rate" : (x.s.price >= s.price ? "+" : "−") + usd.format(Math.abs(x.s.price - s.price))}</span></td><td>${usd.format(sameLoanPay(x.r))}</td></tr>`).join("")}</tbody>`;
      sec.querySelector("#affCo").innerHTML = d.realtor ? `<span class="sample">Prepared with</span> <b>${esc(d.realtor)}</b>` : "";
    };
    wireCalc(sec, d, compute, changed);
    if (!DTI_USUAL) loadDtiUsual().then(() => { if (sec.isConnected) compute(); });
  }
};

/* ---------- Debt consolidation (refinance) with blended rate ---------- */
// Months and total interest to pay off `bal` at `ratePct` with a fixed monthly payment
function payoff(bal, ratePct, pay) {
  const r = ratePct / 1200; let b = bal, m = 0, int = 0;
  if (pay <= b * r) return { months: Infinity, interest: Infinity };
  while (b > 0.005 && m < 1200) { const i = b * r; int += i; b -= Math.min(pay - i, b); m++; }
  return { months: m, interest: int };
}
const yrsMo = (m) => !isFinite(m) ? "Never at this payment" : (m >= 12 ? Math.floor(m / 12) + " yr " : "") + (m % 12 ? (m % 12) + " mo" : "");
// Interest left on a debt at a fixed monthly payment; null when the payment doesn't cover the interest
function debtInterest(bal, rate, pay) {
  const r = rate / 1200; let b = bal, t = 0;
  if (pay <= b * r + 0.005) return null;
  for (let m = 0; b > 0.005 && m < 1200; m++) { const i = b * r; t += i; b -= Math.min(pay - i, b); }
  return t;
}
const DEBT = {
  label: "Debt consolidation", tag: "Debt consolidation",
  title: () => "Rolling debts into your mortgage",
  intro: () => "Shows what you pay each month today on your mortgage and the debts you'd pay off, what you'd pay after refinancing, and how the money you free up could pay the home off sooner or grow.",
  note: "Debt consolidation compares principal and interest plus the monthly payments on the debts being paid off. Taxes and insurance stay the same either way and are left out. Closing costs are added to the new loan. Payoff times use the rates and payments shown. Rolling short-term debt into a 30-year loan can cost more interest overall unless the savings go back toward the loan; the lifetime interest box compares the two, using today's payments on the mortgage and debts.",
  blank: (b) => ({ income: 0, value: b.price ? Math.round(b.price * 1.1) : 500000, mBal: 320000, mRate: 7.25, mYears: 27,
    rate: b.rate || 6.5, term: 30, cc: 6000, investRate: 6, years: 10, mode: "payoff",
    debts: [{ name: "Credit card", kind: "revolving", bal: 18000, rate: 24.9, pay: 540, payoff: true },
            { name: "Car loan", kind: "installment", bal: 22000, rate: 8.9, pay: 520, payoff: true },
            { name: "Personal loan", kind: "installment", bal: 9000, rate: 13.5, pay: 310, payoff: true }] }),
  mount(sec, d, changed) {
    const debtRows = () => d.debts.map((x, i) => `<tr>
        <td class="dn" data-label="Debt"><input type="text" data-list="debts" data-row="${i}" data-k="name" value="${esc(x.name)}" aria-label="Debt name"></td>
        <td data-label="Type"><select data-list="debts" data-row="${i}" data-k="kind" aria-label="Type">${[["revolving", "Card / revolving"], ["installment", "Installment"], ["other", "Other"]].map(([v, t]) => `<option value="${v}"${x.kind === v ? " selected" : ""}>${t}</option>`).join("")}</select></td>
        <td data-label="Balance"><div class="affix pre"><span>$</span><input type="number" min="0" step="100" data-list="debts" data-row="${i}" data-k="bal" value="${esc(x.bal)}" aria-label="Balance"></div></td>
        <td data-label="Rate"><div class="affix"><span>%</span><input type="number" min="0" step="0.25" data-list="debts" data-row="${i}" data-k="rate" value="${esc(x.rate)}" aria-label="Rate"></div></td>
        <td data-label="Payment / mo"><div class="affix pre"><span>$</span><input type="number" min="0" step="10" data-list="debts" data-row="${i}" data-k="pay" value="${esc(x.pay)}" aria-label="Monthly payment"></div></td>
        <td class="c po" data-label="Pay off"><input type="checkbox" data-list="debts" data-row="${i}" data-k="payoff"${x.payoff ? " checked" : ""} aria-label="Pay off with the refinance"></td>
        <td class="dx"><button class="icon-btn" type="button" data-act="del" data-i="${i}" aria-label="Remove debt">×</button></td></tr>`).join("");
    sec.innerHTML = `
      <div class="calc-head"><h2>Debts</h2></div>
      <div class="panel calc-in" id="debtIn">
        <div class="table-wrap"><table class="debts" id="debtList"><thead><tr><th>Debt</th><th>Type</th><th>Balance</th><th>Rate</th><th>Payment / mo</th><th class="c">Pay off</th><th></th></tr></thead>
          <tbody>${debtRows()}</tbody></table></div>
        <div class="actions"><button class="btn" type="button" data-act="add">+ Add a debt</button></div>
      </div>
      <div class="calc-head"><h2>Mortgage and new loan</h2></div>
      <div class="panel fields calc-in" id="debtLoan">
        ${numIn("Home value", "value", d, { pre: "$", step: 1000 })}
        ${numIn("Current mortgage balance", "mBal", d, { pre: "$", step: 1000 })}
        ${numIn("Current rate", "mRate", d, { suf: "%", step: 0.125 })}
        ${numIn("Years left on it", "mYears", d, { step: 1 })}
        ${numIn("New rate", "rate", d, { suf: "%", step: 0.125 })}
        ${termIn(d, [[30, "30 years"], [25, "25 years"], [20, "20 years"], [15, "15 years"], ...TERM40], "term", "New term")}
        ${numIn("Closing costs (added to loan)", "cc", d, { pre: "$", step: 100 })}
        ${numIn("Monthly income (optional)", "income", d, { pre: "$", step: 100 })}
      </div>
      <div class="results-head"><h2>Before and after</h2></div>
      <div class="highlights" id="debtHl"></div>
      <div class="table-wrap"><table id="debtTable"></table></div>
      <div class="results-head"><h2>Put the savings to work</h2>
        <div class="seg" id="debtMode" role="group"><button type="button" data-m="payoff">Pay the home off sooner</button><button type="button" data-m="invest">Invest it</button></div></div>
      <div class="highlights" id="debtWork"></div>
      <div class="panel fields calc-in" id="debtInvest" data-show="mode=invest">
        ${numIn("Assumed return / yr", "investRate", d, { suf: "%", step: 0.5 })}
        <div class="f"><span class="lab">Over</span>${segIn("years", d, [5, 10, 15, 20], "yrs")}</div>
      </div>`;
    sec.querySelector("#debtIn").onclick = (e) => {
      const a = e.target.closest("[data-act]"); if (!a) return;
      if (a.dataset.act === "add") d.debts.push({ name: "New debt", kind: "revolving", bal: 0, rate: 0, pay: 0, payoff: true });
      else d.debts.splice(+a.dataset.i, 1);
      DEBT.mount(sec, d, changed); changed();
    };
    sec.querySelector("#debtMode").onclick = (e) => { const b = e.target.closest("[data-m]"); if (!b) return; d.mode = b.dataset.m; sync2(); compute(); changed(); };
    const sync2 = () => { [...sec.querySelector("#debtMode").children].forEach((b) => b.setAttribute("aria-pressed", b.dataset.m === d.mode)); };
    const compute = () => {
      sync2();
      const paid = d.debts.filter((x) => x.payoff), kept = d.debts.filter((x) => !x.payoff);
      const sum = (l, f) => l.reduce((a, x) => a + (+f(x) || 0), 0);
      const debtBal = sum(paid, (x) => x.bal), debtPay = sum(paid, (x) => x.pay);
      const allBal = sum(d.debts, (x) => x.bal);
      const blendDebts = allBal ? sum(d.debts, (x) => x.bal * x.rate) / allBal : 0;
      const blendAll = (allBal + d.mBal) ? (sum(d.debts, (x) => x.bal * x.rate) + d.mBal * d.mRate) / (allBal + d.mBal) : 0;
      const mPI = pmt(d.mBal, d.mRate, d.mYears), loan = d.mBal + debtBal + (+d.cc || 0), io = ioYrs(d), newPI = payFirst(loan, d.rate, d.term, io);
      const before = mPI + debtPay, save = before - newPI, ltv = d.value ? loan / d.value * 100 : 0;
      const keptPay = sum(kept, (x) => x.pay);
      const dtiB = d.income ? (before + keptPay) / d.income * 100 : null, dtiA = d.income ? (newPI + keptPay) / d.income * 100 : null;
      // Lifetime interest (David 2026-12-21): the honest other half of the monthly savings, and how paying today's amount turns it around
      const owe = paid.filter((x) => +x.bal > 0).map((x) => ({ x, i: debtInterest(+x.bal, +x.rate || 0, +x.pay || 0) })), stuck = owe.find((o) => o.i === null);
      const newInt = schedIO(loan, d.rate, d.term, io).interest, same = save > 0.5 ? schedIO(loan, d.rate, d.term, io, before) : null;
      const nowInt = stuck ? null : schedIO(+d.mBal || 0, d.mRate, d.mYears, 0).interest + owe.reduce((a, o) => a + o.i, 0), more = nowInt === null ? 0 : newInt - nowInt;
      const keepUp = same ? ` Keep paying today's ${usd.format(before)} a month and it's ${usd.format(same.interest)}, paid off in ${yrsMo(same.months)}.` : "";
      const lifeBox = nowInt === null ? hlBox("Interest over the whole loan", usd.format(newInt), `${esc(stuck.x.name || "One debt")} never gets paid off at today's payment, so there's no total to compare.${keepUp}`)
        : hlBox("Interest over the whole loan", `${usd.format(Math.abs(more))} ${more >= 0 ? "more" : "less"}`, `${usd.format(nowInt)} left to pay today vs ${usd.format(newInt)} after.${keepUp}`, more < 0 ? "good" : "");
      sec.querySelector("#debtHl").innerHTML =
        hlBox("Monthly savings", (save >= 0 ? "" : "−") + usd.format(Math.abs(save)), `${usd.format(before)} today vs ${usd.format(newPI)} after`, save >= 0 ? "good" : "") + lifeBox +
        hlBox("Blended rate today", pct(blendAll, 2), `mortgage and debts together · debts alone ${pct(blendDebts, 2)}`) +
        hlBox("New loan", usd.format(loan), `${pct(+d.rate)} · ${pct(ltv, 1)} of home value${ltv > 80 ? ' <span class="pill warn">over 80%</span>' : ""}`) +
        hlBox("Debts paid off", usd.format(debtBal), `${paid.length} of ${d.debts.length} debts`);
      const row = (l, a, b, cls = "") => `<tr class="${cls}"><td>${l}</td><td>${a}</td><td>${b}</td></tr>`;
      sec.querySelector("#debtTable").innerHTML = `<thead><tr><th></th><th>Today</th><th>After refinancing</th></tr></thead><tbody>
        ${row("Mortgage principal &amp; interest", `${usd.format(mPI)} <span class="est">${pct(+d.mRate)}</span>`, `${usd.format(newPI)} <span class="est">${pct(+d.rate)}, ${d.term} yrs${io ? `, ${ioLine(loan, +d.rate, d.term, io)}` : ""}</span>`)}
        ${paid.map((x) => row(esc(x.name), `${usd.format(x.pay)} <span class="est">${pct(+x.rate, 2)}</span>`, "Paid off")).join("")}
        ${row("Total monthly", usd.format(before), usd.format(newPI), "strong")}
        ${kept.length ? row("Debts you keep", usd.format(keptPay), usd.format(keptPay)) : ""}
        ${dtiB !== null ? row("Debt-to-income (before taxes, insurance)", pct(dtiB, 1), pct(dtiA, 1)) : ""}
        ${row("Balance owed", usd.format(d.mBal + debtBal), usd.format(loan))}</tbody>`;
      let work;
      if (d.mode === "invest") {
        const r = d.investRate / 1200, n = d.years * 12, fv = r ? Math.max(0, save) * (Math.pow(1 + r, n) - 1) / r : Math.max(0, save) * n;
        work = hlBox(`Invest ${usd.format(Math.max(0, save))}/mo for ${d.years} yrs`, usd.format(fv), `at ${pct(+d.investRate, 1)} a year, compounded monthly`, "good") +
          hlBox("You put in", usd.format(Math.max(0, save) * n), "") + hlBox("Growth", usd.format(fv - Math.max(0, save) * n), "");
      } else {
        const std = schedIO(loan, d.rate, d.term, io), fast = schedIO(loan, d.rate, d.term, io, Math.max(newPI, before));
        work = hlBox("Paid off in", yrsMo(fast.months), `by paying today's ${usd.format(before)} a month instead of ${usd.format(newPI)}`, "good") +
          hlBox("Time saved", yrsMo(std.months - fast.months), `vs ${d.term} years`) +
          hlBox("Interest saved", usd.format(std.interest - fast.interest), `on the new loan`);
      }
      sec.querySelector("#debtWork").innerHTML = work;
      sec.querySelector("#debtInvest").hidden = d.mode !== "invest";
    };
    wireCalc(sec, d, compute, changed);
  }
};

/* ---------- Extra payments (amortization) ---------- */
const AMORT = {
  label: "Extra payments", tag: "Extra payments",
  title: () => "Paying your loan off faster",
  intro: () => "Shows how an extra amount each month, or a one-time payment, shortens the loan and cuts the interest you pay.",
  note: "Extra payments are applied to principal in the month paid. Figures cover principal and interest only and assume the rate stays the same for the life of the loan. 40-year and interest-only terms are shown to illustrate cost and are not an offer: they are specialty loans, aren't available to every borrower or property, and usually carry higher rates. On an interest-only loan the payment rises when the interest-only years end.",
  blank: (b) => ({ loan: b.price ? Math.round(b.price * (1 - (b.downPct ?? 10) / 100)) : 400000, rate: b.rate || 6.5, term: 30, extra: 200, lump: 0, lumpYear: 5, yearly: 0, schedule: false, opt: "auto", other: 0, roundTo: 0 }),
  // Fill from a loan option in the comparison (window.hubOptions comes from the workspace)
  useOption(d, i) {
    const os = typeof window.hubOptions === "function" ? window.hubOptions() : [], o = os[i];
    if (!o) return false;
    d.loan = Math.round(o.loan); d.rate = o.rate; d.term = o.term; d.io = 0; d.other = Math.max(0, Math.round((o.total - o.pi) * 100) / 100); d.opt = o.letter;
    return true;
  },
  mount(sec, d, changed) {
    const os = typeof window.hubOptions === "function" ? window.hubOptions() : [];
    if (d.opt === "auto") { if (!AMORT.useOption(d, 0)) d.opt = ""; }
    const terms = [[30, "30 years"], [25, "25 years"], [20, "20 years"], [15, "15 years"], [10, "10 years"], ...TERM40];
    if (!terms.some(([v]) => v === +d.term)) terms.push([+d.term, `${d.term} years`]);
    const ro = document.body.classList.contains("readonly");
    sec.innerHTML = `
      <div class="calc-head"><h2>Loan and extra payments</h2></div>
      ${os.length && !ro ? `<div class="am-from"><span>Use a loan from the comparison</span><div class="opt-use" role="group" aria-label="Which option">${os.map((o, i) => `<button type="button" data-use="${i}" aria-pressed="${d.opt === o.letter}" title="${esc(o.name)}" aria-label="Option ${o.letter}: ${esc(o.name)}"><span class="tag" style="background:var(--s${Math.max(0, "ABCD".indexOf(o.letter)) + 1})">${o.letter}</span></button>`).join("")}</div><span class="am-on" id="amOn"></span></div>` : ""}
      <div class="panel am-round">
        <div><b>Round up the payment</b><p id="amNow"></p></div>
        <div class="fields">${numIn("Round the payment up to", "roundTo", d, { pre: "$", step: 50 })}</div>
        <div class="am-rbtn" id="amRbtn" role="group" aria-label="Quick round-ups"></div>
      </div>
      <div class="panel fields calc-in" id="amIn">
        ${numIn("Loan amount", "loan", d, { pre: "$", step: 1000 })}
        ${numIn("Interest rate", "rate", d, { suf: "%", step: 0.125 })}
        ${termIn(d, terms)}
        ${numIn("Taxes, ins., MI, HOA", "other", d, { pre: "$", step: 10 })}
        ${numIn("Extra each month", "extra", d, { pre: "$", step: 25 })}
        ${numIn("Extra once a year", "yearly", d, { pre: "$", step: 100 })}
        ${numIn("One-time payment", "lump", d, { pre: "$", step: 1000 })}
        ${numIn("…paid in year", "lumpYear", d, { step: 1, min: 1 })}
      </div>
      <div class="results-head"><h2>With your extra payments</h2></div>
      <div class="highlights" id="amHl"></div>
      <div class="charts one"><div class="chart"><h3>Loan balance</h3><p>Without and with extra payments.</p><div id="amChart"></div>
        <div class="legend"><span><i style="background:var(--s3)"></i>Regular payments</span><span><i style="background:var(--s2)"></i>With extra payments</span></div></div></div>
      ${tableMore('<div class="table-wrap"><table id="amTable"></table></div>', "year by year")}`;
    const run = (withExtra) => {
      // Interest-only years: the payment is just the interest; when they end, the balance left is paid off over the rest of the term
      const io = ioYrs(d), r = d.rate / 1200, n = d.term * 12, bal = [d.loan], years = [];
      let p = io ? d.loan * r : pmt(d.loan, d.rate, d.term), b = d.loan, int = 0, yr = { int: 0, prin: 0, extra: 0 }, months = 0;
      for (let m = 1; m <= Math.max(MONTHS, n); m++) {
        if (m <= n && b > 0.005) {
          if (io && m === io * 12 + 1) p = pmt(b, d.rate, d.term - io);
          const i = b * r, reg = io && m <= io * 12 ? 0 : Math.min(p - i, b); b -= reg; int += i; yr.int += i; yr.prin += reg; months = m;
          if (withExtra) {
            let x = +d.extra || 0; if (m % 12 === 0) x += +d.yearly || 0; if (m === Math.max(1, d.lumpYear) * 12 - 11) x += +d.lump || 0;
            x = Math.min(x, b); b -= x; yr.extra += x;
          }
        }
        bal.push(b);
        if (m % 12 === 0) { years.push({ ...yr, bal: b }); yr = { int: 0, prin: 0, extra: 0 }; }
      }
      return { p: io ? d.loan * r : p, bal, int, months, years };
    };
    const payNow = () => (ioYrs(d) ? (+d.loan || 0) * (+d.rate || 0) / 1200 : pmt(+d.loan || 0, +d.rate || 0, +d.term || 30)) + (+d.other || 0);
    // 40-year terms: what the payment becomes after the interest-only years, and the extra interest vs a 30-year loan at the same rate
    const longNote = () => {
      if (+d.term !== 40 || !(+d.loan > 0)) return "";
      const io = ioYrs(d), L = +d.loan, rt = +d.rate || 0, later = pmt(L, rt, 40 - io);
      const int40 = io ? L * rt / 1200 * io * 12 + later * (40 - io) * 12 - L : pmt(L, rt, 40) * 480 - L, int30 = pmt(L, rt, 30) * 360 - L;
      return (io ? ` That's interest-only for the first ${io} years. From year ${io + 1} the principal and interest goes up to ${usd2(later)}.` : "") +
        ` Over the full 40 years that's about ${usd.format(int40 - int30)} more interest than a 30-year loan at the same rate (${usd.format(int40)} vs ${usd.format(int30)}).`;
    };
    const compute = () => {
      // Rounding up: the extra is whatever takes the monthly payment up to the round number
      const now = payNow();
      if (+d.roundTo > 0) { d.extra = Math.max(0, Math.ceil(+d.roundTo - now)); const x = sec.querySelector('[data-k="extra"]'); if (x && document.activeElement !== x) x.value = d.extra; }
      // Quick round-ups (David 2026-12-20): the next three round numbers above today's payment, one tap each; clients can try them too
      const up = (st) => Math.ceil((now + 0.01) / st) * st, targets = [...new Set([up(50), up(100), up(100) + 100, up(100) + 200, up(500)])].sort((x, y) => x - y).slice(0, 3);
      const rb = sec.querySelector("#amRbtn"), rbHtml = targets.map((t) => `<button type="button" class="btn" data-round-to="${t}" aria-pressed="${+d.roundTo === t}">${usd.format(t)} <small>+${usd.format(Math.ceil(t - now))}</small></button>`).join("") +
        (+d.roundTo > 0 ? `<button type="button" class="btn link" data-round-to="0">No round-up</button>` : "");
      if (rb && rb.innerHTML !== rbHtml) rb.innerHTML = rbHtml;
      const op = os.find((o) => o.letter === d.opt), on = sec.querySelector("#amOn"); if (on) on.textContent = op ? op.name : "";
      sec.querySelector("#amNow").textContent = `Payment now ${usd2(now)}` + (+d.other ? ` (${ioYrs(d) ? "interest only" : "principal and interest"} ${usd2(now - d.other)}, plus ${usd2(+d.other)} taxes, insurance, MI and HOA)` : ioYrs(d) ? " (interest only)" : " (principal and interest)") +
        (+d.roundTo > 0 ? `. Rounded up to ${usd.format(+d.roundTo)}, that's ${usd.format(d.extra)} extra a month.` : ".") + longNote();
      const a = run(false), b = run(true), saved = a.months - b.months;
      sec.querySelector("#amHl").innerHTML =
        hlBox("Paid off in", yrsMo(b.months), `instead of ${yrsMo(a.months)}`, "good") +
        hlBox("Interest saved", usd.format(a.int - b.int), `${usd.format(b.int)} total instead of ${usd.format(a.int)}`, "good") +
        hlBox("Time saved", saved > 0 ? yrsMo(saved) : "None", "") +
        hlBox(+d.extra ? "New monthly payment" : "Monthly payment", usd.format(+d.roundTo > 0 && +d.extra ? Math.max(+d.roundTo, now) : now + (+d.extra || 0)), `${+d.extra ? `was ${usd.format(now)}, plus ${usd.format(+d.extra)} extra · ` : ""}${ioYrs(d) ? `interest only for ${ioYrs(d)} years` : "principal and interest"} ${usd.format(a.p)}${+d.other ? ` + ${usd.format(+d.other)} taxes, insurance, MI` : ""}`);
      const span = Math.max(MONTHS, d.term * 12);
      lineChart(sec.querySelector("#amChart"), [{ color: "--s3", values: a.bal }, { color: "--s2", values: b.bal }], Math.min(b.months, span), span);
      const ys = b.years.filter((y, i) => i < d.term && (y.prin + y.extra > 0.5 || i === 0));
      sec.querySelector("#amTable").innerHTML = `<thead><tr><th>Year</th><th>Principal</th><th>Extra</th><th>Interest</th><th>Balance</th><th>Balance without extra</th></tr></thead><tbody>` +
        ys.map((y, i) => `<tr><td>${i + 1}</td><td>${usd.format(y.prin)}</td><td>${usd.format(y.extra)}</td><td>${usd.format(y.int)}</td><td>${usd.format(y.bal)}</td><td>${usd.format(a.years[i].bal)}</td></tr>`).join("") + `</tbody>`;
    };
    // Typing an extra amount by hand turns rounding off
    if (sec._amIn) sec.removeEventListener("input", sec._amIn, true);
    if (sec._amClick) sec.removeEventListener("click", sec._amClick);
    sec._amIn = (e) => { if (sec.querySelector("#amNow") && e.target.dataset.k === "extra") { d.roundTo = 0; const r = sec.querySelector('[data-k="roundTo"]'); if (r) r.value = 0; } };
    sec.addEventListener("input", sec._amIn, true);
    sec.addEventListener("click", sec._amClick = (e) => {
      if (!sec.querySelector("#amNow")) return;
      const u = e.target.closest("[data-use]"), r = e.target.closest("[data-round-to]");
      if (u && AMORT.useOption(d, +u.dataset.use)) { AMORT.mount(sec, d, changed); changed(); }
      if (r) {
        d.roundTo = +r.dataset.roundTo;
        if (!d.roundTo) { d.extra = 0; const x = sec.querySelector('[data-k="extra"]'); if (x) x.value = 0; }
        sec.querySelector('[data-k="roundTo"]').value = d.roundTo; compute(); changed();
      }
    });
    wireCalc(sec, d, compute, changed);
  }
};

/* ---------- ARM vs fixed ---------- */
// Monthly simulation of an ARM: fixed for `fixedYrs`, then the rate moves by up to the caps at each reset and the payment re-amortizes.
function armRun(d, path) {
  const n = d.term * 12, step = +d.adjMonths || 12, first = d.fixedYrs * 12;
  const io = ioYrs(d), ioM = io * 12; // interest-only years at the start (40-year option)
  let b = d.loan, rate = +d.armRate, pay = payFirst(b, rate, d.term, io), int = 0, maxPay = pay;
  const bal = [b], cumInt = [0], rates = [];
  for (let m = 1; m <= MONTHS; m++) {
    if (m > first && (m - first - 1) % step === 0 && m <= n) {
      const resetNo = Math.floor((m - first - 1) / step);
      const cap = resetNo === 0 ? +d.capFirst : +d.capEach;
      const ceil = +d.armRate + +d.capLife, floor = Math.max(+d.floor, 0);
      let target = path === "up" ? ceil : path === "down" ? floor : +d.flatRate;
      target = Math.min(ceil, Math.max(floor, target));
      rate = target > rate ? Math.min(target, rate + cap) : Math.max(target, rate - cap);
      pay = m <= ioM ? b * rate / 1200 : pmt(b, rate, (n - m + 1) / 12); maxPay = Math.max(maxPay, pay);
    } else if (io && m === ioM + 1) { pay = pmt(b, rate, (n - m + 1) / 12); maxPay = Math.max(maxPay, pay); }
    if (m <= n && b > 0.005) { const i = b * rate / 1200; int += i; b -= Math.min(pay - i, b); }
    bal.push(b); cumInt.push(int); if (m % 12 === 1) rates.push({ yr: Math.ceil(m / 12), rate, pay });
  }
  return { bal, cumInt, rates, maxPay, first: payFirst(d.loan, +d.armRate, d.term, io) };
}
function fixedRun(d) {
  const n = d.term * 12, io = ioYrs(d), pay = payFirst(d.loan, +d.fixedRate, d.term, io), later = payLater(d.loan, +d.fixedRate, d.term, io), cumInt = [0], bal = [d.loan], rates = [];
  let b = d.loan, int = 0;
  for (let m = 1; m <= MONTHS; m++) {
    const p = io && m <= io * 12 ? pay : later;
    if (m <= n && b > 0.005) { const i = b * d.fixedRate / 1200; int += i; b -= Math.min(p - i, b); }
    bal.push(b); cumInt.push(int); if (m % 12 === 1) rates.push({ rate: +d.fixedRate, pay: p });
  }
  return { pay, cumInt, bal, rates };
}
const ARM = {
  label: "ARM vs fixed", tag: "ARM vs fixed",
  title: () => "Adjustable rate vs fixed rate",
  intro: () => "An adjustable-rate loan starts lower and is fixed for a set number of years, then can move up or down within limits. This compares it with a fixed rate if rates rise as far as allowed, stay level, or fall.",
  note: "ARM vs fixed assumes the ARM rate moves at each reset by no more than its caps, toward the scenario chosen: up to its lifetime cap, to the level rate shown, or down to the lowest rate shown. Actual ARM rates follow an index plus a margin. Interest shown is principal and interest only. With the 40-year interest-only option, both loans pay interest only for the first 10 years, then the balance is paid off over the last 30.",
  blank: (b) => ({ loan: b.price ? Math.round(b.price * (1 - (b.downPct ?? 10) / 100)) : 400000, term: 30, fixedRate: b.rate || 6.75,
    armRate: +((b.rate || 6.75) - 0.75).toFixed(3), fixedYrs: 7, adjMonths: 6, capFirst: 5, capEach: 1, capLife: 5,
    flatRate: b.rate || 6.75, floor: 3, years: 7 }),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>The two loans</h2></div>
      <div class="panel fields calc-in" id="armIn">
        ${numIn("Loan amount", "loan", d, { pre: "$", step: 1000 })}
        ${termIn(d, [[30, "30 years"], [25, "25 years"], [20, "20 years"], [15, "15 years"], ...TERM40])}
        ${numIn("Fixed rate", "fixedRate", d, { suf: "%", step: 0.125 })}
        ${numIn("ARM starting rate", "armRate", d, { suf: "%", step: 0.125 })}
        ${selIn("ARM fixed for", "fixedYrs", d, [[3, "3 years"], [5, "5 years"], [7, "7 years"], [10, "10 years"]])}
        ${selIn("Then adjusts every", "adjMonths", d, [[6, "6 months"], [12, "year"]])}
        ${numIn("First change cap", "capFirst", d, { suf: "%", step: 0.5 })}
        ${numIn("Later change cap", "capEach", d, { suf: "%", step: 0.5 })}
        ${numIn("Lifetime cap", "capLife", d, { suf: "%", step: 0.5 })}
        ${numIn("If rates stay level, ARM resets to", "flatRate", d, { suf: "%", step: 0.125 })}
        ${numIn("Lowest the ARM can go", "floor", d, { suf: "%", step: 0.125 })}
      </div>
      <div class="results-head"><h2 id="armH">Keeping the loan</h2><div><span class="seg-label">Keep the loan for</span>${segIn("years", d, [3, 5, 7, 10, 15, 30], "yrs")}</div></div>
      <div class="highlights" id="armHl"></div>
      <div class="table-wrap"><table id="armTable"></table></div>
      <div class="charts one"><div class="chart"><h3>Interest paid over time</h3><p>Where an ARM line crosses the fixed line, the ARM has cost more from then on.</p><div id="armChart"></div>
        <div class="legend"><span><i style="background:var(--s1)"></i>Fixed</span><span><i style="background:var(--s4)"></i>ARM, rates rise</span><span><i style="background:var(--s3)"></i>ARM, rates level</span><span><i style="background:var(--s2)"></i>ARM, rates fall</span></div></div></div>`;
    const compute = () => {
      const f = fixedRun(d), up = armRun(d, "up"), flat = armRun(d, "flat"), dn = armRun(d, "down"), h = d.years * 12, fp = d.fixedYrs * 12;
      sec.querySelector("#armH").textContent = `Keeping the loan ${d.years} years`;
      const saveFixed = (f.pay - up.first) * Math.min(h, fp);
      let cross = null; for (let m = 1; m <= MONTHS; m++) if (up.cumInt[m] > f.cumInt[m]) { cross = m; break; }
      sec.querySelector("#armHl").innerHTML =
        hlBox("ARM payment, first years", usd.format(up.first), `vs ${usd.format(f.pay)} fixed · ${usd.format(f.pay - up.first)}/mo less for ${d.fixedYrs} yrs${ioYrs(d) ? ` · both interest only for the first ${ioYrs(d)} yrs` : ""}`, "good") +
        hlBox(`Saved in ${Math.min(d.years, d.fixedYrs)} yrs before any change`, usd.format(saveFixed), "lower payments while the ARM rate is fixed") +
        hlBox("Highest ARM payment", usd.format(up.maxPay), `if rates rise as far as the caps allow (${pct(+d.armRate + +d.capLife)})`) +
        hlBox("Worst case costs more after", cross ? yrsMo(cross) : "Never", "when total ARM interest passes the fixed loan's");
      const row = (l, f2, cls = "") => `<tr class="${cls}"><td>${l}</td>${[f, up, flat, dn].map((x, i) => `<td>${f2(x, i)}</td>`).join("")}</tr>`;
      const intAt = (x) => x.cumInt[h], best = Math.min(...[f, up, flat, dn].map(intAt));
      sec.querySelector("#armTable").innerHTML = `<thead><tr><th></th><th>Fixed ${pct(+d.fixedRate)}</th><th>ARM, rates rise</th><th>ARM, rates level</th><th>ARM, rates fall</th></tr></thead><tbody>
        ${row("Payment, first years", (x, i) => usd.format(i ? x.first : x.pay))}
        ${row(`Rate in year ${Math.min(d.years, d.term)}`, (x, i) => i ? pct(x.rates[Math.min(d.years, d.term) - 1].rate) : pct(+d.fixedRate))}
        ${row(`Payment in year ${Math.min(d.years, d.term)}`, (x) => usd.format(x.rates[Math.min(d.years, d.term) - 1].pay))}
        ${row(`Interest paid in ${d.years} yrs`, (x) => usd.format(intAt(x)), "strong")}
        ${row(`vs fixed`, (x, i) => i ? (intAt(x) <= intAt(f) ? "−" : "+") + usd.format(Math.abs(intAt(x) - intAt(f))) : "–")}
        ${row(`Balance at ${d.years} yrs`, (x) => usd.format(x.bal[h]))}</tbody>`;
      [...sec.querySelectorAll("#armTable tbody tr:nth-child(4) td")].slice(1).forEach((td, i) => { if (intAt([f, up, flat, dn][i]) === best) td.classList.add("best"); });
      lineChart(sec.querySelector("#armChart"), [{ color: "--s1", values: f.cumInt }, { color: "--s4", values: up.cumInt }, { color: "--s3", values: flat.cumInt }, { color: "--s2", values: dn.cumInt }], h);
    };
    wireCalc(sec, d, compute, changed);
  }
};

/* ---------- Equity and appreciation, with bid-over-asking ---------- */
const EQUITY = {
  label: "Equity & appreciation", tag: "Equity & appreciation",
  title: (d) => d.mode === "bid" ? "Offering over asking: when it pays for itself" : "The wealth a home can build",
  intro: (d) => d.mode === "bid"
    ? "If the home keeps gaining value, the extra you offer over asking is earned back over time. This shows how long that takes and what the extra adds to your payment."
    : "Your equity grows three ways: the down payment you start with, the loan you pay down each month, and the home's value going up. This shows each one year by year.",
  note: "Equity and appreciation assume home values grow at the rate shown each year. Equity is estimated value minus loan balance and does not include selling costs.",
  blank: (b) => ({ mode: "equity", st: b.st || DEFAULT_STATE, apprSrc: DEFAULT_SRC, appr: 3, price: b.price || 450000, downPct: b.downPct ?? 10,
    rate: b.rate || 6.5, term: 30, years: 10, asking: b.price || 450000, over: 15000, value: b.price || 450000 }),
  mount(sec, d, changed) {
    const bid = d.mode === "bid";
    sec.innerHTML = `
      <div class="calc-head"><h2>${bid ? "The offer" : "The home and loan"}</h2>
        <div class="seg staff-only" id="eqMode" role="group"><button type="button" data-m="equity" aria-pressed="${!bid}">Equity over time</button><button type="button" data-m="bid" aria-pressed="${bid}">Bid over asking</button></div></div>
      <div class="panel fields calc-in" id="eqIn">${bid ? `
        ${numIn("Asking price", "asking", d, { pre: "$", step: 1000 })}
        ${numIn("Offer over asking", "over", d, { pre: "$", step: 1000 })}
        ${numIn("What it's worth today", "value", d, { pre: "$", step: 1000 })}` : `
        ${numIn("Purchase price", "price", d, { pre: "$", step: 1000, help: "The price you're paying for the home (or paid, if you already own it). Everything here starts from the day you buy: the loan, and the value growth from this price." })}`}
        ${numIn("Down payment", "downPct", d, { suf: "%", step: 0.5, hint: 1, help: HELP.down })}
        ${numIn("Interest rate", "rate", d, { suf: "%", step: 0.125, help: HELP.rate })}
        ${termIn(d, [[30, "30 years"], [20, "20 years"], [15, "15 years"], ...TERM40])}
        ${stateSel(d)}${apprIn(d)}
      </div>
      <div class="results-head"><h2 id="eqH"></h2>${bid ? "" : `<div><span class="seg-label">Show</span>${segIn("years", d, [5, 10, 15, 30], "yrs")}</div>`}</div>
      <div class="highlights" id="eqHl"></div>
      ${bid ? `<div class="table-wrap"><table id="eqTable"></table></div>` : `
      <div class="charts one"><div class="chart"><h3>Where your equity comes from</h3><p>The bottom line is your down payment. The middle line adds the loan you've paid down. The top line adds the home's value growth, and is your total equity.</p><div id="eqChart"></div>
        <div class="legend"><span><i style="background:var(--s2)"></i>Total equity</span><span><i style="background:var(--s3)"></i>Down payment + loan paid down</span><span><i style="background:var(--s1)"></i>Down payment</span></div></div></div>
      ${tableMore('<div class="table-wrap"><table id="eqTable"></table></div>', "year by year")}`}`;
    sec.querySelector("#eqMode").onclick = (e) => { const b = e.target.closest("[data-m]"); if (!b || b.dataset.m === d.mode) return; d.mode = b.dataset.m; EQUITY.mount(sec, d, changed); changed(); };
    const compute = () => {
      const g = apprOf(d) / 100, dp = (+d.downPct || 0) / 100;
      if (d.mode === "bid") {
        const paid = +d.asking + +d.over, gap = paid - d.value;
        let m = 0; if (gap > 0) { m = g > 0 ? Math.ceil(Math.log(paid / d.value) / Math.log(1 + g) * 12) : Infinity; }
        const extraPI = payFirst(d.over * (1 - dp), d.rate, d.term, ioYrs(d));
        sec.querySelector("#eqH").textContent = `Paying ${usd.format(paid)}`;
        sec.querySelector("#eqHl").innerHTML =
          hlBox("Earned back in", gap <= 0 ? "Right away" : yrsMo(m), gap <= 0 ? "the offer is at or below today's value" : `at ${pct(apprOf(d), 2)} a year in value growth`, "good") +
          hlBox("Extra cash at closing", usd.format(d.over * dp), `${pct(+d.downPct, 2)} down on the extra ${usd.format(+d.over)}`) +
          hlBox("Extra monthly payment", usd.format(extraPI), ioYrs(d) ? `interest only on the extra for the first ${ioYrs(d)} years` : "principal and interest on the extra") +
          hlBox("Value in 5 years", usd.format(d.value * Math.pow(1 + g, 5)), `vs ${usd.format(paid)} paid`);
        const yrs = [1, 2, 3, 5, 7, 10];
        sec.querySelector("#eqTable").innerHTML = `<thead><tr><th>Year</th><th>Estimated value</th><th>vs price paid</th></tr></thead><tbody>` +
          yrs.map((y) => { const v = d.value * Math.pow(1 + g, y); return `<tr><td>${y}</td><td>${usd.format(v)}</td><td class="${v >= paid ? "best" : ""}">${v >= paid ? "+" : "−"}${usd.format(Math.abs(v - paid))}</td></tr>`; }).join("") +
          `<tr><td>Home value growth</td><td colspan="2">${apprLabel(d)}</td></tr></tbody>`;
        return;
      }
      const loan = d.price * (1 - dp), down = d.price * dp, H = d.years;
      const rows = [], s1 = [down], s2 = [down], s3 = [down];
      for (let m = 1; m <= MONTHS; m++) {
        const b = balAfterIO(loan, d.rate, d.term, ioYrs(d), Math.min(m, d.term * 12)), v = d.price * Math.pow(1 + g, m / 12);
        s1.push(down); s2.push(down + (loan - b)); s3.push(down + (loan - b) + (v - d.price));
        if (m % 12 === 0 && m / 12 <= H) rows.push({ y: m / 12, v, b, paid: loan - b, gain: v - d.price, eq: v - b });
      }
      const last = rows[rows.length - 1], gTxt = pct(apprOf(d), 2), Y = `${H} years`;
      setHints(sec, { downPct: `${usd.format(down)} down, loan ${usd.format(loan)}` });
      sec.querySelector("#eqH").textContent = `After ${Y}`;
      sec.querySelector("#eqHl").innerHTML =
        hlBox("Home equity", usd.format(last.eq), `home worth ${usd.format(last.v)} − ${usd.format(last.b)} still owed`, "good",
          `Equity is the part of the home you own outright: what it's worth minus what you still owe. It adds up from the three boxes: ${usd.format(down)} down payment + ${usd.format(last.paid)} loan paid down + ${usd.format(last.gain)} value growth = ${usd.format(last.eq)}.`) +
        hlBox("From value growth", usd.format(last.gain), `price ${usd.format(+d.price)} → worth ${usd.format(last.v)}`, "",
          `How much more the home could be worth than you paid. If its value rises ${gTxt} a year${FHFA[d.st] && d.apprSrc !== "custom" ? ` (the Federal Housing Finance Agency's ${APPR_SRC.find((x) => x[0] === d.apprSrc)[1].toLowerCase()} for ${d.st})` : ""}, a ${usd.format(+d.price)} home would be worth about ${usd.format(last.v)} after ${Y}: ${usd.format(last.gain)} more. This isn't guaranteed, and prices can also fall.`) +
        hlBox("From loan paid down", usd.format(last.paid), `loan ${usd.format(loan)} → ${usd.format(last.b)}`, "",
          `Part of every monthly payment pays down the loan. You'd borrow ${usd.format(loan)}, and after ${Y} of payments you'd owe ${usd.format(last.b)}. The difference is yours. These balances match a standard amortization schedule.${ioYrs(d) ? ` With the first ${ioYrs(d)} years interest-only, nothing is paid down until year ${ioYrs(d) + 1}.` : ""}`) +
        hlBox("From down payment", usd.format(down), pct(+d.downPct, 2) + " down", "", `The cash you pay up front (${pct(+d.downPct, 2)} of ${usd.format(+d.price)}) is equity from day one.`);
      lineChart(sec.querySelector("#eqChart"), [{ color: "--s2", values: s3 }, { color: "--s3", values: s2 }, { color: "--s1", values: s1 }], H * 12, H * 12);
      sec.querySelector("#eqTable").innerHTML = `<thead><tr><th>Year</th><th>Estimated value</th><th>Loan balance</th><th>Down payment</th><th>Loan paid down</th><th>Value growth</th><th>Equity</th></tr></thead><tbody>` +
        rows.map((r) => `<tr><td>${r.y}</td><td>${usd.format(r.v)}</td><td>${usd.format(r.b)}</td><td>${usd.format(down)}</td><td>${usd.format(r.paid)}</td><td>${usd.format(r.gain)}</td><td><b>${usd.format(r.eq)}</b></td></tr>`).join("") +
        `<tr><td colspan="7" class="sumline">Equity = down payment + loan paid down + value growth (also: estimated value − loan balance).</td></tr></tbody>`;
    };
    wireCalc(sec, d, compute, changed);
  }
};

/* ---------- Investment property ---------- */
const INVEST = {
  label: "Investment property", tag: "Investment property",
  title: () => "What a rental could earn",
  intro: () => "Rent in, expenses and the mortgage out: the monthly cash flow, the standard investor measures, and the total return over the years you hold it.",
  note: "Investment property figures are estimates. Vacancy, management, repairs and capital reserves are a percent of rent; taxes, insurance and HOA grow with the home's value and rent grows at the rate shown. Total return is cash flow plus equity minus the cash you put in, before taxes and selling costs. 40-year and interest-only terms are shown to illustrate cost and are not an offer: they aren't available on every property and usually carry higher rates, and the payment rises when the interest-only years end.",
  blank: (b) => ({ st: b.st || DEFAULT_STATE, apprSrc: DEFAULT_SRC, appr: 3, price: b.price || 400000, downPct: 25, rate: +((b.rate || 6.75) + 0.625).toFixed(3), term: 30,
    closingPct: 3, rehab: 0, rent: Math.round((b.price || 400000) * 0.007 / 50) * 50, other: 0, vacancy: 5, mgmt: 8, repairs: 5, capex: 5, taxes: b.taxes ?? 3600, insurance: 1800, hoa: 0, rentGrowth: 3, years: 10 }),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>Purchase and financing</h2></div>
      <div class="panel fields calc-in" id="ivBuy">
        ${numIn("Price", "price", d, { pre: "$", step: 1000 })}
        ${numIn("Down payment", "downPct", d, { suf: "%", step: 1 })}
        ${numIn("Interest rate", "rate", d, { suf: "%", step: 0.125 })}
        ${termIn(d, [[30, "30 years"], [20, "20 years"], [15, "15 years"], ...TERM40])}
        ${numIn("Closing costs", "closingPct", d, { suf: "% of price", step: 0.5 })}
        ${numIn("Repairs before renting", "rehab", d, { pre: "$", step: 500 })}
      </div>
      <div class="calc-head"><h2>Income and expenses</h2></div>
      <div class="panel fields calc-in" id="ivOps">
        ${numIn("Rent / mo", "rent", d, { pre: "$", step: 50 })}
        ${numIn("Other income / mo", "other", d, { pre: "$", step: 25 })}
        ${numIn("Vacancy", "vacancy", d, { suf: "% of rent", step: 1 })}
        ${numIn("Property management", "mgmt", d, { suf: "% of rent", step: 1 })}
        ${numIn("Repairs", "repairs", d, { suf: "% of rent", step: 1 })}
        ${numIn("Big-ticket reserves", "capex", d, { suf: "% of rent", step: 1 })}
        ${numIn("Property taxes / yr", "taxes", d, { pre: "$", step: 100 })}
        ${numIn("Insurance / yr", "insurance", d, { pre: "$", step: 100 })}
        ${numIn("HOA / mo", "hoa", d, { pre: "$", step: 10 })}
        ${numIn("Rent increase / yr", "rentGrowth", d, { suf: "%", step: 0.5 })}
        ${stateSel(d)}${apprIn(d)}
      </div>
      <div class="results-head"><h2>First year</h2></div>
      <div class="highlights" id="ivHl"></div>
      <div class="table-wrap"><table id="ivTable"></table></div>
      <div class="results-head"><h2 id="ivH"></h2><div><span class="seg-label">Hold for</span>${segIn("years", d, [5, 10, 15, 30], "yrs")}</div></div>
      <div class="highlights" id="ivHold"></div>`;
    const compute = () => {
      const g = apprOf(d) / 100, rg = d.rentGrowth / 100, dp = d.downPct / 100, loan = d.price * (1 - dp), io = ioYrs(d), piLater = pmt(loan, d.rate, d.term - io), pi = io ? loan * d.rate / 1200 : piLater;
      const cash = d.price * dp + d.price * d.closingPct / 100 + (+d.rehab || 0);
      const yearOf = (y) => {
        const rent = (d.rent + (+d.other || 0)) * 12 * Math.pow(1 + rg, y - 1), grow = Math.pow(1 + g, y - 1);
        const vac = rent * d.vacancy / 100, ops = rent * (d.mgmt + d.repairs + d.capex) / 100, fixed = (d.taxes + d.insurance) * grow + d.hoa * 12;
        const noi = rent - vac - ops - fixed, debt = y <= d.term ? (io && y > io ? piLater : pi) * 12 : 0;
        return { rent, vac, ops, fixed, noi, debt, cf: noi - debt };
      };
      const y1 = yearOf(1), cap = y1.noi / d.price * 100, coc = cash ? y1.cf / cash * 100 : 0, dscr = y1.debt ? y1.noi / y1.debt : 0;
      sec.querySelector("#ivHl").innerHTML =
        hlBox("Monthly cash flow", (y1.cf < 0 ? "−" : "") + usd.format(Math.abs(y1.cf / 12)), "after the mortgage and all expenses", y1.cf >= 0 ? "good" : "") +
        hlBox("Cash-on-cash return", pct(coc, 1), `on ${usd.format(cash)} put in`) +
        hlBox("Cap rate", pct(cap, 2), "net operating income ÷ price") +
        hlBox("Debt coverage", dscr ? dscr.toFixed(2) + "×" : "–", dscr && dscr < 1.0 ? '<span class="pill warn">rent doesn\'t cover the loan</span>' : dscr && dscr < 1.2 ? "many lenders look for 1.2× or more" : "rent covers the loan payment");
      const row = (l, a, b, cls = "") => `<tr class="${cls}"><td>${l}</td><td>${a}</td><td>${b}</td></tr>`;
      sec.querySelector("#ivTable").innerHTML = `<thead><tr><th></th><th>Per month</th><th>Per year</th></tr></thead><tbody>
        ${row("Rent and other income", usd.format(y1.rent / 12), usd.format(y1.rent))}
        ${row("Vacancy", "−" + usd.format(y1.vac / 12), "−" + usd.format(y1.vac))}
        ${row("Management, repairs, reserves", "−" + usd.format(y1.ops / 12), "−" + usd.format(y1.ops))}
        ${row("Taxes, insurance, HOA", "−" + usd.format(y1.fixed / 12), "−" + usd.format(y1.fixed))}
        ${row("Net operating income", usd.format(y1.noi / 12), usd.format(y1.noi), "strong")}
        ${row(`Mortgage (${pct(+d.rate)}, ${usd.format(loan)}${io ? `, interest only for ${io} years, then ${usd.format(piLater)}/mo` : ""})`, "−" + usd.format(pi), "−" + usd.format(pi * 12))}
        ${row("Cash flow", (y1.cf < 0 ? "−" : "") + usd.format(Math.abs(y1.cf / 12)), (y1.cf < 0 ? "−" : "") + usd.format(Math.abs(y1.cf)), "strong")}
        ${row("Cash put in", "", `${usd.format(cash)} <span class="est">down, closing, repairs</span>`)}</tbody>`;
      let cfSum = 0; for (let y = 1; y <= d.years; y++) cfSum += yearOf(y).cf;
      const v = d.price * Math.pow(1 + g, d.years), b = balAfterIO(loan, d.rate, d.term, io, Math.min(d.years, d.term) * 12), eq = v - b, total = cfSum + eq - cash;
      const ann = cash > 0 && cash + total > 0 ? (Math.pow((cash + total) / cash, 1 / d.years) - 1) * 100 : null;
      sec.querySelector("#ivH").textContent = `Holding ${d.years} years`;
      sec.querySelector("#ivHold").innerHTML =
        hlBox("Total return", (total < 0 ? "−" : "") + usd.format(Math.abs(total)), `cash flow + equity − cash put in`, total >= 0 ? "good" : "") +
        hlBox("Cash flow, all years", (cfSum < 0 ? "−" : "") + usd.format(Math.abs(cfSum)), `rent rising ${pct(+d.rentGrowth, 1)} a year`) +
        hlBox("Equity", usd.format(eq), `worth ${usd.format(v)}, loan ${usd.format(b)}`) +
        hlBox("Average yearly return", ann === null ? "–" : pct(ann, 1), "on the cash put in, compounded");
    };
    wireCalc(sec, d, compute, changed);
  }
};

/* ---------- Cost of paying cash vs financing ----------
   Both paths buy the same home, so the home's value cancels out. Each path's cost over N years is
   what it leaves you poorer than if you'd kept all the money invested:
   - Paying cash: taxes, penalties and fees to get the money out, plus the growth that money would have earned.
   - Financing: the same for the (smaller) down payment and closing costs, plus interest after any tax savings,
     plus the growth the monthly payments would have earned if invested instead (the cash buyer has no payment),
     plus the loan balance still owed. Line items add up to the difference in net worth between the two paths. */
const CASH = {
  label: "Cost of paying cash", tag: "Cost of paying cash",
  title: () => "Paying cash vs financing",
  intro: () => "Paying cash avoids interest, but it isn't free: moving the money can trigger taxes, penalties and fees, and the money stops growing once it's in the house. This puts both sides next to each other.",
  note: "Closing costs paying cash come from the Cash Purchase fee template: the closing fee, recording the deed and the state deed tax, with the owner's title policy paid by the seller as usual (no lender fees, appraisal or escrow reserves). Cost of paying cash is an estimate. It assumes the money would otherwise earn the return shown every year, that monthly payments you'd skip by paying cash would be invested at that return, and that taxes on investments and retirement withdrawals are paid from the account. Taxes, penalties and deductions depend on your situation, so please talk with your tax advisor or financial planner before moving money.",
  blank: (b) => ({ price: b.price || 450000, downPct: b.downPct ?? 20, rate: b.rate || 6.5, term: b.term || 30,
    closing: b.closing ?? Math.round((b.price || 450000) * 0.02 / 100) * 100, cashClose: b.cashClose ?? Math.round((b.price || 450000) * 0.004 / 10) * 10,
    liquid: null, finSrc: 0, inv: 0, gainPct: 40, cgRate: 15, ret: 0, incRate: 22, under59: 1, fees: 0, ret_r: 6, deduct: 0, years: 10 }),
  mount(sec, d, changed) {
    // Step-by-step questions for the loan officer to walk through with the client (hidden on the client's link)
    const STEPS = [
      { h: "How much do you have in savings and checking?", p: () => `Paying cash means covering the full ${usd.format(+d.price || 0)} price plus about ${usd.format(+d.cashClose || 0)} in closing costs. Start with money that's already in the bank, since it costs nothing to move.`,
        f: numIn("Savings and checking you could use", "liquid", d, { pre: "$", step: 1000 }) },
      { h: "Would any come from investments?", opt: true, p: () => "Money in a brokerage account. Selling it can mean capital gains tax on the part that's growth.",
        f: numIn("From investments (brokerage)", "inv", d, { pre: "$", step: 1000 }) + numIn("Part of that which is gains", "gainPct", d, { suf: "%", step: 5 }) + numIn("Capital gains tax rate", "cgRate", d, { suf: "%", step: 1 }) },
      { h: "Would any come from retirement?", opt: true, p: () => "401k or IRA money is taxed as income when it comes out, and before age 59½ there's usually a 10% penalty too.",
        f: numIn("From retirement (401k, IRA)", "ret", d, { pre: "$", step: 1000 }) + selIn("Under 59½?", "under59", d, [[1, "Yes (10% penalty)"], [0, "No"]]) + numIn("Income tax rate on withdrawals", "incRate", d, { suf: "%", step: 1 }) },
      { h: "Is there a penalty to withdraw it?", opt: true, p: () => "For example a CD's early withdrawal penalty, an annuity surrender charge, or account fees. Leave it at $0 if there isn't one.",
        f: numIn("Other fees or penalties", "fees", d, { pre: "$", step: 100 }) },
      { h: "What would that money earn if it stays invested?", p: () => "6% a year is a good standard estimate for a long-term mix of investments. Use less for savings or CDs.",
        f: numIn("Expected return", "ret_r", d, { suf: "% / yr", step: 0.5 }) },
    ];
    let step = 0, covered = false, showStep = null;
    sec.innerHTML = `
      <div class="cash-steps" id="csBox"${d.stepsDone ? " hidden" : ""}>
        <div class="cs-top"><span><b>Let's compare</b> · <span id="csN"></span></span><button type="button" class="btn link" id="csSkip">Show all the fields instead</button></div>
        ${STEPS.map((x, i) => `<div class="cs-q" data-step="${i}"${i ? " hidden" : ""}><h3>${x.h}<span class="cs-optl" hidden> (optional)</span></h3><p class="cs-p"></p><div class="fields">${x.f}</div></div>`).join("")}
        <p class="cs-cover" id="csCover"></p>
        <div class="cs-nav"><button type="button" class="btn" id="csBack">Back</button><button type="button" class="btn primary" id="csNext">Next</button><button type="button" class="btn" id="csMore" hidden>Answer the optional questions</button></div>
      </div>
      <p class="cs-open"${d.stepsDone ? "" : " hidden"}><button type="button" class="btn link" id="csOpen">Walk through the questions</button></p>
      <div class="calc-head"><h2>The home and the loan</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Home price", "price", d, { pre: "$", step: 1000 })}
        ${numIn("Down payment if financing", "downPct", d, { suf: "%", step: 1 })}
        ${numIn("Interest rate", "rate", d, { suf: "%", step: 0.125 })}
        ${termIn(d, [[30, "30 years"], [20, "20 years"], [15, "15 years"], ...TERM40])}
        ${numIn("Loan closing costs", "closing", d, { pre: "$", step: 100 })}
        ${numIn("Closing costs paying cash", "cashClose", d, { pre: "$", step: 50 })}
        ${numIn("Tax savings on interest", "deduct", d, { suf: "% if you itemize", step: 1 })}
        ${selIn("Down payment if financing comes from", "finSrc", d, [[0, "Cash on hand, sale proceeds or gift"], [1, "The same accounts listed below"]])}
      </div>
      <div class="calc-head"><h2>Where the cash would come from</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Savings and checking", "liquid", d, { pre: "$", step: 1000 })}
        ${numIn("From investments (brokerage)", "inv", d, { pre: "$", step: 1000 })}
        ${numIn("Part of that which is gains", "gainPct", d, { suf: "%", step: 5 })}
        ${numIn("Capital gains tax rate", "cgRate", d, { suf: "%", step: 1 })}
        ${numIn("From retirement (401k, IRA)", "ret", d, { pre: "$", step: 1000 })}
        ${numIn("Income tax rate on withdrawals", "incRate", d, { suf: "%", step: 1 })}
        ${selIn("Under 59½?", "under59", d, [[1, "Yes (10% penalty)"], [0, "No"]])}
        ${numIn("Other fees or penalties", "fees", d, { pre: "$", step: 100 })}
        ${numIn("Return that money earns", "ret_r", d, { suf: "% / yr", step: 0.5 })}
        <p class="f wide est" id="cashSav"></p>
      </div>
      <div class="results-head"><h2 id="cashH"></h2><div><span class="seg-label">Compare over</span>${segIn("years", d, [5, 10, 15, 30], "yrs")}</div></div>
      <div class="highlights" id="cashHl"></div>
      <p class="verdict" id="cashSay"></p>
      <div class="table-wrap"><table id="cashTable"></table></div>
      <p class="calc-note-sm" id="cashHow"></p>
      <div class="charts one"><div class="chart"><h3>Total cost over time</h3><p>What each choice has cost you by each year, counting taxes, fees, interest and the growth given up.</p><div id="cashChart"></div>
        <div class="legend"><span><i style="background:var(--s4)"></i>Paying cash</span><span><i style="background:var(--s1)"></i>Financing</span></div></div></div>`;
    const compute = () => {
      const P = +d.price || 0, dp = Math.min(100, +d.downPct || 0) / 100, D = P * dp, L = P - D, CC = L > 0 ? (+d.closing || 0) : 0;
      // Savings and checking are used first, then investments, then retirement. With no savings amount entered, whatever
      // investments and retirement don't cover is taken to come from savings (how older saves worked).
      const known = d.liquid !== null && d.liquid !== undefined && d.liquid !== "";
      const inv = +d.inv || 0, ret = +d.ret || 0, sav = known ? +d.liquid || 0 : Math.max(0, P - inv - ret);
      const invTax = (+d.gainPct || 0) / 100 * (+d.cgRate || 0) / 100, retTax = (+d.incRate || 0) / 100, pen = +d.under59 ? 0.1 : 0;
      // Take `need` from savings first, then investments, then retirement; gross up for what's owed on the way out
      const pull = (need, fee) => {
        const s0 = Math.min(need, sav), i = Math.min(need - s0, inv), r = Math.min(need - s0 - i, ret), s = need - i - r;
        const ig = invTax < 1 ? i / (1 - invTax) : i, rg = retTax + pen < 1 ? r / (1 - retTax - pen) : r;
        return { gross: s + ig + rg + fee, tax: ig - i + (rg - r) * (retTax / ((retTax + pen) || 1)), pen: (rg - r) * (pen / ((retTax + pen) || 1)), fee };
      };
      const CCc = +d.cashClose || 0;
      const c = pull(P + CCc, +d.fees || 0);
      // Financing: the down payment and closing costs usually come from cash on hand (bank, home sale proceeds, a gift or a seller credit),
      // so nothing has to be sold. "From the same accounts" takes them from the accounts above instead, with any tax that brings.
      const f = +d.finSrc ? pull(Math.min(D + CC, P + CC), 0) : { gross: Math.min(D + CC, P + CC), tax: 0, pen: 0, fee: 0 };
      const g = Math.pow(1 + (+d.ret_r || 0) / 100, 1 / 12) - 1, t = (+d.deduct || 0) / 100, io = ioYrs(d), piAm = payLater(L, d.rate, d.term, io), n = d.term * 12, rm = d.rate / 1200;
      const cashV = [], finV = [], rows = [];
      let bal = L, fvPay = 0, paid = 0, intSum = 0, taxSave = 0;
      for (let m = 0; m <= MONTHS; m++) {
        if (m > 0 && m <= n && bal > 0) {
          const int = bal * rm, prin = io && m <= io * 12 ? 0 : Math.min(bal, piAm - int), net = int + prin - int * t;
          bal -= prin; intSum += int; taxSave += int * t; paid += net; fvPay = fvPay * (1 + g) + net;
        } else if (m > 0) fvPay *= 1 + g;
        const grow = Math.pow(1 + g, m);
        cashV.push(c.gross * grow - P); finV.push(f.gross * grow - P + fvPay + bal);
        if (m === d.years * 12) rows.push({ grow, bal, fvPay, paid, intSum, taxSave });
      }
      const h = d.years * 12, x = rows[0], costC = cashV[h], costF = finV[h], diff = costC - costF;
      const neg = (v) => (v < 0 ? "−" : "") + usd.format(Math.abs(v));
      const have = sav + inv + ret, short = P + CCc - have;
      sec.querySelector("#cashSav").textContent = known
        ? (short > 0.5 ? `Savings, investments and retirement add up to ${usd.format(have)}, ${usd.format(short)} short of the ${usd.format(P + CCc)} needed. The math treats the rest as coming from savings.` : "")
        : (P - inv - ret > 0 ? `The other ${usd.format(P - inv - ret)} comes from savings, with no tax or penalty to move it.` : "");
      const cov = sec.querySelector("#csCover");
      covered = short <= 0.5;
      cov.textContent = short > 0.5 ? `Still needed: ${usd.format(short)} of the ${usd.format(P + CCc)} (price plus closing costs).` : `Covered: ${usd.format(have)} for the ${usd.format(P + CCc)} needed${have - P - CCc > 0.5 ? `, with ${usd.format(have - P - CCc)} to spare` : ""}. The other questions are optional.`;
      cov.classList.toggle("short", short > 0.5); cov.classList.toggle("ok", short <= 0.5);
      sec.querySelectorAll(".cs-q").forEach((q) => { q.querySelector(".cs-optl").hidden = !(covered && STEPS[+q.dataset.step].opt); });
      if (typeof showStep === "function") showStep();
      sec.querySelectorAll(".cs-p").forEach((el, i) => { el.textContent = STEPS[i].p(); });
      // The same number can be in a question and in the full form: keep both showing it
      sec.querySelectorAll("[data-k]").forEach((el) => { if (el !== document.activeElement && el.dataset.row === undefined && d[el.dataset.k] !== undefined && String(el.value) !== String(d[el.dataset.k] ?? "")) el.value = d[el.dataset.k] ?? ""; });
      sec.querySelector("#cashH").textContent = `Over ${d.years} years`;
      sec.querySelector("#cashHl").innerHTML =
        hlBox("Cost of paying cash", neg(costC), `${usd.format(c.gross - P)} closing costs, taxes and fees + ${usd.format(c.gross * (x.grow - 1))} growth given up`, diff > 0 ? "" : "good") +
        hlBox("Cost of financing", neg(costF), `interest, closing costs and growth given up`, diff > 0 ? "good" : "") +
        // Stephanie 2026-12-12 asked how this number is found: it's the gap between the two costs above
        hlBox(diff > 0 ? "Financing saves" : "Paying cash saves", usd.format(Math.abs(diff)), `${neg(diff > 0 ? costC : costF)} − ${neg(diff > 0 ? costF : costC)}, over ${d.years} years`, "",
          `The difference between the two costs above. Each cost counts what you pay plus what the money could have earned at ${pct(+d.ret_r || 0, 2)} a year if it stayed invested. Paying cash: closing costs, taxes and fees to move the money, plus the growth the whole ${usd.format(c.gross)} gives up. Financing: interest, closing costs, and the growth given up on the down payment, closing costs and monthly payments, net of what you'd still owe. ${neg(diff > 0 ? costC : costF)} − ${neg(diff > 0 ? costF : costC)} = ${usd.format(Math.abs(diff))}, so ${diff > 0 ? "financing" : "paying cash"} costs that much less over ${d.years} years.`) +
        hlBox("Stays invested by financing", usd.format(Math.max(0, c.gross - f.gross)), `and keeps growing at ${pct(+d.ret_r || 0, 2)} a year`);
      const pctS = (v) => pct(v, 2);
      sec.querySelector("#cashSay").innerHTML = Math.abs(diff) < 1000
        ? `Over ${d.years} years the two come out about even, so it comes down to how much you value having the cash on hand.`
        : diff > 0
          ? `If the money earns about ${pctS(+d.ret_r || 0)} a year, <b>financing costs about ${usd.format(diff)} less</b> than paying cash over ${d.years} years, and you keep ${usd.format(Math.max(0, c.gross - f.gross))} working for you instead of tied up in the house.`
          : `With a ${pct(+d.rate)} rate and the money earning about ${pctS(+d.ret_r || 0)} a year, <b>paying cash costs about ${usd.format(-diff)} less</b> over ${d.years} years.${c.gross - P > 0 ? ` That's after ${usd.format(c.gross - P)} in taxes, penalties and fees to move the money.` : ""}`;
      const row = (l, a, b, cls = "") => `<tr class="${cls}"><td>${l}</td><td>${a}</td><td>${b}</td></tr>`;
      const dash = "–", m0 = (v) => v > 0.5 ? usd.format(v) : dash;
      sec.querySelector("#cashTable").innerHTML = `<thead><tr><th></th><th>Pay cash</th><th>Finance ${pct(+d.downPct || 0)} down</th></tr></thead><tbody>
        ${row("Money out of your accounts at closing", usd.format(c.gross), usd.format(f.gross))}
        ${row("Closing costs", m0(CCc) + (CCc ? "<br><small>title, recording, deed tax</small>" : ""), m0(CC) + (CC ? "<br><small>lender, title, recording</small>" : ""))}
        ${row("Taxes, penalties and fees to get the money out", m0(c.tax + c.pen + c.fee), m0(f.tax + f.pen) + (+d.finSrc ? "" : "<br><small>from cash on hand</small>"))}
        ${row(`Interest paid, ${d.years} yrs` + (t ? ", less tax savings" : ""), dash, m0(x.intSum - x.taxSave))}
        ${row(`Investment growth given up, ${d.years} yrs`, usd.format(c.gross * (x.grow - 1)) + "<br><small>on everything put into the house</small>", usd.format(f.gross * (x.grow - 1) + x.fvPay - x.paid) + "<br><small>on the down payment, closing costs and payments</small>")}
        ${row(`Total cost over ${d.years} years`, neg(costC), neg(costF), "strong")}
        ${row(io ? `Monthly payment (interest only for ${io} years)` : "Monthly principal and interest", dash, usd.format(payFirst(L, d.rate, d.term, io)) + (io ? ` <span class="est">then ${usd.format(piAm)}</span>` : ""))}
        ${row(`Loan balance at ${d.years} yrs`, dash, usd.format(x.bal))}</tbody>`;
      sec.querySelector("#cashHow").textContent = `Both sides start with the same money. Paying cash puts ${usd.format(c.gross)} into the house, so all of it stops growing. Financing puts in ${usd.format(f.gross)} and leaves ${usd.format(Math.max(0, c.gross - f.gross))} invested and growing; it pays interest instead.`;
      [...sec.querySelectorAll("#cashTable tbody tr.strong td")].slice(1).forEach((td, i) => { if ((i ? costF : costC) === Math.min(costC, costF)) td.classList.add("best"); });
      lineChart(sec.querySelector("#cashChart"), [{ color: "--s4", values: cashV }, { color: "--s1", values: finV }], h);
    };
    wireCalc(sec, d, compute, changed);
    showStep = () => {
      sec.querySelectorAll(".cs-q").forEach((q) => { q.hidden = +q.dataset.step !== step; });
      sec.querySelector("#csN").textContent = `question ${step + 1} of ${STEPS.length}`;
      sec.querySelector("#csBack").hidden = step === 0;
      const skip = covered && step < STEPS.length - 1 && STEPS.slice(step + 1, -1).every((x) => x.opt);
      sec.querySelector("#csNext").textContent = step === STEPS.length - 1 ? "See the comparison" : skip && step < STEPS.length - 2 ? "Next: expected return" : "Next";
      sec.querySelector("#csMore").hidden = !(skip && step < STEPS.length - 2);
    };
    const done = (scroll) => {
      d.stepsDone = true; sec.querySelector("#csBox").hidden = true; sec.querySelector(".cs-open").hidden = false; changed();
      if (scroll) { const h = sec.querySelector("#cashH"); if (window.tmcScrollTo) window.tmcScrollTo(h); else h.scrollIntoView({ behavior: "smooth", block: "start" }); }
    };
    const go = (to) => { step = to; showStep(); const f = sec.querySelector(`.cs-q[data-step="${step}"] input`); if (f) f.focus(); };
    sec.querySelector("#csMore").addEventListener("click", () => go(step + 1));
    sec.querySelector("#csNext").addEventListener("click", () => { if (covered && step < STEPS.length - 2 && STEPS.slice(step + 1, -1).every((x) => x.opt)) { go(STEPS.length - 1); return; } if (step < STEPS.length - 1) { step++; showStep(); const f = sec.querySelector(`.cs-q[data-step="${step}"] input`); if (f) f.focus(); } else done(true); });
    sec.querySelector("#csBack").addEventListener("click", () => { if (step > 0) { step--; showStep(); } });
    sec.querySelector("#csSkip").addEventListener("click", () => done(false));
    sec.querySelector("#csOpen").addEventListener("click", () => { d.stepsDone = false; step = 0; showStep(); sec.querySelector("#csBox").hidden = false; sec.querySelector(".cs-open").hidden = true; changed(); });
    showStep();
  }
};

const CALCS = { cow: COW, rvb: RVB, aff: AFF, debt: DEBT, amort: AMORT, arm: ARM, equity: EQUITY, invest: INVEST, cash: CASH };
// Shown as bubbles. Calculators without a module yet show as "coming soon".
const BUBBLES = [["compare", "Loan comparison"], ["cow", "Cost of waiting"], ["rvb", "Rent vs buy"], ["aff", "Affordability"],
  ["debt", "Debt consolidation"], ["amort", "Extra payments"], ["arm", "ARM vs fixed"], ["equity", "Equity & appreciation"], ["invest", "Investment property"], ["cash", "Cost of paying cash"]];
