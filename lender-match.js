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
  const searched = sc.text && (`${g.lender} ${name}`).toLowerCase().includes(sc.text);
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
