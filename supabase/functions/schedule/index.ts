// Supabase Edge Function: schedule. The website's "Schedule a time to chat" window (schedule.html).
// The page posts {action:"times"} or {action:"book", ...}; a timer posts {action:"tidy"} (supabase/046_schedule_timer.sql). Answers never
// include anyone's details, and nothing a visitor types goes in a log. Off until SCHED_ON=true: the page then offers the Google booking page.
// Connecting the calendar: a one-time code (only its hash is stored, in sched_google) opens ?connect=<code>, Google asks, and comes back here.
// Secrets: SCHED_ON, GOOGLE_SCHED_CLIENT_ID, GOOGLE_SCHED_CLIENT_SECRET, SCHED_GUEST_EMAIL=true for our own confirmation and reminder to the visitor, optional SCHED_EMAIL_TO (else LEAD_EMAIL_TO, as the "text or call
// me" form) and SCHED_ALERT_TO (problems). Shared: GMAIL_APP_PASSWORD, TURNSTILE_SECRET_KEY. Deploy with "Verify JWT" off.
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { AccessLost, book, type Booking, type Deps, eventId, firstName, getsReminder, list, MINUTES, REMIND, sendMail } from "./core.ts";
import { Calendar, phone, SCOPES, token } from "./google.ts";

const ORIGINS = ["https://compare.thatmortgagecouple.com", "http://localhost:8765"];
const env = (k: string) => Deno.env.get(k) || "";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]{2,}$/;

export const hex = async (t: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].map((x) => x.toString(16).padStart(2, "0")).join("");
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u)), un64 = (t: string) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
const aes = async (secret: string) => crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", new TextEncoder().encode("sched|" + secret)), "AES-GCM", false, ["encrypt", "decrypt"]);
export async function lock(text: string, secret: string) { const iv = crypto.getRandomValues(new Uint8Array(12)); return b64(iv) + "." + b64(new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aes(secret), new TextEncoder().encode(text)))); }
export async function unlock(text: string, secret: string) { const [iv, d] = text.split(".").map(un64); return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await aes(secret), d)); }

// Every field checked here, whatever the page did. Returns the clean details, or which field is wrong.
// deno-lint-ignore no-explicit-any
export function clean(b: any) {
  const t = (v: unknown, n: number) => String(typeof v === "string" ? v : "").replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
  const o = { first_name: t(b.name, 80), phone: t(b.phone, 30), email: t(b.email, 120).toLowerCase(), topic: t(b.topic, 300), request_id: t(b.request, 36), start: t(b.start, 30) };
  const digits = o.phone.replace(/\D/g, "");
  if (!o.first_name || /https?:|www\.|[<>]/i.test(o.first_name)) return { bad: "name" };
  if (!(digits.length === 10 || (digits.length === 11 && digits[0] === "1"))) return { bad: "phone" };
  if (!EMAIL.test(o.email)) return { bad: "email" };
  if (!UUID.test(o.request_id) || !UUID.test(t(b.session, 36))) return { bad: "request" };
  return { ok: o };
}
const staffTo = () => env("SCHED_EMAIL_TO") || env("LEAD_EMAIL_TO") || "scramm@xperthomelending.com", alertTo = () => env("SCHED_ALERT_TO") || env("LEAD_EMAIL_FROM") || "thecrammgroup@gmail.com";

