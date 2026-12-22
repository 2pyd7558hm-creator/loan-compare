// Supabase Edge Function: arive-calculators
// The Arive status Zap ("Loan Status Update Arive to Surefire") posts one loan per call here, on every Loan Status change.
// It adds or updates that loan's client in the workspace's Saved clients (table comparisons), and archives the client when
// the loan is Funded (or any step after it), Adverse, withdrawn, denied or cancelled. Full field list: README "Arive to Saved clients".
//
// Rules
// - One saved client per Arive loan, matched on ariveGuid (Arive sysGUID), stored in comparisons.arive_guid.
// - First time a loan arrives, an existing hand-made client with the same name (or TMC client code) is linked instead of
//   making a duplicate. A linked client's name, title, tabs and notes are never changed by Arive.
// - A client Arive created is refreshed from Arive only while staff haven't changed it. Once anyone saves a change
//   (tabs, numbers, name or title), Arive leaves that part alone and only updates the "From Arive" facts (column arive).
// - Remove archives (keeps the row, tabs and view history). A client link that was on keeps working for LINK_GRACE_DAYS
//   more (link_off_at), whether the loan funded or went adverse; the database turns it off after that
//   (029_adverse_link_grace.sql). Repeat updates don't restart the clock, except a loan that funds after an adverse.
// - A later upsert for the same loan brings the client back if Arive archived it (not if staff archived it by hand). Within
//   the grace period the link just keeps working; after it, the link stays off until staff turn it on.
// - Stores no borrower email, phone, street address or birthday.
//
// Deploy with Verify JWT OFF (Zapier can't sign in). Secret: ARIVE_WEBHOOK_TOKEN (long random string), sent by the Zap in
// the header x-webhook-token. Optional secret ARIVE_DEFAULT_OWNER_EMAIL (staff sign-in email that owns new clients when the
// loan officer's email doesn't match a staff member; otherwise Stephanie).

import { createClient } from "npm:@supabase/supabase-js@2.119.2";

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;
export interface Db {
  byGuid(guid: string): Promise<Row | null>;
  unlinked(): Promise<Row[]>;                       // id, client_name, client_code, updated_at, archived, archived_reason
  insert(row: Row): Promise<Row>;
  update(id: string, row: Row): Promise<Row>;
  staff(): Promise<{ user_id: string; display_name: string | null; email: string }[]>;
}

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function safeEqual(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Zapier can send nested JSON, or flat keys like "loan__amount" / "loan.amount" (Unflatten off). Both work.
function unflatten(o: Row): Row {
  const out: Row = {};
  for (const [k, v] of Object.entries(o)) {
    const parts = k.split(/__|\./);
    let t = out;
    parts.forEach((p, i) => {
      if (i === parts.length - 1) { if (t[p] && typeof t[p] === "object" && v && typeof v === "object") Object.assign(t[p], v); else t[p] = v; }
      else { if (!t[p] || typeof t[p] !== "object") t[p] = {}; t = t[p]; }
    });
  }
  for (const [k, v] of Object.entries(out)) if (v && typeof v === "object" && !Array.isArray(v)) out[k] = unflatten(v);
  return out;
}

const str = (v: unknown) => (v == null ? "" : String(v).trim());
const num = (v: unknown) => { const n = typeof v === "number" ? v : parseFloat(str(v).replace(/[$,%\s]/g, "")); return isFinite(n) && n > 0 ? n : null; };
const r2 = (n: number) => Math.round(n * 100) / 100;
const round = (n: number, step: number) => Math.round(n / step) * step;
const titleCase = (s: string) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());

const STATUS_LABEL: Record<string, string> = {
  APPLICATION_INTAKE: "Application Intake", QUALIFICATION: "Qualification", PREAPPROVED: "Pre-Approved", LOAN_SETUP: "Loan Setup",
  UNDERWRITING_SUBMITTED: "Submitted to UW", APPROVED_WITH_COND: "Conditional Approval", CLEAR_TO_CLOSE: "Clear to Close",
  LOAN_FUNDED: "Funded", ADVERSE: "Adverse",
};
// Arive's steps after Funded (broker check, finalized, commission) are still a funded loan
const FUNDED = /FUNDED|BROKER_CHECK|FINALI[SZ]ED|COMMISSION/;
export const CLOSING = /FUNDED|BROKER_CHECK|FINALI[SZ]ED|COMMISSION|CLOSED|WITHDRAW|DENIED|DECLIN|CANCEL|ADVERSE|INCOMPLETE|DEAD|LOST|REJECT|RESCIND/;
// Funded or ended without closing: the client's link stays on this long after
export const LINK_GRACE_DAYS = 60;
const statusLabel = (code: string) => STATUS_LABEL[code] || titleCase(code.replace(/_/g, " "));

