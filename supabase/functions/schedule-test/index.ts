// Supabase Edge Function: schedule-test. The TEST version of the website's "Schedule a time to chat" window (2027-01-01).
// Separate from the live chat and the live leads form on purpose. Made-up details only, on a test Google calendar that isn't Stephanie's.
// The page (schedule-preview.html) posts {action:"times"} or {action:"book", ...}. Answers never include anyone's details.
// Connecting the calendar: a one-time code (only its hash is stored, in sched_test_google) opens ?connect=<code>, Google asks, and comes back here.
// Secrets: SCHED_TEST_ON=true, GOOGLE_SCHED_CLIENT_ID, GOOGLE_SCHED_CLIENT_SECRET, SCHED_TEST_EMAIL (gets every test email and alert),
// optional SCHED_TEST_GUESTS (comma separated: the only addresses an invite can go to, besides SCHED_TEST_EMAIL). Shared: GMAIL_APP_PASSWORD, TURNSTILE_SECRET_KEY.
// Deploy with "Verify JWT" off: Google's own redirect can't carry a key.
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { AccessLost, book, type Booking, type Deps, eventId, list, MINUTES, sendMail } from "./core.ts";
import { Calendar, SCOPES, token } from "./google.ts";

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
export const guests = (own: string, more: string) => [own, ...more.split(",")].map((x) => x.trim().toLowerCase()).filter(Boolean);

export function staffEmail(b: Booking) {
  const when = new Date(b.start_at).toLocaleString("en-US", { timeZone: "America/Denver", weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
  return { subject: `[TEST] ${b.first_name} scheduled a chat: ${when}`, text: ["This is a test of the website's scheduling window.", "", `${b.first_name} scheduled a ${MINUTES}-minute chat for ${when} Mountain Time.`, "", `Phone: ${b.phone}`, `Email: ${b.email}`, b.topic ? `About: ${b.topic}` : "", "", "It's on the Website chats (test) calendar."].filter((x, i, a) => x || a[i - 1]).join("\n") };
}
async function gmail(m: { subject: string; text: string }) {
  const pass = env("GMAIL_APP_PASSWORD"), to = env("SCHED_TEST_EMAIL"), from = env("LEAD_EMAIL_FROM") || "thecrammgroup@gmail.com";
  if (!pass || !to) throw new Error("email not set up");
  const nodemailer = (await import("npm:nodemailer@10.5.0")).default;
  await nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, connectionTimeout: 8000, auth: { user: from, pass: pass.replace(/\s+/g, "") } }).sendMail({ from: `That Mortgage Couple website <${from}>`, to, ...m });
}
// deno-lint-ignore no-explicit-any
const later = (p: Promise<unknown>) => { const q = p.catch((e) => console.error("after-reply step failed", String(e).slice(0, 200))); (globalThis as any).EdgeRuntime?.waitUntil?.(q); };
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

let cache: { at: number; times: string[] } | null = null, swept = 0;