const LEADS = "https://compare.thatmortgagecouple.com/leads.html";
export const when = (iso: string) => new Date(iso).toLocaleString("en-US", { timeZone: "America/Denver", weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }).replace(/\u202f/g, " ");
export function staffEmail(b: Booking, what: "booked" | "cancelled" = "booked") {
  const off = what === "cancelled", w = when(b.start_at);
  return { subject: off ? `Cancelled: ${b.first_name}'s chat, ${w}` : `${b.first_name} scheduled a chat: ${w}`,
    text: [off ? `${b.first_name} said No to the invite for ${w} Mountain Time, so that time is open again. You don't need to call then.` : `${b.first_name} scheduled a ${MINUTES}-minute chat for ${w} Mountain Time.`, "",
      `Phone: ${b.phone}`, `Email: ${b.email}`, ...(b.topic ? [`About: ${b.topic}`] : []), "",
      off ? "The calendar entry now starts with \"Cancelled:\" and doesn't block the time." : "It's on your calendar, and they have an invite.", `Website leads: ${LEADS}`].join("\n") };
}
// Our own note to the visitor. Google lets people switch invite emails off, so the invite alone might never reach their inbox.
const REPLY_TO = "scramm@thatmortgagecouple.com", COMPANY = { name: "Xpert Home Lending", nmls: "2179191" };
const PEOPLE = "David Cramm NMLS #565968 · Stephanie Cramm NMLS #243972", FOOTER = `Equal Housing Lender · ${COMPANY.name} NMLS #${COMPANY.nmls}\n${PEOPLE}`;
// The look David approved (2027-01-01). Everything that matters is real text, so it reads the same with pictures off. The pictures are the
// ones in our own email signatures; the website hosts them, so don't rename them. The plain-text version goes along with it.
const IMG = "https://www.thatmortgagecouple.com/assets/img/email/";
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const F = "font-family:'Source Sans 3',-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;", A = "color:#1B2A3A;text-decoration:underline;";

