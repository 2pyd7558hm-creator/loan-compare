// Supabase Edge Function: weekly-note
// Emails David and Stephanie one short note a week on client links: who looks ready for a call, which tools clients used,
// and what nobody opens (David 2026-12-22). The words and rules are in note.ts; this file reads the rows and sends.
// A database timer (supabase/033_weekly_note.sql) calls it with {"mode":"send"} using only the public key, so "send" returns
// no client data, works only in the chosen hour, and goes out once per day at most. {"mode":"preview"} returns the
// note without sending it, for signed-in staff only. Deploy with "Verify JWT" OFF, like the other functions.
// Secrets: GMAIL_APP_PASSWORD (shared with the other emails). Optional: WEEKLY_EMAIL_TO (comma-separated),
// WEEKLY_NOTE_ON=false to stop it, WEEKLY_NOTE_WHEN ("Mon 7", Mountain time; change the timer too).
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { buildNote, renderNote, type Rows } from "./note.ts";

const ORIGIN = "https://compare.thatmortgagecouple.com";
const HEADERS = { "Access-Control-Allow-Origin": ORIGIN, "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const reply = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...HEADERS, "Content-Type": "application/json" } });

// "Mon 7" in Mountain time, whatever the season
export function isTime(now: Date, when: string): boolean {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", weekday: "short", hour: "numeric", hourCycle: "h23" }).formatToParts(now).map((x) => [x.type, x.value]));
  const [day, hour] = when.trim().split(/\s+/);
  return p.weekday === day && Number(p.hour) === Number(hour);
}
export const denverDate = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

// deno-lint-ignore no-explicit-any
async function readRows(admin: any, now: Date): Promise<Rows> {
  const month = new Date(now.getTime() - 30 * 864e5).toISOString();
  // The database hands back at most 1,000 rows at a time
  // deno-lint-ignore no-explicit-any
  const all = async (table: string, cols: string, order: string, since?: string): Promise<any[]> => {
    // deno-lint-ignore no-explicit-any
    const out: any[] = [];
    for (let i = 0; ; i += 1000) {
      let q = admin.from(table).select(cols).order(order).range(i, i + 999);
      if (since) q = q.gte(since, month);
      const { data, error } = await q;
      if (error) throw new Error(`${table}: ${error.message}`);
      out.push(...data);
      if (data.length < 1000) return out;
    }
  };
  const [clients, views, questions, homes, versions, asks] = await Promise.all([
    all("comparisons", "id, client_name, client_code, archived, data", "id"),
    all("comparison_views", "id, comparison_id, visitor, started_at, seconds, live_seconds, tabs, actions", "id", "started_at"),
    all("plan_questions", "id, comparison_id, visitor, question, follow_up, created_at", "id", "created_at"),
    all("compare_homes", "comparison_id, homes, visitor, sent_at, preapprove_at, updated_at", "comparison_id", "updated_at"),
    all("client_versions", "comparison_id, version, updated_at", "comparison_id", "updated_at"),
    all("more_asks", "comparison_id, kind, visitor, asked_at", "asked_at", "asked_at"),
  ]);
  return { clients, views, questions, homes, versions, asks };
}

async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: HEADERS });
  const body = await req.json().catch(() => ({}));
  const url = Deno.env.get("SUPABASE_URL")!, now = new Date();
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  if (body.mode === "preview") {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data } = await admin.auth.getUser(token);
    const { data: staff } = data?.user ? await admin.from("staff").select("user_id").eq("user_id", data.user.id).maybeSingle() : { data: null };
    if (!staff) return reply({ error: "staff_only" }, 401);
    return reply(renderNote(buildNote(await readRows(admin, now), now)));
  }
  if (body.mode !== "send") return reply({ error: "bad" }, 400);
  if (Deno.env.get("WEEKLY_NOTE_ON") === "false") return reply({ ok: true, sent: false, why: "off" });
  if (!isTime(now, Deno.env.get("WEEKLY_NOTE_WHEN") || "Mon 7")) return reply({ ok: true, sent: false, why: "not_time" });
  const pass = Deno.env.get("GMAIL_APP_PASSWORD");
  if (!pass) return reply({ error: "no_email_set_up" }, 503);
  // Claim today first, so two calls can't send twice. A failed send gives the claim back and the next call tries again.
  const sent_on = denverDate(now);
  const { error: taken } = await admin.from("weekly_notes").insert({ sent_on });
  if (taken) return taken.code === "23505" ? reply({ ok: true, sent: false, why: "already_sent" }) : reply({ error: "not_set_up" }, 503);
  try {
    const note = renderNote(buildNote(await readRows(admin, now), now));
    const nodemailer = (await import("npm:nodemailer@10.5.0")).default;
    const from = Deno.env.get("LEAD_EMAIL_FROM") || "thecrammgroup@gmail.com";
    const to = Deno.env.get("WEEKLY_EMAIL_TO") || "thecrammgroup@gmail.com, scramm@thatmortgagecouple.com";
    const tx = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: from, pass: pass.replace(/\s+/g, "") } });
    await tx.sendMail({ from: `That Mortgage Couple workspace <${from}>`, to, ...note });
    return reply({ ok: true, sent: true });
  } catch (e) {
    console.error("weekly note failed", String(e).slice(0, 200));
    await admin.from("weekly_notes").delete().eq("sent_on", sent_on);
    return reply({ error: "failed" }, 500);
  }
}
if (import.meta.main) Deno.serve(handle);
