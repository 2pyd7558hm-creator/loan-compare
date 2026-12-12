// Supabase Edge Function: directory-sync
// David's "Searchable Investor Directory" project POSTs its full programs.json here after each update. This replaces the
// private lender_directory row (id 'programs') that the chat's product check reads. The data never goes to GitHub.
//
// Request: POST, body = programs.json ({ tags: {...}, programs: [...] }), headers
//   Authorization: Bearer <DIRECTORY_SYNC_TOKEN>, X-Programs-Sha256 (hex sha256 of the body), X-Programs-Count, X-Programs-Exported (YYYY-MM-DD)
// Reply: 200 {"ok": true, "count": <programs received>, "kept": <programs stored>}; anything else is a failed send.
//
// Checks: token (constant-time), size <= 2 MB, sha256 matches, valid JSON with tags + programs, every program has the
// required fields, at least 100 programs, count header matches. Then the same trim the manual "update the lenders" path uses
// (drop status 'from your list'; keep matching fields; notes = only "not available in ..." sentences) and one database call,
// replace_lender_directory (supabase/013_directory_sync.sql), which copies the current row to 'programs_previous' and writes
// the new one in a single transaction. Only that one previous copy is kept (each send overwrites it); roll back by running
// that function with the 'programs_previous' data.
// Never logs the body or the token.
//
// Since 2026-12-05 the send also carries approved_states (the states Xpert Home Lending is licensed to lend in, from David's
// State Licensing list): { codes: ["AL", ...], states: [...], not_licensed: [...], rule, updated }. It's saved in the same row
// (data.approved_states: codes, loan_officers, not_licensed, rule, updated) and the chat checks the PROPERTY state against it. A send without it
// (or with a broken one) keeps the list already saved, so one bad send can't switch the check off.
//
// Since 2026-12-07 the send also carries conforming_loan_limits (FHFA conforming loan limits, from the Investor Directory's copy of
// Fannie Mae's Loan Limit Look-Up Table): { baseline, ceiling_most_high_cost, highest } (each keyed "1".."4" units) and high_cost:
// [{ state, county, fips, area, licensed, limits: { "1".."4" } }] (every county not listed uses the baseline). It's saved the same
// way as approved_states (data.conforming_loan_limits); a send without it (or with a broken one) keeps the saved one. Public figures.
//
// Since 2026-12-10 (Ask the AEs) the same address also takes two other sends, told apart by the header X-Send-Kind (same token,
// same X-Programs-Sha256 check; X-Programs-Count is ignored):
//   ae_contacts: the Investor Directory's ae-contacts.json ({ updated, source_file, contacts: { "<lender>": { sheet_name, ae, email,
//                phone, source, check } } }), keyed by the same lender names as programs.json. Saved to table ae_contacts
//                (supabase/019_ask_the_aes.sql): file columns replaced, staff fixes (*_staff columns) never touched, lenders no longer
//                sent are removed unless staff fixed them. Reply {"ok": true, "kind": "ae_contacts", "count", "with_email"}.
//   ae_answers:  { answers: [{ lender, verdict: "yes"|"maybe"|"no", topic, summary, ref, date: "YYYY-MM-DD" }] }: added to table
//                ae_answers; the same lender + ref + summary is never saved twice. Reply {"ok": true, "kind": "ae_answers", "received", "added"}.
// Both are internal (AE names, emails, phones; what AEs said): never public, never in GitHub.
//
// Deploy with Verify JWT OFF (the sender has no Supabase sign-in). Secret: DIRECTORY_SYNC_TOKEN (long random string David makes).

import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const MAX_BYTES = 2 * 1024 * 1024;
const MIN_PROGRAMS = 100;
const REQUIRED = ["lender", "program", "tags", "min_fico", "max_ltv", "max_cltv", "ltv_at_min_fico", "min_loan", "max_loan", "occupancy",
  "docs", "credit_seasoning", "min_dscr", "states", "notes", "source_url", "captured", "status", "top30"];
