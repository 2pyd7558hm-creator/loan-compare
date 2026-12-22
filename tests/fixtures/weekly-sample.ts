// Made-up clients only, for the weekly note's tests and sample picture.
import type { Rows } from "../../supabase/functions/weekly-note/note.ts";
export const NOW = new Date("2026-12-21T14:00:00Z");
const at = (days: number) => new Date(NOW.getTime() - days * 864e5).toISOString();
const T: Record<string, string> = { compare: "Loan comparison", rvb: "Renting vs buying", amort: "Paying your loan off faster", cow: "What waiting to buy could cost", arm: "Adjustable rate vs fixed rate", equity: "The wealth a home can build", points: "Should I pay points, or keep the cash?" };
const file = (id: string, client_name: string, kinds: string[], more = {}) => ({ id, client_name, client_code: "TMC-9" + id, shared: true, archived: false, data: { v: 2, calcs: kinds.map((kind) => ({ id: kind, kind, title: T[kind], shared: true, data: {} })) }, ...more });
const view = (comparison_id: string, d: number, seconds: number, tabs: Record<string, number>, actions = {}, visitor = "phone-" + comparison_id) => ({ comparison_id, visitor, started_at: at(d), seconds, live_seconds: 0, tabs: Object.fromEntries(Object.entries(tabs).map(([k, s]) => [T[k], s])), actions });
export const rows: Rows = {
  clients: [
    file("01", "Maya and Chris Bennett", ["compare", "rvb", "amort", "arm", "points"]),
    file("02", "Priya Desai", ["compare", "amort", "cow", "arm", "points"]),
    file("03", "Luis Ortega", ["compare", "rvb", "equity", "arm"]),
    file("04", "Hannah Whitfield", ["compare", "amort", "points"]),
    file("05", "Sam Okafor", ["compare", "rvb", "cow"]),
    file("06", "Hub Test client", ["compare", "arm"]),
    file("07", "Dana Kessler", ["compare", "amort"], { archived: true }),
  ],
  views: [
    view("01", 6, 420, { compare: 200, rvb: 150, amort: 70 }), view("01", 3, 380, { compare: 180, amort: 200 }, { homes: 1 }), view("01", 1, 300, { compare: 300 }, { homes: 1 }, "laptop-01"),
    view("02", 5, 260, { compare: 120, amort: 140 }), view("02", 2, 350, { amort: 250, cow: 100 }, { call: 1 }),
    view("03", 4, 240, { compare: 140, rvb: 100 }, { homes: 1 }), view("03", 2, 200, { compare: 100, equity: 100 }),
    view("04", 5, 90, { compare: 50, amort: 40 }), view("05", 3, 75, { compare: 40, rvb: 35 }),
    view("06", 1, 900, { arm: 900 }, { call: 3 }), view("07", 2, 120, { compare: 120 }, { call: 1 }),
  ],
  questions: [
    { comparison_id: "01", visitor: "x", question: "Can my parents help with the down payment?", follow_up: "They have gift money coming from parents.", created_at: at(3) },
    { comparison_id: "02", visitor: "x", question: "What if I pay $300 extra a month?", follow_up: "", created_at: at(2) },
    { comparison_id: "04", visitor: "staff", question: "test", follow_up: "Ready now", created_at: at(2) },
  ],
  homes: [
    { comparison_id: "01", homes: [{ address: "12 Example Ln, Parker" }, { address: "40 Sample Ct, Parker", pinned: true }, { address: "7 Placeholder Dr" }], visitor: "x", sent_at: at(1), updated_at: at(1) },
    { comparison_id: "03", homes: [{ address: "88 Example Way, Aurora", pinned: true }, { address: "5 Sample St" }], visitor: "x", updated_at: at(2) },
  ],
  versions: [{ comparison_id: "03", version: { price: 465000, downs: [] }, updated_at: at(2) }],
  asks: [],
};
