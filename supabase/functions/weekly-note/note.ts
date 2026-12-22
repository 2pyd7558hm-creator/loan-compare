// The weekly client activity note ("What's working", David 2026-12-22): who looks ready for a call, which tools clients
// used, and what nobody opens. Plain rules, no AI. This file only turns rows into words, so it can be tested on its own.

export type Client = { id: string; client_name: string; client_code?: string | null; shared?: boolean; archived?: boolean; created_at?: string; data?: unknown };
export type View = { comparison_id: string; visitor?: string | null; started_at: string; seconds: number; live_seconds?: number; tabs?: Record<string, number>; actions?: Record<string, unknown> };
export type Question = { comparison_id: string; visitor?: string | null; question: string; follow_up?: string | null; created_at: string };
export type Homes = { comparison_id: string; homes: { address?: string; pinned?: boolean }[]; visitor?: string | null; sent_at?: string | null; preapprove_at?: string | null; updated_at: string };
export type Version = { comparison_id: string; version: { price?: number; downs?: unknown[]; matter?: string } | null; updated_at: string };
export type Ask = { comparison_id: string; kind: string; visitor?: string | null; asked_at: string };
export type Rows = { clients: Client[]; views: View[]; questions: Question[]; homes: Homes[]; versions: Version[]; asks: Ask[] };
export type Ready = { id: string; name: string; code: string; score: number; why: string[] };
export type Note = { from: Date; to: Date; clients: number; visits: number; minutes: number; ready: Ready[]; more: number; tools: { name: string; clients: number; minutes: number }[]; unused: { name: string; links: number }[] };

const DAY = 864e5;
export const TOOLS: Record<string, string> = {
  compare: "Loan comparison", fr: "Future Refinance", homes: "Compare homes", cow: "Cost of waiting", rvb: "Rent vs buy", aff: "Affordability", debt: "Debt consolidation",
  amort: "Extra payments", arm: "ARM vs fixed", equity: "Equity & appreciation", invest: "Investment property", cash: "Cost of paying cash", points: "Should I pay points?",
  keep: "Keep and rent, or sell?", dscr: "Will the rent cover the payment?", heloc: "HELOC or cash-out refinance?", buydown: "Temporary buydown", offers: "Compare loan offers",
  close: "Cash to close", power: "Buying power", bah: "Military housing allowance", reinvest: "Reinvest the savings",
};
const MATTER: Record<string, string> = { cost: "lowest total cost", pay: "lowest payment", cash: "least cash to close", eq: "most equity" };

// Made-up files (Hub Test client, John Test, samples), David's and Stephanie's own, and files David says aren't real clients
// (by client code: his practice file and a family one).
const PRACTICE = ["TMC-1006", "TMC-1020"];
export const isTest = (name: string, code?: string | null) => /\b(test(er|ing)?|sample|demo|example)\b|\b(david|stephanie)\b.*\bcramm\b/i.test(name || "") || PRACTICE.includes(code || "");
// A real look: 10 seconds or more, and not mostly Stephanie or David presenting live
const real = (v: View) => v.seconds >= 10 && (v.live_seconds || 0) < v.seconds * 0.7;
const n = (x: number, one: string, many = one + "s") => `${x} ${x === 1 ? one : many}`;
const street = (a?: string) => String(a || "").split(",")[0].trim();

// deno-lint-ignore no-explicit-any
const calcsOf = (c: Client): any[] => { const d = c.data as any; return d && Array.isArray(d.calcs) ? d.calcs.filter((x: any) => x && x.shared !== false) : d ? [{ kind: "compare", title: "Loan comparison", data: d }] : []; };
// The tools a client's link offers
export function offered(c: Client): Set<string> {
  const calcs = calcsOf(c), out = new Set<string>(calcs.map((x) => String(x.kind)));
  const cmp = calcs.find((x) => x.kind === "compare");
  if (cmp?.data?.frefi?.on) out.add("fr");
  return out;
}
// Seconds per tool in one visit. Visits are saved by tab title, so the client's file says which tool each title is.
export function toolSeconds(v: View, c: Client): Record<string, number> {
  const out: Record<string, number> = {}, calcs = calcsOf(c);
  for (const [title, s] of Object.entries(v.tabs || {})) {
    const hit = calcs.find((x) => String(x.title || "").slice(0, 60) === title), kind = hit ? String(hit.kind) : Object.keys(TOOLS).find((k) => TOOLS[k] === title);
    if (kind) out[kind] = (out[kind] || 0) + Number(s || 0);
  }
  const a = v.actions || {};
  if (a.frview || (Array.isArray(a.fryears) && a.fryears.length)) out.fr = Math.max(out.fr || 0, 10);
  if (a.homes) out.homes = Math.max(out.homes || 0, 10);
  return out;
}

