// Run: node tests/loan-keep.test.js   (free: no AI, no database; uses the pre-installed Playwright)
// When their offer beats ours (David 2026-12-22): Stephanie compares over the years they'll keep it and picks one of three; if theirs is
// better they get their own loan back with tools, our price never shows, and one phone number or email is enough to send.
const { chromium } = require("playwright"), fs = require("fs"), path = require("path"), LC = require("../loan-check.js");
const ROOT = path.join(__dirname, ".."), OUT = process.env.SHOTS_DIR || "/tmp", SITE = "https://compare.thatmortgagecouple.com/", TYPES = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".jpg": "image/jpeg" };
let fail = 0; const ok = (c, m, x) => { if (!c) { fail++; console.log("FAIL", m, x === undefined ? "" : JSON.stringify(x).slice(0, 1500)); } else console.log("ok  ", m); };
const N = { q: { score: "740", live: "yes", home: "house", close: "ok", keep: "7" }, issued: "2026-12-10", loan: 450000, price: 500000, rate: 6.75, apr: 7.231, term: 30, fees: 5795, points: 4500, credits: 0, mi: 176.25, pi: 2918.69, type: "Conventional", purpose: "Purchase", state: "CO", locked: true, lockedTo: "2027-01-22" }, A = { rate: 7, points: 0, fees: 1495, apr: 7.392 };
const P = (y, call, n) => LC.priced({ ...N, ...n }, { ...A, years: y, call });
ok(P(3).kind === "less" && Math.abs(P(3).gap - 910) < 3 && P(7).kind === "keep" && Math.abs(P(7).gap + 3634) < 3, "points: ours costs less at 3 years, theirs at 7", [P(3).gap, P(7).gap]);
ok(P(7, "same").kind === "same" && P(7, "theirs", { fees: null }).kind === "keep" && P(undefined).years === 5, "her pick wins; 5 years when nobody said");
const x = LC.payoff(450000, 6.75, 360, 0, 400000), y = LC.payoff(450000, 6.75, 360, 200, 400000); ok(x.months === 360 && y.months === 298 && x.hit === 98 && y.hit === 70 && Math.abs(x.interest - y.interest - 122558) < 5, "extra payments", [x, y]);
const T = LC.clientTab(N, { call: "theirs", years: 7 }, "t"); ok(T.tabs.map((t) => t.kind).join() === "compare,amort,equity" && T.tabs.every((t) => t.theirs) && T.tab.data.scenarios.length === 1 && T.tab.data.frefi.on && !/With us/.test(JSON.stringify(T)) && LC.clientTab({ ...N, odd: true }, { call: "theirs" }, "t") === null, "client page: their loan only, with tools");

