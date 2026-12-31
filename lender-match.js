// Lender program matching, shared by the staff Lender finder (lenders.html) and the workspace assistant's "Check lenders"
// (workspace.html). Logic only: the program list itself is private and loads after staff sign-in (never in this repo).
// Same rules as the website chat's product check (supabase/functions/draft-reader/index.ts, matchPrograms).
const STATES = { AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "District of Columbia", FL: "Florida",
  GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts",
  MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
  NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee",
  TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming" };
// Programs named for a niche only show when that niche is picked (same rule as the chat), unless you search for it by name
const NICHE = [[/cannabis/i, "cannabis"], [/\bITIN\b/i, "itin"], [/foreign national|\bFN\b/i, "fn"], [/DSCR|investor cash ?flow/i, "dscr"], [/reverse|HECM/i, "reverse"],
  [/construction|\blot\b/i, "construction"], [/bridge|fix.{0,5}flip/i, "bridge"], [/commercial/i, "commercial"], [/condotel/i, "nonwarr"], [/short.?term rental|airbnb/i, "str"],
  [/manufactured|mobile/i, "manufactured"], [/renovation|rehab/i, "reno"]];
// Everyday words staff might type for each situation tag (lowercase)
const TEXT_TAGS = { itin: ["itin", "no ssn", "no social", "tax id", "taxpayer id", "undocumented"], fn: ["foreign national", "foreign"], bank_stmt: ["bank statement"],
  dscr: ["dscr", "debt service"], str: ["short term rental", "short-term rental", "airbnb", "vrbo"], credit_event: ["bankruptcy", "foreclosure", "short sale"],
  nonwarr: ["non-warrantable", "nonwarrantable", "condotel"], asset: ["asset depletion", "asset based", "asset-based"], pnl: ["p&l", "profit and loss"],
  cross: ["blanket", "cross collateral", "cross-collateral"], entity: ["llc"], reverse: ["reverse", "hecm"], cannabis: ["cannabis"], manufactured: ["manufactured", "mobile home"] };
function notInStates(states, st) {
  const nm = STATES[st];
  for (const m of String(states || "").matchAll(/\bnot\s+(?:(?:available|offered|allowed|eligible)\s+)?(?:in\s+)?([^.;]*)/gi)) {
    const list = m[1].replace(/\b[A-Z][a-z]+(?: [A-Z][a-z]+)*(?: County)? [A-Z]{2}\b/g, "");
    if (new RegExp(`\\b${st}\\b`).test(list) || new RegExp(`\\b${nm}\\b`, "i").test(list)) return true;
  }
  return false;
}
const keyOf = (g) => `${String(g.lender).trim().toLowerCase()}|${String(g.program).trim().toLowerCase()}`;
// Returns null when the program is out, else { kind: "fit" | "call", cap, unknown: [] }
function check(g, sc) {
  const tags = Array.isArray(g.tags) ? g.tags : [];
  const name = String(g.program || "");
  // A name search matches from the start of a word ("itin" finds "ITIN", not "underwriting")
  // It also matches the program's situation tags, with everyday words for them ("ITIN", "no SSN", "tax ID" find every ITIN-tagged
  // program, even when ITIN isn't in its name; Investor Directory note 2026-12-10)
  const searched = sc.text && (new RegExp(`(^|[^a-z0-9])${sc.text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(`${g.lender} ${name}`.toLowerCase())
    || tags.some((t) => (TEXT_TAGS[t] || [t]).some((w) => w.length > 2 && sc.text.length > 2 && (w.startsWith(sc.text) || sc.text.includes(w)))));
  if (sc.text && !searched) return null;
  // With nothing filled in, every program shows (browse mode). Once details are in, niche programs need their situation picked.
  const browsing = !sc.text && sc.score == null && sc.loan == null && sc.ltv == null && sc.dti == null && !sc.occ && !sc.state && !sc.tags.length;
  if (!searched && !browsing) {
    if (/doctor|physician|medical pro|\bMD\b|medpro/i.test(name) && !sc.tags.length) return null;
    if (/disaster|203\(h\)/i.test(name) && !sc.tags.length) return null;
    const wantsSecond = sc.tags.includes("second");
    if (tags.includes("second") && !wantsSecond) return null;
    if (/\bHELOC\b|\bHELOAN\b/i.test(name) && !wantsSecond) return null;
    if (NICHE.some(([re, t]) => re.test(name) && !sc.tags.includes(t) && !(t === "dscr" && sc.tags.includes("str")))) return null;
  }
  if (!sc.tags.every((t) => tags.includes(t) || (t === "agency" && g.status === "agency"))) return null;
  const unknown = [];
  if (sc.score != null) { if (g.min_fico == null) unknown.push("min score"); else if (g.min_fico > sc.score) return null; }
  let cap = g.max_ltv ?? g.max_cltv ?? null;
  if (cap != null) {
    for (const t of sc.tags) if (g.caps && g.caps[t] != null) cap = Math.min(cap, g.caps[t]);
    if (sc.occ && g.occ_caps && g.occ_caps[sc.occ] != null) cap = Math.min(cap, g.occ_caps[sc.occ]);
  }
  if (sc.ltv != null) { if (cap == null) unknown.push("max LTV"); else if (sc.ltv > cap) return null; }
  if (sc.loan != null) {
    if (g.min_loan != null && sc.loan < g.min_loan) return null;
    if (g.max_loan != null && sc.loan > g.max_loan) return null;
    if (g.min_loan == null && g.max_loan == null && g.status !== "agency") unknown.push("loan limits");
  }
  if (sc.occ && g.occupancy && !String(g.occupancy).includes(sc.occ)) return null;
  if (sc.state) {
    const nm = STATES[sc.state];
    if (new RegExp(`not (available|offered|allowed|eligible) in [^.;]*\\b(${nm}|${sc.state})\\b`, "i").test(`${g.notes || ""} ${g.states || ""}`)) return null;
    if (notInStates(g.states, sc.state)) return null;
  }
  if (sc.tags.includes("credit_event") && (g.status === "agency" || tags.includes("agency"))) unknown.push("waiting period");
  // Client DTI (Investor Directory rules, 2026-12-07): only a "limit" program with a max on file is ruled out above it; above the
  // standard limit is a warning (higher tier has conditions); "not used" (DSCR, asset-only...) and "no set max" (VA-style) are never
  // ruled out on DTI; nothing on file = check with the lender.
  let dtiWarn = "";
  if (sc.dti != null) {
    const t = g.dti_type;
    if (t === "limit") {
      if (g.max_dti == null) unknown.push("max DTI");
      else if (sc.dti > g.max_dti) return null;
      else if (g.dti_std != null && sc.dti > g.dti_std) dtiWarn = `DTI over the standard ${g.dti_std}%: the higher tier (up to ${g.max_dti}%) has conditions`;
    } else if (t === "no set max") {
      if (g.dti_std != null && sc.dti > g.dti_std) dtiWarn = `DTI over the usual ${g.dti_std}% benchmark: AUS and residual income decide`;
    } else if (t !== "not used") unknown.push("max DTI");
  }
  const fit = (g.status === "agency" || g.status === "verified") && !unknown.length;
  return { kind: fit ? "fit" : "call", cap, unknown, dtiWarn };
}

// Programs ruled out by ONE limit (score, LTV, loan amount, occupancy, state or DTI), with that limit in plain words, so a search
// that finds little shows what's close (David 2026-12-10: an ITIN search showed nothing because of the down payment).
// Only programs that already fit the picked situation(s) count.
function nearMiss(g, sc) {
  if (check(g, sc)) return null;
  const range = g.min_loan != null || g.max_loan != null ? `${g.min_loan != null ? "$" + Math.round(g.min_loan).toLocaleString("en-US") : "?"} to ${g.max_loan != null ? "$" + Math.round(g.max_loan).toLocaleString("en-US") : "?"}` : "";
  const tries = [
    [{ ltv: null }, () => `max LTV ${(check(g, { ...sc, ltv: null }) || {}).cap ?? g.max_ltv ?? g.max_cltv}%${sc.ltv != null ? ` (client ${sc.ltv}%)` : ""}`],
    [{ score: null }, () => `min score ${g.min_fico}${sc.score != null ? ` (client ${sc.score})` : ""}`],
    [{ loan: null }, () => `loan amount ${range}`],
    [{ occ: null }, () => `occupancy ${Array.isArray(g.occupancy) ? g.occupancy.join(", ") : g.occupancy}`],
    [{ state: null }, () => `not offered in ${sc.state}`],
    [{ dti: null }, () => `max DTI ${g.max_dti}%`],
  ];
  for (const [patch, why] of tries) if (check(g, { ...sc, ...patch })) return why();
  return null;
}
function nearMisses(list, sc, max = 10) {
  if (!sc.tags || !sc.tags.length) return [];
  const out = [];
  for (const g of list) { const why = nearMiss(g, sc); if (why) out.push([g, why]); }
  out.sort((a, b) => (b[0].top30 ? 1 : 0) - (a[0].top30 ? 1 : 0) || String(a[0].lender).localeCompare(String(b[0].lender)));
  return out.slice(0, max);
}

// Save a search for 90 days (supabase/020_lender_searches.sql; staff only, never in GitHub). Emails, phone and ID numbers are taken
// out of the question here; the workspace also takes out the client's name before calling. Never blocks or breaks the search.
// Social Security numbers out of typed text: same filter as the website chat (tests/chat-ssn.test.js keeps every copy the same)
const SSN = /\d{3}-\d{2}-\d{4}|\d{3}(?:[ \t\u00A0._\u2010-\u2015\u2212-]{1,3}\d{2}[ \t\u00A0._\u2010-\u2015\u2212-]{1,3}|\/\d{2}\/|-\d{2})\d{4}|\d{9}/g;
const noSsn = (t, put) => String(t).replace(SSN, (m, i, s) => {
  const before = s.slice(0, i), after = s.slice(i + m.length);
  return /\d$/.test(before) || /^\d/.test(after) || (!/^\d{3}-\d{2}-/.test(m) && (/\$\s*$|\d[.,]$/.test(before) || /^[.,]\d/.test(after))) ? m : put;
});
function scrubSearch(t) {
  return noSsn(t || "", "[number]").replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email]").replace(/\(?\b\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/g, "[phone]")
    .replace(/\b\d{3}-\d{2}-\d{4}\b|\b9\d{2}-[78]\d-\d{4}\b|\b\d{9,}\b/g, "[number]").slice(0, 1500);
}
async function logLenderSearch(sb, source, question, filters, res, near, answer) {
  try {
    const { data: u } = await sb.auth.getUser();
    const fits = res.filter((x) => x[1].kind === "fit").length;
    await sb.from("lender_searches").insert({ source, created_by: u?.user?.email || null, question: scrubSearch(question), filters: filters || {},
      fits, calls: res.length - fits, top: res.slice(0, 10).map(([g, r]) => `${g.lender}: ${g.program}${r.kind === "fit" ? "" : " (worth a call)"}`),
      near: (near || []).slice(0, 10), answer: String(answer || "").slice(0, 6000) });
  } catch (e) { /* saving is best effort */ }
}