const KEEP = ["lender", "program", "status", "top30", "min_fico", "max_ltv", "max_cltv", "ltv_at_min_fico", "min_loan", "max_loan", "caps", "occ_caps"];
const NOT_IN = /not (available|offered|allowed|eligible) in/i;
// Max DTI (Investor Directory note, 2026-12-07; field names are theirs, don't rename): max_dti and dti_std are percents (empty = not
// found yet, never zero), dti_type is "limit" | "not used" | "no set max" | empty. dti_notes (conditions) goes to staff_details.
const DTI_TYPES = ["limit", "not used", "no set max"];
// deno-lint-ignore no-explicit-any
export function dtiFields(p: any) {
  // deno-lint-ignore no-explicit-any
  const r: any = {};
  for (const k of ["max_dti", "dti_std"]) {
    const v = p[k] === "" || p[k] == null ? NaN : Number(String(p[k]).replace(/%/g, "").trim());
    if (isFinite(v) && v > 0 && v <= 100) r[k] = v;
  }
  const t = String(p.dti_type ?? "").trim().toLowerCase();
  if (DTI_TYPES.includes(t)) r.dti_type = t;
  return r;
}

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function safeEqual(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function sha256Hex(bytes: Uint8Array) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(h).map((x) => x.toString(16).padStart(2, "0")).join("");
}

// Same trim as the manual path (thread "Update lender program directory", 2026-12-04)
// deno-lint-ignore no-explicit-any
export function trimDirectory(d: any, captured: string) {
  // David's rule (2026-12-04): one row per lender + program name, always the newest. If a send repeats a lender + program,
  // keep the one with the latest captured date (a tie keeps the later row). Older versions are simply not stored.
  // deno-lint-ignore no-explicit-any
  const newest = new Map<string, any>();
  for (const p of d.programs) {
    if (p.status === "from your list") continue;
    const key = `${String(p.lender).trim().toLowerCase()}|${String(p.program).trim().toLowerCase()}`;
    const old = newest.get(key);
    if (!old || String(p.captured || "") >= String(old.captured || "")) newest.set(key, p);
  }
  // deno-lint-ignore no-explicit-any
  const out: any[] = [];
  for (const p of newest.values()) {
    // deno-lint-ignore no-explicit-any
    const r: any = {};
    for (const k of KEEP) if (p[k] !== undefined && p[k] !== null) r[k] = p[k];
    Object.assign(r, dtiFields(p));
    for (const k of ["tags", "occupancy", "states"]) {
      const v = p[k];
      if (v && (!Array.isArray(v) || v.length)) r[k] = v;
    }
    const sents = String(p.notes || "").split(/(?<=[.;])\s+/).map((s) => s.trim()).filter((s) => NOT_IN.test(s));
    if (sents.length) r.notes = sents.join(" ");
    out.push(r);
  }
  return { captured, programs: out, staff_details: staffDetails([...newest.values()]) };
}

