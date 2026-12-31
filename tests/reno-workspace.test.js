// Run: node tests/reno-workspace.test.js   (free: no AI, no database)
// The renovation calculator on a client's file (David 2026-12-31): staff add it from the calculators menu, it starts from the file's numbers,
//   it saves, and the client sees it on their link.
const { chromium } = require("playwright");
const { fileOf, staff, clientLink, ok, failed, OUT } = require("./cards.test.js");
const PC = { width: 1440, height: 900 }, PHONE = { width: 390, height: 844 }, P = "#renoSec ";
const vals = (page) => page.evaluate(() => { const c = file.calcs.find((x) => x.kind === "reno"), d = c.data; return [d.value, d.owed, d.curRate, d.yrsLeft, d.project].join(); });
const add = async (page) => { await page.click("#addTabBtn"); await page.click('#bubbles input[data-kind="reno"]'); };
const fine = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && !/NaN|undefined|Infinity/.test(document.querySelector("#renoSec").innerText));
const refiFile = (extra) => { const f = fileOf(["a"], { price: 600000, payoff: 300000, closing: { template: "Refinance", items: [] } }); if (extra) f.calcs.push(...extra); return f; };

async function onStaff(browser) {
  const { ctx, page, updates } = await staff(browser, fileOf(["a", "b"]), PC);
  await add(page); const want = await page.evaluate(() => { const d = file.calcs[0].data, s = d.scenarios[0]; return [d.price, Math.round(d.price * (1 - s.downPct / 100)), s.rate, "", ""].join(); });
  ok(await vals(page) === want, "a purchase file starts from option A's loan, with years left blank", [await vals(page), want]);
  ok(/Renovation: keep or replace/.test(await page.textContent("#calcTabs")) && /add the years left and the project cost/.test(await page.textContent("#bubbles")), "the tab has a short name, and the menu says what to do next");
  await page.click("#bubbles [data-done]"); ok(/add the years left on the mortgage and project cost/.test(await page.innerText(P + "[data-must]")), "it says what it still needs"); await page.fill(P + '[data-k="yrsLeft"]', "25"); await page.fill(P + '[data-k="project"]', "100000"); await page.waitForTimeout(500);
  { // the cash-out refinance's costs come from the refinance fee template once there's a rate (David 2026-12-31)
    const tpl = await page.evaluate(() => defaultTemplate(true, false).items.filter((i) => i.by !== "S" && i.by !== "L" && !i.prepaid).reduce((n, i) => n + i.amt, 0)), costs = () => page.$eval(P + '[data-k="coCosts"]', (e) => e.value), card = () => page.$eval("#rnHl > .hl:last-of-type .s, #rnHl > .hl:nth-last-child(2) .s", (e) => e.textContent), all = () => page.textContent("#rnHl"), $$ = "$" + tpl.toLocaleString("en-US");
    ok(tpl > 1000 && await costs() === "" && (await all()).includes(`an estimated ${$$} in closing costs`), "no new loan rate: the costs box is blank, and C still counts estimated costs", [tpl, await costs(), await card()]);
    await page.fill(P + '[data-k="coRate"]', "7.5"); ok(+(await costs()) === tpl && (await all()).includes(`about ${$$} in closing costs`), "typing the rate fills the costs from the refinance template", [tpl, await costs()]);
    await page.fill(P + '[data-k="coCosts"]', "5200"); await page.fill(P + '[data-k="coRate"]', "7.625"); ok(+(await costs()) === 5200 && /about \$5,200 in closing costs/.test(await all()), "costs staff type stay theirs");
    await page.fill(P + '[data-k="coCosts"]', ""); ok(await costs() === "" && (await all()).includes(`an estimated ${$$}`), "cleared: back to the estimate, never zero"); await page.fill(P + '[data-k="coRate"]', "");
  }
  ok((await page.$$(P + ".hl")).length === 3 && await page.isVisible("#rnHl .rn-time") && await fine(page), "it runs with estimated rates when they're skipped");
  await page.screenshot({ path: `${OUT}/reno-ws-staff.png`, fullPage: true });
  ok(/your client sees the estimate too/.test(await page.textContent("#rnHl")), "and tells staff the client sees the estimate");
  await page.fill(P + '[data-k="taxes"]', "3600"); await page.fill(P + '[data-k="insurance"]', "2400"); ok(/with taxes and insurance/.test(await page.textContent("#rnHl")), "staff can add taxes and insurance");
  await page.fill(P + '[data-k="curRate"]', "2"); await page.fill(P + '[data-k="yrsLeft"]', "30"); ok(/Check the years left/.test(await page.textContent("#rnHl")), "30 years left on an old low rate: staff are asked to check it");
  for (let i = 0; i < 20 && !updates.some((u) => u.data && u.data.calcs.some((c) => +c.data.yrsLeft === 30)); i++) await page.waitForTimeout(500); ok(updates.some((u) => u.data && u.data.calcs.some((c) => c.kind === "reno" && +c.data.project === 100000)), "it saves with the client");
  await ctx.close();
}
async function onRefi(browser) {
  let s = await staff(browser, refiFile(), PC, "Refinance Options"); await add(s.page);
  ok(await vals(s.page) === "600000,300000,,,", "a refinance file fills the value and what's owed, and never guesses their rate", await vals(s.page)); await s.ctx.close();
  s = await staff(browser, refiFile([{ id: "t2", kind: "heloc", title: "HELOC", shared: true, data: { value: 610000, owed: 280000, curRate: 2, yrsLeft: 24, cash: 50000, years: 10 } }]), PC, "Refinance Options"); await add(s.page);
  ok(await vals(s.page) === "610000,280000,2,24,", "their loan comes from the HELOC tab when it's there", await vals(s.page)); await s.ctx.close();
}
async function onLink(browser, vp, w, skip) {
  const f = fileOf(["a", "b"]); f.calcs.push({ id: "t2", kind: "reno", title: "Renovation: keep or replace", shared: true, data: { value: 600000, owed: 300000, curRate: 2, yrsLeft: 25, project: 100000, build: 6, cushion: 15, helocRate: skip ? "" : 9, fixRate: skip ? "" : 10, orig: 1.5, other: 1700, coRate: skip ? "" : 7, coCosts: 4600, years: 10 } });
  const { ctx, page } = await clientLink(browser, f, vp);
  if (w === "phone") { await page.click("#toolMenu"); await page.click('#planWays .pw:has-text("Renovation")'); } else await page.click('#calcTabs [data-t="t2"]');
  await page.waitForTimeout(800);
  ok(/Keep your 2% loan/.test(await page.textContent("#rnHl")) && await page.isVisible("#rnHl") && await fine(page), `${w}: the client's link shows it and fits${skip ? " with the rates left blank" : ""}`);
  ok(!(await page.isVisible(P + ".calc-in")) && !(await page.isVisible(P + "[data-rateask]")) && (!skip || /not a quote/.test(await page.textContent("#rnHl"))), `${w}: the boxes are tucked away and nothing asks for a rate`);
  await page.click(P + ".in-btn"); ok(await page.isVisible(P + '[data-k="helocRate"]'), `${w}: one tap opens them`);
  const pay = () => page.$eval("#rnHl .rn-time li .rn-a", (e) => +e.textContent.replace(/[^\d]/g, "")), p0 = await pay(); await page.fill(P + '[data-k="taxes"]', "3600"); await page.fill(P + '[data-k="insurance"]', "2400"); ok(Math.abs(await pay() - p0 - 500) <= 1 && await fine(page), `${w}: the client can add their taxes and insurance`);
  if (w === "computer") ok(/Your Mortgage Broker/.test(await page.textContent("body")) && !/loan officer/i.test(await page.evaluate(() => document.body.innerText)), "Stephanie is their Mortgage Broker");
  await page.screenshot({ path: `${OUT}/reno-ws-link-${w}.png`, fullPage: true }); await ctx.close();
}
async function onUntouched(browser, vp, w) { // shared before anyone typed the years left: the client sees it's needed and types it
  const f = fileOf(["a", "b"]); f.calcs.push({ id: "t2", kind: "reno", title: "Renovation: keep or replace", shared: true, data: { value: 600000, owed: 300000, curRate: 2, yrsLeft: "", project: 100000, build: 6, cushion: 15, helocRate: "", fixRate: "", orig: 1.5, other: 1700, coRate: "", coCosts: 4600, years: 10 } });
  const { ctx, page } = await clientLink(browser, f, vp);
  if (w === "phone") { await page.click("#toolMenu"); await page.click('#planWays .pw:has-text("Renovation")'); } else await page.click('#calcTabs [data-t="t2"]');
  await page.waitForTimeout(900); const box = P + '[data-k="yrsLeft"]', y = () => page.$eval(box, (e) => Math.round(e.getBoundingClientRect().top + scrollY));
  ok(/add the years left on the mortgage\./.test(await page.innerText(P + "[data-must]")) && await page.isVisible(box) && await page.$eval(box, (e) => !!e.closest(".need-box")) && !(await page.$(P + ".hl")), `${w}: a link sent without the years left asks the client for it, with the boxes open`);
  await page.screenshot({ path: `${OUT}/reno-ws-untouched-${w}.png` }); const y0 = await y(); await page.fill(box, "25"); await page.waitForTimeout(200);
  ok(/results are below/.test(await page.innerText(P + "[data-must]")) && (await page.$$(P + ".hl")).length === 3 && Math.abs(await y() - y0) < 40 && await fine(page), `${w}: typing it runs the numbers`, [y0, await y()]); await ctx.close();
}
(async () => {
  const browser = await chromium.launch();
  await Promise.all([onStaff(browser), onRefi(browser), onLink(browser, PHONE, "phone"), onLink(browser, PC, "computer"), onLink(browser, PHONE, "phone", true), onLink(browser, PC, "computer", true), onUntouched(browser, PHONE, "phone"), onUntouched(browser, PC, "computer")]);
  await browser.close(); console.log(failed() ? failed() + " failed" : "all passed"); process.exit(failed() ? 1 : 0);
})().catch((e) => { console.log("FAIL", e.message); process.exit(1); });
