// Run: node tests/header-links.test.js   (free: no AI, no database)
// The staff header (David 2026-12-21: "Clients at the top isn't opening correctly"):
//   Clients always shows the client list, from any page, and every header link saves the open client before leaving.
const { chromium } = require("playwright");
const { fileOf, staff, ok, failed } = require("./cards.test.js");
const tab = (t) => `#tmcTabs .tt-work a:is(:text-is("${t}"), :has(.tt-long:text-is("${t}")))`;
const setPrice = (page, v) => page.evaluate((v) => { const p = document.getElementById("price"); p.value = v; p.dispatchEvent(new Event("input", { bubbles: true })); }, v);
const listOpen = (page) => page.waitForFunction(() => { const l = document.querySelector("#list [data-id]"); return l && l.offsetParent && typeof current !== "undefined" && !current; }).then(() => true, () => false);

async function clients(browser, w, h) {
  const { ctx, page, updates } = await staff(browser, fileOf(["a", "b"]), { width: w, height: h });
  await setPrice(page, 470000); await page.click(tab("Clients"));
  ok(await listOpen(page), `${w}: Clients shows the client list from an open client`);
  ok(updates.some((u) => u.data && u.data.calcs[0].data.price === 470000), `${w}: and saves that client first`);
  await page.keyboard.press("Escape"); await page.click(tab("Clients"));
  ok(await listOpen(page), `${w}: Clients shows the list again from the start screen`);
  await page.click("#list [data-id]"); await page.waitForFunction(() => current && current.id);
  await setPrice(page, 480000); await page.click(tab("Lender Finder")); await page.waitForURL(/lenders\.html/);
  ok(updates.some((u) => u.data && u.data.calcs[0].data.price === 480000), `${w}: leaving for Lender Finder saves first`);
  for (const p of ["Pre-Approvals", "Quick calculators"]) { await page.click(tab(p)); await page.waitForSelector(`#tmcTabs [aria-current]:has(.tt-long:text-is("${p}"))`); }
  await page.click(tab("Clients")); ok(await listOpen(page), `${w}: Clients shows the list from Quick calculators`);
  ok(!/clients=/.test(page.url()), `${w}: the address stays clean`);
  await ctx.close();
}
async function settings(browser) {
  const { ctx, page } = await staff(browser, fileOf(["a", "b"]), { width: 1440, height: 900 });
  const open = async () => { await page.click("#tmcTabs .tt-me summary"); await page.click(`#tmcTabs .tt-me a[href*="settings=1"]`); await page.waitForSelector("body.settings-on"); };
  await open(); await page.click(".brandbar .logo-a"); await page.waitForSelector("body.cl-start:not(.settings-on)"); ok(true, "the logo goes home from Settings");
  await open(); await page.click(tab("Clients")); ok(await listOpen(page), "Clients shows the list from Settings");
  await page.keyboard.press("Escape"); await page.click('#optCards [data-start="new"]'); await setPrice(page, 510000); await page.click(tab("Clients"));
  await page.waitForSelector("#leaveBox:not([hidden])"); ok(true, "a new client with no name asks before leaving");
  await page.click("#leaveGo"); ok(await listOpen(page), "then the list opens");
  await ctx.close();
}
(async () => {
  const browser = await chromium.launch();
  await Promise.all([clients(browser, 1440, 900), clients(browser, 390, 844), settings(browser)]);
  await browser.close(); console.log(failed() ? failed() + " failed" : "all passed"); process.exit(failed() ? 1 : 0);
})();