// Public DTI summary (David 2026-12-07: "per loan type, from our list"). For the public affordability calculator and the website
// chat: the USUAL (standard) DTI limit for conventional and VA and the top limit for FHA, the median across our agency programs of that type, using
// dti_std (the limit before extra conditions) or max_dti when there's only one limit; "no set max" programs count their dti_std
// benchmark. Primary-home purchase programs only (investment, second home, cash-out, renovation, manufactured, DPA and low-score
// programs are left out). Numbers only: no lender or program names, so it is safe for the public function public_dti_limits().
const DTI_TYPE_RE: Record<string, RegExp> = {
  va: /\bVA\b/,
  fha: /\bFHA\b/,
  conv: /conventional|fannie|freddie|homeready|home possible|conforming|agency high balance/i,
};
const DTI_SKIP = /invest|second home|cash.?out|renovation|homestyle|rehab|manufactured|\bMH\b|\bDPA\b|assistance|score|blended|\b5\d\d\b|ITIN|jumbo|non.?QM|DSCR|HELOC|reverse|HECM|203\(h\)|disaster|doctor|physician/i;
const JUMBO_SKIP = /invest|second home|cash.?out|renovation|non.?QM|DSCR|bank|1099|asset|P\s*&\s*L|profit|ITIN|foreign|interest.?only|HELOC|second lien|closed.?end|doctor|physician|manufactured|\b5\d\d\b/i;
const JUMBO_SKIP_TAG = /non.?qm|dscr|bank|1099|asset|itin|foreign|invest|second|heloc|doctor|physician/i;
// deno-lint-ignore no-explicit-any
export function publicDti(programs: any[], captured = "") {
  const vals: Record<string, number[]> = { conv: [], fha: [], va: [], jumbo: [] }, noMax: Record<string, number> = { conv: 0, fha: 0, va: 0, jumbo: 0 };
  for (const p of programs) {
    const tags = Array.isArray(p.tags) ? p.tags : [];
    // Jumbo (David 2026-12-12, public affordability calculator): prime jumbo primary-purchase programs (not agency), their TOP limit
    const pname = String(p.program || "");
    if (/jumbo/i.test(pname) && !JUMBO_SKIP.test(pname) && !tags.some((t: unknown) => JUMBO_SKIP_TAG.test(String(t)))) {
      const v = p.dti_type === "limit" ? (p.max_dti ?? p.dti_std) : p.dti_type === "no set max" ? p.dti_std : null;
      if (typeof v === "number" && v >= 30 && v <= 65) { vals.jumbo.push(v); if (p.dti_type === "no set max") noMax.jumbo++; }
      continue;
    }
    if (!(p.status === "agency" || tags.includes("agency"))) continue;
    const name = String(p.program || "");
    if (DTI_SKIP.test(name)) continue;
    const type = DTI_TYPE_RE.va.test(name) ? "va" : DTI_TYPE_RE.fha.test(name) ? "fha" : DTI_TYPE_RE.conv.test(name) ? "conv" : "";
    if (!type) continue;
    // FHA uses its TOP limit (David 2026-12-08: its 43% standard is the manual-underwrite figure; most FHA approvals go higher)
    const v = p.dti_type === "limit" ? (type === "fha" ? (p.max_dti ?? p.dti_std) : (p.dti_std ?? p.max_dti)) : p.dti_type === "no set max" ? p.dti_std : null;
    if (typeof v === "number" && v >= 30 && v <= 65) { vals[type].push(v); if (p.dti_type === "no set max") noMax[type]++; }
  }
  // deno-lint-ignore no-explicit-any
  const out: any = { captured };
  for (const [t, a] of Object.entries(vals)) {
    if (!a.length) continue;
    const s = [...a].sort((x, y) => x - y), mid = s.length >> 1;
    const med = s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
    out[t] = { usual: Math.round(Math.min(57, Math.max(36, med))), programs: a.length };
    // Mostly "no set max" (VA-style): no cap, it works if it scores through AUS. David 2026-12-08: "we've done them into the 50%
    // DTI range", so the usual range shown is 50% (the benchmark, e.g. 41%, is kept for reference only)
    if (noMax[t] * 2 > a.length) { out[t].no_max = true; out[t].benchmark = out[t].usual; out[t].usual = Math.max(out[t].usual, 50); }
  }
  return out;
}

// Staff-only extras for the Lender finder (lenders.html) and its AI helper (lender-ask): the guideline fields the chat's
// trim leaves out, keyed "lender|program" (lower case). Saved in the same private row; the website chat never reads them
// (they're outside "programs") and they never go to GitHub. Long values are cut so one send stays well under the 2 MB cap.
// guideline_file: OUR saved copy of the program's guidelines (a private Google Drive file link or id) for the reader window.
// guideline_summary: a short plain-text summary of those guidelines (kept under 4,000 characters), used by the reader and the AI box.
const DETAIL_KEYS = ["docs", "credit_seasoning", "min_dscr", "notes", "source_url", "captured", "guideline_file", "guideline_summary", "dti_notes"];
// deno-lint-ignore no-explicit-any
function cleanDetail(v: any, max: number): any {
  if (v == null || v === "") return undefined;
  if (typeof v === "number" || typeof v === "boolean") return v;
  if (typeof v === "string") return v.trim().slice(0, max) || undefined;
  if (Array.isArray(v)) { const a = v.map((x) => typeof x === "string" ? x.slice(0, 200) : x).filter((x) => x != null && x !== ""); return a.length ? a.slice(0, 40) : undefined; }
  try { const t = JSON.stringify(v); return t.length <= max ? v : t.slice(0, max); } catch { return undefined; }
}
// deno-lint-ignore no-explicit-any
export function staffDetails(programs: any[]) {
  // deno-lint-ignore no-explicit-any
  const out: Record<string, any> = {};
  for (const p of programs) {
    // deno-lint-ignore no-explicit-any
    const r: any = {};
    for (const k of DETAIL_KEYS) { const v = cleanDetail(p[k], k === "notes" ? 2000 : k === "guideline_summary" ? 4000 : 600); if (v !== undefined) r[k] = v; }
    if (Object.keys(r).length) out[`${String(p.lender).trim().toLowerCase()}|${String(p.program).trim().toLowerCase()}`] = r;
  }
  return out;
}

