// Run: deno test --no-check tests/schedule.test.ts
// The scheduling window's rules with a stand-in Google, database and email. Made-up people only.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { book, type Booking, type Busy, type Deps, eventId, getsReminder, list, moment, openTimes, Refused, RULES, sendMail } from "../supabase/functions/schedule/core.ts";

const NOW = new Date("2027-01-04T15:00:00Z"); // Monday 8 AM Mountain
const who = (start: string, request_id = "r1") => ({ first_name: "Pat Example", phone: "3035550199", email: "pat@example.com", topic: "Buying", request_id, start });
const TEN = "2027-01-04T17:00:00.000Z";

function world(o: { busy?: Busy[]; insert?: (n: number) => void; exists?: () => boolean; mail?: () => void; alert?: () => void; busyFails?: boolean } = {}) {
  const rows: Booking[] = [], events = new Set<string>(), log: string[] = []; let n = 0;
  const d: Deps = {
    now: () => NOW, wait: () => Promise.resolve(),
    google: {
      busy: () => { log.push("busy"); return o.busyFails ? Promise.reject(new Error("down")) : Promise.resolve(o.busy || []); },
      insert: async (id) => { log.push("insert"); await Promise.resolve(); o.insert?.(++n); events.add(id); },
      exists: async (id) => { await Promise.resolve(); return o.exists ? o.exists() : events.has(id); },
      alert: async () => { await Promise.resolve(); o.alert?.(); log.push("alert"); },
    },
    store: {
      hold: async (b) => {
        await Promise.resolve();
        const same = rows.find((r) => r.request_id === b.request_id); if (same && same.status !== "released") return { ...same };
        if (rows.some((r) => r.status !== "released" && r.start_at < b.end_at && r.end_at > b.start_at)) return null;
        const r = { ...b, id: crypto.randomUUID(), status: "held", mail_status: "" } as Booking; rows.push(r); log.push("hold"); return { ...r };
      },
      set: async (id, p) => { await Promise.resolve(); Object.assign(rows.find((r) => r.id === id)!, p); },
    },
    mail: async () => { await Promise.resolve(); log.push("mail"); o.mail?.(); },
  };
  return { d, rows, events, log };
}
const boom = () => { throw new Error("timeout"); };