function emailHtml(b: Booking, kind: "booked" | "reminder") {
  const again = kind === "reminder", at = (o: Intl.DateTimeFormatOptions) => new Date(b.start_at).toLocaleString("en-US", { timeZone: "America/Denver", ...o }),
    day = at({ weekday: "long", month: "long", day: "numeric" }), time = at({ hour: "numeric", minute: "2-digit" }).replace(/\u202f/g, " "), p = (t: string, s = "") => `<p style="margin:0 0 16px;${s}">${t}</p>`;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${again ? "Your chat is today" : "You&rsquo;re on the calendar"}</title></head>
<body style="margin:0;padding:0;background:#F5F0E8">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5F0E8"><tr><td align="center" style="padding:12px 2px 20px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:14px 18px 0"><img src="${IMG}tmc-logo-sig-440.png" width="220" height="25" alt="That Mortgage Couple" style="display:block;border:0;font:600 18px Georgia,serif;color:#1B2A3A"></td></tr>
<tr><td style="padding:22px 18px 8px;${F}font-size:17px;line-height:1.5;color:#1B2A3A">
${p(`Hi ${esc(firstName(b.first_name))}, ${again ? "a quick reminder about your chat with Stephanie today" : "you&rsquo;re on the calendar"}.`)}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px"><tr><td style="background:#E6F7F7;border-left:4px solid #3CC0C1;border-radius:6px;padding:14px 16px;${F}font-size:17px;line-height:1.5;color:#1B2A3A"><b style="font-size:19px">${esc(day)}</b><br><b style="font-size:19px">${esc(time)}</b> Mountain Time<br>${MINUTES} minutes by phone<br>Stephanie will call you at <b style="white-space:nowrap"><a href="tel:${b.phone.replace(/\D/g, "")}" style="color:#1B2A3A;text-decoration:none">${esc(phone(b.phone))}</a></b>.</td></tr></table>
${p("There&rsquo;s nothing to get ready. Just bring your questions.")}
${p(`Need to change it? Reply to this email, or call or text <a href="tel:+13039316776" style="${A}white-space:nowrap">303-931-6776</a>.`)}
${p("Talk soon,", "margin:0;padding-top:2px;")}
</td></tr>
<tr><td style="padding:0 18px 20px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" ><tr>
<td width="66" valign="middle" style="padding:8px 12px 0 0"><img src="${IMG}couple-circle-240.png" width="66" height="66" alt="" style="display:block;border:0"></td>
<td valign="middle" style="padding:8px 0 0;${F}font-size:15px;line-height:1.5;color:#1B2A3A"><b style="font:600 18px/1.3 Lora,Georgia,serif">Stephanie Cramm</b><br>That Mortgage Couple<br><a href="tel:+13039316776" style="${A}">303-931-6776</a> (call or text)<br><a href="mailto:scramm@thatmortgagecouple.com" style="${A}font-size:14px">scramm@<wbr>thatmortgagecouple.com</a><br><a href="https://www.thatmortgagecouple.com" style="${A}">thatmortgagecouple.com</a></td>
</tr></table></td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px"><tr><td align="center" style="padding:6px 2px;${F}font-size:12px;line-height:1.5;color:#43566a">Equal Housing Lender &middot; ${COMPANY.name} NMLS&nbsp;#${COMPANY.nmls}<br>${PEOPLE.replace(/NMLS /g, "NMLS&nbsp;").replace("·", "&middot;")}</td></tr></table>
</td></tr></table></body></html>`;
}
export function guestEmail(b: Booking, kind: "booked" | "reminder" = "booked") {
  const w = when(b.start_at), again = kind === "reminder";
  return { subject: again ? `Reminder: your chat with Stephanie, ${w}` : `Your chat with Stephanie: ${w}`, replyTo: REPLY_TO, html: emailHtml(b, kind),
    text: [`Hi ${firstName(b.first_name)}, ${again ? "a quick reminder about your chat with Stephanie today" : "you're on the calendar"}.`, "", `${w} Mountain Time, ${MINUTES} minutes by phone. Stephanie will call you at ${phone(b.phone)}.`, "",
      "There's nothing to get ready. Just bring your questions.", "", "Need to change it? Reply to this email, or call or text 303-931-6776.", "", "Talk soon,", "Stephanie", "That Mortgage Couple", "", FOOTER].join("\n") };
}
// The same list as every other website lead. Its id is the booking's id, so saving twice can't make two.
// They asked for this one call; the record says exactly that and no more.
export function leadRow(b: Booking & { ip_hash?: string }) {
  return { id: b.id, first_name: b.first_name, phone: b.phone, email: b.email, best_time: `Scheduled: ${when(b.start_at)} Mountain Time`, summary: "Scheduled a 15-minute phone chat on the website." + (b.topic ? " About: " + b.topic : ""),
    profile: { scheduled: { start: b.start_at } }, consent: true, page_url: "https://compare.thatmortgagecouple.com/schedule.html", ip_hash: b.ip_hash || null,
    consent_text: `Scheduled a phone chat in the website's "Schedule a time to chat" window, which says "15 minutes by phone with Stephanie" and "Stephanie will call you." They picked the time and gave this number for that call. No other calls or texts were agreed to here.` };
}
async function gmail(m: { subject: string; text: string; html?: string; replyTo?: string }, to = staffTo(), name = "That Mortgage Couple website") {
  const pass = env("GMAIL_APP_PASSWORD"), from = env("LEAD_EMAIL_FROM") || "thecrammgroup@gmail.com";
  if (!pass) throw new Error("email not set up");
  const nodemailer = (await import("npm:nodemailer@10.5.0")).default;
  await nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, connectionTimeout: 8000, auth: { user: from, pass: pass.replace(/\s+/g, "") } }).sendMail({ from: `${name} <${from}>`, to, ...m });
}
// deno-lint-ignore no-explicit-any
const later = (p: Promise<unknown>) => { const q = p.catch((e) => console.error("after-reply step failed", String(e).slice(0, 200))); (globalThis as any).EdgeRuntime?.waitUntil?.(q); };
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

let cache: { at: number; times: string[] } | null = null;

