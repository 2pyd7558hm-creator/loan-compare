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
// Deploy with Verify JWT OFF (the sender has no Supabase sign-in). Secret: DIRECTORY_SYNC_TOKEN (long random string David makes).

import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const MAX_BYTES = 2 * 1024 * 1024;
const MIN_PROGRAMS = 100;
const REQUIRED = ["lender", "program", "tags", "min_fico", "max_ltv", "max_cltv", "ltv_at_min_fico", "min_loan", "max_loan", "occupancy",
  "docs", "credit_seasoning", "min_dscr", "states", "notes", "source_url", "captured", "status", "top30"];
const KEEP = ["lender", "program", "status", "top30", "min_fico", "max_ltv", "max_cltv", "ltv_at_min_fico", "min_loan", "max_loan", "caps", "occ_caps"];
const NOT_IN = /not (available|offered|allowed|eligible) in/i;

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

// Staff-only extras for the Lender finder (lenders.html) and its AI helper (lender-ask): the guideline fields the chat's
// trim leaves out, keyed "lender|program" (lower case). Saved in the same private row; the website chat never reads them
// (they're outside "programs") and they never go to GitHub. Long values are cut so one send stays well under the 2 MB cap.
// guideline_file: OUR saved copy of the program's guidelines (a private Google Drive file link or id) for the reader window.
// guideline_summary: a short plain-text summary of those guidelines (kept under 4,000 characters), used by the reader and the AI box.
const DETAIL_KEYS = ["docs", "credit_seasoning", "min_dscr", "notes", "source_url", "captured", "guideline_file", "guideline_summary"];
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

export async function handle(req: Request, token: string, save: (data: unknown) => Promise<void>, savedStates: () => Promise<unknown> = async () => null) {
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
  try { await save(out); } catch (_e) { return reply(500, { ok: false, error: "could not save (nothing changed)" }); }
  console.log(`directory-sync: stored ${trimmed.programs.length} of ${d.programs.length} programs, exported ${captured}, approved states: ${statesNote}`);
  return reply(200, { ok: true, count: d.programs.length, kept: trimmed.programs.length, approved_states: statesNote });
}

if (import.meta.main) {
  const admin = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  Deno.serve((req) => handle(req, Deno.env.get("DIRECTORY_SYNC_TOKEN") ?? "", async (data) => {
    const { error } = await admin().rpc("replace_lender_directory", { new_data: data });
    if (error) throw new Error("save failed");
  }, async () => {
    const { data } = await admin().from("lender_directory").select("data").eq("id", "programs").maybeSingle();
    return data?.data?.approved_states ?? null;
  }));
}
