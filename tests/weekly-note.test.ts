// Run: deno test --no-check tests/weekly-note.test.ts
import { assert, assertEquals } from "jsr:@std/assert@1";
import { buildNote, isTest, renderNote } from "../supabase/functions/weekly-note/note.ts";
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
Deno.test("test names", () => { assert(isTest("Hub Test client") && isTest("John Test") && isTest("Stephanie Cramm")); assert(!isTest("Ann Testerman")); });
Deno.test("a quiet week still reads well, and names are escaped", () => {
  const q = renderNote(buildNote({ clients: [], views: [], questions: [], homes: [], versions: [], asks: [] }, NOW)); assert(q.text.includes("No clients opened"));
  const e = renderNote(buildNote({ ...rows, clients: rows.clients.map((c) => c.id === "01" ? { ...c, client_name: "<b>Max</b>" } : c) }, NOW)); assert(!e.html.includes("<b>Max</b>"));
});
Deno.test("7 AM Monday Mountain, winter and summer", () => {
  assert(isTime(new Date("2026-12-28T14:10:00Z"), "Mon 7")); assert(!isTime(new Date("2026-12-28T13:10:00Z"), "Mon 7"));
  assert(isTime(new Date("2027-07-05T13:10:00Z"), "Mon 7")); assert(!isTime(new Date("2027-07-05T14:10:00Z"), "Mon 7"));
  assertEquals(denverDate(new Date("2026-12-28T14:10:00Z")), "2026-12-28");
});
