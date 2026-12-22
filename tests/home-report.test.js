// Run: node tests/home-report.test.js   (free: no AI, no database; uses the pre-installed Playwright)
// The home report (David 2026-12-21): the numbers in home-report-math.js, the client's page on a phone and a computer for every
// made-up client in SQL 032, what it saves, and Stephanie's list.
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const H = require("../home-report-math.js"), ROOT = path.join(__dirname, ".."), OUT = process.env.SHOTS_DIR || "";
let fail = 0; const ok = (c, m) => { if (!c) fail++; console.log(c ? "ok  " : "FAIL", m); }, near = (a, b, t = 1) => Math.abs(a - b) <= t;
const sql = fs.readFileSync(path.join(ROOT, "supabase/032_home_reports.sql"), "utf8"), rows = {};
for (const m of sql.matchAll(/^\('(\w+)', '([^']+)', '(\w)', '([^']+)', '(\{.*?\})', '(\{.*?\})'\)/gm)) rows[m[1]] = { id: m[1], token: `00000000-0000-4000-8000-${Buffer.from(m[1].slice(0, 6).padEnd(6, "0")).toString("hex")}`, sample: true, first_name: m[2], last_initial: m[3], street: m[4], facts: JSON.parse(m[5]), state: JSON.parse(m[6]), review: null };
const J = rows.jane.facts, M = 7.15;

ok(Object.keys(rows).length === 7, "seven made-up clients");
ok(near(H.payment(360000, 3.125, 30), 1542.15) && H.paidMonths(J) === 60 && near(H.owed(J, 60), 320788), "payment and balance after 60 payments");
{ const v = H.view(J, {}, M); ok(near(v.yours, 291212) && near(v.parts.down + v.parts.paid + v.parts.grew, v.yours) && near(v.step, 705) && near(v.room, 168812), "what's theirs splits into down + paid + grew"); }
{ const x = H.extra(J, {}, 200); ok(x.months === 48 && near(x.interest, 25234, 2), "$200 extra: 4 years sooner, about $25,000 less interest"); }
ok(H.extra(J, {}, 0).months === 0 && H.payoff(300000, 6, 1000) === null, "no extra changes nothing; a payment under the interest never pays off");
{ const s = { bal: 300000, bal_at: "2026-10-05" }, v = H.view(J, s); ok(v.owe < 300000 - 2000 && v.owe > 300000 - 3000, "a typed balance keeps coming down with each payment"); ok(H.view(J, { bal: 999999 }).owe === 360000, "a typed balance is never more than the loan"); }
ok(H.ahead(J, { plan: 300, plan_at: "2026-04-12" }) === 0 + H.ahead(J, { plan: 300, plan_at: "2026-04-01" }) && H.ahead(J, { plan: 300, plan_at: "2026-04-12" }) >= 2 && H.ahead(J, { plan: 300, plan_at: "2027-01-01" }) === 0, "a plan shows months ahead only after a month has passed");
{ const m = H.milestone(J, {}); ok(m.goal === 300000 && m.at === "2029-06", "next milestone: under $300,000 in June 2029"); }
ok(H.refi({ loan: 1, rate: 3 }, M) === "keep" && H.refi({ loan: 1, rate: 7.99 }, M) === "look" && H.refi({ loan: 1, rate: 7.2 }, M) === "wait" && H.refi({ rate: 3 }, M) === "" && H.refi(J, 0) === "", "refinance line: keep, look, wait, or nothing when unknown");
{ const f = rows.marcus.facts; ok(H.view(f, {}).insurance === "wait" && H.insurance({ mi: "conv", price: 450000 }, 360000, 450000, 5) === "ask" && H.insurance({ mi: "conv", price: 450000 }, 370000, 500000, 23) === "wait" && H.insurance({ mi: "conv", price: 450000 }, 370000, 500000, 30) === "ask" && H.insurance({ mi: "fha" }, 1, 9, 99) === "fha", "mortgage insurance rules"); }
ok(/14% under what they paid 8 months ago/.test(H.holdReason(rows.sam.facts)) && !H.holdReason(J) && /moved 10% down/.test(H.holdReason({ ...J, last_value: 680000 })) && H.holdReason({ ...J, value: 0 }), "odd values wait for Stephanie");
ok(H.call(J, { answer: "move" }, [], M).when === "Today" && /3 different months/.test(H.call(J, {}, ["2026-10-02", "2026-11-02", "2026-12-02"].map((d) => ({ kind: "extra", created_at: d })), M).why) && !H.call(J, {}, [], M) && /refinance/.test(H.call(rows.rivera.facts, {}, [], M).why), "who to call, and why");

