// Run: node tests/loan-check.test.js   (free: no AI; uses the pre-installed Playwright)
// Loan Estimate check (David 2026-12-22): a PDF is read on the visitor's device, the borrower sees their own offer (no
// verdict, no average), any page or number is enough, and Stephanie prices it. Nothing from the file goes anywhere. Forms are made up (loan-check-forms.js).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const LC = require("../loan-check.js"), { forms, second } = require("./loan-check-forms.js");
const ROOT = path.join(__dirname, ".."), OUT = process.env.SHOTS_DIR || "/tmp", SITE = "https://compare.thatmortgagecouple.com/";
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".mjs": "application/javascript", ".json": "application/json", ".jpg": "image/jpeg" };
let fail = 0; const ok = (c, m, x) => { if (!c) { fail++; console.log("FAIL", m, x === undefined ? "" : JSON.stringify(x).slice(0, 900)); } else console.log("ok  ", m); };
// Dec 10 average 7.03 for 740+ with under 20% down; Dec 18 is lower
const KEYS = ["c30", "c15", "fha30", "va30", "le80_740", "le80_720", "le80_700", "le80_680", "le80_620", "gt80_740", "gt80_720", "gt80_700", "gt80_680", "gt80_620"];
const line = (d) => KEYS.map((k) => +(7.25 + d + (/_7[024]0|_6/.test(k) ? (740 - +k.slice(-3)) / 200 : 0)).toFixed(3));
const DAILY = { asof: "2026-12-18", keys: KEYS, days: { "2026-12-09": line(0.4), "2026-12-10": line(0), "2026-12-11": line(-0.05), "2026-12-18": line(-0.2) } };
const LIC = { xpert: ["CO", "TX", "UT"], ours: ["CO", "TX"] };

// ---- The math and the answer, without a browser ----
const N = { loan: 450000, price: 500000, rate: 7.625, term: 30, fees: 6590, points: 4500, credits: 0, apr: 8.112, type: "Conventional", purpose: "Purchase", state: "CO", issued: "2026-12-10", locked: false }, Q = { score: "740", live: "yes", close: "ok" };
const CFG = { compare: true, fees: 1495, max_loan: 855400 }, M = (n, q) => LC.market({ ...N, ...n }, { ...Q, ...q }, CFG, DAILY), P = (n, a) => LC.priced({ ...N, ...n }, { rate: 7.25, points: 0, fees: 1495, apr: 7.6, ...a });
ok(M().rate === 7.25 && M().day === "2026-12-10" && M({ issued: "2026-12-13" }).day === "2026-12-11" && M({ issued: "2026-11-01" }) === null, "Stephanie's private hint: the average on the day it was written");
ok(M({ price: null }) === null && M({ loan: null }) === null && M({ issued: null }) === null && M({}, { score: "0" }) === null && M({ loan: 900000, price: 1200000 }) === null, "no fair average, no hint");
ok(P().kind === "less" && P({ rate: 7, fees: 0 }).kind === "keep" && P({ rate: 7.25, fees: 1495 }).kind === "same" && P({ odd: true }).kind === "look", "her price: less, keep yours, same, or no pick");
ok(["fees", "rate"].every((k) => P({ [k]: null }).kind === "part" && P({ [k]: null }).gap === null) && P({ apr: null }).kind === "less", "a missing number: no winner is claimed");
ok(LC.isoDate("2/30/2026") === null && LC.isoDate("12/5/26") === "2026-12-05", "dates");
const at = (s) => LC.whenShe(new Date(s)); // Mountain time
ok(/between clients/.test(at("2026-12-22T17:00:00Z")) && /tomorrow/.test(at("2026-12-23T03:00:00Z")) && /Monday/.test(at("2026-12-20T18:00:00Z")) && /Monday/.test(at("2026-12-19T02:00:00Z")) && /this morning/.test(at("2026-12-22T13:00:00Z")), "the wait: nights and weekends say when rates come out");
ok(LC.ourApr({ ...N, mi: 0 }, 7.25, 1495) === null && LC.ourApr({ ...N, type: "VA" }, 7.25, 1495) === null, "no guessed APR when mortgage insurance or the VA fee isn't known");
ok(LC.isoDate("2/30/2026") === null && LC.isoDate("12/5/26") === "2026-12-05", "dates");

