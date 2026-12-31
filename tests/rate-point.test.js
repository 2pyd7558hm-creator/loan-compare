// Run: node tests/rate-point.test.js   (free: no AI, no database; needs /tmp/sbjs like tests/estimate-note.test.js)
// "Add 1 point" beside the estimated rate (David 2026-12-31): shows only for loan types with a 1-point price in rates.json,
// swaps in that rate, counts the point in the APR, and goes back to no points on a second tap or when a rate is typed.
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, ".."), SITE = "https://compare.thatmortgagecouple.com/", SBJS = "/tmp/sbjs/package/dist/umd/supabase.js", OUT = process.env.SHOTS_DIR;
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".jpg": "image/jpeg" };
let fail = 0; const ok = (c, m, x) => { if (!c) { fail++; console.log("FAIL", m, x === undefined ? "" : JSON.stringify(x).slice(0, 800)); } else console.log("ok  ", m); };
const rates = JSON.parse(fs.readFileSync(path.join(ROOT, "rates.json"))); rates.pmms = { asof: new Date().toISOString().slice(0, 10), y30: 7.25, y15: 6.59 };

(async () => {
  const browser = await chromium.launch();
  const open = async (vp, q) => {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: OUT ? 2 : 1, isMobile: vp.width < 600, hasTouch: vp.width < 600 }), page = await ctx.newPage(); page.setDefaultTimeout(8000);
    page.on("pageerror", (e) => { fail++; console.log("FAIL page error:", q, e.message); });
    await page.route(/fonts\.(googleapis|gstatic)\.com|challenges\.cloudflare\.com|pages\.dev/, (r) => r.abort());
    await page.route("**/cdn.jsdelivr.net/**", (r) => r.fulfill({ contentType: "application/javascript", body: fs.readFileSync(SBJS) }));
    await page.route("**/rest/v1/**", (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
    await page.route(SITE + "**", async (r) => { const p = new URL(r.request().url()).pathname, f = path.join(ROOT, p);
      if (p === "/rates.json") return r.fulfill({ contentType: "application/json", body: JSON.stringify(rates) });
      fs.existsSync(f) ? r.fulfill({ contentType: TYPES[path.extname(f)] || "text/plain", body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: "" }); });
    await page.goto(SITE + "workspace.html?" + q + "&stay=1", { waitUntil: "load" }); await page.waitForTimeout(400); return page;
  };
  const S = ".calc-pane:not([hidden]) ";
  const state = (page) => page.evaluate((S) => { const vis = (e) => !!e && e.checkVisibility({ visibilityProperty: true }), b = [...document.querySelectorAll(S + "[data-estpt]")].find(vis) || document.querySelector(S + "[data-estpt]");
    const ex = document.querySelector(S + ".ex-box, " + S + "[data-example]");
    return { btn: vis(b), txt: b && b.textContent, pressed: b && b.getAttribute("aria-pressed"), rate: document.querySelector(S + 'input[data-k="rate"]:not([data-list])').value,
      body: document.querySelector(".calc-pane:not([hidden])").textContent + [...document.querySelectorAll(".ex-list")].map((e) => e.textContent).join(" "), seen: document.querySelector(".calc-pane:not([hidden])").innerText }; }, S);
  const aprOf = (t) => { const m = /APR ([\d.]+)%/.exec(t); return m ? +m[1] : null; };

  for (const [vp, w] of [[{ width: 1000, height: 900 }, "computer"], [{ width: 390, height: 844 }, "phone"]]) {
    // Affordability, VA: veteran yes, $108k income
    const page = await open(vp, "tool=aff&site=new&embed=1&income=108000&debts=400&down=0&mil=1&program=va&n=1");
    await page.locator(S + '[data-seg="mil"] button[data-v="1"]').click(); await page.waitForTimeout(200);
    await page.locator(S + ".c-see:visible").first().click().catch(() => {}); await page.waitForTimeout(200);
    const pick = page.locator(S + '.aff-pick[data-prog="va"]');
    if (!(await pick.isVisible())) { await page.locator(S + ".aff-more").click(); await page.waitForTimeout(150); }
    if (await pick.count()) { await pick.click(); await page.waitForTimeout(250); }
    if (process.env.PROBE) console.log(await page.evaluate((S) => { const b = document.querySelector(S + "[data-estpt]"), r = document.querySelector(S + 'input[data-k="rate"]:not([data-list])'), e = document.querySelector(S + '[data-est="rate"]');
      return { hidden: b.hidden, inRate: r.closest("label").contains(b), rateVis: r.checkVisibility(), estVis: e && e.checkVisibility(), estHidden: e && e.hidden, labVis: b.parentElement.checkVisibility(), par: b.parentElement.outerHTML.slice(0, 300) }; }, S));
    let s = await state(page);
    if (!/7(\.0+)?$/.test(s.rate)) { await page.locator(S + '[data-est="rate"]:visible, ' + S + "[data-est-all]:visible").first().click().catch(() => {}); await page.waitForTimeout(200); s = await state(page); }
    ok(+s.rate === 7, `${w} aff VA: estimate fills 7%`, s.rate);
    ok(s.btn && s.txt === "Add 1 point", `${w} aff VA: "Add 1 point" shows beside the rate`, s);
    const apr0 = aprOf(s.seen);
    const shot = async (n) => { if (!OUT) return; await page.locator(S + "[data-estpt]:visible").first().evaluate((e) => e.closest(".hl").scrollIntoView({ block: "center" })); await page.waitForTimeout(150); await page.screenshot({ path: `${OUT}/${n}-${w}.png` }); };
    await shot("aff-va-no-points");
    await page.locator(S + "[data-estpt]:visible").first().click(); await page.waitForTimeout(250); s = await state(page);
    ok(+s.rate === 6.5 && s.txt === "No points" && s.pressed === "true", `${w} aff VA: tap swaps in 6.5% with 1 point`, s);
    ok(/with 1 point/.test(s.body) && /Plus 1 point, about \$/.test(s.body), `${w} aff VA: the page says "with 1 point" and shows the point's cost`, s.body.slice(0, 1500));
    ok(/Estimated rate 6\.5\d*% with 1 point/.test(s.body), `${w} aff VA: Example box explains the 1-point estimate`, (/Estimated rate[^.]*\./.exec(s.body) || [""])[0]);
    ok(/1 point \(1% of the loan\)/.test(s.body), `${w} aff VA: cash to close lists the point`);
    const apr1 = aprOf(s.seen); ok(apr1 && apr0 && apr1 > 6.5 + 0.1 && apr1 < apr0, `${w} aff VA: APR counts the point (above 6.5%, below the no-points APR)`, [apr0, apr1]);
    await shot("aff-va-1-point");
    await page.locator(S + "[data-estpt]:visible").first().click(); await page.waitForTimeout(250); s = await state(page);
    ok(+s.rate === 7 && s.txt === "Add 1 point", `${w} aff VA: second tap goes back to 7% with no points`, s);
    // Typing your own rate drops the point
    await page.locator(S + "[data-estpt]:visible").first().click(); await page.waitForTimeout(200);
    await page.evaluate((S) => { const i = document.querySelector(S + 'input[data-k="rate"]:not([data-list])'); i.value = "6.875"; i.dispatchEvent(new Event("input", { bubbles: true })); }, S); await page.waitForTimeout(250); s = await state(page);
    ok(!s.btn && !/Plus 1 point/.test(s.body), `${w} aff VA: a typed rate hides the button and the point`, s);
    await page.context().close();
  }
  // Conventional has no 1-point price yet: no button (amortization and affordability conventional)
  for (const q of ["tool=amort&site=new&embed=1&loan=400000", "tool=aff&site=new&embed=1&income=108000&debts=400&down=60000&mil=0&program=conv&n=1"]) {
    const page = await open({ width: 1000, height: 900 }, q);
    await page.locator(S + '[data-est="rate"]:visible, ' + S + "[data-est-all]:visible").first().click().catch(() => {}); await page.waitForTimeout(250);
    const s = await state(page); ok(+s.rate > 0 && !s.btn, `${q.split("&")[0]}: estimate fills, no 1-point button without a 1-point price`, s.rate);
    await page.context().close();
  }
  await browser.close();
  console.log(fail ? `${fail} FAILED` : "all passed"); process.exit(fail ? 1 : 0);
})();
