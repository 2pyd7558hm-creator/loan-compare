// Run: node tests/loan-check.test.js   (free: no AI; uses the pre-installed Playwright)
// Loan Estimate check (David 2026-12-22): a PDF is read on the visitor's device, the borrower sees their own offer (no
// verdict, no average), any page or number is enough, and Stephanie prices it. Nothing from the file goes anywhere. Forms are made up (loan-check-forms.js).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const LC = require("../loan-check.js"), { forms, homes, credits, second } = require("./loan-check-forms.js");
const ROOT = path.join(__dirname, ".."), OUT = process.env.SHOTS_DIR || "/tmp", SITE = "https://compare.thatmortgagecouple.com/";
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".mjs": "application/javascript", ".json": "application/json", ".jpg": "image/jpeg" };
let fail = 0; const ok = (c, m, x) => { if (!c) { fail++; console.log("FAIL", m, x === undefined ? "" : JSON.stringify(x).slice(0, 900)); } else console.log("ok  ", m); };
const WEEKLY = { weeks: { "2026-12-03": [7.3, 6.7], "2026-12-10": [7.25, 6.6], "2026-12-17": [7.05, 6.5] } };
const LIC = { xpert: ["CO", "TX", "UT"], ours: ["CO", "TX"] };

// ---- The math and the answer, without a browser ----
const N = { loan: 450000, price: 500000, rate: 7.625, term: 30, fees: 6590, points: 4500, credits: 0, apr: 8.112, type: "Conventional", purpose: "Purchase", state: "CO", issued: "2026-12-10", locked: false };
const M = (n) => LC.market({ ...N, ...n }, WEEKLY), P = (n, a) => LC.priced({ ...N, ...n }, { rate: 7.25, points: 0, fees: 1495, apr: 7.6, ...a });
ok(M().rate === 7.25 && M().week === "2026-12-10" && M({ issued: "2026-12-09" }).week === "2026-12-03" && M({ term: 15 }).rate === 6.6 && M().change.toFixed(2) === "-0.20", "Stephanie's private hint: Freddie Mac's average the week it was written");
ok(M({ issued: null }) === null && M({ issued: "2026-11-01" }) === null && LC.market(N, null) === null && M({ type: "FHA" }).rate === null && M({ odd: true }).rate === null, "no fair average, no hint");
ok(P().kind === "less" && P({ rate: 7, fees: 0 }).kind === "keep" && P({ rate: 7.25, fees: 1495 }).kind === "same" && P({ odd: true }).kind === "look", "her price: less, keep yours, same, or no pick");
ok(["fees", "rate"].every((k) => P({ [k]: null }).kind === "part" && P({ [k]: null }).gap === null) && P({ apr: null }).kind === "less", "a missing number: no winner is claimed");
ok(LC.isoDate("2/30/2026") === null && LC.isoDate("12/5/26") === "2026-12-05", "dates");
// The Applicants box, in the ways lenders lay it out. Unsure = blank.
const nm = (...rows) => LC.namesOn([["APPLICANTS", ...rows[0]], ...rows.slice(1).map((r) => ["", ...r])].map((r, k) => ({ y: 700 - k * 12, i: r.map((s, j) => ({ s, x: [40, 120, 200][j] })).filter((i) => i.s).concat(k ? [] : [{ s: "LOAN TERM", x: 320 }, { s: "30 years", x: 400 }]) })).concat([{ y: 600, i: [{ s: "PROPERTY", x: 40 }, { s: "Elm Court", x: 120 }] }]));
const NAMES = [[nm(["JOHN Q MCDONALD"], ["MARY O'BRIEN-SMITH"], ["12 Elm St"]), "John Q McDonald and Mary O'Brien-Smith"], [nm(["Pat Example and"], ["Sam Example"], ["1 Lane"]), "Pat Example and Sam Example"], [nm(["John and Jane Smith"]), "John and Jane Smith"], [nm(["John", "Smith, Jr."], ["PO Box 4"]), "John Smith, Jr."],
  [nm(["José Núñez"]), "José Núñez"], [nm(["Smith, John"]), "John Smith"], [nm(["SMITH, JOHN A AND SMITH, JANE"]), "John A Smith and Jane Smith"], [nm(["The Smith Family Trust"]), ""], [nm(["1 Lane"]), ""], [nm([]), ""], [LC.namesOn([]), ""]];
