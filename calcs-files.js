/* Client files (staff workspace + client links): what the renovation calculator taught us, for the other calculators (David 2026-12-31).
   1. A calculator added to a client's file starts from what the file knows. Everything else is blank: no sample balances, debts or rents.
   2. When a number it must have is missing, it says which one and shows no results, instead of running on a blank as if it were zero.
   3. It opens on the answer. The boxes fold into one "Your numbers" line, like Rent vs buy and Cost of waiting.
   The website calculators have their own version of 2 and 3 (compact.js). The renovation calculator has its own too (calcs-site5.js). */

// ---- 1. Where a calculator starts on a client's file (addCalc in workspace.html) ----
function fileStart(kind, b, own) {
  const nn = (v) => v === undefined || v === null ? "" : v, price = nn(own.value ?? b.price), home = nn(b.price);
  const taxes = (p) => +p > 0 ? { taxes: Math.round(p * 0.008), insurance: Math.round(p * 0.0055) } : { taxes: 0, insurance: 0 };
  const loan = +b.price > 0 && b.downPct != null ? Math.round(b.price * (1 - b.downPct / 100)) : "";
  switch (kind) {
    case "heloc": return { value: price, owed: nn(own.owed), curRate: nn(own.curRate), yrsLeft: nn(own.yrsLeft), cash: "" };
    case "keep": return { price, owed: nn(own.owed), curRate: nn(own.curRate), yrsLeft: nn(own.yrsLeft), rent: "", ...taxes(price) };
    case "debt": return { value: price, mBal: nn(own.owed), mRate: nn(own.curRate), mYears: nn(own.yrsLeft), rate: nn(b.rate), debts: [{ name: "Debt to pay off", kind: "revolving", bal: "", rate: "", pay: "", payoff: true }] };
    case "cow": return { price: home, rate: nn(b.rate), rateLater: +b.rate > 0 ? +(b.rate - 0.5).toFixed(3) : "", curBal: nn(own.owed), curRate: nn(own.curRate), curYears: nn(own.yrsLeft), newAmt: nn(own.owed) };
    case "rvb": return { price: home, rate: nn(b.rate), rent: nn(b.rent) };
    case "aff": return { income: "", debts: "", down: home === "" ? "" : Math.round(home * (b.downPct ?? 5) / 100), rate: nn(b.rate) };
    case "amort": return { loan, rate: nn(b.rate) };
    case "arm": return { loan, fixedRate: nn(b.rate), ...(+b.rate > 0 ? {} : { armRate: "" }) };
    case "equity": return { price: home, rate: nn(b.rate) };
    case "invest": return { price: home, rent: "", ...(+b.rate > 0 ? {} : { rate: "" }) };
    case "cash": return { price: home, rate: nn(b.rate) };
    case "dscr": return { price: home, rent: "", ...taxes(home) };
    case "buydown": case "offers": return { loan };
    case "close": return { price: home, ...(b.downPct != null ? { downPct: b.downPct } : {}) };
  }
  return {};
}

