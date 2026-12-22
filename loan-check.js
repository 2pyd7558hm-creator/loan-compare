/* The Loan Estimate check: reading, math and Stephanie's comparison (loan-check.html and loan-checks.html draw them). No page code here, so tests can run it in Node.
   Reading happens in the borrower's own browser. Only the fields in readLE's result can come out: never a street,
   loan number or lender. The applicants' names fill in the send form (David 2026-12-22) and leave only if they press Send. */
(function (root) {
  "use strict";
  const STATES = "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR GU VI AS MP".split(" ");

  /* ---- Math ---- */
  const pmt = (L, r, n) => { const i = r / 1200; return Math.round((i ? L * i / (1 - Math.pow(1 + i, -n)) : L / n) * 100) / 100; };
  const bal = (L, r, n, m) => { const i = r / 1200, p = pmt(L, r, n); return i ? L * Math.pow(1 + i, m) - p * (Math.pow(1 + i, m) - 1) / i : L - p * m; };
  const interest = (L, r, n, m) => pmt(L, r, n) * m - (L - bal(L, r, n, m));
  const costOver = (L, r, n, fees, years) => fees + interest(L, r, n, Math.min(n, years * 12));
  // Paying x extra a month: how many months until it's gone, all the interest, and the first month the balance is down to `line`
  function payoff(L, r, n, x, line) {
    const i = r / 1200, p = pmt(L, r, n) + (x || 0); let b = L, int = 0, m = 0, hit = null;
    while (b > 0.005 && m < n) { const z = b * i; int += z; b = Math.max(0, b + z - p); m++; if (hit === null && b <= line) hit = m; }
    return { months: m, interest: int, hit };
  }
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

  // "Pat Example and Sam Example" from the Applicants box on page 1 (a Closing Disclosure says Borrower). "" when unsure: they type it instead.
  // Lenders lay the box out differently: beside or below the label, word by word, all caps, "Last, First", or the address on the same line.
  const squash = (s) => s.replace(/[\s:.]+/g, "").toUpperCase();
  function labels(lines, re) { // every place a label starts, even when its words came apart
    const out = [];
    for (const l of lines) for (let a = 0; a < l.i.length; a++) {
      if (a && re.test(squash(l.i[a - 1].s))) continue;
      for (let b = a, t = ""; b < Math.min(l.i.length, a + 12); b++) { t += squash(l.i[b].s); if (re.test(t)) { out.push({ l, x: l.i[a].x, y: l.y, end: l.i[b].x, a, b }); break; } if (t.length > 24) break; }
    }
    return out;
  }
  const WHO = /^(?:CO-?)?(?:APPLICANT|BORROWER)(?:\(S\)|S)?$/, WHO_IN = /^\s*(?:APPLICANT|BORROWER)(?:\(S\)|S)?\s*:?\s+(?!signature)(\S.*)$/i;
  const SIDE = /^(?:LOAN(?:TERM|TYPE|ID|INFORMATION)|PURPOSE|PRODUCT|RATELOCK)/, BELOW = /^(?:PROPERTY|SALEPRICE|APPRAISED|EST(?:IMATED)?PROP|PROPVALUE|SELLER|LENDER|LOANTERMS)/;
  const one = (s) => s.trim().split(/\s+/).length === 1;
  function people(text) { // one block of text -> names, or null when any part doesn't look like a name
    const out = [];
    for (const c of text.split(/\n|;|\/|\s+(?:and|&)\s+/i).map((s) => s.replace(/^(?:and|&)\s+/i, "").replace(/\s*\b(?:aka|a\.k\.a\.?|fka|nka)\b.*$/i, "").replace(/[,\s]+$/, "").trim()).filter(Boolean)) {
      const p = c.split(/,(?!\s*(?:Jr|Sr|I{2,3}|IV)\b)\s*/i).map((s) => s.trim()).filter(Boolean);
      if (p.length === 2 && one(p[0])) out.push(`${p[1]} ${p[0]}`); else out.push(...p); // "Smith, John"
    }
    const good = (s) => /^\p{L}[\p{L}\p{M}'’., -]{0,48}$/u.test(s) && s.split(/\s+/).length <= 6 && !/\b(trust|llc|inc|corp|bank|lender|property|applicants?|borrowers?|company|street|avenue|drive|suite|unit|apt)\b/i.test(s);
    return out.length && out.length <= 4 && out.every(good) && !one(out[out.length - 1]) && (!one(out[0]) || out.length > 1) ? out : null;
  }
  function namesOn(lines) {
    const at = [...labels(lines, WHO), ...lines.flatMap((l) => l.i.map((i, a) => ({ l, x: i.x, y: l.y, end: i.x, a, b: a, rest: (WHO_IN.exec(i.s) || [])[1] })).filter((i) => i.rest))].sort((a, b) => b.y - a.y);
    for (const L of at) {
      const side = Math.min(L.x + 290, ...labels(lines, SIDE).filter((s) => s.x > L.x + 60 && Math.abs(s.y - L.y) < 160).map((s) => s.x));
      const low = Math.max(L.y - 100, ...labels(lines, BELOW).filter((s) => s.y < L.y - 3.5 && Math.abs(s.x - L.x) < 20).map((s) => s.y + 3.5));
      let first = "", more = [], addr = false, seen = false;
      for (const l of lines.filter((l) => l.y <= L.y + 5 && l.y > low)) {
        const s = [l === L.l && L.rest || "", ...l.i.filter((i, k) => !(l === L.l && k >= L.a && k <= L.b) && i.x < side - 4 && (l.y < L.y - 3.5 ? i.x > L.x - 6 : i.x > L.end)).map((i) => i.s)].join(" ").replace(/\s+/g, " ").trim();
        if (!s) continue;
        if (/\d|P\.? ?O\.? BOX/i.test(s)) { // the address; a second person can follow it
          if (l.y > L.y + 3.5) continue; // the date just above
          const lead = s.split(/\s*(?:\d|P\.? ?O\.? BOX)/i)[0]; if (!first && !seen && people(lead)) first = lead;
          seen = true; addr = !/\b\d{5}(?:-\d{4})?$/.test(s);
        } else if (addr) continue; else if (!seen) first += (first ? "\n" : "") + s; else more.push(s);
      }
      const p = first && people(first.replace(/\n(?=(?:and|&)\s)/gi, " ").replace(/(\s(?:and|&)|,)\n/gi, "$1 ")); if (!p) continue;
      for (const s of more) { const q = !one(s) && people(s); if (q) p.push(...q); }
      const tidy = (s) => /\p{Ll}/u.test(s) ? s : s.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()).replace(/\bMc(\p{L})/gu, (_, b) => "Mc" + b.toUpperCase()).replace(/\b(Ii|Iii|Iv)$/, (x) => x.toUpperCase());
      const all = [...new Set(p.map(tidy))].slice(0, 4), join = (a) => a.length > 1 ? a.slice(0, -1).join(", ") + " and " + a[a.length - 1] : a[0];
      return join(all).length <= 60 ? join(all) : join(all.slice(0, 2)).length <= 60 ? join(all.slice(0, 2)) : all[0].slice(0, 60);
    }
    return "";
  }
  // Preview only: the shape of the text around the Applicants box, with every letter and number covered, so a form we misread can be fixed without seeing it
  function shapeOf(lines) {
    const w = labels(lines, WHO)[0], top = w ? w.y + 40 : 1e9, near = lines.filter((l) => l.y <= top && (!w || l.y > w.y - 110)).slice(0, w ? 40 : 25);
    const KEEP = /^(date|issued|applicants?|applicant\(s\)|borrowers?|property|sale|price|loan|term|purpose|product|type|id|#|rate|lock|estimate|closing|disclosure|and|&|seller|lender|appraised|estimated|est\.?|prop\.?|value)$/i;
    return near.map((l) => `${Math.round(l.y)}: ` + l.i.map((i) => `[${Math.round(i.x)}] ` + i.s.split(/(\s+)/).map((t) => KEEP.test(t.replace(/:$/, "")) ? t : t.replace(/\p{Lu}/gu, "A").replace(/[\p{Ll}\p{Lo}]/gu, "a").replace(/\d/g, "9")).join("")).join("  ")).join("\n");
  }
  // "Pat Example and Sam Example" -> "Pat and Sam", for a greeting
  const firstNames = (s) => { const a = String(s || "").split(/,\s*|\s+(?:and|&)\s+/i).map((x) => x.trim().split(/\s+/)[0]).filter((x) => x && !/^(jr|sr|i{2,3}|iv)\.?$/i.test(x)); return a.length > 1 ? a.slice(0, -1).join(", ") + " and " + a[a.length - 1] : a[0] || ""; };

  function readPages(pages) {
    const L = pages.map(toLines), T = L.map((p) => p.map((l) => l.t).join("\n"));
    if (T.join("").replace(/\s/g, "").length < 200) return { ok: false, why: "no_text" };
    // Any page alone is fine: page 1 (terms), page 2 (fees), page 3 (APR). A Closing Disclosure has the same boxes, so we take that too.
    const at = (re) => T.findIndex((t) => re.test(t)), form = (t) => /Loan Estimate|Closing Disclosure/i.test(t);
    const p1 = T.findIndex((t) => /Loan Terms|Projected Payments/i.test(t) && /Loan Amount|Interest Rate/i.test(t) && form(t));
    const near = (re) => { for (let i = Math.max(p1, 0); i < T.length; i++) if (re.test(T[i])) return i; return at(re); };
    const p2 = near(/A\s?\. ?Origination Charges/i), p3 = near(/Annual Percentage Rate[\s\S]*(?:Total Interest Percentage|not your interest rate|expressed as a rate)|In 5 Years[\s\S]*Annual Percentage Rate/i);
    if (p1 < 0 && !(form(T.join("\n")) && (p2 >= 0 || p3 >= 0))) return { ok: false, why: "not_a_loan_estimate" };
    const t1 = p1 < 0 ? "" : T[p1];
    const m = (re) => { const r = re.exec(t1); return r ? r[1] : null; }, R = (re, pg) => pg < 0 ? null : right(L[pg], re);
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
      type: types.length === 1 ? types[0] : null, locked: yes === no ? null : yes, lockedTo: yes && !no ? m(/YES,?\s*until\s*(\d{1,2}\/\d{1,2}\/\d{2,4})/i) : null,
      state: states.length ? states[states.length - 1] : null,
      loan, rate: between(R(/^Interest Rate$/i, p1), 0.5, 25), pi: between(R(/^Monthly Principal (?:&|and) Interest$/i, p1), 20, 200000),
      mi: between(R(/^Mortgage Insurance$/i, p1), 0, 20000) || 0, doc: p1 >= 0 && (/statement of final loan terms/i.test(t1) || !/Loan Estimate/i.test(t1)) ? "Closing Disclosure" : "", A, points: A === null ? null : ptLine ? between(ptLine, 0, A) || 0 : 0,
      credits: p2 < 0 ? null : between(R(/^Lender Credits$/i, p2), 0, 200000) || 0, cash: between(R(/^Estimated Cash to Close$/i, p1), 0, 20e6),
      apr: p3 < 0 ? null : between(R(/^Annual Percentage Rate(?: \(APR\))?$/i, p3), 0.5, 30),
      names: p1 < 0 ? "" : namesOn(L[p1]), shape: p1 < 0 ? "Page 1 wasn't in the file." : shapeOf(L[p1]),
      penalty: /Prepayment Penalty\s+YES/i.test(t1), balloon: /Balloon Payment\s+YES/i.test(t1)
    };
    // Check it against itself: the payment must match the loan, rate and term, or the page asks instead of guessing
    o.adds_up = !!(o.loan && o.rate && o.term && o.pi) && Math.abs(pmt(o.loan, o.rate, o.term * 12) - o.pi) < 1.01;
    return o;
  }
  // pdfjs: the library; files: one PDF or several (people save pages one at a time); worker: one PDFWorker the page made up front.
  // Loan Estimates often sit inside a big disclosure package, so look through it.
  async function readLE(pdfjs, files, worker) {
    const pages = []; let bad = "";
    for (const data of files) {
      let task;
      try {
        task = pdfjs.getDocument({ data, worker, disableFontFace: true, useSystemFonts: false, stopAtErrors: false });
        const doc = await task.promise;
        for (let n = 1; n <= Math.min(doc.numPages, 80); n++) {
          pages.push((await (await doc.getPage(n)).getTextContent()).items);
          const r = pages.length >= 3 && readPages(pages); // stop as soon as all three pages are in
          if (r && r.ok && r.loan && r.apr && r.A !== null) return r;
        }
      } catch (e) { bad = e && e.name === "PasswordException" ? "password" : "not_a_pdf"; } finally { if (task) task.destroy().catch(() => {}); }
    }
    const r = readPages(pages); return r.ok || !bad ? r : { ok: false, why: bad };
  }

  /* ---- The market that week: a private hint for Stephanie only ---- */
  // Freddie Mac's average the week the Loan Estimate was WRITTEN, and how it has moved since, because rates change all the time.
  // Never shown to the borrower: it isn't our pricing (David 2026-12-22). They see their own offer, then Stephanie's real numbers.
  // n: the numbers (loan, rate, term, fees = points + lender fees, credits, points, price, type, purpose, state, apr, locked, issued, odd)
  function isoDate(s) {
    const r = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(String(s || "").trim()) || (/^(\d{4})-(\d\d)-(\d\d)$/.exec(s || "") || []).length && [0, s.slice(5, 7), s.slice(8, 10), s.slice(0, 4)];
    if (!r) return null; const y = +r[3] < 100 ? 2000 + +r[3] : +r[3], d = new Date(Date.UTC(y, r[1] - 1, +r[2]));
    return d.getUTCMonth() === r[1] - 1 && d.getUTCDate() === +r[2] ? d.toISOString().slice(0, 10) : null;
  }
  // weekly: rates-weekly.json. rate = that week's average, only when it fits the loan (a plain conventional 30 or 15 year)
  function market(n, weekly) {
    const iso = isoDate(n.issued), W = weekly && weekly.weeks; if (!iso || !W) return null;
    const all = Object.keys(W).sort(), week = all.filter((d) => d <= iso).pop(), last = all[all.length - 1], i = n.term === 15 ? 1 : 0;
    if (!week || (Date.parse(iso) - Date.parse(week)) / 864e5 > 10) return null;
    const fits = !n.odd && n.type === "Conventional" && (n.term === 30 || n.term === 15);
    return { week, rate: fits ? W[week][i] : null, change: last > week ? W[last][i] - W[week][i] : null };
  }
  /* ---- Stephanie's price, beside theirs (loan-checks.html makes it, loan-check.html?k= shows it) ---- */
  // Our APR, when everything it needs is known. null = she types it from her pricing instead.
  function ourApr(n, rate, charges) {
    if (!n.loan || !n.term) return null; const N = n.term * 12, fha = n.type === "FHA", down = n.price ? 100 - n.loan / (fha ? 1.0175 : 1) / n.price * 100 : null;
    if (n.odd || down === null || !(n.type === "Conventional" || fha) || (fha || down < 19.95) && !(n.mi > 0)) return null;
    let miM = 0; if (n.mi > 0) { if (fha) miM = down >= 9.95 ? 132 : N; else for (miM = 1; miM < N && bal(n.loan, rate, N, miM) > 0.78 * n.price; miM++); }
    return aprOf(n.loan, rate, N, charges + (fha ? n.loan - n.loan / 1.0175 : 0) + n.loan * rate / 36500 * 15, n.mi || 0, miM);
  }
  const span = (m) => { const y = Math.floor(m / 12), r = m % 12; return [y ? `${y} year${y > 1 ? "s" : ""}` : "", r ? `${r} month${r > 1 ? "s" : ""}` : ""].filter(Boolean).join(", "); };
  // Works with whatever we have: a number they never gave stays null, and we only say who's cheaper when we can tell
  function theirs(n, years) {
    const N = n.term * 12, whole = n.loan && n.rate && n.term, has = (v) => v !== null && v !== undefined, fees = has(n.fees) ? n.fees - (n.credits || 0) : null;
    return { rate: n.rate || null, apr: n.apr || null, fees, pi: n.pi || (whole && !n.odd ? pmt(n.loan, n.rate, N) : null), cost: whole && !n.odd && fees !== null ? costOver(n.loan, n.rate, N, fees, years || 5) : null };
  }
  // a.years: how long they'll keep it (5 when nobody said). a.call: what Stephanie picked, ours / same / theirs; without one, the math says.
  // auto is what the math says: within about $100 a year is too close to call.
  function priced(n, a) {
    const N = n.term * 12, years = a.years || 5, fees = a.points + a.fees, yours = theirs(n, years);
    const ours = { rate: a.rate, apr: a.apr, fees, pi: pmt(n.loan, a.rate, N), cost: costOver(n.loan, a.rate, N, fees, years) };
    const gap = yours.cost === null ? null : yours.cost - ours.cost;
    const auto = gap === null ? (n.odd ? "look" : "part") : gap > 100 * years ? "less" : gap < -100 * years ? "keep" : "same";
    return { yours, ours, gap, years, auto, kind: { ours: "less", same: "same", theirs: "keep", upfront: "upfront" }[a.call] || auto, front: trade(n, a, yours, ours) };
  }
  // Ours needs less in points and lender fees but has the higher rate (David 2026-12-22: "a higher rate but we're overall cheaper on cost").
  // less: how much less up front. until: the last month ours has still cost less in all (null = the whole loan). null when it isn't that trade.
  function trade(n, a, yours, ours) {
    if (yours.cost === null || !(a.rate > n.rate) || !(yours.fees > ours.fees)) return null;
    const N = n.term * 12, at = (r, f, m) => f + interest(n.loan, r, N, m); let m = 1; while (m <= N && at(a.rate, ours.fees, m) <= at(n.rate, yours.fees, m)) m++;
    return { less: yours.fees - ours.fees, until: m > N ? null : m - 1 };
  }
  // The honest fourth answer: clearly less up front, though it costs more over the years they'll keep it
  const lessUpFront = (c) => c.gap !== null && c.gap < 0 && !!c.front && c.front.less >= 500 && c.front.until >= 1;
  // How the average moved between two days, for this loan (null when we can't tell)
  /* ---- "Open as a client" (David 2026-12-22): the request becomes a client page, theirs beside ours ---- */
  // n: their numbers (plus any Stephanie filled in); a: her price. Returns the loan comparison tab and what staff should know, or null without a price and loan.
  // When she picked "Theirs is better" the page is their loan only, with tools that help them with it, and nothing of ours (tabs = all of them).
  function clientTab(n, a, id) {
    const keep = !!a && a.call === "theirs"; if (keep && (n.odd || !n.rate)) return null;
    if (!(n.price > 0) || !(n.loan > 0) || !(n.term > 0) || !a || !keep && !(a.rate > 0)) return null;
    const refi = /^(refinance|home equity)/i.test(n.purpose || ""), type = { FHA: "fha", VA: "va" }[n.type] || "conv", say = [];
    // The form's loan amount already has FHA's 1.75% (or the VA fee) in it; the workspace adds that by itself
    const base = type === "fha" ? n.loan / 1.0175 : Math.min(n.loan, type === "va" ? n.price : n.loan), p10 = type === "fha" ? 100 : 1000, down = Math.round((100 - base / n.price * 100) * p10) / p10;
    if (down < 0) return null;
    const pmi = down >= 20 ? 0 : n.term <= 15 ? 0.3 : down < 5 ? 0.45 : down < 10 ? 0.47 : down < 15 ? 0.45 : 0.3; // the workspace's own starting rates
    const mi = type === "conv" ? down < 20 && n.mi > 0 ? { mi: +(n.mi * 1200 / base).toFixed(4), miMode: "usd", miUsd: n.mi } : { mi: pmi } : { mi: type === "fha" ? 0.55 : 0 };
    const opt = (name, rate, points, fees) => { let left = fees; if (left < 0) { points += left; left = 0; } return { name, type, term: n.term, rate, points: +(points / n.loan * 100).toFixed(3) || 0, fees: Math.round(left), downPct: down, ...mi }; };
    const list = keep ? [] : [opt(`With us, ${n.term} Yr Fixed`, a.rate, a.points, a.fees)];
    if (n.odd) say.push("Their loan isn't a plain fixed loan, so only ours is in. Add theirs by hand.");
    else if (!n.rate) say.push("We don't have their rate, so only ours is in.");
    else { const pts = n.points || 0, has = n.fees !== null && n.fees !== undefined; list.unshift(opt("Your other offer", n.rate, has ? pts : 0, has ? n.fees - pts - (n.credits || 0) : 0)); if (!has) say.push("We don't have their lender fees, so option A shows $0 for them. Add them before you share it."); }
    if (!["Conventional", "FHA", "VA"].includes(n.type)) say.push("We couldn't tell the loan type, so it's set up as conventional.");
    if (type === "va") say.push("Check the VA funding fee.");
    if (type === "conv" && down < 20 && !(n.mi > 0)) say.push("Mortgage insurance is an estimate.");
    const taxes = Math.round(n.price * 0.008), insurance = Math.round(n.price * 0.0055), more = [];
    if (keep) {
      const rest = Math.round(((taxes + insurance) / 12 + (type === "conv" ? n.mi || base * (mi.mi || 0) / 1200 : base * (mi.mi || 0) / 1200)) * 100) / 100;
      more.push({ id: id + "x", kind: "amort", title: "Pay less interest", shared: true, theirs: true, data: { loan: Math.round(n.loan), rate: n.rate, term: n.term, extra: 200, lump: 0, lumpYear: 5, yearly: 0, schedule: false, opt: "", other: rest, roundTo: 0 } },
        { id: id + "e", kind: "equity", title: "Your equity", shared: true, theirs: true, data: { mode: "equity", st: n.state || "CO", apprSrc: "custom", appr: 3, price: n.price, downPct: down, rate: n.rate, term: n.term, years: 10, asking: n.price, over: 15000, value: n.price } });
    }
    const title = `${refi ? "Refinance" : "Purchase"} Options: ${type === "conv" ? "" : n.type + " "}${n.term} Yr Fixed`;
    const tab = { id, kind: "compare", title: keep ? "Your loan" : "Your other offer", shared: true, ...(keep ? { theirs: true } : {}), needFees: refi ? "refi" : "purchase", data: { price: n.price, taxes, insurance, hoa: 0, appreciation: 3, horizon: a.years || 7, ...(keep && !refi ? { frefi: { on: true, yr: 3, drop: 1, fixed: false, rate: null, cost: null, roll: true, view: "today" } } : {}), taxPct: 0.8, insPct: 0.55, payoff: null, irrrl: false, closing: { template: "", items: [] }, scenarios: list } };
    return { refi, title, say, tab, tabs: [tab, ...more] };
  }
  // A client's saved tabs plus this one. Everything already there stays exactly as it was; older files held one comparison without tabs.
  function addTab(data, tab, id) {
    const old = data && data.v === 2 && Array.isArray(data.calcs) ? data : data && data.scenarios ? { v: 2, active: id, calcs: [{ id, kind: "compare", title: "Loan comparison", shared: true, data }] } : { v: 2, active: tab.id, calcs: [] };
    return { ...old, calcs: [...old.calcs, tab] };
  }
  const words = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f'’]/g, "").replace(/[^a-z]+/g, " ").trim().split(" ").filter((w) => w && !/^(and|jr|sr|ii|iii|iv)$/.test(w));
  // Clients who may be this person: same name (or same email in the file) first, then same last name. Never decided for her: she picks.
  function sameAs(name, email, clients) {
    const p = String(name || "").split(/,\s*|\s+(?:and|&)\s+/i).map(words).filter((w) => w.length), last = p.length ? p[p.length - 1] : [];
    const who = p.map((w) => w.length > 1 ? [w[0], w[w.length - 1]] : last.length > 1 ? [w[0], last[last.length - 1]] : []).filter((w) => w.length), out = [];
    for (const c of clients) {
      const has = words(c.client_name), mail = !!email && String(c.client_email || "").trim().toLowerCase() === String(email).trim().toLowerCase();
      const same = mail || who.some((w) => w.every((x) => has.includes(x))); if (same || who.some((w) => w[1].length > 1 && has.includes(w[1]))) out.push({ c, same });
    }
    return out.sort((x, y) => y.same - x.same).slice(0, 8);
  }
  // She prices it herself, and lenders post rates on weekday mornings. Say that, never a number of hours (David 2026-12-22).
  function whenShe(now) {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", weekday: "short", hour: "numeric", hourCycle: "h23" }).formatToParts(now).map((x) => [x.type, x.value])), h = +p.hour, wk = p.weekday;
    const end = wk === "Sat" || wk === "Sun" || wk === "Fri" && h >= 17;
    if (!end && h >= 8 && h < 17) return "She looks up today’s rate for you herself, between clients.";
    return `She looks up the rate for you herself. Lenders post new ones on weekday mornings, so she’ll price yours once they’re out ${end ? "Monday" : h < 8 ? "this morning" : "tomorrow"}.`;
  }

  const api = { STATES, pmt, bal, interest, costOver, payoff, aprOf, toLines, readPages, readLE, namesOn, shapeOf, firstNames, isoDate, market, theirs, ourApr, priced, lessUpFront, span, clientTab, addTab, sameAs, whenShe };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.LoanCheck = api;
})(typeof window !== "undefined" ? window : globalThis);
