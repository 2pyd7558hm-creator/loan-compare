// Run: node tests/calc-files.test.js [add|link|web]   (free: no AI, no database; same needs as tests/cards.test.js)
// Calculators on a client's file (David 2026-12-31): no sample numbers, it says what's missing instead of running on blanks,
//   opens on the answer with the boxes folded, long tables behind "See the details". Website: HELOC vs cash-out asks years left.
const { chromium } = require("playwright");
const { fileOf, staff, clientLink, serve, ok, failed, OUT } = require("./cards.test.js");
const PC = { width: 1280, height: 900 }, PHONE = { width: 390, height: 844 }, only = process.argv[2];
const refi = () => fileOf(["a", "b"], { price: 450000, payoff: 285000, closing: { template: "Refinance", items: [] } });
const KINDS = "cow rvb aff debt amort arm equity invest cash points power bah reinvest offers close keep dscr heloc buydown".split(" ");
// What someone types into each blank box
const TYPE = { value: 450000, owed: 285000, curRate: 3, yrsLeft: 22, cash: 50000, rent: 2600, mBal: 285000, mRate: 3, mYears: 22, income: 120000, debts: 400, down: 45000, price: 450000, loan: 285000, bah: 2700, monthly: 300, rateA: 6.5, rateB: 6.25, rateNo: 6.5, rateYes: 6.125, cost: 4000, downPct: 10, rate: 6.75, rateLater: 6.25, fixedRate: 6.75, armRate: 6 };
const read = (page) => page.evaluate(() => { const s = document.querySelector(".calc-pane:not([hidden])"), vis = (e) => !!e && e.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true }) && !e.closest('details:not([open]) > :not(summary)'), T = (e) => e.innerText.replace(/\s+/g, " ").trim(), top = (e) => e.getBoundingClientRect().top - s.getBoundingClientRect().top, must = s.querySelector("[data-filemust]"), a = [...s.querySelectorAll(".rvb-hero, .hl")].filter(vis)[0];
  return { must: vis(must) ? T(must) : "", hl: [...s.querySelectorAll(".hl")].filter(vis).map(T), boxes: [...s.querySelectorAll(".calc-in input")].filter(vis).length, at: a ? Math.round(top(a)) : null, sum: T(s.querySelector(".in-sum") || s), need: [...s.querySelectorAll(".need-box input")].map((i) => i.dataset.k), ask: [...s.querySelectorAll("[data-rateask]")].some(vis), wide: document.documentElement.scrollWidth - innerWidth, bad: /NaN|undefined|Infinity|null/.test(s.innerText), tables: [...s.querySelectorAll("table")].filter((t) => vis(t) && !t.closest(".calc-in")).length }; });
const show = async (page, kind) => { await page.evaluate((k) => { syncActive(); file.active = file.calcs.find((c) => c.kind === k).id; showCalc(); }, kind); await page.waitForTimeout(150); };
const SAMPLES = /\b(300000|320000|600000|500000|400000|18000|22000|95000|2800|2900|3150|75000)\b/;

