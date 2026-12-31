// Run: node tests/estimate-note.test.js   (free: no AI, no database; same needs as tests/compare-homes-web.test.js)
// Every website calculator says "not a rate quote" next to its figures at every step (David 2026-12-28), and never flashes the
// generic loan comparison page while it loads.
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, ".."), SITE = "https://compare.thatmortgagecouple.com/", SBJS = "/tmp/sbjs/package/dist/umd/supabase.js", OUT = process.env.SHOTS_DIR;
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".jpg": "image/jpeg" };
const TOOLS = "aff rvb cow close offers points buydown arm cash heloc debt amort equity keep invest dscr power bah refi reinvest reno".split(" ");
const NUMS = { price: 450000, owed: 250000, bal: 300000, loan: 400000, curRate: 7, mRate: 6.5, yrsLeft: 27, mYears: 27, rent: 2600, income: 108000, debts: 400, down: 60000, value: 550000, cash: 60000, curPI: 2000, mBal: 300000, extra: 200, bah: 2700, monthly: 300, costA: 3000, costB: 6000, rateA: 6.75, rateB: 6.5, points: 6000, project: 80000, cost: 6000, downPct: 10 };
let fail = 0; const ok = (c, m, x) => { if (!c) { fail++; console.log("FAIL", m, x === undefined ? "" : JSON.stringify(x).slice(0, 800)); } else console.log("ok  ", m); };

