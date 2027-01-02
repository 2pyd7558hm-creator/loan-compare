// Google Calendar with two permissions only: see busy times (never titles or guests) and manage calendars this system made.
import { AccessLost, type Booking, type Busy, type Google, Refused } from "./core.ts";

export const SCOPES = ["https://www.googleapis.com/auth/calendar.freebusy", "https://www.googleapis.com/auth/calendar.app.created"];
const API = "https://www.googleapis.com/calendar/v3", OURS = /^tmc[0-9a-f]{32}$/;
type Fetch = typeof fetch;
export type Client = { id: string; secret: string };
// Which calendars decide what's open, and who on our side is invited. The busy calendar can live in another account that shares
// "See only free/busy" with the connected one, so it's a setting.
export type Setup = { cal: string; busy: string[]; staff: string; alertTo: string };

// deno-lint-ignore no-explicit-any
export async function token(c: Client, form: Record<string, string>, f: Fetch = fetch): Promise<any> {
  const r = await f("https://oauth2.googleapis.com/token", { method: "POST", signal: AbortSignal.timeout(8000), body: new URLSearchParams({ client_id: c.id, client_secret: c.secret, ...form }) });
  const j = await r.json().catch(() => ({}));
  if (j.error === "invalid_grant") throw new AccessLost("invalid_grant");
  if (!r.ok || !j.access_token) throw new Error("token " + r.status);
  return j;
}

export const phone = (v: string) => { const d = v.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, ""); return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : v; };
// What goes on the appointment. The visitor and our side both read it. The time is written out because Google's own invite
// shows a visitor without a Google calendar whatever time zone the organizer's account has.
export function event(id: string, b: Booking, staff = "") {
  const when = new Date(b.start_at).toLocaleString("en-US", { timeZone: "America/Denver", weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
  return { id, summary: "Chat with Stephanie", description: [`${b.first_name}, ${phone(b.phone)}`, "Stephanie will call this number.", `${when} Mountain Time, 15 minutes.`, b.topic ? `About: ${b.topic}` : "", "Can't make it? Choose No on this invite, or call or text 303-931-6776."].filter(Boolean).join("\n"),
    start: { dateTime: b.start_at, timeZone: "America/Denver" }, end: { dateTime: b.end_at, timeZone: "America/Denver" },
    // The guest list is hidden, so a visitor never sees our side's address there. Our side is put down as Yes: Google's own booking
    // page is only documented to respect invites that were answered.
    attendees: [{ email: b.email }, ...(staff ? [{ email: staff, responseStatus: "accepted" }] : [])], guestsCanSeeOtherGuests: false, guestsCanInviteOthers: false, guestsCanModify: false, transparency: "opaque", // "opaque" = busy
    reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 10 }, { method: "email", minutes: 60 }] } };
}