// ---- 2. What each calculator can't run without: [box, what we call it]. "0" after the name means zero is a real answer ----
const RATE_M = ["rate", "interest rate"], OWN_LOAN = (o, r, y) => (d) => d[o] !== "" && +d[o] === 0 ? [] : [[r, "current mortgage rate"], [y, "years left on the mortgage"]];
const FILE_MUST = {
  heloc: (d) => [["value", "home value"], ["owed", "mortgage balance", 0], ...OWN_LOAN("owed", "curRate", "yrsLeft")(d), ["cash", "cash you need"]],
  keep: (d) => [["price", "home value"], ["owed", "mortgage balance", 0], ...OWN_LOAN("owed", "curRate", "yrsLeft")(d), ["rent", "monthly rent"]],
  debt: (d) => [["value", "home value"], ["mBal", "mortgage balance", 0], ...OWN_LOAN("mBal", "mRate", "mYears")(d), ["rate", "new rate"]],
  cow: (d) => d.mode === "refi" ? [["curBal", "mortgage balance"], ["curRate", "current mortgage rate"], ["curYears", "years left on the mortgage"], ["newAmt", "new loan amount"], ["rateNow", "rate today"], ["rateHope", "rate you're hoping for"]] : [["price", "home price"], ["rate", "rate today"], ["rateLater", "rate if you wait"]],
  rvb: () => [["rent", "monthly rent"], ["price", "home price"], RATE_M],
  aff: () => [["income", "yearly income"], ["debts", "monthly debt payments (0 if none)", 0], ["down", "cash for the down payment", 0], RATE_M],
  amort: () => [["loan", "loan amount"], RATE_M],
  arm: () => [["loan", "loan amount"], ["fixedRate", "fixed rate"], ["armRate", "ARM starting rate"]],
  equity: (d) => d.mode === "bid" ? [["asking", "asking price"], ["value", "home's value"], RATE_M] : [["price", "purchase price"], RATE_M],
  invest: () => [["price", "purchase price"], RATE_M, ["rent", "monthly rent"]],
  cash: () => [["price", "home price"], RATE_M],
  dscr: () => [["price", "property price"], ["rent", "monthly rent"]],
  buydown: () => [["loan", "loan amount"]],
  offers: () => [["loan", "loan amount"], ["rateA", "offer A's rate"], ["rateB", "offer B's rate"]],
  close: () => [["price", "home price"]],
  points: () => [["price", "home price"], ["rateNo", "rate with no points"], ["rateYes", "rate with points"], ["cost", "cost of the points"]],
  power: () => [["loan", "loan amount"], RATE_M],
  bah: () => [["bah", "monthly allowance"], RATE_M],
  reinvest: () => [["monthly", "amount freed up each month"]]
};
const fileKind = (sec) => cardsOn() && FILE_MUST[sec.id.replace(/Sec$/, "")] ? sec.id.replace(/Sec$/, "") : "";
const mainBox = (sec, k) => sec.querySelector(`.calc-in input[data-k="${k}"]:not([data-list])`) || sec.querySelector(`input[data-k="${k}"]:not([data-list])`);
function fileMiss(sec, kind, d) {
  const miss = FILE_MUST[kind](d).filter(([k, , zero]) => {
    const box = mainBox(sec, k), v = d[k];
    if (box && box.value === "" && !box.disabled) return true; // a box someone emptied counts as not answered
    return v === "" || v === null || v === undefined || (zero === 0 ? false : !(+v > 0));
  });
  if (kind === "debt" && !d.debts.some((x) => x.payoff && +x.bal > 0)) miss.push(["", "debts to pay off"]);
  return miss;
}
function fileGate(sec, d) {
  const kind = fileKind(sec); if (!kind) return;
  const miss = fileMiss(sec, kind, d), must = sec.querySelector("[data-filemust]"), was = !must.hidden, staff = document.body.matches(".app:not(.readonly)");
  sec.classList.toggle("need-must", !!miss.length);
  FILE_MUST[kind](d).forEach(([k]) => { const b = mainBox(sec, k), f = b && b.closest(".f"); if (f) f.classList.toggle("need-box", miss.some((m) => m[0] === k)); });
  must.hidden = !miss.length && !was; must.classList.toggle("rn-ready", !miss.length);
  if (miss.length) {
    sec.querySelectorAll(".highlights").forEach((h) => { h.innerHTML = ""; }); // nothing worked out from a blank reaches a summary or the chat
    const names = miss.map((m) => m[1]);
    must.style.minHeight = "";
    must.innerHTML = `<b>To see the results, add the ${names.join(", ").replace(/, ([^,]*)$/, " and $1")}.</b>${staff ? "<span>If you share it like this, your client is asked for it too.</span>" : ""}`;
  } else if (was) { must.style.minHeight = must.offsetHeight + "px"; must.innerHTML = "<b>That's all it needs. Your results are below.</b>"; } // stays put, so the boxes don't jump while someone types
}