export function buildNote(r: Rows, to: Date): Note {
  const end = to.getTime(), start = end - 7 * DAY, month = end - 30 * DAY;
  const inWeek = (t?: string | null) => !!t && Date.parse(t) >= start && Date.parse(t) < end;
  const byId = new Map(r.clients.filter((c) => !isTest(c.client_name, c.client_code)).map((c) => [c.id, c]));
  // One person can have several files with the same client code: count and show them once
  const person = (c: Client) => c.client_code || c.id;
  // Our own phones that never signed in: any device that opened a practice file, or the links of two different clients
  const opened = new Map<string, Set<string>>(), who = new Map(r.clients.map((c) => [c.id, c]));
  for (const v of r.views) { const c = who.get(v.comparison_id); if (c && v.visitor) opened.set(v.visitor, (opened.get(v.visitor) || new Set()).add(byId.has(c.id) ? person(c) : "ours")); }
  const ours = (d?: string | null) => { const o = d && opened.get(d); return !!o && (o.has("ours") || o.size > 1); };
  const views = r.views.filter((v) => byId.has(v.comparison_id) && !ours(v.visitor) && real(v) && Date.parse(v.started_at) < end);
  const week = views.filter((v) => inWeek(v.started_at));

  const people = new Map<string, Client[]>();
  for (const c of byId.values()) people.set(person(c), [...(people.get(person(c)) || []), c]);
  const ready: Ready[] = [];
  for (const files of people.values()) {
    const open = files.filter((c) => !c.archived);
    if (!open.length) continue; // funded or adverse: nobody to call about this loan
    const ids = new Set(open.map((c) => c.id)), mine = <T extends { comparison_id: string }>(xs: T[]) => xs.filter((x) => ids.has(x.comparison_id));
    const vs = mine(week), why: string[] = [], looks: string[] = []; let score = 0; // looks (visits, minutes) show only when there is nothing better to say
    const add = (pts: number, text: string, to = why) => { score += pts; to.push(text); };
    const hm = mine(r.homes).filter((h) => h.visitor !== "staff" && h.homes?.length);
    const pre = hm.find((h) => inWeek(h.preapprove_at)), sent = hm.find((h) => inWeek(h.sent_at)), cmp = hm.find((h) => inWeek(h.updated_at));
    if (pre) add(5, "asked to get pre-approved for a home");
    else if (sent) add(4, `sent over ${n(sent.homes.length, "home")} to look at`);
    else if (cmp) { const fav = street(cmp.homes.find((h) => h.pinned)?.address); add(2, `comparing ${n(cmp.homes.length, "home")}${fav ? `, favorite is ${fav}` : ""}`); }
    const tapped = (k: string) => vs.some((v) => Number(v.actions?.[k]) > 0);
    if (tapped("call") || tapped("text")) add(3, `tapped to ${tapped("call") ? "call" : "text"}`);
    const qs = mine(r.questions).filter((q) => q.visitor !== "staff" && inWeek(q.created_at)).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    if (qs.length) add(qs.some((q) => q.follow_up) ? 3 : 2, `asked ${n(qs.length, "question")}`);
    const ver = mine(r.versions).find((v) => v.version && inWeek(v.updated_at))?.version;
    if (ver && (ver.price || ver.downs?.length)) add(2, ver.price ? `tried a $${Math.round(ver.price).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")} price` : "tried a different down payment");
    else if (ver?.matter && MATTER[ver.matter]) add(1, `cares most about the ${MATTER[ver.matter]}`);
    const asks = mine(r.asks).filter((a) => a.visitor !== "staff" && inWeek(a.asked_at));
    if (asks.length) add(2, `asked for ${asks.slice(0, 2).map((a) => TOOLS[a.kind] || a.kind).join(" and ")}`);
    const secs = vs.reduce((s, v) => s + v.seconds, 0);
    if (vs.length >= 2) add(vs.length >= 3 ? 2 : 1, `opened it ${vs.length >= 3 ? `${vs.length} times` : "twice"}`, looks);
    if (secs >= 600) add(1, `spent ${Math.round(secs / 60)} minutes`, looks);
    const before = new Set(mine(views).filter((v) => Date.parse(v.started_at) < start).map((v) => v.visitor));
    const now = new Set(vs.map((v) => v.visitor).filter(Boolean));
    if (now.size && new Set([...now, ...before].filter(Boolean)).size > Math.max(1, before.size)) add(1, "opened it on a second device, maybe a partner's", looks);
    if (score < 4) continue;
    const latest = open.map((c) => ({ c, t: Math.max(0, ...vs.filter((v) => v.comparison_id === c.id).map((v) => Date.parse(v.started_at))) })).sort((a, b) => b.t - a.t)[0].c;
    ready.push({ id: latest.id, name: latest.client_name, code: latest.client_code || "", score, why: (why.length ? why : looks).slice(0, 2) });
  }
  ready.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));

  const use = (list: View[]) => {
    const m = new Map<string, { who: Set<string>; s: number }>();
    for (const v of list) { const c = byId.get(v.comparison_id)!; for (const [k, s] of Object.entries(toolSeconds(v, c))) { if (s < 10) continue; const e = m.get(k) || { who: new Set<string>(), s: 0 }; e.who.add(person(c)); e.s += s; m.set(k, e); } }
    return m;
  };
  const tools = [...use(week)].filter(([k]) => TOOLS[k]).map(([k, e]) => ({ name: TOOLS[k], clients: e.who.size, minutes: Math.round(e.s / 60) })).sort((a, b) => b.clients - a.clients || b.minutes - a.minutes);
  // Not used: on 3 or more links that clients did open in the last 30 days, and nobody opened that tool on any of them
  const recent = views.filter((v) => Date.parse(v.started_at) >= month), used = use(recent), links = new Map<string, number>();
  for (const id of new Set(recent.map((v) => v.comparison_id))) for (const k of offered(byId.get(id)!)) links.set(k, (links.get(k) || 0) + 1);
  const unused = [...links].filter(([k, c]) => TOOLS[k] && c >= 3 && !used.has(k)).map(([k, c]) => ({ name: TOOLS[k], links: c })).sort((a, b) => b.links - a.links);

  return { from: new Date(start), to: new Date(end - DAY / 2), // sent early Monday, so the week reads Monday to Sunday
    clients: new Set(week.map((v) => person(byId.get(v.comparison_id)!))).size, visits: week.length, minutes: Math.round(week.reduce((s, v) => s + v.seconds, 0) / 60),
    ready: ready.slice(0, 5), more: Math.max(0, ready.length - 5), tools: tools.slice(0, 5), unused: unused.slice(0, 5) };
}