Deno.test("8:00 AM to 7:45 PM every day, after the notice time, for 30 days", () => {
  const t = openTimes([], NOW), local = (x: string) => new Date(x).toLocaleString("en-US", { timeZone: "America/Denver", dateStyle: "short", timeStyle: "short" }).replace(/\u202f/g, " ");
  assertEquals(t[0], TEN);
  const tue = t.map(local).filter((x) => x.startsWith("1/5/27"));
  assertEquals([tue[0], tue.at(-1), tue.length], ["1/5/27, 8:00 AM", "1/5/27, 7:45 PM", 48]);
  assert(t.map(local).some((x) => x.startsWith("1/10/27"))); assert(local(t.at(-1)!).startsWith("2/3/27"));
});
Deno.test("15 minutes stay clear on both sides: an appointment from 10:10 to 10:20 leaves 9:45 out and makes 10:45 next", () => {
  const at = (h: number, m: number) => moment(2027, 1, 5, h * 60 + m).toISOString(), t = openTimes([{ start: at(10, 10), end: at(10, 20) }], NOW);
  for (const [h, m, open] of [[9, 30, 1], [9, 45, 0], [10, 0, 0], [10, 15, 0], [10, 30, 0], [10, 45, 1]] as const) assertEquals(t.includes(at(h, m)), !!open, `${h}:${m}`);
  const u = openTimes([{ start: at(10, 0), end: at(10, 15) }], NOW); // one of our own chats
  for (const [h, m, open] of [[9, 30, 1], [9, 45, 0], [10, 15, 0], [10, 30, 1]] as const) assertEquals(u.includes(at(h, m)), !!open, `own ${h}:${m}`);
});
Deno.test("the last check uses the same 15 minutes", async () => {
  const w = world({ busy: [{ start: "2027-01-04T17:20:00Z", end: "2027-01-04T18:00:00Z" }] }); assertEquals(await book(w.d, who(TEN)), { ok: false, error: "taken" }); assertEquals(w.events.size, 0);
});
Deno.test("9 AM stays 9 AM when the clocks change", () => {
  assertEquals(moment(2027, 3, 12, 540).toISOString(), "2027-03-12T16:00:00.000Z");
  assertEquals(moment(2027, 3, 15, 540).toISOString(), "2027-03-15T15:00:00.000Z");
});
Deno.test("hold, check again, then the appointment", async () => {
  const w = world(); assertEquals(await book(w.d, who(TEN)), { ok: true, start: TEN });
  assertEquals(w.log, ["hold", "busy", "insert"]); assertEquals(w.rows[0].status, "booked"); assertEquals(w.events.size, 1);
});
Deno.test("two people, same second: one gets it", async () => {
  const w = world(), r = await Promise.all([book(w.d, who(TEN, "a")), book(w.d, who(TEN, "b"))]);
  assertEquals(r.filter((x) => x.ok).length, 1); assertEquals(w.events.size, 1);
});
Deno.test("pressing twice makes one appointment", async () => {
  const w = world(); await book(w.d, who(TEN)); assertEquals((await book(w.d, who(TEN))).ok, true); assertEquals(w.events.size, 1);
});
Deno.test("filled since the list was shown: nothing is made and the hold is let go", async () => {
  const w = world({ busy: [{ start: TEN, end: "2027-01-04T18:00:00Z" }] });
  assertEquals(await book(w.d, who(TEN)), { ok: false, error: "taken" }); assertEquals(w.events.size, 0); assertEquals(w.rows[0].status, "released");
});
Deno.test("can't read the calendar: no times and no booking", async () => {
  const w = world({ busyFails: true }); let threw = false; try { await list(w.d); } catch (_) { threw = true; } assert(threw);
  assertEquals(await book(w.d, who(TEN)), { ok: false, error: "unavailable" }); assertEquals(w.events.size, 0);
});
Deno.test("Google made it but the answer got lost: booked, not doubled", async () => {
  const w = world({ insert: boom, exists: () => true }); assertEquals((await book(w.d, who(TEN))).ok, true); assertEquals(w.log.filter((x) => x === "insert").length, 1);
});
Deno.test("no answer from Google at all: never says booked, and keeps the time", async () => {
  const w = world({ insert: boom, exists: boom as () => boolean });
  assertEquals(await book(w.d, who(TEN)), { ok: false, error: "unsure" }); assertEquals(w.rows[0].status, "checking");
  assertEquals(await book(w.d, who(TEN, "other")), { ok: false, error: "taken" });
});
Deno.test("an unsettled request can't quietly become a different time", async () => {
  const w = world({ insert: boom, exists: boom as () => boolean }); await book(w.d, who(TEN));
  assertEquals(await book(w.d, who("2027-01-04T18:00:00.000Z")), { ok: false, error: "unsure" }); assertEquals(w.rows.length, 1);
});
Deno.test("Google refuses: says so and lets the time go", async () => {
  const w = world({ insert: () => { throw new Refused("403"); } });
  assertEquals(await book(w.d, who(TEN)), { ok: false, error: "unavailable" }); assertEquals(w.rows[0].status, "released");
});
Deno.test("made-up times are refused before anything happens", async () => {
  const w = world(); for (const s of ["2027-01-04T17:07:00Z", "2027-01-04T15:15:00Z", "2027-01-10T12:00:00Z", "2028-01-04T17:00:00Z", "x"]) assertEquals((await book(w.d, who(s))).ok, false);
  assertEquals(w.log, []);
});
Deno.test("email: retries, then tells David; the booking stands", async () => {
  let k = 0; const ok = world({ mail: () => { if (++k < 3) boom(); } }); await book(ok.d, who(TEN)); assertEquals(await sendMail(ok.d, ok.rows[0]), "sent"); assert(!ok.log.includes("alert"));
  const bad = world({ mail: boom }); await book(bad.d, who(TEN)); assertEquals(await sendMail(bad.d, bad.rows[0]), "alerted"); assertEquals(bad.log.filter((x) => x === "mail").length, 3); assertEquals(bad.rows[0].status, "booked");
});
Deno.test("appointment ids use only what Google allows", () => assert(/^[0-9a-v]{5,}$/.test(eventId(crypto.randomUUID()))));
Deno.test("David's rules", () => assertEquals([RULES.noticeMinutes, RULES.daysAhead], [120, 30]));

