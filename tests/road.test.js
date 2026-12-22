// Run: node tests/road.test.js   (free: no AI, no database; uses the pre-installed Playwright)
// Road to keys on client links and in File details (David 2026-12-22, road.js):
//   1. Client link: every step shows the right words, dates and house; the plan waits behind one line and still opens.
//   2. Nothing shows before a contract, and Stephanie can switch it off.
//   3. Funded: the closing day page, with an open review request (no wording, rating or perk suggested).
//   4. Staff: closing date, address and needed items save with the client; the text to copy follows; nudges show.
// Needs supabase-js UMD at /tmp/sbjs/package/dist/umd/supabase.js (see tests/compare-homes.test.js).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, ".."), SBJS = "/tmp/sbjs/package/dist/umd/supabase.js", OUT = process.env.SHOTS || "/tmp/road-shots";
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg" };
let fail = 0; const ok = (c, m) => { if (!c) fail++; console.log(c ? "ok  " : "FAIL", m); };
const J = (r, x) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(x) });
const NOW = new Date("2026-12-28T18:00:00Z");
const TOKEN = "11111111-2222-4333-8444-555555555555";
const sample = (road) => ({ v: 2, active: "t1", road, calcs: [{ id: "t1", kind: "compare", title: "Loan comparison", shared: true, data: { price: 499999, taxes: 4000, insurance: 2750, hoa: 0, appreciation: 3, cashReturn: 6, horizon: 7, taxPct: 0.8, insPct: 0.55, closing: { template: "Purchase", items: [] },
  scenarios: [{ name: "30 Yr Fixed - 10% Down", type: "conv", term: 30, rate: 6.875, points: 0, fees: 1495, downPct: 10, mi: 0.4 }, { name: "FHA 30 Yr Fixed - 3.5% Down", type: "fha", term: 30, rate: 6.25, points: 0, fees: 1495, downPct: 3.5, mi: 0.55 }] } }, { id: "t2", kind: "amort", title: "Extra payments", shared: true, data: {} }] });
const H = [["LOAN_SETUP", "2026-12-11T18:00:00Z"], ["DISCLOSURE_SENT", "2026-12-14T18:00:00Z"], ["UNDERWRITING_SUBMITTED", "2026-12-17T18:00:00Z"], ["APPROVED_WITH_CONDITION", "2026-12-23T18:00:00Z"], ["CLEAR_TO_CLOSE", "2027-01-04T18:00:00Z"], ["DOCS_OUT", "2027-01-06T18:00:00Z"], ["DOCS_SIGNED", "2027-01-08T18:00:00Z"], ["LOAN_FUNDED", "2027-01-08T20:00:00Z"]].map(([s, at]) => ({ s, at }));
const upto = (n, x) => ({ steps: H.slice(0, n), refi: false, use: "PrimaryResidence", city: "AURORA", state: "CO", ...x });
const R0 = { close: "2027-01-08", addr: "123 Main St", need: [{ t: "Newest bank statement", done: true }, { t: "Proof of home insurance", done: false }] };