// "Jane Doe" + co-borrower "John Doe" -> "Jane & John Doe"; different last names -> "Jane Doe & John Smith"
export function clientName(b: Row, c: Row) {
  const f = str(b.firstName), l = str(b.lastName), cf = str(c.firstName), cl = str(c.lastName);
  const main = [f, l].filter(Boolean).join(" ");
  if (!cf) return main;
  if (!cl || cl.toLowerCase() === l.toLowerCase()) return [f, "&", cf, l].filter(Boolean).join(" ");
  return `${main} & ${cf} ${cl}`;
}
// Names written the ways staff type them, for matching hand-made clients
const norm = (s: string) => s.toLowerCase().replace(/\band\b/g, "&").replace(/[^a-z&\s'-]/g, " ").replace(/\s*&\s*/g, " & ").replace(/\s+/g, " ").trim();
export function nameVariants(b: Row, c: Row) {
  const f = str(b.firstName), l = str(b.lastName), cf = str(c.firstName), cl = str(c.lastName) || l;
  const v = new Set<string>();
  if (f && l) v.add(`${f} ${l}`);
  if (f && l && cf) {
    v.add(`${f} ${l} & ${cf} ${cl}`); v.add(`${cf} ${cl} & ${f} ${l}`);
    if (cl.toLowerCase() === l.toLowerCase()) { v.add(`${f} & ${cf} ${l}`); v.add(`${cf} & ${f} ${l}`); }
  }
  return new Set([...v].map(norm));
}

function loanType(raw: string) {
  const t = raw.toLowerCase();
  if (t.includes("fha")) return "fha";
  if (/\bva\b/.test(t) || t.includes("veteran")) return "va";
  if (t.includes("jumbo")) return "jumbo";
  return "conv";
}

export const EST_RATE = 6.875; // the workspace's built-in starting rate for a 30-year fixed
export function convPmi(downPct: number, termYrs: number) {   // same as the workspace's convPmi
  const fthb = downPct < 5;
  if (downPct >= 20) return 0;
  if (fthb && downPct < 10 && termYrs > 15) return downPct < 5 ? 0.45 : 0.47;
  return termYrs <= 15 ? 0.3 : downPct < 5 ? 0.62 : downPct < 10 ? 0.55 : downPct < 15 ? 0.45 : 0.3;
}

// The loan facts we keep (column arive). Numbers: plain numbers; LTV and rate as percents (80, 6.25).
export function facts(p: Row, now: string) {
  const L = p.loan || {}, P = p.property || {}, D = p.dates || {}, A = p.buyersAgent || {};
  const price = num(L.price), amount = num(L.amount);
  let ltv = num(L.ltv); if (ltv && ltv <= 1.5) ltv = r2(ltv * 100);
  if (!ltv && price && amount) ltv = r2((amount / price) * 100);
  let rate = num(L.rate); if (rate && rate < 1) rate = r2(rate * 100) ;
  let term = num(L.termMonths); if (term && term <= 40) term = term * 12;
  const code = str(p.status).toUpperCase().replace(/[\s-]+/g, "_");
  const purpose = str(L.purpose);
  return {
    loanNumber: str(p.ariveLoanId) || null,
    status: code || null, statusLabel: code ? statusLabel(code) : null,
    receivedAt: now,
    loan: {
      amount, price, downPayment: num(L.downPayment), ltv, rate, type: str(L.type) || null, termMonths: term,
      purpose: purpose || null, refinance: /refi/i.test(purpose), monthlyHousing: num(L.monthlyHousing),
    },
    property: { city: str(P.city) || null, state: str(P.state).toUpperCase().slice(0, 2) || null, county: str(P.county).replace(/\s+county$/i, "") || null,
      zip: str(P.zip).slice(0, 10) || null, use: str(P.use) || null, type: str(P.type) || null },
    dates: { preApprovalExpires: str(D.preApprovalExpires) || null, lockDate: str(D.lockDate) || null, lockExpires: str(D.lockExpires) || null },
    buyersAgent: str(A.name) ? { name: str(A.name), email: str(A.email) || null, phone: str(A.phone) || null, company: str(A.company) || null } : null,
    loanOfficerEmail: str(p.loanOfficerEmail).toLowerCase() || null,
  };
}

// The saved client's tabs, built from Arive's numbers: one loan comparison tab with Arive's loan as option A.
// Fee template, county limits and the rest fill in when staff open it in the workspace.
export function buildFile(f: ReturnType<typeof facts>) {
  const L = f.loan;
  const price = L.price ?? (L.amount && L.ltv ? Math.round(L.amount / (L.ltv / 100)) : null);
  if (!price) return null;
  let downPct = L.ltv != null ? 100 - L.ltv : L.amount ? (1 - L.amount / price) * 100 : L.downPayment ? (L.downPayment / price) * 100 : 5;
  if (!L.refinance && L.downPayment && price) downPct = (L.downPayment / price) * 100;
  downPct = Math.max(0, r2(downPct));
  const type = loanType(L.type || ""), termYrs = L.termMonths ? Math.round(L.termMonths / 12) : 30;
  const rate = L.rate ?? EST_RATE;
  const word = `${termYrs} Yr Fixed`;
  const scen = {
    name: (type === "conv" ? "" : { fha: "FHA ", va: "VA ", jumbo: "Jumbo " }[type]) + word,
    type, term: termYrs, rate, points: 0, fees: 0, downPct,
    mi: type === "conv" ? convPmi(downPct, termYrs) : type === "fha" ? 0.55 : 0,
  };
  const id = "arive";
  const file: Row = {
    v: 2, active: id,
    calcs: [{ id, kind: "compare", title: "Loan comparison", shared: true, data: {
      price, taxes: round(price * 0.008, 1), insurance: round(price * 0.0055, 1), hoa: 0, appreciation: 3, horizon: 7,
      taxPct: 0.8, insPct: 0.55, payoff: null, irrrl: false, closing: { template: "", items: [] }, scenarios: [scen],
    } }],
    ariveSeed: true,                     // the workspace fills in the default fee template when it opens this file
  };
  if (f.property.state) file.st = f.property.state;
  if (f.property.county) file.county = f.property.county;
  const title = (L.refinance ? "Refinance Options: " : "Purchase Options: ") + (type === "conv" ? "" : { fha: "FHA ", va: "VA ", jumbo: "Jumbo " }[type]) + word;
  return { file, title, rateEstimated: L.rate == null };
}

// Every status this loan has had, with the day we heard (the client link's road to keys reads it: 035_client_road.sql)
export function track(prev: Row | null | undefined, f: { status: string | null; receivedAt: string }) {
  const h: { s: string; at: string }[] = Array.isArray(prev?.history) ? prev!.history : prev?.status ? [{ s: prev.status, at: prev.receivedAt }] : [];
  return f.status && h[h.length - 1]?.s !== f.status ? [...h, { s: f.status, at: f.receivedAt }].slice(-40) : h;
}

// Same data, any key order
function canon(v: unknown): string {
  if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v as Row).sort().map((k) => JSON.stringify(k) + ":" + canon((v as Row)[k])).join(",") + "}";
  return JSON.stringify(v ?? null);
}
async function hash(v: unknown) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canon(v)));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