async function handle(req: Request): Promise<Response> {
  const origin = req.headers.get("origin") || "";
  const H = { "Access-Control-Allow-Origin": ORIGINS.includes(origin) ? origin : ORIGINS[0], "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
  const reply = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...H, "Content-Type": "application/json", "Cache-Control": "no-store" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: H });
  if (env("SCHED_ON") !== "true") return reply({ error: "closed" }, 503);
  const client = { id: env("GOOGLE_SCHED_CLIENT_ID"), secret: env("GOOGLE_SCHED_CLIENT_SECRET") };
  const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  const { data: g, error: gErr } = await admin.from("sched_google").select("*").eq("id", 1).maybeSingle();
  if (gErr) return reply({ error: "unavailable" }, 503);
  if (req.method === "GET") return connect(req, admin, g, client);

  const body = await req.json().catch(() => ({}));
  // The timer isn't a web page, so it has no origin. All it can do is run the tidy-up, at most once a minute.
  if (!ORIGINS.includes(origin) && !(body.action === "tidy" && !origin)) return reply({ error: "origin" }, 403);
  if (!g?.token || !g.calendar_id || !client.id || !client.secret) return reply({ error: "unavailable" }, 503);
  const cal = new Calendar(client, await unlock(g.token, client.secret), { cal: g.calendar_id, busy: g.busy_ids || [], staff: g.staff_guest || "", alertTo: alertTo() });
  let ip = "";
  const deps: Deps = {
    google: cal, now: () => new Date(), wait: sleep, mail: (b) => gmail(staffEmail(b)),
    ...(env("SCHED_GUEST_EMAIL") === "true" ? { guest: (b: Booking) => gmail(guestEmail(b), b.email, "That Mortgage Couple"), remind: (b: Booking) => gmail(guestEmail(b, "reminder"), b.email, "That Mortgage Couple") } : {}),
    store: {
      hold: async (b) => {
        const { data, error } = await admin.rpc("sched_hold", { p_request: b.request_id, p_start: b.start_at, p_end: b.end_at, p_name: b.first_name, p_phone: b.phone, p_email: b.email, p_topic: b.topic, p_ip: ip });
        if (error) throw new Error("hold failed");
        return data?.[0] || null;
      },
      set: async (id, patch) => { const { error } = await admin.from("sched_bookings").update(patch).eq("id", id); if (error) throw new Error("save failed"); },
    },
  };
  // Google took the permission away: one email a day, through Gmail because the calendar can't be reached
  const lost = async () => {
    const day = new Date().toISOString().slice(0, 10);
    if (g.lost_told === day) return;
    await gmail({ subject: "The scheduling window lost its calendar connection", text: "The website's scheduling window can't reach the Google calendar any more, so visitors are being sent to the Google booking page instead. The calendar needs to be connected again." }, alertTo());
    await admin.from("sched_google").update({ lost_told: day }).eq("id", 1);
  };

  try {
    if (body.action === "times") {
      if (!cache || Date.now() - cache.at > 20000) {
        await tidy(admin, cal, deps).catch((e) => { if (e instanceof AccessLost) throw e; console.error("tidy failed", String(e).slice(0, 200)); });
        cache = { at: Date.now(), times: await list(deps) };
      }
      return reply({ times: cache.times, minutes: MINUTES });
    }
    if (body.action === "tidy") { await tidy(admin, cal, deps); return reply({ ok: true }); }
    if (body.action !== "book") return reply({ error: "bad" }, 400);

    const c = clean(body);
    if (!c.ok) return reply({ error: "field", field: c.bad }, 400);
    // The same "I'm human" check and visitor limits as the website chat, counted separately (kind "sched")
    const session = String(body.session), ts = env("TURNSTILE_SECRET_KEY");
    const xff = (req.headers.get("x-forwarded-for") || "").split(",").map((x) => x.trim()).filter(Boolean);
    ip = (await hex((req.headers.get("cf-connecting-ip") || xff[xff.length - 1] || "unknown") + "|" + (env("IP_SALT") || "tmc-website-chat"))).slice(0, 32);
    if (!ts) return reply({ error: "unavailable" }, 503);
    const { data: seen } = await admin.from("ask_sessions").select("id").eq("id", session).maybeSingle();
    if (!seen) {
      const fd = new FormData(); fd.append("secret", ts); fd.append("response", String(body.turnstile || ""));
      const v = body.turnstile ? await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: fd }).then((r) => r.json()).catch(() => ({})) : {};
      if (!v.success) return reply({ error: "human_check" }, 403);
      await admin.from("ask_sessions").insert({ id: session, ip_hash: ip });
    }
    const { data: gate, error: gateErr } = await admin.rpc("ask_gate", { p_kind: "sched", p_ip: ip, p_session: session, p_session_max: 8, p_ip_max: 10, p_day_max: 40, p_month_max: 400 });
    if (gateErr) return reply({ error: "unavailable" }, 503);
    if (gate !== "ok") return reply({ error: "limit" }, 429);

    // One person can't fill the calendar: two upcoming chats per email or phone number
    const { data: theirs, error: tErr } = await admin.rpc("sched_upcoming", { p_request: c.ok.request_id, p_email: c.ok.email, p_phone: c.ok.phone });
    if (tErr) return reply({ error: "unavailable" }, 503);
    if (theirs >= 2) return reply({ error: "limit" }, 429);

    const r = await book(deps, c.ok);
    cache = null;
    if (r.ok) {
      const { data: row } = await admin.from("sched_bookings").select("*").eq("request_id", c.ok.request_id).eq("status", "booked").maybeSingle();
      if (row) later(finish(admin, deps, row));
      return reply({ ok: true, start: r.start, reminder: !!(deps.remind && row && getsReminder(row)) });
    }
    if (r.error === "unsure") later(gmail({ subject: "A scheduling request needs a look", text: "Google didn't confirm an appointment, so the visitor was told it didn't go through. It's being checked again automatically." }, alertTo()));
    return reply({ error: r.error }, r.error === "taken" ? 409 : 503);
  } catch (e) {
    console.error("schedule failed", String(e).slice(0, 200));
    if (e instanceof AccessLost) later(lost());
    return reply({ error: "unavailable" }, 503);
  }
}