// ---- Google and the field checks ----
import { Calendar, event, SCOPES } from "../supabase/functions/schedule/google.ts";
import { clean, finish, guestEmail, idOf, leadRow, lock, staffEmail, tidy, unlock } from "../supabase/functions/schedule/index.ts";
const B = { id: "x", first_name: "Pat Example", phone: "3035550199", email: "pat@example.com", topic: "Buying", start_at: TEN, end_at: "2027-01-04T17:15:00.000Z", request_id: "r", status: "held", mail_status: "" } as Booking;
function google(answer: (method: string, url: string) => [number, unknown]) {
  const calls: { m: string; u: string; body: string }[] = [];
  const f = ((u: string, i: RequestInit) => { if (String(u).includes("oauth2")) return Promise.resolve(new Response('{"access_token":"t"}')); calls.push({ m: i.method!, u: String(u), body: String(i.body || "") }); const [s, j] = answer(i.method!, String(u)); return Promise.resolve(new Response(JSON.stringify(j), { status: s })); }) as typeof fetch;
  return { c: new Calendar({ id: "i", secret: "s" }, "r", { cal: "chats@group", busy: ["shared@example.com"], staff: "staff@example.com", alertTo: "t@example.com" }, f), calls };
}
const fails = async (p: Promise<unknown>) => { try { await p; } catch (e) { return e; } return null; };

Deno.test("asks for the two small permissions and nothing else", () => assertEquals(SCOPES.map((s) => s.split("/").pop()), ["calendar.freebusy", "calendar.app.created"]));
Deno.test("the invite goes to all guests, shows busy, and reads as the plan says", async () => {
  const g = google(() => [200, {}]); await g.c.insert("tmc1", B);
  assert(g.calls[0].u.endsWith("sendUpdates=all")); const e = event("tmc1", B);
  assertEquals([e.summary, e.transparency, e.attendees], ["Chat with Stephanie", "opaque", [{ email: "pat@example.com" }]]); assert(e.description.startsWith("Pat Example, 303-555-0199\nStephanie will call this number.")); assert(/ at \d+:\d\d\s[AP]M Mountain Time, 15 minutes/.test(e.description), e.description);
});
Deno.test("an unreadable calendar is never treated as free", async () => {
  assert(await fails(google(() => [200, { calendars: { primary: { busy: [] }, c: { errors: [{ reason: "notFound" }] } } }]).c.busy("a", "b")));
  assert(await fails(google(() => [200, { calendars: { primary: { busy: [] } } }]).c.busy("a", "b")));
});
Deno.test("busy times can come from a calendar in another account, and our side's address is hidden from the visitor", async () => {
  const g = google(() => [200, { calendars: { a: { busy: [] }, b: { busy: [{ start: TEN, end: TEN }] } } }]);
  assertEquals((await g.c.busy("a", "b")).length, 1); assertEquals(JSON.parse(g.calls[0].body).items, [{ id: "shared@example.com" }, { id: "chats@group" }]);
  const e = event("x", B, "staff@example.com"); assertEquals(e.guestsCanSeeOtherGuests, false); assertEquals(e.attendees.length, 2); assert(!(e.summary + e.description).includes("staff@"));
});
Deno.test("already there = booked; busy Google = try again; a real no = refused", async () => {
  assertEquals(await fails(google(() => [409, {}]).c.insert("a", B)), null);
  assert(!((await fails(google(() => [403, { error: { errors: [{ reason: "rateLimitExceeded" }] } }]).c.insert("a", B))) instanceof Refused));
  assert((await fails(google(() => [403, { error: { errors: [{ reason: "forbidden" }] } }]).c.insert("a", B))) instanceof Refused);
});
Deno.test("fields are checked on the server, and line breaks can't sneak into the email", () => {
  const u = crypto.randomUUID(), ok = { name: "Pat\r\nBcc: x", phone: "(303) 555-0199", email: "Pat@Example.com", request: u, session: u, start: TEN };
  assertEquals(clean(ok).ok?.first_name, "Pat Bcc: x"); assertEquals(clean(ok).ok?.email, "pat@example.com");
  for (const [k, v] of [["name", ""], ["name", "see www.x.com"], ["phone", "555"], ["email", "a@b"], ["email", "a@b.com,c@d.com"], ["request", "1"]]) assertEquals(clean({ ...ok, [k]: v }).bad, k);
});
Deno.test("the saved Google permission is scrambled", async () => { const s = await lock("secret-token", "k"); assert(!s.includes("secret")); assertEquals(await unlock(s, "k"), "secret-token"); assert(await fails(unlock(s, "other"))); });