async function pickOwner(db: Db, loEmail: string | null, defaultEmail: string) {
  const staff = await db.staff();
  if (!staff.length) throw new Error("no staff members to own the client");
  const local = (e: string) => e.split("@")[0];
  const lo = (loEmail || "").toLowerCase();
  const hit = lo && (staff.find((s) => s.email === lo) || staff.find((s) => local(s.email) === local(lo)));
  if (hit) return { owner: hit.user_id, ownerMatched: true };
  const def = (defaultEmail || "").toLowerCase();
  const steph = (def && staff.find((s) => s.email === def)) || staff.find((s) => /^stephanie\b/i.test(s.display_name || "")) || staff.find((s) => local(s.email) === "scramm") || staff[0];
  return { owner: steph.user_id, ownerMatched: false };
}

export async function handle(req: Request, db: Db, env: { token: string; defaultOwnerEmail?: string }) {
  if (req.method !== "POST") return reply(405, { ok: false, error: "POST only" });
  if (!env.token || !safeEqual(str(req.headers.get("x-webhook-token")), env.token)) return reply(401, { ok: false, error: "unauthorized" });
  let body: Row;
  try { body = await req.json(); } catch { return reply(400, { ok: false, error: "body is not JSON" }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return reply(400, { ok: false, error: "send one loan as a JSON object" });
  const p = unflatten(body);
  const guid = str(p.ariveGuid);
  if (!guid) return reply(400, { ok: false, error: "ariveGuid is required" });
  const now = new Date().toISOString();
  const f = facts(p, now);
  const action = /^remove$/i.test(str(p.action)) || CLOSING.test(f.status || "") ? "remove" : "upsert";
  const dry = p.dryRun === true || str(p.dryRun).toLowerCase() === "true";
  const name = clientName(p.borrower || {}, p.coBorrower || {});
  const base = { ok: true, ariveGuid: guid, ariveLoanId: f.loanNumber, status: f.status, dryRun: dry || undefined };

  try {
    let row = await db.byGuid(guid);

    if (action === "remove") {
      const graceEnd = new Date(Date.parse(now) + LINK_GRACE_DAYS * 864e5).toISOString();
      if (!row) return reply(200, { ...base, result: "skipped", note: "no saved client for this loan" });
      if (row.archived) {
        // Funded after an adverse, link still on: 60 days from funding
        const funded = (s: unknown) => FUNDED.test(str(s));
        const restart = !!row.shared && !!row.link_off_at && row.link_off_at > now && funded(f.status) && !funded(row.arive?.status);
        if (!dry) await db.update(row.id, {
          arive: { ...(row.arive || {}), ...f, history: track(row.arive, f), seed: row.arive?.seed ?? null },
          ...(restart ? { link_off_at: graceEnd } : {}),
        });
        return reply(200, { ...base, result: "already_archived", clientCode: row.client_code });
      }
      const linkOffAt = row.shared ? graceEnd : null;
      if (!dry) await db.update(row.id, {
        archived: true, archived_at: now, archived_reason: "Arive: " + (f.status || "remove"), shared: !!linkOffAt, link_off_at: linkOffAt,
        arive: { ...(row.arive || {}), ...f, history: track(row.arive, f), seed: row.arive?.seed ?? null, sharedBeforeArchive: !!row.shared },
      });
      return reply(200, { ...base, result: "archived", clientCode: row.client_code, linkOffAt: linkOffAt || undefined });
    }

    // Upsert needs a name to make a new client
    let linked = false, possibleMatches: string[] = [];
    if (!row) {
      const code = str(p.clientCode).toUpperCase();
      const want = nameVariants(p.borrower || {}, p.coBorrower || {});
      const all = await db.unlinked();
      let hits = code ? all.filter((r) => str(r.client_code).toUpperCase() === code) : [];
      if (!hits.length) hits = all.filter((r) => want.has(norm(str(r.client_name))));
      const codes = [...new Set(hits.map((r) => r.client_code))];
      if (hits.length && codes.length === 1) {
        row = hits.sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))[0];
        linked = true;
      } else if (codes.length > 1) possibleMatches = codes as string[];
    }

    if (!row) {
      if (!name) return reply(400, { ok: false, error: "borrower.firstName and borrower.lastName are needed for a new client" });
      const built = buildFile(f);
      const { owner, ownerMatched } = await pickOwner(db, f.loanOfficerEmail, env.defaultOwnerEmail || "");
      const file = built ? built.file : { v: 2, active: "arive", calcs: [], ariveSeed: true };
      const notes = `Added from Arive${f.loanNumber ? " (loan #" + f.loanNumber + ")" : ""}.` +
        (built && built.rateEstimated ? ` Arive had no rate yet, so option A uses ${EST_RATE}%, an estimate.` : "") +
        (!built ? " Arive had no price or value yet, so there's no loan comparison tab." : "") +
        (possibleMatches.length ? ` More than one saved client has this name (${possibleMatches.join(", ")}), so this is a separate client.` : "");
      const seed = { data: await hash(file), name, title: built ? built.title : null };
      const ins = { owner, client_name: name, title: seed.title, notes, data: file, arive_guid: guid,
        arive: { ...f, history: track(null, f), seed, ownerMatched, possibleMatches: possibleMatches.length ? possibleMatches : undefined } };
      if (dry) return reply(200, { ...base, result: "would_create", clientName: name, title: seed.title, ownerMatched, preview: file });
      const out = await db.insert(ins);
      return reply(200, { ...base, result: "created", clientCode: out.client_code, ownerMatched });
    }

    // Existing client
    const prevSeed = row.arive?.seed ?? null;
    const upd: Row = {};
    const kept: string[] = [];
    let seed = prevSeed;
    if (linked) { upd.arive_guid = guid; seed = null; }     // hand-made: never changed by Arive
    else if (prevSeed) {
      seed = { ...prevSeed };
      const built = buildFile(f);
      if (name && name !== row.client_name) {
        if (row.client_name === prevSeed.name) { upd.client_name = name; seed.name = name; } else kept.push("name");
      }
      if (built) {
        if (prevSeed.data && (await hash(row.data)) === prevSeed.data) {
          upd.data = built.file; seed.data = await hash(built.file);
          if ((row.title || null) === prevSeed.title) { upd.title = built.title; seed.title = built.title; } else kept.push("title");
        } else kept.push("tabs");
      }
    }
    let result = linked ? "linked" : "updated";
    const ar = String(row.archived_reason || "");
    if (row.archived && ar.startsWith("Arive")) { upd.archived = false; upd.archived_at = null; upd.archived_reason = null; upd.link_off_at = null; result = linked ? "linked_restored" : "restored"; }
    upd.arive = { ...f, history: track(row.arive, f), seed, ownerMatched: row.arive?.ownerMatched, sharedBeforeArchive: row.arive?.sharedBeforeArchive };
    if (dry) return reply(200, { ...base, result: "would_" + result, clientCode: row.client_code, kept, changes: Object.keys(upd) });
    await db.update(row.id, upd);
    return reply(200, { ...base, result, clientCode: row.client_code, kept: kept.length ? kept : undefined,
      stillArchived: row.archived && !upd.hasOwnProperty("archived") ? true : undefined });
  } catch (e) {
    return reply(500, { ok: false, error: (e as Error).message || String(e) });
  }
}

