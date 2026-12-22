/* The home report's numbers (David 2026-12-21). Used by home-report.html (the client's page), home-reports.html (Stephanie's
   list) and tests/home-report.test.js. No page code here, so every number can be checked on its own.
   facts: what we know about the home and loan. state: what the client tried, saved or told us. */
(function (root) {
  const month = (iso) => { const [y, m] = String(iso || "").split("-").map(Number); return y && m ? y * 12 + m - 1 : null; };
  const payment = (loan, rate, years) => { const r = rate / 1200, n = years * 12; return r ? loan * r / (1 - Math.pow(1 + r, -n)) : loan / n; };
  // What's owed after k regular payments
  function owed(f, k) {
    if (!f.loan) return 0;
    const n = f.years * 12; k = Math.max(0, Math.min(n, k));
    const r = f.rate / 1200, p = payment(f.loan, f.rate, f.years);
    return Math.max(0, r ? f.loan * Math.pow(1 + r, k) - p * (Math.pow(1 + r, k) - 1) / r : f.loan - p * k);
  }
  // The balance they typed, moved forward by the regular payments made since they typed it
  function typed(f, s) {
    if (!f.loan) return s.bal;
    const n = Math.max(0, month(f.asof) - (month(s.bal_at) ?? month(f.asof))), r = f.rate / 1200, p = payment(f.loan, f.rate, f.years);
    let b = Math.min(s.bal, f.loan); for (let i = 0; i < n && b > 0; i++) b = Math.max(0, b + b * r - p);
    return b;
  }
  const paidMonths = (f) => { const a = month(f.asof), s = month(f.first_pay); return a == null || s == null ? 0 : Math.max(0, Math.min(f.years * 12, a - s + 1)); };
  // Months and interest left on a balance at a monthly payment
  function payoff(balance, rate, pay) {
    const r = rate / 1200; let b = balance, months = 0, interest = 0;
    if (b <= 0) return { months, interest };
    if (pay <= b * r) return null;
    while (b > .01 && months < 1200) { const i = b * r; interest += i; b += i - pay; months++; }
    return { months, interest };
  }
  // Does an estimate need a person to look before it goes out? Returns the reason, or "".
  function holdReason(f) {
    if (!f.value) return "No value came back for this home";
    const since = month(f.asof) - month(f.bought);
    if (f.price && since <= 24 && f.value < f.price * .92) return `Value is ${Math.round((1 - f.value / f.price) * 100)}% under what they paid ${since} months ago`;
    if (f.last_value && Math.abs(f.value / f.last_value - 1) > .08) return `Value moved ${Math.round(Math.abs(f.value / f.last_value - 1) * 100)}% ${f.value > f.last_value ? "up" : "down"} in one month`;
    return "";
  }
  // The refinance line: "keep", "look" (worth asking) or "wait". market = this week's average 30-year rate.
  function refi(f, market) {
    if (!f.loan || !f.rate || !market) return "";
    if (f.rate <= market - .5) return "keep";
    return f.rate >= market + .75 ? "look" : "wait";
  }
  // Mortgage insurance: "", "ask" (may be able to), "wait", or "fha"
  function insurance(f, owe, value, age) {
    if (!f.mi) return "";
    if (f.mi === "fha") return "fha";
    if (f.price && owe <= f.price * .8) return "ask";
    return age >= 24 && owe <= value * (age >= 60 ? .8 : .75) ? "ask" : "wait";
  }
  function view(f, s, market) {
    s = s || {};
    const k = paidMonths(f), age = Math.max(0, month(f.asof) - month(f.bought));
    const value = f.value * (1 + (s.adj || 0) / 100), known = !!f.loan || f.loan === 0 || s.bal > 0;
    const regular = owed(f, k), owe = s.bal > 0 ? typed(f, s) : regular;
    const step = f.loan && k > 0 ? owed(f, k - 1) - regular : 0, yours = value - owe;
    const parts = f.price && f.loan ? { down: f.price - f.loan, paid: f.loan - owe, grew: value - f.price } : null;
    const change = f.last_value ? f.value - f.last_value : null;
    // Value and loan once a year, for the picture; the last point is today
    let years = null;
    if (Array.isArray(f.values) && f.values.length > 1 && f.loan && f.price) {
      const n = f.values.length;
      years = f.values.map((v, i) => { const last = i === n - 1, back = (n - 1 - i) * 12; return { value: last ? value : v, owe: last ? owe : owed(f, k - back), year: Math.floor(month(f.asof) / 12) - (n - 1 - i) }; });
    }
    const p = f.loan ? payment(f.loan, f.rate, f.years) : 0;
    return { months: k, age, value, owe, known, yours, step, parts, change, moved: !!(s.adj || s.bal), years, payment: p, ltv: value ? owe / value : 0,
      room: Math.max(0, value * .8 - owe), refi: refi(f, market), insurance: insurance(f, owe, value, age) };
  }
  // Extra each month: how much sooner, and the interest it saves
  function extra(f, s, amount) {
    if (!f.loan) return null;
    const v = view(f, s), a = payoff(v.owe, f.rate, v.payment), b = payoff(v.owe, f.rate, v.payment + (amount || 0));
    return a && b ? { months: a.months - b.months, interest: a.interest - b.interest } : null;
  }
  // A saved plan: months ahead by now, if they've sent the extra every month since they saved it
  function ahead(f, s) {
    if (!f.loan || !s || !s.plan || !s.plan_at) return 0;
    const n = Math.max(0, month(f.asof) - month(s.plan_at)); if (!n) return 0;
    const r = f.rate / 1200, p = payment(f.loan, f.rate, f.years), now = view(f, s).owe;
    const saved = s.plan * (r ? (Math.pow(1 + r, n) - 1) / r : n), a = payoff(now, f.rate, p), b = payoff(Math.max(0, now - saved), f.rate, p);
    return a && b ? a.months - b.months : 0;
  }
  // The next round number to get under, and when regular payments get there
  function milestone(f, s) {
    if (!f.loan) return null;
    const v = view(f, s); if (v.owe <= 0) return null;
    const size = v.owe > 100000 ? 50000 : 25000; let goal = Math.floor((v.owe - 1) / size) * size;
    if (goal <= 0) return { goal: 0, at: null };
    const r = f.rate / 1200; let b = v.owe, n = 0; while (b > goal && n < 600) { b += b * r - v.payment; n++; }
    const m = month(f.asof) + n; return { goal, at: `${Math.floor(m / 12)}-${String(m % 12 + 1).padStart(2, "0")}` };
  }
  // Why Stephanie might call, most important first: { when, why } or null
  function call(f, s, events, market) {
    s = s || {}; events = events || [];
    if (s.sold) return { when: "This week", why: "Says they sold this home", rank: 2 };
    if (s.answer === "move") return { when: "Today", why: "Said “maybe a move” this year", rank: 0 };
    if (s.answer === "project") return { when: "Today", why: "Said they're planning a project", rank: 1 };
    const tried = new Set(events.filter((e) => e.kind === "extra" || e.kind === "plan").map((e) => String(e.created_at).slice(0, 7)));
    if (tried.size >= 3) return { when: "This week", why: `Tried extra payments in ${tried.size} different months. Ask how the payoff plan is going.`, rank: 3 };
    if (refi(f, market) === "look") return { when: "This week", why: "Their rate is well above today's average. A refinance may be worth a look.", rank: 4 };
    if (s.adj >= 5) return { when: "This week", why: `Moved their value up ${s.adj}%. They may have remodeled.`, rank: 5 };
    if (view(f, s, market).insurance === "ask") return { when: "This month", why: "May be able to ask about dropping mortgage insurance", rank: 6 };
    return null;
  }
  const api = { month, payment, owed, paidMonths, payoff, holdReason, refi, insurance, view, extra, ahead, milestone, call };
  if (typeof module !== "undefined") module.exports = api; else root.HomeMath = api;
})(this);