// Each loan officer's personal state licenses, as [{ name, codes }]. Takes a list of { name, codes | states | licensed_states }
// (codes as "CA" or { code: "CA" }) or a map { "Stephanie": ["CA", ...] }.
// deno-lint-ignore no-explicit-any
export function cleanLoanOfficers(lo: any) {
  // deno-lint-ignore no-explicit-any
  const codesOf = (v: any): string[] => (Array.isArray(v) ? v : typeof v === "string" ? v.split(/[\s,]+/) : [])
    // deno-lint-ignore no-explicit-any
    .map((x: any) => String(x && typeof x === "object" ? x.code ?? "" : x ?? "").trim().toUpperCase()).filter((c: string) => /^[A-Z]{2}$/.test(c));
  // deno-lint-ignore no-explicit-any
  const items: any[] = Array.isArray(lo) ? lo : lo && typeof lo === "object" ? Object.entries(lo).map(([name, v]) => ({ name, codes: v })) : [];
  return items.slice(0, 50).map((o) => ({
    name: String(o?.name ?? o?.loan_officer ?? "").trim().slice(0, 80),
    codes: [...new Set(codesOf(o?.codes ?? o?.states ?? o?.licensed_states ?? o?.licenses))].sort(),
  })).filter((o) => o.name && o.codes.length);
}

// The licensed-states list, cleaned. null when it's missing or doesn't look right (then the saved list is kept).
// deno-lint-ignore no-explicit-any
export function cleanApprovedStates(a: any) {
  if (!a || typeof a !== "object" || !Array.isArray(a.codes)) return null;
  const codes = [...new Set(a.codes.map((c: unknown) => String(c || "").trim().toUpperCase()))] as string[];
  if (!codes.length || codes.length > 60 || codes.some((c) => !/^[A-Z]{2}$/.test(c))) return null;
  const txt = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
  return {
    codes: codes.sort(),
    loan_officers: cleanLoanOfficers(a.loan_officers),
    not_licensed: Array.isArray(a.not_licensed) ? a.not_licensed.slice(0, 30).map((x: unknown) => txt(x, 60)).filter(Boolean) : [],
    rule: txt(a.rule, 600),
    updated: txt(a.updated, 40),
  };
}

