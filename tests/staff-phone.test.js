// Run: node tests/staff-phone.test.js   (free: no AI, no database)
// The staff pages on a phone (David 2026-12-22, "Do you see the noise..."): the client list is the start screen; an open client is one bar,
//   one tool button and the answer near the top; every action is still within reach. Pre-Approvals shows each client once, with the newest Arive status.
const { chromium } = require("playwright");
const { fileOf, staff, serve, ok, failed } = require("./cards.test.js");
const VP = { width: 390, height: 844 };
const seen = (page, q) => page.evaluate((q) => { const e = document.querySelector(q); if (!e) return false; const r = e.getBoundingClientRect(); return !!(r.width && r.height) && getComputedStyle(e).visibility !== "hidden"; }, q);
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

async function client(browser) {
  const { ctx, page, updates } = await staff(browser, fileOf(["a", "b", "c", "d"]), VP);
  ok(await page.evaluate(() => document.querySelector("#answerH").getBoundingClientRect().top + scrollY) < 420 && await fits(page), "client: the answer starts on the first screen, no sideways scroll");
  ok(await page.evaluate(() => [...document.querySelectorAll("#whoName, #cName")].filter((e) => e.offsetParent).length) === 1, "client: the name shows once");
  ok(await page.evaluate(() => { const r = [...document.querySelectorAll("#optCards .oc")].map((x) => x.getBoundingClientRect()); return r.length === 4 && r.every((x) => x.left === r[0].left && x.width > 300); }), "client: four options stack, full width");
  ok(await seen(page, "#toolMenu") && !(await seen(page, "#tabWrap")) && !(await seen(page, "#jumpBar")), "client: one tool button instead of tabs and jump links");
  await page.click("#toolMenu"); await page.click('#planWays [data-pw="add"]'); await page.waitForTimeout(400); await page.click('#bubbles label:has-text("Rent vs buy")'); await page.keyboard.press("Escape"); await page.evaluate(() => addMenu(false));
  await page.click("#toolMenu"); const row = '#planWays .pw-r:has-text("Rent vs buy")';
  await page.click(`${row} [data-pw=eye]`); ok(await page.evaluate(() => file.calcs.find((c) => c.kind === "rvb").shared === false) && await seen(page, "#planWays") && /Hidden/.test(await page.textContent(row)), "tools: hide one from the client, the menu stays open");
  await page.click(`${row} .pw`); await page.waitForTimeout(300); ok(await page.evaluate(() => document.body.dataset.kind) === "rvb" && !(await seen(page, "#planWays")) && /Rent vs buy/.test(await page.textContent("#toolMenu")), "tools: tapping one opens it");
  await page.click("#toolMenu"); await page.click(`${row} [data-pw=x]`); ok(await page.evaluate(() => file.calcs.some((c) => c.kind === "rvb")) && /Remove\?/.test(await page.textContent(row)), "tools: removing asks first");
  await page.click(`${row} [data-pw=x]`); ok(await page.evaluate(() => !file.calcs.some((c) => c.kind === "rvb")), "tools: then removes it"); await page.keyboard.press("Escape");
  await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(300); await page.click("#waMore");
  for (const id of ["waFile", "waLenders", "waPre", "waPrint"]) ok(await seen(page, "#" + id), `••• menu has ${id}`);
  await page.click("#waFile"); ok(await seen(page, "#cName") && await seen(page, "#fileDet") && await seen(page, "#backBtn"), "File & notes opens as a sheet");
  await page.click("#fileDet summary"); await page.click("#notesBox > summary"); for (const q of ["#cnNew", "#cNotes", "#archBtn", "#delBtn"]) ok(await page.isVisible(q), `file sheet has ${q}`);
  await page.click("#clientHead .pop-x"); ok(!(await seen(page, "#clientHead")), "the sheet closes");
  await page.click("#whoBtn"); ok(await page.$$eval("#list [data-id]", (b) => b.filter((x) => x.offsetParent || x.getClientRects().length).length) === 2, "the name opens the client list"); await page.click("#savedPane .pop-x");
  await page.click("#quickIn"); ok(await seen(page, "#lenderBtn") && await seen(page, "#quickBtn") && await seen(page, "#aiNote"), "the note box opens up with Ask Lenders and the privacy note");
  await page.evaluate(() => scrollTo(0, 0)); await page.click("#tbShare"); ok(await seen(page, "#copyBtn") && await seen(page, "#spStop") && !(await seen(page, "#assist")), "Share opens, nothing on top of it"); await page.keyboard.press("Escape");
  await page.evaluate(() => { const p = document.getElementById("price"); p.value = 470000; p.dispatchEvent(new Event("input", { bubbles: true })); });
  await page.waitForTimeout(6500); ok(updates.length > 0, "changes still save by themselves");
  await page.evaluate(() => scrollTo(0, 0)); await page.click("#waMore"); await page.click("#waFile"); await page.click("#backBtn"); await page.waitForFunction(() => !current);
  ok(await seen(page, "#list [data-id]") && !(await seen(page, "#homeSec")) && !(await seen(page, "#optCards")) && !(await seen(page, "#hubSec")) && await seen(page, "footer.disclosure") && await fits(page), "start: just the client list and the disclosures");
  await page.click("#newBtn"); await page.click("#clientHead .pop-x"); await page.waitForTimeout(500); await page.click('#optCards [data-start="sample"]'); await page.waitForSelector("#optCards .oc");
  await page.click("#waMore"); await page.click("#waFile"); await page.click("#backBtn"); ok(await page.isVisible("#leaveBox"), "a new client with no name asks before leaving");
  await ctx.close();
}
async function approvals(browser) {
  const ctx = await browser.newContext({ viewport: VP, isMobile: true, hasTouch: true }), page = await ctx.newPage(); page.setDefaultTimeout(9000); page.on("pageerror", (e) => ok(false, "page error: " + e.message));
  await serve(page); const J = (r, x) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(x) });
  const user = { id: "00000000-0000-4000-8000-000000000001", email: "staff@example.com", aud: "authenticated", role: "authenticated" };
  const b = (id, name, loanStatus, no, at) => ({ id, comparison_id: null, no, guid: "g" + no, data: { name, loanType: "Conventional", maxPrice: 400000, maxLoan: 380000, maxLtv: 95, loanNumber: no, losGuid: "g" + no, loanStatus, needsReview: true, expiresOn: "2030-01-01", surefire: { loanStatus, receivedAt: at } } });
  await page.route("**/auth/v1/**", (r) => J(r, user)); await page.route("**/rest/v1/rpc/is_staff", (r) => J(r, true));
  await page.route("**/rest/v1/preapproval_borrowers**", (r) => J(r, [b("b1", "Jane Sample", "PREAPPROVED", "101", "2026-12-01T00:00:00Z"), b("b2", "Pat Demo", "QUALIFICATION", "102", "2026-12-10T00:00:00Z"), b("b3", "Alex Test", "PREAPPROVED", "103", "2026-12-15T00:00:00Z")]));
  await page.route("**/rest/v1/comparisons**", (r) => J(r, [{ id: "c1", arive_guid: "g101", st: "CLEAR_TO_CLOSE", label: "Clear to Close", at: "2026-12-20T00:00:00Z", no: "101" }, { id: "c3", arive_guid: "g103", st: "QUALIFICATION", label: "Qualification", at: "2026-12-02T00:00:00Z", no: "103" }]));
  await page.addInitScript((user) => localStorage.setItem("sb-qrtyewmkarwtphcoqlko-auth-token", JSON.stringify({ access_token: "x.y.z", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user })), user);
  await page.goto("https://compare.thatmortgagecouple.com/preapproval.html"); await page.waitForFunction(() => /Clear to Close/.test(document.querySelector("#list").textContent));
  const row = (n) => page.textContent(`#list button:has-text("${n}")`), body = await page.innerText("#app");
  ok(!/Pre-Approved|Confirm/.test(await row("Jane Sample")), "approvals: a loan that moved on shows its newest status and asks for nothing");
  ok(/Confirm limits/.test(await row("Pat Demo")) && /Qualification/.test(await row("Pat Demo")), "approvals: early loans still ask to confirm limits");
  ok(/Pre-Approved/.test(await row("Alex Test")), "approvals: an older status never replaces a newer one");
  ok(!/under a minute|on the left/i.test(body) && (body.match(/Pat Demo/g) || []).length === 1 && !/arrive/i.test(body), "approvals: no banner, each client once, Arive spelled right");
  await page.click("#list button:has-text('Jane Sample')"); ok(await page.isVisible("#approvalSec") && /Clear to Close/.test(await page.textContent("#chMeta")), "approvals: the client still opens, with the same status");
  await page.click("#tmcTabs .tt-me summary"); ok(await page.evaluate(() => { const b = document.querySelector("[data-signout]"), r = b.getBoundingClientRect(); return document.elementFromPoint(r.left + 20, r.top + 8) === b; }) && await page.isVisible('.tt-me a[href="leads.html"]'), "approvals: the account menu opens over the page, chat pages in it");
  ok(await page.evaluate(() => { const w = document.querySelector(".tt-work"); return w.scrollWidth <= w.clientWidth && w.children.length === 4; }), "header: all four tabs fit");
  await ctx.close();
}
async function quick(browser) {
  const { ctx, page } = await staff(browser, fileOf(["a"]), VP); await page.goto("https://compare.thatmortgagecouple.com/workspace.html?tool=all"); await page.waitForSelector("body.staff-tabs"); await page.waitForTimeout(600);
  ok(!(await seen(page, ".intro")) && await seen(page, "#toolMenu") && !(await seen(page, "#jumpBar")) && await page.evaluate(() => { const r = [...document.querySelectorAll("#highlights .hl")].map((x) => x.getBoundingClientRect()); return r.length === 4 && r[0].top === r[1].top && r[3].bottom < innerHeight; }), "quick calculators: the four answers fit on the first screen");
  await page.click("#toolMenu"); await page.click('#planWays .pw:has-text("Affordability")'); await page.waitForTimeout(300); ok(await page.evaluate(() => document.body.dataset.kind) === "aff", "quick calculators: the menu switches tools");
  await ctx.close();
  const c2 = await browser.newContext({ viewport: VP }), p2 = await c2.newPage(); await serve(p2); await p2.goto("https://compare.thatmortgagecouple.com/workspace.html?tool=all&stay=1"); await p2.waitForFunction(() => document.body.classList.contains("public")); await p2.waitForTimeout(700);
  ok(await seen(p2, ".intro") && await seen(p2, "#tabWrap") && !(await seen(p2, "#toolMenu")), "visitors' calculators are unchanged"); await c2.close();
}
(async () => {
  const browser = await chromium.launch(); await Promise.all([client(browser), approvals(browser), quick(browser)]);
  await browser.close(); console.log(failed() ? failed() + " failed" : "all passed"); process.exit(failed() ? 1 : 0);
})();
