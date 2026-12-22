// Run: node tests/loan-check.test.js   (free: no AI; uses the pre-installed Playwright)
// Loan Estimate check (David 2026-12-22): a PDF is read on the visitor's device, compared with the average rate on the day it was
// WRITTEN, and nothing from the file goes anywhere. Forms are made up (loan-check-forms.js).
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
const CFG = { compare: true, fees: 1495, max_loan: 855400 }, D = (n, q, w) => LC.decide({ ...N, ...n }, { ...Q, ...q }, CFG, DAILY, w || "ours");
ok(D().kind === "second" && D().avg.rate === 7.25 && D().avg.day === "2026-12-10", "compared with the day it was written, not the newest day", D());
ok(D({ issued: "2026-12-13" }).avg.day === "2026-12-11", "a Sunday uses Friday's average");
ok(D({ issued: "2026-11-01" }).kind === "her" && D({ issued: "2027-01-20" }).kind === "her", "no average for that day: a person");
ok(D({ rate: 7.375, fees: 1295, points: 0 }).kind === "good" && !D({ rate: 7.375, fees: 1295, points: 0 }).less, "an eighth over the average is fair, keep it");
ok(D({ rate: 7, fees: 1295, points: 0 }).less === true, "well under the average is a good one");
ok(D({}, { close: "soon" }).kind === "soon" && D({ rate: 7, fees: 1295, points: 0 }, { close: "soon" }).kind === "good", "closing soon: stay put, unless it's clearly good");
ok(["500", "0"].every((s) => D({}, { score: s }).kind === "her") && D({}, { live: "no" }).kind === "her" && D({ purpose: "Refinance" }).kind === "her" && D({ loan: 900000, price: 1200000 }).kind === "her" && D({ odd: true }).kind === "her" && D({ price: null }).kind === "her", "no fair average: a person");
ok(D({}, { score: "680" }).avg.rate.toFixed(3) === ((7.35 + 7.45 + 7.55) / 3).toFixed(3), "680 to 739 averages its three score groups");
ok(D({ type: "FHA", rate: 7.3, fees: 1500, points: 0 }).kind === "good" && D({ type: "Other" }).kind === "her", "FHA has its own average");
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
  const tap = async (s, l, c) => { for (const [k, v] of [["score", s], ["live", l], ["close", c]]) await page.check(`input[name=${k}][value="${v}"]`); await page.click("#taps button.btn:not(.q)"); await page.waitForSelector(".hero"); };

  await open(); ok(/noindex/.test(await page.getAttribute("meta[name=robots]", "content")), "kept out of search engines"); await shot("1-add");
  await add("second");
  let t = await text(); ok(/Here’s what we read/.test(t) && /\$450,000, 30-year fixed/.test(t) && /7\.625%, 8\.112%/.test(t) && /\$6,590/.test(t) && /\$54,764/.test(t) && /Not locked/.test(t) && /Dec 10, 2026/.test(t), "reads the form", t); await shot("2-read");
  await tap("740", "yes", "ok"); t = await text(); await shot("3-second");
  ok(/worth a second look/.test(t) && /the average on Dec 10, the day it was written/.test(t) && /7\.25%/.test(t), "second look, against that day", t);
  ok(/Rates change all the time/.test(t) && /come down about 0\.20%/.test(t) && /isn’t locked, so it can still change/.test(t), "says rates change, and how they moved since");
  ok(t.indexOf("Your actual rate, payment, and costs could be higher.") === 0, "the required sentence is first");
  ok(/EQUAL HOUSING LENDER/.test(t) && /2179191/.test(t) && /isn’t our rate or an offer/.test(t) && /Optimal Blue/.test(t), "disclosures and the source");
  await page.click('[data-go="send"]'); await shot("4-send");
  await page.fill("#fn", "Pat"); await page.fill("#ph", "3035550199"); await page.check("#ok"); await page.waitForTimeout(150); await page.click("#go"); await page.waitForSelector(".done");
  const src = fs.readFileSync(path.join(ROOT, "supabase/functions/draft-reader/index.ts"), "utf8"), consent = JSON.parse(/const CONSENT_TEXT = (".*");/.exec(src)[1]), L = leads[0];
  ok(L && L.consent_text === consent, "consent words match the server's exactly"); ok(L && L.profile.loan_check.rate === 7.625 && L.profile.loan_check.fees === 6590 && L.profile.loan_check.issued === "2026-12-10" && JSON.stringify(L.profile).length < 4000, "and in a form she can price from", L && L.profile); ok(L && L.calculator === "Loan Estimate check" && L.summary.length <= 800 && /went-elsewhere/.test(L.conversation) && /7\.625%/.test(L.conversation), "Stephanie gets the numbers", L);
  const out = JSON.stringify(sent); ok(!/Pretend|Example Way|Made Up Lane|000123456|Sample Lender|JVBERi|%PDF/i.test(out), "no name, street, loan number, lender or file in anything sent");
  ok(sent.filter((r) => r.m === "POST" && !/licensed_states/.test(r.u)).length === 1, "only the states list and the request to Stephanie are posted", sent.filter((r) => r.m === "POST").map((r) => r.u));
  await page.goBack(); ok(/Where should Stephanie/.test(await h1()), "the Back button goes one step back");

  await add("good"); await tap("740", "yes", "ok"); t = await text(); ok(/fair one\. We’d keep it/.test(t) && /your rate is locked/.test(t), "a fair one: keep it", t); await shot("5-good");
  await add("drawn"); t = await text();
  ok(/what we read/.test(t) && /7\.625%, 8\.112%/.test(t) && /\$6,590/.test(t) && /Dec 10, 2026/.test(t) && /What kind of loan/.test(t), "drawn boxes, letter by letter, behind other pages: reads it, asks only the kind of loan", t); await shot("6-drawn");
  await page.click("#taps button.btn:not(.q)"); ok(/One tap for each/.test(await page.textContent("#err")), "…and needs it answered");
  await page.check('[name=type][value="Conventional"]'); await tap("740", "yes", "soon"); ok(/We’d stay put/.test(await h1()), "closing soon"); await shot("7-soon");
  await add("second"); await tap("0", "yes", "none"); ok(/needs a person/.test(await h1()), "not sure of the score"); await shot("8-person");
  await add("odd"); ok(/doesn’t match/.test(await text()), "numbers that don't add up are questioned"); await page.click("#fix button.btn:not(.q)"); await tap("740", "yes", "ok"); ok(/needs a person/.test(await h1()), "…and still odd: a person");
  await add("arm"); await tap("740", "yes", "ok"); ok(/needs a person/.test(await h1()) && !/year fixed/.test(await text()), "adjustable: a person");
  for (const [k, re] of [["scan", /scan or a photo/], ["closing", /Closing Disclosure/], ["letter", /didn’t find a Loan Estimate/]]) { await add(k); ok(re.test(await page.textContent("#err")), k + " file: says so", await page.textContent("#err")); }

  // Typed by hand, in a state we don't lend in, and one of a teammate's
  await open(); await page.click('[data-go="hand"]'); await page.click("#fix button.btn:not(.q)"); ok(/date issued/i.test(await page.textContent("#err")), "typing: asks for the date first"); await shot("9-type");
  const type = async (st) => { await page.fill("[name=issued]", "2026-12-10"); for (const [k, v] of Object.entries({ loan: "$450,000", price: "500000", rate: "7.625", apr: "8.112", fees: "6590", points: "4500" })) await page.fill(`[name=${k}]`, v); await page.selectOption("[name=term]", "30"); await page.selectOption("[name=state]", st); await page.check('[name=type][value="Conventional"]'); await page.check('[name=purpose][value="Purchase"]'); await page.click("#fix button.btn:not(.q)"); };
  await type("NY"); await tap("740", "yes", "ok"); t = await text(); ok(/We don’t lend in that state/.test(t) && !/Have Stephanie/.test(t), "not our state: no request form", t);
  await open(); await page.click('[data-go="hand"]'); await type("UT"); await tap("740", "yes", "ok"); ok(/teammate licensed in that state/.test(await text()), "teammate's state");
  live = false; const before = leads.length; await add("second"); ok(await page.isVisible("#pre"), "preview says so"); await tap("740", "yes", "ok"); await page.click('[data-go="send"]'); await page.fill("#ph", "3035550199"); await page.check("#ok"); await page.click("#go"); ok(/nothing was sent/.test(await h1()) && leads.length === before, "preview sends nothing");
  // Stephanie's step, with the numbers just "sent", then what the borrower opens
  await page.click('a[href="loan-checks.html?example=1"]'); await page.waitForSelector(".req form"); t = await page.innerText("#list");
  ok(/7\.625%, 8\.112%/.test(t) && /Down 0\.20%/.test(t), "Stephanie sees the numbers and how rates moved", t);
  await page.fill("[name=rate]", "7.25"); const apr = +await page.inputValue("[name=apr]"); ok(apr > 7.4 && apr < 7.7, "the APR fills itself in", apr); ok(/Yours costs \$1\d,\d{3} less over 5 years/.test(await page.textContent(".req .res")), "says how it compares before she sends");
  await shot("11-stephanie"); await page.click(".go"); const txt = decodeURIComponent(await page.getAttribute(".out .main", "href")); ok(/^sms:3035550199/.test(txt) && /it's Stephanie/.test(txt) && !/7\.25|\$/.test(txt), "the text has the link and no rate", txt); await shot("12-ready");
  await page.goto(SITE + "loan-check.html?k=example"); await page.waitForSelector(".hero"); t = await text(); ok(/this could cost you less/.test(t) && /7\.25%/.test(t) && /APR/.test(t) && /Not locked/.test(t) && /part of the difference is just the market/.test(t) && t.indexOf("Your actual rate, payment") === 0, "the borrower sees both, and why the day matters", t); await shot("13-answer");
  for (const [rate, re] of [["7.875", /keep the one you have/i], ["7.75", /./]]) { await page.goto(SITE + "loan-checks.html?example=1"); await page.waitForSelector(".req form"); await page.fill("[name=rate]", rate); await page.fill("[name=fees]", "6000"); await page.click(".go"); await page.goto(SITE + "loan-check.html?k=example"); await page.waitForSelector(".hero"); ok(re.test(await h1()), "priced at " + rate + ": " + await h1()); }
  await page.goto(SITE + "loan-check.html?k=00000000-0000-4000-8000-000000000000"); await page.waitForFunction(() => /isn’t open/.test(document.body.innerText)); ok(true, "a wrong or old link says so");
  for (const w of [320, 390, 1280]) { await page.setViewportSize({ width: w, height: 800 }); await add("second"); await tap("740", "yes", "ok"); ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "fits at " + w); }
  await shot("10-computer");
  await browser.close(); console.log(fail ? fail + " FAILED" : "All passed"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log("FAIL", e.stack); process.exit(1); });
