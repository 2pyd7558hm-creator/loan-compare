// Run: deno test --no-check tests/schedule-test.test.ts
// The scheduling window's rules with a stand-in Google, database and email. Made-up people only.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { book, type Booking, type Busy, type Deps, eventId, list, moment, openTimes, Refused, RULES, sendMail } from "../supabase/functions/schedule-test/core.ts";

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
Deno.test("a busy stretch hides every time it touches, and only those", () => {
  const t = openTimes([{ start: "2027-01-04T17:10:00Z", end: "2027-01-04T17:30:00Z" }], NOW);
  assert(!t.includes(TEN) && !t.includes("2027-01-04T17:15:00.000Z") && t.includes("2027-01-04T17:30:00.000Z"));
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
Deno.test("placeholder rules", () => assertEquals([RULES.noticeMinutes, RULES.daysAhead], [120, 30]));

// ---- Google and the field checks ----
import { Calendar, event, SCOPES } from "../supabase/functions/schedule-test/google.ts";
import { clean, guests, lock, unlock } from "../supabase/functions/schedule-test/index.ts";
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
  assertEquals([e.summary, e.transparency, e.attendees], ["Website chat: Pat Example", "opaque", [{ email: "pat@example.com" }]]); assert(e.description.includes("call 303-555-0199.")); assert(/ at \d+:\d\d\s[AP]M Mountain Time, 15 minutes/.test(e.description), e.description);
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
Deno.test("a guest who says No gives the time back, and it's marked Cancelled", async () => {
  const id = "tmc" + "a".repeat(32), g = google((m) => [200, m === "GET" ? { items: [{ id, summary: "Website chat: Pat Example", transparency: "opaque", attendees: [{ responseStatus: "declined" }] }, { id: "tmc" + "b".repeat(32), attendees: [{ responseStatus: "needsAction" }, { email: "staff@example.com", responseStatus: "declined" }] }, { id: "other", attendees: [{ responseStatus: "declined" }] }] } : {}]);
  assertEquals(await g.c.freeDeclined(NOW), [id]); assertEquals(g.calls.filter((c) => c.m === "PATCH").length, 1); assert(g.calls[1].body.includes("Cancelled: Website chat"));
});
Deno.test("fields are checked on the server, and line breaks can't sneak into the email", () => {
  const u = crypto.randomUUID(), ok = { name: "Pat\r\nBcc: x", phone: "(303) 555-0199", email: "Pat@Example.com", request: u, session: u, start: TEN };
  assertEquals(clean(ok).ok?.first_name, "Pat Bcc: x"); assertEquals(clean(ok).ok?.email, "pat@example.com");
  for (const [k, v] of [["name", ""], ["name", "see www.x.com"], ["phone", "555"], ["email", "a@b"], ["email", "a@b.com,c@d.com"], ["request", "1"]]) assertEquals(clean({ ...ok, [k]: v }).bad, k);
});
Deno.test("test invites can only go to the listed addresses", () => assertEquals(guests("T@x.com", " a@b.com ,"), ["t@x.com", "a@b.com"]));
Deno.test("the saved Google permission is scrambled", async () => { const s = await lock("secret-token", "k"); assert(!s.includes("secret")); assertEquals(await unlock(s, "k"), "secret-token"); assert(await fails(unlock(s, "other"))); });