// The conforming loan limits, cleaned. null when they're missing or don't look right (then the saved ones are kept).
// deno-lint-ignore no-explicit-any
export function cleanLoanLimits(c: any) {
  if (!c || typeof c !== "object" || Array.isArray(c)) return null;
  const amt = (v: unknown) => { const n = Math.round(Number(String(v ?? "").replace(/[$,\s]/g, ""))); return n >= 100000 && n <= 10000000 ? n : null; };
  // deno-lint-ignore no-explicit-any
  const units = (o: any) => {
    if (!o || typeof o !== "object") return null;
    const arr = Array.isArray(o) ? o : [o["1"] ?? o[1], o["2"] ?? o[2], o["3"] ?? o[3], o["4"] ?? o[4]];
    const v = arr.slice(0, 4).map(amt);
    // Each extra unit allows a larger loan
    if (v.length !== 4 || v.some((x) => x === null) || !(v[0]! < v[1]! && v[1]! < v[2]! && v[2]! < v[3]!)) return null;
    return { "1": v[0]!, "2": v[1]!, "3": v[2]!, "4": v[3]! };
  };
  const baseline = units(c.baseline), ceiling = units(c.ceiling_most_high_cost), highest = units(c.highest) ?? ceiling;
  if (!baseline || !ceiling || baseline["1"] >= ceiling["1"]) return null;
  if (!Array.isArray(c.high_cost) || c.high_cost.length > 500) return null;
  const txt = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
  const high_cost = [];
  for (const h of c.high_cost) {
    const st = txt(h?.state, 2).toUpperCase(), limits = units(h?.limits);
    if (!/^[A-Z]{2}$/.test(st) || !txt(h?.county, 80) || !limits) return null;
    // A county's limit sits between the baseline and the highest limit
    if (limits["1"] < baseline["1"] || limits["1"] > highest!["1"]) return null;
    high_cost.push({ state: st, county: txt(h.county, 80), fips: txt(h.fips, 10), area: txt(h.area, 120), licensed: h.licensed === true, limits });
  }
  if (!high_cost.length) return null;
  return {
    baseline, ceiling_most_high_cost: ceiling, highest, high_cost,
    year: txt(c.year, 10), source: txt(c.source, 300), updated: txt(c.updated, 40),
  };
}

// ---- Ask the AEs sends (X-Send-Kind) ----
const txt = (v: unknown, n: number) => String(v ?? "").replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, n);
// deno-lint-ignore no-explicit-any
export function cleanAeContacts(d: any): { rows: any[] } | string {
  const c = d && typeof d === "object" ? d.contacts : null;
  if (!c || typeof c !== "object" || Array.isArray(c)) return "missing contacts object";
  const rows = [];
  for (const [lender, v] of Object.entries(c)) {
    // deno-lint-ignore no-explicit-any
    const x: any = v && typeof v === "object" ? v : {};
    const name = txt(lender, 200);
    if (!name) continue;
    let email = txt(x.email, 200);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) email = "";
    rows.push({ lender: name, sheet_name: txt(x.sheet_name, 200), ae: txt(x.ae, 200), email, phone: txt(x.phone, 60), source: txt(x.source, 300),
      check_note: txt(x.check, 400) });
  }
  if (rows.length < 20) return `only ${rows.length} lenders (need at least 20)`;
  if (rows.length > 2000) return "too many lenders";
  return { rows };
}
// deno-lint-ignore no-explicit-any
export function cleanAeAnswers(d: any): { rows: any[] } | string {
  const a = d && typeof d === "object" ? d.answers : null;
  if (!Array.isArray(a)) return "missing answers list";
  if (a.length > 2000) return "too many answers";
  const rows = [];
  for (const x of a) {
    const lender = txt(x?.lender, 200), summary = txt(x?.summary, 2000);
    if (!lender || !summary) continue;
    const verdict = ["yes", "maybe", "no"].includes(String(x?.verdict || "").toLowerCase()) ? String(x.verdict).toLowerCase() : "maybe";
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(x?.date || "")) ? String(x.date) : new Date().toISOString().slice(0, 10);
    rows.push({ lender, verdict, topic: txt(x?.topic, 300), summary, ref: txt(x?.ref, 40), answered_on: date, source: "Investor Directory (AE reply)" });
  }
  return { rows };
}

// deno-lint-ignore no-explicit-any
export function checkDirectory(d: any): string | null {
  if (!d || typeof d !== "object" || Array.isArray(d)) return "body is not a JSON object";
  if (!d.tags || typeof d.tags !== "object" || Array.isArray(d.tags)) return "missing tags object";
  if (!Array.isArray(d.programs)) return "missing programs list";
  if (d.programs.length < MIN_PROGRAMS) return `only ${d.programs.length} programs (need at least ${MIN_PROGRAMS})`;
  for (let i = 0; i < d.programs.length; i++) {
    const p = d.programs[i];
    if (!p || typeof p !== "object") return `program ${i + 1} is not an object`;
    const miss = REQUIRED.filter((k) => !(k in p));
    if (miss.length) return `program ${i + 1} is missing ${miss.join(", ")}`;
    if (!Array.isArray(p.tags)) return `program ${i + 1} tags is not a list`;
  }
  return null;
}