// ---- 3. The one line the boxes fold into ----
const M$ = (k, t) => (d) => +d[k] > 0 && `<b>${usd.format(+d[k])}</b> ${t}`, P$ = (k, t, pre = "") => (d) => +d[k] > 0 && `${pre}${pct(+d[k])}${t ? " " + t : ""}`;
const fileOwed = (o, r) => (d) => d[o] !== "" && +d[o] === 0 ? "no mortgage" : +d[o] > 0 && `<b>${usd.format(+d[o])}</b> owed${+d[r] > 0 ? ` at ${pct(+d[r])}` : ""}`;
const DOWN = P$("downPct", "down");
const FILE_LINE = {
  heloc: [M$("value", "home"), fileOwed("owed", "curRate"), M$("cash", "cash"), P$("helocRate", "", "HELOC "), P$("coRate", "", "cash-out ")],
  keep: [M$("price", "home"), fileOwed("owed", "curRate"), M$("rent", "rent")],
  debt: [M$("value", "home"), fileOwed("mBal", "mRate"), (d) => { const t = d.debts.filter((x) => x.payoff).reduce((a, x) => a + (+x.bal || 0), 0); return t > 0 && `<b>${usd.format(t)}</b> in debts`; }, P$("rate", "", "new rate ")],
  aff: [M$("income", "income"), (d) => d.debts !== "" && `<b>${usd.format(+d.debts || 0)}</b> debts a month`, M$("down", "down"), P$("rate", "rate")],
  amort: [M$("loan", "loan"), P$("rate", "rate"), M$("extra", "extra a month"), M$("yearly", "extra a year"), M$("lump", "one time")],
  arm: [M$("loan", "loan"), P$("fixedRate", "fixed"), P$("armRate", "ARM"), (d) => `fixed for ${d.fixedYrs} years`],
  equity: [(d) => d.mode === "bid" ? M$("asking", "asking")(d) : M$("price", "home")(d), (d) => d.mode === "bid" && M$("over", "over")(d), DOWN, P$("rate", "rate")],
  invest: [M$("price", "property"), DOWN, P$("rate", "rate"), M$("rent", "rent")],
  cash: [M$("price", "home"), P$("downPct", "down if financing"), P$("rate", "rate")],
  dscr: [M$("price", "property"), DOWN, P$("rate", "rate"), M$("rent", "rent")],
  buydown: [M$("loan", "loan"), P$("rate", "rate")],
  offers: [M$("loan", "loan"), P$("rateA", "", "offer A "), P$("rateB", "", "offer B ")],
  close: [M$("price", "home"), DOWN, M$("sellerCredit", "seller credit")],
  points: [M$("price", "home"), P$("rateNo", "with no points"), P$("rateYes", "with points")],
  power: [M$("loan", "loan"), P$("rate", "rate")],
  bah: [M$("bah", "allowance"), P$("rate", "rate")],
  reinvest: [M$("monthly", "a month"), M$("lump", "one time")]
};
// Before the first run of a calculator: its bar and the "what's missing" box go on top
function fileBar(sec, d) {
  const kind = fileKind(sec); if (!kind) return;
  if (!sec.querySelector(".in-bar")) sec.insertAdjacentHTML("afterbegin", foldBar("Your numbers"));
  sec.querySelector(".in-bar").insertAdjacentHTML("afterend", '<div class="rate-ask" data-filemust role="status" hidden></div>');
  if (fileMiss(sec, kind, d).length) calcFold.set(d, false); // something is missing: start with the boxes open
}
function fileLine(sec, d) { const kind = fileKind(sec); if (kind && FILE_LINE[kind]) foldLine(sec, FILE_LINE[kind].map((f) => f(d))); }

// ---- Long tables sit behind "See the details" on every version, and still print ----
const tableMore = (inner, what) => `<details class="good-know tbl-more"><summary>See the details${what ? `, ${what}` : ""}</summary>${inner}</details>`;
document.addEventListener("toggle", (e) => { if (e.target.matches && e.target.matches(".tbl-more")) window.dispatchEvent(new Event("resize")); }, true); // fit the table once it can be measured
let printOpened = [];
window.addEventListener("beforeprint", () => { printOpened = [...document.querySelectorAll(".tbl-more:not([open])")]; printOpened.forEach((x) => { x.open = true; }); });
window.addEventListener("afterprint", () => { printOpened.forEach((x) => { x.open = false; }); printOpened = []; });