const raw = (...L) => LC.namesOn(L.map(([y, ...i]) => ({ y, i: i.map(([x, s]) => ({ x, s })) })));
NAMES.push([raw([712, [40, "DATE"], [66, "ISSUED"], [120, "11/30/2026"], [320, "LOAN"], [350, "TERM"], [400, "30"], [415, "years"]], [700, [40, "APPLICANTS"], [120, "PAT"], [145, "EXAMPLE"], [200, "AND"], [320, "PURPOSE"], [400, "Purchase"]], [690, [120, "SAM"], [145, "EXAMPLE"], [320, "PRODUCT"], [400, "Fixed Rate"]], [680, [120, "1 MADE UP LANE"]], [670, [120, "ANYTOWN,"], [170, "CO 80000"]], [655, [40, "PROPERTY"], [120, "22 PRETEND ST"]]), "Pat Example and Sam Example"],
  [raw([700, [40, "Applicants"], [320, "LOAN TERM"]], [688, [40, "Pat Example"]], [676, [40, "1 Made Up Lane"]], [664, [40, "Anytown, CO 80000"]], [652, [40, "Sam Example"]], [640, [40, "9 Other Road"]], [628, [40, "Anytown, CO 80000"]], [610, [40, "Property"]], [598, [40, "Elm Court"]]), "Pat Example and Sam Example"],
  [raw([700, [40, "APPLICANT(S):"], [120, "PAT EXAMPLE AND SAM EXAMPLE 1 MADE UP LANE, ANYTOWN, CO 80000"], [320, "PURPOSE Purchase"]], [688, [40, "SALE PRICE"], [120, "$500,000"]]), "Pat Example and Sam Example"],
  [raw([704, [120, "Pat Example"]], [700, [40, "APPLICANTS"], [320, "PURPOSE"]], [692, [120, "1 Made Up Lane"]]), "Pat Example"],
  [raw([700, [40, "APPLICANTS Pat Example"], [320, "PURPOSE"]], [688, [120, "PO Box 9"]]), "Pat Example"],
  [raw([700, [40, "Applicant Signature: Pat Example"]]), ""], [raw([700, [40, "Jo Example"]], [688, [40, "PROPERTY"], [120, "Elm Court"]]), ""]);
ok(!/Pat|Example|Lane|80000/.test(LC.shapeOf([{ y: 700, i: [{ x: 40, s: "APPLICANTS" }, { x: 120, s: "Pat Example 1 Lane 80000" }] }])) && /APPLICANTS/.test(LC.shapeOf([{ y: 700, i: [{ x: 40, s: "APPLICANTS" }] }])), "the preview's layout view covers every letter and number");
for (const [a, b] of NAMES) ok(a === b, "names: " + (b || "unsure, left blank"), a);
ok(LC.firstNames("John Smith, Jr. and Mary Lee") === "John and Mary" && LC.firstNames("Pat") === "Pat" && LC.firstNames("") === "", "first names for a greeting");
const at = (s) => LC.whenShe(new Date(s)); // Mountain time
ok(/between clients/.test(at("2026-12-22T17:00:00Z")) && /tomorrow/.test(at("2026-12-23T03:00:00Z")) && /Monday/.test(at("2026-12-20T18:00:00Z")) && /Monday/.test(at("2026-12-19T02:00:00Z")) && /this morning/.test(at("2026-12-22T13:00:00Z")), "the wait: nights and weekends say when rates come out");
ok(LC.ourApr({ ...N, mi: 0 }, 7.25, 1495) === null && LC.ourApr({ ...N, type: "VA", apr: null }, 7.25, 1495) === null, "no guessed APR when mortgage insurance or the VA fee isn't known");
ok(LC.isoDate("2/30/2026") === null && LC.isoDate("12/5/26") === "2026-12-05", "dates");