// ---- What the real one adds: leads, cancellations, the timer, and only Stephanie's business account ----
Deno.test("our side is hidden and already down as Yes; the visitor still has to answer", () => {
  const e = event("x", B, "staff@example.com"); assertEquals(e.attendees, [{ email: "pat@example.com" }, { email: "staff@example.com", responseStatus: "accepted" }]);
  assertEquals([e.guestsCanSeeOtherGuests, e.guestsCanInviteOthers], [false, false]);
});
Deno.test("no shared calendar set: refuses instead of guessing", async () => {
  const c = new Calendar({ id: "i", secret: "s" }, "r", { cal: "chats", busy: [], staff: "", alertTo: "" }, (() => Promise.resolve(new Response('{"access_token":"t"}'))) as typeof fetch); assert(await fails(c.busy("a", "b")));
});
const EV = (n: string) => "tmc" + n.repeat(32), at = (d: string) => ({ dateTime: d });
Deno.test("the visitor's No is marked Cancelled and free; our side's No or an unanswered invite changes nothing", async () => {
  const g = google((m) => [200, m === "GET" ? { items: [
    { id: EV("a"), start: at(TEN), end: at(TEN), summary: "Chat with Stephanie", transparency: "opaque", attendees: [{ email: "pat@example.com", responseStatus: "declined" }] },
    { id: EV("b"), start: at(TEN), end: at(TEN), attendees: [{ responseStatus: "needsAction" }, { email: "Staff@example.com", responseStatus: "declined" }] },
    { id: "other", start: at(TEN), end: at(TEN), attendees: [{ responseStatus: "declined" }] }] } : {}]);
  assertEquals((await g.c.changes(NOW)).map((e) => [e.id, e.no]), [[EV("a"), true], [EV("b"), false]]);
  const p = g.calls.filter((c) => c.m === "PATCH"); assertEquals(p.length, 1); assert(p[0].body.includes("Cancelled: Chat with Stephanie") && p[0].body.includes("transparent"));
});
Deno.test("only the expected Google account can be connected, and a wrong one leaves nothing behind", async () => {
  const api = (who: string) => google((m, u) => m === "POST" && u.endsWith("/calendars") ? [200, { id: "new" }] : m === "GET" ? [404, {}] : [200, { id: "e", creator: { email: who } }]);
  const good = api("Steph@example.com"); assertEquals(await good.c.setUp("steph@example.com"), "new"); assert(good.calls.some((c) => c.m === "DELETE" && c.u.includes("/events/e"))); assert(!good.calls.some((c) => c.m === "DELETE" && c.u.endsWith("/calendars/new")));
  const bad = api("someone@example.com"); assertEquals(await bad.c.setUp("steph@example.com"), null); assert(bad.calls.some((c) => c.m === "DELETE" && c.u.endsWith("/calendars/new")));
  assertEquals(await api("x@example.com").c.setUp(""), null);
});

