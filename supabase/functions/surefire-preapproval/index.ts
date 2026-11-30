// Supabase Edge Function: surefire-preapproval
// Receives Surefire's outbound contact webhook (CRM Settings > Webhooks), and the Arive status Zap's
// webhook step (same field names, plus source "arive" and loanLOSGUID; sent for App Intake, Qualification and
// Pre-Approved), and adds or updates that borrower on the pre-approval letter desk (preapproval.html).
// New borrowers arrive as "confirm limits": staff must check the numbers and the expiration date before any
// letter can be made for them. Once staff have confirmed a borrower, later imports never change the confirmed
// limits: Arive's newer numbers are kept beside them (data.ariveUpdate) for staff to accept or ignore.
//
// Deploy without JWT checks (Surefire can't sign in):  supabase functions deploy surefire-preapproval --no-verify-jwt
// Secret:  SUREFIRE_WEBHOOK_TOKEN  (any long random string; paste the same value into Surefire's webhook screen)
// Surefire can send it as a query token (?token=...), a request header token (any header), or Basic auth password.
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const TOKEN = Deno.env.get("SUREFIRE_WEBHOOK_TOKEN") ?? "";
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function safeEqual(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
function authorized(req: Request): boolean {
  if (!TOKEN) return false;
  const url = new URL(req.url);
  const candidates = [url.searchParams.get("token") ?? ""];
  for (const [k, v] of req.headers) {
    if (k === "authorization") {
      const [scheme, val = ""] = v.split(" ");
      if (/^bearer$/i.test(scheme)) candidates.push(val);
      if (/^basic$/i.test(scheme)) { try { candidates.push(atob(val).split(":").slice(1).join(":")) } catch { /* ignore */ } }
    } else candidates.push(v);
  }
  return candidates.some((c) => safeEqual(c.trim(), TOKEN));
}

const num = (v: unknown) => { const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/[$,%\s]/g, "")); return isFinite(n) && n > 0 ? n : null; };
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

// "Jane Doe" + co-borrower "John Doe" -> "Jane & John Doe"; different last names -> "Jane Doe & John Smith"
function borrowerName(c: Record<string, unknown>) {
  const f = str(c.firstName), l = str(c.lastName), cf = str(c.loanCoborrowerFirstName), cl = str(c.loanCoborrowerLastName);
  const main = [f, l].filter(Boolean).join(" ") || str(c.fullName);
  if (!cf) return main;
  if (!cl || cl.toLowerCase() === l.toLowerCase()) return [f, "&", cf, l].filter(Boolean).join(" ");
  return `${main} & ${cf} ${cl}`;
}
function loanType(raw: string) {
  const t = raw.toLowerCase();
  if (t.includes("fha")) return "FHA";
  if (/\bva\b/.test(t) || t.includes("veteran")) return "VA";
  if (t.includes("usda") || t.includes("rural")) return "USDA";
  if (t.includes("jumbo")) return "Jumbo";
  if (t.includes("non-qm") || t.includes("nonqm") || t.includes("non qm")) return "Non-QM";
  if (t.includes("conv")) return "Conventional";
  return raw || "Conventional";
}
function term(c: Record<string, unknown>) {
  const m = num(c.loanTermMonths);
  const arm = /arm|adjust/i.test(str(c.loanAmortizationType)) || !!str(c.loanARMProgram);
  if (!m) return "30 Year Fixed";
  const yrs = Math.round(m / 12);
  return arm ? `${yrs} Year ARM${str(c.loanARMProgram) ? " (" + str(c.loanARMProgram) + ")" : ""}` : `${yrs} Year Fixed`;
}

const CLOSING = /FUNDED|CLOSED|WITHDRAW|DENIED|DECLIN|CANCEL|ADVERSE|INCOMPLETE|DEAD|LOST/;

