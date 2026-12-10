// Run: deno test --no-check tests/ae-sync.test.ts
// Ask the AEs sends to directory-sync (X-Send-Kind ae_contacts / ae_answers), 2026-12-10. Made-up lenders only.
import { assertEquals } from "jsr:@std/assert@1";
import { cleanAeAnswers, cleanAeContacts, handle } from "../supabase/functions/directory-sync/index.ts";

const contacts = (n: number) => ({ updated: "2026-12-10", contacts: Object.fromEntries(Array.from({ length: n }, (_, i) =>
  [`Lender ${i}`, { sheet_name: `L${i}`, ae: `Pat ${i}`, email: i === 3 ? "not an email" : `pat${i}@example.com`, phone: "555-0100", source: "test", ...(i === 1 ? { check: "old address" } : {}) }])) });
async function send(body: unknown, kind: string, saved: unknown[]) {
  const bytes = new TextEncoder().encode(JSON.stringify(body));
  const sha = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))).map((x) => x.toString(16).padStart(2, "0")).join("");
  const req = new Request("http://x/", { method: "POST", body: bytes, headers: { authorization: "Bearer tok", "x-programs-sha256": sha, "x-send-kind": kind } });
  const r = await handle(req, "tok", async () => { throw new Error("programs save should not run"); }, undefined, undefined,
    async (k, rows) => { saved.push([k, rows]); return k === "ae_answers" ? rows.length - 1 : rows.length; });
  return { status: r.status, body: await r.json() };
}
Deno.test("contacts are cleaned: bad emails dropped, check note kept", () => {
  const c = cleanAeContacts(contacts(25)) as { rows: Record<string, string>[] };
  assertEquals(c.rows.length, 25);
  assertEquals(c.rows[3].email, "");
  assertEquals(c.rows[1].check_note, "old address");
  assertEquals(cleanAeContacts(contacts(5)), "only 5 lenders (need at least 20)");
  assertEquals(cleanAeContacts({}), "missing contacts object");
});
Deno.test("answers are cleaned: verdict and date defaults, empties skipped", () => {
  const c = cleanAeAnswers({ answers: [{ lender: "A", verdict: "YES", summary: "Allows it", ref: "TMC-261210-K4", date: "2026-12-10" }, { lender: "B", summary: "" }, { lender: "C", verdict: "huh", summary: "Maybe" }] }) as { rows: Record<string, string>[] };
  assertEquals(c.rows.length, 2);
  assertEquals(c.rows[0].verdict, "yes");
  assertEquals(c.rows[1].verdict, "maybe");
});
Deno.test("handle routes AE sends and never touches the programs row", async () => {
  const saved: unknown[] = [];
  const a = await send(contacts(30), "ae_contacts", saved);
  assertEquals(a.status, 200);
  assertEquals(a.body, { ok: true, kind: "ae_contacts", count: 30, with_email: 29 });
  const b = await send({ answers: [{ lender: "A", summary: "x" }, { lender: "B", summary: "y" }] }, "ae_answers", saved);
  assertEquals(b.body, { ok: true, kind: "ae_answers", received: 2, added: 1 });
  const c = await send(contacts(30), "nonsense", saved);
  assertEquals(c.status, 400);
  const d = await send(contacts(3), "ae_contacts", saved);
  assertEquals(d.status, 422);
  assertEquals(saved.length, 2);
});