export class Calendar implements Google {
  private access = "";
  constructor(private c: Client, private refresh: string, private s: Setup, private f: Fetch = fetch) {}
  // deno-lint-ignore no-explicit-any
  async call(method: string, path: string, body?: unknown): Promise<{ status: number; j: any }> {
    if (!this.access) this.access = (await token(this.c, { grant_type: "refresh_token", refresh_token: this.refresh }, this.f)).access_token;
    const r = await this.f(API + path, { method, signal: AbortSignal.timeout(8000), headers: { Authorization: "Bearer " + this.access, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) throw new AccessLost("401");
    return { status: r.status, j };
  }
  async busy(from: string, to: string): Promise<Busy[]> {
    const ids = [...new Set([...this.s.busy, this.s.cal])];
    if (!this.s.busy.length) throw new Error("no calendar to read busy times from");
    const { status, j } = await this.call("POST", "/freeBusy", { timeMin: from, timeMax: to, items: ids.map((id) => ({ id })) });
    if (status !== 200) throw new Error("freebusy " + status);
    // Every calendar must really have been read. A missing one or an error is never treated as "free".
    // deno-lint-ignore no-explicit-any
    const cals: any[] = Object.values(j.calendars || {});
    if (cals.length !== ids.length || cals.some((x) => x.errors?.length || !Array.isArray(x.busy))) throw new Error("freebusy incomplete");
    return cals.flatMap((x) => x.busy);
  }
  private events(tail = "") { return `/calendars/${encodeURIComponent(this.s.cal)}/events${tail}`; }
  async insert(id: string, b: Booking) {
    const { status, j } = await this.call("POST", this.events("?sendUpdates=all"), event(id, b, this.s.staff));
    if (status === 200 || status === 409) return; // 409: this very appointment is already there
    const why = String(j.error?.errors?.[0]?.reason || "");
    if (status >= 400 && status < 500 && status !== 408 && status !== 429 && !/rateLimit/i.test(why)) throw new Refused(status + " " + why);
    throw new Error("insert " + status);
  }
  async exists(id: string) {
    const { status, j } = await this.call("GET", this.events("/" + id));
    if (status === 200) return j.status !== "cancelled";
    if (status === 404) return false;
    throw new Error("get " + status);
  }
  // Asked right before a reminder goes out: is this chat still on, at this very time, with nobody's No? Throws when Google can't say.
  async stands(id: string, b: { start_at: string; end_at: string }): Promise<boolean> {
    const { status, j } = await this.call("GET", this.events("/" + id));
    if (status === 404 || status === 410) return false;
    if (status !== 200) throw new Error("get " + status);
    return j.status !== "cancelled" && j.transparency !== "transparent" && Date.parse(j.start?.dateTime) === Date.parse(b.start_at) && Date.parse(j.end?.dateTime) === Date.parse(b.end_at) &&
      !(j.attendees || []).some((a: { responseStatus?: string }) => a.responseStatus === "declined");
  }
  async alert(text: string) {
    const s = new Date(Date.now() + 15 * 6e4), e = new Date(s.getTime() + 15 * 6e4);
    const { status } = await this.call("POST", this.events("?sendUpdates=all"), { summary: "Needs a look: scheduling window", description: text, transparency: "transparent",
      start: { dateTime: s.toISOString() }, end: { dateTime: e.toISOString() }, attendees: [{ email: this.s.alertTo }] });
    if (status !== 200) throw new Error("alert " + status);
  }
  // What happened to our appointments on the calendar itself: a visitor said No, or our side moved or deleted one. Every upcoming
  // appointment of ours is listed, so a missing one is gone.
  async changes(now: Date): Promise<{ id: string; start: string; end: string; no: boolean }[]> {
    const out: { id: string; start: string; end: string; no: boolean }[] = [];
    // deno-lint-ignore no-explicit-any
    let page = "", items: any[] = [];
    for (let i = 0; i < 10; i++) {
      const { status, j } = await this.call("GET", this.events(`?singleEvents=true&maxResults=250&timeMin=${encodeURIComponent(now.toISOString())}${page ? "&pageToken=" + encodeURIComponent(page) : ""}`));
      if (status !== 200) throw new Error("events " + status);
      items = items.concat(j.items || []); page = j.nextPageToken || "";
      if (!page) break;
    }
    if (page) throw new Error("events too many");
    for (const e of items) {
      if (!OURS.test(e.id) || e.status === "cancelled" || !e.start?.dateTime) continue;
      let no = (e.attendees || []).some((a: { email?: string; responseStatus?: string; organizer?: boolean }) => !a.organizer && a.email?.toLowerCase() !== this.s.staff.toLowerCase() && a.responseStatus === "declined");
      // The appointment stays, marked Cancelled, and no longer counts as busy
      if (no && e.transparency !== "transparent") {
        const p = await this.call("PATCH", this.events("/" + e.id + "?sendUpdates=none"), { transparency: "transparent", summary: "Cancelled: " + String(e.summary || "").replace(/^Cancelled: /, "") });
        if (p.status !== 200) { no = false; console.error("couldn't mark a cancelled chat", p.status); } // tried again next time
      }
      out.push({ id: e.id, start: new Date(e.start.dateTime).toISOString(), end: new Date(e.end.dateTime).toISOString(), no });
    }
    return out;
  }
  // Uses the calendar we already made if this account can still reach it, otherwise makes one. Refuses the wrong Google account:
  // a guestless, throwaway entry tells us whose account it is without asking for another permission.
  async setUp(account: string): Promise<string | null> {
    let id = this.s.cal, made = false;
    if (!id || (await this.call("GET", `/calendars/${encodeURIComponent(id)}`)).status !== 200) {
      const { status, j } = await this.call("POST", "/calendars", { summary: "Stephanie Cramm", timeZone: "America/Denver" });
      if (status !== 200 || !j.id) throw new Error("calendar " + status);
      id = j.id; made = true;
    }
    this.s = { ...this.s, cal: id };
    const at = new Date(Date.now() + 365 * 864e5).toISOString();
    const t = await this.call("POST", this.events("?sendUpdates=none"), { summary: "Checking the connection", transparency: "transparent", start: { dateTime: at }, end: { dateTime: at } });
    if (t.status === 200) await this.call("DELETE", this.events("/" + t.j.id + "?sendUpdates=none"));
    if (t.status === 200 && account && String(t.j.creator?.email || "").toLowerCase() === account.toLowerCase()) return id;
    if (made) await this.call("DELETE", `/calendars/${encodeURIComponent(id)}`);
    if (t.status !== 200) throw new Error("check " + t.status);
    return null;
  }
}
