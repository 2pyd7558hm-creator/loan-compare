// Run: node tests/calc-groups.test.js   (free: no AI, no database)
// The workspace's calculators are grouped like the website's calculators page (David 2026-12-30): the + menu on a client, and Quick calculators.
const { chromium } = require("playwright");
const { fileOf, staff, serve, ok, failed } = require("./cards.test.js");
const PC = { width: 1440, height: 900 }, PHONE = { width: 390, height: 844 }, URL = "https://compare.thatmortgagecouple.com/workspace.html?tool=all";
const HEADS = "Start here,Buying a home,Homeowners,Investors", fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
async function menu(browser, vp, w) {
  const { ctx, page } = await staff(browser, fileOf(["a", "b"]), vp); await page.evaluate(() => addMenu(true));
  const r = await page.evaluate(() => ({ h: [...document.querySelectorAll("#bubbles h3")].map((x) => x.textContent).join(), k: [...document.querySelectorAll("#bubbles input[data-kind]")].map((x) => x.dataset.kind), all: STAFF_KINDS.slice(), cut: [...document.querySelectorAll("#bubbles label")].some((l) => l.scrollWidth > l.clientWidth + 1) }));
  ok(r.h === HEADS && r.k.length === r.all.length && r.all.every((k) => r.k.includes(k)), `${w}: the + menu has the website's groups, every calculator once`, r); ok(!r.cut && await fits(page), `${w}: and fits`);
  await page.click('#bubbles label:has-text("HELOC or cash-out")'); ok(await page.evaluate(() => file.calcs.some((c) => c.kind === "heloc")) && await page.isVisible("#bubbles"), `${w}: a check still adds it`);
  await page.click('#bubbles label:has-text("HELOC or cash-out")'); ok(await page.evaluate(() => !file.calcs.some((c) => c.kind === "heloc")), `${w}: an uncheck still removes it`);
  await page.click("#bubbles [data-frefi]"); ok(await page.evaluate(() => !!(state.frefi && state.frefi.on)), `${w}: Future Refinance still turns on`); await ctx.close();
}
async function quick(browser, vp, w) {
  const { ctx, page } = await staff(browser, fileOf(["a"]), vp); await page.goto(URL); await page.waitForSelector("body.staff-tabs"); await page.waitForTimeout(500);
  await page.click("#toolMenu"); const r = await page.evaluate(() => ({ h: [...document.querySelectorAll("#planWays .pw-g")].map((x) => x.textContent).join(), n: document.querySelectorAll("#planWays .pw").length, all: STAFF_KINDS.length }));
  ok(r.h === HEADS && r.n === r.all && !(await page.isVisible("#tabWrap")) && await fits(page), `${w}: Quick calculators has the same groups and every calculator`, r); await page.keyboard.press("Escape");
  const bad = []; for (const k of await page.evaluate(() => STAFF_KINDS.slice())) { await page.evaluate((k) => goWay(wayTabs().findIndex((x) => x.kind === k)), k); await page.waitForTimeout(80); if (await page.evaluate((k) => document.body.dataset.kind !== k || /NaN|undefined/.test(document.querySelector("#hubSec").parentNode.innerText), k)) bad.push(k); }
  ok(!bad.length, `${w}: each one opens`, bad); await ctx.close();
}
async function visitor(browser) {
  const ctx = await browser.newContext({ viewport: PC }), p = await ctx.newPage(); await serve(p); await p.goto(URL + "&stay=1"); await p.waitForFunction(() => document.body.classList.contains("public")); await p.waitForTimeout(500);
  ok(await p.isVisible("#tabWrap") && !(await p.isVisible("#toolMenu")) && await p.evaluate(() => file.calcs.length) === 10, "visitors' page is unchanged"); await ctx.close();
}
(async () => {
  const browser = await chromium.launch();
  await Promise.all([menu(browser, PC, "computer"), menu(browser, PHONE, "phone"), menu(browser, { width: 820, height: 1100 }, "tablet"), quick(browser, PC, "computer"), quick(browser, PHONE, "phone"), visitor(browser)]);
  await browser.close(); console.log(failed() ? failed() + " failed" : "all passed"); process.exit(failed() ? 1 : 0);
})().catch((e) => { console.log("FAIL", e.message); process.exit(1); });