(async () => {
  const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await ctx.addInitScript(() => { window.turnstile = { render: (el, o) => { setTimeout(() => o.callback("tok"), 20); return 1; }, reset() {} }; });
  const page = await ctx.newPage(), leads = [], checks = []; let answer = null; page.setDefaultTimeout(10000); page.on("pageerror", (e) => { fail++; console.log("FAIL page error:", e.message); });
  await page.route(/fonts\.|pages\.dev|jsdelivr/, (r) => r.abort());
  await page.route(SITE + "**", (r) => { const p = new URL(r.request().url()).pathname, f = path.join(ROOT, p); if (p === "/loan-check.json") return r.fulfill({ contentType: "application/json", body: '{"live":true,"test":true}' }); fs.existsSync(f) ? r.fulfill({ contentType: TYPES[path.extname(f)] || "text/plain", body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: "" }); });
  const J = (r, x) => r.fulfill({ contentType: "application/json", body: JSON.stringify(x) });
  await page.route("**/rpc/licensed_states", (r) => J(r, { xpert: ["CO"], ours: ["CO"] })); await page.route("**/rpc/loan_check_answer", (r) => J(r, answer)); await page.route("**/rpc/loan_check_checkin", (r) => { checks.push(JSON.parse(r.request().postData())); J(r, true); });
  await page.route("**/functions/v1/draft-reader", (r) => { leads.push(JSON.parse(r.request().postData())); J(r, { ok: true }); });
  const text = () => page.innerText("#app"), shot = (n) => page.screenshot({ path: path.join(OUT, `keep-${n}.png`), fullPage: true });

  // A phone or an email is enough, and the new question goes along
  for (const [box, v] of [["#ph", "3035550199"], ["#em", "pat@example.com"]]) {
    await page.goto(SITE + "loan-check.html"); await page.click('[data-go="hand"]'); await page.fill("[name=rate]", "6.75"); await page.click("#fix button.btn"); await page.click('[data-go="taps"]'); if (box === "#ph") await shot("0-taps");
    await page.check('[name=keep][value="7"]'); await page.click("#taps button.btn"); await page.waitForSelector("#send"); ok(/A phone or an email is enough/.test(await text()), "says one is enough");
    if (box === "#ph") { await page.check("#ok"); await page.click("#go"); ok(/enter a phone number or an email/.test(await page.textContent("#err")), "neither: asks for one"); }
    await page.fill(box, v); if (!await page.isChecked("#ok")) await page.check("#ok"); await page.waitForTimeout(100); await page.click("#go"); await page.waitForSelector(".done"); const l = leads[leads.length - 1];
    ok(l.profile.loan_check.q.keep === "7" && /keep the loan: About 7/.test(l.conversation) && !!l.phone !== !!l.email, `sends with only ${box === "#ph" ? "a phone" : "an email"}`, l);
  }

  // Stephanie's side
  const staff = async (n, c) => { await page.goto(SITE + "loan-checks.html?example=1"); await page.evaluate((e) => sessionStorage.setItem("lcExample", JSON.stringify(e)), { first_name: "Pat Example", phone: "3035550199", email: "pat@example.com", ...c, profile: { loan_check: { ...N, ...n } } }); await page.reload(); await page.waitForSelector(".req form"); await page.fill("[name=rate]", "7"); };
  const res = () => page.textContent(".req .res"), on = () => page.$eval(".calls input:checked", (i) => i.value), vis = (v) => page.isVisible(`.calls [value="${v}"]`);
  await staff(); ok(/Theirs costs \$3,63\d less over 7 years\. At 3 years, yours would cost \$9\d\d less/.test(await res()) && await on() === "theirs", "uses the years they gave, and says when it flips", await res()); await shot("1-choose");
  ok(!(await vis("ours")) && await vis("same") && await vis("theirs"), "can't tell them the opposite of the numbers");
  await page.check('[name=years][value="3"]'); ok(await on() === "ours" && !(await vis("theirs")) && /At 5 years|At 7 years/.test(await res()), "3 years: ours", await res()); await page.check('[name=years][value="7"]'); await page.check('[name=call][value="same"]'); await page.fill("[name=note]", "Hi"); ok(await on() === "same", "her own pick sticks"); await page.check('[name=call][value="theirs"]'); await page.fill("[name=note]", "");
  await page.click(".go"); const href = decodeURIComponent(await page.getAttribute(".out .main", "href")); ok(/^sms:/.test(href) && /made you a page/.test(href) && !/%|\$|priced/.test(href), "the text has no rate", href); await shot("2-sent");
  await page.goto(SITE + "loan-check.html?k=example"); await page.waitForSelector(".lead"); ok(/Pat, you’ve got a good offer. We’d keep it/.test(await text()), "See it first shows their page");
  await staff({}, { phone: "" }); await page.click(".go"); ok((await page.$$(".out .main")).length === 1 && /^mailto:/.test(await page.getAttribute(".out .main", "href")) && /only gave an email/.test(await page.innerText(".req")), "email only: Email is the main button, no Text"); await staff({}, { email: "" }); await page.click(".go"); ok(!/Email it/.test(await page.innerText(".req")) && /only gave a phone number/.test(await page.innerText(".req")), "phone only: no Email button");
  await staff(); await page.check('[name=call][value="same"]'); await page.click(".go"); await page.goto(SITE + "loan-check.html?k=example"); await page.waitForSelector(".hero"); let t = await text(); ok(/about the same/.test(t) && /Yours costs about \$3,600 less over 7 years/.test(t) && t.indexOf("Your actual rate, payment") === 0, "too close to call: says the gap", t);

  // What they open
  const open = async (n, more) => { answer = { first_name: "Pat Example", numbers: { ...N, ...n }, answer: { call: "theirs", years: 7, note: "" }, created_at: "2026-12-22T18:30:00Z", checkin: null, ...more }; await page.goto(SITE + "loan-check.html?k=aaaaaaaa-0000-4000-8000-000000000001"); await page.waitForSelector(".lead"); return text(); };
  t = await open(); await shot("3-page"); ok(/another lender/.test(t) && /It isn’t a loan offer or a rate from us/.test(t) && /\$3,657/.test(t) && /6\.75% rate · 7\.231% APR/.test(t) && !/7\.392|\b7%|undefined|NaN|null/.test(t), "their loan, clearly theirs, nothing of ours", t);
  ok(/About \$122,600 less interest/.test(t) && /5 years, 2 months sooner/.test(t) && /8 years, 2 months/.test(t) && /5 years, 10 months/.test(t) && /\$293 less a month/.test(t) && /until Jan 22/.test(t) && /\$4,500 in points/.test(t), "the tools and the list use their numbers", t);
  await page.check("[name=extra][value='400']"); ok(/\$199,600/.test(await page.textContent("#gain")), "tap another amount"); await page.check("[name=extra][value=own]"); await page.fill("#own", "100"); ok(/\$69,400/.test(await page.textContent("#gain")) && /With \$100/.test(await page.textContent("#drop")), "or type one", await page.textContent("#gain"));
  await page.click("#checkin button"); ok(/Tick one/.test(await page.textContent("#err")) && !checks.length, "nothing saved until they ask"); await page.check("#ciB"); await page.fill("#ciDate", "2027-01-20"); await page.check("#ciR"); await page.click("#checkin button"); await page.waitForFunction(() => /Got it/.test(document.querySelector("#ci").innerText)); ok(checks[0].p_before && checks[0].p_rates && checks[0].p_closing === "2027-01-20", "a check-in only if they ask", checks);
  ok(/Got it/.test(await open({}, { checkin: { before: true, rates: false } })), "asked already: doesn't ask again");
  t = await open({ type: "FHA", loan: 490937.5, mi: 218 }); ok(!/Drop the mortgage/.test(t), "FHA: no promise about dropping mortgage insurance"); t = await open({ odd: true }); ok(!/Pay less interest|rates drop later/.test(t.split("Before you close")[0]), "not a plain fixed loan: no math that wouldn't be true", t);
  t = await open({ rate: undefined, apr: undefined, fees: undefined, points: undefined, mi: undefined, price: undefined, pi: undefined, term: undefined, locked: undefined, lockedTo: undefined }); ok(/\$450,000/.test(t) && !/undefined|NaN|null|\$0/.test(t), "hardly any numbers: still a page that makes sense", t);
  for (const w of [320, 1280]) { await page.setViewportSize({ width: w, height: 800 }); await open(); ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "fits at " + w); } await page.setViewportSize({ width: 320, height: 800 }); await staff(); ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Stephanie's page fits at 320");
  await browser.close(); console.log(fail ? fail + " FAILED" : "All passed"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log("FAIL", e.stack); process.exit(1); });