// After a booking: save the lead, then email. Each is marked when done, so the tidy-up can pick up whatever didn't happen.
// deno-lint-ignore no-explicit-any
export async function finish(admin: any, deps: Deps, b: Booking) {
  if (!b.lead_saved) {
    const { error } = await admin.from("web_leads").insert(leadRow(b));
    if (!error || error.code === "23505") await admin.from("sched_bookings").update({ lead_saved: true }).eq("id", b.id);
    else console.error("lead not saved yet", String(error.code || "").slice(0, 20));
  }
  if (deps.guest && b.status === "booked" && (b.guest_mail === "none" || b.guest_mail === "sending")) {
    const { data: ours } = await admin.from("sched_bookings").update({ guest_mail: "sending" }).eq("id", b.id).eq("guest_mail", b.guest_mail).select("id");
    if (ours?.length) await sendMail(deps, b, deps.guest, "guest_mail");
  }
  // Claim the email first, so two runs can't send two. An email cut off midway is tried again by the tidy-up.
  if (b.mail_status !== "none" && b.mail_status !== "sending") return;
  const { data: mine } = await admin.from("sched_bookings").update({ mail_status: "sending" }).eq("id", b.id).eq("mail_status", b.mail_status).select("id");
  if (mine?.length) await sendMail(deps, b);
}
export const idOf = (event: string) => { const h = event.slice(3); return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join("-"); };

