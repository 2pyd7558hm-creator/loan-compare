// The scheduling window's rules, kept apart from Google, the database and email so they can be tested with stand-ins.
// Order of a booking: hold the time (the database refuses a second hold) -> check both calendars again -> create the
// appointment, which sends the invite -> mark it booked -> email. "Booked" is only ever said once Google has the appointment.

export const ZONE = "America/Denver";
export const MINUTES = 15, CLEAR = 15;
// Confirmed by David 2027-01-01: 8 AM to 8 PM every day, 2 hours' notice, and at least 15 minutes kept clear before and after anything
// on the calendar (an appointment ending at 10:20 makes 10:45 the next start). 0 = Sunday. Mountain minutes after midnight.
const DAY: [number, number] = [480, 1200];
export const RULES = { hours: { 0: DAY, 1: DAY, 2: DAY, 3: DAY, 4: DAY, 5: DAY, 6: DAY } as Record<number, [number, number]>, noticeMinutes: 120, daysAhead: 30 };
export type Rules = typeof RULES;
export type Busy = { start: string; end: string };
export type Person = { first_name: string; phone: string; email: string; topic: string };
export type Booking = Person & { id: string; request_id: string; start_at: string; end_at: string; status: "held" | "checking" | "booked" | "released" | "cancelled"; mail_status: string; lead_saved?: boolean; cancel_mail?: string; guest_mail?: string; remind_mail?: string; created_at?: string };

// What the outside world has to provide. Every call throws when it can't be sure.
export interface Google {
  busy(from: string, to: string): Promise<Busy[]>;
  insert(eventId: string, b: Booking): Promise<void>;      // resolves only when Google confirms the appointment
  exists(eventId: string): Promise<boolean>;               // true or false only when Google answers
  alert(text: string): Promise<void>;                      // tells David through the calendar, not through our email
}
export interface Store {
  hold(b: Omit<Booking, "id" | "status" | "mail_status">): Promise<Booking | null>; // null = someone has it
  set(id: string, patch: Partial<Booking>): Promise<void>;
}
export type Deps = { google: Google; store: Store; mail(b: Booking): Promise<void>; guest?(b: Booking): Promise<void>; remind?(b: Booking): Promise<void>; now(): Date; wait(ms: number): Promise<void>; rules?: Rules };
export class AccessLost extends Error {} // the calendar permission was taken away or ran out
export class Refused extends Error {} // Google said no outright, so no appointment was made

const parts = (d: Date) => {
  const o: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat("en-US", { timeZone: ZONE, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(d)) o[p.type] = p.value;
  return { y: +o.year, m: +o.month, d: +o.day, min: +o.hour * 60 + +o.minute };
};
// The real moment of a Mountain wall-clock time, right on both sides of a clock change
export function moment(y: number, m: number, d: number, min: number): Date {
  const want = Date.UTC(y, m - 1, d, 0, min);
  let t = want;
  for (let i = 0; i < 2; i++) { const p = parts(new Date(t)); t += want - Date.UTC(p.y, p.m - 1, p.d, 0, p.min); }
  return new Date(t);
}

export function openTimes(busy: Busy[], now: Date, rules: Rules = RULES): string[] {
  const taken = busy.map((b) => [Date.parse(b.start) - CLEAR * 6e4, Date.parse(b.end) + CLEAR * 6e4]);
  const first = now.getTime() + rules.noticeMinutes * 6e4, today = parts(now), out: string[] = [];
  for (let i = 0; i <= rules.daysAhead; i++) {
    const day = new Date(Date.UTC(today.y, today.m - 1, today.d + i)), h = rules.hours[day.getUTCDay()];
    if (!h) continue;
    for (let min = h[0]; min + MINUTES <= h[1]; min += MINUTES) {
      const s = moment(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), min).getTime(), e = s + MINUTES * 6e4;
      if (s >= first && !taken.some(([a, b]) => a < e && b > s)) out.push(new Date(s).toISOString());
    }
  }
  return out;
}
export const range = (now: Date, rules: Rules = RULES) => ({ from: new Date(now.getTime() - CLEAR * 6e4).toISOString(), to: new Date(now.getTime() + (rules.daysAhead + 2) * 864e5).toISOString() });

