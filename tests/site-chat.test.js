// Run: node tests/site-chat.test.js [folder for screenshots]   (free: no AI; the chat function is faked; nothing live is touched)
// The corner chat on the website (site-chat.js + chat.html?find=1): stand-in website pages around our real files.
// WEBSITE_COPY=<folder> uses a copy of the website (site/) for real-looking pages; otherwise plain stand-ins.
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, ".."), SHOTS = process.argv[2] || "", SITE = process.env.WEBSITE_COPY || "";
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml" };
const W = "https://www.thatmortgagecouple.com", C = "https://compare.thatmortgagecouple.com";
const CSP = "default-src 'self'; script-src 'self' " + C + "; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self'; frame-src " + C + "; object-src 'none'; frame-ancestors 'none'";
const plain = (t) => `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0"><header style="position:sticky;top:0;z-index:20;background:#1b2a3a;color:#fff;padding:20px">${t}</header><main style="height:2600px">${t}</main><footer style="height:500px;background:#1b2a3a;color:#fff"><a href="/legal/">Legal</a></footer></body>`;
let fail = 0; const ok = (c, m) => { if (!c) fail++; console.log(c ? "ok  " : "FAIL", m); };
const AI = { kind: "customer", reply: "A HELOC is a credit line on your home. Do you own your home now?", message: "A HELOC is a credit line on your home.", question: "Do you own your home now?", quick_replies: ["Yes", "No"], recommendation: { headline: "", details: "" }, profile: { income_yearly: 120000 }, suggest_calc: "heloc_vs_cash_out", scope: "mortgage", show_form: false };
(async () => {
  const browser = await chromium.launch();
  async function open(opts) {
    const ctx = await browser.newContext(opts), page = await ctx.newPage(), calls = [], errs = []; let human = 0;
    page.on("pageerror", (e) => errs.push(e.message)); page.on("console", (m) => { if (/Content Security|Refused/.test(m.text()) && !/cloudflareinsights|elfsight/.test(m.text())) errs.push(m.text()); });
    await ctx.route("**/*", async (r) => {
      const u = new URL(r.request().url());
      if (u.origin === C) { const f = path.join(ROOT, u.pathname); return fs.existsSync(f) ? r.fulfill({ contentType: TYPES[path.extname(f)], body: fs.readFileSync(f), headers: { "access-control-allow-origin": "*" } }) : r.fulfill({ status: 404, body: "" }); }
      if (u.origin === W) {
        let f = SITE && path.join(SITE, u.pathname.endsWith("/") ? u.pathname + "index.html" : u.pathname), body = f && fs.existsSync(f) ? fs.readFileSync(f) : null;
        if (!body && !u.pathname.endsWith("/")) return r.fulfill({ status: 404, body: "" });
        if (!path.extname(u.pathname)) body = String(body || plain(u.pathname)).replace(/<div class="preview-flag">.*?<\/div>/, "").replace("</body>", `<script src="${C}/site-chat.js" defer></script></body>`);
        return r.fulfill({ contentType: TYPES[path.extname(u.pathname) || ".html"], body, headers: { "content-security-policy": CSP, "referrer-policy": "strict-origin-when-cross-origin" } });
      }
      const SB = "/tmp/sbjs/package/dist/umd/supabase.js"; // see tests/compare-homes.test.js
      if (/jsdelivr/.test(u.host) && fs.existsSync(SB)) return r.fulfill({ contentType: "application/javascript", body: fs.readFileSync(SB), headers: { "access-control-allow-origin": "*" } });
      if (/pages\.dev/.test(u.host) && SITE && fs.existsSync(path.join(SITE, u.pathname))) return r.fulfill({ contentType: TYPES[path.extname(u.pathname)], body: fs.readFileSync(path.join(SITE, u.pathname)) });
      if (/challenges\.cloudflare/.test(u.host) && ++human) return r.fulfill({ contentType: "application/javascript", body: "window.turnstile={render:function(e,o){setTimeout(function(){o.callback('t')},20);return 1},reset:function(){},remove:function(){}};setTimeout(function(){tmcTsLoaded()},0)" });
      if (/draft-reader/.test(u.pathname)) { calls.push(JSON.parse(r.request().postData() || "{}")); return r.fulfill({ contentType: "application/json", body: JSON.stringify(AI), headers: { "access-control-allow-origin": "*" } }); }
      if (/fonts\.g/.test(u.host) && SHOTS) return r.continue().catch(() => {});
      return r.abort();
    });
    return { ctx, page, calls, checks: () => human, errs, chat: page.frameLocator(".tmcsc-box iframe"), shot: async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + ".png") }); } };
  }
  const box = (p) => p.locator(".tmcsc-box"), btn = (p) => p.locator(".tmcsc-btn");
  await Promise.all([["computer", { viewport: { width: 1280, height: 800 }, deviceScaleFactor: SHOTS ? 2 : 1 }], ["phone", { viewport: { width: 390, height: 760 }, screen: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: SHOTS ? 3 : 1 }]].map(async ([name, opts]) => {
    const { ctx, page, calls, checks, errs, chat, shot } = await open(opts), phone = name === "phone";
    await page.goto(W + "/calculators/"); await page.waitForSelector(".tmcsc-peek.on"); await page.waitForTimeout(700); await shot(name + "-1-button");
    ok(await page.locator("iframe").count() === 0, `${name}: the chat isn't loaded until it's opened`);
    const pk = page.locator(".tmcsc-peek"), pb = await pk.boundingBox(), vp = page.viewportSize();
    ok(pb.x >= 0 && pb.x + pb.width <= vp.width && pb.height < 200, `${name}: first visit to the list opens a little by itself (${Math.round(pb.width)}x${Math.round(pb.height)})`);
    ok(await page.evaluate(() => document.activeElement === document.body), `${name}: and doesn't take the cursor`);
    // Closes back down by itself (a second page, so the rest carries on); stays while the mouse is on it
    const p2 = await (await browser.newContext(opts)).newPage(); await p2.setContent(`<body style="height:3000px"></body>`);
    const src = fs.readFileSync(path.join(ROOT, "site-chat.js"), "utf8").replace("document.currentScript", '{getAttribute:function(k){return k==="data-at"?"list":null},hasAttribute:function(){return true}}');
    await p2.evaluate(src); await p2.waitForSelector(".tmcsc-peek.on"); const t0 = Date.now();
    if (!phone) { await p2.hover(".tmcsc-peek .t"); await p2.waitForTimeout(11500); ok(await p2.locator(".tmcsc-peek.on").count() === 1, `${name}: stays open while the mouse is on it`); await p2.mouse.move(5, 5); }
    await p2.waitForSelector(".tmcsc-peek", { state: "detached", timeout: 13000 }); ok(phone ? Date.now() - t0 > 5800 : true, `${name}: closes back down by itself after ${Math.round((Date.now() - t0) / 1000)} s`); ok(await p2.locator(".tmcsc-btn").isVisible(), `${name}: and the button stays`); await p2.context().close();
    await page.evaluate(() => localStorage.removeItem("tmcScPeek")); await page.reload(); await page.waitForSelector(".tmcsc-peek.on");
    await pk.locator("button", { hasText: "Use my equity" }).click(); await chat.locator("a.fcard", { hasText: "HELOC" }).waitFor(); ok(true, `${name}: a choice tapped there is answered as the chat opens`);
    await chat.locator("#fOver").click(); await chat.locator(".chips button", { hasText: "I'm buying" }).waitFor(); await chat.locator("#fullX").click(); await page.waitForTimeout(200);
    await page.reload(); await page.waitForTimeout(2500); ok(await page.locator(".tmcsc-peek").count() === 0, `${name}: only the first time`);
    await page.evaluate(() => scrollTo(0, 300)); await btn(page).click(); await chat.locator(".chips button").first().waitFor(); await page.waitForTimeout(600); await shot(name + "-2-open");
    const b = await box(page).boundingBox();
    ok(phone ? b.width === 390 && b.height === 760 : b.width === 400 && b.x + b.width <= 1280 && b.y >= 0, `${name}: window size ${Math.round(b.width)}x${Math.round(b.height)}`);
    ok(await chat.locator("#send").isVisible() && await chat.locator("#leadOpen").isVisible(), `${name}: typing box and Stephanie button in view`);
    const over = await chat.locator("html").evaluate((h) => h.scrollWidth > innerWidth || [...document.querySelectorAll("#in,#leadOpen,#send,#fullX")].some((e) => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.bottom > innerHeight + 1; }));
    ok(!over, `${name}: nothing runs off the window`);
    await chat.locator("#in").fill("I want to remodel my kitchen"); await chat.locator("#send").click(); await chat.locator("a.fcard").waitFor(); await page.waitForTimeout(400); await shot(name + "-3-found");
    ok(calls.length === 0, `${name}: found with no AI call`); ok(!checks(), `${name}: and no "I'm human" check`);
    await chat.locator("a.fcard").click(); await page.waitForURL(W + "/calculators/renovation-keep-or-replace/"); ok(true, `${name}: opens in the main window, nothing typed in the address`);
    await page.waitForSelector(".tmcsc-btn"); await page.waitForTimeout(2200); ok(await page.locator(".tmcsc-peek").count() === 0, `${name}: no pop-up on a single calculator`);
    await btn(page).click(); await chat.locator("a.fcard.here").waitFor(); ok(/remodel my kitchen/.test(await chat.locator("#log").innerText()), `${name}: the conversation is still there`); ok(await chat.locator("#in").inputValue() === "", `${name}: the typing box starts empty`); await page.waitForTimeout(400); await shot(name + "-4-on-calculator");
    await chat.locator("a.fcard.here").click(); await page.waitForTimeout(200); ok(!(await box(page).isVisible()) && /renovation/.test(page.url()), `${name}: tapping the one you're on just closes the chat`);
    // Stays until Start over; a question goes to the AI; its calculator button opens in the main window with no numbers in the address
    await btn(page).click(); await chat.locator("#in").fill("what is a heloc?"); await chat.locator("#send").click(); await chat.locator("a.calcgo").waitFor();
    ok(calls.length === 1, `${name}: a real question goes to the AI once`);
    ok(await chat.locator("a.calcgo").getAttribute("href") === W + "/calculators/heloc-vs-cash-out/" && await chat.locator("a.calcgo").getAttribute("target") === "_top", `${name}: AI reply's calculator link is clean`);
    await chat.locator("#in").fill("yes"); await chat.locator("#send").click(); await page.waitForTimeout(500); ok(calls.length === 2, `${name}: an answer to the AI's question goes to the AI`);
    await chat.locator("#in").evaluate((e) => e.blur()); await page.waitForTimeout(300); await chat.locator("#fOver").click(); await page.waitForTimeout(700); await chat.locator(".chips button", { hasText: "I own a home" }).click(); await chat.locator(".chips button", { hasText: "Pay off debt" }).waitFor(); await page.waitForTimeout(300); await shot(name + "-5-choices");
    await chat.locator(".chips button", { hasText: "Pay off debt" }).click(); ok(await chat.locator("a.fcard").getAttribute("href") === W + "/calculators/debt-consolidation/", `${name}: tap answers find it too`);
    await chat.locator("#infoOpen").click(); const about = await chat.locator(".disclosure").innerText();
    ok(["2179191", "565968", "243972", "EQUAL HOUSING", "Equal Housing Lender"].every((x) => about.includes(x)) && await chat.locator(".disclosure .firm").isVisible() && await chat.locator(".disclosure .ehl svg").isVisible(), `${name}: About shows the company, NMLS numbers and Equal Housing Lender`);
    await chat.locator("#infoClose").click();
    // Keyboard: Escape closes from inside the chat and the focus goes back to the button
    await chat.locator("#in").press("Escape"); await page.waitForTimeout(150); ok(!(await box(page).isVisible()) && await btn(page).evaluate((e) => e === document.activeElement), `${name}: Escape closes, focus back on the button`);
    // Same spot on the page after closing; footer left clear; a calculator's own chat hides the button
    await page.goto(W + "/"); await page.waitForTimeout(400); if (SITE) ok(!(await btn(page).isVisible()), `${name}: home page waits until the Ask box is out of view`); await page.evaluate(() => { document.documentElement.style.scrollBehavior = "auto"; scrollTo(0, 900); }); await btn(page).click(); await chat.locator("#fullX").click(); await page.waitForTimeout(200); ok(Math.abs(await page.evaluate(() => scrollY) - 900) < 2, `${name}: page comes back to the same spot`);
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight)); await page.waitForTimeout(500); ok(!(await btn(page).isVisible()), `${name}: steps aside for the footer`);
    await page.evaluate(() => scrollTo(0, 900)); await page.waitForTimeout(500); ok(await btn(page).isVisible(), `${name}: comes back above the footer`);
    // A calculator's own chat (inside the page) and the corner button are never both there
    await page.goto(W + "/calculators/heloc-vs-cash-out/"); await page.waitForTimeout(800);
    if (!phone && await page.locator('iframe[src*="workspace.html"]').count()) {
      const f = await (await page.waitForSelector('iframe[src*="workspace.html"]')).contentFrame(); await f.waitForFunction(() => window.tmcOpenChat); await f.evaluate(() => tmcOpenChat("x")); await page.waitForTimeout(500);
      ok(!(await btn(page).isVisible()), `${name}: button steps aside for the calculator's own chat`);
      await f.evaluate(() => document.getElementById("chatClose").click()); await page.waitForTimeout(500); ok(await btn(page).isVisible(), `${name}: and comes back when that chat closes`);
    }
    await page.goto(W + "/ask/"); await page.waitForTimeout(400); ok(await btn(page).count() === 0, `${name}: no button on /ask/`);
    ok(!errs.length, `${name}: no errors ${errs.slice(0, 3).join(" | ")}`);
    await ctx.close();
  }));
  await browser.close(); console.log(fail ? fail + " failed" : "all passed"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
