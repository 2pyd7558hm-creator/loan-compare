// Run: node tests/chat-keyboard.test.js [folder for screenshots]   (free: no AI; the chat function is faked)
// The chat on an iPhone with the keyboard open (David 2027-01-01: "got stuck in the screen flow, couldn't see it").
// The keyboard is imitated the way iPhones report it: the page keeps its size and only the visible part (visualViewport) shrinks and may slide.
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, ".."), SHOTS = process.argv[2] || "";
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json" };
const W = "https://www.thatmortgagecouple.com", C = "https://compare.thatmortgagecouple.com";
const LONG = "A HELOC is a credit line on your home that you draw from when you need it. ".repeat(9).trim();
const AI = { kind: "customer", reply: LONG + " Do you own your home now?", message: LONG, question: "Do you own your home now?", quick_replies: ["Yes", "No"], recommendation: { headline: "", details: "" }, profile: {} };
// Taps are sent by script: the imitated visible part confuses the browser driver's own tapping
const press = (e) => { if (e.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true })) || e.id === "in") e.focus(); e.click(); };
const SHORT = { ...AI, reply: "Happy to help. What price are you looking at?", message: "Happy to help.", question: "What price are you looking at?", quick_replies: ["Not sure"] };
let fail = 0; const ok = (c, m) => { if (!c) fail++; console.log(c ? "ok  " : "FAIL", m); };
const words = "<p style='font:20px sans-serif;color:#b00'>" + "The page behind the chat. ".repeat(400) + "</p>";
const LOOKS = ["/look/", "/ask/"], INLINE = ["/framed/", "/ask/"]; // /ask/: the website's Ask us page, the same look in a frame on the page
const PAGES = { "/ask/": `<body style="background:#f5f0e8">${words.slice(0, 900)}</p><iframe src="${C}/chat.html?embed=1&site=new" style="width:100%;height:600px;border:0"></iframe>${words}<script src="${C}/chat-fullscreen.js"></script>`, "/look/": `<body style="background:#f5f0e8">${words}<script src="${C}/site-chat.js"></script>`, "/corner/": `<body>${words}<script src="${C}/site-chat.js" data-look="old"></script>`, "/framed/": `<body>${words.slice(0, 900)}</p><iframe src="${C}/chat.html?embed=1" style="width:100%;height:600px;border:0"></iframe>${words}<script src="${C}/chat-fullscreen.js"></script>` };
(async () => {
  const browser = await chromium.launch();
  await Promise.all([["iPhone", 390, 664, 345, 60], ["small iPhone", 375, 553, 265, 90]].flatMap(([name, w, h, kb, slide]) => Object.keys(PAGES).map(async (p) => {
    const n = `${name} ${p}`, ctx = await browser.newContext({ viewport: { width: w, height: h }, screen: { width: w, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), page = await ctx.newPage(), errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await ctx.addInitScript(() => { if (window.top !== window) return; const t = new EventTarget(); let hh0 = 0; Object.defineProperty(t, "height", { get: () => hh0 || innerHeight, set: (v) => { hh0 = v; } }); t.width = innerWidth; t.offsetTop = 0; t.scale = 1; Object.defineProperty(window, "visualViewport", { value: t }); window.keyboard = (hh, top) => { t.height = hh; t.offsetTop = top; t.dispatchEvent(new Event("resize")); }; });
    await ctx.route("**/*", (r) => {
      const u = new URL(r.request().url());
      if (u.origin === C) { const f = path.join(ROOT, u.pathname); return fs.existsSync(f) ? r.fulfill({ contentType: TYPES[path.extname(f)], body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: "" }); }
      if (u.origin === W) return r.fulfill({ contentType: "text/html", body: `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">` + (PAGES[u.pathname] || "") });
      if (/challenges\.cloudflare/.test(u.host)) return r.fulfill({ contentType: "application/javascript", body: "window.turnstile={render:function(e,o){setTimeout(function(){o.callback('t')},20);return 1},reset:function(){},remove:function(){}};setTimeout(function(){tmcTsLoaded()},0)" });
      if (/draft-reader/.test(u.pathname)) return setTimeout(() => r.fulfill({ contentType: "application/json", body: JSON.stringify(/short/.test(JSON.parse(r.request().postData()).note) ? SHORT : AI), headers: { "access-control-allow-origin": "*" } }), 400);
      return r.abort();
    });
    const shot = async (k) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `kb-${n.replace(/\W+/g, "-")}${k}.png`) }); };
    await page.goto(W + p); const chat = page.frameLocator("iframe");
    if (!INLINE.includes(p)) { await page.waitForSelector(".tmcsc-btn:not(.pre)"); await page.waitForTimeout(900); await page.evaluate(() => document.querySelector(".tmcsc-btn").click()); }
    await chat.locator("#in").waitFor(); await page.waitForTimeout(500); await chat.locator("#in").evaluate(press); await page.waitForTimeout(300); if (INLINE.includes(p)) { await chat.locator("html.full").waitFor(); await chat.locator("#in").evaluate(press); }
    const look = () => chat.locator("html").evaluate((d) => { const b = (q) => { const e = document.querySelector(q), r = e && e.getBoundingClientRect(); return r && r.height ? { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height) } : null; }; const a = [...document.querySelectorAll(".msg.u")].pop(), s = a && a.nextElementSibling, L = document.querySelector("#log").getBoundingClientRect();
      return { h: innerHeight, log: b("#log"), send: b("#send"), box: b("#in"), cta: b("#leadOpen"), typing: document.activeElement.id === "in", answer: s ? Math.round(s.getBoundingClientRect().top - L.top) : null, kind: s && s.className, hello: document.querySelector("#log .msg").getBoundingClientRect().top >= L.top - 1 }; });
    // What a person sees: nothing of the page (red words) anywhere on the screen, also in the gap above the keyboard
    const behind = (y) => page.evaluate((yy) => [5, innerWidth / 2, innerWidth - 5].every((x) => { const e = document.elementFromPoint(x, yy); return e && (e.tagName === "IFRAME" || /cover/.test(e.className) || e.getAttribute("aria-hidden") === "true" || e.closest(".tmcsc-box")); }), y);
    await page.evaluate(([k, s]) => window.keyboard(k, s), [kb, slide]); await page.waitForTimeout(600); await shot("-1-keyboard");
    let v = await look();
    ok(v.h === kb && v.typing, `${n}: the chat fits exactly above the keyboard (${v.h})`);
    ok(v.log.h >= kb * 0.42, `${n}: room to read while typing: ${v.log.h} of ${kb}`); ok(!v.cta && v.send.bottom <= kb && v.hello, `${n}: call button tucked away, Send in view, greeting not cut off`);
    ok((await Promise.all([2, slide - 3, slide + kb + 4, h - 3].map(behind))).every(Boolean), `${n}: no page showing around the chat`);
    ok(await page.evaluate((c) => [document.documentElement, document.body].every((e) => getComputedStyle(e).backgroundColor === c), LOOKS.includes(p) ? "rgb(27, 42, 58)" : "rgb(255, 255, 255)"), `${n}: and the page's own color matches the chat, for the strips iPhones leave`);
    if (LOOKS.includes(p)) {
      await chat.locator("#in").fill("short one"); await chat.locator("#send").evaluate(press); await page.waitForTimeout(200); v = await look(); ok(v.typing && !v.cta, `${n}: Send leaves the keyboard open while it thinks`);
      await chat.locator(".msg.q", { hasText: "What price" }).waitFor({ timeout: 15000 }); await page.waitForTimeout(900); v = await look(); await shot("-1b-short");
      ok(await chat.locator(".chips button", { hasText: "Not sure" }).isVisible(), `${n}: and its choices show above the keyboard`); ok((h < 600 && !v.typing) || v.typing && v.h === kb && v.answer >= 0 && await chat.locator(".msg.q.live").evaluate((e) => e.getBoundingClientRect().bottom <= document.querySelector("#log").getBoundingClientRect().bottom + 1), `${n}: a short question to answer keeps it open if it all fits`);
      if (p !== "/ask/") { await chat.locator("#in").evaluate(press); await chat.locator("#in").fill("I want to remodel my kitchen"); await chat.locator("#send").evaluate(press); await page.waitForTimeout(300); v = await look(); ok(!v.typing, `${n}: a calculator card that does not fit closes it`); }
      await chat.locator("#in").evaluate(press);
      await chat.locator("#in").fill("what is a heloc and would it suit us?"); await chat.locator("#send").evaluate(press); await chat.locator(".msg.a", { hasText: "credit line" }).first().waitFor();
    } else { await chat.locator("#in").fill("what is a heloc and would it suit us?"); await chat.locator("#send").evaluate(press); } await page.waitForTimeout(250); v = await look(); ok(!v.typing, `${n}: ${LOOKS.includes(p) ? "a long answer" : "Send"} closes the keyboard`);
    await page.evaluate((hh) => window.keyboard(hh, 0), h); await chat.locator(".msg.a", { hasText: "credit line" }).first().waitFor(); await page.waitForTimeout(700); v = await look();
    ok(v.h === h && v.cta && v.answer >= 0 && v.answer <= 16, `${n}: the answer shows from its first line (${v.answer}px), button back`); await shot("-2-answer");
    await chat.locator(".chips button", { hasText: "Yes" }).waitFor({ timeout: 15000 }); await page.waitForTimeout(400); v = await look(); ok(v.answer >= 0 && v.answer <= 16, `${n}: and stays there when the next question comes (${v.answer}px)`);
    await chat.locator("#in").evaluate(press); await page.evaluate(([k, s]) => window.keyboard(k, s), [kb, slide]); await page.waitForTimeout(600); await shot("-3-again"); v = await look(); ok(v.h === kb && v.log.h >= kb * 0.42, `${n}: same room the second time (${v.log.h})`);
    if (LOOKS.includes(p)) { // an app keyboard closes but leaves the cursor in the box (David's phone)
      await page.evaluate((hh) => window.keyboard(hh, 0), h); await page.waitForTimeout(500); v = await look(); ok(v.typing && v.cta && v.h === h, `${n}: keyboard gone but the cursor still in the box: the Stephanie button is back`);
      await page.evaluate(([k, s]) => window.keyboard(k, s), [kb, slide]); await page.waitForTimeout(500); v = await look(); ok(v.typing && !v.cta && v.h === kb, `${n}: and tucked away again when that keyboard returns`);
    }
    await chat.locator("#in").evaluate((e) => e.blur()); await page.evaluate((hh) => window.keyboard(hh, 0), h); await page.waitForTimeout(500); v = await look(); ok(v.cta && v.h === h, `${n}: everything back when the keyboard closes`);
    await chat.locator("#fullX").click(); await page.waitForTimeout(300); ok(await page.evaluate(() => getComputedStyle(document.body).position === "static" && !document.querySelector(".tmcsc-cover") && !document.documentElement.getAttribute("style") && ![...document.body.children].some((e) => e.style.height === "220vh")), `${n}: closing gives the page back`);
    ok(errs.filter((e) => !/supabase/.test(e)).length === 0, `${n}: no errors ${errs.join(" | ").slice(0, 200)}`); await ctx.close();
  })).map((x) => x.catch((e) => { fail++; console.log("FAIL", String(e.message).slice(0, 400)); })));
  await browser.close(); console.log(fail ? fail + " failed" : "all passed"); process.exit(fail ? 1 : 0);
})();