export async function list(d: Deps): Promise<string[]> {
  const now = d.now(), r = range(now, d.rules);
  return openTimes(await d.google.busy(r.from, r.to), now, d.rules);
}

// The same request always gets the same appointment id, so a repeat can't make a second one (Google allows 0-9 and a-v)
export const eventId = (bookingId: string) => "tmc" + bookingId.replace(/-/g, "").toLowerCase();

export type Result = { ok: true; start: string } | { ok: false; error: "taken" | "unavailable" | "unsure" };
export async function book(d: Deps, who: Person & { request_id: string; start: string }): Promise<Result> {
  const t = Date.parse(who.start), now = d.now();
  // Only a time we would offer: in hours, enough notice, on the grid
  if (!Number.isFinite(t) || !openTimes([], now, d.rules).includes(new Date(t).toISOString())) return { ok: false, error: "taken" };
  const start_at = new Date(t).toISOString(), end_at = new Date(t + MINUTES * 6e4).toISOString();
  const { first_name, phone, email, topic, request_id } = who;
  const b = await d.store.hold({ first_name, phone, email, topic, request_id, start_at, end_at });
  if (!b) return { ok: false, error: "taken" };
  if (b.status === "booked") return { ok: true, start: b.start_at };
  if (Date.parse(b.start_at) !== t) return { ok: false, error: "unsure" }; // this request is still settling for another time
  const id = eventId(b.id);

  if (b.status === "held") {
    try {
      const busy = await d.google.busy(new Date(t - CLEAR * 6e4).toISOString(), new Date(t + (MINUTES + CLEAR) * 6e4).toISOString());
      if (!openTimes(busy, now, d.rules).includes(start_at)) { await d.store.set(b.id, { status: "released" }); return { ok: false, error: "taken" }; }
    } catch (_) { await d.store.set(b.id, { status: "released" }); return { ok: false, error: "unavailable" }; }
    // From here an appointment may exist, so the time stays ours until Google says otherwise
    await d.store.set(b.id, { status: "checking" });
  }
  let made = false, refused = false;
  for (let i = 0; i < 3 && !made && !refused; i++) {
    if (i) await d.wait(i * 800);
    try { await d.google.insert(id, b); made = true; }
    catch (e) {
      if (e instanceof Refused) refused = true;
      else try { made = await d.google.exists(id); } catch (_) { /* still unknown: try again */ }
    }
  }
  if (refused) { await d.store.set(b.id, { status: "released" }); return { ok: false, error: "unavailable" }; }
  if (!made) return { ok: false, error: "unsure" };
  await d.store.set(b.id, { status: "booked" });
  return { ok: true, start: start_at };
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

// After the visitor has their answer: three tries, then David hears about it through the calendar
export async function sendMail(d: Deps, b: Booking, send = d.mail, field: "mail_status" | "guest_mail" = "mail_status"): Promise<"sent" | "alerted" | "failed"> {
  let out: "sent" | "alerted" | "failed" = "failed";
  for (let i = 0; i < 3 && out === "failed"; i++) {
    if (i) await d.wait(i * 2000);
    try { await send(b); out = "sent"; } catch (e) { console.error("scheduling email failed", String(e).slice(0, 200)); }
  }
  if (out === "failed") try { await d.google.alert("A scheduling email didn't send. The appointment itself is on the chats calendar."); out = "alerted"; } catch (e) { console.error("scheduling alert failed", String(e).slice(0, 200)); }
  await d.store.set(b.id, { [field]: out });
  return out;
}

// One short reminder about 2 hours before (David, 2027-01-01). Someone who books less than 4 hours ahead only just got the
// confirmation, so they aren't promised one. If it couldn't go out by an hour before, it's too late to help.
export const REMIND = { before: 120, latest: 60, bookedAhead: 240 };
export const getsReminder = (b: { start_at: string; created_at?: string }) => !!b.created_at && Date.parse(b.start_at) - Date.parse(b.created_at) >= REMIND.bookedAhead * 6e4;