// Live database (service role; runs only on Supabase)
async function liveDb(): Promise<Db> {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  // deno-lint-ignore no-explicit-any
  const must = (r: { data: any; error: { message: string } | null }): any => { if (r.error) throw new Error(r.error.message); return r.data; };
  return {
    byGuid: async (g) => must(await sb.from("comparisons").select("id, client_name, client_code, title, data, shared, archived, archived_reason, link_off_at, arive").eq("arive_guid", g).maybeSingle()),
    unlinked: async () => must(await sb.from("comparisons").select("id, client_name, client_code, title, data, shared, archived, archived_reason, arive, updated_at").is("arive_guid", null).order("updated_at", { ascending: false }).limit(2000)) as Row[],
    insert: async (row) => must(await sb.from("comparisons").insert(row).select("id, client_code").single()),
    update: async (id, row) => must(await sb.from("comparisons").update(row).eq("id", id).select("id, client_code").single()),
    staff: async () => {
      const staff = must(await sb.from("staff").select("user_id, display_name")) as { user_id: string; display_name: string | null }[];
      const { data, error } = await sb.auth.admin.listUsers({ page: 1, perPage: 1000 });
      if (error) throw new Error(error.message);
      const email = new Map(data.users.map((u: { id: string; email?: string }) => [u.id, (u.email || "").toLowerCase()]));
      return staff.map((s) => ({ ...s, email: email.get(s.user_id) || "" }));
    },
  };
}

if (!Deno.env.get("ARIVE_TEST")) {
  let db: Db | null = null;
  Deno.serve(async (req) => {
    db ??= await liveDb();
    return handle(req, db, { token: Deno.env.get("ARIVE_WEBHOOK_TOKEN") ?? "", defaultOwnerEmail: Deno.env.get("ARIVE_DEFAULT_OWNER_EMAIL") ?? "" });
  });
}
