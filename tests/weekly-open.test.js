// Run: node tests/weekly-open.test.js   (free: no AI, no database)
// "Open" in the weekly client note: workspace.html?open=<client id> lands on that client's file; a bad id just shows the list.
const { chromium } = require("playwright");
const { fileOf, staff, ok, failed } = require("./cards.test.js");
(async () => {
  const browser = await chromium.launch();
  for (const width of [390, 1280]) {
    const { ctx, page } = await staff(browser, fileOf(["a", "b"]), { width, height: 844 });
    const go = async (id) => { await page.goto("https://compare.thatmortgagecouple.com/workspace.html?open=" + id); await page.waitForSelector("#list [data-id]", { state: "attached" }); await page.waitForTimeout(800); };
    await go("aaaaaaaa-0000-4000-8000-000000000001");
    ok(await page.evaluate(() => current && current.client_name === "Jane Sample" && !!document.querySelector("#optCards .oc") && !location.search), `${width}: opens the client, and a reload won't reopen it`);
    await go("nope"); ok(await page.evaluate(() => !current), `${width}: a bad id opens nobody`);
    await ctx.close();
  }
  await browser.close(); process.exit(failed() ? 1 : 0);
})();
