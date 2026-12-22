// Supabase Edge Function: loan-check-note
// Emails Stephanie when someone whose offer beat ours asks for a check-in on their Loan Estimate page (David 2026-12-22).
// The page calls it with {"key": "<their private link's key>"} right after loan_check_checkin() saved what they asked for. It returns
// nothing about them, works only for a saved ask, and sends one email per page: the "mailed" note it leaves also locks the ask (SQL 039).
// Goes to the same address as the request itself. No rates in the email. Secrets: GMAIL_APP_PASSWORD, optional LEAD_EMAIL_TO, LEAD_EMAIL_FROM.
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const ORIGIN = "https://compare.thatmortgagecouple.com";
const HEADERS = { "Access-Control-Allow-Origin": ORIGIN, "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const reply = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...HEADERS, "Content-Type": "application/json" } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Ask = { before?: boolean; rates?: boolean; closing?: string | null; mailed?: string };
type Lead = { first_name?: string | null; phone?: string | null; email?: string | null };
export function note(c: Ask, l: Lead): { subject: string; text: string } {
  const who = String(l.first_name || "").replace(/[\r\n]+/g, " ").trim() || "Someone";
  const day = c.closing ? new Date(c.closing + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" }) : "";
  const asks = [c.before ? `Check in once before they close. ${day ? `They close ${day}.` : "They didn't give a closing date."}` : "", c.rates ? "Tell them later if rates drop enough to matter." : ""].filter(Boolean);
  const reach = [l.phone ? `Phone: ${l.phone}` : "", l.email ? `Email: ${l.email}` : ""].filter(Boolean);
  return { subject: `${who} asked us to check in${c.before && day ? ` before closing ${day}` : ""}`,
    text: [`${who} has another lender's offer that we told them to keep. They asked you to:`, "", ...asks.map((x) => "- " + x), "", ...reach, "",
      `It's also at the top of your Loan Estimate checks page: ${ORIGIN}/loan-checks.html`].join("\n") };
}

async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: HEADERS });
  const key = String((await req.json().catch(() => ({}))).key || "");
  if (!UUID.test(key)) return reply({ error: "bad" }, 400);
  const pass = Deno.env.get("GMAIL_APP_PASSWORD");
  if (!pass) return reply({ error: "no_email_set_up" }, 503);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: r } = await admin.from("loan_check_answers").select("id, lead_id, checkin").eq("id", key).maybeSingle();
  const c = r?.checkin as Ask | null;
  if (!r || !c || !(c.before || c.rates)) return reply({ error: "nothing" }, 404);
  if (c.mailed) return reply({ ok: true });
  // Claim it first, so two calls can't send twice. A failed send gives the claim back.
  const { data: mine } = await admin.from("loan_check_answers").update({ checkin: { ...c, mailed: new Date().toISOString() } }).eq("id", key).is("checkin->>mailed", null).select("id");
  if (!mine?.length) return reply({ ok: true });
  try {
    const { data: lead } = await admin.from("web_leads").select("first_name, phone, email").eq("id", r.lead_id).maybeSingle();
    const nodemailer = (await import("npm:nodemailer@10.5.0")).default;
    const from = Deno.env.get("LEAD_EMAIL_FROM") || "thecrammgroup@gmail.com", to = Deno.env.get("LEAD_EMAIL_TO") || "scramm@xperthomelending.com";
    const tx = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: from, pass: pass.replace(/\s+/g, "") } });
    await tx.sendMail({ from: `That Mortgage Couple website <${from}>`, to, ...note(c, lead || {}) });
    return reply({ ok: true });
  } catch (e) {
    console.error("check-in email failed", String(e).slice(0, 200));
    await admin.from("loan_check_answers").update({ checkin: c }).eq("id", key);
    return reply({ error: "failed" }, 500);
  }
}
if (import.meta.main) Deno.serve(handle);