// Runs from a timer every 5 minutes and when someone loads times, at most once a minute wherever it's called from:
// a visitor's No gives the time back and Stephanie gets an email; an appointment our side moved or deleted moves here too;
// bookings Google never confirmed get settled; missed leads and emails are caught up; old details are erased.
// deno-lint-ignore no-explicit-any
export async function tidy(admin: any, cal: Pick<Calendar, "changes" | "exists" | "stands">, deps: Deps, mail = (b: Booking) => gmail(staffEmail(b, "cancelled"))) {
  const now = deps.now(), ago = (min: number) => new Date(now.getTime() - min * 6e4).toISOString(), T = () => admin.from("sched_bookings");
  const { data: turn } = await admin.from("sched_google").update({ swept_at: now.toISOString() }).eq("id", 1).lt("swept_at", ago(1)).select("id");
  if (!turn?.length) return false;
  const seen = new Map((await cal.changes(now)).map((e) => [idOf(e.id), e]));
  const { data: live } = await T().select("*").eq("status", "booked").gt("end_at", now.toISOString()).lt("created_at", ago(1));
  for (const b of live || []) {
    const e = seen.get(b.id);
    if (e?.no) await T().update({ status: "cancelled" }).eq("id", b.id).eq("status", "booked");
    else if (!e) { if (!(await cal.exists(eventId(b.id)))) await T().update({ status: "released" }).eq("id", b.id).eq("status", "booked"); }
    else if (Date.parse(e.start) !== Date.parse(b.start_at) || Date.parse(e.end) !== Date.parse(b.end_at)) {
      const { error } = await T().update({ start_at: e.start, end_at: e.end, remind_mail: "moved" }).eq("id", b.id);
      if (error) await T().update({ status: "released" }).eq("id", b.id); // moved next to another chat: the calendar itself still blocks it
    }
  }
  const { data: open } = await T().select("*").eq("status", "checking").lt("created_at", ago(2)).limit(10);
  for (const b of open || []) await deps.store.set(b.id, { status: (await cal.exists(eventId(b.id))) ? "booked" : "released" });
  const { data: noMail } = await T().select("*").in("status", ["booked", "cancelled"]).in("mail_status", ["none", "sending"]).lt("created_at", ago(5)).limit(10);
  for (const b of noMail || []) await finish(admin, deps, b);
  // Only a recent booking: a confirmation that arrives hours late helps nobody
  const { data: noGuest } = deps.guest ? await T().select("*").eq("status", "booked").in("guest_mail", ["none", "sending"]).lt("created_at", ago(5)).gt("created_at", ago(60)).limit(10) : { data: [] };
  for (const b of noGuest || []) await finish(admin, deps, b);
  const { data: noLead } = await T().select("*").in("status", ["booked", "cancelled"]).eq("lead_saved", false).lt("created_at", ago(5)).limit(10);
  for (const b of noLead || []) await finish(admin, deps, b);
  const { data: off } = await T().select("*").eq("status", "cancelled").in("cancel_mail", ["none", "failed"]).limit(10);
  for (const b of off || []) {
    const { data: mine } = await T().update({ cancel_mail: "sending" }).eq("id", b.id).eq("cancel_mail", b.cancel_mail).select("id");
    if (!mine?.length) continue;
    try { await mail(b); await T().update({ cancel_mail: "sent" }).eq("id", b.id); }
    catch (e) { console.error("cancel email failed", String(e).slice(0, 200)); await T().update({ cancel_mail: "failed" }).eq("id", b.id); continue; }
    const { data: lead } = await admin.from("web_leads").select("profile").eq("id", b.id).maybeSingle();
    if (lead) await admin.from("web_leads").update({ best_time: `Cancelled: was ${when(b.start_at)} Mountain Time`, profile: { ...(lead.profile || {}), scheduled: { start: b.start_at, cancelled: true } } }).eq("id", b.id);
  }
  if (deps.remind) await remind(admin, cal, deps.remind, now);
  // The lead is the lasting record. Holds that came to nothing go after a day, finished chats after 90.
  await T().delete().eq("status", "released").lt("created_at", ago(1440));
  await T().delete().lt("end_at", ago(129600));
  return true;
}