// deno-lint-ignore no-explicit-any
type AeSave = (kind: "ae_contacts" | "ae_answers", rows: any[]) => Promise<number>;
export async function handle(req: Request, token: string, save: (data: unknown) => Promise<void>, savedStates: () => Promise<unknown> = async () => null,
  savedLimits: () => Promise<unknown> = async () => null, saveAe: AeSave = async () => { throw new Error("no ae store"); }) {
  if (req.method !== "POST") return reply(405, { ok: false, error: "POST only" });
  // Spaces or line breaks pasted around the secret by accident don't count
  token = token.trim();
  if (!token) return reply(503, { ok: false, error: "receiver not set up (no token secret)" });
  const auth = req.headers.get("authorization") || "";
  const m = auth.match(/^Bearer\s+(.+)$/i);
  if (!m) return reply(401, { ok: false, error: "unauthorized: no 'Authorization: Bearer <token>' header" });
  if (!safeEqual(m[1].trim(), token)) return reply(401, { ok: false, error: "unauthorized: token does not match" });

  const len = Number(req.headers.get("content-length") || 0);
  if (len > MAX_BYTES) return reply(413, { ok: false, error: "body over 2 MB" });
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length > MAX_BYTES) return reply(413, { ok: false, error: "body over 2 MB" });

  const want = (req.headers.get("x-programs-sha256") || "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(want)) return reply(400, { ok: false, error: "missing or bad X-Programs-Sha256" });
  if (await sha256Hex(bytes) !== want) return reply(400, { ok: false, error: "sha256 does not match the body (cut off?)" });

  // deno-lint-ignore no-explicit-any
  let d: any;
  try { d = JSON.parse(new TextDecoder().decode(bytes)); } catch { return reply(400, { ok: false, error: "body is not valid JSON" }); }
  const kind = (req.headers.get("x-send-kind") || "programs").trim().toLowerCase();
  if (kind === "ae_contacts" || kind === "ae_answers") {
    const c = kind === "ae_contacts" ? cleanAeContacts(d) : cleanAeAnswers(d);
    if (typeof c === "string") return reply(422, { ok: false, kind, error: c });
    let n = 0;
    try { n = await saveAe(kind, c.rows); } catch (_e) { return reply(500, { ok: false, kind, error: "could not save (nothing changed)" }); }
    console.log(`directory-sync: ${kind} received ${c.rows.length}, saved ${n}`);
    return kind === "ae_contacts"
      ? reply(200, { ok: true, kind, count: c.rows.length, with_email: c.rows.filter((r) => r.email).length })
      : reply(200, { ok: true, kind, received: c.rows.length, added: n });
  }
  if (kind !== "programs") return reply(400, { ok: false, error: `unknown X-Send-Kind '${kind}' (programs, ae_contacts or ae_answers)` });
  const bad = checkDirectory(d);
  if (bad) return reply(422, { ok: false, error: bad });
  const countHdr = req.headers.get("x-programs-count");
  if (countHdr != null && countHdr !== "" && Number(countHdr) !== d.programs.length) {
    return reply(400, { ok: false, error: `X-Programs-Count says ${countHdr} but the body has ${d.programs.length}` });
  }
  const exp = (req.headers.get("x-programs-exported") || "").trim();
  const captured = /^\d{4}-\d{2}-\d{2}$/.test(exp) ? exp : new Date().toISOString().slice(0, 10);

  const trimmed = trimDirectory(d, captured);
  if (trimmed.programs.length < MIN_PROGRAMS) return reply(422, { ok: false, error: `only ${trimmed.programs.length} usable programs after trimming` });
  // Licensed states: the new list when it's there and looks right, otherwise keep the one already saved
  const fresh = cleanApprovedStates(d.approved_states);
  let statesNote: number | string = fresh ? fresh.codes.length : "kept previous";
  // deno-lint-ignore no-explicit-any
  const out: any = trimmed;
  if (fresh) out.approved_states = fresh;
  else {
    const prev = cleanApprovedStates(await savedStates().catch(() => null));
    if (prev) out.approved_states = prev; else statesNote = "none yet";
  }
  // Conforming loan limits: the same rule (new when it's there and looks right, otherwise keep the saved ones)
  const freshLim = cleanLoanLimits(d.conforming_loan_limits);
  let limitsNote: number | string = freshLim ? freshLim.high_cost.length : d.conforming_loan_limits ? "rejected, kept previous" : "kept previous";
  if (freshLim) out.conforming_loan_limits = freshLim;
  else {
    const prev = cleanLoanLimits(await savedLimits().catch(() => null));
    if (prev) out.conforming_loan_limits = prev; else limitsNote = d.conforming_loan_limits ? "rejected, none saved" : "none yet";
  }
  out.public_dti = publicDti(trimmed.programs, captured);
  try { await save(out); } catch (_e) { return reply(500, { ok: false, error: "could not save (nothing changed)" }); }
  // How many kept programs carry DTI info (so a send can be checked: "limit 255, not used 75, no set max 33")
  // deno-lint-ignore no-explicit-any
  const dtiCount = (t: string) => trimmed.programs.filter((p: any) => p.dti_type === t).length;
  const pd = out.public_dti, usual = (t: string) => pd[t] ? `${pd[t].usual}% (${pd[t].programs})` : "none";
  const dtiNote = `limit ${dtiCount("limit")}, not used ${dtiCount("not used")}, no set max ${dtiCount("no set max")}; usual for public: conventional ${usual("conv")}, FHA ${usual("fha")}, VA ${usual("va")}, jumbo ${usual("jumbo")}`;
  console.log(`directory-sync: stored ${trimmed.programs.length} of ${d.programs.length} programs, exported ${captured}, approved states: ${statesNote}, loan limits: ${limitsNote}, dti: ${dtiNote}`);
  // conforming_loan_limits: the number of high-cost counties saved from this send, or what happened instead
  return reply(200, { ok: true, count: d.programs.length, kept: trimmed.programs.length, approved_states: statesNote, conforming_loan_limits: limitsNote, dti: dtiNote });
}