async function onAdd(browser, name, f, title) { // staff add every calculator and type nothing: then the client fills it in
  const s = await staff(browser, f, { width: 1440, height: 900 }, title);
  const calcs = await s.page.evaluate(([ks, fresh]) => { if (fresh) { state.price = BLANK_COMPARE.price; state.scenarios.forEach((x) => { x.sample = true; }); } ks.forEach((k) => addCalc(k, null, true)); syncActive(); return JSON.parse(JSON.stringify(file.calcs)); }, [KINDS, name === "fresh"]);
  const d = Object.fromEntries(calcs.map((c) => [c.kind, c.data])), own = [d.heloc.value, d.heloc.owed, d.heloc.curRate, d.heloc.yrsLeft, d.heloc.cash].join();
  ok(own === (name === "refi" ? "450000,285000,,," : name === "purchase" ? "450000,405000,6.875,," : ",,,,"), `${name}: HELOC starts from the file, with the rest blank (${own})`);
  ok(d.debt.debts.length === 1 && d.debt.debts[0].bal === "" && d.debt.mYears === "", `${name}: no sample debts`);
  const left = KINDS.filter((k) => k !== "reno").filter((k) => SAMPLES.test(JSON.stringify(["value", "owed", "mBal", "price", "loan", "income", "rent", "cash", "down", "curBal", "newAmt"].map((x) => d[k][x]))));
  ok(!left.length, `${name}: no sample balances, prices, rents or income anywhere`, left);
  if (name === "purchase") ok(d.close.price === 450000 && d.close.downPct === 10 && d.buydown.loan === 405000 && d.dscr.price === 450000 && d.amort.loan === 405000, "purchase: price, down payment and loan come from the file");
  await show(s.page, "heloc"); ok(/your client is asked for it too/.test((await read(s.page)).must), `${name}: staff are told the client is asked too`); await s.ctx.close();
  calcs.forEach((c) => { c.shared = true; }); const L = await clientLink(browser, { v: 2, active: calcs[0].id, calcs: name === "fresh" ? [fileOf(["a"]).calcs[0], ...calcs.slice(1)] : calcs }, name === "refi" ? PHONE : PC, title);
  for (const k of KINDS) {
    await show(L.page, k); let r = await read(L.page); const first = r;
    if (r.must) ok(!r.hl.length && !r.tables && r.boxes > 0 && !r.ask && !/share it like this/.test(r.must) && r.need.length + (k === "debt" ? 1 : 0) > 0, `${name} ${k}: asks, shows no results (${r.must})`, r);
    for (let i = 0; i < 9 && r.need.length; i++) { const x = r.need[0]; await L.page.fill(`#${k}Sec .calc-in input[data-k="${x}"]:not([data-list])`, String(TYPE[x])); r = await read(L.page); }
    if (k === "debt") { await L.page.fill('#debtSec input[data-k="bal"]', "12000"); await L.page.fill('#debtSec input[data-k="rate"][data-list]', "22"); await L.page.fill('#debtSec input[data-k="pay"]', "400"); r = await read(L.page); }
    ok((r.hl.length > 0 || r.ask) && !/To see the results/.test(r.must) && !r.bad && r.wide <= 0, `${name} ${k}: ${first.must ? "typing it in runs the numbers" : "runs from the file"}`, r);
  }
  await L.ctx.close();
}
async function onLink(browser, vp, w) { // filled in: opens on the answer, one tap opens the boxes, a cleared rate asks instead of using 0%
  const s = await staff(browser, refi(), { width: 1440, height: 900 }, "Refinance Options");
  const calcs = await s.page.evaluate(([ks, T]) => { ks.forEach((k) => addCalc(k, null, true)); syncActive(); const out = JSON.parse(JSON.stringify(file.calcs)); out.forEach((c) => { c.shared = true; if (c.kind === "compare") return; Object.keys(T).forEach((x) => { if (x in c.data && (c.data[x] === "" || c.data[x] === null)) c.data[x] = T[x]; }); if ("helocRate" in c.data) { c.data.helocRate = 8.5; c.data.coRate = 7.25; } if (c.kind === "debt") c.data.debts = [{ name: "Card", kind: "revolving", bal: 12000, rate: 22, pay: 400, payoff: true }]; }); return out; }, [KINDS, TYPE]); await s.ctx.close();
  const { ctx, page } = await clientLink(browser, { v: 2, active: calcs[0].id, calcs }, vp, "Refinance Options");
  for (const k of KINDS) {
    await show(page, k); const r = await read(page);
    ok(!r.boxes && !r.must && r.hl.length && r.at < 420 && /\$|%/.test(r.sum) && !r.bad && r.wide <= 0, `${w} ${k}: opens on the answer (${r.at}px down; ${r.sum})`, r);
    if (["heloc", "debt", "aff"].includes(k)) await page.screenshot({ path: `${OUT}/files-${w}-${k}.png` });
    if (["amort", "equity", "keep"].includes(k)) { ok(!r.tables, `${w} ${k}: the long table is folded`); await page.click(`#${k}Sec .tbl-more summary`); await page.waitForTimeout(150); const t = await read(page); ok(t.tables > 0 && t.wide <= 0, `${w} ${k}: See the details opens it`); await page.click(`#${k}Sec .tbl-more summary`);
      if (k === "amort") { await page.evaluate(() => window.dispatchEvent(new Event("beforeprint"))); ok((await read(page)).tables > 0, `${w}: it still prints`); await page.evaluate(() => window.dispatchEvent(new Event("afterprint"))); ok(!(await read(page)).tables, `${w}: and folds again`); } }
    await page.click(`#${k}Sec .in-btn`); ok((await read(page)).boxes > 0, `${w} ${k}: Change opens the boxes`);
    if (["aff", "debt", "invest", "arm", "rvb", "cow", "equity"].includes(k)) { const b = `#${k}Sec .calc-in input[data-k="${k === "arm" ? "fixedRate" : "rate"}"]:not([data-list])`; await page.fill(b, ""); const x = await read(page); ok(/rate/.test(x.must) && !x.hl.length, `${w} ${k}: a cleared rate asks, never 0%`, x); await page.fill(b, "6.75"); ok((await read(page)).hl.length > 0, `${w} ${k}: and runs again`); }
  }
  await show(page, "heloc"); await page.fill('#helocSec [data-k="owed"]', "0"); await page.fill('#helocSec [data-k="yrsLeft"]', ""); const z = await read(page); ok(!z.must.includes("To see") && z.hl.length > 0 && !z.bad, `${w}: a paid-off home doesn't need a rate or years left`, z); await ctx.close();
}
async function onWeb(browser) {
  const ctx = await browser.newContext({ viewport: PHONE, isMobile: true, hasTouch: true }), page = await ctx.newPage(); page.on("pageerror", (e) => ok(false, "page error " + e.message)); await serve(page);
  const go = async (q) => { await page.goto("https://compare.thatmortgagecouple.com/workspace.html?stay=1&site=new&" + q); await page.waitForSelector(".calc-pane:not([hidden]) .c-in"); await page.waitForTimeout(500); }, H = "#helocSec ";
  await go("tool=heloc"); for (const [k, v] of [["value", 600000], ["owed", 300000], ["curRate", 3], ["cash", 75000]]) await page.fill(H + `.c-main [data-k="${k}"]`, String(v));
  await page.click(H + ".c-see"); ok(/years left/.test(await page.textContent(H + ".c-miss")), "website HELOC: asks for the years left instead of assuming 25");
  await page.fill(H + '.c-main [data-k="yrsLeft"]', "15"); await page.click(H + ".c-see"); await page.click(H + ".est-all"); await page.waitForTimeout(200); ok((await page.textContent("#hcHl")).includes("$3,278/mo"), "website HELOC: 15 years left gives $3,278"); ok(!(await page.$(H + ".in-bar")), "website: no client-file bar");
  await go("tool=heloc&value=600000&balance=300000&currate=3&yearsleft=22&cash=75000"); ok(!(await page.evaluate(() => document.querySelector("#helocSec").classList.contains("need-main"))), "website HELOC: a link with years left still opens on the results");
  await go("tool=amort"); await page.fill('#amortSec .c-main [data-k="loan"]', "400000"); await page.click("#amortSec .c-see"); ok(!(await page.isVisible("#amortSec .tbl-more")), "website: no empty details line while it needs a rate"); await page.click("#amortSec .est-all"); await page.waitForTimeout(200);
  ok(await page.isVisible("#amortSec .tbl-more summary") && !(await page.isVisible("#amTable")), "website: the year-by-year table is folded"); await page.click("#amortSec .tbl-more summary"); await page.waitForTimeout(300); ok(await page.isVisible("#amTable") && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "website: and opens to fit a phone"); await ctx.close();
}
(async () => {
  const browser = await chromium.launch(), fresh = fileOf(["a"], { price: 450000 }); const jobs = [];
  if (!only || only === "add") jobs.push(onAdd(browser, "refi", refi(), "Refinance Options"), onAdd(browser, "purchase", fileOf(["a", "b"])));
  if (!only || only === "fresh") jobs.push(onAdd(browser, "fresh", fresh));
  if (!only || only === "link") jobs.push(onLink(browser, PHONE, "phone"), onLink(browser, PC, "computer"));
  if (!only || only === "web") jobs.push(onWeb(browser));
  await Promise.all(jobs); await browser.close(); console.log(failed() ? failed() + " failed" : "all passed"); process.exit(failed() ? 1 : 0);
})().catch((e) => { console.log("FAIL", e.message); process.exit(1); });