// The reminder. Claimed first and never tried again once an email might have gone, so nobody gets two. Cancelled, declined and moved
// chats are left out, and the calendar is asked once more right before sending.
// deno-lint-ignore no-explicit-any
async function remind(admin: any, cal: Pick<Calendar, "stands">, send: (b: Booking) => Promise<void>, now: Date) {
  const T = () => admin.from("sched_bookings"), inMin = (m: number) => new Date(now.getTime() + m * 6e4).toISOString();
  const { data: due } = await T().select("*").eq("status", "booked").eq("remind_mail", "none").gt("start_at", inMin(REMIND.latest)).lt("start_at", inMin(REMIND.before)).limit(10);
  for (const b of (due || []).filter(getsReminder)) {
    const { data: mine } = await T().update({ remind_mail: "sending" }).eq("id", b.id).eq("status", "booked").eq("remind_mail", "none").eq("start_at", b.start_at).select("id");
    if (!mine?.length) continue;
    let out = "none"; // "none" = nothing was sent, so the next run may try again
    try {
      if (!(await cal.stands(eventId(b.id), b))) out = "skipped";
      else { out = "failed"; await send(b); out = "sent"; }
    } catch (e) {
      // Never reached the mail server: safe to try again
      if (/^(CONN|AUTH)/.test(String((e as { command?: string })?.command || ""))) out = "none";
      console.error("reminder not sent", String(e).slice(0, 200));
    }
    await T().update({ remind_mail: out }).eq("id", b.id);
  }
}

// deno-lint-ignore no-explicit-any
async function connect(req: Request, admin: any, g: any, client: { id: string; secret: string }): Promise<Response> {
  const say = (t: string, status = 200) => new Response(t, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
  const q = new URL(req.url).searchParams, back = env("SUPABASE_URL") + "/functions/v1/schedule", code = q.get("connect") || q.get("state") || "";
  const good = code.length >= 32 && g?.state_hash && g.state_hash === await hex(code) && Date.parse(g.state_until) > Date.now();
  if (!good || !client.id || !client.secret) return say("This link has expired. Ask Claude for a new one.", 400);
  if (q.get("connect")) {
    const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    for (const [k, v] of Object.entries({ client_id: client.id, redirect_uri: back, response_type: "code", scope: SCOPES.join(" "), access_type: "offline", prompt: "consent", login_hint: g.account || "", state: code })) u.searchParams.set(k, v);
    return new Response(null, { status: 302, headers: { Location: u.href, "Referrer-Policy": "no-referrer" } });
  }
  if (!q.get("code")) return say("The calendar wasn't connected. You can close this page and open the link again.", 400);
  try {
    const t = await token(client, { grant_type: "authorization_code", code: q.get("code")!, redirect_uri: back });
    const got = String(t.scope || "").split(" ");
    if (!t.refresh_token || SCOPES.some((s) => !got.includes(s))) return say("Both calendar boxes need to be ticked. Open the link again and tick both.", 400);
    const cal = new Calendar(client, t.refresh_token, { cal: g.calendar_id || "", busy: g.busy_ids || [], staff: "", alertTo: "" }), id = await cal.setUp(g.account || "");
    if (!id) return say("That was a different Google account, so nothing was connected. Open the link again and choose the business account.", 400);
    const { error } = await admin.from("sched_google").update({ token: await lock(t.refresh_token, client.secret), calendar_id: id, state_hash: null, state_until: null, lost_told: null }).eq("id", 1);
    if (error) throw new Error("save failed");
    cache = null;
    const n = new Date(), shared = await cal.busy(n.toISOString(), new Date(n.getTime() + 864e5).toISOString()).then(() => true, () => false);
    return say(shared ? "The calendar is connected, and busy times can be read. You can close this page." : "The calendar is connected, but the busy times aren't shared yet. You can close this page and tell Claude.");
  } catch (e) { console.error("connect failed", String(e).slice(0, 200)); return say("Something went wrong connecting the calendar. Nothing was saved. You can close this page and tell Claude.", 500); }
}
if (import.meta.main) Deno.serve(handle);