// A stand-in database: just enough of the real one for the steps below
// deno-lint-ignore no-explicit-any
function db(bookings: any[], o: { leadFails?: boolean } = {}) {
  // deno-lint-ignore no-explicit-any
  const t: Record<string, any[]> = { sched_bookings: bookings, sched_google: [{ id: 1, swept_at: "1970-01-01T00:00:00Z" }], web_leads: [] };
  // deno-lint-ignore no-explicit-any
  const from = (name: string) => { let act = "select", patch: any, lim = 1e9; const w: ((r: any) => boolean)[] = [];
    const run = () => { if (act === "insert") { if (o.leadFails) return { error: { code: "500" } }; if (t[name].some((r) => r.id === patch.id)) return { error: { code: "23505" } }; t[name].push({ ...patch }); return { error: null }; }
      const hit = t[name].filter((r) => w.every((f) => f(r))).slice(0, lim); if (act === "delete") t[name] = t[name].filter((r) => !hit.includes(r)); if (act === "update") hit.forEach((r) => Object.assign(r, patch)); return { data: hit.map((r) => ({ ...r })), error: null }; };
    // deno-lint-ignore no-explicit-any
    const q: any = { select: () => q, update: (p: any) => { act = "update"; patch = p; return q; }, insert: (p: any) => { act = "insert"; patch = p; return q; }, delete: () => { act = "delete"; return q; }, limit: (n: number) => { lim = n; return q; },
      // deno-lint-ignore no-explicit-any
      eq: (k: string, v: any) => { w.push((r) => r[k] === v); return q; }, in: (k: string, v: any[]) => { w.push((r) => v.includes(r[k])); return q; }, lt: (k: string, v: string) => { w.push((r) => Date.parse(r[k]) < Date.parse(v)); return q; }, gt: (k: string, v: string) => { w.push((r) => Date.parse(r[k]) > Date.parse(v)); return q; },
      // deno-lint-ignore no-explicit-any
      maybeSingle: () => Promise.resolve({ data: run().data?.[0] || null }), then: (a: any, b: any) => Promise.resolve(run()).then(a, b) };
    return q; };
  return { t, from };
}
const U = ["a", "b", "c", "d"].map((c) => idOf(EV(c)));
const row = (i: number, o = {}) => ({ ...B, id: U[i], status: "booked", created_at: "2027-01-04T10:00:00Z", lead_saved: true, mail_status: "sent", cancel_mail: "none", remind_mail: "none", ...o });
// deno-lint-ignore no-explicit-any
const act = (d: any, events: { i: number; start?: string; end?: string; no?: boolean }[], exists = false) => { const w = world(), mails: string[] = [];
  w.d.store.set = (id, p) => { Object.assign(d.t.sched_bookings.find((r: Booking) => r.id === id), p); return Promise.resolve(); };
  const cal = { changes: () => Promise.resolve(events.map((e) => ({ id: EV("abcd"[e.i]), start: e.start || TEN, end: e.end || B.end_at, no: !!e.no }))), exists: () => Promise.resolve(exists) };
  return { w, mails, go: () => tidy(d, cal, w.d, (b) => { mails.push(b.id); return Promise.resolve(); }) }; };

