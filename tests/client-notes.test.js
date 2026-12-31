// Run: node tests/client-notes.test.js   (free: no AI, no database; made-up client)
// Staff notes (David 2026-12-31): "Notes for <client>" in the client menu. They save by themselves, dated, newest first, can be edited
// and removed, stay with their own client, and a client's link never asks for them.
const { chromium } = require("playwright");
const { fileOf, staff, serve, ok, failed } = require("./cards.test.js");
const OUT = process.env.SHOTS_DIR || "/tmp";
async function run(browser, vp, tag) {
  const { ctx, page } = await staff(browser, fileOf(["a", "b"]), vp);
  const db = [{ id: "n0", comparison_id: await page.evaluate(() => current.id), body: "Met at the open house.\nWants 3 bedrooms.", author: "dcramm@example.com", created_at: "2026-12-29T17:05:00Z", edited_by: null, edited_at: null }], log = []; let down = false, slow = 0;
  await page.route("**/rest/v1/client_notes**", async (q) => {
    const m = q.request().method(), u = new URL(q.request().url()), id = (u.searchParams.get("id") || "").slice(3), J = (x, s) => q.fulfill({ status: s || 200, contentType: "application/json", body: JSON.stringify(x) });
    if (m === "GET") { const c = u.searchParams.get("comparison_id").slice(3); return J(db.filter((n) => n.comparison_id === c).sort((a, b) => b.created_at.localeCompare(a.created_at))); }
    if (slow) await new Promise((r) => setTimeout(r, slow)); if (down) return J({ message: "offline" }, 500);
    if (m === "POST") { const b = JSON.parse(q.request().postData()); log.push(b); const n = { id: "n" + (db.length + 1), author: "scramm@example.com", created_at: new Date().toISOString(), edited_by: null, edited_at: null, ...b }; db.push(n); return J(n); }
    if (m === "PATCH") { const n = db.find((x) => x.id === id); Object.assign(n, JSON.parse(q.request().postData()), { edited_by: "scramm@example.com", edited_at: new Date().toISOString() }); return J(n); }
    db.splice(db.findIndex((x) => x.id === id), 1); return J([]);
  });
  await page.evaluate(() => { const c = current; tmcNotesFill(null); tmcNotesFill(c); }); await page.waitForFunction(() => document.querySelectorAll("#cnList li[data-id]").length === 1);
  await page.click("#waMore"); ok(/^Notes for \S+ \(1\)$/.test((await page.textContent("#waNotes")).trim()), tag + ": the menu names the client and counts the notes", await page.textContent("#waNotes"));
  await page.screenshot({ path: `${OUT}/notes-menu-${tag}.png` });
  await page.click("#waNotes"); ok(await page.isVisible("#cnNew") && await page.evaluate(() => document.activeElement.id === "cnNew"), tag + ": it opens ready to type");
  // Saves by itself, once, even when the first save is slow and she keeps typing
  slow = 1500; await page.type("#cnNew", "Called back."); await page.waitForTimeout(1500); await page.type("#cnNew", " Look again in March."); await page.waitForTimeout(4500); slow = 0;
  ok(db.length === 2 && db[1].body === "Called back. Look again in March." && log.length === 1 && Object.keys(log[0]).sort().join() === "body,comparison_id", tag + ": saved by itself as one note", db);
  await page.click("#cnAdd"); await page.waitForFunction(() => document.querySelectorAll("#cnList li[data-id]").length === 2);
  const top = await page.textContent("#cnList li"); ok(/^Stephanie/.test(top) && /March/.test(top) && await page.inputValue("#cnNew") === "", tag + ": newest first with who and when", top);
  await page.screenshot({ path: `${OUT}/notes-open-${tag}.png` });
  await page.click('#cnList li:last-child [data-cn="edit"]'); await page.fill("#cnList textarea", "Met at the open house. <b>4</b> bedrooms."); await page.click('[data-cn="done"]'); await page.waitForSelector("#cnList textarea", { state: "detached" });
  ok(db[0].body.includes("<b>4</b>") && /<b>4<\/b> bedrooms/.test(await page.textContent("#cnList li:last-child")) && /edited .* by Stephanie/.test(await page.textContent("#cnList li:last-child")), tag + ": editing keeps the date and says who changed it");
  await page.click('#cnList li:last-child [data-cn="ask"]'); ok(db.length === 2, tag + ": removing asks first"); await page.click('[data-cn="yes"]'); await page.waitForFunction(() => document.querySelectorAll("#cnList li[data-id]").length === 1); ok(db.length === 1, tag + ": then removes it");
  // A failed save says so, and leaving waits
  down = true; await page.type("#cnNew", "Do not lose me"); await page.waitForTimeout(1800); ok(/Not saved/.test(await page.textContent("#cnStatus")), tag + ": a failed save says so");
  ok(await page.evaluate(() => flushSave()) === false, tag + ": and switching clients stops to ask"); down = false; ok(await page.evaluate(() => flushSave()) === true && db.length === 2, tag + ": then saves once it can");
  ok(await page.evaluate(() => !JSON.stringify(getState()).includes("March")), tag + ": notes are never in the file the client link loads");
  await page.evaluate(() => { newComparison(); paneShow("client"); }); ok(await page.evaluate(() => document.getElementById("cnNew").disabled && !document.querySelector("#cnList li") && !document.getElementById("waNoteN").textContent), tag + ": a new client starts with none of the last one's notes");
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), tag + ": no sideways scroll"); await ctx.close();
}
(async () => {
  const browser = await chromium.launch(); await run(browser, { width: 1440, height: 1000 }, "computer"); await run(browser, { width: 390, height: 844 }, "phone");
  // A client's link
  const ctx = await browser.newContext(), page = await ctx.newPage(); let asked = 0; await serve(page);
  await page.route("**/rest/v1/**", (q) => { if (/client_notes/.test(q.request().url())) asked++; q.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(/get_shared_comparison/.test(q.request().url()) ? [{ client_name: "Jane Sample", title: "Purchase Options", data: fileOf(["a", "b"]), updated_at: "2026-12-20T00:00:00Z" }] : []) }); });
  await page.goto("https://compare.thatmortgagecouple.com/workspace.html?c=aaaaaaaa-0000-4000-8000-000000000001"); await page.waitForSelector("#optCards .oc"); await page.waitForTimeout(1500);
  await page.evaluate(() => dispatchEvent(new Event("focus"))); await page.waitForTimeout(500);
  ok(!asked && !(await page.isVisible("#notesBox")) && !(await page.isVisible("#waNotes")), "client link: no notes box, and it never asks for notes"); await browser.close();
  console.log(failed() ? failed() + " FAILED" : "all passed"); process.exit(failed() ? 1 : 0);
})();
