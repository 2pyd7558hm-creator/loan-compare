// Run: node tests/site-ask.test.js [folder for screenshots]   (free: no AI; nothing live is touched)
// The website's own Ask buttons hand their question to the corner chat (window.tmcSiteChatAsk in site-chat.js): sent once, never twice, after the human check.
const { chromium } = require("playwright"), fs = require("fs"), path = require("path"), ROOT = path.join(__dirname, ".."), SHOTS = process.argv[2] || "";
const C = "https://compare.thatmortgagecouple.com", W = "https://www.thatmortgagecouple.com";
let fail = 0; const ok = (c, m) => { if (!c) fail++; console.log(c ? "ok  " : "FAIL", m); };
const AI = { kind: "customer", reply: "Yes, often. Do you own your home now?", message: "Yes, often.", question: "Do you own your home now?", quick_replies: ["Yes", "No"], recommendation: { headline: "", details: "" }, profile: {}, scope: "mortgage", show_form: false };
(async () => {
  const b = await chromium.launch();
  await Promise.all([["phone", { viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true }], ["computer", { viewport: { width: 1280, height: 800 } }]].map(async ([n, o]) => {
    const ctx = await b.newContext({ ...o, screen: o.viewport }), page = await ctx.newPage(), calls = [], errs = []; let pass = false, human = 0;
    page.on("pageerror", (e) => errs.push(e.message));
    await ctx.route("**/*", (r) => { const u = new URL(r.request().url());
      if (u.pathname === "/ask/") return r.fulfill({ contentType: "text/html", body: `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body><iframe id="chat" style="width:100%;height:600px;border:0" src="${C}/chat.html?embed=1&site=new&full=1&send=1&q=${encodeURIComponent("Can I get CHFA or metroDPA down payment help?")}"></iframe><script src="${C}/chat-fullscreen.js" defer></script>` });
      if (u.origin === W) return r.fulfill({ contentType: "text/html", body: `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="height:3000px"><script src="${C}/site-chat.js"></script>` });
      if (u.origin === C) { const f = path.join(ROOT, u.pathname); return fs.existsSync(f) ? r.fulfill({ contentType: /\.js$/.test(f) ? "application/javascript" : "text/html", body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: "" }); }
      if (/jsdelivr/.test(u.host) && fs.existsSync("/tmp/sbjs/package/dist/umd/supabase.js")) return r.fulfill({ contentType: "application/javascript", body: fs.readFileSync("/tmp/sbjs/package/dist/umd/supabase.js") });
      // The human check passes only when the test says so
      if (/challenges\.cloudflare/.test(u.host) && ++human) return r.fulfill({ contentType: "application/javascript", body: "window.turnstile={render:function(e,o){var t=setInterval(function(){if(window.PASS){clearInterval(t);o.callback('t')}},50);return 1},reset:function(){},remove:function(){}};setTimeout(function(){tmcTsLoaded()},0)" });
      if (/draft-reader/.test(u.pathname)) { calls.push(JSON.parse(r.request().postData())); return setTimeout(() => r.fulfill({ contentType: "application/json", body: JSON.stringify(AI), headers: { "access-control-allow-origin": "*" } }), 500); }
      return r.abort(); });
    const f = page.frameLocator(".tmcsc-box iframe"), ask = (q) => page.evaluate((x) => window.tmcSiteChatAsk(x), q), said = () => f.locator(".msg.u").allInnerTexts(), wait = (ms) => page.waitForTimeout(ms);
    const shot = async (k) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `site-ask-${n}-${k}.png`) }); };
    await page.goto(W + "/"); await page.waitForSelector(".tmcsc-btn", { state: "attached" });
    await ask("Can I get CHFA or metroDPA down payment help?"); await ask("Can I get CHFA or metroDPA down payment help?"); await f.locator(".rec b").waitFor(); await wait(300); await ask("Can I get CHFA or metroDPA down payment help?"); await wait(4500); await shot(1);
    ok((await said()).length === 1 && await f.locator(".rec").count() === 1 && !calls.length && !human, `${n}: a question with a ready-made answer, pressed three times, is answered once, with no AI`);
    ok(!/quick answer/i.test(await f.locator("#log").innerText()), `${n}: no "Quick answer" label (David 2027-01-01)`);
    const top = await f.locator(".rec").evaluate((e) => e.getBoundingClientRect().top - document.querySelector("#log").getBoundingClientRect().top); ok(top >= -1 && top < 90, `${n}: a long answer starts at its first line (${Math.round(top)}px)`);
    const Q = "Can I rent out my basement and call me at 303-555-0188 or a@b.co"; await ask(Q); await ask(Q); await wait(1500);
    ok(human === 1 && !calls.length, `${n}: a question for the AI waits for the human check`); await ask(Q); await f.locator("html").evaluate(() => { window.PASS = true; }); await f.locator(".chips button", { hasText: "Yes" }).waitFor(); await ask(Q); await wait(1200); await shot(2);
    ok(calls.length === 1 && (await said()).length === 2, `${n}: pressed four times, sent once (${calls.length})`); ok(!/303|a@b/.test(JSON.stringify(calls)) && !/303|a@b/.test((await said()).join()), `${n}: phone and email taken out`);
    await ask("Do you help with boats?"); await wait(1800); ok(calls.length === 2, `${n}: a new question joins the same chat`);
    await page.goto(W + "/heloc-loans/"); await page.waitForSelector(".tmcsc-btn", { state: "attached" }); await ask(Q); await wait(2000);
    ok(calls.length === 2 && /basement/.test(await f.locator("#in").inputValue()), `${n}: asked earlier, next page: waits in the typing box instead of sending again`);
    await f.locator("#in").fill(""); await ask("Do you help with boats?"); await wait(1200); ok(calls.length === 2 && await f.locator("#in").inputValue() === "", `${n}: the latest one again: its answer is still there, nothing sent`);
    await f.locator("#fullX").click(); await wait(300); await ask(""); await wait(400); ok(await page.locator(".tmcsc-box").isVisible() && calls.length === 2, `${n}: an Ask button without a question just opens the chat`);
    // The Ask us page, opened from a link that carries a question
    await page.goto(W + "/ask/?q=x"); const g = page.frameLocator("#chat"); await g.locator(".rec b").waitFor(); await wait(4500); await shot(3);
    const t2 = await g.locator(".rec").evaluate((e) => e.getBoundingClientRect().top - document.querySelector("#log").getBoundingClientRect().top); ok(t2 >= -1 && t2 < 160 && await g.locator("#leadOpen").isVisible(), `${n}: /ask/ with a question: a long answer starts at its first line (${Math.round(t2)}px), Stephanie's button in view`);
    ok(!errs.length, `${n}: no errors ${errs.join("|").slice(0, 200)}`); await ctx.close();
  })).catch((e) => { fail++; console.log("FAIL", e.message.slice(0, 400)); });
  await b.close(); console.log(fail ? fail + " failed" : "all passed"); process.exit(fail ? 1 : 0);
})();