async function serve(p) {
  await p.route("https://compare.thatmortgagecouple.com/**", (r) => { const f = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.fulfill({ status: 404, body: "" }); r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || "text/plain", body: fs.readFileSync(f) }); });
  await p.route("**/cdn.jsdelivr.net/npm/@supabase/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: fs.readFileSync(SBJS) }));
  await p.route(/fonts\.(googleapis|gstatic)\.com|challenges\.cloudflare\.com|thatmortgagecouple\.pages\.dev/, (r) => r.abort());
  await p.route("**/rest/v1/**", (r) => J(r, []));
  await p.route("**/functions/v1/**", (r) => J(r, {}));
}
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  const link = async (road, extra = {}) => {
    const phone = !extra.wide, ctx = await b.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1366, height: 900 }, deviceScaleFactor: 2, timezoneId: "America/Denver", ...(phone ? { isMobile: true, hasTouch: true } : {}) });
    const p = await ctx.newPage(); p.on("pageerror", (e) => { fail++; console.log("FAIL page error:", e.message); });
    await p.clock.setFixedTime(extra.now || NOW); await serve(p);
    await p.route("**/rest/v1/rpc/get_shared_comparison", (r) => J(r, [{ client_name: extra.name || "Jane & Sam Sample", title: extra.title || "Purchase Options: 30 Yr Fixed", data: sample("info" in extra ? extra.info : R0), updated_at: "2026-12-20T12:00:00Z" }]));
    await p.route("**/rest/v1/rpc/get_client_road", (r) => extra.err ? r.fulfill({ status: 404, contentType: "application/json", body: '{"message":"no function"}' }) : J(r, road));
    await p.goto(`https://compare.thatmortgagecouple.com/workspace.html?c=${TOKEN}&notrack=1${extra.q || ""}`);
    await p.waitForFunction(() => !document.body.classList.contains("locked") && document.getElementById("ifName").textContent); await p.waitForTimeout(500);
    p.done = () => ctx.close(); p.t = async (s) => ((await p.$(s)) ? (await p.innerText(s)).replace(/\s+/g, " ") : ""); return p;
  };
  const want = [["You're under contract", 1, 1], ["Your loan papers are ready", 1, 2], ["The lender has your loan", 2, 3], ["You're approved, with a few last items", 2, 4], ["You're clear to close", 4, 5], ["Your closing papers are ready", 4, 5], ["You signed", 4, 5]];
  for (let i = 0; i < want.length; i++) {
    const p = await link(upto(i + 1), i > 3 ? { now: new Date(H[i].at) } : {}), [h, line, lit] = want[i];
    ok((await p.t(".intro h1")).startsWith(h), `${H[i].s}: "${h}"`);
    ok(await p.locator("#roadSec li.dn").count() === line && await p.locator(".road-art rect.on").count() === lit, `${H[i].s}: ${line} done, ${lit} windows lit`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${H[i].s}: fits a phone`);
    if (i === 3) {
      ok(/Under contract Dec 11 Loan papers Dec 17 Lender review Last items Clear to close Keys Fri, Jan 8/.test(await p.t("#roadSec ol")), "dates on each step");
      ok(/Jane & Sam · 123 Main St/.test(await p.t(".intro")) && /✓ ?Newest bank statement/.test(await p.t("#roadSec ul")), "address and checked-off item");
      ok(!(await p.isVisible("#answerSec")) && await p.isVisible("#introTeam") && await p.isVisible(".disclosure"), "plan folded; team and disclosures stay");
      ok(!(await p.isVisible(".pc-btn")), "the Ask button waits with the plan");
      await p.screenshot({ path: `${OUT}/approved-phone.png`, fullPage: true });
      await p.click("#roadMore"); await p.waitForTimeout(700);
      ok(await p.isVisible("#answerSec") && await p.isVisible("#toolMenu") && await p.isVisible(".pc-btn"), "plan and Ask open"); await p.screenshot({ path: `${OUT}/plan-open-phone.png` });
      ok((await p.t(".intro h1")).startsWith("You're approved"), "header stays on the road with the plan open");
      await p.click("#roadMore"); ok(!(await p.isVisible("#answerSec")), "plan folds again");
    }
    if (i === 0) ok(/Under contract Dec 11 Loan papers Next Lender review/.test(await p.t("#roadSec ol")), "under contract is checked off, loan papers are next");
    if (i === 1) ok(/Loan papers Now/.test(await p.t("#roadSec ol")), "loan papers stay Now until they're done");
    if (i === 4) { ok(/Lender review Jan 4 Clear to close Jan 4 Keys Fri, Jan 8/.test(await p.t("#roadSec ol")), "clear to close is checked off, keys are up with the closing date"); ok(/Before you wire money/.test(await p.t(".road .tip")), "wire warning at clear to close"); await p.screenshot({ path: `${OUT}/clear-phone.png`, fullPage: true }); }
    await p.done();
  }
  let p = await link(upto(4), { wide: true }); await p.screenshot({ path: `${OUT}/approved-computer.png`, fullPage: true }); await p.done();
  for (const wide of [false, true]) {
    p = await link(upto(8), { wide, now: new Date("2027-01-09T18:00:00Z") });
    ok(await p.t(".intro h1") === "Welcome home, Jane and Sam." && /123 Main St is yours/.test(await p.t(".intro")), "funded: welcome home");
    ok(/You closed on your home in Aurora, Colorado\./.test(await p.t("#roadSec")) && await p.getAttribute("#roadReview", "href") === "https://g.page/r/CddKteOl_p4LEBM/review", "funded: their city and the review button");
    ok(!/5.star|five.star|mention|include|gift|happy with/i.test(await p.t("#roadSec")), "review request suggests no wording, rating or perk");
    ok(/Usually March 1/.test(await p.t("#roadSec")) && !/home report/i.test(await p.t("#roadSec")), "first payment; no home report promised yet");
    await p.screenshot({ path: `${OUT}/closing-day-${wide ? "computer" : "phone"}.png`, fullPage: true }); await p.done();
  }
  p = await link(upto(8, { use: "Investment", city: null, state: null }), { info: undefined }); ok(await p.t(".intro h1") === "Congratulations, Jane and Sam." && /You closed on your place\./.test(await p.t("#roadSec")), "investment, no city"); await p.done();
  p = await link(upto(8, { refi: true }), { title: "Refinance Options: 30 Yr Fixed" }); ok(await p.t(".intro h1") === "Your refinance is done, Jane and Sam." && !/keys|new home/i.test(await p.t("#roadSec")), "refinance: no keys on the closing page"); await p.done();
  p = await link(upto(3, { refi: true }), { title: "Refinance Options: 30 Yr Fixed" }); ok(!/keys|contract/i.test(await p.t("#roadSec")) && /Application/.test(await p.t("#roadSec")), "refinance: no keys on the road"); await p.done();
  p = await link(upto(4), { info: undefined }); ok(!/need from you/.test(await p.t("#roadSec")) && !/Jan 8/.test(await p.t("#roadSec")), "nothing typed: no needs box, no closing date"); await p.done();
  p = await link({ steps: H.slice(4, 5), refi: false }, { info: undefined, now: new Date("2027-01-05T18:00:00Z") }); ok(/Lender review Done Clear to close Jan 4 Keys Next/.test(await p.t("#roadSec ol")), "clear to close with no earlier dates and no closing date"); await p.done();
  p = await link(upto(4), { info: { close: "2026-12-20" } }); ok(!/Dec 20/.test(await p.t("#roadSec")), "a passed closing date is hidden"); await p.done();
  p = await link(upto(4), { info: { need: [{ t: '<img src=x onerror="window.bad=1">', done: false }] } }); ok(!(await p.evaluate(() => window.bad)) && /<img/.test(await p.t("#roadSec")), "typed text is shown as text"); await p.done();
  for (const [m, road, x] of [["before a contract", null, {}], ["switched off", upto(4), { info: { show: false } }], ["database not updated yet", null, { err: 1 }]]) { p = await link(road, x); ok(!(await p.$("#roadSec")) && await p.isVisible("#answerSec"), `${m}: the usual link`); await p.done(); }
  p = await link(upto(4), { q: "&t=t2" }); ok(await p.isVisible("#amortSec"), "a link to one tab opens the plan"); await p.done();
  p = await link(upto(4)); await p.evaluate(() => showLive(true)); await p.waitForTimeout(100); ok(await p.isVisible("#answerSec"), "presenting live opens the plan"); await p.done();

  // Staff
  const user = { id: "00000000-0000-4000-8000-000000000001", email: "staff@example.com", aud: "authenticated", role: "authenticated" };
  const row = { id: "aaaaaaaa-0000-4000-8000-000000000001", client_name: "Jane & Sam Sample", client_code: "TMC-1042", title: "Purchase Options: 30 Yr Fixed", notes: null, shared: true, share_token: TOKEN, updated_at: "2026-12-20T12:00:00Z", data: sample(undefined), arive: { status: "APPROVED_WITH_CONDITION", statusLabel: "Conditional Approval", receivedAt: H[3].at, history: [{ s: "PREAPPROVED", at: "2026-12-01T00:00:00Z" }, ...H.slice(0, 4)], loan: { refinance: false }, property: { city: "Aurora", state: "CO" } } };
  const staff = async (row, now) => {
    const ctx = await b.newContext({ viewport: { width: 1366, height: 1000 }, deviceScaleFactor: 2, timezoneId: "America/Denver" }), p = await ctx.newPage(), saves = [];
    p.on("pageerror", (e) => { fail++; console.log("FAIL page error:", e.message); });
    await serve(p);
    await p.route("**/auth/v1/**", (r) => J(r, user)); await p.route("**/rest/v1/rpc/is_staff", (r) => J(r, true));
    await p.route("**/rest/v1/comparisons**", (r) => { const q = r.request(); if (q.method() === "PATCH") { const x = JSON.parse(q.postData()); saves.push(x); return J(r, { ...row, ...x }); } return J(r, /id=eq\./.test(q.url()) ? row : [{ ...row, data: undefined }]); });
    await p.addInitScript(([user, off]) => { const D = Date.now; Date.now = () => D() + off; const RD = Date; window.Date = class extends RD { constructor(...a) { a.length ? super(...a) : super(RD.now()); } }; localStorage.setItem("sb-qrtyewmkarwtphcoqlko-auth-token", JSON.stringify({ access_token: "x.y.z", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user })); }, [user, now - Date.now()]);
    await p.goto("https://compare.thatmortgagecouple.com/workspace.html");
    await p.waitForSelector("#list [data-id]", { state: "attached" }); await p.click("#whoBtn"); await p.click("#list [data-id]");
    await p.waitForFunction(() => typeof current !== "undefined" && current && current.id); await p.click("#waMore"); await p.click("#waFile"); await p.evaluate(() => { document.getElementById("fileDet").open = true; });
    return { p, saves, done: () => ctx.close() };
  };
  let s = await staff(row, NOW.getTime()); p = s.p; await p.waitForSelector("#rsText");
  ok(/says “You're approved/.test(await p.textContent("#roadBox .rs-h")) && await p.isHidden("#rsWarn"), "staff: shows the step, no nudge after 5 days");
  await p.fill("#rsClose", "2027-01-08"); await p.fill("#rsAddr", "123 Main St");
  await p.click('[data-add="Newest bank statement"]'); await p.fill("#rsNew", "Gift letter"); await p.press("#rsNew", "Enter"); await p.check('[data-n="0"]');
  ok(/approved your loan.*need from you.*\?c=1111/.test(await p.textContent("#rsText")), "staff: text to copy, with the link");
  await p.locator("#roadBox").screenshot({ path: `${OUT}/staff.png` });
  await p.waitForTimeout(6500);
  const got = (s.saves.filter((x) => x.data && x.data.road).pop() || { data: {} }).data.road;
  ok(got && got.close === "2027-01-08" && got.addr === "123 Main St" && got.need.length === 2 && got.need[0].done && !got.need[1].done, "staff: saved with the client");
  await p.uncheck("#rsShow"); ok(await p.evaluate(() => file.road.show === false), "staff: can switch it off"); await s.done();
  s = await staff(row, Date.parse("2027-01-05T18:00:00Z")); await s.p.waitForSelector("#rsText"); ok(/No change in Arive for 13 days/.test(await s.p.textContent("#rsWarn")), "staff: nudge when Arive goes quiet"); await s.done();
  s = await staff({ ...row, arive: { status: "PREAPPROVED", receivedAt: H[0].at } }, NOW.getTime()); await s.p.waitForTimeout(500); ok(await s.p.isHidden("#roadBox"), "staff: hidden before a contract"); await s.done();
  await b.close(); console.log(fail ? `\n${fail} FAILED` : "\nall passed"); process.exit(fail ? 1 : 0);
})();