(async () => {
  const browser = await chromium.launch();
  const open = async (vp, q, o = {}) => {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: OUT ? 2 : 1, isMobile: vp.width < 600, hasTouch: vp.width < 600 }), page = await ctx.newPage(); page.setDefaultTimeout(8000);
    if (!o.kill) page.on("pageerror", (e) => { fail++; console.log("FAIL page error:", q, e.message); });
    await page.route(/fonts\.(googleapis|gstatic)\.com|challenges\.cloudflare\.com|pages\.dev/, (r) => r.abort());
    await page.route("**/cdn.jsdelivr.net/**", (r) => r.fulfill({ contentType: "application/javascript", body: fs.readFileSync(SBJS) }));
    await page.route("**/rest/v1/**", (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
    await page.route(SITE + "**", async (r) => { const p = new URL(r.request().url()).pathname, f = path.join(ROOT, p);
      if (o.kill && o.kill.test(p)) return r.abort();
      if (o.slow && o.slow.test(p)) await new Promise((z) => setTimeout(z, 2000));
      fs.existsSync(f) ? r.fulfill({ contentType: TYPES[path.extname(f)] || "text/plain", body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: "" }); });
    await page.goto(SITE + "workspace.html?" + q + "&stay=1", { waitUntil: o.slow ? "commit" : "load" }); return page;
  };
  const seen = (page) => page.evaluate(() => { const vis = (e) => e.checkVisibility({ visibilityProperty: true }), s = document.querySelector(".calc-pane:not([hidden])");
    const notes = [...document.querySelectorAll("#mainCol .est-note")].filter(vis), v = s.querySelector(".c-answer .hl .v"), vOn = v && vis(v), n = s.querySelector(".c-answer .est-note");
    const free = [...s.querySelectorAll(".highlights.rate-free")].filter(vis);
    return { notes: notes.map((e) => e.textContent), top: vis(document.querySelector(".intro .sample")), results: !!vOn,
      gap: vOn && n && vis(n) ? Math.round(n.getBoundingClientRect().top - v.getBoundingClientRect().bottom) : null, inAnswer: s.querySelectorAll(".c-answer .est-note").length,
      freeOk: free.every((h) => vOn || vis(h.nextElementSibling)), wide: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
  // A step is fine when the line is on screen with the results (in the answer card) or, before results, under the buttons
  const good = (r) => !r.top && r.freeOk && r.wide <= 0 && r.notes.every((t) => t === "Estimates · not a rate quote") && (r.results ? r.gap !== null && r.gap < 420 && r.inAnswer === 1 : r.notes.length >= 1);

  for (const [vp, w] of [[{ width: 390, height: 844 }, "phone"], [{ width: 1000, height: 900 }, "computer"]]) {
    for (const t of TOOLS) {
      const page = await open(vp, `tool=${t}&site=new&embed=1`), steps = [];
      const step = async (n) => { await page.waitForTimeout(150); const r = await seen(page); steps.push([n, r]); return r; };
      const inp = (re, val) => page.evaluate(([src, NUMS, val]) => document.querySelectorAll(".calc-pane:not([hidden]) input[data-k]").forEach((i) => { const isRate = /rate/i.test(i.dataset.k) && !(i.dataset.k in NUMS);
        if (i.value || !i.offsetParent || isRate !== (src === "rate")) return; const v = isRate ? val : NUMS[i.dataset.k]; if (v === undefined) return; i.value = v; i.dispatchEvent(new Event("input", { bubbles: true })); i.dispatchEvent(new Event("change", { bubbles: true })); }), [re, NUMS, val]);
      const tap = async (sel) => { const e = page.locator(".calc-pane:not([hidden]) " + sel + ":visible").first(); if (await e.count()) { await e.click(); return true; } };
      await step("opened"); await inp("own"); await step("own numbers typed");
      await tap(".c-see"); await step("see my results, no rate yet");
      if (!(await tap("[data-est-all]"))) await inp("rate", 6.5); await inp("rate", 6.5); await tap(".c-see");
      const r = await step("results"); ok(r.results, `${w} ${t}: results open`, r);
      if (OUT) await page.screenshot({ path: `${OUT}/${w}-${t}.png`, fullPage: true });
      await page.evaluate(() => { const i = document.querySelector('.calc-pane:not([hidden]) :is(input[type=number], input.money)[data-k]'); i.value = +i.value * 1.1; i.dispatchEvent(new Event("input", { bubbles: true })); }); await step("a number changed");
      if (t === "debt") { await page.fill('.calc-pane:not([hidden]) [data-k="rate"]', "1e9"); await step("a number that can't work"); await page.fill('.calc-pane:not([hidden]) [data-k="rate"]', "6.5"); }
      await tap(".results-head .seg button"); await step("another time picked");
      await tap(".c-more, .c-simple"); await step("other view"); await tap(".c-see"); await step("other view, results");
      const bad = steps.filter(([, x]) => !good(x)); ok(!bad.length, `${w} ${t}: the line is by the figures at all ${steps.length} steps, and gone from the top`, bad);
      await page.context().close();
    }
    // Compare homes: the line sits with the disclosures
    const page = await open(vp, "tool=homes&embed=1"); await page.waitForSelector("#chm");
    ok(!(await page.isVisible(".intro .sample")) && await page.isVisible(".disclosure .est-line"), `${w} homes: the line is in the footer, not at the top`); if (OUT) await page.screenshot({ path: `${OUT}/${w}-homes.png`, fullPage: true });
    await page.context().close();
  }
  const PHONE = { width: 390, height: 844 };
  // Places that keep the top line: the calculator opened outside the website, and the older embeds
  for (const q of ["tool=rvb&site=new", "tool=all&embed=1", "tool=aff&embed=1"]) { const page = await open(PHONE, q); ok(await page.isVisible(".intro .sample"), `${q}: keeps the line at the top`); await page.context().close(); }
  // The estimate line still prints
  { const page = await open(PHONE, "tool=cow&site=new&embed=1&price=450000"); await page.emulateMedia({ media: "print" }); ok(await page.isVisible(".intro .sample"), "printed: the line is at the top too"); await page.context().close(); }

  // Cost of waiting: a link that brings today's rate opens with results; "Estimate my rate" fills an emptied "Rate if you wait" and keeps the typed rate
  { const page = await open(PHONE, "tool=cow&site=new&embed=1&price=450000&rate=6.5"), val = (k) => page.inputValue(`#cowSec input[data-k="${k}"]`);
    ok((await val("rateLater")) === "6" && await page.isVisible("#cowHl .hl .v"), "cost of waiting: a link with today's rate shows results", await val("rateLater"));
    await page.fill('#cowSec input[data-k="rateLater"]', ""); ok(!(await page.isVisible("#cowHl")), "cost of waiting: emptied rate if you wait hides results");
    await page.click("#cowSec [data-est-all]"); ok((await val("rate")) === "6.5" && (await val("rateLater")) === "6" && await page.isVisible("#cowHl .hl .v"), "cost of waiting: Estimate my rate fills it, today's typed rate stays", [await val("rate"), await val("rateLater")]);
    await page.fill('#cowSec input[data-k="rate"]', "7"); ok((await val("rateLater")) === "6.5", "cost of waiting: and it follows today's rate again"); await page.context().close(); }

  // ARM vs fixed: after the fixed rate is estimated, the page says the ARM rate is still needed, and never fills one in
  for (const how of ["estimate", "typed"]) { const page = await open(PHONE, "tool=arm&site=new&embed=1&loan=400000"), ask = "#armSec [data-rateask]", arm = '#armSec input[data-k="armRate"]';
    ok(/skip it and we'll use an estimate/.test(await page.innerText(ask)), `arm ${how}: starts by asking for a rate or an estimate`);
    how === "typed" ? await page.fill('#armSec input[data-k="fixedRate"]', "6.5") : await page.click("#armSec [data-est-all]");
    const t = await page.innerText(ask); ok(/^Now type the ARM starting rate/.test(t) && !/use an estimate/.test(t) && !(await page.isVisible("#armSec [data-est-all]")) && (await page.inputValue(arm)) === "", `arm ${how}: then asks for the ARM rate`, t);
    if (OUT) await page.locator("#armSec").screenshot({ path: `${OUT}/arm-${how}.png` });
    await page.fill(arm, "5.875"); ok(await page.isVisible("#armHl .hl .v") && !(await page.isVisible(ask)), `arm ${how}: results open once it's typed`);
    await page.fill('#armSec input[data-k="fixedRate"]', ""); await page.fill(arm, ""); ok(await page.isVisible("#armSec [data-est-all]") && /skip it and we'll use an estimate/.test(await page.innerText(ask)), `arm ${how}: both emptied, back to the first prompt`); await page.context().close(); }

  // Loading: nothing but a quiet line until the calculator is ready
  for (const q of ["tool=rvb&site=new&embed=1", "tool=homes&embed=1", "tool=rvb&site=new"]) {
    const page = await open(PHONE, q, { slow: /\/(calcs|compare-homes)\.js/ }); await page.waitForTimeout(1300);
    const t = (await page.evaluate(() => [...document.querySelectorAll("body *")].filter((e) => e.checkVisibility({ visibilityProperty: true })).map((e) => e.id || e.className))); ok(t.length === 1 && t[0] === "toolWait", `loading ${q}: only "Loading the calculator" shows`, t);
    await page.waitForFunction(() => !document.documentElement.classList.contains("tool-loading"), null, { timeout: 9000 }); ok(await page.isVisible(q.includes("homes") ? "#chm" : ".calc-pane:not([hidden]) .c-in") && !(await page.isVisible("#toolWait")), `loading ${q}: then the calculator`); await page.context().close();
  }
  for (const [q, kill] of [["tool=rvb&site=new&embed=1", /\/calcs\.js/], ["tool=homes&embed=1", /\/compare-homes\.js/]]) { const page = await open(PHONE, q, { kill }); await page.waitForSelector("html.tool-stuck"); ok(/didn't finish loading.*931-6776/.test(await page.innerText("#toolWait")) && !(await page.isVisible(".intro h1")), `a script that can't load (${q}): a plain message with Stephanie's number`); await page.context().close(); }
  { const page = await open(PHONE, "tool=nope"); await page.waitForSelector("#vLogin:visible"); ok(true, "an unknown calculator still reaches the sign-in page"); await page.context().close(); }
  await browser.close(); console.log(fail ? `${fail} failed` : "all passed"); process.exit(fail ? 1 : 0);
})();