// Taxes, insurance and HOA a month: whatever the form says, the pieces add up to its own total
const HC = (home, n) => LC.homeCosts({ ...N, home, ...n }), HM = { total: 647, escrow: 562, tax: 333, ins: 229, other: 85, name: "HOA", worked: true, ask: false }, UN = { ...HM, tax: null, ins: null, other: null, name: "Other housing costs", worked: false, ask: true };
ok(HC(HM).sum === 647 && HC(HM).parts.map((p) => p[0]).join() === "Property taxes,Home insurance,HOA" && HC({ ...HM, tax: null, ins: null }).parts.map((p) => p[0] + p[1]).join() === "Taxes and insurance562,HOA85" && HC(UN).parts.length === 1 && HC(UN).sum === 647, "home costs: the form's own total, split only when we know the split");
// A refinance pays off the old loan: cash can come from them or go back to them
const RF = { ...N, purpose: "Refinance", loan: 450000, cash: 35236, credits: 0, form: { payoffs: 400000, J: 14764, down: null, seller: null } }, OC = (n, a) => LC.ourCash(n, LC.priced(n, { rate: 7, points: 0, fees: 1590, apr: 7.2, ...a }));
ok(LC.checks(RF).toYou === true && OC(RF).v === 40236 && OC(RF).toYou && LC.checks({ ...RF, cash: 9 }).cash === false && OC({ ...RF, cash: 9 }) === null, "cash back on a refinance: we know which way it goes, or we leave it out", OC(RF));
ok(OC({ ...N, cash: 54764 }).v === 49764 && OC({ ...N, cash: 54764 }, { credit: 1000 }).v === 48764 && OC({ ...N, cash: 54764, fees: null }) === null && P(null, { credit: 500 }).ours.fees === 995, "our cash to close: only the lender's own charges change");
ok(LC.lows({ ...N, form: { F: 900, insMonths: 6, days: 2, G: 0, B: 500, C: 300, E: 0 }, home: { total: 200, escrow: 200, tax: 120, ins: 80 } }).length === 3 && !LC.lows({ ...N, form: { F: 4158, insMonths: 12, days: 15, G: 1686, B: 835, C: 1350, E: 145 }, home: { total: 562, escrow: 562, tax: 333, ins: 229 } }).length, "costs that look low are pointed out, normal ones aren't");
ok(HC(UN, { hoa: 85 }).parts.map((p) => p[0] + p[1]).join() === "Taxes and insurance562,HOA85" && HC(UN, { hoa: 0 }).parts[0][0] === "Taxes and insurance" && !HC(null).real && Math.round(HC(null).sum) === 563, "…what they tell Stephanie wins, and no form means our estimates");

