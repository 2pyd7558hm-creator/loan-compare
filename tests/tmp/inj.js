function noteBasics(text) {
  const parts = text.split(/,(?!\d{3})|[;\n]+/).map((x) => x.trim()).filter(Boolean);
  const low = text.toLowerCase();
  let price = null, st = null, name = null;
  // Extras for the other calculators: "rent 2400", "income 95k", "wait" / "cost of waiting", "afford"
  const RENT_RE = /\brent(?:ing|s)?\s*(?:is|of|at|:)?\s*\$?\s*(\d[\d,]*(?:\.\d+)?)\s*(k)?/i, INC_RE = /\b(?:income|makes?|salary)\s*(?:is|of|:)?\s*\$?\s*(\d[\d,]*(?:\.\d+)?)\s*(k)?/i;
  const numK = (mm) => mm ? parseFloat(mm[1].replace(/,/g, "")) * (mm[2] ? 1000 : 1) : null;
  let rent = numK(text.match(RENT_RE)), income = numK(text.match(INC_RE));
  if (rent !== null && rent < 100) rent = null;
  if (income !== null && income < 1000) income = null;
  // Street address anywhere in the text: "The property address is 1224 Main St."
  const STREET_RE = /\b\d{1,6}\s+(?:[NSEW]\.?\s+)?(?:[A-Za-z0-9'-]+\s+){1,3}?(?:St|Street|Ave|Avenue|Rd|Road|Dr|Drive|Ln|Lane|Ct|Court|Blvd|Boulevard|Way|Pl|Place|Cir|Circle|Pkwy|Parkway|Ter|Terrace|Trl|Trail|Hwy|Loop)\b/;
  const am = text.match(STREET_RE);
  let addr = am ? am[0] : null;
  // "2 extra payments a year" / "$200 extra a month" for the extra payments tab
  const NUMW = { one: 1, two: 2, three: 3, four: 4 };
  const xy = text.match(/\b(\d+|one|two|three|four)\s+extra\s+(?:monthly\s+)?payments?\s+(?:a|per|each|every)\s+year/i);
  const xm = text.match(/\$\s*(\d[\d,]*)\s*(?:extra\s+)?(?:a|per|each|every)\s+month|\bextra\s+\$?\s*(\d[\d,]*)\s*(?:a|per|each|every)\s+month/i);
  const extraYearN = xy ? (NUMW[xy[1].toLowerCase()] || +xy[1]) : null, extraMonth = xm ? +(xm[1] || xm[2]).replace(/,/g, "") : null;
  const textP = text.replace(RENT_RE, " ").replace(INC_RE, " ").replace(STREET_RE, " ").replace(/\b([A-Z]{2})\s+\d{5}(?:-\d{4})?\b/g, "$1").replace(/\b\d{1,3}\s*(?:credit\s*)?(?:score|fico)\b|\b(?:score|fico)\s*(?:of|is)?\s*\d{3}\b/gi, " ");
  const m = textP.match(/\$?\s*(\d{1,3}(?:,\d{3})+|\d{4,})(?:\.\d+)?\s*(k|m)?\b|\$\s*(\d+(?:\.\d+)?)\s*(k|m)\b|\b(\d+(?:\.\d+)?)\s*(k|m)\b/i);
  if (m) {
    const num = parseFloat((m[1] || m[3] || m[5]).replace(/,/g, "")), unit = (m[2] || m[4] || m[6] || "").toLowerCase();
    price = unit === "k" ? num * 1e3 : unit === "m" ? num * 1e6 : num;
    if (price < 10000) price = null;
  }
  name = cueName(text);
  for (const p of parts) {
    const up = p.toUpperCase().replace(/\./g, "");
    // "hi", "in", "me", "or", "ok" are words too: count those as states only when typed in capitals
    const capsOk = p === p.toUpperCase() || !/^(HI|IN|ME|OR|OK|OH|ID|PA|MA|AL|LA|DE|MO|MS|NE|CT)$/.test(up);
    if (!st && capsOk && US_STATES.includes(up) && up !== "VA") { st = up; continue; }
    if (!st && up === "VA" && parts.filter((x) => /\bva\b/i.test(x)).length > 1) { st = up; continue; }
    // a street address starts with a number, but "700 score", "2 extra payments" or "3000 rent" aren't addresses
    if (!addr && /^\d+\s+\S+/.test(p) && !/^\$?\d[\d,]*(\.\d+)?\s*(k|m)?$/i.test(p) && !OPT_WORD.test(p) && !/\b(score|fico|credit|mid|extra|payments?|pmts?|rent|income|months?|days?|units?|beds?|baths?|kids?|years?|people|loans?|debts?|student|car|cards?|cc|saved|savings|down|dn|balance|owes?|heloc|mo|monthly)\b/i.test(p) && !/\d\.\d|%/.test(p)) { addr = p; continue; }
    let q = p.replace(/^(?:buyers?|borrowers?|clients?|names?|for)\s*[:\-]?\s+/i, "");
    // "Stephanie Jones Purchase": keep the name, drop the loan words after it (needs two name words first, so "Eagle County" isn't a name)
    const qw = q.split(/\s+/), cut = qw.findIndex((w) => NAME_STOP.test(w.replace(/[.]/g, "")));
    if (cut >= 2 && qw.slice(0, cut).every((w) => /^[a-z][a-z.'-]*$|^&$|^and$/i.test(w))) q = qw.slice(0, cut).join(" ").replace(/(?:\s+(?:and|&))+$/i, "");
    const qws = q.split(/\s+/), lastW = qws[qws.length - 1];
    const place = qws.length > 1 && (US_STATES.includes(lastW.toUpperCase().replace(/\./g, "")) && lastW === lastW.toUpperCase() || STATE_WORDS.test(lastW)) || qws.some((w) => STATE_WORDS.test(w) && w !== "New");
    if (!name && !place && /^[a-z][a-z .'&-]+$/i.test(q) && !qws.some((w) => NAME_STOP.test(w)) && !US_STATES.includes(q.toUpperCase())) name = q;
  }
  if (!st) { const sm = (text.match(/\b[A-Z]{2}\b/g) || []).find((x) => US_STATES.includes(x) && x !== "VA"); if (sm) st = sm; }
  if (!name) {
    const words = text.replace(/^(?:buyers?|borrowers?|clients?|names?|for)\s*[:\-]?\s+/i, "").split(/\s+/), keep = [];
    for (const w of words) {
      const bare = w.replace(/[,;:.]+$/, "");
      if (!/^[a-z][a-z.'-]*$|^&$|^and$/i.test(bare) || NAME_STOP.test(bare) || (US_STATES.includes(bare.toUpperCase()) && keep.length >= 2)) break;
      keep.push(bare); if (/[,;]$/.test(w)) break;
    }
    while (keep.length && /^(and|&)$/i.test(keep[keep.length - 1])) keep.pop();
    if (keep.length >= 1 && keep.length <= 6) name = keep.join(" ");
  }
  return { parts, low, price, st, name, addr, rent, income, extraYearN, extraMonth };
}
function noteFacts(text) {
  const n = (m) => m ? parseFloat(m[1].replace(/,/g, "")) * (/^k/i.test(m[2] || "") ? 1000 : 1) : null;
  const F = {};
  const hoa = n(text.match(/\bhoa\s*(?:dues|fees?)?\s*(?:is|of|:)?\s*\$?\s*(\d[\d,]*)(k)?/i) || text.match(/\$?\s*(\d[\d,]*)(k)?\s*(?:\/\s*mo\s*)?hoa\b/i)); if (hoa >= 10 && hoa < 5000) F.hoa_monthly = hoa;
  const wm = text.match(/\bwait(?:ing)?\s+(?:for\s+)?(\d+|a|one|two|six)\s*(mo|months?|yrs?|years?)\b/i);
  if (wm) { const k = { a: 1, one: 1, two: 2, six: 6 }[wm[1].toLowerCase()] || +wm[1]; F.wait_months = /^y/i.test(wm[2]) ? k * 12 : k; }
  const bid = n(text.match(/\$?\s*(\d[\d,]*)\s*(k)?\s+(?:over|above)\s+(?:asking|ask|list)/i)); if (bid >= 1000) F.bid_over = bid;
  const debts = n(text.match(/\b(?:debts?|debt payments?)\s*(?:are|is|of|:)?\s*\$?\s*(\d[\d,]*)(k)?\s*(?:\/\s*mo|a month|per month|monthly)/i)); if (debts >= 10 && debts < 20000) F.monthly_debts = debts;
  // "300 student loans", "car pmt 450": small amounts next to a debt are monthly payments (added up)
  if (!F.monthly_debts) {
    const DEBT = String.raw`(?:student\s+loans?|car\s+(?:pmt|payment|loan)|auto\s+(?:pmt|payment|loan)|truck\s+(?:pmt|payment)|credit\s+cards?|cards?|cc)`;
    let sum = 0;
    for (const m of text.matchAll(new RegExp(String.raw`(?<![\d.,])\$?\s*(\d{1,3}(?:,\d{3})+|\d+)\s*(?:\/\s*mo\s*)?(?:in\s+|for\s+)?` + DEBT + String.raw`\b|\b` + DEBT + String.raw`\s*(?:pmts?|payments?)?\s*(?:is|of|:)?\s*\$?\s*(\d{1,3}(?:,\d{3})+|\d+)\b(?![.\d]|\s*k)`, "gi"))) {
      const v = +String(m[1] || m[2]).replace(/,/g, ""); if (v >= 10 && v < 5000) sum += v;
    }
    if (sum) F.monthly_debts = sum;
  }
  return F;
}