const TYPES = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".jpg": "image/jpeg" }, URLB = "https://compare.thatmortgagecouple.com/";
async function open(browser, vp, staff) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: OUT ? 2 : 1 }), page = await ctx.newPage(), saved = [], evs = []; page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => ok(false, "page error: " + e.message));
  const J = (r, x) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(x) });
  await page.route(URLB + "**", (r) => { const f = path.join(ROOT, new URL(r.request().url()).pathname); fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || "text/plain", body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: "" }); });
  await page.route("**/cdn.jsdelivr.net/npm/@supabase/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: fs.readFileSync("/tmp/sbjs/package/dist/umd/supabase.js") }));
  if (!OUT) await page.route(/fonts\.(googleapis|gstatic)\.com|pages\.dev/, (r) => r.abort());
  const live = JSON.parse(JSON.stringify(rows));
  await page.route("**/rest/v1/**", (r) => {
    const u = r.request().url(), b = JSON.parse(r.request().postData() || "{}"), row = Object.values(live).find((x) => x.token === b.p_token);
    if (u.includes("rpc/home_report_save")) { saved.push([b.p_kind, b.p_value]); evs.push({ report_id: row.id, kind: b.p_kind, detail: b.p_value, created_at: new Date().toISOString() }); if (b.p_kind === "answer") row.state.answer = b.p_value; if (b.p_kind === "plan") Object.assign(row.state, { plan: +b.p_value, plan_at: "2026-12-21" }); return J(r, { ok: true }); }
    if (u.includes("rpc/home_report")) return J(r, row ? { first_name: row.first_name, street: row.street, facts: row.facts, state: row.state, sample: true } : null);
    if (u.includes("rpc/is_staff")) return J(r, true);
    if (u.includes("home_report_events")) return J(r, evs);
    if (u.includes("home_reports")) { if (r.request().method() === "PATCH") { saved.push(["review", b.review]); return r.fulfill({ status: 204, body: "" }); } return J(r, Object.values(live)); }
    return J(r, []);
  });
  await page.route("**/auth/v1/**", (r) => J(r, {}));
  if (staff) await page.addInitScript(() => localStorage.setItem("sb-qrtyewmkarwtphcoqlko-auth-token", JSON.stringify({ access_token: "x.y.z", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: "1", email: "staff@example.com" } })));
  return { ctx, page, saved };
}
const slide = (page, id, v) => page.evaluate(([id, v]) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); }, [id, v]);
(async () => {
  const browser = await chromium.launch();
  for (const [size, vp] of [["phone", { width: 390, height: 844 }], ["computer", { width: 1280, height: 860 }]]) for (const k of Object.keys(rows)) {
    const { ctx, page } = await open(browser, vp); await page.goto(`${URLB}home-report.html#${rows[k].token}`); await page.waitForSelector("#page:not([hidden])");
    const t = await page.innerText("#page"), wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(wide <= 0 && !/NaN|undefined|null|Infinity|\$-/.test(t) && /Equal Housing Lender/.test(t), `${k} on a ${size}: fits, no broken numbers, disclosures there`);
    if (k === "jane") ok(/You own a little more of Main St\./.test(t) && /\$291,000/.test(t) && /Your 3\.125% is a keeper/.test(t) && /Last time you tried \$200/.test(t), "jane: what changed, what's hers, her rate, what she tried");
    if (k === "dana") ok(/still ahead/.test(t) && /less than last month, and/.test(t) && /ahead\./.test(t) && /Your payoff plan/.test(t), "dana: a dip said plainly, and her plan's progress");
    if (k === "tom") ok(/Let's find out/.test(t) && !(await page.isVisible("#cExtra")) && !(await page.isVisible("#split")), "tom: no loan known, so no made-up equity");
    if (k === "lee") ok(!/borrow about/.test(t), "lee: no second loan idea in Texas");
    if (k === "rivera") ok(/worth a look/.test(t) && !/won't pitch/.test(t), "ana: a high rate says it's worth a look");
    if (k === "marcus") ok(/mortgage insurance/.test(t) && !/borrow about/.test(t), "marcus: mortgage insurance instead of borrowing");
    if (k === "sam") ok(/first home report/.test(t) && /−\$85,000/.test(t), "sam: a first report, and a drop shown honestly");
    if (OUT) await page.screenshot({ path: `${OUT}/${k}-${size}.png`, fullPage: true });
    await ctx.close();
  }
  { const { ctx, page, saved } = await open(browser, { width: 1280, height: 860 }); await page.goto(`${URLB}home-report.html#${rows.jane.token}`); await page.waitForSelector("#page:not([hidden])");
    await page.waitForTimeout(400); ok(saved.length === 0, "just loading the page (an email scanner) counts as nothing");
    await page.click('[data-a="move"]'); await slide(page, "x", 300); await slide(page, "x", 400); await page.waitForTimeout(1100); await page.click("#keep"); await page.waitForTimeout(200);
    ok(saved.filter((s) => s[0] === "visit").length === 1 && saved.filter((s) => s[0] === "extra").length === 1 && saved.some((s) => s[0] === "extra" && s[1] === "400") && saved.some((s) => s[0] === "plan" && s[1] === "400") && saved.some((s) => s[1] === "move"), "saves the visit once, the last slider spot, the plan and the answer");
    ok(/tool=keep/.test(await page.getAttribute("#kos", "href")) && await page.isVisible("#kos"), "maybe a move offers keep or sell with their numbers");
    await page.click("#balSum"); await page.fill("#bal", "500000"); ok(/more than the \$360,000/.test(await page.textContent("#balMsg")), "a balance over the loan is questioned, not used");
    await page.fill("#bal", "300,000"); ok(/\$312,000/.test(await page.textContent("#eq")), "a typed balance changes what's theirs");
    await page.reload(); await page.waitForSelector("#page:not([hidden])"); ok(/Your payoff plan/.test(await page.textContent("#xh")) && /This is your plan/.test(await page.textContent("#keep")), "the plan is there next time");
    await page.goto(`${URLB}home-report.html#00000000-0000-4000-8000-ffffffffffff`); await page.waitForSelector("#oops:not([hidden])"); ok(/isn't working/.test(await page.textContent("#oops")), "a wrong link says so");
    await ctx.close(); }
  { const { ctx, page, saved } = await open(browser, { width: 390, height: 844 }); let calls = 0; page.on("request", (q) => { if (/rest\/v1/.test(q.url())) calls++; });
    await page.goto(`${URLB}home-report.html#example`); await page.waitForSelector("#page:not([hidden])"); await page.click('[data-a="move"]'); await slide(page, "x", 400); await page.click("#keep"); await page.waitForTimeout(1200);
    const t = await page.innerText("#page"); ok(!calls && !saved.length && /In your own report, Stephanie would see/.test(t) && /we'd save this/.test(t) && !/Stephanie can see what you try|will reach out/.test(t) && !(await page.isVisible("#prefs")) && await page.isVisible("#sample"), "the public example works, never touches the database, and promises nothing");
    await ctx.close(); }
  for (const vp of [{ width: 390, height: 844 }, { width: 1280, height: 860 }]) { const { ctx, page, saved } = await open(browser, vp, true); await page.goto(`${URLB}home-reports.html`); await page.waitForSelector("#list .hr-row");
    const t = await page.innerText("#list"); ok(/Worth a call[\s\S]*Ana R\.[\s\S]*Check before it goes[\s\S]*Sam P\.[\s\S]*Everyone else/.test(t) && !/NaN|undefined/.test(t) && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Stephanie's list at ${vp.width}px`);
    if (OUT) await page.screenshot({ path: `${OUT}/list-${vp.width}.png`, fullPage: true });
    await page.click('[data-r="skip"]'); await page.waitForFunction(() => /Skipped/.test(document.querySelector("#list").textContent)); ok(saved.some((s) => s[0] === "review" && s[1] === "skip"), "skip is saved, and can be undone"); await ctx.close(); }
  await browser.close(); console.log(fail ? `\n${fail} failed` : "\nAll passed"); process.exit(fail ? 1 : 0);
})();
