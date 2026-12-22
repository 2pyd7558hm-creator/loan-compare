// Run: node tests/decide-together.test.js   (free: no AI, no database; uses the pre-installed Playwright)
// "Decide together" on client links (David 2026-12-22), one question per screen, with two phones sharing one pretend database:
//   1. Names come from the client file. Maya answers, Chris joins from the link; nobody sees the other's answers until both are done.
//   2. Which home: tap up to three, then this home or that one; result in words first. The extra money: shared plan needs both yeses.
//   3. An edit clears the yeses; one phone for two works; answers saved as points before round 2 still open and can be changed.
//   4. Just me does both questions and stays on the phone; staff devices only preview; a home can be added without leaving.
//   5. The payoff math matches the standard loan formula. Nothing is wider than a phone.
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
  const p = { asked: [] };
  const ctx = await browser.newContext({ viewport: o.wide ? { width: 1280, height: 900 } : { width: 390, height: 844 }, deviceScaleFactor: 2, ...(o.wide ? {} : { isMobile: true, hasTouch: true }) });
  const page = await ctx.newPage(); page.setDefaultTimeout(9000); page.on("pageerror", (e) => ok(false, "page error: " + e.message)); await serve(page);
  await page.route("**/functions/v1/**", async (r) => { const b = JSON.parse(r.request().postData() || "{}"), J = (x) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(x) });
    if (b.mode === "homes" && !b.homes) return J({ homes: o.homes || HOMES, loan: 0 }); if (b.mode === "address") { p.asked.push(b); return J(o.addr ? o.addr(b) : { on: false }); } if (b.mode !== "together") return J({});
    S.db.calls.push(b); return J(await S.turn(b)); });
  await page.route("**/rest/v1/rpc/get_shared_comparison", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ client_name: o.name || "Maya & Chris Sample", title: o.title || "Purchase Options", data: fileOf(["a", "b"], {}), updated_at: "2026-12-20T12:00:00Z" }]) }));
  await page.goto(URL0 + (o.q || "")); await page.waitForSelector("#introTogether button", { state: "attached", timeout: 15000 }); await page.waitForTimeout(500);
  const view = "#dtg .dt-v > :last-child", busy = () => page.waitForFunction(() => document.querySelectorAll("#dtg .dt-v > *").length < 2);
  const tap = async (a, n = 1) => { await busy(); for (let i = 0; i < n; i++) await page.click(`#dtg [data-dt="${a}"]:not([inert] *)`); await page.waitForTimeout(60); };
  const at = async (a, k, n = 1) => { await busy(); for (let i = 0; i < n; i++) await page.click(`${view} [data-dt="${a}"][data-k="${k}"]`); };
  const same = async () => { await busy(); await page.click(`${view} .dt-l[data-dt="better"]`); };
  const on = (n) => page.waitForSelector(`${view}[data-s="${n}"]`).then(busy).catch(async () => { throw new Error(`never reached "${n}", still on ` + await page.evaluate(() => { const e = document.querySelector("#dtg .dt-v > :last-child"); return e.dataset.s + ": " + e.innerText.slice(0, 300); })); });
  return Object.assign(p, { page, ctx, tap, at, same, on, open: () => page.click("#introTogether button").then(() => on("open")), text: () => page.evaluate(() => document.getElementById("dtIn").innerText.replace(/\s+/g, " ")),
    shot: async (n) => { await busy(); await page.waitForTimeout(700); await page.screenshot({ path: `${OUT}/${n}.png` }); },
    long: async (n) => { await busy(); const h = await page.evaluate(() => document.getElementById("dtIn").scrollHeight); await page.setViewportSize({ width: o.wide ? 1280 : 390, height: h + 120 }); await page.addStyleTag({ content: ".dt-box{max-height:none!important}" }); await page.waitForTimeout(500); await page.screenshot({ path: `${OUT}/${n}.png` }); await page.setViewportSize(o.wide ? { width: 1280, height: 900 } : { width: 390, height: 844 }); },
    fits: () => page.evaluate(() => { const d = document.getElementById("dtIn"); return d.scrollWidth <= d.clientWidth && document.documentElement.scrollWidth <= innerWidth; }) });
}
const debt = async (p, kind, b, r, y) => { await p.tap("debt,," + kind); await p.page.fill("#dtDB", b); await p.page.fill("#dtDR", r); await p.page.fill("#dtDP", y); await p.page.click('[data-dt="debt-ok"]'); };
const pick3 = async (p, list) => { await p.on("matter"); for (const k of list) await p.at("rank", k); };
const E = "12 Elm St, Parker, CO 80134|465000", K = "9 Oak Ct, Parker, CO 80134|515000";
(async () => {
  const browser = await chromium.launch();
  await Promise.all([(async () => { // two phones
    const S = server(), m = await phone(browser, S);
    await m.open(); ok(/Maya and Chris, let's find your home\./.test(await m.text()) && !(await m.page.$("#dtg input")), "greets both by name, asks for nothing"); ok(await m.fits(), "opening fits"); await m.shot("1-open");
    await m.tap("topic,home"); await m.on("who"); await m.shot("2-who"); await m.tap("iam,a"); await m.on("homes"); ok(/Choosing between these two\?/.test(await m.text()) && await m.page.$$eval("#dtIn .dt-hm[aria-pressed=true]", (e) => e.length) === 2, "their homes are already picked"); await m.shot("3-homes");
    await m.tap("homesok"); await pick3(m, ["pay", "commute", "school"]); await m.at("rank", "yard"); ok(!(await m.page.$('[data-k="yard"] i')), "three at most"); await m.shot("4-matter"); await m.tap("next");
    await m.on("which:0"); ok(/gets you to work faster/.test(await m.text()), "only asks about what they picked, never the payment"); await m.shot("5-which"); await m.at("better", E); await m.on("which:1"); await m.same(); await m.on("sealed"); await m.shot("6-sealed");
    ok(JSON.stringify(S.db.row.a_home).includes('"pay":5') && S.db.row.a_home.done && !("school" in S.db.row.a_home.w), "saved as points, a tie left open: " + JSON.stringify(S.db.row.a_home));
    const sms = decodeURIComponent(await m.page.getAttribute('#dtIn a[href^="sms"]', "href")); ok(sms.includes(URL0 + "&together=1"), "the text carries their link");
    const c = await phone(browser, S, { q: "&together=1" }); await c.on("open"); ok(/Chris, Maya wants your side\./.test(await c.text()), "Chris is greeted by name"); await c.shot("7-join"); await c.tap("join"); await c.on("matter"); ok(!/lower payment first|Maya/.test((await c.text()).replace("Just for Chris", "")), "straight to the question, nothing about Maya's answers");
    await m.page.waitForFunction(() => /as soon as Chris is done/.test(document.getElementById("dtIn").innerText), null, { timeout: 9000 }); ok(true, "Maya sees that Chris joined");
    const seen = await S.turn({ mode: "together", token: TOKEN, action: "load", key: S.db.row.key_b }); ok(!seen.other.home && !JSON.stringify(seen).includes('"commute":3'), "the server holds Maya's answers back");
    const nokey = JSON.stringify(await S.turn({ mode: "together", token: TOKEN, action: "load" })); ok(!/home|key|commute/.test(nokey), "no key, no answers: " + nokey);
    ok(!(await S.turn({ mode: "together", token: TOKEN, action: "join" })).key, "a taken seat can't be taken again");
    await pick3(c, ["yard", "pay", "room"]); await c.tap("next"); await c.on("which:0"); await c.at("better", K); await c.on("which:1"); await c.at("better", K); await c.on("reveal"); await m.on("reveal"); ok(!/yard/i.test(await c.page.evaluate(() => [...document.querySelectorAll("#dtIn .f1")].map((e) => e.innerText).join())), "both phones: You're both done");
    await c.tap("openboth"); await c.page.waitForTimeout(1300); await c.page.screenshot({ path: OUT + "/8-flip.png" }); await c.on("homeR"); const t = await c.text(); await c.long("9-home-result");
    ok(/You both want a lower payment\. Maya leans toward 12 Elm St\. Chris leans toward 9 Oak Ct\./.test(t), "words first: " + t.slice(0, 160)); ok(/It comes down to/.test(t), "what it comes down to"); ok(!/of 10|undefined|NaN/.test(t), "no score headline"); ok(/Maya, ask Chris What do you picture happening in that yard/.test(t), "each asks about the other's reason"); ok(await c.fits(), "result fits");
    await c.tap("send,pay"); ok(S.db.mails.length === 1 && /9 Oak Ct \(\$515,000\)/.test(S.db.mails[0].text) && !/yard|commute/.test(S.db.mails[0].text), "Stephanie gets the question, not their answers");
    // the extra money
    await m.tap("back"); await m.on("open"); await m.tap("topic,money"); await m.on("amount"); await m.shot("10-amount"); await m.tap("amt,500"); await m.on("debts"); await m.tap("debt,,card"); await m.page.fill("#dtDB", "8,400"); await m.page.fill("#dtDR", "22.9"); await m.page.fill("#dtDP", "100"); await m.page.click('[data-dt="debt-ok"]'); ok(/doesn't cover/.test(await m.page.innerText(".dt-sh")), "a payment under the interest is caught"); await m.shot("11-debt-sheet");
    await m.page.fill("#dtDP", "250"); await m.page.click('[data-dt="debt-ok"]'); await debt(m, "car", "14,200", "8.9", "430"); await m.shot("12-debts"); await m.tap("moneyok"); await m.on("drop");
    await m.at("put", "d0"); await m.at("put", "house"); await m.at("put", "save"); await m.at("put", "life", 2); await m.shot("13-drop"); ok(await m.fits(), "bills fit"); await m.at("takeb", "save"); ok(/\$100 left/.test(await m.text()), "can take a bill back"); await m.at("put", "save"); await m.tap("next"); await m.on("sealed");
    await c.tap("back"); await c.on("open"); ok(/Maya is done\. Your turn/.test(await c.text()), "Chris is told it's their turn"); await c.tap("topic,money"); await c.on("drop"); await c.at("put", "d0", 3); await c.at("put", "house"); await c.at("put", "save"); await c.tap("next"); await c.on("reveal"); await m.on("reveal"); await Promise.all([c.tap("openboth"), m.tap("openboth")]); await Promise.all([c.on("moneyR"), m.on("moneyR")]);
    const n = await c.text(); await c.long("14-money-result"); ok(/You already agree on \$300 of the \$500\. Only \$200 left/.test(n), "agreement first"); ok(n.indexOf("Still buying?") < n.indexOf("A plan in the middle") && n.indexOf("Still buying?") > 0, "the buying warning is near the top");
    ok(!(await c.page.isVisible(".dt table")), "the side by side is behind a tap"); ok(await c.fits(), "nothing wider than the phone");
    await c.page.click(".dt summary"); await c.page.waitForTimeout(100); await c.page.evaluate(() => document.querySelector("#dtg table").scrollIntoView({ block: "center" })); ok(await c.fits() && await c.page.$$eval("#dtg table :is(td, th)", (e) => e.every((x) => x.scrollWidth <= x.clientWidth + 1)), "table fits, no words overlap");
    ok(!(await c.page.$('[data-dt="yes,a"]')), "Chris can't say yes for Maya");
    await c.tap("yes,b"); await m.page.waitForFunction(() => /✓ Works for Chris/.test(document.getElementById("dtIn").innerText), null, { timeout: 9000 }); await m.tap("yes,a"); await m.page.waitForSelector('[data-dt="send,plan"]');
    await m.tap("adjust"); await m.tap("m,ours,life,-25"); await m.tap("m,ours,save,25"); await m.page.waitForTimeout(1100); ok(S.db.row.b_ok === null && !(await m.page.$('[data-dt="send,plan"]')), "moving the plan clears both yeses");
    ok((await S.turn({ token: TOKEN, action: "send", kind: "plan", key: S.db.row.key_a })).error === "bad", "an unagreed plan can't be sent");
    await m.tap("yes,a"); await c.page.waitForFunction(() => /✓ Works for Maya/.test(document.getElementById("dtIn").innerText), null, { timeout: 9000 }); await c.tap("yes,b"); await c.tap("send,plan");
    ok(S.db.mails.length === 2 && /on the credit card \(\$8,400 at 22\.9%, \$250\/mo now\)/.test(S.db.mails[1].text), "Stephanie gets the agreed plan"); console.log("--- the email ---\n" + S.db.mails[1].subject + "\n" + S.db.mails[1].text + "\n---");
    ok(!/lender|account|income/i.test(JSON.stringify(S.db.row)), "only the basics are kept");
    const x = await c.page.evaluate(() => { const M = { amount: 500, debts: [{ kind: "card", bal: 8400, rate: 22.9, pay: 250 }] }, H = { bal: 418500, rate: 7.375, term: 30, pay: 418500 * (7.375 / 1200) / (1 - Math.pow(1 + 7.375 / 1200, -360)) }; return { o: tmcTogetherMath.outcome(M, H, { d0: 225, house: 100 }, 0), p: H.pay }; });
    const nper = (b, r, p) => Math.ceil(-Math.log(1 - b * r / p) / Math.log(1 + r) - 1e-9); ok(x.o.end.d0 === nper(8400, 0.229 / 12, 475) && x.o.end.house === nper(418500, 0.07375 / 12, x.p + 100), "payoff months match the formula");
    await c.page.reload(); await c.on("open"); ok(/Chris, let's/.test(await c.text()) && /See where you agree/.test(await c.text()), "still there after a reload"); await c.shot("15-back-later"); await c.tap("topic,home"); await c.on("homeR"); ok(true, "opened once, goes straight to the result"); await c.tap("back");
    await m.tap("back"); await c.tap("reset"); await c.page.click('[data-dt="reset-yes"]'); await c.page.waitForFunction(() => /Maya and Chris/.test(document.getElementById("dtIn").innerText)); ok(S.db.row === null, "Start over erases it"); await m.page.waitForFunction(() => /Maya and Chris/.test(document.getElementById("dtIn").innerText), null, { timeout: 9000 }); ok(true, "and Maya's phone knows");
  })(),
  (async () => { // one phone passed over, on a computer; only one name on file
    const S = server(), p = await phone(browser, S, { wide: true, name: "Sam Sample" }); await p.open(); await p.shot("20-computer-open"); await p.tap("topic,home"); await p.on("names"); ok(/Who's deciding with you/.test(await p.text()) && !(await p.page.$("#dtA")), "only asks for the name we don't have"); await p.tap("named"); ok(/Add their first name/.test(await p.text()), "needs it"); await p.page.fill("#dtB", "Alex"); await p.page.keyboard.press("Enter"); await p.on("who"); await p.tap("iam,a"); await p.on("homes"); await p.tap("homesok");
    await pick3(p, ["pay"]); await p.shot("21-computer-matter"); await p.tap("next"); await p.on("sealed"); await p.tap("hand"); await p.on("pass"); await p.shot("22-hand"); await p.tap("imhere"); await p.on("matter"); ok(/Just for Alex/.test(await p.text()) && !(await p.page.$("#dtIn .dt-mt i")), "Alex starts clean, Sam's picks aren't shown");
    await pick3(p, ["pay", "ready"]); await p.tap("next"); await p.on("which:0"); await p.shot("23-computer-which"); await p.at("better", E); await p.on("reveal"); await p.tap("openboth"); await p.on("homeR"); const t = await p.text(); ok(/You both want a lower payment\. You both lean toward 12 Elm St/.test(t) && !/undefined|NaN/.test(t), "same answers: " + t.slice(0, 120)); await p.long("24-computer-result");
    await p.tap("undo"); await p.on("matter"); ok(await p.page.$$eval("#dtIn .dt-mt i", (e) => e.length) === 2, "change my answers keeps the picks"); await p.tap("next"); await p.on("which:0"); await p.at("better", K); await p.on("reveal"); ok(true, "a changed answer opens together again");
    await p.page.keyboard.press("Escape"); ok(!(await p.page.isVisible("#dtg")), "Escape closes");
  })(),
  (async () => { // a couple who answered in points before round 2
    const S = server(), k = "aaaaaaaa-1111-4222-8333-444444444444", k2 = "bbbbbbbb-1111-4222-8333-444444444444", z = { pay: 0, commute: 0, yard: 0, school: 0, ready: 0, room: 0 };
    S.db.row = { key_a: k, key_b: k2, name_a: "Maya", name_b: "Chris", a_name: "Maya", b_name: "Chris", homes: [E, K], money: null, a_home: { p: { ...z, pay: 4, commute: 3, yard: 1, school: 2 }, w: { commute: E, yard: K }, done: true }, b_home: { p: { ...z, pay: 2, yard: 4, school: 2, room: 1, commute: 1 }, w: { yard: K, room: K, commute: E }, done: true }, a_money: null, b_money: null, ours: null, rev: 3, a_ok: null, b_ok: null, sent: null };
    const p = await phone(browser, S); await p.page.evaluate(([t, a]) => { localStorage.setItem("tmc_together:" + t, JSON.stringify({ seats: { a }, me: "a" })); }, [TOKEN, k]); await p.page.reload(); await p.open(); ok(/Maya, let's/.test(await p.text()) && /See where you agree/.test(await p.text()), "old answers are still theirs"); await p.tap("topic,home"); await p.on("reveal"); await p.tap("openboth"); await p.on("homeR"); const t = await p.text();
    ok(/You both want a lower payment and the right schools\. Maya leans toward 12 Elm St\. Chris leans toward 9 Oak Ct\./.test(t), "and give the same result as before: " + t.slice(0, 130)); await p.tap("undo"); await p.on("matter"); ok((await p.page.$$eval("#dtIn .dt-mt button", (e) => e.filter((b) => b.querySelector("i")).map((b) => b.dataset.k + b.querySelector("i").textContent).sort().join())) === "commute2,pay1,school3", "their top three carry over");
    await p.tap("next"); await p.on("which:0"); await p.at("better", E); await p.on("which:1"); await p.at("better", E); await p.on("reveal"); ok(S.db.row.a_home.p.pay === 5 && S.db.row.a_home.done, "and save the new way");
  })(),
  (async () => { // just me: both questions, nothing leaves the phone
    const S = server(), p = await phone(browser, S, { name: "Jane Sample" }); await p.open(); await p.tap("two"); ok(/Jane, let's/.test(await p.text()) && /My extra money/.test(await p.text()), "just me"); await p.shot("30-just-me"); await p.tap("topic,home"); await p.on("homes"); await p.tap("homesok"); await pick3(p, ["yard", "pay"]); await p.tap("next"); await p.on("which:0"); await p.at("better", K); await p.on("homeR"); ok(/9 Oak Ct fits you best/.test(await p.text()) && /costs \$\d+ a month|costs \$\d+ more a month/.test(await p.text()), "one home, and what it costs: " + (await p.text()).slice(0, 200)); await p.long("31-just-me-home");
    await p.tap("back"); await p.tap("topic,money"); await p.on("amount"); await p.tap("amt-other"); await p.page.fill("#dtAmt", "430"); await p.page.keyboard.press("Enter"); await p.on("debts"); await debt(p, "card", "8400", "22.9", "250"); await p.tap("moneyok"); await p.on("drop"); ok(/Where should \$425 go/.test(await p.text()), "another amount, in $25 steps"); await p.at("put", "d0", 2); await p.at("put", "house", 1); await p.at("put", "life", 2); await p.tap("next"); await p.on("moneyR"); await p.long("32-just-me-money"); ok(/less interest/.test(await p.text()) && !/undefined|NaN/.test(await p.text()), "money for one");
    await p.tap("free,1"); ok(/sooner/.test(await p.text()), "freed-up money moves the house date"); ok(!S.db.calls.some((c) => c.action !== "load"), "just me never leaves the phone"); await p.page.reload(); await p.page.click("#introTogether button"); await p.on("open"); await p.tap("two"); await p.tap("topic,home"); await p.on("homeR"); ok(true, "kept on this phone");
  })(),
  (async () => { // staff preview with no homes: add two in the sheet
    const S = server(), home = (a, pr) => ({ is_listing: true, address: a, price: pr, taxes: 4000, hoa: 0, credit: 0, credit_use: "", look: {} });
    const p = await phone(browser, S, { q: "&notrack=1", homes: [], addr: (b) => (b.action === "check" || !b.address ? { on: true, left: 20 } : { on: true, home: home(b.address, 480000) }) }); await p.open(); ok(/Preview: your answers here aren't saved/.test(await p.text()), "staff see one plain line");
    await p.tap("topic,home"); await p.on("who"); await p.tap("iam,a"); await p.on("homes"); await p.shot("40-no-homes"); await p.tap("add"); await p.page.waitForSelector(".dt-ways"); await p.shot("41-add-home");
    for (const [a, pr] of [["12 Elm St, Parker, CO", "465,000"], ["9 Oak Ct, Parker, CO", "515k"]]) { if (!(await p.page.$(".dt-ways"))) await p.tap("add"); await p.page.waitForSelector(".dt-ways"); await p.page.click('[data-dt="way,type"]'); if (await p.page.$("#dtTA")) { await p.page.fill("#dtTA", a); await p.page.fill("#dtTP", pr); await p.page.click('[data-dt="typein"]'); } else { await p.page.fill("#dtAddr", a); await p.page.click('[data-dt="lookup"]'); }
      for (let i = 0; i < 6; i++) { await p.page.waitForTimeout(350); const b = await p.page.$(".dt-qq .chm-chips button"); if (!b) break; if (!i) await p.shot("42-question"); await p.page.click(".dt-qq .chm-chips button:last-of-type"); } }
    await p.page.waitForFunction(() => !document.querySelector(".dt-sh")); ok(await p.page.$$eval("#dtIn .dt-hm[aria-pressed=true]", (e) => e.length) === 2, "both added and picked without leaving"); await p.shot("43-two-added"); await p.tap("homesok"); await pick3(p, ["yard"]); await p.tap("next"); await p.on("which:0"); await p.same(); await p.on("sealed"); await p.tap("hand"); await p.tap("imhere"); await pick3(p, ["pay"]); await p.tap("next"); await p.on("reveal"); await p.tap("openboth"); await p.on("homeR"); await p.tap("send,list"); ok(/Preview: nothing was sent/.test(await p.text()) && !/is with Stephanie/.test(await p.text()), "a preview never says it was sent"); ok(!S.db.calls.length, "a full preview, nothing sent");
    const r = await phone(browser, server(), { title: "Refinance options" }); await r.open(); ok(!(await r.page.$('[data-dt="topic,home"]')) && /make a plan/.test(await r.text()), "refinances skip the home question"); await r.shot("44-refi");
  })()].map((x, i) => x.catch((e) => ok(false, `run ${i + 1}: ` + e.message.slice(0, 700)))));
  await browser.close(); process.exit(failed() ? 1 : 0);
})();