const esc = (s: string) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const day = (d: Date) => d.toLocaleDateString("en-US", { timeZone: "America/Denver", month: "short", day: "numeric" });
export const fileLink = (id: string) => `https://compare.thatmortgagecouple.com/workspace.html?open=${encodeURIComponent(id)}`;

export function renderNote(x: Note): { subject: string; text: string; html: string } {
  const dates = `${day(x.from)} to ${day(x.to)}`;
  const subject = x.ready.length ? `${n(x.ready.length + x.more, "client")} to call this week` : x.visits ? "Your client week: no one to chase" : "Your client week: a quiet one";
  const sum = x.visits ? `${n(x.clients, "client")} opened their plan ${n(x.visits, "time")}, for ${n(x.minutes, "minute")} in all.` : "No clients opened their plans this week.";
  const why = (r: Ready) => cap(r.why.join(", ")) + ".";
  const text = [`Your client week, ${dates}`, "",
    ...(x.ready.length ? ["READY FOR A CALL", ...x.ready.flatMap((r) => [`${r.name}: ${why(r)}`, `  ${fileLink(r.id)}`]), ...(x.more ? [`And ${x.more} more.`] : []), ""] : []),
    sum, "",
    ...(x.tools.length ? ["WHAT THEY USED", ...x.tools.map((t) => `${t.name}: ${n(t.clients, "client")}`), ""] : []),
    ...(x.unused.length ? ["NOBODY OPENED, LAST 30 DAYS", ...x.unused.map((t) => `${t.name} (on ${n(t.links, "link")})`), ""] : []),
    "Your own visits and test clients are left out."].join("\n");
  const h2 = (s: string) => `<tr><td style="padding:26px 24px 8px;font:500 20px/1.3 Lora,Georgia,serif;color:#1B2A3A">${s}</td></tr>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;background:#F6F1E9"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F1E9"><tr><td align="center" style="padding:16px 10px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:14px;overflow:hidden;font:16px/1.5 'Source Sans 3','Helvetica Neue',Helvetica,sans-serif;color:#1B2A3A">
<tr><td style="background:#1B2A3A;border-bottom:3px solid #3CC0C1;padding:22px 24px"><div style="font:500 26px/1.25 Lora,Georgia,serif;color:#fff">Your client week</div><div style="color:#C9D3DC;font-size:15px;padding-top:2px">${dates}</div></td></tr>
${x.ready.length ? h2("Ready for a call") + x.ready.map((r) => `<tr><td style="padding:0 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #E6DED2"><tr><td style="padding:12px 12px 12px 0"><b>${esc(r.name)}</b><br>${esc(why(r))}</td><td align="right" valign="middle" style="white-space:nowrap"><a href="${fileLink(r.id)}" style="display:inline-block;background:#3CC0C1;color:#1B2A3A;font-weight:700;font-size:15px;text-decoration:none;padding:8px 16px;border-radius:999px">Open</a></td></tr></table></td></tr>`).join("") + (x.more ? `<tr><td style="padding:4px 24px;color:#55606A">And ${x.more} more.</td></tr>` : "") : ""}
<tr><td style="padding:24px 24px 0;font-size:14px;line-height:1.55;color:#55606A"><div style="border-top:1px solid #E6DED2;padding-top:14px">${sum}</div>
${x.tools.length ? `<div style="padding-top:10px"><b style="color:#1B2A3A">What they used:</b> ${x.tools.map((t) => `${esc(t.name)} (${t.clients})`).join(", ")}</div>` : ""}
${x.unused.length ? `<div style="padding-top:10px"><b style="color:#1B2A3A">Nobody opened in 30 days:</b> ${x.unused.map((t) => esc(t.name)).join(", ")}</div>` : ""}</td></tr>
<tr><td style="padding:10px 24px 22px;color:#55606A;font-size:14px">Your own visits and test clients are left out.</td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text, html };
}
