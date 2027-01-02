// Run: node tests/schedule-preview.test.js [folder for screenshots], and PAGE=schedule.html for the real window   (free: the service and the human check are faked; nothing live is touched)
// The TEST scheduling window on its own and inside a stand-in website page with the Website project's opener (SCHED_OPEN=<sched-open.js>).
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const NAME = process.env.PAGE || "schedule-preview.html", REAL = NAME === "schedule.html";
const PAGE = fs.readFileSync(path.join(__dirname, "..", NAME)), SHOTS = process.argv[2] || "";
const W = "https://www.thatmortgagecouple.com", C = "https://compare.thatmortgagecouple.com", OPEN = process.env.SCHED_OPEN ? fs.readFileSync(process.env.SCHED_OPEN, "utf8").replace("/schedule.html", "/schedule-preview.html") : "";
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; frame-src " + C + "; object-src 'none'";
let fail = 0; const ok = (c, m) => { if (!c) fail++; console.log(c ? "ok  " : "FAIL", m); };
// Every quarter hour from 8:00 AM Mountain (winter) for 30 days, except one busy hour tomorrow at 9
const times = () => { const o = [], t = new Date(Date.now() - 7 * 36e5); for (let i = 1; i <= 30; i++) for (let m = 480; m < 1200; m += 15) if (!(i === 1 && m >= 540 && m < 600)) o.push(new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() + i, 7, m)).toISOString()); return o; };
(async () => {
  const b = await chromium.launch();
  async function start(o = {}) {
    const ctx = await b.newContext({ viewport: o.phone ? { width: 390, height: 780 } : { width: 1200, height: 800 }, hasTouch: !!o.phone, isMobile: !!o.phone, deviceScaleFactor: SHOTS ? 2 : 1, timezoneId: o.tz || "America/Denver" }), page = await ctx.newPage(), calls = [], errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await ctx.route("**/*", (r) => {
      const u = new URL(r.request().url());
      if (u.pathname.endsWith(REAL ? "/schedule" : "/schedule-test")) {
        if (r.request().method() === "OPTIONS") return r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } });
        const q = JSON.parse(r.request().postData()); calls.push(q);
        const a = q.action === "times" ? (o.down ? { error: o.down } : { times: [...(o.today || []), ...times()] }) : o.book(calls.filter((x) => x.action === "book").length);
        return r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(a) });
      }
      if (/challenges/.test(u.host)) return r.fulfill({ contentType: "application/javascript", body: "window.turnstile={render:function(e,o){setTimeout(function(){o.callback('tok')},20);return 1},reset:function(){}};tmcHuman()" });
      if (u.pathname === "/phone-dash.js") return r.fulfill({ path: path.join(__dirname, "..", "phone-dash.js") });
      if (u.origin === C) return r.fulfill({ contentType: "text/html", body: PAGE });
      if (u.origin === W || /evil/.test(u.host)) return r.fulfill({ contentType: "text/html", headers: { "content-security-policy": CSP }, body: `<!doctype html><meta name="viewport" content="width=device-width"><h1>Our page</h1><a id="go" href="https://calendar.google.com/calendar/appointments/x">Schedule</a>${/evil/.test(u.host) ? `<iframe src="${C}/schedule-preview.html"></iframe>` : `<script>${OPEN}</script>`}` });
      if (/fonts\.g/.test(u.host) && SHOTS) return r.continue().catch(() => {});
      return r.abort();
    });
    return { ctx, page, calls, errs, shot: async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + ".png") }); } };
  }
  const fill = async (p) => { for (const [k, v] of [["first", "Pat"], ["last", "Example"], ["phone", "3035550199"], ["email", "pat@example.com"]]) await p.fill("#" + k, v); };
  for (const phone of [false, true]) {
    const n = phone ? "phone" : "computer", x = await start({ phone, book: () => ({ ok: true, start: "x", reminder: true }) }), p = x.page;
    await p.goto(C + "/" + NAME); await p.waitForSelector(".times button"); await x.shot(n + "-1-times");
    ok(await p.locator(".times button").count() === 12 && !(await p.locator(".times").innerText()).includes("9:"), n + ": busy times are gone, the rest show");
    await p.click(".times button >> nth=1"); await fill(p); await x.shot(n + "-2-details"); await p.click(".go"); await p.waitForSelector("#done:not([hidden])"); await x.shot(n + "-3-done");
    const k = x.calls.find((c) => c.action === "book");
    ok(/at 8:15am Mountain Time/.test(await p.innerText("#sum")) && new Date(k.start).toLocaleTimeString("en-US", { timeZone: "America/Denver" }).startsWith("8:15"), n + ": the time shown is the time booked");
    ok(k.name === "Pat Example" && k.turnstile === "tok" && !p.url().includes("Pat"), n + ": details go to the service only, never the address"); ok(!x.errs.length, n + ": no errors " + x.errs); if (REAL) ok(/email you a reminder about 2 hours before/.test(await p.innerText("#done")), n + ": says a reminder is coming"); await x.ctx.close();
  }
  if (REAL) { const HOME = "https://www.thatmortgagecouple.com/";
    { const x = await start({ phone: true, book: () => ({ ok: true }) }), p = x.page; await p.goto(C + "/" + NAME); await p.waitForSelector(".times button"); const f = p.locator(".foot a", { hasText: "Visit our website" });
      ok(await f.isVisible() && await f.getAttribute("href") === HOME, "opened by itself: links to the homepage"); await p.click(".times button >> nth=0"); await fill(p); await p.click(".go"); await p.waitForSelector("#done:not([hidden])");
      ok(await p.locator("#done a.cta").isVisible() && await p.locator("#fin").isHidden(), "booked, by itself: the button goes to the website"); await p.click("#done a.cta"); await p.waitForURL(HOME); ok(true, "and it really opens the homepage"); await x.ctx.close(); }
    { const x = await start({ book: () => ({ ok: true }) }), p = x.page; await x.ctx.route(W + "/framed", (r) => r.fulfill({ contentType: "text/html", body: `<iframe src="${C}/${NAME}" style="width:800px;height:640px"></iframe>` })); await p.goto(W + "/framed"); const f = p.frameLocator("iframe"); await f.locator(".times button").first().click(); await x.shot("framed");
      ok(await f.locator(".foot a", { hasText: "Visit our website" }).isHidden() && /Rather call or text\?/.test(await f.locator(".foot").innerText()), "inside the website: no link to the website");
      for (const [k, v] of [["first", "Pat"], ["last", "Example"], ["phone", "3035550199"], ["email", "pat@example.com"]]) await f.locator("#" + k).fill(v); await f.locator(".go").click(); await f.locator("#done:not([hidden])").waitFor();
      ok(await f.locator("#fin").isVisible() && await f.locator("#done a.cta").isHidden(), "inside the website, booked: still Back to the page"); await x.ctx.close(); } }
  if (REAL) { const x = await start({ book: () => ({ ok: true, start: "x", reminder: false }) }), p = x.page; await p.goto(C + "/" + NAME); await p.click(".times button >> nth=0"); await fill(p); await p.click(".go"); await p.waitForSelector("#done:not([hidden])"); const t = await p.innerText("#done"); ok(/calendar invite/.test(t) && !/reminder/.test(t), "booked too late for a reminder: none is promised"); await x.ctx.close(); }
  { const x = await start({ book: (i) => i === 1 ? { error: "taken" } : i === 2 ? { error: "unsure" } : { ok: true } }), p = x.page; await p.goto(C + "/" + NAME); await p.click(".times button >> nth=0"); await fill(p); await p.click(".go");
    await p.waitForFunction(() => /just took/.test(document.getElementById("err").textContent)); ok(await p.inputValue("#first") === "Pat" && x.calls.filter((c) => c.action === "times").length === 2, "taken: says so, fresh times, details kept");
    await p.click(".times button >> nth=2"); await p.click(".go"); await p.waitForFunction(() => /didn.t go through/.test(document.getElementById("err").textContent)); await x.shot("not-sure");
    ok(await p.locator("#done").isHidden() && await p.locator('#err a[href*="calendar.google"]').count() === 1 && await p.locator('#err a[href^="tel:"]').count() === 1, "not confirmed: never says booked, offers the booking page and phone");
    await p.click(".go"); await p.waitForSelector("#done:not([hidden])"); const r = x.calls.filter((c) => c.action === "book").map((c) => c.request); ok(r[0] !== r[1] && r[1] === r[2], "a retry is the same request, a new time is a new one"); await x.ctx.close(); }
  { const x = await start({ down: "unavailable" }), p = x.page; await p.goto(C + "/" + NAME); await p.waitForSelector(".times a"); await x.shot("calendar-down"); ok(/can.t load open times/.test(await p.innerText(".times")), "calendar down: says so, with the booking page"); await x.ctx.close(); }
  { const x = await start({ tz: "America/New_York", book: () => ({ ok: true }) }), p = x.page; await p.goto(C + "/" + NAME); await p.click(".times button >> nth=0"); ok(/10:00.AM where you are/.test(await p.innerText("#pick")), "a visitor in New York sees their own time too"); await x.ctx.close(); }
  { const x = await start(), p = x.page; await p.goto("https://evil.example/"); await p.waitForTimeout(600); ok(!x.calls.length, "other websites can't frame it"); await x.ctx.close(); }
  if (OPEN) { const x = await start({ book: () => ({ ok: true }) }), p = x.page, f = p.frameLocator("iframe"); await p.goto(W + "/"); await p.click("#go"); await f.locator(".times button").first().waitFor(); await p.waitForTimeout(400); await x.shot("on-the-site");
    await p.keyboard.press("Escape"); await p.waitForFunction(() => !document.querySelector("dialog").open); await p.click("#go"); await p.waitForTimeout(500);
    ok(await f.locator("#win").evaluate((e) => e.open) && x.calls.length === 2, "on the site: opens, Esc closes, reopening gets fresh times"); ok(!x.errs.length, "on the site: no errors " + x.errs); await x.ctx.close(); }
  if (REAL) { const soon = new Date(Date.now() + 36e5); soon.setUTCMinutes(0, 0, 0); const day = (t) => new Date(t).toLocaleDateString("en-US", { timeZone: "America/Denver", day: "numeric" }), h = +new Date(soon).toLocaleTimeString("en-US", { timeZone: "America/Denver", hour: "numeric", hourCycle: "h23" });
    if (h >= 8 && h < 20 && day(soon) === day(Date.now())) { const x = await start({ today: [soon.toISOString()], book: () => ({ ok: true }) }), p = x.page; await p.goto(C + "/" + NAME); await p.waitForSelector(".times button"); ok(await p.locator(".days [aria-pressed=true]").innerText().then((t) => t.endsWith("\n" + day(soon)) || t.endsWith(day(soon))) && await p.locator(".times button").count() === 1, "today still has a time: opens on today, on the part of the day that has it");
      await p.click(".times button"); await fill(p); await p.click(".go"); await p.waitForSelector("#done:not([hidden])"); ok(x.calls.find((c) => c.action === "book").start === soon.toISOString(), "a chat later today books today's time"); await x.shot("today"); await x.ctx.close(); } else console.log("--   the today check only runs while Mountain time is between 7am and 7pm");
    { const x = await start({ down: "closed" }), p = x.page; await p.goto(C + "/" + NAME); await p.waitForSelector(".times a"); ok(/can.t load open times/.test(await p.innerText(".times")) && !/test/i.test(await p.innerText("body")), "switched off: points to the booking page, and no test wording is left"); await x.ctx.close(); } }
  await b.close(); console.log(fail ? fail + " FAILED" : "all good"); process.exit(fail ? 1 : 0);
})();
