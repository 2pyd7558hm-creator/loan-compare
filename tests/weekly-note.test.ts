// Run: deno test --no-check tests/weekly-note.test.ts
import { assert, assertEquals } from "jsr:@std/assert@1";
import { buildNote, homesCost, homesLines, isTest, renderNote } from "../supabase/functions/weekly-note/note.ts";
import { denverDate, isTime } from "../supabase/functions/weekly-note/index.ts";
import { NOW, rows } from "./fixtures/weekly-sample.ts";

const x = buildNote(rows, NOW);
Deno.test("who's ready, strongest first; test, archived and light lookers stay out", () => assertEquals(x.ready.map((r) => r.name), ["Maya and Chris Bennett", "Priya Desai", "Luis Ortega"]));
Deno.test("tools come from the client's own tab titles", () => { assertEquals(x.tools[0].name, "Loan comparison"); assert(x.tools.some((t) => t.name === "Rent vs buy" && t.clients === 3)); });
Deno.test("unused = on 3+ opened links and nobody opened it; a test client opening it doesn't count", () => assertEquals(x.unused, [{ name: "ARM vs fixed", links: 3 }, { name: "Should I pay points?", links: 3 }]));
Deno.test("staff questions never make someone ready", () => assert(!renderNote(x).text.includes("Ready now")));
Deno.test("short looks and live presenting don't count", () => {
  const v = { ...rows.views[0], comparison_id: "05" };
  const y = buildNote({ ...rows, views: [{ ...v, seconds: 9 }, { ...v, live_seconds: v.seconds }] }, NOW); assertEquals(y.visits, 0);
});
Deno.test("same person with two files is one client", () => {
  const twin = { ...rows.clients[0], id: "01b" };
  const y = buildNote({ ...rows, clients: [...rows.clients, twin], views: [...rows.views, { ...rows.views[0], comparison_id: "01b" }] }, NOW);
  assertEquals(y.clients, x.clients); assertEquals(y.ready.length, 3);
});
Deno.test("test names", () => { assert(isTest("Hub Test client") && isTest("John Test") && isTest("Stephanie Cramm")); assert(!isTest("Ann Testerman") && !isTest("Pat Cramm")); assert(isTest("Any Name", "TMC-1006") && isTest("Any Name", "TMC-1020")); });
Deno.test("a quiet week still reads well, and names are escaped", () => {
  const q = renderNote(buildNote({ clients: [], views: [], questions: [], homes: [], versions: [], asks: [] }, NOW)); assert(q.text.includes("No clients opened"));
  const e = renderNote(buildNote({ ...rows, clients: rows.clients.map((c) => c.id === "01" ? { ...c, client_name: "<b>Max</b>" } : c) }, NOW)); assert(!e.html.includes("<b>Max</b>"));
});
Deno.test("7 AM Monday Mountain, winter and summer", () => {
  assert(isTime(new Date("2026-12-28T14:10:00Z"), "Mon 7")); assert(!isTime(new Date("2026-12-28T13:10:00Z"), "Mon 7"));
  assert(isTime(new Date("2027-07-05T13:10:00Z"), "Mon 7")); assert(!isTime(new Date("2027-07-05T14:10:00Z"), "Mon 7"));
  assertEquals(denverDate(new Date("2026-12-28T14:10:00Z")), "2026-12-28");
});
Deno.test("one or two reasons, home first; visit counts only when there's nothing else; follow-up notes stay in the file", () => {
  assertEquals(x.ready[0].why, ["sent over 3 homes to look at", "asked 1 question"]);
  const { text, html } = renderNote(x); assert(!/gift/i.test(text + html)); assert(text.indexOf("READY FOR A CALL") < text.indexOf("6 clients opened"));
  const v = rows.views[0], y = buildNote({ ...rows, questions: [], homes: [], versions: [], views: [6, 4, 2].map((d, i) => ({ ...v, visitor: i ? "b" : "a", started_at: new Date(NOW.getTime() - d * 864e5).toISOString() })) }, NOW);
  assertEquals(y.ready[0]?.why, ["opened it 3 times", "spent 21 minutes"]);
});
Deno.test("a phone that opened a practice file or two clients' links is ours, so its visits don't count", () => {
  const from = (comparison_id: string, visitor: string) => ({ ...rows.views[0], comparison_id, visitor });
  assertEquals(buildNote({ ...rows, views: [from("06", "ours"), from("01", "ours"), from("02", "both"), from("03", "both"), from("04", "client")] }, NOW).visits, 1);
});

Deno.test("Compare homes cost and use: website lookups, RentCast cost from the 1st, hellos (David 2026-12-28)", () => {
  const now = new Date("2026-12-28T14:00:00Z"), d = (days: number) => new Date(now.getTime() - days * 864e5).toISOString();
  const reads = [
    ...Array.from({ length: 40 }, (_, i) => ({ visitor: "ip:abc", kind: "address", created_at: d(10 + (i % 5)) })), // website, earlier this month
    ...Array.from({ length: 20 }, () => ({ comparison_id: "c1", visitor: null, kind: "address", created_at: d(2) })), // client links, this week
    { visitor: "ip:abc", kind: "address", created_at: d(1) }, { visitor: "ip:abc", kind: "address", created_at: d(1) }, // one website home this week
    { visitor: "ip:abc", kind: "read", created_at: d(1) }, { visitor: "ip:x", kind: "limit_addr_day", created_at: d(3) },
    { visitor: "ip:abc", kind: "address", created_at: "2026-11-29T12:00:00Z" }, // last month: not counted
  ];
  const leads = [{ created_at: d(1), summary: "Said hi on Compare homes (asked to look up 1 Elm St).", profile: { homes_browser: "b" } },
    { created_at: d(2), summary: "Compared 2 homes on the website: 1 Elm St $400,000", profile: null }, { created_at: d(2), summary: "Used the Rent vs buy calculator.", profile: null }];
  const c = homesCost({ ...rows, reads, leads }, now)!;
  assertEquals([c.monthReq, c.monthWebReq, c.weekWebHomes, c.weekWebReads, c.weekHellos, c.weekSent, c.monthLimits], [62, 42, 1, 1, 1, 1, 1]);
  assertEquals(Math.round(c.monthCost * 100), 240); // 12 over the free 50 at $0.20
  const t = homesLines(c).join(" ");
  assert(/1 home looked up by address/.test(t) && /62 of 150 RentCast lookups used \(42 from the website\)/.test(t) && /\$2\.40/.test(t) && /limit 1 time/.test(t), t);
  assert(renderNote(buildNote({ ...rows, reads, leads }, now)).text.includes("COMPARE HOMES: COST AND USE"));
  assertEquals(buildNote(rows, NOW).homesCost, null); // old callers without the rows: no section
});
