// Run: node tests/my-version.test.js   (free: no AI, no database; uses the pre-installed Playwright)
// "My version" on client links (David 2026-12-22): price, down payment and priorities save beside Stephanie's plan.
//   1. The client's numbers change every option (MI, taxes, names); Stephanie's plan is one tap away and never sent back.
//   2. Only prices, down payments and priorities are saved; they're there after a reload. Staff devices never save.
//   3. Calculators: price and down payment are kept, income and rent aren't. A rental's own price is left alone.
//   4. Stephanie's file says what they tried; "Use in the plan" puts it in, Undo takes it out.
const { chromium } = require("playwright");
const fs = require("fs");
const { S, fileOf, serve, staff, ok, failed } = require("./cards.test.js");
const OUT = process.env.SHOTS || "/tmp/mine"; fs.mkdirSync(OUT, { recursive: true });
const URL0 = "https://compare.thatmortgagecouple.com/workspace.html?c=11111111-2222-4333-8444-555555555555";
const withCalcs = (f) => { f.calcs.push({ id: "rv", kind: "rvb", title: "Rent vs buy", shared: true, data: { st: "CO", apprSrc: "5", appr: 3, rent: 2400, rentGrowth: 3, price: 450000, downPct: 10, rate: 6.5, term: 30, taxes: 3600, insurance: 2480, hoa: 0, years: 7 } }, { id: "in", kind: "invest", title: "Rental", shared: true, data: { st: "CO", appr: 3, price: 300000, downPct: 25, rate: 7, term: 30, rent: 2500, taxes: 2400, insurance: 1600 } }); return f; };
async function link(browser, data, o = {}) {
  const phone = o.phone, ctx = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 900 }, deviceScaleFactor: 2, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
  const page = await ctx.newPage(); page.setDefaultTimeout(9000); page.on("pageerror", (e) => ok(false, "page error: " + e.message));
  const db = { version: o.version || null, saves: [], homes: o.homes || [], fail: !!o.fail };
  await serve(page);
  await page.route("**/functions/v1/**", async (r) => {
    const b = JSON.parse(r.request().postData() || "{}"), J = (x) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(x) });
    if (b.mode === "homes") { if (b.action === "load") return J({ homes: db.homes, loan: 0 }); db.homes = b.homes; return J({ ok: true }); }
    if (b.mode !== "mine") return J({});
    if (db.fail) return J({ error: "not_set_up" });
    if (b.action === "load") return J({ version: db.version });
    db.saves.push(b); db.version = b.version; J({ ok: true });
  });
  await page.route("**/rest/v1/rpc/get_shared_comparison", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ client_name: "Jane Sample", title: o.title || "Purchase Options", data, updated_at: "2026-12-20T12:00:00Z" }]) }));
  const go = async () => { await page.goto(URL0 + (o.q || "")); await page.waitForSelector("#mineBar", { state: "attached", timeout: 15000 }); await page.waitForTimeout(700); };
  await go();
  return { page, db, go, bar: () => page.evaluate(() => document.getElementById("mineBar").innerText.replace(/\s+/g, " ")), nums: () => page.evaluate(() => { const c = file.calcs.find((x) => x.kind === "compare"), d = activeCalc() === c ? state : c.data; return { price: d.price, taxes: d.taxes, ins: d.insurance, s: d.scenarios.map((s) => [s.name, s.downPct, s.mi]), matter: d.matter }; }) };
}
const set = async (page, sel, v) => { await page.fill("#mineBar " + sel, v); await page.waitForTimeout(500); };
(async () => {
  const browser = await chromium.launch();
  await Promise.all([
  (async () => { // options that agree on the down payment
    const { page, db, go, bar, nums } = await link(browser, withCalcs(fileOf(["a", "b", "c"], {}))), was = await nums();
    ok(/\$450,000 · 10% down Try your own numbers/.test(await bar()) && !/Stephanie's plan/.test(await bar()), "one quiet line to start: " + await bar());
    await page.screenshot({ path: OUT + "/1-start.png" });
    await page.click('[data-mv="edit"]');
    ok(/save by themselves, and Stephanie can see them/.test(await bar()), "says it saves and who sees it before they type");
    ok((await page.$$("#mineBar [data-dn]")).length === 1, "one down payment box when the options agree");
    await set(page, "[data-pr]", "500,000"); await set(page, "[data-dn]", "20");
    let n = await nums();
    ok(n.price === 500000 && n.taxes === 4000 && n.ins === 2750, `price moves taxes and insurance (${JSON.stringify(n)})`);
    ok(n.s.every((s) => s[1] === 20 && s[2] === 0) && n.s[0][0] === "30 Yr Fixed - 0 Points, 20% Down", "20% down on every option, no MI, and the name says so: " + n.s[0][0]);
    ok(/= \$100,000/.test(await bar()), "dollars beside the percent");
    await set(page, "[data-dn]", "75,000"); n = await nums(); ok(n.s[0][1] === 15 && n.s[0][2] === 0.3, "dollars typed work too (75,000 = 15%)");
    await page.waitForTimeout(1500);
    ok(/are saved, and Stephanie can see them/.test(await bar()), "saved line: " + await bar());
    const v = db.version; ok(v.price === 500000 && v.was_price === 450000 && v.downs.length === 3 && v.opts.length === 3 && v.opts[0].pay > 2000, "saved: " + JSON.stringify(v).slice(0, 300));
    await page.screenshot({ path: OUT + "/2-changed.png" });
    ok(await page.evaluate(() => { const r = file.calcs.find((c) => c.id === "rv").data, i = file.calcs.find((c) => c.id === "in").data; return r.price === 500000 && r.downPct === 15 && r.taxes === 4000 && i.price === 300000 && i.downPct === 25; }), "Rent vs buy follows, the rental doesn't");
    await page.click('[data-mv="hers"]'); await page.waitForTimeout(300); n = await nums();
    ok(JSON.stringify({ ...n, matter: 0 }) === JSON.stringify({ ...was, matter: 0 }), "Stephanie's plan is exactly as it was");
    ok(await page.evaluate(() => file.calcs.find((c) => c.id === "rv").data.price) === 450000, "in the calculators too");
    await page.click('[data-mv="mine"]'); await page.click('#highlights [data-m="cash"]'); await page.waitForTimeout(1600);
    ok(db.version.matter === "cash" && db.version.on, "what matters most is saved");
    await go(); n = await nums();
    ok(n.price === 500000 && n.s[0][1] === 15 && n.matter === "cash", "still there after a reload");
    // a calculator: price and down payment kept, rent isn't
    await page.evaluate(() => activate("rv")); await page.waitForTimeout(300);
    await page.click("#rvbSec .in-btn"); await page.fill('#rvbSec input[data-k="rent"]', "3100"); await page.fill('#rvbSec input[data-k="price"]', "520000"); await page.waitForTimeout(1700);
    ok(db.version.calcs.rv && db.version.calcs.rv.price === 520000 && !/3100|rent"/.test(JSON.stringify(db.version)), "calculator price kept, rent never sent: " + JSON.stringify(db.version.calcs));
    await page.screenshot({ path: OUT + "/3-calculator.png" });
    await page.click('[data-mv="hers"]'); await page.click('[data-mv="mine"]'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => { const d = file.calcs.find((c) => c.id === "rv").data; return +d.rent === 3100 && +d.price === 520000; }), "switching back and forth keeps what they typed on screen");
    await go(); ok(await page.evaluate(() => { const d = file.calcs.find((c) => c.id === "rv").data; return +d.price === 520000 && +d.rent === 2400; }), "after a reload: their price, Stephanie's rent");
    await page.click('[data-mv="edit"]'); await page.click('[data-mv="over"]'); await page.waitForTimeout(1500); n = await nums();
    ok(n.price === 450000 && !db.version.price && !Object.keys(db.version.calcs).length, "Start over goes back to Stephanie's plan");
    await page.click('[data-mv="undo"]'); await page.waitForTimeout(1500); ok((await nums()).price === 500000 && db.version.price === 500000, "Undo brings it back");
    // Present live: Stephanie's screen wins, then theirs comes back
    await page.evaluate(() => { const f = JSON.parse(JSON.stringify(file)); f.calcs[0].data.price = 470000; f.active = "t1"; f.calcs[0].data.scenarios.forEach((s) => { s.downPct = 10; }); $("followOn").checked = true; setState(f, false); tmcMine.live(true); });
    ok((await nums()).price === 470000 && !(await page.isVisible("#mineBar")), "while presenting live, her numbers show");
    await page.evaluate(() => tmcMine.end()); ok((await nums()).price === 500000, "their version comes back after");
  })(),
  (async () => { // phone, different down payments, minimums, an updated plan
    const { page, db, go, bar, nums } = await link(browser, fileOf(["a", "d"], {}), { phone: true });
    await page.screenshot({ path: OUT + "/4-phone-start.png" });
    ok(await page.evaluate(() => $("highlights").getBoundingClientRect().top < 560 /* 480 + the required sentence at the top */ && $("mineBar").getBoundingClientRect().top > $("highlights").getBoundingClientRect().bottom), "phone: the answers stay first on the screen");
    await page.click('[data-mv="edit"]'); ok((await page.$$("#mineBar [data-dn]")).length === 2, "one box per option when the down payments differ");
    await set(page, '[data-dn="1"]', "1"); await page.press('#mineBar [data-dn="1"]', "Tab"); await page.waitForTimeout(400);
    ok((await nums()).s[1][1] === 3.5 && /FHA loans need at least 3.5% down/.test(await bar()), "FHA stays at 3.5%: " + await bar());
    await set(page, '[data-dn="0"]', "5"); await set(page, "[data-pr]", "1,200,000"); await page.waitForTimeout(1500);
    await page.screenshot({ path: OUT + "/7-limit.png" }); ok(/over the usual loan limit/.test(await bar()), "over the loan limit says so: " + await bar());
    await set(page, "[data-pr]", "475,000"); await page.waitForTimeout(1500);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing wider than the phone");
    await page.screenshot({ path: OUT + "/5-phone-changed.png" });
    ok((await nums()).s[0][1] === 5 && db.version.downs.length === 1, "only the changed option is saved");
    await page.evaluate(() => {}); void go;
  })(),
  (async () => { // Stephanie changed the plan since: her new rate shows, an option she replaced drops its old down payment
    const d = fileOf(["a", "b"], {}); d.calcs[0].data.scenarios[0].rate = 6.5; d.calcs[0].data.scenarios[1].name = "New option";
    const { page, nums } = await link(browser, d, { version: { on: true, price: 480000, was_price: 450000, matter: null, calcs: {}, opts: [], downs: [{ i: 0, name: S.a.name, was: 10, pct: 15 }, { i: 1, name: S.b.name, was: 10, pct: 15 }] } });
    const n = await nums(); ok(n.price === 480000 && n.s[0][1] === 15 && n.s[1][1] === 10 && await page.evaluate(() => state.scenarios[0].rate) === 6.5, "her new rate comes through; the replaced option keeps her down payment");
  })(),
  (async () => { // a staff device
    const { page, db, nums, bar } = await link(browser, fileOf(["a"], {}), { q: "&notrack=1", version: { on: true, price: 480000, was_price: 450000, matter: "pay", calcs: {}, opts: [], downs: [] } });
    ok((await nums()).price === 450000, "a staff device starts on Stephanie's plan"); await page.click('[data-mv="mine"]'); await page.waitForTimeout(300);
    ok((await nums()).price === 480000, "and can look at the client's version"); await page.click('[data-mv="edit"]'); await set(page, "[data-pr]", "600,000"); await page.waitForTimeout(1500);
    ok(!db.saves.length && /staff device/.test(await bar()), "but never saves over it");
  })(),
  (async () => { // saving isn't possible; refinance
    const { page, bar } = await link(browser, fileOf(["a"], {}), { fail: true }); await page.click('[data-mv="edit"]'); await set(page, "[data-pr]", "500,000"); await page.waitForTimeout(1500);
    ok(/Couldn't save just now/.test(await bar()) && !/are saved/.test(await bar()), "never says saved when it wasn't");
    const r = await link(browser, fileOf(["a", "b"], {}), { title: "Refinance Options" });
    ok(!(await r.page.isVisible("#mineBar")), "refinance: no price or down payment line"); await r.page.click('#highlights [data-m="pay"]'); await r.page.waitForTimeout(1500);
    ok(r.db.version.matter === "pay" && /What matters most to you is saved/.test(await r.bar()), "refinance: what matters most is saved");
  })(),
  (async () => { // Stephanie's side
    const { page, updates } = await staff(browser, withCalcs(fileOf(["a", "b"], {})), { width: 1280, height: 900 });
    await page.route("**/rest/v1/client_versions**", (r) => { const x = { comparison_id: "aaaaaaaa-0000-4000-8000-000000000001", updated_at: "2026-12-22T12:00:00Z", version: { on: true, price: 480000, was_price: 450000, matter: "pay", calcs: {}, opts: [{ name: "30 Yr", pay: 3100, cash: 80000 }], downs: [0, 1].map((i) => ({ i, name: i ? S.b.name : S.a.name, was: 10, pct: 15 })) } }; r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(/eq\./.test(r.request().url()) ? x : [x]) }); });
    await page.evaluate(async () => { await tmcLoadViews(); tmcShowVisits(current); await tmcMineStaffNote(); });
    const t = await page.textContent("#mineNote"); ok(/Jane tried a \$480,000 home \(you have \$450,000\) and 15% down \(you have 10%\)\. Matters most: the lowest monthly payment/.test(t), "note: " + t);
    ok(/Their version of the plan/.test(await page.evaluate(() => document.getElementById("viewsBox").textContent)), "and under Client views");
    await page.screenshot({ path: OUT + "/6-staff.png" });
    ok((await page.evaluate(() => state.price)) === 450000, "her plan hasn't moved");
    await page.click("#mineNote [data-use]"); ok(await page.evaluate(() => state.price === 480000 && state.scenarios.every((s) => s.downPct === 15) && file.calcs[1].data.price === 480000 && file.calcs[2].data.price === 300000), "Use in the plan");
    await page.click("#mineNote [data-undo]"); ok(await page.evaluate(() => state.price === 450000 && state.scenarios[0].downPct === 10 && file.calcs[1].data.price === 450000), "Undo"); void updates;
  })()
  ].map((p) => p.catch((e) => ok(false, "stopped: " + e.message.split("\n").slice(0, 3).join(" ")))));
  await browser.close(); console.log(failed() ? `\n${failed()} FAILED` : "\nall passed"); process.exit(failed() ? 1 : 0);
})();