Deno.test("a new booking is saved as a lead once and emailed once", async () => {
  const d = db([row(0, { lead_saved: false, mail_status: "none" })]), w = world(); w.d.store.set = (_, p) => { Object.assign(d.t.sched_bookings[0], p); return Promise.resolve(); };
  await finish(d, w.d, { ...d.t.sched_bookings[0] }); await finish(d, w.d, { ...d.t.sched_bookings[0] }); await finish(d, w.d, { ...d.t.sched_bookings[0], lead_saved: false });
  assertEquals([d.t.web_leads.length, w.log.filter((x) => x === "mail").length, d.t.sched_bookings[0].mail_status], [1, 1, "sent"]);
});
Deno.test("a lead that couldn't be saved is caught up later, without a second email", async () => {
  const d = db([row(0, { lead_saved: false })]), x = act(d, [{ i: 0 }]); await x.go(); assertEquals([d.t.web_leads.length, d.t.sched_bookings[0].lead_saved, x.w.log.includes("mail")], [1, true, false]);
});
Deno.test("visitor cancels: time released, one email to Stephanie, the lead says so", async () => {
  const d = db([row(0), row(1)]); d.t.web_leads.push(leadRow(B)); d.t.web_leads[0].id = U[0]; const x = act(d, [{ i: 0, no: true }, { i: 1 }]);
  await x.go(); d.t.sched_google[0].swept_at = "1970-01-01T00:00:00Z"; await x.go();
  assertEquals([d.t.sched_bookings[0].status, d.t.sched_bookings[1].status, x.mails], ["cancelled", "booked", [U[0]]]); assert(d.t.web_leads[0].best_time.startsWith("Cancelled: was")); assertEquals(d.t.web_leads[0].profile.scheduled.cancelled, true);
});
Deno.test("our side deletes or moves a chat: the time follows, and no cancel email", async () => {
  const d = db([row(0), row(1)]), x = act(d, [{ i: 1, start: "2027-01-04T20:00:00.000Z", end: "2027-01-04T20:15:00.000Z" }]); await x.go();
  assertEquals([d.t.sched_bookings[0].status, d.t.sched_bookings[1].start_at, x.mails.length], ["released", "2027-01-04T20:00:00.000Z", 0]);
});
Deno.test("at most once a minute, however many ask", async () => { const d = db([]), x = act(d, []), y = act(d, []); assertEquals([await x.go(), await y.go()], [true, false]); });
Deno.test("an unsettled booking Google did make is finished: lead and email too", async () => {
  const d = db([row(0, { status: "checking", lead_saved: false, mail_status: "none" })]), x = act(d, [{ i: 0 }], true); await x.go(); assertEquals([d.t.sched_bookings[0].status, d.t.web_leads.length, d.t.sched_bookings[0].mail_status], ["booked", 1, "sent"]);
});
Deno.test("old details are erased, the lead stays", async () => {
  const d = db([row(0, { status: "released", created_at: "2027-01-01T00:00:00Z" }), row(1, { start_at: "2026-09-01T16:00:00Z", end_at: "2026-09-01T16:15:00Z", created_at: "2026-09-01T00:00:00Z" }), row(2)]); await act(d, [{ i: 2 }]).go(); assertEquals(d.t.sched_bookings.map((r) => r.id), [U[2]]);
});
Deno.test("the emails and the record say what happened, in Mountain Time", () => {
  const a = staffEmail(B), c = staffEmail(B, "cancelled"); assertEquals(a.subject, "Pat Example scheduled a chat: Monday, January 4 at 10:00 AM"); assert(c.subject.startsWith("Cancelled: Pat Example's chat, Monday") && /time is open again/.test(c.text));
  const l = leadRow(B); assert(l.best_time === "Scheduled: Monday, January 4 at 10:00 AM Mountain Time" && /No other calls or texts/.test(l.consent_text)); assertEquals(l.id, B.id);
});
Deno.test("the visitor's own confirmation goes once, only when switched on, and never for a cancelled or old booking", async () => {
  const run = async (o: object, on = true, both = false) => { const d = db([row(0, { guest_mail: "none", ...o })]), x = act(d, [{ i: 0 }]), sent: string[] = [];
    if (on) x.w.d.guest = (b) => { sent.push(b.email); return Promise.resolve(); }; await finish(d, x.w.d, { ...d.t.sched_bookings[0] }); if (both) await finish(d, x.w.d, { ...d.t.sched_bookings[0] }); return [sent.length, d.t.sched_bookings[0].guest_mail, x.w.log.includes("mail")]; };
  assertEquals(await run({}, true, true), [1, "sent", false]); assertEquals(await run({}, false), [0, "none", false]); assertEquals(await run({ status: "cancelled" }), [0, "none", false]);
  const late = async (min: number) => { const d = db([row(0, { guest_mail: "none", created_at: new Date(NOW.getTime() - min * 6e4).toISOString() })]), x = act(d, [{ i: 0 }]); let n = 0; x.w.d.guest = () => { n++; return Promise.resolve(); }; await x.go(); return n; };
  assertEquals([await late(10), await late(300)], [1, 0]);
  const m = guestEmail(B); assertEquals([m.subject, m.replyTo], ["Your chat with Stephanie: Monday, January 4 at 10:00 AM", "scramm@thatmortgagecouple.com"]); assert(m.text.startsWith("Hi Pat, you're on the calendar.") && m.text.includes("at 303-555-0199.") && m.text.includes("There's nothing to get ready. Just bring your questions.") && m.text.includes("Talk soon,\nStephanie\nThat Mortgage Couple") && !m.text.includes("Buying") && m.text.endsWith("David Cramm NMLS #565968 · Stephanie Cramm NMLS #243972"));
});
Deno.test("the reminder: once, about 2 hours before, and never for a late, cancelled, declined, moved or deleted chat", async () => {
  // NOW is 8 AM; the chat below is at 9:58, so it's due
  const S = new Date(NOW.getTime() + 118 * 6e4).toISOString(), E = new Date(NOW.getTime() + 133 * 6e4).toISOString(), early = new Date(NOW.getTime() - 36e5 * 5).toISOString();
  type O = { row?: object; ev?: object; stands?: () => Promise<boolean>; send?: () => void; off?: boolean; runs?: number };
  const run = async (o: O = {}) => {
    const d = db([row(0, { start_at: S, end_at: E, created_at: early, ...o.row })]), w = world(); let sent = 0;
    w.d.store.set = (_, p) => { Object.assign(d.t.sched_bookings[0], p); return Promise.resolve(); };
    if (!o.off) w.d.remind = async () => { await Promise.resolve(); o.send?.(); sent++; };
    const cal = { changes: () => Promise.resolve([{ id: EV("a"), start: S, end: E, no: false, ...o.ev }]), exists: () => Promise.resolve(true), stands: o.stands || (() => Promise.resolve(true)) };
    for (let i = 0; i < (o.runs || 2); i++) { d.t.sched_google[0].swept_at = "1970-01-01T00:00:00Z"; await tidy(d, cal, w.d, () => Promise.resolve()); }
    return [sent, d.t.sched_bookings[0].remind_mail];
  };
  const min = (m: number) => new Date(NOW.getTime() + m * 6e4).toISOString(), at2 = (m: number) => ({ row: { start_at: min(m), end_at: min(m + 15) }, ev: { start: min(m), end: min(m + 15) } });
  assertEquals(await run(), [1, "sent"]);
  assertEquals(await run({ off: true }), [0, "none"]);
  assertEquals(await run(at2(125)), [0, "none"]); assertEquals(await run(at2(55)), [0, "none"]); // too early, too late
  assertEquals(await run({ row: { created_at: min(-60) } }), [0, "none"]); // booked under 4 hours ahead
  assertEquals(await run({ row: { status: "cancelled" } }), [0, "none"]); assertEquals(await run({ ev: { no: true } }), [0, "none"]);
  assertEquals(await run({ ev: { start: min(100), end: min(115) } }), [0, "moved"]);
  assertEquals(await run({ stands: () => Promise.resolve(false) }), [0, "skipped"]);
  let n = 0; assertEquals(await run({ stands: () => ++n < 2 ? Promise.reject(new Error("down")) : Promise.resolve(true) }), [1, "sent"]); // Google silent once: nothing sent until it answers
  let k = 0; assertEquals(await run({ send: () => { k++; throw new Error("cut off"); } }), [0, "failed"]); assertEquals(k, 1); // might have gone: not again
  let c = 0; assertEquals(await run({ send: () => { if (++c < 2) throw Object.assign(new Error("no line"), { command: "CONN" }); } }), [1, "sent"]);
  assertEquals(await run({ row: { remind_mail: "sending" } }), [0, "sending"]);
  assertEquals([getsReminder({ start_at: min(240), created_at: min(0) }), getsReminder({ start_at: min(239), created_at: min(0) }), getsReminder({ start_at: min(999) })], [true, false, false]);
  const m = guestEmail(B, "reminder"); assertEquals(m.subject, "Reminder: your chat with Stephanie, Monday, January 4 at 10:00 AM"); assert(m.text.startsWith("Hi Pat, a quick reminder about your chat with Stephanie today.") && m.text.includes("Reply to this email"));
});
Deno.test("right before a reminder, the calendar itself is asked", async () => {
  const b = { start_at: TEN, end_at: "2027-01-04T17:15:00.000Z" }, ev = (o = {}) => ({ status: "confirmed", start: at(TEN), end: at(b.end_at), attendees: [{ responseStatus: "needsAction" }], ...o });
  const ask = (s: number, j: unknown) => google(() => [s, j]).c.stands("tmc1", b);
  assertEquals([await ask(200, ev()), await ask(200, ev({ status: "cancelled" })), await ask(200, ev({ start: at("2027-01-04T18:00:00Z") })), await ask(200, ev({ attendees: [{ responseStatus: "declined" }] })), await ask(200, ev({ transparency: "transparent" })), await ask(404, {})], [true, false, false, false, false, false]);
  assert(await fails(ask(500, {})));
});
Deno.test("the designed emails say the same as the plain ones, and a name can't add code", () => {
  for (const k of ["booked", "reminder"] as const) {
    const h = guestEmail({ ...B, first_name: '<b>"Pat' }, k).html, t = h.replace(/<(style|title)[^>]*>.*?<\/\1>/g, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&middot;/g, "·").replace(/&rsquo;/g, "'").replace(/\s+/g, " ");
    assert(h.includes("&lt;b&gt;&quot;Pat") && !h.includes("<b>\"Pat")); assert(!/undefined|\$\{/.test(h));
    for (const x of ["Monday, January 4 10:00 AM Mountain Time", "15 minutes by phone", "303-555-0199", "Just bring your questions.", "Talk soon,", "Equal Housing Lender · Xpert Home Lending NMLS #2179191", "David Cramm NMLS #565968 · Stephanie Cramm NMLS #243972"]) assert(t.includes(x), k + ": " + x + " | " + t);
  }
});
