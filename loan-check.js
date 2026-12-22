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
  const NUM = /^(?:[–—−\-+ ]*\$?\s*[–—−-]?\s*[\d,]+(?:\.\d+)?\s*%?|\(\s*\$\s*[\d,]+(?:\.\d+)?\s*\))$/, val = (s) => +s.replace(/[^\d.]/g, "");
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
  // The number to the right of a label (minus: keep its sign), before the next label on that line (forms have two columns). undefined = no such label, null = blank
  function right(lines, re, minus) {
    let found; const V = (s, was) => (minus && (/^[^\d]*[–—−(-]/.test(s) || /^[–—−-]$/.test(was || "")) ? -1 : 1) * val(s);
    for (const l of lines || []) for (let a = 0; a < l.i.length; a++) {
      let t = "";
      for (let b = a; b < Math.min(l.i.length, a + 12); b++) {
        t = (t + " " + l.i[b].s).trim();
        const inline = re.exec(t); if (!inline) continue;
        const rest = t.slice(inline.index + inline[0].length).trim();
        if (rest && NUM.test(rest) && /\d/.test(rest)) return V(rest);
        for (let c = b + 1; c < l.i.length; c++) {
          const k = l.i[c]; if (NUM.test(k.s) && /\d/.test(k.s)) return V(k.s, c > b + 1 ? l.i[c - 1].s : "");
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

  // Page 1's "Estimated Taxes, Insurance & Assessments" (David 2026-12-22: all three boxes checked, so the total less the escrow is the HOA).
  // The boxes are often drawings we can't see, so this leans on what the form prints: the total, the escrow, each "In escrow?" answer, and page
  // 2's amounts per month. Mortgage insurance has its own line and is in neither number. Returns null, or
  // { total, escrow, tax, ins, other, name, worked, ask }: a month; null = not known; worked = other is our subtraction; ask = part of it can't be told apart.
  const ON = /[☒☑✓✔✗✘✖■þý\uf0fe\uf0fd]\s*$|(?:^|\s)[xX]\s*$/, OFF_BOX = /[☐□¨\uf0a8\uf06f]\s*$/;
  function whatOther(s) { // the form's own word for "Other". An association's name never leaves the page
    const hoa = /\bh\.?\s?o\.?\s?a\b|\bassociation\b|\bassoc\b|\bcondo|\bdues\b/i.test(s), more = /flood|insurance|\btax|ground|lease|water|sewer|\bmud\b|\bpid\b|district/i.test(s);
    if (hoa) return more ? "HOA and other costs" : "HOA";
    if (/flood/i.test(s)) return "Flood insurance"; if (/insurance|hazard|wind|earthquake/i.test(s)) return "Other insurance"; if (/\btax/i.test(s)) return "Other taxes"; if (/assess|district|\bmud\b|\bpid\b/i.test(s)) return "Assessments"; if (/ground|lease/i.test(s)) return "Ground rent";
    return "Other housing costs";
  }
  function homeCostsOn(lines, page2, pi, mi) {
    const top = lines.find((l) => /Estimated Taxes,/i.test(l.t)); if (!top) return null;
    const end = lines.find((l) => l.y < top.y - 3 && /Costs at Closing|Estimated Closing Costs/i.test(l.t)), part = lines.filter((l) => l.y <= top.y + 14 && l.y > (end ? end.y + 2 : top.y - 90));
    const cash = /\$\s?([\d,]+(?:\.\d\d)?)/, amt = (part.map((l) => /\$\s?([\d,]+(?:\.\d\d)?)\s*(?:a|per)\s+month/i.exec(l.t)).find(Boolean) || part.filter((l) => l.y <= top.y + 3.5).map((l) => cash.exec(l.t)).find(Boolean) || [])[1];
    const total = amt ? between(val(amt), 1, 50000) : null; if (total === null) return null;
    // A number level with its label, or beside the middle of a label that runs over two lines
    const pp = lines.find((l) => /Projected Payments|Payment Calculation/i.test(l.t) && !/See Projected/i.test(l.t)), under = pp ? lines.filter((l) => l.y <= pp.y) : lines; // Loan Terms has the words "Estimated Total Monthly Payment" too
    const beside = (re) => { const lines = under, v = right(lines, re); if (typeof v === "number") return v; const l = lines.find((l) => l.i.some((i) => re.test(i.s))); if (!l) return null; const x = l.i.find((i) => re.test(i.s)).x;
      const near = lines.filter((k) => Math.abs(k.y - l.y) < 9).sort((a, b) => Math.abs(a.y - l.y) - Math.abs(b.y - l.y)).flatMap((k) => k.i).find((i) => i.x > x + 60 && NUM.test(i.s) && /\d/.test(i.s)); return near ? val(near.s) : null; };
    let escrow = between(beside(/^Estimated Escrow$/i), 0, 50000); const all = beside(/^Estimated Total(?: Monthly(?: Payment)?)?$/i);
    if (escrow !== null && all && pi && Math.abs(pi + (mi || 0) + escrow - all) > 2.01) escrow = null; // the column doesn't add up, so we misread one
    if (escrow !== null && escrow > total + 1) escrow = null;
    // Each row: is the box checked, and is it in escrow? "in", "out", "none" (not on this loan), or null when we can't tell
    const WANT = [["tax", /Property Tax(?:es)?/i], ["ins", /(?:Homeowner\S{0,3}|Hazard) Insurance/i], ["other", /\b(?:Other|OTHER)\b\s*:?/]], got = {}; let word = "";
    const say = /(?:^|\s)(YES|NO|SOME|Yes|No|Some)\.?$/, answers = part.flatMap((l) => l.i.filter((i) => /^(YES|NO|SOME)\.?$/i.test(i.s)).map((i) => ({ y: l.y, s: i.s })));
    for (const l of part) {
      const at = WANT.map(([k, re]) => ({ k, m: re.exec(l.t) })).filter((a) => a.m && !got[a.k]).sort((a, b) => a.m.index - b.m.index);
      at.forEach((a, j) => {
        const before = l.t.slice(0, a.m.index), rest = l.t.slice(a.m.index + a.m[0].length, j + 1 < at.length ? at[j + 1].m.index : undefined).replace(/[☒☑☐□]\s*$/, "").trim(), s = say.exec(rest);
        const lone = s || at.length > 1 ? null : answers.filter((x) => Math.abs(x.y - l.y) <= 6).sort((x, y) => Math.abs(x.y - l.y) - Math.abs(y.y - l.y))[0];
        got[a.k] = { on: ON.test(before) ? true : OFF_BOX.test(before) ? false : null, esc: s ? s[1].toUpperCase() : lone ? lone.s.replace(".", "").toUpperCase() : null };
        if (a.k === "other") { word = rest.replace(say, "").trim(); const next = part[part.indexOf(l) + 1]; if (!/[A-Za-z]{2}/.test(word) && next && l.y - next.y < 16 && !/See |You must|separately|escrowed|property costs/i.test(next.t)) word = next.t.replace(say, "").trim(); }
      });
    }
    const st = (k) => { const g = got[k]; return !g ? null : g.on === false ? "none" : g.esc === "YES" ? "in" : g.esc === "NO" ? "out" : null; };
    let tax = null, ins = null, other = null, worked = false; const is = { tax: st("tax"), ins: st("ins"), other: st("other") };
    if (!got.other || !/[A-Za-z]{2}/.test(word) && is.other === null && got.other.on === null && !got.other.esc) is.other = "blank"; // nothing printed there
    const per = (re) => { for (const l of page2 || []) { const r = re.exec(l.t); if (r && val(r[1]) > 0) return val(r[1]); } return null; };
    const t2 = per(/Property Tax(?:es)?[^$\d]{0,12}\$?\s*([\d,]+(?:\.\d+)?)\s*(?:per|\/)\s*mo/i), i2 = per(/(?:Homeowner\S{0,3}|Hazard) Insurance[^$\d]{0,12}\$?\s*([\d,]+(?:\.\d+)?)\s*(?:per|\/)\s*mo/i);
    if (escrow !== null) {
      const left = total - escrow, two = t2 && i2 && is.tax !== "out" && is.ins !== "out", fit = two && Math.abs(escrow - t2 - i2) <= 2;
      if (fit) { is.tax = is.ins = "in"; ins = Math.round(i2); tax = escrow - ins; } // page 2 shows both, and they make up the whole escrow
      const shut = (k) => is[k] === "in" || is[k] === "none", both = shut("tax") && shut("ins") && (is.tax === "in" || is.ins === "in");
      if (left <= 1) { // everything on the form is in the escrow
        if (is.other === "in") { if (!fit && two && escrow - t2 - i2 > 2) { ins = Math.round(i2); tax = Math.round(t2); other = escrow - ins - tax; worked = true; } }
        else other = 0;
      } else if (both && is.other !== "in" && is.other !== "none") { other = left; worked = true; } // David's subtraction
      else if (is.other === "none" && is.tax === "in" && is.ins === "out") { tax = escrow; ins = left; other = 0; }
      else if (is.other === "none" && is.ins === "in" && is.tax === "out") { ins = escrow; tax = left; other = 0; }
      if (other !== null && !fit && both) { if (is.ins === "none") tax = total - other; if (is.tax === "none") ins = total - other; }
    }
    const r2 = (v) => v === null ? null : Math.round(v * 100) / 100;
    return { total: r2(total), escrow: r2(escrow), tax: r2(tax), ins: r2(ins), other: r2(other), name: other === 0 ? "" : whatOther(word), worked, ask: other === null };
  }
  // What the home costs each month besides the loan: from their form when we have it, else our estimates. hoa: what they told Stephanie.
  // Returns { real, parts: [[label, $, key]], sum }; key is tax, ins, both (not split), all (not split, may include HOA) or other
  // Stephanie's corrections (n.fix) are in it unless raw is true; a part she changed carries what the form said (null = nothing) as its 4th item.
  function homeCosts(n, raw) {
    const h = n.home, told = typeof n.hoa === "number", parts = [], add = (l, v, k) => { if (v > 0) parts.push([l, v, k]); };
    if (h && h.total > 0) {
      const fits = told && n.hoa <= h.total, other = fits ? n.hoa : h.other, rest = h.total - (other || 0);
      if (h.tax !== null && h.ins !== null && Math.abs(h.tax + h.ins - rest) <= 1.01) { add("Property taxes", rest - h.ins, "tax"); add("Home insurance", h.ins, "ins"); }
      else if (h.tax !== null && h.ins === null && Math.abs(h.tax - rest) <= 1.01) add("Property taxes", rest, "tax");
      else if (h.ins !== null && h.tax === null && Math.abs(h.ins - rest) <= 1.01) add("Home insurance", rest, "ins");
      else if (other === null) add("Taxes, insurance and assessments", rest, "all"); else add("Taxes and insurance", rest, "both");
      if (told && !fits) add("HOA", n.hoa, "other"); else add(fits ? "HOA" : h.name, other || 0, "other");
    } else { if (n.price) { add("Property taxes", n.price * 0.008 / 12, "tax"); add("Home insurance", n.price * 0.0055 / 12, "ins"); } if (told) add("HOA", n.hoa, "other"); }
    const real = !!(h && h.total > 0), x = raw ? {} : n.fix || {}; let fixed = false;
    for (const k of ["tax", "ins", "both"]) if (typeof x[k] === "number") {
      const p = parts.find((q) => q[2] === k || k === "both" && q[2] === "all"); fixed = true;
      if (p) { p[3] = real ? p[1] : null; p[1] = x[k]; if (p[2] === "all") p[0] = "Taxes and insurance"; } else parts.splice(k === "tax" ? 0 : parts.filter((q) => q[2] === "tax").length, 0, [FIXABLE[k], x[k], k, null]);
    }
    return { real, fixed, parts, sum: parts.reduce((s, p) => s + p[1], 0) };
  }

  /* What a fee is, from its name, by one rule for both lenders (Reg Z 1026.4; checked against DocMagic's and other lenders' fee charts, David 2026-12-22).
     [key, how lenders write it, our plain name, counts in the APR, set by the lender]. First match wins. The name on their form never leaves the device: only the key does.
     Set by the lender: it belongs to that lender's price. Not: someone else sets it (title company, HOA, the employer check), so both sides carry the same amount. */
  const FEES = [
    ["points", /\bpoints?\b|discount/i, "Points", 1, 1],
    ["mip", /up-?front.*(mortgage insurance|mip|guarantee)|ufmip|funding fee|guarantee fee|mortgage insurance premium/i, "Upfront mortgage insurance or VA fee", 1, 0],
    ["appraisal", /apprais|desk review|final inspection|1004d|property inspection waiver/i, "Appraisal", 0, 0],
    ["credit", /credit/i, "Credit report", 0, 0],
    ["floodlife", /flood.*(life|monitor)|life.*flood/i, "Flood monitoring", 1, 1], ["flood", /flood/i, "Flood check", 0, 0],
    ["mers", /\bmers\b|electronic registration/i, "Loan registration (MERS)", 1, 1],
    ["taxcert", /tax cert|guaranty fee/i, "Tax certificate", 0, 0],
    ["taxserv", /tax (service|monitor|status|tracking)|tax.?related service/i, "Tax service", 1, 1],
    ["cpl", /closing protection|insured closing|\bcpl\b/i, "Closing protection letter", 1, 0],
    ["condo", /condo|\bhoa\b|homeowners? assoc|planned unit|\bpud\b|questionnaire|project review/i, "Condo or HOA certification", 1, 0],
    ["voe", /verif|\bvo[ei]\b|4506|transcript|employment/i, "Employment and income check", 1, 0],
    ["uw", /underwrit/i, "Underwriting", 1, 1], ["proc", /process/i, "Processing", 1, 1],
    ["docprep", /doc(ument)?s?\.?\s*prep|deed prep|preparation/i, "Document preparation", 0, 0],
    ["courier", /courier|\bwire\b|overnight|express|e-?mail|deliver/i, "Courier and wire", 1, 0],
    ["notary", /notar|signing/i, "Notary", 0, 0], ["record", /record/i, "Recording", 0, 0],
    ["policy", /lender.{0,3}s? (coverage|title|policy)|loan policy|title (insurance|policy)|premium|endorse|owner.{0,3}s? /i, "Title insurance", 0, 0],
    ["settle", /settlement|closing|escrow|attorney|conduct/i, "Closing or settlement", 1, 0],
    ["title", /title|search|exam|binder|abstract|survey|pest|inspect|plat/i, "Other title services", 0, 0],
    ["lender", /originat|application|admin|commitment|lender|lock|broker|fund/i, "Other lender fees", 1, 1]
  ], KIND = Object.fromEntries(FEES.map((f) => [f[0], { k: f[0], name: f[2], apr: !!f[3], lender: !!f[4] }]));
  KIND.other = { k: "other", name: "Other services", apr: false, lender: false };
  // Section A is the lender's own, whatever it's called. An unknown fee we can't shop for (B) counts, one we can (C) doesn't
  function feeKind(name, box) {
    const f = FEES.find((x) => x[1].test(name)), k = f ? KIND[f[0]] : null;
    if (box === "A") return k && k.lender ? k : KIND.lender; return k && !(k.k === "points") ? k : box === "B" ? KIND.lender : KIND.other;
  }
  // Page 2's Loan Costs column, line by line: [[key, dollars, section]]. null unless every section adds up to its own total, so a misread never makes an APR
  function linesOn(L, tot) {
    if (!L) return null; const E = L.flatMap((l) => l.i).find((i) => /^E\s?\.?(\s|$)/.test(i.s) || /^Other Costs$/i.test(i.s)), edge = E && E.x > 150 ? E.x - 6 : 1e9; let box = "", out = [];
    for (const l of L) {
      const i = l.i.filter((x) => x.x < edge), t = i.map((x) => x.s).join(" ").replace(/\s+/g, " ").trim(), h = /^([A-D])\s?\. ?(?:Origination|Services|TOTAL)/i.exec(t);
      if (h) { box = h[1].toUpperCase(); if (box === "D") break; continue; } if (!box || !t) continue;
      const v = i.filter((x) => NUM.test(x.s) && /\d/.test(x.s) && !/%/.test(x.s)), name = i.filter((x) => !v.includes(x)).map((x) => x.s).join(" "), a = v.length ? val(v[0].s) : 0;
      if (a > 0 && /[A-Za-z]{2}/.test(name)) out.push([feeKind(name, box).k, a, box]);
    }
    const fits = (b, sum) => typeof sum === "number" && Math.abs(out.filter((x) => x[2] === b).reduce((s, x) => s + x[1], 0) - sum) <= 3;
    return out.length && fits("A", tot.A) && fits("B", tot.B) && fits("C", tot.C) ? out : null;
  }

  // Everything else on the form that moves money (David 2026-12-22: "ensure we have all the information from the LE"). null = we couldn't read it.
  // B to J are page 2's section totals; seller, deposit, down, financed, back and adjust are Calculating Cash to Close; five and fivePrin are page 3.
  function costsOn(L, T, p1, p2, p3, cd) {
    const at = (p, re, minus) => { const v = p < 0 ? null : right(L[p], re, minus); return typeof v === "number" ? v : null; }, two = (re) => at(p2, re), cash = (re) => cd ? null : at(p2, re, true), abs = (v) => v === null ? null : Math.abs(v);
    const t1 = p1 < 0 ? "" : T[p1], t2 = p2 < 0 ? "" : T[p2], one = (re, t) => { const r = re.exec(t); return r ? +r[1].replace(/,/g, "") : null; };
    const five = p3 < 0 ? -1 : L[p3].findIndex((l) => /In 5 Years/i.test(l.t)), nums = five < 0 ? [] : L[p3].slice(five, five + 4).flatMap((l) => (/Annual Percentage|Total Interest/i.test(l.t) ? [] : l.i.filter((i) => /^\$\s?[\d,]+(?:\.\d\d)?$/.test(i.s)).map((i) => val(i.s))));
    return {
      B: two(/^B\s?\. ?Services/i) ?? two(/^B\s?\. ?Services (?:You Cannot|Borrower Did Not) Shop For$/i), C: two(/^C\s?\. ?Services (?:You Can|Borrower Did) Shop For$/i), D: two(/^D\s?\. ?TOTAL LOAN COSTS/i) ?? one(/Includes\s+\$?([\d,]+)(?:\.\d\d)?\s+in\s+Loan/i, t1),
      E: two(/^E\s?\. ?Taxes and Other Government Fees$/i), F: two(/^F\s?\. ?Prepaids$/i), G: two(/^G\s?\. ?Initial Escrow Payment(?: at Closing)?$/i), H: two(/^H\s?\. ?Other$/i), I: two(/^I\s?\. ?TOTAL OTHER COSTS/i) ?? one(/\+\s*\$?([\d,]+)(?:\.\d\d)?\s+in\s+Other/i, t1), J: two(/^J\s?\. ?TOTAL CLOSING COSTS/i) ?? at(p1, /^Estimated Closing Costs$/i),
      financed: abs(cash(/^Closing Costs Financed/i)), down: abs(cash(/^Down Payment(?:\/ ?Funds from Borrower)?$/i)), deposit: abs(cash(/^Deposit$/i)), back: cash(/^Funds for Borrower$/i), seller: abs(cash(/^Seller Credits?$/i)), adjust: cash(/^Adjustments and Other Credits$/i), payoffs: abs(cash(/^(?:Estimated )?Total Payoffs and Payments/i)),
      insMonths: one(/Homeowner\S{0,3} Insurance Premium\s*\(\s*(\d+)\s*mo/i, t2), days: one(/per day for\s+(\d+)\s+days?/i, t2), five: nums.length ? nums[0] : null, fivePrin: nums.length > 1 ? nums[1] : null,
      expires: isoDate((/closing costs expire on\s+(\d{1,2}\/\d{1,2}\/\d{2,4})/i.exec(t1.replace(/\s+/g, " ")) || [])[1])
    };
  }
  // Lender credits: page 2, else page 1's "– $X in Lender Credits", else what's missing between the form's own totals. 0 = the form shows none
  function creditsOn(L, T, p1, p2, f) {
    const v = p2 < 0 ? undefined : right(L[p2], /^(?:J\s?\. ?)?Lender Credits?$/i), one = p1 < 0 ? null : /[–—−-]\s*\$?\s*([\d,]+)(?:\.\d\d)?\s+in\s+(?:\S+\s+){0,4}?Lender\s+Credits/i.exec(T[p1]);
    if (v > 0) return v; if (one && val(one[1]) > 0) return val(one[1]);
    const gap = f.D !== null && f.I !== null && f.J !== null ? f.D + f.I - f.J : 0; if (gap > 2 && gap < 200000) return gap;
    return v === undefined && !one ? null : 0;
  }
  // Does the form add up the way we read it? true / false / null when a piece is missing. toYou: a refinance where cash comes back to them.
  function checks(n) {
    const f = n.form; if (!f) return {}; const all = (...v) => v.every((x) => x !== null && x !== undefined), near = (a, b, by) => Math.abs(a - b) <= by, c = n.credits;
    const A = n.fees, out = { loanCosts: all(A, f.B, f.C, f.D) ? near(A + f.B + f.C, f.D, 3) : null, other: all(f.E, f.F, f.G, f.H, f.I) ? near(f.E + f.F + f.G + f.H, f.I, 3) : null, closing: all(f.D, f.I, f.J, c) ? near(f.D + f.I - c, f.J, 3) : null, cash: null, five: null, toYou: null };
    if (all(n.cash, f.J, f.down)) {
      const base = f.J - (f.financed || 0) + f.down - (f.deposit || 0) - (f.seller || 0), to = (b) => [1, -1].map((s) => b + s * Math.abs(f.back || 0)), ends = to(base + (f.adjust || 0));
      const hit = ends.find((x) => near(Math.abs(x), n.cash, 3)); out.cash = hit !== undefined; if (hit !== undefined) out.toYou = hit < -3;
    } else if (all(n.cash, f.J, f.payoffs, n.loan)) { const need = f.payoffs + f.J - n.loan; out.cash = near(Math.abs(need), n.cash, 3); if (out.cash) out.toYou = need < -3; }
    if (all(f.five, f.D) && n.loan && n.rate && n.term && !n.odd) {
      const N = n.term * 12, P = pmt(n.loan, n.rate, N) * 60, sum = P + (n.mi || 0) * 60 + f.D; // mortgage insurance can end inside five years, so the total may be lower
      out.five = f.five <= sum + Math.max(150, sum * 0.004) && f.five >= P + f.D - Math.max(150, sum * 0.004) && (f.fivePrin === null || near(f.fivePrin, n.loan - bal(n.loan, n.rate, N, 60), 150));
    }
    return out;
  }
  // What taxes and insurance usually run, so Stephanie can see when a form's numbers look low (David 2026-12-22). A guide, never a fact about one home.
  // Each state: effective property tax rate on owner-occupied homes, 2024 (Tax Foundation) and yearly home insurance for $400,000 of coverage, 2026 (NerdWallet). Refresh yearly.
  const USUAL = Object.fromEntries("AL Alabama .37 4285,AK Alaska .94 1385,AZ Arizona .48 3415,AR Arkansas .56 4955,CA California .70 1820,CO Colorado .50 3910,CT Connecticut 1.54 2135,DE Delaware .54 1365,DC Washington DC 0 1645,FL Florida .78 2845,GA Georgia .79 3225,HI Hawaii .29 900,ID Idaho .50 2195,IL Illinois 1.88 3240,IN Indiana .76 2985,IA Iowa 1.33 3765,KS Kansas 1.21 5455,KY Kentucky .74 3795,LA Louisiana .55 2020,ME Maine .98 1525,MD Maryland .92 2375,MA Massachusetts 1.00 1645,MI Michigan 1.19 2415,MN Minnesota 1.00 3615,MS Mississippi .58 4445,MO Missouri .89 3805,MT Montana .61 3765,NE Nebraska 1.44 6015,NV Nevada .50 1635,NH New Hampshire 1.50 1500,NJ New Jersey 1.88 1480,NM New Mexico .63 2800,NY New York 1.30 1710,NC North Carolina .66 3025,ND North Dakota .92 3510,OH Ohio 1.36 2080,OK Oklahoma .79 7255,OR Oregon .81 1705,PA Pennsylvania 1.26 1720,RI Rhode Island 1.12 2230,SC South Carolina .49 3205,SD South Dakota 1.00 3965,TN Tennessee .52 4220,TX Texas 1.40 4915,UT Utah .48 1810,VT Vermont 1.51 1170,VA Virginia .78 2265,WA Washington .75 1880,WV West Virginia .51 2465,WI Wisconsin 1.32 2175,WY Wyoming .53 1805".split(",").map((s) => { const r = /^(\w\w) (.+) (\S+) (\S+)$/.exec(s); return [r[1], { name: r[2], tax: +r[3], ins: +r[4] }]; }));
  const stateName = (st) => USUAL[st] ? USUAL[st].name : "";
  // Their form has a condo or HOA certification fee. The building often carries its own policy, so a house's insurance is no guide, whatever kind of home they tapped
  const condoFee = (n) => ((n.form || {}).lines || []).some((l) => l[0] === "condo");
  // Dollars a month for this price and state, or null. Insurance is sized to 80% of the price (the land isn't insured) with NerdWallet's cost by coverage; a condo's own policy is much smaller, so no figure.
  function typical(n) {
    const s = USUAL[n.state]; if (!s || !(n.price > 0)) return null; const cover = Math.min(800, Math.max(150, n.price * 0.0008));
    const tax = s.tax ? n.price * s.tax / 1200 : null, condo = (n.q || {}).home === "condo" || condoFee(n), ins = condo ? null : s.ins * (465 + 5.06 * cover) / 2490 / 12;
    return { tax, ins, both: tax === null ? null : tax + (ins || 0), name: s.name };
  }
  const near5 = (v) => Math.round(v / 5) * 5, FIXABLE = { tax: "Property taxes", ins: "Home insurance", both: "Taxes and insurance", F: "Prepaids (F)", G: "Starting the escrow account (G)" };
  // The lines to confirm or correct before we use them for both lenders (David 2026-12-22: only "so long as the other lender shows their accurate escrows").
  // [{ k, label, said (null = not on the form), usual, why }]. n.fix answers them: a better number, or "ok".
  function review(n) {
    const t = typical(n), raw = homeCosts(n, true), out = [], f = n.form, h = n.home, purchase = n.purpose !== "Refinance" && n.purpose !== "Home Equity Loan";
    const has = (k) => raw.real && raw.parts.find((p) => p[2] === k), put = (k, said, usual, why) => out.push({ k, label: FIXABLE[k], said, usual: usual === null ? null : near5(usual), why });
    const whole = has("both") || has("all"), tax = has("tax"), ins = has("ins"), read = !!(h || f); // typed by hand: there was no form to be missing it
    if (t && whole) { if (t.both && whole[1] < 0.7 * t.both) put("both", whole[1], t.both, "low"); }
    else if (t) {
      if (tax ? t.tax && tax[1] < 0.7 * t.tax : read && t.tax) put("tax", tax ? tax[1] : null, t.tax, tax ? "low" : "missing");
      if (ins ? t.ins && ins[1] < 0.65 * t.ins : read && t.ins) put("ins", ins ? ins[1] : null, t.ins, ins ? "low" : "missing");
    }
    if (f && f.F !== null && f.F !== undefined && purchase) {
      const at = moved({ ...n, fix: { ...n.fix, F: undefined } }), yr = at.ins * 12, had = f.insMonths !== null && f.insMonths !== undefined ? f.insMonths : ins && ins[1] ? Math.min(12, f.F / ins[1]) : f.F === 0 ? 0 : 12;
      if (had < 11 && yr > 0) put("F", f.F, at.F + (12 - had) * at.ins, "low");
    }
    if (f && f.G !== null && f.G !== undefined && h && h.escrow > 0 && f.G < 1.5 * h.escrow) put("G", f.G, 3 * (h.escrow + moved(n).up), "low");
    return out;
  }
  // What her corrections change: up = dollars a month, F and G = the prepaid and escrow amounts that go with them, cash = more (or less) needed at closing
  function moved(n) {
    const x = n.fix || {}, f = n.form || {}, h = n.home || {}, raw = homeCosts(n, true), num = (v) => typeof v === "number", old = (k) => (raw.real && raw.parts.find((p) => p[2] === k || k === "both" && p[2] === "all") || [0, null])[1];
    const d = (k) => num(x[k]) && old(k) !== null ? x[k] - old(k) : 0, whole = old("both"), insWas = old("ins") !== null ? old("ins") : whole !== null ? whole * 0.55 / 1.35 : 0;
    const dIns = d("ins") + d("both") * 0.55 / 1.35, up = d("tax") + d("ins") + d("both"), months = num(f.insMonths) ? f.insMonths : f.F > 0 && n.purpose === "Purchase" ? 12 : 0;
    const F = num(x.F) ? x.F : num(f.F) ? Math.max(0, f.F + dIns * months) : null, G = num(x.G) ? x.G : num(f.G) ? (h.escrow > 0 ? Math.max(0, f.G * (h.escrow + up) / h.escrow) : f.G) : null;
    return { up, ins: num(x.ins) ? x.ins : insWas + dIns, F, G, cash: Math.round((num(f.F) ? F - f.F : 0) + (num(f.G) ? G - f.G : 0)) };
  }
  // Their cash to close with her corrections in it. said = what the form shows; null when we never had it
  function theirCash(n) {
    if (!(n.cash > 0)) return null; const by = moved(n).cash, k = checks(n), back = k.toYou === true, v = back ? n.cash - by : n.cash + by;
    return v > 0 ? { v, said: n.cash, more: by, toYou: back } : { v: n.cash, said: n.cash, more: 0, toYou: back };
  }
  // A note she can edit, never sent unless she picks it. Helpful, never that anyone did it on purpose.
  function draftNote(n, keys) {
    const $ = (v) => "$" + Math.round(v).toLocaleString("en-US"), t = typical(n), x = n.fix || {}, r = review({ ...n, fix: {} }), st = t ? ` in ${t.name}` : "";
    return keys.map((k) => {
      const i = r.find((y) => y.k === k), raw = homeCosts(n, true).parts.find((p) => p[2] === k || k === "both" && p[2] === "all"), said = i ? i.said : homeCosts(n, true).real && raw ? raw[1] : null, to = typeof x[k] === "number" ? x[k] : i ? i.usual : t && t[k] ? near5(t[k]) : null, more = to && to > (said || 0) ? to : null;
      if (k === "tax") return said === null ? `I don’t see property taxes in the payment on your form.${more ? ` For a home at this price${st}, I’d plan on about ${$(more)} a month.` : ""} It’s worth asking your lender about.` : `The property taxes on your form look low to me: ${$(said)} a month.${more ? ` For a home at this price${st}, I’d plan on something closer to ${$(more)}.` : ""} New homes are sometimes taxed on just the land at first, so it’s worth asking about.`;
      if (k === "ins") return said === null ? `I don’t see home insurance in the payment on your form.${more ? ` I’d plan on about ${$(more)} a month.` : ""} A quick quote will tell you for sure.` : `The home insurance on your form looks low to me: ${$(said)} a month.${more ? ` I’d plan on something closer to ${$(more)}.` : ""} A quick quote will tell you for sure.`;
      if (k === "both") return `The taxes and insurance on your form look low to me: ${said === null ? "" : $(said) + " a month."}${more ? ` For a home at this price${st}, I’d plan on something closer to ${$(more)}.` : ""} New homes are sometimes taxed on just the land at first, so it’s worth asking about.`;
      if (k === "F") return "Most buyers pay a full year of home insurance at closing, and your form shows less than that. You may need a little more cash at closing, so it’s worth asking about.";
      return "The amount to start your escrow account looks low to me. You may need a little more cash at closing, so it’s worth asking about.";
    }).join("\n\n");
  }
  // For Stephanie: other costs no lender controls that look low. Rules of thumb, not facts. Taxes, insurance, prepaids and escrow are in review().
  function lows(n) {
    const f = n.form, out = [], buy = n.purpose === "Purchase", $ = (v) => "$" + Math.round(v).toLocaleString("en-US"); if (!f) return out;
    if (f.days !== null && f.days <= 3) out.push(`Only ${f.days} day${f.days === 1 ? "" : "s"} of prepaid interest`);
    if (buy && f.C !== null && f.B !== null && f.B + f.C < 1200) out.push(`Services in B and C of ${$(f.B + f.C)}`);
    if (buy && f.E === 0) out.push("No recording fees or taxes in E");
    return out;
  }
  // The rest of the form, line by line: [label, dollars, key]. null = not read
  function restOf(n) {
    const f = n.form; if (!f) return []; const cut = (v) => v === null || v === undefined ? null : v ? -Math.abs(v) : 0;
    return [["Services you can’t shop for (B)", f.B, "B"], ["Services you can shop for (C)", f.C, "C"], ["Recording fees and taxes (E)", f.E, "E"], ["Prepaid insurance, interest, taxes (F)", f.F, "F"], ["Starting the escrow account (G)", f.G, "G"], ["Other, like owner’s title (H)", f.H, "H"], ["Total closing costs (J)", f.J, "J"],
      ...(f.payoffs !== null && f.down === null ? [["Loans paid off", f.payoffs, "payoffs"]] : [["Closing costs added to the loan", cut(f.financed), "financed"], ["Down payment", f.down, "down"], ["Deposit already paid", cut(f.deposit), "deposit"], ["Funds for the borrower", cut(f.back), "back"], ["Seller credits", cut(f.seller), "seller"], ["Adjustments and other credits", f.adjust, "adjust"]])];
  }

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
      loan, rate: between(R(/^Interest Rate$/i, p1), 0.5, 25), pi: between(R(/^Monthly Principal (?:&|and) Interest$/i, p1), 20, 200000) || between(R(/^Principal (?:&|and) Interest$/i, p1), 20, 200000), // some print the amount a line lower
      mi: between(R(/^Mortgage Insurance$/i, p1), 0, 20000) || 0, doc: p1 >= 0 && (/statement of final loan terms/i.test(t1) || !/Loan Estimate/i.test(t1)) ? "Closing Disclosure" : "", A, points: A === null ? null : ptLine ? between(ptLine, 0, A) || 0 : 0,
      credits: null, cash: between(R(/^Estimated Cash to Close$/i, p1), 0, 20e6),
      apr: p3 < 0 ? null : between(R(/^Annual Percentage Rate(?: \(APR\))?$/i, p3), 0.5, 30),
      names: p1 < 0 ? "" : namesOn(L[p1]), shape: p1 < 0 ? "Page 1 wasn't in the file." : shapeOf(L[p1]),
      penalty: /Prepayment Penalty\s+YES/i.test(t1), balloon: /Balloon Payment\s+YES/i.test(t1)
    };
    o.home = p1 < 0 ? null : homeCostsOn(L[p1], p2 < 0 ? null : L[p2], o.pi, o.mi);
    o.form = costsOn(L, T, p1, p2, p3, !!o.doc || p1 < 0 && !/Loan Estimate/i.test(T.join("\n"))); const lines = p2 < 0 ? null : linesOn(L[p2], { A, B: o.form.B === null ? 0 : o.form.B, C: o.form.C === null ? 0 : o.form.C }); if (lines) o.form.lines = lines;
    if (o.form.H === null && o.form.I !== null && Math.abs((o.form.E || 0) + (o.form.F || 0) + (o.form.G || 0) - o.form.I) <= 3) o.form.H = 0; // left blank when there's nothing in it
    o.form.penalty = p1 < 0 ? null : o.penalty; o.form.balloon = p1 < 0 ? null : o.balloon;
    o.credits = between(creditsOn(L, T, p1, p2, o.form), 0, 200000);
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
  /* The APR, the same way for both (Reg Z 1026.4, 1026.22): loan fees, mortgage insurance, and the prepaid interest on their form. null when something it needs is missing. */
  function aprWith(n, rate, fees) {
    if (!n.loan || !n.term || !rate) return null; const N = n.term * 12, fha = n.type === "FHA", va = n.type === "VA", down = downOf(n), up = upfrontMi(n);
    if (n.odd || down === null || !(n.type === "Conventional" || fha || va) || (fha || !va && down < 19.95) && !(n.mi > 0) || up === null) return null;
    return aprOf(n.loan, rate, N, fees + up + n.loan * rate / 36500 * daysOf(n), n.mi || 0, miMonths(n, rate));
  }
  // Theirs: what page 3 prints, or our estimate from their own fee lines when it's missing (normal, David 2026-12-22). est = it's ours
  function theirApr(n) {
    if (n.apr > 0) return { apr: n.apr, est: false }; const f = loanFees(n), v = f.known && n.rate ? aprWith(n, n.rate, f.theirs) : null; return v === null ? null : { apr: v, est: true };
  }
  // Ours. boxA: points and lender fees she typed. extra: our other loan fees (loanFees().extra). Lenders differ a little on what they count, so when page 3 shows
  // their APR, whatever that adds or leaves out goes on ours too. Without our fees: what their APR implies, or $750, about a closing fee and small lender services.
  function ourApr(n, rate, boxA, extra) {
    const s = implied(n), f = loanFees(n); let more = extra;
    if (more === undefined || more === null) more = s !== null ? s : 750; else if (s !== null && f.known) more += Math.max(-600, Math.min(600, s - f.theirExtra));
    if (upfrontMi(n) === null && s !== null) return n.odd ? null : aprOf(n.loan, rate, n.term * 12, boxA + s + n.loan * rate / 36500 * daysOf(n), 0, 0); // a VA funding fee we can only see in their APR
    return aprWith(n, rate, boxA + Math.max(0, more));
  }
  const downOf = (n) => n.price ? 100 - n.loan / (n.type === "FHA" ? 1.0175 : 1) / n.price * 100 : null;
  // FHA's 1.75% or the VA fee: the line on their form, else FHA's rule. null = a VA loan whose fee we can't see
  function upfrontMi(n) {
    const l = n.form && n.form.lines && n.form.lines.filter((x) => x[0] === "mip").reduce((s, x) => s + x[1], 0); return l > 0 ? l : n.type === "FHA" ? n.loan - n.loan / 1.0175 : n.type === "VA" ? null : 0;
  }
  // Prepaid interest: the days on their form, so both loans close the same day. 15 when it doesn't say
  const daysOf = (n) => n.form && n.form.days > 0 && n.form.days <= 31 ? n.form.days : 15;
  function miMonths(n, rate) {
    if (!(n.mi > 0)) return 0; const N = n.term * 12; if (n.type === "FHA") return downOf(n) >= 9.95 ? 132 : N;
    let m = 1; while (m < N && bal(n.loan, rate, N, m) > 0.78 * n.price) m++; return m;
  }
  // Working back from the APR on their form: the finance charges that aren't in Box A, prepaid interest or mortgage insurance. raw: before we ask if it makes sense
  function impliedRaw(n) {
    if (!(n.apr > 0) || !n.rate || !n.loan || !n.term || n.odd || n.fees === null || n.fees === undefined || n.apr < n.rate || n.mi > 0 && !n.price) return null;
    const N = n.term * 12, i = n.apr / 1200, p = pmt(n.loan, n.rate, N), miM = miMonths(n, n.rate); let v = 0; for (let m = 1; m <= N; m++) v += (p + (m <= miM ? n.mi : 0)) / Math.pow(1 + i, m);
    return n.loan - v - n.fees - (upfrontMi(n) || 0) - n.loan * n.rate / 36500 * daysOf(n);
  }
  // Does their APR go with their own fees? true / false / null when we can't tell. Room for a lender credit and for small differences in how lenders figure it
  const vaRoom = (n) => upfrontMi(n) === null ? n.loan * 0.037 : 0;
  function aprFits(n) {
    const s = impliedRaw(n), f = n.form; if (s === null || !f || typeof f.B !== "number" || typeof f.C !== "number") return null;
    return s >= -500 - (n.credits || 0) && s <= f.B + f.C + 500 + vaRoom(n);
  }
  function implied(n) {
    const s = impliedRaw(n), f = n.form || {}, top = typeof f.B === "number" && typeof f.C === "number" ? f.B + f.C + 150 : 3000; return s === null || s < -150 || s > top + vaRoom(n) ? null : Math.max(0, s);
  }
  /* Our own fees, from the workspace's fee templates (David 2026-12-22). The same choice the workspace makes: purchase or refinance, condo, and New Hampshire's own. */
  const STAMP = /deed|transfer|stamp|documentary/i, isRefi = (n) => /^(refinance|home equity)/i.test(n.purpose || "");
  function feeTemplate(list, n) {
    const l = (list || []).filter((t) => !/\bcash\b/i.test(t.name || "")), by = (re) => l.find((t) => re.test(t.name)), refi = isRefi(n);
    return (!refi && n.state === "NH" && l.find((t) => t.state === "NH")) || (refi ? by(/^(xpert )?refi/i) : (n.q || {}).home === "condo" ? by(/^(xpert )?condo/i) : null) || by(/^(xpert )?purchase$/i) || by(/^(xpert )?purchase/i) || null;
  }
  // What the borrower pays, line by line: { i (its place in the template), name, amt, box: A, BC or E, apr }. Prepaids aren't here: those are the same for every lender.
  function feeLines(items, n, st) {
    return (items || []).map((it, i) => {
      const stamp = STAMP.test(it.name), own = it.auto === false; let a = (+it.amt || 0) + (stamp ? n.price || 0 : n.loan || 0) * (+it.pct || 0) / 100, share = it.by === "S" || it.by === "L" ? 0 : 1;
      if (stamp && !own && isRefi(n)) a = 0; else if (stamp && !own && st === "CO") a = (n.price || 0) * 0.0001; else if (stamp && !own && st === "NH") a = Math.max(40, (n.price || 0) * 0.015);
      if (it.by === "X") { const v = +it.split || 0; share = it.splitBy === "$" ? Math.min(a, v) / (a || 1) : Math.min(100, v) / 100; } else if (stamp && !own && st === "NH" && it.by !== "S") share = 0.5;
      // Our own Loan Estimate prints processing in section B, so Box A is the rest of our lender fees (David's form, 2026-12-22)
      const f = feeKind(it.name, "C"), k = f.k === "other" && it.apr ? KIND.lender : f, box = stamp || k.k === "record" ? "E" : k.k === "uw" || k.k === "lender" ? "A" : "BC";
      return { i, name: it.name, k: k.k, amt: Math.round(a * share * 100) / 100, box, apr: k.apr && !/check\)/i.test(it.name), lender: k.lender, pays: share > 0, prepaid: !!it.prepaid };
    }).filter((l) => l.pays && !l.prepaid);
  }
  const feeSum = (lines, box) => lines.filter((l) => l.box === box).reduce((s, l) => s + l.amt, 0);
  /* Loan fees: the ones that go into the APR (David 2026-12-22: "not just box A"), the same rule on both sides. What another company sets (closing, condo
     certification...) is the same amount on both, from their form when we could read it, so neither side wins or loses on a guess.
     list: our fee template; a: her price. known = we read every line of theirs. Without that, theirs is only Box A and our lender fees outside Box A still count. */
  function loanFees(n, a) {
    const L = n.form && Array.isArray(n.form.lines) && n.form.lines.length ? n.form.lines.map(([k, amt, box]) => ({ ...(KIND[k] || KIND.other), amt, box })).filter((l) => l.k !== "mip") : null, sum = (x) => Math.round(x.reduce((s, l) => s + l.amt, 0) * 100) / 100;
    const mine = a && a.list ? feeLines(a.list, n, a.listFor).filter((l) => l.apr && l.box !== "A") : [], own = mine.filter((l) => l.lender).map((l) => ({ ...KIND[l.k], amt: l.amt })), known = !!L && n.fees !== null && n.fees !== undefined;
    const t = known ? L.filter((l) => l.apr && l.lender) : n.fees > 0 ? [...(n.points > 0 ? [{ ...KIND.points, amt: n.points }] : []), { ...KIND.lender, amt: n.fees - (n.points || 0) }] : [];
    const shared = known ? L.filter((l) => l.apr && !l.lender) : [], ours = a ? [...(a.points > 0 ? [{ ...KIND.points, amt: a.points }] : []), { ...KIND.uw, name: "Lender fees (Box A)", amt: a.fees }, ...own].filter((l) => l.amt > 0) : [];
    const typed = known && n.fees !== sum(L.filter((l) => l.box === "A")) ? n.fees - sum(L.filter((l) => l.box === "A")) : 0; // they fixed Box A by hand
    return { known, theirs: n.fees === null || n.fees === undefined ? null : sum(t) + typed + sum(shared), ours: a ? sum(ours) + sum(shared) : null, lines: { theirs: t, ours, shared }, extra: sum(own) + (known ? sum(shared) : sum(mine.filter((l) => !l.lender))), theirExtra: known ? sum(t) + typed + sum(shared) - n.fees : null };
  }
  // The same fees side by side, for people to read: { name, k, t (theirs, null = not read), o (ours), same (one amount for both) }. Box A is one line, like the form.
  function feeTable(lf, n) {
    const { theirs, ours, shared } = lf.lines, add = (l, f) => Math.round(l.filter(f).reduce((s, x) => s + x.amt, 0) * 100) / 100, isA = (x) => x.box === "A" && x.k !== "points" || /Box A/.test(x.name) || !lf.known && !x.box && x.k === "lender", pt = (x) => x.k === "points";
    const boxA = lf.known ? n.fees - add(theirs, pt) : add(theirs, (x) => !pt(x)), out = [["Points", "points", add(theirs, pt), add(ours, pt)], ["Lender’s own fees (Box A)", "A", boxA, add(ours, isA)]].filter((x) => x[2] || x[3]).map(([name, k, t, o]) => ({ name, k, t: t || 0, o, same: false }));
    const keys = [...new Set([...theirs.filter((x) => lf.known && !isA(x) && !pt(x)), ...ours.filter((x) => !isA(x) && !pt(x))].map((x) => x.k))];
    for (const k of keys) out.push({ name: KIND[k].name, k, t: lf.known ? add(theirs, (x) => x.k === k && !isA(x)) : null, o: add(ours, (x) => x.k === k && !isA(x)), same: false });
    for (const k of [...new Set(shared.map((x) => x.k))]) { const v = add(shared, (x) => x.k === k); out.push({ name: KIND[k].name, k, t: v, o: v, same: true }); }
    return out;
  }
  // Our fee list, small enough to save with an answer (the database takes 2,000 characters), and back again
  const slimList = (l) => l && l.map((x) => Object.fromEntries(Object.entries({ ...x, name: String(x.name || "").slice(0, 60) }).filter(([k, v]) => k === "name" || k === "amt" || k === "auto" && v === false || v && !(k === "by" && v === "B") && k !== "auto")));
  const fullList = (l) => l && l.map((x) => ({ amt: 0, pct: 0, by: "B", apr: false, prepaid: false, ...x }));
  const span = (m) => { const y = Math.floor(m / 12), r = m % 12; return [y ? `${y} year${y > 1 ? "s" : ""}` : "", r ? `${r} month${r > 1 ? "s" : ""}` : ""].filter(Boolean).join(", "); };
  // Works with whatever we have: a number they never gave stays null, and we only say who's cheaper when we can tell
  function theirs(n, years) {
    const N = n.term * 12, whole = n.loan && n.rate && n.term, lf = loanFees(n), fees = lf.theirs === null ? null : lf.theirs - (n.credits || 0), ap = theirApr(n);
    return { rate: n.rate || null, apr: ap && ap.apr, aprEst: !!ap && ap.est, loanFees: lf.theirs, known: lf.known, fees, pi: n.pi || (whole && !n.odd ? pmt(n.loan, n.rate, N) : null), cost: whole && !n.odd && fees !== null ? costOver(n.loan, n.rate, N, fees, years || 5) : null };
  }
  // a.years: how long they'll keep it (5 when nobody said). a.call: what Stephanie picked, ours / same / theirs; without one, the math says.
  // auto is what the math says: within about $100 a year is too close to call.
  function priced(n, a) {
    const N = n.term * 12, years = a.years || 5, lf = loanFees(n, a), fees = lf.ours - (a.credit || 0), yours = theirs(n, years);
    const ours = { rate: a.rate, apr: a.apr, boxA: a.points + a.fees, loanFees: lf.ours, lines: lf.lines, fees, pi: pmt(n.loan, a.rate, N), cost: costOver(n.loan, a.rate, N, fees, years) };
    const gap = yours.cost === null ? null : yours.cost - ours.cost;
    const auto = gap === null ? (n.odd ? "look" : "part") : gap > 100 * years ? "less" : gap < -100 * years ? "keep" : "same";
    return { yours, ours, gap, years, auto, kind: { ours: "less", same: "same", theirs: "keep", upfront: "upfront" }[a.call] || auto, front: trade(n, a, yours, ours) };
  }
  // Our cash to close: theirs, with only the lender's own charges swapped (Box A less lender credits). Everything else, seller credit
  // included, is the same whoever lends, so neither side looks better for guessing low (David 2026-12-22). null when we can't tell.
  function ourCash(n, c) {
    if (!(n.cash > 0) || c.yours.fees === null) return null; const k = checks(n), d = c.ours.fees - c.yours.fees;
    if (n.form && k.toYou === null || !n.form && n.purpose !== "Purchase" || k.cash === false) return null;
    const v = theirCash(n).v + (k.toYou ? -d : d); return v > 0 ? { v, toYou: !!k.toYou } : null;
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
    const seller = n.form && n.form.seller || 0; if (seller) say.push(`The seller credit of $${Math.round(seller).toLocaleString("en-US")} is on every option. It comes from the contract, not the lender.`);
    const opt = (name, rate, points, fees) => { let left = fees; if (left < 0) { points += left; left = 0; } return { name, type, term: n.term, rate, points: +(points / n.loan * 100).toFixed(3) || 0, fees: Math.round(left), downPct: down, ...mi, ...(seller ? { credit: Math.round(seller) } : {}) }; };
    // The workspace leaves lender fees out of our template, so any that sit outside Box A (processing) go in with each option. Tax service and registration are in the template
    const LENDERS = ["uw", "proc", "lender"], outside = (l) => l.filter((x) => LENDERS.includes(x[0]) && x[2] !== "A").reduce((s, x) => s + x[1], 0), exT = outside(n.form && n.form.lines || []), exO = a.list ? outside(feeLines(a.list, n, a.listFor).map((l) => [l.k, l.amt, l.box])) : 0;
    const list = keep ? [] : [opt(`With us, ${n.term} Yr Fixed`, a.rate, a.points, a.fees + exO - (a.credit || 0))];
    if (n.odd) say.push("Their loan isn't a plain fixed loan, so only ours is in. Add theirs by hand.");
    else if (!n.rate) say.push("We don't have their rate, so only ours is in.");
    else { const pts = n.points || 0, has = n.fees !== null && n.fees !== undefined; list.unshift(opt("Your other offer", n.rate, has ? pts : 0, has ? n.fees - pts + exT - (n.credits || 0) : 0)); if (!has) say.push("We don't have their lender fees, so option A shows $0 for them. Add them before you share it."); }
    if (!["Conventional", "FHA", "VA"].includes(n.type)) say.push("We couldn't tell the loan type, so it's set up as conventional.");
    if (type === "va") say.push("Check the VA funding fee.");
    if (type === "conv" && down < 20 && !(n.mi > 0)) say.push("Mortgage insurance is an estimate.");
    // Taxes, insurance and HOA: their form's own numbers when we read them (a year for the first two, the way the workspace keeps them)
    const hc = homeCosts(n), of = (k) => (hc.parts.find((p) => p[2] === k) || [0, 0])[1], whole = of("both") + of("all"), oth = hc.parts.find((p) => p[2] === "other"), $ = (v) => "$" + Math.round(v).toLocaleString("en-US");
    let taxM = of("tax") + whole * 0.8 / 1.35, insM = of("ins") + whole * 0.55 / 1.35, hoa = 0; const more = [];
    if (oth && /^HOA/.test(oth[0])) hoa = Math.round(oth[1]); else if (oth && /insurance/i.test(oth[0])) insM += oth[1]; else if (oth) taxM += oth[1];
    const fx = n.fix || {}, told = ["tax", "ins", "both"].filter((k) => typeof fx[k] === "number");
    if (told.length) say.push(`${told.map((k) => FIXABLE[k]).join(" and ").replace(/^./, (c) => c.toUpperCase())}: Stephanie’s figure${told.length > 1 ? "s" : ""}, not the form’s. The form said ${$(homeCosts(n, true).real ? homeCosts(n, true).sum : 0)} a month in all.`);
    if (hc.real) {
      if (of("both")) say.push(`Taxes and insurance are ${$(whole)} a month${typeof fx.both === "number" ? "" : " on their form"}. How it splits between the two is our estimate.`);
      if (of("all")) say.push(`Their form shows ${$(whole)} a month for taxes, insurance and anything else, like HOA${n.home.escrow !== null && n.home.total - n.home.escrow > 1 ? `, and ${$(n.home.total - n.home.escrow)} of it isn't in escrow` : ""}. It's all in taxes and insurance for now. Ask if there's an HOA.`);
      if (oth && n.home.worked && typeof n.hoa !== "number") say.push(`${oth[0]} of ${$(oth[1])} a month is worked out from their form. Check it with them.`);
      if (oth && !hoa) say.push(`${oth[0]} is counted in ${/insurance/i.test(oth[0]) ? "home insurance" : "property taxes"}, not in HOA.`);
    }
    const taxes = Math.round(taxM * 12), insurance = Math.round(insM * 12), ofPrice = (v) => +(v / n.price * 100).toFixed(4);
    if (keep) {
      const rest = Math.round(((taxes + insurance) / 12 + hoa + (type === "conv" ? n.mi || base * (mi.mi || 0) / 1200 : base * (mi.mi || 0) / 1200)) * 100) / 100;
      more.push({ id: id + "x", kind: "amort", title: "Pay less interest", shared: true, theirs: true, data: { loan: Math.round(n.loan), rate: n.rate, term: n.term, extra: 200, lump: 0, lumpYear: 5, yearly: 0, schedule: false, opt: "", other: rest, roundTo: 0 } },
        { id: id + "e", kind: "equity", title: "Your equity", shared: true, theirs: true, data: { mode: "equity", st: n.state || "CO", apprSrc: "custom", appr: 3, price: n.price, downPct: down, rate: n.rate, term: n.term, years: 10, asking: n.price, over: 15000, value: n.price } });
    }
    const title = `${refi ? "Refinance" : "Purchase"} Options: ${type === "conv" ? "" : n.type + " "}${n.term} Yr Fixed`;
    const tab = { id, kind: "compare", title: keep ? "Your loan" : "Your other offer", shared: true, ...(keep ? { theirs: true } : {}), needFees: refi ? "refi" : "purchase", ...(!keep && a.list ? { feeItems: fullList(a.list), feeState: a.listFor || "" } : {}), data: { ...(n.tape && n.tape.text ? { notes: { add: [n.tape.text], sign: n.tape.text } } : {}), price: n.price, taxes, insurance, hoa, appreciation: 3, horizon: a.years || 7, ...(keep && !refi ? { frefi: { on: true, yr: 3, drop: 1, fixed: false, rate: null, cost: null, roll: true, view: "today" } } : {}), taxPct: hc.real || hc.fixed ? ofPrice(taxes) : 0.8, insPct: hc.real || hc.fixed ? ofPrice(insurance) : 0.55, payoff: null, irrrl: false, closing: { template: "", items: [] }, scenarios: list } };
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

  const api = { STATES, pmt, bal, interest, costOver, payoff, aprOf, toLines, readPages, readLE, namesOn, shapeOf, firstNames, isoDate, market, theirs, ourApr, priced, lessUpFront, span, homeCosts, stateName, typical, condoFee, review, moved, theirCash, draftNote, implied, impliedRaw, aprFits, feeTemplate, feeLines, feeSum, feeKind, linesOn, loanFees, feeTable, slimList, fullList, theirApr, KIND, checks, lows, restOf, ourCash, clientTab, addTab, sameAs, whenShe };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.LoanCheck = api;
})(typeof window !== "undefined" ? window : globalThis);
