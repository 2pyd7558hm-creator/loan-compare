/* The Loan Estimate check: reading, math and the answer (loan-check.html draws it). No page code here, so tests can run it in Node.
   Reading happens in the borrower's own browser. Only the fields in readLE's result can come out: never a name, street,
   loan number or lender. */
(function (root) {
  "use strict";
  const STATES = "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR GU VI AS MP".split(" ");

  /* ---- Math ---- */
  const pmt = (L, r, n) => { const i = r / 1200; return Math.round((i ? L * i / (1 - Math.pow(1 + i, -n)) : L / n) * 100) / 100; };
  const bal = (L, r, n, m) => { const i = r / 1200, p = pmt(L, r, n); return i ? L * Math.pow(1 + i, m) - p * (Math.pow(1 + i, m) - 1) / i : L - p * m; };
  const interest = (L, r, n, m) => pmt(L, r, n) * m - (L - bal(L, r, n, m));
  const cost5 = (L, r, n, fees) => fees + interest(L, r, n, 60);
  const aprOf = (L, r, n, charges, mi, miMonths) => {
    const p = pmt(L, r, n); let lo = 0, hi = 30;
    for (let k = 0; k < 60; k++) { const a = (lo + hi) / 2, i = a / 1200; let v = 0; for (let m = 1; m <= n; m++) v += (p + (m <= miMonths ? mi : 0)) / Math.pow(1 + i, m); if (v > L - charges) lo = a; else hi = a; }
    return (lo + hi) / 2;
  };

  /* ---- Reading the PDF's text ---- */
  const NUM = /^[–—\-+ ]*\$?\s*[\d,]+(?:\.\d+)?\s*%?$/, val = (s) => +s.replace(/[^\d.]/g, "");
  // One page's pieces of text -> lines, top to bottom. Pieces that touch are one word split by the lender's software.
  function toLines(items) {
    const rows = [];
    for (const i of items.filter((i) => i.str && i.str.trim()).map((i) => ({ s: i.str.trim(), x: i.transform[4], y: i.transform[5], w: i.width || 0, h: Math.abs(i.transform[3]) || 9, lead: /^\s/.test(i.str), trail: /\s$/.test(i.str) })).sort((a, b) => b.y - a.y || a.x - b.x)) {
      const l = rows.find((l) => Math.abs(l.y - i.y) < 3.5); if (l) l.i.push(i); else rows.push({ y: i.y, i: [i] });
    }
    for (const l of rows) {
      l.i.sort((a, b) => a.x - b.x);
      l.i = l.i.reduce((out, i) => {
        const p = out[out.length - 1], gap = p ? i.x - (p.x + p.w) : 99;
        if (p && !p.trail && !i.lead && gap < i.h * 0.12 && gap > -i.h * 0.5) { p.s += i.s; p.w = i.x + i.w - p.x; p.trail = i.trail; } else out.push({ ...i });
        return out;
      }, []);
      l.t = l.i.map((i) => i.s).join(" ").replace(/\s+/g, " ");
    }
    return rows;
  }
  // The number to the right of a label, before the next label on that line (forms have two columns). undefined = no such label, null = blank
  function right(lines, re) {
    let found;
    for (const l of lines || []) for (let a = 0; a < l.i.length; a++) {
      let t = "";
      for (let b = a; b < Math.min(l.i.length, a + 12); b++) {
        t = (t + " " + l.i[b].s).trim();
        const inline = re.exec(t); if (!inline) continue;
        const rest = t.slice(inline.index + inline[0].length).trim();
        if (rest && NUM.test(rest) && /\d/.test(rest)) return val(rest);
        for (const k of l.i.slice(b + 1)) {
          if (NUM.test(k.s) && /\d/.test(k.s)) return val(k.s);
          if (/[A-Za-z]{2}/.test(k.s) && !/^\(/.test(k.s)) break;
        }
        found = null; b = 99;
      }
    }
    return found;
  }
  const between = (v, lo, hi) => typeof v === "number" && v >= lo && v <= hi ? v : null;

  function readPages(pages) {
    const L = pages.map(toLines), T = L.map((p) => p.map((l) => l.t).join("\n"));
    if (T.join("").replace(/\s/g, "").length < 200) return { ok: false, why: "no_text" };
    const p1 = T.findIndex((t) => /Loan Terms/i.test(t) && /Projected Payments/i.test(t) && /Loan Estimate/i.test(t) && !/This form is a statement of final/i.test(t));
    if (p1 < 0) return { ok: false, why: T.some((t) => /Closing Disclosure/i.test(t) && /Loan Terms/i.test(t)) ? "closing_disclosure" : "not_a_loan_estimate" };
    const after = (re) => { for (let i = p1; i < Math.min(T.length, p1 + 5); i++) if (re.test(T[i])) return i; return -1; };
    const p2 = after(/Origination Charges/i), p3 = after(/Annual Percentage Rate/i), t1 = T[p1];
    const m = (re) => { const r = re.exec(t1); return r ? r[1] : null; }, R = (re, pg) => right(L[pg], re);
    const mark = "(?:[☒☑✓✔✗✘■\\u2718]|(?<![A-Za-z])[xX])\\s*[☐□]?\\s*";
    const types = ["Conventional", "FHA", "VA"].filter((k) => new RegExp(mark + k + "\\b").test(t1));
    const no = new RegExp(mark + "NO\\b").test(t1), yes = new RegExp(mark + "YES,?\\s*until").test(t1);
    const states = [...t1.matchAll(/\b([A-Z]{2})\.?,?\s+\d{5}(?:-\d{4})?\b/g)].map((x) => x[1]).filter((s) => STATES.includes(s));
    const loan = between(R(/^Loan Amount$/i, p1), 10000, 20e6), ptLine = p2 < 0 ? undefined : R(/\(Points\)$/i, p2);
    const A = p2 < 0 ? null : between(R(/^A\s?\. ?Origination Charges$/i, p2), 0, 200000);
    const o = {
      ok: true, issued: m(/DATE ISSUED\s+(\d{1,2}\/\d{1,2}\/\d{2,4})/i), term: between(+m(/LOAN TERM\s+(\d+)\s*(?:years|yrs?)/i), 5, 50),
      price: between(R(/^SALE PRICE$|^Appraised Value$|^Appraised Prop\S* Value$|^Estimated Prop\S* Value$|^Prop\S* Value$/i, p1), 10000, 50e6),
      purpose: m(/PURPOSE\s+(Purchase|Refinance|Construction|Home Equity Loan)/i), product: m(/PRODUCT\s+([^\n]*?(?:Fixed Rate|Adjustable Rate|Step Rate))/i),
      type: types.length === 1 ? types[0] : null, locked: yes === no ? null : yes,
      state: states.length ? states[states.length - 1] : null,
      loan, rate: between(R(/^Interest Rate$/i, p1), 0.5, 25), pi: between(R(/^Monthly Principal (?:&|and) Interest$/i, p1), 20, 200000),
      mi: between(R(/^Mortgage Insurance$/i, p1), 0, 20000) || 0, A, points: A !== null && ptLine ? between(ptLine, 0, A) || 0 : 0,
      credits: p2 < 0 ? 0 : between(R(/^Lender Credits$/i, p2), 0, 200000) || 0, cash: between(R(/^Estimated Cash to Close$/i, p1), 0, 20e6),
      apr: p3 < 0 ? null : between(R(/^Annual Percentage Rate(?: \(APR\))?$/i, p3), 0.5, 30),
      penalty: /Prepayment Penalty\s+YES/i.test(t1), balloon: /Balloon Payment\s+YES/i.test(t1)
    };
    // Check it against itself: the payment must match the loan, rate and term, or the page asks instead of guessing
    o.adds_up = !!(o.loan && o.rate && o.term && o.pi) && Math.abs(pmt(o.loan, o.rate, o.term * 12) - o.pi) < 1.01;
    return o;
  }
  // pdfjs: the library; worker: one PDFWorker the page made up front. Loan Estimates often sit inside a big disclosure package, so look through it.
  async function readLE(pdfjs, data, worker) {
    let task; const pages = [];
    try {
      task = pdfjs.getDocument({ data, worker, disableFontFace: true, useSystemFonts: false, stopAtErrors: false });
      const doc = await task.promise;
      for (let n = 1; n <= Math.min(doc.numPages, 80); n++) {
        pages.push((await (await doc.getPage(n)).getTextContent()).items);
        const k = pages.length, r = k >= 3 && readPages(pages); // stop as soon as all three pages are in
        if (r && r.ok && r.apr && r.A !== null) return r;
      }
      return readPages(pages);
    } catch (e) {
      return { ok: false, why: e && e.name === "PasswordException" ? "password" : "not_a_pdf" };
    } finally { if (task) task.destroy().catch(() => {}); }
  }

  /* ---- The answer ---- */
  // Rates change all the time, often more than once a day, so an offer is compared with the average rate people locked on the day the
  // Loan Estimate was WRITTEN, never with today (David 2026-12-22). The average is the market's, not our rate.
  // n: the numbers (loan, rate, term, fees = points + lender fees, credits, points, price, type, purpose, state, apr, locked, issued, odd)
  // q: score "740" | "680" | "620" | "500" | "0", live "yes" | "no", close "soon" | "ok" | "none"
  // cfg: loan-check.json; daily: rates-daily.json; where: "ours" | "teammate" | "not_licensed" | "unknown"
  function isoDate(s) {
    const r = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(String(s || "").trim()) || (/^(\d{4})-(\d\d)-(\d\d)$/.exec(s || "") || []).length && [0, s.slice(5, 7), s.slice(8, 10), s.slice(0, 4)];
    if (!r) return null; const y = +r[3] < 100 ? 2000 + +r[3] : +r[3], d = new Date(Date.UTC(y, r[1] - 1, +r[2]));
    return d.getUTCMonth() === r[1] - 1 && d.getUTCDate() === +r[2] ? d.toISOString().slice(0, 10) : null;
  }
  const apart = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5;
  // Which daily averages fit this loan. Conventional 30-year goes by score and down payment; the others have one average for everyone.
  function keysFor(n, q) {
    if (!["740", "680", "620"].includes(q.score)) return null;
    if (n.type === "Conventional" && n.term === 30) { const s = n.loan / n.price <= 0.8001 ? "le80_" : "gt80_"; return q.score === "680" ? [s + "680", s + "700", s + "720"] : [s + q.score]; }
    return n.type === "Conventional" && n.term === 15 && q.score === "740" ? ["c15"] : n.term === 30 && n.type === "FHA" ? ["fha30"] : n.term === 30 && n.type === "VA" ? ["va30"] : null;
  }
  function onDay(daily, keys, iso) { // that day's average, or the last business day before it
    const day = Object.keys(daily.days).filter((d) => d <= iso).sort().pop(); if (!day || apart(day, iso) > 5) return null;
    const v = keys.map((k) => daily.days[day][daily.keys.indexOf(k)]).filter((x) => typeof x === "number");
    return v.length === keys.length ? { day, rate: v.reduce((a, x) => a + x, 0) / v.length } : null;
  }
  // One score group can jump around from day to day with who happened to lock, so "rates went up/down" uses everyone's average
  const broad = (keys) => keys[0].includes("0_") ? ["c30"] : keys;
  function market(n, q, cfg, daily) {
    if (!cfg || cfg.compare !== true || !daily || !daily.days || n.odd || q.live !== "yes") return null;
    if (n.purpose !== "Purchase" || !n.price || n.loan > n.price * 1.04 || n.loan > cfg.max_loan) return null;
    const keys = keysFor(n, q), iso = isoDate(n.issued); if (!keys || !iso) return null;
    const then = onDay(daily, keys, iso); if (!then) return null;
    const first = onDay(daily, broad(keys), iso), last = onDay(daily, broad(keys), daily.asof), N = n.term * 12;
    return { rate: then.rate, day: then.day, issued: iso, fees: cfg.fees, pi: pmt(n.loan, then.rate, N), cost: cost5(n.loan, then.rate, N, cfg.fees),
      byScore: keys[0].includes("0_"), since: first && last && last.day > first.day ? { day: last.day, change: last.rate - first.rate } : null };
  }
  function decide(n, q, cfg, daily, where) {
    const N = n.term * 12, net = n.fees - (n.credits || 0);
    const yours = { rate: n.rate, apr: n.apr, fees: net, pi: n.odd && n.pi ? n.pi : pmt(n.loan, n.rate, N), cost: n.odd ? null : cost5(n.loan, n.rate, N, net) };
    const asks = [];
    if (n.points > 0) asks.push("What’s my rate with no points?");
    if (n.locked === false) asks.push("When can we lock it?");
    if (n.penalty) asks.push("Can we take off the prepayment penalty?");
    if (n.locked && q.close === "soon") asks.push("Is my rate locked through closing?");
    asks.push("Which lender fees can come down?");
    const out = { yours, asks: asks.slice(0, 3), where }, avg = market(n, q, cfg, daily);
    if (avg) {
      // Rates move during the day and the average includes some people who paid points, so a gap only counts past a quarter percent
      const gap = yours.cost - avg.cost, step = (r) => interest(n.loan, avg.rate + r, N, 60) - interest(n.loan, avg.rate, N, 60);
      const more = { ...out, avg, gap };
      if (gap <= step(0.25)) return { ...more, kind: "good", less: gap < -step(0.125) };
      if (q.close !== "soon") return { ...more, kind: "second", points: n.points > gap / 2 };
      return { ...more, kind: "soon" };
    }
    return { ...out, kind: q.close === "soon" ? "soon" : "her" };
  }

  /* ---- Stephanie's price, beside theirs (loan-checks.html makes it, loan-check.html?k= shows it) ---- */
  // Our APR, when everything it needs is known. null = she types it from her pricing instead.
  function ourApr(n, rate, charges) {
    const N = n.term * 12, fha = n.type === "FHA", down = n.price ? 100 - n.loan / (fha ? 1.0175 : 1) / n.price * 100 : null;
    if (n.odd || down === null || !(n.type === "Conventional" || fha) || (fha || down < 19.95) && !(n.mi > 0)) return null;
    let miM = 0; if (n.mi > 0) { if (fha) miM = down >= 9.95 ? 132 : N; else for (miM = 1; miM < N && bal(n.loan, rate, N, miM) > 0.78 * n.price; miM++); }
    return aprOf(n.loan, rate, N, charges + (fha ? n.loan - n.loan / 1.0175 : 0) + n.loan * rate / 36500 * 15, n.mi || 0, miM);
  }
  function priced(n, a) {
    const N = n.term * 12, net = n.fees - (n.credits || 0), fees = a.points + a.fees;
    const yours = { rate: n.rate, apr: n.apr, fees: net, pi: n.odd && n.pi ? n.pi : pmt(n.loan, n.rate, N), cost: n.odd ? null : cost5(n.loan, n.rate, N, net) };
    const ours = { rate: a.rate, apr: a.apr, fees, pi: pmt(n.loan, a.rate, N), cost: cost5(n.loan, a.rate, N, fees) };
    const gap = yours.cost === null ? null : yours.cost - ours.cost;
    return { yours, ours, gap, kind: gap === null ? "look" : gap > 500 ? "less" : gap < -500 ? "keep" : "same" };
  }
  // How the average moved between two days, for this loan (null when we can't tell)
  function movedSince(n, q, daily, to) {
    const keys = daily && daily.days && n.price && keysFor(n, q), iso = isoDate(n.issued); if (!keys || !iso) return null;
    const a = onDay(daily, broad(keys), iso), b = onDay(daily, broad(keys), to); return a && b && b.day > a.day ? b.rate - a.rate : null;
  }
  // She prices it herself, and lenders post rates on weekday mornings. Say that, never a number of hours (David 2026-12-22).
  function whenShe(now) {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", weekday: "short", hour: "numeric", hourCycle: "h23" }).formatToParts(now).map((x) => [x.type, x.value])), h = +p.hour, wk = p.weekday;
    const end = wk === "Sat" || wk === "Sun" || wk === "Fri" && h >= 17;
    if (!end && h >= 8 && h < 17) return "She looks up today’s rate for you herself, between clients.";
    return `She looks up the rate for you herself. Lenders post new ones on weekday mornings, so she’ll price yours once they’re out ${end ? "Monday" : h < 8 ? "this morning" : "tomorrow"}.`;
  }

  const api = { STATES, pmt, bal, interest, cost5, aprOf, toLines, readPages, readLE, isoDate, market, decide, ourApr, priced, movedSince, whenShe };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.LoanCheck = api;
})(typeof window !== "undefined" ? window : globalThis);