(async () => {
  const browser = await chromium.launch(), F = await forms(browser);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { window.turnstile = { render: (el, o) => { setTimeout(() => o.callback("tok-1"), 30); return 1; }, reset() {} }; });
  const page = await ctx.newPage(), sent = [], leads = []; let live = true;
  page.on("pageerror", (e) => { fail++; console.log("FAIL page error:", e.message); });
  page.on("console", (m) => { if (/Content Security Policy/.test(m.text())) { fail++; console.log("FAIL", m.text()); } });
  page.on("request", (r) => { if (!/^(data|blob):/.test(r.url())) sent.push({ m: r.method(), u: r.url(), b: r.postData() || "" }); });
  await page.route(/fonts\.(googleapis|gstatic)\.com|pages\.dev/, (r) => r.abort());
  await page.route(SITE + "**", (r) => {
    const p = new URL(r.request().url()).pathname.slice(1), f = path.join(ROOT, p);
    const j = p === "loan-check.json" ? { ...CFG, live } : p === "rates-daily.json" ? DAILY : null;
    if (!j && !fs.existsSync(f)) return r.fulfill({ status: 404, body: "" });
    r.fulfill({ status: 200, contentType: TYPES[path.extname(p)] || "text/plain", body: j ? JSON.stringify(j) : fs.readFileSync(f) });
  });
  await page.route("**/rpc/licensed_states", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(LIC) }));
  await page.route("**/rpc/loan_check_answer", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "null" }));
  await page.route("**/cdn.jsdelivr.net/**", (r) => r.abort());
  await page.route("**/functions/v1/draft-reader", (r) => { leads.push(JSON.parse(r.request().postData())); r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }); });
  const h1 = () => page.textContent("h1"), text = () => page.innerText("#app"), shot = (n) => page.screenshot({ path: path.join(OUT, `loan-check-${n}.png`), fullPage: true });
  const open = async () => { await page.goto(SITE + "loan-check.html?from=went-elsewhere"); await page.waitForSelector("#file", { state: "attached" }); };
  const add = async (k) => { await open(); await page.setInputFiles("#file", { name: "Pat Example 22 Pretend Street.pdf", mimeType: "application/pdf", buffer: Buffer.from(F[k]) }); await page.waitForFunction(() => !document.querySelector("#file") || document.querySelector("#err").textContent, null, { timeout: 20000 }); };
  const go = (sel) => page.click(sel), sendIt = async () => { await page.fill("#fn", "Pat"); await page.fill("#ph", "3035550199"); await page.check("#ok"); await page.waitForTimeout(120); await go("#go"); await page.waitForSelector(".done"); };
  const tap = async (o) => { for (const [k, v] of Object.entries(o)) await page.check(`input[name=${k}][value="${v}"]`); await go("#taps button.btn"); await page.waitForSelector("#taps", { state: "detached" }); };
  const quiet = (t) => !/average|second look|keep it|overpay|you.ll save/i.test(t);

  await open(); ok(/noindex/.test(await page.getAttribute("meta[name=robots]", "content")), "kept out of search engines"); ok(await h1() === "Are you overpaying?", "the first screen"); await shot("1-add");
  await add("second"); let t = await text(); await shot("2-offer");
  ok(/7\.625% for 30 years/.test(t) && /\$3,185 a month/.test(t) && /8\.112%/.test(t) && /\$6,590 in lender fees, and \$4,500 of that is points/.test(t) && /\$54,764/.test(t) && !/find out/.test(t.split("Rates change")[0].replace("Fix or add", "")), "a whole form: their offer in plain words", t);
  ok(quiet(t), "no verdict and no national average", t);
  await go('[data-go="taps"]'); t = await text(); await shot("3-taps"); ok(!/What kind of loan|Which state|About how much|What’s it for/.test(t) && /Rough credit/.test(t), "asks only what the form didn't say", t);
  await tap({ score: "740", live: "yes", home: "house", close: "ok" }); ok(/Where should Stephanie send it/.test(await h1()), "then where to send it"); await shot("4-send"); await sendIt();
  const src = fs.readFileSync(path.join(ROOT, "supabase/functions/draft-reader/index.ts"), "utf8"), consent = JSON.parse(/const CONSENT_TEXT = (".*");/.exec(src)[1]), L = leads[0];
  ok(L && L.consent_text === consent, "consent words match the server's exactly");
  ok(L && L.calculator === "Loan Estimate check" && L.summary.length <= 800 && /went-elsewhere/.test(L.conversation) && /7\.625%/.test(L.conversation) && L.profile.loan_check.fees === 6590 && L.profile.loan_check.q.home === "house" && !/undefined|null|NaN/.test(L.conversation), "Stephanie gets the numbers", L);
  const out = JSON.stringify(sent); ok(!/Pretend|Example Way|Made Up Lane|000123456|Sample Lender|JVBERi|%PDF/i.test(out), "no name, street, loan number, lender or file in anything sent");
  ok(sent.filter((r) => r.m === "POST" && !/licensed_states/.test(r.u)).length === 1, "only the request to Stephanie is posted");
  await page.goBack(); ok(/Where should Stephanie/.test(await h1()), "the Back button goes one step back");

  // David 2026-12-22: it got stuck on the APR because he added only some of the pages. Any page is enough, all the way to Send.
  for (const [k, has, lacks] of [["page1", /7\.625% for 30 years/, ["APR", "Points and lender fees"]], ["page2", /\$6,590 in lender fees/, ["Rate", "Loan", "APR"]], ["page3", /8\.112%/, ["Rate", "Points and lender fees"]]]) {
    await add(k); t = await text(); ok(has.test(t) && lacks.every((l) => new RegExp(l + "\\s+We’ll find out").test(t)), k + " only: shows it, and \"We'll find out\" for the rest", t); if (k === "page1") await shot("5-page1");
    const n = leads.length; await go('[data-go="taps"]'); await go("#taps button.btn"); await sendIt(); ok(leads.length === n + 1 && /Still to find out: .*(apr|rate)/.test(leads[n].conversation) && !/undefined|null|NaN/.test(leads[n].conversation), "…and goes all the way through with every question skipped", leads[n] && leads[n].conversation);
  }
  await open(); await page.setInputFiles("#file", ["page3", "page1"].map((k) => ({ name: k + ".pdf", mimeType: "application/pdf", buffer: Buffer.from(F[k]) }))); await page.waitForSelector(".hero"); t = await text(); ok(/7\.625%/.test(t) && /8\.112%/.test(t), "pages saved as separate files, in any order");
  await add("drawn"); t = await text(); ok(/7\.625%/.test(t) && /8\.112%/.test(t) && /\$6,590/.test(t), "drawn boxes, letter by letter, behind other pages"); await go('[data-go="taps"]'); ok(/What kind of loan/.test(await text()), "…asks the kind of loan, since the check mark is a drawing");
  await tap({ close: "soon" }); ok(/switching lenders could delay it/.test(await text()), "closing soon: says so");
  await add("odd"); ok(/doesn’t match a plain fixed loan/.test(await text()) && await page.isVisible('[data-go="taps"]'), "numbers that don't add up: a note, not a wall");
  await add("closing"); ok(/7\.625%/.test(await text()), "a Closing Disclosure is fine too");
  for (const [k, re] of [["scan", /scan or a photo/], ["letter", /didn’t find a Loan Estimate/]]) { await add(k); ok(re.test(await page.textContent("#err")), k + " file: says so"); }
  await go('[data-go="taps"]'); ok(/About how much is the loan/.test(await text()), "…and can be skipped"); await shot("6-nothing"); await go("#taps button.btn"); ok(/Where should/.test(await h1()), "nothing at all still gets to Stephanie");
  await go('[data-go="taps"]'); await go('[data-go="back"]'); ok(/That’s okay/.test(await text()), "Back with no numbers is fine");

  // Typed: one number is enough; a wrong one is questioned once
  await open(); await go('[data-go="hand"]'); await shot("7-type"); await page.fill("[name=rate]", "7.5"); await go("#fix button.btn"); ok(/7\.5%/.test(await h1()) && /We’ll find out/.test(await text()), "typing only the rate");
  await go('[data-go="fix"]'); await page.fill("[name=loan]", "45"); await go("#fix button.btn"); ok(/loan amount looks off/.test(await page.textContent("#err")), "an impossible number is questioned"); await go("#fix button.btn"); ok(/Your offer/.test(await text()), "…once, then left out");
  await go('[data-go="taps"]'); await page.selectOption("[name=state]", "NY"); await go("#taps button.btn"); await page.waitForSelector("#taps", { state: "detached" }); t = await text(); ok(/We don’t lend in NY/.test(t) && !/today’s rates/.test(t), "not our state: no request form", t);
  await open(); await go('[data-go="hand"]'); await go("#fix button.btn"); await go('[data-go="taps"]'); await page.selectOption("[name=state]", "UT"); await go("#taps button.btn"); await page.waitForSelector("#taps", { state: "detached" }); ok(/teammate licensed in your state/.test(await text()), "teammate's state");

  // Stephanie's side: page 1 only, then what the borrower opens
  live = false; const before = leads.length; await add("page1"); ok(await page.isVisible("#pre"), "preview says so"); await go('[data-go="taps"]'); await tap({ score: "740", live: "yes" }); await sendIt(); ok(/nothing was sent/.test(await h1()) && leads.length === before, "preview sends nothing");
  await go('a[href="loan-checks.html?example=1"]'); await page.waitForSelector(".req form"); t = await page.innerText("#list"); await shot("8-stephanie");
  ok(/Still to find out: their APR, their points \+ fees, kind of home, closing date/.test(t) && /only you see this/.test(t) && /7\.25% on Dec 10/.test(t) && /Down 0\.20%/.test(t), "she sees what's missing, and the average as a private hint", t);
  await page.fill("[name=rate]", "7.25"); ok(+await page.inputValue("[name=apr]") > 7.4, "the APR fills itself in"); ok(/without picking/.test(await page.textContent(".req .res")), "missing fees: no winner"); await go(".go"); await page.goto(SITE + "loan-check.html?k=example"); await page.waitForSelector(".hero"); t = await text(); ok(/Here’s today’s price/.test(t) && /Not given/.test(t), "the borrower sees her price without a claim", t); await shot("9-part");
  await page.goto(SITE + "loan-checks.html?example=1"); await page.waitForSelector(".req form"); await go(".req form summary"); await page.fill("[data-fill=fees]", "6590"); await page.fill("[data-fill=apr]", "8.112"); await page.fill("[name=rate]", "7.25"); ok(/Yours costs \$1\d,\d{3} less/.test(await page.textContent(".req .res")), "filling in what they told her completes it"); await go(".go");
  const txt = decodeURIComponent(await page.getAttribute(".out .main", "href")); ok(/it's Stephanie/.test(txt) && !/7\.25|\$/.test(txt), "the text has the link and no rate", txt);
  await page.goto(SITE + "loan-check.html?k=example"); await page.waitForSelector(".hero"); t = await text(); ok(/this could cost you less/.test(t) && /part of the difference is just the market/.test(t) && t.indexOf("Your actual rate, payment") === 0, "both side by side, required sentence first", t); await shot("10-answer");
  await page.goto(SITE + "loan-checks.html?example=1"); await page.waitForSelector(".req form"); await go(".req form summary"); await page.fill("[data-fill=fees]", "6590"); await page.fill("[name=rate]", "8"); await go(".go"); await page.goto(SITE + "loan-check.html?k=example"); await page.waitForSelector(".hero"); ok(/keep the one you have/i.test(await h1()), "if theirs is better, it says keep it");
  await page.evaluate(() => sessionStorage.setItem("lcExample", JSON.stringify({ first_name: "", phone: "", email: "a@b.co", profile: { loan_check: { q: {} } } }))); await page.goto(SITE + "loan-checks.html?example=1"); await page.waitForSelector(".req form"); await page.fill("[name=rate]", "7"); await go(".go"); ok(/loan amount and term/.test(await page.textContent(".req .err")), "an empty request: tells her the two numbers a price needs");
  await page.goto(SITE + "loan-check.html?k=00000000-0000-4000-8000-000000000000"); await page.waitForFunction(() => /isn’t open/.test(document.body.innerText)); ok(true, "a wrong or old link says so");
  for (const w of [320, 390, 1280]) { await page.setViewportSize({ width: w, height: 800 }); await add("page1"); ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "fits at " + w); }
  await shot("10-computer");
  await browser.close(); console.log(fail ? fail + " FAILED" : "All passed"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log("FAIL", e.stack); process.exit(1); });