(async () => {
  const browser = await chromium.launch(), [F, H, K] = await Promise.all([forms(browser), homes(browser), credits(browser)]);
  const lib = await import("../vendor/pdfjs/pdf.min.mjs"); lib.GlobalWorkerOptions.workerSrc = path.join(ROOT, "vendor/pdfjs/pdf.worker.min.mjs");
  for (const [name, pdf, want] of H) { const h = (await LC.readLE(lib, [new Uint8Array(pdf)])).home; ok(h && Object.keys(want).every((k) => h[k] === want[k]) && !/Sunny/.test(JSON.stringify(h)), "taxes, insurance, HOA: " + name, h); }
  for (const [name, pdf, o] of K) {
    const r = await LC.readLE(lib, [new Uint8Array(pdf)]), f = r.form, k = LC.checks({ ...r, fees: r.A });
    ok(r.credits === 1500 && f.seller === 5000 && f.adjust === -750 && f.deposit === 10000 && f.down === 50000 && f.B === 835 && f.C === 1350 && f.D === o.D && f.E === 145 && f.F === o.F && f.G === o.G && f.H === 0 && f.I === o.I && f.J === o.J && f.insMonths === 12 && f.days === 15 && f.five === o.five, "the whole form, with " + name, { c: r.credits, f });
    ok(["loanCosts", "other", "closing", "cash", "five"].every((x) => k[x] === true) && k.toYou === false && LC.checks({ ...r, fees: r.A, cash: r.cash + 40 }).cash === false, "…and it adds up", k);
  }
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { window.turnstile = { render: (el, o) => { setTimeout(() => o.callback("tok-1"), 30); return 1; }, reset() {} }; });
  const page = await ctx.newPage(), sent = [], leads = []; let answer = null; let live = true, test = false;
  page.on("pageerror", (e) => { fail++; console.log("FAIL page error:", e.message); });
  page.on("console", (m) => { if (/Content Security Policy/.test(m.text())) { fail++; console.log("FAIL", m.text()); } });
  page.on("request", (r) => { if (!/^(data|blob):/.test(r.url())) sent.push({ m: r.method(), u: r.url(), b: r.postData() || "" }); });
  await page.route(/fonts\.(googleapis|gstatic)\.com|pages\.dev/, (r) => r.abort());
  await page.route(SITE + "**", (r) => {
    const p = new URL(r.request().url()).pathname.slice(1), f = path.join(ROOT, p);
    const j = p === "loan-check.json" ? { live, test } : p === "rates-weekly.json" ? WEEKLY : null;
    if (!j && !fs.existsSync(f)) return r.fulfill({ status: 404, body: "" });
    r.fulfill({ status: 200, contentType: TYPES[path.extname(p)] || "text/plain", body: j ? JSON.stringify(j) : fs.readFileSync(f) });
  });
  await page.route("**/rpc/licensed_states", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(LIC) }));
  await page.route("**/rpc/loan_check_answer", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "null" }));
  await page.route("**/cdn.jsdelivr.net/**", (r) => r.abort());
  await page.route("**/functions/v1/draft-reader", (r) => { leads.push(JSON.parse(r.request().postData())); if (answer === "down") return r.abort(); r.fulfill({ status: answer ? 429 : 200, contentType: "application/json", body: JSON.stringify(answer || { ok: true }) }); });
  const h1 = () => page.textContent("h1"), text = () => page.innerText("#app"), shot = (n) => page.screenshot({ path: path.join(OUT, `loan-check-${n}.png`), fullPage: true });
  const open = async () => { await page.goto(SITE + "loan-check.html?from=went-elsewhere"); await page.waitForSelector("#file", { state: "attached" }); };
  const add = async (k) => { await open(); await page.setInputFiles("#file", { name: "Pat Example 22 Pretend Street.pdf", mimeType: "application/pdf", buffer: Buffer.from(F[k]) }); await page.waitForFunction(() => !document.querySelector("#file") || document.querySelector("#err").textContent, null, { timeout: 20000 }); };
  const go = (sel) => page.click(sel), sendIt = async () => { if (!await page.inputValue("#fn")) await page.fill("#fn", "Pat"); await page.fill("#ph", "3035550199"); await page.check("#ok"); await page.waitForTimeout(120); await go("#go"); await page.waitForSelector(".end"); };
  // One question to a screen: answer the ones given, skip the rest
  const tap = async (o) => { o = o || {}; for (let k = 0; k < 14; k++) { await page.waitForSelector(".opts, #nums, #send, .say, #thanks"); if (await page.$("#nums")) { if (o.state) await page.selectOption("[name=state]", o.state); await go("#nums button.btn"); await page.waitForTimeout(60); continue; } const q = await page.$(".opts button"); if (!q) return; const name = await q.getAttribute("data-q"), h = await h1(); await go(o[name] ? `[data-q=${name}][data-v="${o[name]}"]` : '[data-go="next"]'); await page.waitForFunction((h) => document.querySelector("h1").textContent !== h, h); } throw new Error("the questions never end"); };
  const quiet = (t) => !/average|second look|keep it|overpay|you.ll save/i.test(t);

  await open(); ok(!await page.$("meta[name=robots]") && JSON.parse(fs.readFileSync(path.join(ROOT, "loan-check.json"), "utf8")).test === false, "public: search engines may list it, no test banner"); await page.goto(SITE + "loan-check.html?k=00000000-0000-4000-8000-000000000000"); ok(/noindex/.test(await page.getAttribute("meta[name=robots]", "content")), "a private answer link stays out of search engines"); await open(); sent.length = 0; const t0 = await page.textContent("footer"); ok(/\(303\) 931-6776/.test(t0) && /may not be available at commitment or closing/.test(t0) && /NMLS #2179191/.test(t0) && /DRE #02166758/.test(t0) && /CA-DFPI243972/.test(t0) && /pursuant to a California Financing Law license/.test(t0), "the footer has what state ad rules ask for"); ok(await h1() === "Let’s check your loan offer.", "the first screen"); await shot("1-add");
  await add("second"); let t = await text(); await shot("2-offer");
  ok(/7\.625% for 30 years/.test(t) && /APR 8\.112%/.test(t) && /\$450,000 loan/.test(t) && /Loan\s*\$3,185/.test(t) && /Loan fees\s*\$7,115/.test(t) && /\$54,764/.test(t) && !/find out/.test(t.split("Rates change")[0].replace("Fix or add", "")), "a whole form: their offer in plain words", t);
  ok(quiet(t), "no verdict and no national average", t);
  await go('.ft [data-go="taps"], .up [data-go="taps"]'); t = await text(); await shot("3-taps"); ok(/Your credit score/.test(t) && await page.locator(".opts button").count() === 5, "one question to a screen, starting with what the form didn't say", t);
  await tap({ score: "740", live: "yes", home: "house", close: "ok" }); ok(/Where should Stephanie send it/.test(await h1()), "then where to send it"); ok(await page.inputValue("#fn") === "Pat Example and Sam Example" && !/Pat|Sam/.test(JSON.stringify(sent)), "their names are filled in, and nothing has left the page"); await shot("4-send"); await sendIt();
  const src = fs.readFileSync(path.join(ROOT, "supabase/functions/draft-reader/index.ts"), "utf8"), consent = JSON.parse(/const CONSENT_TEXT = (".*");/.exec(src)[1]), L = leads[0];
  ok(L && L.consent_text === consent, "consent words match the server's exactly");
  ok(L && L.calculator === "Loan Estimate check" && L.summary.length <= 800 && /went-elsewhere/.test(L.conversation) && /7\.625%/.test(L.conversation) && L.profile.loan_check.fees === 6590 && L.profile.loan_check.q.home === "house" && !/undefined|null|NaN/.test(L.conversation), "Stephanie gets the numbers", L);
  const out = JSON.stringify(sent); ok(!/Pretend|Example Way|Made Up Lane|000123456|Sample Lender|JVBERi|%PDF/i.test(out), "no street, loan number, lender or file in anything sent"); ok(L.first_name === "Pat Example and Sam Example" && !/Pat|Sam E/.test(JSON.stringify({ ...L, first_name: "" })), "the name goes only in the name box");
  ok(sent.filter((r) => r.m === "POST" && !/licensed_states/.test(r.u)).length === 1, "only the request to Stephanie is posted");
  await page.goBack(); ok(/Where should Stephanie/.test(await h1()), "the Back button goes one step back");

  // David 2026-12-22: it got stuck on the APR because he added only some of the pages. Any page is enough, all the way to Send.
  for (const [k, has, lacks] of [["page1", /7\.625% for 30 years/, ["APR:", "Loan fees"]], ["page2", /Loan fees\s*\$7,115/, ["Payment", "Rate locked"]], ["page3", /8\.112%|so far/, ["Cash to close", "Loan fees"]]]) {
    await add(k); t = await text(); ok(has.test(t) && lacks.every((l) => new RegExp(l + "\\s+[Ww]e’ll find out").test(t)), k + " only: shows it, and \"We'll find out\" for the rest", t); if (k === "page1") await shot("5-page1");
    const n = leads.length; await go('.ft [data-go="taps"], .up [data-go="taps"]'); await tap(); await sendIt(); ok(leads.length === n + 1 && /Still to find out: .*(apr|rate)/.test(leads[n].conversation) && !/undefined|null|NaN/.test(leads[n].conversation), "…and goes all the way through with every question skipped", leads[n] && leads[n].conversation);
  }
  F.hoa = H[0][1]; await add("hoa"); await page.click(".rest summary"); t = await text(); ok(/Property taxes\s*\$333 a month/.test(t) && /HOA\s*\$85 a month/.test(t), "their HOA shows with their offer", t); await shot("hoa-offer");
  F.credit = K[0][1]; await add("credit"); t = await text(); ok(/Lender credits\s*– \$1,500/.test(t) && !/Seller credits/.test(t), "lender credits show, the rest is behind a tap", t); await page.click(".rest summary"); t = await text(); ok(/Seller credits\s*– \$5,000/.test(t) && /Down payment\s*\$50,000/.test(t), "…and there when tapped", t); await shot("credit-offer");
  { const n = leads.length; await go('.ft [data-go="taps"], .up [data-go="taps"]'); await tap(); await sendIt(); const f = leads[n].profile.loan_check; ok(f.credits === 1500 && f.form.seller === 5000 && /Lender credits: \$1,500/.test(leads[n].conversation) && !/Lane|Street|000123456/.test(JSON.stringify(leads[n])), "Stephanie gets all of it, never an address or loan number", leads[n]);
    await page.evaluate((p) => sessionStorage.setItem("lcExample", JSON.stringify({ first_name: "Pat Example", phone: "3035550199", email: "", profile: p })), leads[n].profile); await page.goto(SITE + "loan-checks.html?example=1"); await page.waitForSelector(".req form"); await page.fill("[name=rate]", "7.25"); await page.fill("[name=credit]", "500"); await page.click(".all summary"); t = await page.innerText(".req"); await shot("credit-staff");
    ok(/Theirs: \$6,590/.test(t) && /Theirs: \$1,500/.test(t) && /Checked: closing costs, cash to close and the five-year total add up/.test(t) && !/Check their form|look low|Not read|undefined|NaN/.test(t), "she sees every line, checked", t);
    await page.click(".go"); await page.goto(SITE + "loan-check.html?k=example"); await page.waitForSelector(".hero"); await page.click(".rest summary"); t = await text(); await shot("credit-page"); ok(/Lender credits\s*– \$1,500\s*– \$500/.test(t) && /Loan fees\s*\$7,115\s*\$3,050/.test(t) && /Cash to close\s*\$47,514\s*\$44,449/.test(t) && /your \$5,000 seller credit/.test(t) && !/undefined|NaN|null/.test(t), "both sides: credits and cash to close, the rest kept the same", t); }
  await open(); await page.setInputFiles("#file", ["page3", "page1"].map((k) => ({ name: k + ".pdf", mimeType: "application/pdf", buffer: Buffer.from(F[k]) }))); await page.waitForSelector(".ft"); t = await text(); ok(/7\.625%/.test(t) && /8\.112%/.test(t), "pages saved as separate files, in any order");
  await add("drawn"); t = await text(); ok(/7\.625%/.test(t) && /8\.112%/.test(t) && /\$7,115/.test(t), "drawn boxes, letter by letter, behind other pages"); await go('.ft [data-go="taps"], .up [data-go="taps"]'); ok(/What kind of loan/.test(await h1()), "…asks the kind of loan, since the check mark is a drawing");
  await tap({ close: "soon" }); { const s = await text(); ok(/Don’t worry\. We move quickly, and there’s often still time to get you (home|to the finish line)\. Before you switch, Stephanie will make sure it’s worth it for you and that we can meet your closing date/.test(s) && !/delay/.test(s), "closing soon: reassures, promises no date (David 2026-12-22)", s); await page.screenshot({ path: "/tmp/soon.png" }); }
  await add("odd"); ok(/doesn’t match a plain fixed loan/.test(await text()) && await page.isVisible('.ft [data-go="taps"], .up [data-go="taps"]'), "numbers that don't add up: a note, not a wall");
  await add("closing"); ok(/7\.625%/.test(await text()), "a Closing Disclosure is fine too");
  for (const [k, re] of [["scan", /scan or a photo/], ["letter", /didn’t find a Loan Estimate/]]) { await add(k); ok(re.test(await page.textContent("#err")), k + " file: says so"); }
  await go('.ft [data-go="taps"], .up [data-go="taps"]'); ok(/What’s it for/.test(await h1()), "…and can be skipped"); await shot("6-nothing"); await tap(); ok(/Where should/.test(await h1()), "nothing at all still gets to Stephanie");
  await go('[data-go="back"]'); await page.waitForSelector(".opts"); ok(/How long will you keep/.test(await h1()), "Back goes one question back");

  // Typed: one number is enough; a wrong one is questioned once
  await open(); await go('[data-go="hand"]'); await shot("7-type"); await page.fill("[name=rate]", "7.5"); await go("#fix button.btn"); ok(/7\.5%/.test(await h1()) && /We’ll find out/.test(await text()), "typing only the rate");
  await go('[data-go="fix"]'); await page.fill("[name=loan]", "45"); await go("#fix button.btn"); ok(/loan amount looks off/.test(await page.textContent("#err")), "an impossible number is questioned"); await go("#fix button.btn"); ok(/Your offer/.test(await text()), "…once, then left out");
  await go('.ft [data-go="taps"], .up [data-go="taps"]'); await tap({ state: "NY" }); t = await text(); ok(/We’re not licensed in NY/.test(t) && !/today’s rates/.test(t), "not our state: no request form", t);
  await open(); await go('[data-go="hand"]'); await go("#fix button.btn"); await go('.ft [data-go="taps"], .up [data-go="taps"]'); await tap({ state: "UT" }); ok(/teammate licensed in your state/.test(await text()), "teammate's state");

  // Send always ends on the thank-you screen or a plain screen that says it didn't go through (David 2026-12-22: it sat there after his sixth test in a day)
  const toSend = async () => { await add("page1"); await go('.ft [data-go="taps"], .up [data-go="taps"]'); await tap(); }, press = async () => { await page.fill("#ph", "3035550199"); await page.check("#ok"); await go("#go"); await page.waitForSelector(".end"); return text(); };
  answer = { error: "limit", which: "ip" }; await toSend(); t = await press(); await shot("11-limit"); ok(/That didn’t go through/.test(t) && /Nothing was sent/.test(t) && /Text Stephanie/.test(t) && !/on it|already/.test(t), "too many from one place: says nothing was sent, on its own screen", t);
  answer = null; await toSend(); await press(); answer = { error: "limit", which: "session" }; await page.goBack(); await page.waitForSelector("#send"); t = await press(); ok(/Stephanie already has your request/.test(t) && /We didn’t send this one again/.test(t), "sent before in this visit: she has it, and a different one isn't quietly lost", t);
  answer = "down"; await toSend(); t = await press(); await shot("12-lost"); ok(/may not have gone through/.test(t) && /Try again/.test(t), "lost connection: says so", t); answer = null; await go('[data-go="again"]'); ok(await page.inputValue("#ph") === "3035550199" && await page.inputValue("#fn") !== "", "…and trying again keeps what they typed"); t = await press(); ok(/Stephanie’s on it/.test(t), "…and then it goes through", t);
  await toSend(); await page.evaluate(() => { window.turnstile.render = (el, o) => { setTimeout(() => o.callback("tok-2"), 1500); return 1; }; }); await page.goBack(); await page.waitForSelector(".opts"); await tap(); { const n = leads.length; t = await press(); ok(leads.length === n + 1 && leads[n].turnstile === "tok-2" && /Stephanie’s on it/.test(t), "one press is enough, even before the human check is done", t); }

  live = false; await add("page2"); await go('.ft [data-go="taps"], .up [data-go="taps"]'); await tap(); await page.waitForSelector("#send"); ok(await page.inputValue("#fn") === "" && await page.isVisible("#shape"), "no page 1: blank, and the preview says why");
  live = true; test = true; await add("page2"); ok(await page.isVisible("#pre") && /Send really goes to Stephanie/.test(await page.textContent("#pre")), "test version: the banner says Send is real"); await go('.ft [data-go="taps"], .up [data-go="taps"]'); await tap(); await page.waitForSelector("#send"); ok(await page.isVisible("#shape"), "test version: a blank name is still explained"); const had = leads.length; await sendIt(); ok(leads.length === had + 1 && /on it/.test(await h1()), "test version: Send sends"); await page.goto(SITE + "loan-check.html?k=00000000-0000-4000-8000-000000000000"); await page.waitForFunction(() => /isn’t open/.test(document.body.innerText)); ok(!(await page.isVisible("#pre")), "Stephanie's private link has no test banner"); test = false;
  // Stephanie's side: page 1 only, then what the borrower opens
  live = false; const before = leads.length; await add("page1"); ok(await page.isVisible("#pre"), "preview says so"); await go('.ft [data-go="taps"], .up [data-go="taps"]'); await tap({ score: "740", live: "yes" }); await sendIt(); ok(/nothing was sent/.test(await h1()) && leads.length === before, "preview sends nothing");
  await go('a[href="loan-checks.html?example=1"]'); await page.waitForSelector(".req form"); await go(".bd > .all summary"); t = await page.innerText("#list"); await shot("8-stephanie");
  ok(/Still to find out: their APR, their points and fees \(Box A\), kind of home, closing date, how long they'll keep it/.test(t) && /only you see this/.test(t) && /7\.25% on Dec 10/.test(t) && /Down 0\.20%/.test(t), "she sees what's missing, and the average as a private hint", t);
  await page.fill("[name=rate]", "7.25"); ok(+await page.inputValue("[name=apr]") > 7.4, "the APR fills itself in"); ok(/can't say who's cheaper/.test(await page.textContent(".req .res")) && await page.isVisible('.calls [value=""]') && !(await page.isVisible('.calls [value=ours]')), "missing fees: no winner"); await go(".go"); await page.goto(SITE + "loan-check.html?k=example"); await page.waitForSelector(".hero"); t = await text(); ok(/Here’s today’s price/.test(t) && /Not given/.test(t), "the borrower sees her price without a claim", t); await shot("9-part");
  await page.goto(SITE + "loan-checks.html?example=1"); await page.waitForSelector(".req form"); await go(".req form .all summary"); await page.fill("[data-fill=fees]", "6590"); await page.fill("[data-fill=apr]", "8.112"); await page.fill("[name=rate]", "7.25"); ok(/Yours costs \$1\d,\d{3} less/.test(await page.textContent(".req .res")), "filling in what they told her completes it"); await go(".go");
  const txt = decodeURIComponent(await page.getAttribute(".out .main", "href")); ok(/^.*Hi Pat and Sam, it's Stephanie/.test(txt) && !/7\.25|\$/.test(txt), "the text has the link and no rate", txt);
  await page.goto(SITE + "loan-check.html?k=example"); await page.waitForSelector(".hero"); t = await text(); ok(/Pat and Sam, this could cost you less/.test(t) && /part of the difference can be the market/.test(t) && t.indexOf("Your actual rate, payment") === 0, "both side by side, required sentence first", t); await shot("10-answer");
  await page.goto(SITE + "loan-checks.html?example=1"); await page.waitForSelector(".req form"); await go(".req form .all summary"); await page.fill("[data-fill=fees]", "6590"); await page.fill("[name=rate]", "8"); await go(".go"); await page.goto(SITE + "loan-check.html?k=example"); await page.waitForSelector(".hero"); ok(/got a good offer. We’d keep it/.test(await h1()), "if theirs is better, it says keep it");
  await page.evaluate(() => sessionStorage.setItem("lcExample", JSON.stringify({ first_name: "", phone: "", email: "a@b.co", profile: { loan_check: { q: {} } } }))); await page.goto(SITE + "loan-checks.html?example=1"); await page.waitForSelector(".req form"); await page.fill("[name=rate]", "7"); await go(".go"); ok(/loan amount and term/.test(await page.textContent(".req .err")), "an empty request: tells her the two numbers a price needs");
  await page.goto(SITE + "loan-check.html?k=00000000-0000-4000-8000-000000000000"); await page.waitForFunction(() => /isn’t open/.test(document.body.innerText)); ok(true, "a wrong or old link says so");
  for (const w of [320, 390, 1280]) { await page.setViewportSize({ width: w, height: 800 }); await add("page1"); ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "fits at " + w); }
  await shot("10-computer");
  await browser.close(); console.log(fail ? fail + " FAILED" : "All passed"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log("FAIL", e.stack); process.exit(1); });
