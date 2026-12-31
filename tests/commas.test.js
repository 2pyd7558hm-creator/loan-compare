// Run: node tests/commas.test.js   (free: no AI, no database; same needs as tests/compare-homes-web.test.js)
// Commas in dollar boxes (commas.js): what people see while typing, the cursor, and that the math still gets a plain number.
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, ".."), SITE = "https://compare.thatmortgagecouple.com/", SBJS = "/tmp/sbjs/package/dist/umd/supabase.js", OUT = process.env.SHOTS_DIR;
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".jpg": "image/jpeg" };
const TOOLS = "aff close rvb cow keep heloc equity debt amort arm buydown offers points invest dscr bah power refi reinvest cash reno".split(" ");
let fail = 0; const ok = (c, m, x) => { if (!c) { fail++; console.log("FAIL", m, x === undefined ? "" : JSON.stringify(x).slice(0, 900)); } else console.log("ok  ", m); };
(async () => {
  const browser = await chromium.launch();
  await Promise.all([{ width: 390, height: 844 }, { width: 1280, height: 900 }].map(async (vp) => {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: vp.width < 600, hasTouch: vp.width < 600 }), page = await ctx.newPage(), W = vp.width < 600 ? "phone" : "computer"; page.setDefaultTimeout(8000);
    page.on("pageerror", (e) => { fail++; console.log("FAIL page error:", e.message); });
    await page.route(/fonts\.(googleapis|gstatic)\.com|challenges\.cloudflare\.com/, (r) => r.abort());
    await page.route("**/cdn.jsdelivr.net/**", (r) => r.fulfill({ contentType: "application/javascript", body: fs.readFileSync(SBJS) }));
    await page.route("**/rest/v1/**", (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
    await page.route(SITE + "**", (r) => { const f = path.join(ROOT, new URL(r.request().url()).pathname); return fs.existsSync(f) ? r.fulfill({ contentType: TYPES[path.extname(f)] || "text/plain", body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: "" }); });
    const go = async (q) => { await page.goto(SITE + "workspace.html?" + q + "&stay=1"); await page.waitForSelector(".calc-pane:not([hidden])"); await page.waitForTimeout(150); };
    // Every calculator: each visible $ box shows commas, and a 7-figure number fits
    for (const t of TOOLS) {
      await go("tool=" + t + "&embed=1&public=1");
      const r = await page.evaluate(() => { const p = document.querySelector(".calc-pane:not([hidden])"), V = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value"), seen = (e) => V.get.call(e);
        const L = [...p.querySelectorAll(".affix.pre input")].filter((e) => e.closest(".affix").querySelector("span").textContent.trim() === "$"), name = (e) => e.dataset.k + "=" + seen(e);
        const cut = L.filter((e) => e.offsetParent && !e.disabled).filter((e) => { const w = e.value; e.value = e.dataset.list ? 250000 : 1250000; const c = e.scrollWidth > e.clientWidth + 1; e.value = w; return c; }).map(name);
        return { n: L.length, plain: L.filter((e) => /\d{4}/.test(seen(e).split(".")[0]) || !e.classList.contains("money")).map(name), code: L.filter((e) => /,/.test(e.value)).map(name), cut }; });
      ok(!r.plain.length && !r.code.length && !r.cut.length, `${W} ${t}: ${r.n} dollar boxes show commas, and big ones fit`, r);
    }
    // Typing, one key at a time
    await go("tool=reno&embed=1&public=1"); const box = page.locator('.calc-pane:not([hidden]) [data-k="value"]'), data = () => box.evaluate((e) => [e.value, e.type]), caret = () => box.evaluate((e) => e.selectionStart);
    await box.click(); await page.waitForTimeout(120); await page.keyboard.type("600000");
    ok(await box.inputValue() === "600,000", `${W}: typing 600000 shows 600,000`, await box.inputValue()); ok((await data()).join() === "600000,number", `${W}: the math still gets 600000`, await data());
    await page.keyboard.press("Home"); await page.keyboard.press("ArrowRight"); await page.keyboard.type("5"); ok(await box.inputValue() === "6,500,000" && await caret() === 3, `${W}: a digit typed in the middle keeps the cursor there`, [await box.inputValue(), await caret()]);
    await page.keyboard.press("Backspace"); ok(await box.inputValue() === "600,000", `${W}: backspace undoes it`, await box.inputValue());
    await page.keyboard.press("End"); for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowLeft"); await page.keyboard.press("Backspace"); ok(await box.inputValue() === "60,000", `${W}: backspace at a comma takes the digit before it`, await box.inputValue());
    await box.fill("$1,234,567.50abc"); ok(await box.inputValue() === "1,234,567.50" && (await data())[0] === "1234567.50", `${W}: a pasted amount works`, await box.inputValue());
    await box.fill(""); ok((await data())[0] === "", `${W}: an empty box is empty`); await box.fill("600000"); await page.keyboard.press("ArrowUp"); ok(+(await data())[0] > 600000, `${W}: the up arrow still adds`, await data());
    // Boxes that take $ or %
    await go("tool=close&embed=1&public=1"); const dn = page.locator(".calc-pane:not([hidden]) input[data-money]").first();
    if (await dn.count()) { await dn.evaluate((e) => e.scrollIntoView()); for (const [a, b] of [["20", "20"], ["20%", "20%"], ["120000", "120,000"], ["$80000", "$80,000"], ["60k", "60k"]]) { await dn.fill(a); ok(await dn.inputValue() === b, `${W}: a $ or % box shows ${a} as ${b}`, await dn.inputValue()); } } else ok(false, "no $ or % box found");
    // Too-high guard and "leave the box" fixes still run
    await go("tool=reno&embed=1&public=1"); await box.fill("5000000000"); ok(await page.locator(".guard-note").first().isVisible(), `${W}: an impossible price still gets a note`);
    if (OUT) { await go("tool=reno&embed=1&public=1"); await box.click(); await page.waitForTimeout(120); await page.keyboard.type("600000"); await page.keyboard.press("Tab"); await page.keyboard.type("385000"); await page.screenshot({ path: path.join(OUT, `commas-${W}.png`) }); }
    // The comparison's own boxes (staff and client side) and a price that fills in taxes
    await page.goto(SITE + "workspace.html"); await page.waitForTimeout(600);
    const w = await page.evaluate(() => { const V = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").get, p = document.getElementById("price"); p.value = 725000; p.dispatchEvent(new Event("input", { bubbles: true })); return [V.call(p), V.call(document.getElementById("taxes")), typeof state === "object" && state.price, p.value]; });
    ok(w[0] === "725,000" && /^\d,\d{3}$/.test(w[1]) && w[2] === 725000 && w[3] === "725000", `${W}: comparison price and taxes`, w);
    await ctx.close();
  }));
  await browser.close(); console.log(fail ? fail + " FAILED" : "All good"); process.exit(fail ? 1 : 0);
})();
