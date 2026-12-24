// Run: node tests/lead-count.test.js   (free: no AI, no database)
// The orange "N new" beside "Website chat" in the staff header (David 2026-12-24: "doesn't change once the tests were moved to Archive"):
//   it matches the "New" list on Website leads (not contacted, not archived) and follows along without a reload.
const { chromium } = require("playwright");
const { serve, ok, failed } = require("./cards.test.js");
const SITE = "https://compare.thatmortgagecouple.com/";
const id = (n) => `aaaaaaaa-0000-4000-8000-00000000000${n}`;
(async () => {
  const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }), page = await ctx.newPage();
  page.setDefaultTimeout(9000); page.on("pageerror", (e) => ok(false, "page error: " + e.message));
  const user = { id: id(9), email: "staff@example.com", aud: "authenticated", role: "authenticated" };
  const lead = (n, x) => ({ id: id(n), created_at: "2026-12-24T18:00:00Z", first_name: "Test " + n, status: "new", archived_at: null, profile: { loan_check: { rate: 7 } }, ...x });
  const db = [lead(1), lead(2, { status: null }), lead(3, { archived_at: "2026-12-24T19:00:00Z" }), lead(4, { status: "contacted" })];
  const J = (r, x) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(x) });
  await serve(page);
  await page.route("**/auth/v1/**", (r) => J(r, user)); await page.route("**/rest/v1/rpc/is_staff", (r) => J(r, true));
  await page.route("**/rest/v1/web_leads**", (r) => {
    const q = r.request(), u = new URL(q.url()).searchParams;
    if (q.method() === "PATCH") { const l = db.find((x) => "eq." + x.id === u.get("id")); Object.assign(l, JSON.parse(q.postData())); return J(r, [l]); }
    if (q.method() !== "HEAD") return J(r, db);
    // Answer the header's question the way the database would
    let hit = db; if (u.get("archived_at") === "is.null") hit = hit.filter((x) => !x.archived_at);
    if (u.get("or") === "(status.is.null,status.neq.contacted)") hit = hit.filter((x) => x.status !== "contacted");
    r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "access-control-expose-headers": "content-range", "content-range": "*/" + hit.length }, body: "" });
  });
  await page.addInitScript((user) => localStorage.setItem("sb-qrtyewmkarwtphcoqlko-auth-token", JSON.stringify({ access_token: "x.y.z", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user })), user);
  const badge = (want) => page.waitForFunction((want) => { const b = document.querySelector("#tmcTabs [data-leads]"); return b && (want ? !b.hidden && b.textContent === want : b.hidden); }, want).then(() => true, () => false);
  const tap = (act, n) => page.click(`[data-act="${act}"][data-id="${id(n)}"]`);

  await page.goto(SITE + "leads.html");
  ok(await badge("2 new"), "archived and contacted leads aren't counted");
  ok(await page.textContent('#filters [data-f="new"] .n') === "2", "the same number as the New list");
  await tap("archive", 1); ok(await badge("1 new"), "Archive takes one off right away");
  await tap("toggle", 2); ok(await badge(""), "Mark contacted takes the last one off, and the badge goes away");
  ok(await page.$eval("#tmcTabs [data-leads-dot]", (d) => d.hidden) && await page.$eval("#tmcTabs [data-leads-row]", (d) => d.hidden), "so do the phone dot and the menu number");
  await page.click('#filters [data-f="archived"]'); await tap("archive", 1); ok(await badge("1 new"), "Put back counts it again");
  db[0].archived_at = "2026-12-24T20:00:00Z"; await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  ok(await badge(""), "coming back to a browser tab left open counts again");

  db[0].archived_at = null; await page.goto(SITE + "loan-checks.html"); ok(await badge("1 new"), "Loan Estimate checks page shows the count");
  await page.evaluate((id) => archive(id, true), id(1)); ok(await badge(""), "archiving there takes it off too");
  await browser.close(); console.log(failed() ? failed() + " failed" : "all passed"); process.exit(failed() ? 1 : 0);
})();