Deno.serve(async (req) => {
  if (req.method !== "POST") return reply(405, { error: "POST only" });
  if (!authorized(req)) return reply(401, { error: "unauthorized" });
  let body: unknown;
  try { body = await req.json(); } catch { return reply(400, { error: "body is not JSON" }); }
  // Surefire may send one contact or a list of them
  const contacts = (Array.isArray(body) ? body : [body]).filter((x) => x && typeof x === "object") as Record<string, unknown>[];
  const results = [];
  for (const c of contacts) {
    // Surefire sends its contact id; the Arive status Zap sends no id but the Arive loan GUID (loanLOSGUID)
    const surefireId = c.id == null ? "" : String(c.id).trim();
    const losGuid = str(c.loanLOSGUID);
    if (!surefireId && !losGuid) { results.push({ skipped: "no contact id or loan GUID" }); continue; }
    const price = num(c.loanPurchasePrice) ?? num(c.loanPropertyValue);
    const loan = num(c.loanAmount);
    let ltv = num(c.loanLTV);
    if (ltv && ltv <= 1.5) ltv = Math.round(ltv * 10000) / 100;              // 0.965 -> 96.5
    if (!ltv && price && loan) ltv = Math.round((loan / price) * 10000) / 100;
    const today = new Date();
    let existing: { id: string; data: unknown } | null = null;
    if (surefireId) existing = (await sb.from("preapproval_borrowers").select("id,data").eq("surefire_id", surefireId).maybeSingle()).data;
    if (!existing && losGuid) existing = (await sb.from("preapproval_borrowers").select("id,data").eq("data->>losGuid", losGuid).limit(1).maybeSingle()).data;
    const prev = (existing?.data ?? {}) as Record<string, unknown>;
    // Loan finished (funded, closed, withdrawn, denied...): archive the borrower, keep the row and its letter log
    const status = str(c.loanStatus).toUpperCase();
    if (CLOSING.test(status)) {
      if (!existing) { results.push({ surefireId, losGuid, skipped: "closing status for a borrower not in the desk" }); continue; }
      const { error } = await sb.from("preapproval_borrowers").update({
        data: { ...prev, archived: true, archivedAt: today.toISOString(), archivedReason: "Arrive status " + status, updatedAt: today.toISOString() },
      }).eq("id", existing.id);
      results.push(error ? { surefireId, losGuid, error: error.message } : { surefireId, losGuid, ok: true, archived: true });
      continue;
    }
    const incoming = {
      name: borrowerName(c),
      loanType: loanType(str(c.loanType) || str(c.loanProduct)),
      maxPrice: price, maxLoan: loan, maxLtv: ltv,
      term: term(c),
    };
    const snapshot = {                                         // what was sent, shown to staff while they confirm
      receivedAt: today.toISOString(),
      loanStatus: str(c.loanStatus), preApproval: c.loanPreApproval ?? null,
      loanAmount: loan, purchasePrice: price, ltv, loanType: str(c.loanType), loanProduct: str(c.loanProduct),
      buyingAgent: str(c.loanBuyingAgentFullName), buyingAgentEmail: str(c.loanBuyingAgentEmail),
      owner: str((c.user as Record<string, unknown> | undefined)?.fullName),
    };
    // Staff already confirmed this borrower: keep their limits and name, and park Arive's numbers beside them
    if (existing && prev.needsReview === false && !prev.archived) {
      const changed: Record<string, { mine: unknown; arive: unknown }> = {};
      for (const [k, v] of Object.entries(incoming)) {
        if (v == null || v === "") continue;
        if (String(v).toLowerCase() !== String(prev[k] ?? "").toLowerCase()) changed[k] = { mine: prev[k] ?? null, arive: v };
      }
      const keep = {
        ...prev,
        surefire: snapshot,
        loanStatus: str(c.loanStatus) || prev.loanStatus || null,
        loanNumber: prev.loanNumber || str(c.loanFileNumber) || "",
        losGuid: prev.losGuid || losGuid || null,
        surefireId: prev.surefireId || surefireId || null,
        ariveUpdate: Object.keys(changed).length ? { receivedAt: today.toISOString(), loanStatus: str(c.loanStatus), changed } : null,
        updatedAt: today.toISOString(),
      };
      const row: Record<string, unknown> = { data: keep };
      if (surefireId && !prev.surefireId) row.surefire_id = surefireId;
      const { error } = await sb.from("preapproval_borrowers").update(row).eq("id", existing.id);
      results.push(error ? { surefireId, losGuid, error: error.message } : { surefireId, losGuid, ok: true, updated: true, keptConfirmedLimits: true, ariveChanged: Object.keys(changed) });
      continue;
    }
    const data = {
      ...prev,
      name: incoming.name,
      loanType: incoming.loanType,
      maxPrice: price ?? prev.maxPrice ?? null, maxLoan: loan ?? prev.maxLoan ?? null, maxLtv: ltv ?? prev.maxLtv ?? null,
      term: incoming.term,
      loanStatus: str(c.loanStatus) || prev.loanStatus || null,
      rate: prev.rate || "Floating",
      approvedOn: prev.approvedOn || isoDay(today),
      expiresOn: prev.expiresOn || isoDay(new Date(today.getTime() + 90 * 864e5)),
      loanNumber: str(c.loanFileNumber) || prev.loanNumber || "",
      verified: prev.verified ?? [0, 1, 2, 3, 4],
      need: prev.need ?? [5, 6],
      source: str(c.source) === "arive" ? "arive" : (prev.source || "surefire"),
      surefireId: surefireId || prev.surefireId || null,
      losGuid: losGuid || prev.losGuid || null,
      surefire: snapshot,
      ariveUpdate: null,
      needsReview: true,                                       // new (or not yet confirmed) imports must be confirmed by staff
      archived: false, archivedAt: null, archivedReason: null,  // a new pre-approval brings an archived borrower back
      updatedAt: today.toISOString(),
    };
    const row: Record<string, unknown> = { name: data.name, data };
    if (data.surefireId) row.surefire_id = data.surefireId;
    const { error } = existing
      ? await sb.from("preapproval_borrowers").update(row).eq("id", existing.id)
      : await sb.from("preapproval_borrowers").insert(row);
    results.push(error ? { surefireId, losGuid, error: error.message } : { surefireId, losGuid, ok: true, updated: !!existing });
  }
  const failed = results.some((r) => "error" in r);
  return reply(failed ? 500 : 200, { results });
});