async function handle(req: Request): Promise<Response> {
  const origin = req.headers.get("origin") || "";
  const H = { "Access-Control-Allow-Origin": ORIGINS.includes(origin) ? origin : ORIGINS[0], "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
  const reply = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...H, "Content-Type": "application/json", "Cache-Control": "no-store" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: H });
  if (env("SCHED_TEST_ON") !== "true") return reply({ error: "closed" }, 503);
  const client = { id: env("GOOGLE_SCHED_CLIENT_ID"), secret: env("GOOGLE_SCHED_CLIENT_SECRET") };
  const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  const { data: g, error: gErr } = await admin.from("sched_test_google").select("*").eq("id", 1).maybeSingle();
  if (gErr) return reply({ error: "unavailable" }, 503);
  if (req.method === "GET") return connect(req, admin, g, client);

  if (!ORIGINS.includes(origin)) return reply({ error: "origin" }, 403);
  if (!g?.token || !g.calendar_id || !client.id || !client.secret) return reply({ error: "unavailable" }, 503);
  const cal = new Calendar(client, await unlock(g.token, client.secret), { cal: g.calendar_id, busy: g.busy_ids || [], staff: g.staff_guest || "", alertTo: env("SCHED_TEST_EMAIL") });
  const deps: Deps = {
    google: cal, now: () => new Date(), wait: sleep, mail: (b) => gmail(staffEmail(b)),
    store: {
      hold: async (b) => {
        const { data, error } = await admin.rpc("sched_test_hold", { p_request: b.request_id, p_start: b.start_at, p_end: b.end_at, p_name: b.first_name, p_phone: b.phone, p_email: b.email, p_topic: b.topic });
        if (error) throw new Error("hold failed");
        return data?.[0] || null;
      },
      set: async (id, patch) => { const { error } = await admin.from("sched_test_bookings").update(patch).eq("id", id); if (error) throw new Error("save failed"); },
    },
  };
  // Google took the permission away: one email a day, through Gmail because the calendar can't be reached
  const lost = async () => {
    const day = new Date().toISOString().slice(0, 10);
    if (g.lost_told === day) return;
    await gmail({ subject: "[TEST] The scheduling window lost its calendar connection", text: "The test window can't reach the Google calendar any more, so visitors are being sent to the Google booking page instead. The calendar needs to be connected again." });
    await admin.from("sched_test_google").update({ lost_told: day }).eq("id", 1);
  };

  const body = await req.json().catch(() => ({}));
  try {
    if (body.action === "times") {
      if (!cache || Date.now() - cache.at > 20000) {
        if (Date.now() - swept > 60000) { swept = Date.now(); await sweep(admin, cal, deps).catch((e) => { if (e instanceof AccessLost) throw e; console.error("sweep failed", String(e).slice(0, 200)); }); }
        cache = { at: Date.now(), times: await list(deps) };
      }
      return reply({ times: cache.times, minutes: MINUTES });
    }
    if (body.action !== "book") return reply({ error: "bad" }, 400);

    const c = clean(body);
    if (!c.ok) return reply({ error: "field", field: c.bad }, 400);
    if (!guests(env("SCHED_TEST_EMAIL"), env("SCHED_TEST_GUESTS")).includes(c.ok.email)) return reply({ error: "test_email" }, 400);
    // The same "I'm human" check and visitor limits as the website chat, counted separately (kind "schedtest")
    const session = String(body.session), ts = env("TURNSTILE_SECRET_KEY");
    const xff = (req.headers.get("x-forwarded-for") || "").split(",").map((x) => x.trim()).filter(Boolean);
    const ip = (await hex((req.headers.get("cf-connecting-ip") || xff[xff.length - 1] || "unknown") + "|" + (env("IP_SALT") || "tmc-website-chat"))).slice(0, 32);
    if (!ts) return reply({ error: "unavailable" }, 503);
    const { data: seen } = await admin.from("ask_sessions").select("id").eq("id", session).maybeSingle();
    if (!seen) {
      const fd = new FormData(); fd.append("secret", ts); fd.append("response", String(body.turnstile || ""));
      const v = body.turnstile ? await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: fd }).then((r) => r.json()).catch(() => ({})) : {};
      if (!v.success) return reply({ error: "human_check" }, 403);
      await admin.from("ask_sessions").insert({ id: session, ip_hash: ip });
    }
    const { data: gate, error: gateErr } = await admin.rpc("ask_gate", { p_kind: "schedtest", p_ip: ip, p_session: session, p_session_max: 8, p_ip_max: 20, p_day_max: 40, p_month_max: 300 });
    if (gateErr) return reply({ error: "unavailable" }, 503);
    if (gate !== "ok") return reply({ error: "limit" }, 429);

    const r = await book(deps, c.ok);
    cache = null;
    if (r.ok) {
      const { data: row } = await admin.from("sched_test_bookings").select("*").eq("request_id", c.ok.request_id).eq("status", "booked").maybeSingle();
      // Claim the email first, so pressing twice can't send two
      const { data: mine } = row ? await admin.from("sched_test_bookings").update({ mail_status: "sending" }).eq("id", row.id).eq("mail_status", "").select("id") : { data: null };
      if (mine?.length) later(sendMail(deps, row));
      return reply({ ok: true, start: r.start });
    }
    if (r.error === "unsure") later(gmail({ subject: "[TEST] A scheduling request needs a look", text: "Google didn't confirm an appointment, so the visitor was told it didn't go through. It's being checked again automatically." }));
    return reply({ error: r.error }, r.error === "taken" ? 409 : 503);
  } catch (e) {
    console.error("schedule-test failed", String(e).slice(0, 200));
    if (e instanceof AccessLost) later(lost());
    return reply({ error: "unavailable" }, 503);
  }
}

