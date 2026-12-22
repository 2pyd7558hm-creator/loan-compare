// Run: node tests/decide-together.test.js   (free: no AI, no database; uses the pre-installed Playwright)
// "Decide together" on client links (David 2026-12-22), with two phones sharing one pretend database:
//   1. Maya starts, Chris joins from the link; nobody sees the other's answers until both are done.
//   2. Which home: 10 points, words first, their own homes and payments. The extra money: shared plan needs both yeses.
//   3. An edit clears the yeses; one phone for two works; "It's just me" stays on the phone; staff devices send nothing.
//   4. The payoff math matches the standard loan formula. Nothing is wider than a phone.
// Uses the same rules as the server (the tg* functions in draft-reader), read from that file.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), ts = require("node:module");
const { fileOf, serve, ok, failed } = require("./cards.test.js");
const OUT = process.env.SHOTS || "/tmp/together"; fs.mkdirSync(OUT, { recursive: true });
const TOKEN = "11111111-2222-4333-8444-555555555555", URL0 = "https://compare.thatmortgagecouple.com/workspace.html?c=" + TOKEN;
// The real server turn, with a pretend table under it
const src = fs.readFileSync(path.join(__dirname, "../supabase/functions/draft-reader/index.ts"), "utf8");
const part = src.slice(src.indexOf("export const TG_ITEMS"), src.indexOf("async function moreEmail(")).replace(/export /g, "");
const js = ts.stripTypeScriptTypes(part);
function server() {
  const db = { row: null, mails: [], calls: [] };
  const admin = { from: (t) => {
    let f = [], up = null, ins = null, del = false; const hit = () => db.row && f.every(([k, v]) => (k === "comparison_id" ? true : v === null ? db.row[k] == null : db.row[k] === v));
    const run = () => { if (t === "comparisons") return { data: { id: "x", client_name: "Jane Sample", client_code: "TMC-1042" } };
      if (ins) { if (db.row) return { error: 1 }; db.row = { key_a: crypto.randomUUID(), key_b: null, homes: null, money: null, a_home: null, b_home: null, a_money: null, b_money: null, ours: null, rev: 0, a_ok: null, b_ok: null, sent: null, ...ins }; return { data: { ...db.row } }; }
      if (del) { db.row = null; return {}; }
      if (up) { if (!hit()) return { data: null }; Object.assign(db.row, JSON.parse(JSON.stringify(up))); return { data: { ...db.row } }; }
      return { data: db.row ? JSON.parse(JSON.stringify(db.row)) : null }; };
    const q = { select: () => q, eq: (k, v) => (f.push([k, v]), q), is: (k, v) => (f.push([k, v]), q), update: (x) => ((up = x), q), insert: (x) => ((ins = x), q), delete: () => ((del = true), q), maybeSingle: async () => run(), single: async () => run(), then: (a) => a(run()) };
    return q; } };
  const turn = new Function("Deno", "PUBLIC_ORIGINS", "UUID", "createClient", "sendMail", "commas", js + ";return togetherTurn")({ env: { get: () => "x" } }, ["o"], /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, () => admin, async (to, m) => (db.mails.push(m), true), (n) => Math.round(n).toLocaleString("en-US"));
  return { db, turn: (b) => turn("o", b, (x) => x) };
}
const HOMES = [{ address: "12 Elm St, Parker, CO 80134", price: 465000, taxes: 3720, hoa: 0, credit: 0, credit_use: "costs", buydown: "none", look: { style: "house", stories: 2, color: "blue" } }, { address: "9 Oak Ct, Parker, CO 80134", price: 515000, taxes: 4120, hoa: 0, credit: 0, credit_use: "costs", buydown: "none", look: { style: "ranch", garage: 2, color: "tan" } }];
async function phone(browser, S, o = {}) {
  const ctx = await browser.newContext({ viewport: o.wide ? { width: 1280, height: 900 } : { width: 390, height: 844 }, deviceScaleFactor: 2, ...(o.wide ? {} : { isMobile: true, hasTouch: true }) });
  const page = await ctx.newPage(); page.setDefaultTimeout(9000); page.on("pageerror", (e) => ok(false, "page error: " + e.message)); await serve(page);
  await page.route("**/functions/v1/**", async (r) => { const b = JSON.parse(r.request().postData() || "{}"), J = (x) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(x) });
    if (b.mode === "homes") return J({ homes: o.homes || HOMES, loan: 0 }); if (b.mode !== "together") return J({});
    S.db.calls.push(b); return J(await S.turn(b)); });
  await page.route("**/rest/v1/rpc/get_shared_comparison", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ client_name: "Jane Sample", title: o.title || "Purchase Options", data: fileOf(["a", "b"], {}), updated_at: "2026-12-20T12:00:00Z" }]) }));
  await page.goto(URL0 + (o.q || "")); await page.waitForSelector("#introTogether button", { state: "attached", timeout: 15000 }); await page.waitForTimeout(500);
  const tap = async (a, n = 1) => { for (let i = 0; i < n; i++) await page.click(`#dtg [data-dt="${a}"]`); await page.waitForTimeout(120); };
  const at = async (a, k) => { await page.click(`#dtg [data-dt="${a}"][data-k="${k}"]`); };
  return { page, ctx, tap, at, text: () => page.evaluate(() => document.getElementById("dtIn").innerText.replace(/\s+/g, " ")), shot: (n) => page.evaluate(() => { const d = document.getElementById("dtg"); d.scrollTop = 0; }).then(() => page.locator("#dtg .dt-box").screenshot({ path: `${OUT}/${n}.png` })), fits: () => page.evaluate(() => { const d = document.getElementById("dtg"); return d.scrollWidth <= d.clientWidth && document.documentElement.scrollWidth <= innerWidth; }) };
}
const debt = async (p, i, b, r, y) => { await p.page.fill(`[data-dd="${i},bal"]`, b); await p.page.fill(`[data-dd="${i},rate"]`, r); await p.page.fill(`[data-dd="${i},pay"]`, y); };
const E = "12 Elm St, Parker, CO 80134|465000", K = "9 Oak Ct, Parker, CO 80134|515000";
(async () => {
  const browser = await chromium.launch();
  await Promise.all([(async () => { // two phones
    const S = server(), m = await phone(browser, S);
    await m.page.locator("#nextLook").screenshot({ path: OUT + "/0-card.png" });
    await m.page.click("#introTogether button"); await m.page.waitForSelector("#dtA"); await m.tap("start"); ok(/Add both first names/.test(await m.text()), "asks for both names");
    await m.page.fill("#dtA", "Maya"); await m.page.fill("#dtB", "Chris"); await m.tap("start"); await m.page.waitForSelector('[data-dt="go,home"]'); await m.shot("1-hub");
    const sms = await m.page.getAttribute('#dtg .dt-card a[href^="sms"]', "href"); ok(decodeURIComponent(sms).includes(URL0 + "&together=1"), "the text carries their link");
    await m.tap("go,home"); await m.tap("picked"); await m.page.waitForSelector('[data-dt="p,pay,1"]');
    await m.tap("p,pay,1", 4); await m.tap("p,commute,1", 3); await m.at("w,commute", E); await m.tap("p,yard,1", 1); await m.at("w,yard", K); await m.tap("p,school,1", 2); await m.shot("2-points");
    ok(/12 Elm St, by \$\d+ a month/.test(await m.text()), "the payment is filled in for them");
    await m.tap("done"); ok(/as soon as Chris is done/.test(await m.text()), "Maya waits"); await m.shot("3-wait");
    const c = await phone(browser, S, { q: "&together=1" }); await c.page.waitForSelector('[data-dt="join"]'); await c.shot("4-join"); await c.tap("join"); await c.page.waitForSelector('[data-dt="go,home"]');
    ok(/Maya is done. Your turn/.test(await c.text()), "Chris is told it's their turn, not what Maya said");
    const seen = await S.turn({ mode: "together", token: TOKEN, action: "load", key: S.db.row.key_b }); ok(!seen.other.home && !JSON.stringify(seen).includes('"commute":3'), "the server holds Maya's answers back");
    const nokey = JSON.stringify(await S.turn({ mode: "together", token: TOKEN, action: "load" })); ok(!/home|key|commute/.test(nokey), "no key, no answers: " + nokey);
    ok(!(await S.turn({ mode: "together", token: TOKEN, action: "join" })).key, "a taken seat can't be taken again");
    await c.tap("go,home"); await c.tap("p,pay,1", 2); await c.tap("p,commute,1"); await c.at("w,commute", E); await c.tap("p,yard,1", 4); await c.at("w,yard", K); await c.tap("p,school,1", 2); await c.tap("p,room,1"); await c.at("w,room", K); await c.tap("done");
    await c.page.waitForSelector(".dt-sc"); const t = await c.text(); await c.shot("5-home-together");
    ok(/You both want a lower payment and the right schools\. Maya leans toward 12 Elm St\. Chris leans toward 9 Oak Ct\./.test(t), "words first: " + t.slice(0, 160)); ok(/It comes down to the lower payment or the yard/.test(t), "what it comes down to"); ok(!/of 10|undefined|NaN/.test(t), "no score headline");
    ok(/Maya, ask Chris What do you picture happening in that yard/.test(t), "each asks about the other's reason");
    await m.page.waitForSelector(".dt-sc", { timeout: 9000 }); ok(true, "Maya's phone opens by itself");
    await c.tap("send,pay"); ok(S.db.mails.length === 1 && /9 Oak Ct \(\$515,000\)/.test(S.db.mails[0].text) && !/yard|commute/.test(S.db.mails[0].text), "Stephanie gets the question, not their answers");
    // the extra money
    await m.tap("hub"); await m.tap("go,money"); await debt(m, 0, "8,400", "22.9", "100"); await m.tap("setup"); ok(/doesn't cover/.test(await m.text()), "a payment under the interest is caught");
    await debt(m, 0, "8,400", "22.9", "250"); await m.tap("debt-add"); await debt(m, 1, "14,200", "8.9", "430"); await m.shot("6-setup"); await m.tap("setup"); await m.page.waitForSelector('[data-dt="m,me,d0,25"]');
    await m.tap("m,me,d0,25", 6); await m.tap("m,me,house,25", 4); await m.tap("m,me,save,25", 2); await m.tap("m,me,life,25", 8); await m.shot("7-split"); await m.tap("done");
    await c.tap("hub"); await c.tap("go,money"); await c.page.waitForSelector('[data-dt="m,me,d0,25"]'); await c.tap("m,me,d0,25", 12); await c.tap("m,me,house,25", 4); await c.tap("m,me,save,25", 4); await c.tap("done"); await c.page.waitForSelector(".dt-ours"); await m.page.waitForSelector(".dt-ours", { timeout: 9000 });
    const n = await c.text(); await c.shot("8-money-together"); ok(/You already agree on \$300 of the \$500\. Only \$200 left/.test(n), "agreement first"); ok(n.indexOf("Still buying?") < n.indexOf("A plan in the middle") && n.indexOf("Still buying?") > 0, "the buying warning is near the top");
    ok(!(await c.page.isVisible(".dt table")), "the side by side is behind a tap");
    ok(await c.fits(), "nothing wider than the phone"); await c.page.click(".dt summary"); await c.page.waitForTimeout(100); await c.page.evaluate(() => document.querySelector("#dtg table").scrollIntoView({ block: "center" })); await c.page.screenshot({ path: `${OUT}/9-table-view.png` }); ok(await c.fits() && await c.page.$$eval("#dtg table :is(td, th)", (e) => e.every((x) => x.scrollWidth <= x.clientWidth + 1)), "table fits, no words overlap: " + await c.page.evaluate(() => [...document.querySelectorAll("#dtg *")].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 4).map((e) => e.tagName + "." + e.className + " " + Math.round(e.getBoundingClientRect().right)).join(", "))); await c.shot("9-table");
    ok(!(await c.page.$('[data-dt="yes,a"]')), "Chris can't say yes for Maya");
    await c.tap("yes,b"); await m.page.waitForFunction(() => /✓ Works for Chris/.test(document.getElementById("dtIn").innerText), null, { timeout: 9000 }); await m.tap("yes,a"); await m.page.waitForSelector('[data-dt="send,plan"]');
    await m.tap("adjust"); await m.tap("m,ours,life,-25"); await m.tap("m,ours,save,25"); await m.page.waitForTimeout(1100); ok(S.db.row.b_ok === null && !(await m.page.$('[data-dt="send,plan"]')), "moving the plan clears both yeses");
    ok((await S.turn({ token: TOKEN, action: "send", kind: "plan", key: S.db.row.key_a })).error === "bad", "an unagreed plan can't be sent");
    await m.tap("yes,a"); await c.page.waitForFunction(() => /\$100/.test(document.querySelector(".dt-ours").innerText) && /✓ Works for Maya/.test(document.getElementById("dtIn").innerText), null, { timeout: 9000 }); await c.tap("yes,b"); await c.tap("send,plan");
    ok(S.db.mails.length === 2 && /\$225 on the credit card \(\$8,400 at 22\.9%, \$250\/mo now\)/.test(S.db.mails[1].text), "Stephanie gets the agreed plan"); await c.shot("10-agreed");
    ok(!/lender|account|income/i.test(JSON.stringify(S.db.row)), "only the basics are kept");
    // math against the standard formula
    const x = await c.page.evaluate(() => { const M = { amount: 500, debts: [{ kind: "card", bal: 8400, rate: 22.9, pay: 250 }] }, H = { bal: 418500, rate: 7.375, term: 30, pay: 418500 * (7.375 / 1200) / (1 - Math.pow(1 + 7.375 / 1200, -360)) }; return { o: tmcTogetherMath.outcome(M, H, { d0: 225, house: 100 }, 0), p: H.pay }; });
    const nper = (b, r, p) => Math.ceil(-Math.log(1 - b * r / p) / Math.log(1 + r) - 1e-9); ok(x.o.end.d0 === nper(8400, 0.229 / 12, 475) && x.o.end.house === nper(418500, 0.07375 / 12, x.p + 100), "payoff months match the formula: " + JSON.stringify(x.o));
    await c.page.reload(); await c.page.waitForSelector(".dt-q"); ok(/Hi Chris/.test(await c.text()) && /See where you agree/.test(await c.text()), "still there after a reload");
    await c.tap("reset"); await c.tap("reset-yes"); await c.page.waitForSelector("#dtA"); ok(S.db.row === null, "Start over erases it"); await m.page.waitForSelector("#dtA", { timeout: 9000 }); /* it notices by itself */ ok(true, "and Maya's phone knows");
  })(),
  (async () => { // one phone, computer, just me
    const S = server(), p = await phone(browser, S, { wide: true }); await p.page.click("#introTogether button"); await p.page.fill("#dtA", "Sam"); await p.page.fill("#dtB", "Alex"); await p.tap("start"); await p.tap("go,home"); await p.tap("picked");
    await p.tap("p,pay,1", 10); await p.tap("done"); await p.tap("pass"); ok(/Hi Alex|Just for Alex|What matters most/.test(await p.text()) && !/Nice, Sam/.test(await p.text()), "one phone: Alex's turn");
    if (await p.page.$('[data-dt="go,home"]')) await p.tap("go,home"); ok(!/You both/.test(await p.text()), "Sam's answers aren't shown"); await p.tap("p,pay,1", 10); await p.tap("done"); await p.page.waitForSelector(".dt-sc"); const t = await p.text(); ok(/You both want a lower payment\. You both lean toward 12 Elm St/.test(t) && !/undefined|NaN/.test(t), "same answers: " + t.slice(0, 120)); await p.shot("11-computer-home");
    await p.tap("hub"); await p.tap("solo"); await debt(p, 0, "8400", "22.9", "250"); await p.tap("setup"); await p.page.waitForSelector(".dt-big"); await p.shot("12-just-me"); ok(!S.db.calls.some((c) => JSON.stringify(c).includes("8400")), "just me never leaves the phone");
    await p.tap("free,1"); ok(/sooner/.test(await p.text()), "freed-up money moves the house date"); await p.page.keyboard.press("Escape"); ok(!(await p.page.isVisible("#dtg")), "Escape closes");
  })(),
  (async () => { // staff device, no homes yet, refinance
    const S = server(), p = await phone(browser, S, { q: "&notrack=1", homes: [] }); await p.page.click("#introTogether button"); await p.page.fill("#dtA", "Sam"); await p.page.fill("#dtB", "Alex"); await p.tap("start"); ok(/Practice/.test(await p.text()) && !S.db.calls.length, "staff devices practice, nothing sent");
    await p.tap("go,home"); await p.tap("addhomes"); ok(await p.page.isVisible("#chm"), "no homes yet: Compare homes opens"); await p.page.click(".chm-x"); await p.page.waitForTimeout(300); ok(await p.page.isVisible("#dtg"), "and comes back");
    const r = await phone(browser, server(), { title: "Refinance options" }); await r.page.click("#introTogether button"); await r.page.fill("#dtA", "Sam"); await r.page.fill("#dtB", "Alex"); await r.tap("start"); await r.page.waitForSelector(".dt-q"); ok(!(await r.page.$('[data-dt="go,home"]')), "refinances skip the home question");
  })()]).catch((e) => ok(false, e.message.slice(0, 600)));
  await browser.close(); process.exit(failed() ? 1 : 0);
})();