if (import.meta.main) {
  const admin = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  Deno.serve((req) => handle(req, Deno.env.get("DIRECTORY_SYNC_TOKEN") ?? "", async (data) => {
    const { error } = await admin().rpc("replace_lender_directory", { new_data: data });
    if (error) throw new Error("save failed");
  }, async () => {
    const { data } = await admin().from("lender_directory").select("data").eq("id", "programs").maybeSingle();
    return data?.data?.approved_states ?? null;
  }, async () => {
    const { data } = await admin().from("lender_directory").select("data").eq("id", "programs").maybeSingle();
    return data?.data?.conforming_loan_limits ?? null;
  }, async (kind, rows) => {
    const db = admin();
    if (kind === "ae_answers") {
      if (!rows.length) return 0;
      const { data, error } = await db.from("ae_answers").upsert(rows, { onConflict: "dedupe", ignoreDuplicates: true }).select("id");
      if (error) throw new Error("save failed");
      return data?.length ?? 0;
    }
    // AE contacts: replace the file columns; staff fixes (*_staff) are left alone
    const now = new Date().toISOString();
    const { error } = await db.from("ae_contacts").upsert(rows.map((r) => ({ ...r, synced_at: now })), { onConflict: "lender" });
    if (error) throw new Error("save failed");
    // Lenders no longer on the list go, unless staff fixed their AE
    const { data: old } = await db.from("ae_contacts").select("lender, ae_staff, email_staff, phone_staff");
    const keep = new Set(rows.map((r) => r.lender));
    const gone = (old || []).filter((o) => !keep.has(o.lender) && !o.ae_staff && !o.email_staff && !o.phone_staff).map((o) => o.lender);
    if (gone.length) await db.from("ae_contacts").delete().in("lender", gone);
    return rows.length;
  }));
}