// Cancelled invites give their time back, and bookings Google never confirmed get settled
// deno-lint-ignore no-explicit-any
async function sweep(admin: any, cal: Calendar, deps: Deps) {
  for (const id of await cal.freeDeclined(new Date())) {
    const h = id.slice(3), uuid = [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join("-");
    await admin.from("sched_test_bookings").update({ status: "released" }).eq("id", uuid).eq("status", "booked");
  }
  const { data: open } = await admin.from("sched_test_bookings").select("*").eq("status", "checking").lt("created_at", new Date(Date.now() - 120000).toISOString()).limit(10);
  for (const b of open || []) {
    const there = await cal.exists(eventId(b.id));
    await deps.store.set(b.id, { status: there ? "booked" : "released" });
    if (there) await sendMail(deps, b);
  }
}

// deno-lint-ignore no-explicit-any
async function connect(req: Request, admin: any, g: any, client: { id: string; secret: string }): Promise<Response> {
  const say = (t: string, status = 200) => new Response(t, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
  const q = new URL(req.url).searchParams, back = env("SUPABASE_URL") + "/functions/v1/schedule-test", code = q.get("connect") || q.get("state") || "";
  const good = code.length >= 32 && g?.state_hash && g.state_hash === await hex(code) && Date.parse(g.state_until) > Date.now();
  if (!good || !client.id || !client.secret) return say("This link has expired. Ask Claude for a new one.", 400);
  if (q.get("connect")) {
    const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    for (const [k, v] of Object.entries({ client_id: client.id, redirect_uri: back, response_type: "code", scope: SCOPES.join(" "), access_type: "offline", prompt: "consent", state: code })) u.searchParams.set(k, v);
    return new Response(null, { status: 302, headers: { Location: u.href, "Referrer-Policy": "no-referrer" } });
  }
  if (!q.get("code")) return say("The calendar wasn't connected. You can close this page and open the link again.", 400);
  try {
    const t = await token(client, { grant_type: "authorization_code", code: q.get("code")!, redirect_uri: back });
    const got = String(t.scope || "").split(" ");
    if (!t.refresh_token || SCOPES.some((s) => !got.includes(s))) return say("Both calendar boxes need to be ticked. Open the link again and tick both.", 400);
    const id = await new Calendar(client, t.refresh_token, { cal: "", busy: [], staff: "", alertTo: "" }).createCalendar();
    const { error } = await admin.from("sched_test_google").update({ token: await lock(t.refresh_token, client.secret), calendar_id: id, state_hash: null, state_until: null, lost_told: null }).eq("id", 1);
    if (error) throw new Error("save failed");
    cache = null;
    return say("The test calendar is connected. You can close this page.");
  } catch (e) { console.error("connect failed", String(e).slice(0, 200)); return say("Something went wrong connecting the calendar. Nothing was saved. You can close this page and tell Claude.", 500); }
}
if (import.meta.main) Deno.serve(handle);
