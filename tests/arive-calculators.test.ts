// Run: ARIVE_TEST=1 deno test --allow-env tests/arive-calculators.test.ts
import { handle, type Db } from "../supabase/functions/arive-calculators/index.ts";

function memDb(seed: any[] = []) {
  const rows: any[] = seed.map((r) => ({ archived: false, archived_reason: null, arive: null, arive_guid: null, shared: false, ...r }));
  let n = 2000;
  const db: Db = {
    byGuid: async (g) => structuredClone(rows.find((r) => r.arive_guid === g) ?? null),
    unlinked: async () => structuredClone(rows.filter((r) => !r.arive_guid)),
    insert: async (row) => { const r = { id: crypto.randomUUID(), client_code: "TMC-" + n++, archived: false, shared: false, updated_at: new Date().toISOString(), ...structuredClone(row) }; rows.push(r); return r; },
    update: async (id, row) => { const r = rows.find((x) => x.id === id); Object.assign(r, structuredClone(row)); return r; },
    staff: async () => [{ user_id: "u-david", display_name: "David Cramm", email: "dcramm@xperthomelending.com" }, { user_id: "u-steph", display_name: "Stephanie Cramm", email: "scramm@xperthomelending.com" }],
  };
  return { db, rows };
}
const env = { token: "t0ken-abc" };
const post = (body: unknown, token = "t0ken-abc") => new Request("http://x/", { method: "POST", headers: { "x-webhook-token": token, "content-type": "application/json" }, body: JSON.stringify(body) });
const loan = (over: any = {}) => ({
  source: "arive", ariveGuid: "guid-1", ariveLoanId: "17846787", status: "PREAPPROVED", action: "upsert",
  borrower: { firstName: "Rashell", lastName: "Yudkin" }, coBorrower: { firstName: "", lastName: "" },
  loan: { amount: 400000, price: 500000, downPayment: 100000, ltv: 80, rate: 6.25, type: "Conventional", termMonths: 360, purpose: "Purchase", monthlyHousing: 3100 },
  property: { city: "Denver", state: "CO", zip: "80202", use: "PrimaryResidence", type: "SingleFamily" },
  loanOfficerEmail: "dcramm@xperthomelending.com", ...over,
});
const eq = (a: unknown, b: unknown, m = "") => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`); };
const call = async (db: Db, body: unknown, token?: string) => { const r = await handle(post(body, token), db, env); return { status: r.status, j: await r.json() }; };

Deno.test("auth and validation", async () => {
  const { db } = memDb();
  eq((await call(db, loan(), "wrong")).status, 401);
  eq((await call(db, { ...loan(), ariveGuid: "" })).status, 400);
  eq((await handle(new Request("http://x/", { method: "GET" }), db, env)).status, 405);
});

Deno.test("creates, refreshes while untouched, keeps staff edits", async () => {
  const { db, rows } = memDb();
  let r = await call(db, loan());
  eq(r.j.result, "created"); eq(rows.length, 1);
  const row = rows[0];
  eq(row.owner, "u-david", "owner by LO email");
  eq(row.client_name, "Rashell Yudkin"); eq(row.title, "Purchase Options: 30 Yr Fixed");
  const s = row.data.calcs[0].data.scenarios[0];
  eq([s.type, s.term, s.rate, s.downPct, s.mi], ["conv", 30, 6.25, 20, 0]);
  eq(row.data.st, "CO"); eq(row.arive.loan.ltv, 80);
  // rate change, untouched: refreshed
  r = await call(db, loan({ status: "LOAN_SETUP", loan: { ...loan().loan, rate: "6.125%" } }));
  eq(r.j.result, "updated"); eq(rows[0].data.calcs[0].data.scenarios[0].rate, 6.125); eq(rows[0].arive.statusLabel, "Loan Setup");
  // staff edit the tabs and rename
  rows[0].data.calcs[0].data.scenarios[0].rate = 5.99; rows[0].client_name = "Rashell & Sam Yudkin";
  r = await call(db, loan({ status: "UNDERWRITING_SUBMITTED", loan: { ...loan().loan, rate: 6.0 } }));
  eq(r.j.kept, ["name", "tabs"]); eq(rows[0].data.calcs[0].data.scenarios[0].rate, 5.99); eq(rows[0].client_name, "Rashell & Sam Yudkin");
  eq(rows[0].arive.loan.rate, 6, "facts still update"); eq(rows[0].arive.statusLabel, "Submitted to UW");
});

Deno.test("remove archives, link stays 60 days; new upsert restores; staff archive sticks", async () => {
  const { db, rows } = memDb();
  await call(db, loan());
  rows[0].shared = true;
  let r = await call(db, loan({ status: "LOAN_FUNDED", action: "remove" }));
  eq([r.j.result, rows[0].archived, rows[0].shared, rows[0].archived_reason], ["archived", true, true, "Arive: LOAN_FUNDED"]);
  eq(Math.round((Date.parse(rows[0].link_off_at) - Date.now()) / 864e5), 60);
  const off = rows[0].link_off_at;
  r = await call(db, loan({ status: "LOAN_FUNDED", action: "remove" }));
  eq([r.j.result, rows[0].link_off_at], ["already_archived", off]);
  r = await call(db, loan({ status: "PREAPPROVED" }));
  eq([r.j.result, rows[0].archived, rows[0].shared], ["restored", false, true]);
  // closing status with action upsert still archives
  r = await call(db, loan({ status: "ADVERSE" }));
  eq(r.j.result, "archived");
  // staff archive is not undone by Arive
  rows[0].archived_reason = "Archived by staff";
  r = await call(db, loan({ status: "QUALIFICATION" }));
  eq([r.j.result, rows[0].archived, r.j.stillArchived], ["updated", true, true]);
  // remove for unknown loan
  r = await call(db, loan({ ariveGuid: "nope", action: "remove" }));
  eq([r.status, r.j.result], [200, "skipped"]);
});

Deno.test("adverse keeps the link on 60 days", async () => {
  const { db, rows } = memDb();
  await call(db, loan());
  rows[0].shared = true;
  let r = await call(db, loan({ status: "ADVERSE", action: "remove" }));
  const off = rows[0].link_off_at, days = (Date.parse(off) - Date.now()) / 864e5;
  eq([r.j.result, rows[0].archived, rows[0].shared, Math.round(days)], ["archived", true, true, 60]);
  // a repeat doesn't restart the clock
  await call(db, loan({ status: "WITHDRAWN", action: "remove" }));
  eq([rows[0].shared, rows[0].link_off_at], [true, off]);
  // back within 60 days: in the list, link never went off, no end date
  r = await call(db, loan({ status: "QUALIFICATION" }));
  eq([r.j.result, rows[0].archived, rows[0].shared, rows[0].link_off_at], ["restored", false, true, null]);
  // funded after adverse: 60 days from funding
  await call(db, loan({ status: "ADVERSE", action: "remove" }));
  rows[0].link_off_at = new Date(Date.now() + 5 * 864e5).toISOString();
  await call(db, loan({ status: "LOAN_FUNDED", action: "remove" }));
  eq([rows[0].shared, Math.round((Date.parse(rows[0].link_off_at) - Date.now()) / 864e5)], [true, 60]);
  // link was never on: stays off
  const m = memDb(); await call(m.db, loan()); await call(m.db, loan({ status: "ADVERSE", action: "remove" }));
  eq([m.rows[0].shared, m.rows[0].link_off_at], [false, null]);
});

Deno.test("steps after Funded stay funded: still archived, same 60 days", async () => {
  const { db, rows } = memDb();
  await call(db, loan());
  rows[0].shared = true;
  await call(db, loan({ status: "LOAN_FUNDED", action: "remove" }));
  const off = new Date(Date.now() + 40 * 864e5).toISOString();   // 20 days into the 60
  rows[0].link_off_at = off;
  for (const status of ["BROKER_CHECK_RECEIVED", "LOAN_FINALIZED", "COMMISSION_PAID", "LOAN_FUNDED"]) {
    const r = await call(db, loan({ status }));
    eq([r.j.result, rows[0].archived, rows[0].shared, rows[0].link_off_at], ["already_archived", true, true, off], status);
  }
  // Funded itself never arrived: the next step archives with the same 60 days
  const b = memDb();
  await call(b.db, loan());
  b.rows[0].shared = true;
  eq((await call(b.db, loan({ status: "BROKER_CHECK_RECEIVED" }))).j.result, "archived");
  eq([b.rows[0].archived, b.rows[0].shared, Math.round((Date.parse(b.rows[0].link_off_at) - Date.now()) / 864e5)], [true, true, 60]);
});

Deno.test("keeps a dated history of the loan's steps", async () => {
  const { db, rows } = memDb();
  const steps = () => rows[0].arive.history.map((x: any) => x.s);
  await call(db, loan({ status: "PREAPPROVED" }));
  await call(db, loan({ status: "LOAN_SETUP" }));
  await call(db, loan({ status: "LOAN_SETUP" }));      // the same status again isn't a new step
  await call(db, loan({ status: "" }));                 // nor is a blank one
  await call(db, loan({ status: "CLEAR_TO_CLOSE" }));
  await call(db, loan({ status: "LOAN_FUNDED" }));
  await call(db, loan({ status: "BROKER_CHECK_RECEIVED" }));
  eq(steps(), ["PREAPPROVED", "LOAN_SETUP", "CLEAR_TO_CLOSE", "LOAN_FUNDED", "BROKER_CHECK_RECEIVED"]);
  if (!rows[0].arive.history.every((x: any) => Date.parse(x.at))) throw new Error("dates");
  // a client saved before histories were kept starts from the status it had
  delete rows[0].arive.history; rows[0].arive.status = "DOCS_OUT"; rows[0].arive.receivedAt = "2026-12-01T00:00:00Z";
  await call(db, loan({ status: "DOCS_SIGNED" }));
  eq(rows[0].arive.history.map((x: any) => x.s + (x.at < "2026-12-02" ? "*" : "")), ["DOCS_OUT*", "DOCS_SIGNED"]);
});

Deno.test("links hand-made clients instead of duplicating", async () => {
  const { db, rows } = memDb([
    { id: "h1", client_name: "Jane & John Doe", client_code: "TMC-1100", title: "My title", data: { v: 2, calcs: [] }, updated_at: "2026-12-01" },
    { id: "h2", client_name: "Jane and John Doe", client_code: "TMC-1100", title: "Older", data: { v: 2, calcs: [] }, updated_at: "2026-11-01" },
  ]);
  const body = loan({ ariveGuid: "g-doe", borrower: { firstName: "Jane", lastName: "Doe" }, coBorrower: { firstName: "John", lastName: "Doe" } });
  let r = await call(db, body);
  eq([r.j.result, r.j.clientCode, rows.length], ["linked", "TMC-1100", 2]);
  eq(rows[0].arive_guid, "g-doe"); eq(rows[0].title, "My title"); eq(rows[0].arive.seed, null);
  r = await call(db, { ...body, loan: { ...body.loan, rate: 7 } });
  eq([r.j.result, rows[0].title, rows[0].data.calcs.length], ["updated", "My title", 0], "linked never changed");
  // primary-only hand-made name also links
  const m2 = memDb([{ id: "h3", client_name: "Jane Doe", client_code: "TMC-1200", title: null, data: {}, updated_at: "2026-12-01" }]);
  eq((await call(m2.db, body)).j.result, "linked");
  // by client code
  const m3 = memDb([{ id: "h4", client_name: "Someone Else", client_code: "TMC-1300", title: null, data: {}, updated_at: "2026-12-01" }]);
  eq((await call(m3.db, { ...body, clientCode: "tmc-1300" })).j.result, "linked");
  // two different people with the same name: new client, flagged
  const m4 = memDb([
    { id: "a", client_name: "Jane Doe", client_code: "TMC-1", data: {}, updated_at: "1" },
    { id: "b", client_name: "Jane Doe", client_code: "TMC-2", data: {}, updated_at: "2" }]);
  r = await call(m4.db, body);
  eq(r.j.result, "created"); eq(m4.rows[2].arive.possibleMatches, ["TMC-1", "TMC-2"]);
});

Deno.test("formats, flat Zapier keys, refi, FHA, estimate rate, default owner", async () => {
  const { db, rows } = memDb();
  const flat: any = { ariveGuid: "g2", status: "Application Intake", "borrower__firstName": "Al", "borrower__lastName": "Ray",
    "loan__amount": "$300,000", "loan__price": "450,000", "loan__ltv": "0.6667", "loan__type": "FHA", "loan__termMonths": "360",
    "loan__purpose": "Refinance", "loan__rate": "", loanOfficerEmail: "someone@else.com" };
  const r = await call(db, flat);
  eq(r.j.result, "created");
  const row = rows[0], s = row.data.calcs[0].data.scenarios[0];
  eq(row.owner, "u-steph", "default Stephanie"); eq(row.arive.loan.ltv, 66.67); eq(row.arive.status, "APPLICATION_INTAKE");
  eq([s.type, s.rate, s.downPct, s.mi, s.name], ["fha", 6.875, 33.33, 0.55, "FHA 30 Yr Fixed"]);
  eq(row.title, "Refinance Options: FHA 30 Yr Fixed");
  if (!/estimate/.test(row.notes)) throw new Error("notes should say estimate");
  // no price yet: client made without tabs
  const m = memDb(); const r2 = await call(m.db, { ariveGuid: "g3", borrower: { firstName: "B", lastName: "C" } });
  eq([r2.j.result, m.rows[0].data.calcs.length], ["created", 0]);
  // dry run writes nothing
  const m5 = memDb(); const r3 = await call(m5.db, { ...loan(), dryRun: true });
  eq([r3.j.result, m5.rows.length], ["would_create", 0]);
});
