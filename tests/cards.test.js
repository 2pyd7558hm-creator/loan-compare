// Run: node tests/cards.test.js   (free: no AI, no database; uses the pre-installed Playwright)
// The Cards (David 2026-12-21): the loan comparison leads with "What matters most", on staff and client links:
//   1. Four tiles pick the question; every option's card leads with that number and the winner is raised.
//   2. The winner says why in one sentence whose numbers match the comparison table.
//   3. APR sits beside every rate; phones show stacked cards with one open; refinances, ties and 1 to 4 options work.
//   4. calcSummary (lead forms, chat) still reads the four answers; public calculators are unchanged.
// Needs supabase-js UMD at /tmp/sbjs/package/dist/umd/supabase.js (see tests/compare-homes.test.js).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, ".."), SBJS = "/tmp/sbjs/package/dist/umd/supabase.js", OUT = process.env.SHOTS || "/tmp/cards";
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml" };
let fail = 0;
const ok = (c, m, x) => { if (!c) { fail++; console.log("FAIL", m, x === undefined ? "" : JSON.stringify(x).slice(0, 700)); } else console.log("ok  ", m); };
const S = {
  /* a long name, like real files */ a: { name: "30 Yr Fixed - 0 Points, 10% Down", type: "conv", term: 30, rate: 6.875, points: 0, fees: 1495, downPct: 10, mi: 0.45 },
  b: { name: "30-year, buy down", type: "conv", term: 30, rate: 6.375, points: 1.5, fees: 1495, downPct: 10, mi: 0.45 },
  c: { name: "15-year fixed", type: "conv", term: 15, rate: 6.125, points: 0, fees: 1495, downPct: 10, mi: 0.3 },
  d: { name: "FHA 30-year fixed", type: "fha", term: 30, rate: 6.25, points: 0, fees: 1495, downPct: 3.5, mi: 0.55 }
};
const fileOf = (list, extra, title) => ({ v: 2, active: "t1", calcs: [{ id: "t1", kind: "compare", title: title || "Loan comparison", shared: true, data: { price: 450000, taxes: 3600, insurance: 2480, hoa: 0, appreciation: 3, cashReturn: 6, horizon: 7, taxPct: 0.8, insPct: 0.55, scAll: null, closing: { template: "Purchase", items: [] }, scenarios: list.map((k) => ({ ...S[k] })), ...extra } }] });

async function serve(page) {
  await page.route("https://compare.thatmortgagecouple.com/**", (r) => {
    const f = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.fulfill({ status: 404, body: "" });
    r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || "text/plain", body: fs.readFileSync(f) });
  });
  await page.route("**/cdn.jsdelivr.net/npm/@supabase/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: fs.readFileSync(SBJS) }));
  await page.route(/fonts\.(googleapis|gstatic)\.com|challenges\.cloudflare\.com/, (r) => r.abort());
  await page.route("**/rest/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.route("**/functions/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
}
async function clientLink(browser, data, vp, title) {
  const phone = vp.width < 700, ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: phone ? 3 : 2, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
  const page = await ctx.newPage(); page.setDefaultTimeout(9000); page.on("pageerror", (e) => { fail++; console.log("FAIL page error:", e.message); });
  await serve(page);
  await page.route("**/rest/v1/rpc/get_shared_comparison", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ client_name: "Jane Sample", title: title || "Purchase Options", data, updated_at: "2026-12-20T12:00:00Z" }]) }));
  await page.goto("https://compare.thatmortgagecouple.com/workspace.html?c=11111111-2222-4333-8444-555555555555&notrack=1");
  await page.waitForSelector("#optCards .oc", { timeout: 15000 });
  return { ctx, page };
}
async function staff(browser, data, vp, title) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2 });
  const page = await ctx.newPage(); page.setDefaultTimeout(9000); page.on("pageerror", (e) => { fail++; console.log("FAIL page error:", e.message); });
  const user = { id: "00000000-0000-4000-8000-000000000001", email: "staff@example.com", aud: "authenticated", role: "authenticated" };
  const row = { id: "aaaaaaaa-0000-4000-8000-000000000001", client_name: "Jane Sample", client_code: "TMC-1042", title: title || "Purchase Options", notes: null, shared: true, share_token: "11111111-2222-4333-8444-555555555555", updated_at: "2026-12-20T12:00:00Z", data };
  const updates = [];
  await serve(page);
  await page.route("**/auth/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(user) }));
  await page.route("**/rest/v1/rpc/is_staff", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "true" }));
  await page.route("**/rest/v1/comparisons**", (r) => {
    const req = r.request(), J = (x) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(x) });
    if (req.method() === "PATCH") { const b = JSON.parse(req.postData() || "{}"); updates.push(b); return J({ ...row, ...b }); }
    return /id=eq\./.test(req.url()) ? J(row) : J([{ ...row, data: undefined }, { ...row, id: "aaaaaaaa-0000-4000-8000-000000000002", client_name: "Sam Example", client_code: "TMC-1043", data: undefined }]);
  });
  await page.addInitScript((user) => { localStorage.setItem("sb-qrtyewmkarwtphcoqlko-auth-token", JSON.stringify({ access_token: "x.y.z", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user })); }, user);
  await page.goto("https://compare.thatmortgagecouple.com/workspace.html");
  await page.waitForSelector("#list [data-id]", { state: "attached", timeout: 15000 }); if (await page.evaluate(() => innerWidth >= 1100)) await page.click("#whoBtn");
  await page.click("#list [data-id]");
  await page.waitForFunction(() => typeof current !== "undefined" && current && current.id && document.querySelector("#optCards .oc"));
  return { ctx, page, updates };
}
module.exports = { S, fileOf, clientLink, staff, serve, ok, OUT, failed: () => fail };
if (require.main !== module) return;

const pick = async (page, m) => { await page.click(`#highlights [data-m="${m}"]`); await page.waitForFunction((m) => document.querySelector(`#highlights [data-m="${m}"]`).getAttribute("aria-pressed") === "true", m); };
// The sentence's dollar amounts must be real differences between the winner and the option it names
const checkWhy = (page) => page.evaluate(() => {
  const res = analyzeAll(), h = state.horizon * 12, out = [], txt = (document.querySelector(".oc-why") || {}).textContent || "";
  const w = [...document.querySelectorAll("#optCards .oc")].findIndex((x) => x.classList.contains("win")); if (w < 0) return { txt, bad: ["no winner"] };
  const amts = txt.match(/\$[\d,]+/g) || [], ok = new Set();
  res.forEach((r) => { [r.total, r.cashToClose, r.cost[h], r.loan].forEach((v, k) => ok.add(usd.format(Math.abs([res[w].total, res[w].cashToClose, res[w].cost[h], res[w].loan][k] - v)))); });
  return { txt, bad: amts.filter((a) => !ok.has(a)) };
});
(async () => {
  if (!fs.existsSync(SBJS)) { console.log("Missing " + SBJS); process.exit(1); }
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  await Promise.all([
  (async () => { // Staff, 3 options
    const { ctx, page, updates } = await staff(browser, fileOf(["a", "b", "c"]), { width: 1440, height: 1100 });
    ok((await page.textContent("#answerH")) === "What matters most to Jane?", "staff: heading uses the client's first name");
    ok(await page.$$eval("#highlights .tile", (t) => t.length) === 4, "staff: four tiles");
    for (const m of ["cost", "pay", "cash", "eq"]) {
      await pick(page, m);
      const r = await page.evaluate((m) => { const res = analyzeAll(), h = state.horizon * 12, v = res.map((r) => MATTERS[m].f(r, h)); const b = MATTERS[m].up ? Math.max(...v) : Math.min(...v);
        const c = [...document.querySelectorAll("#optCards .oc")]; return { nums: c.every((x, i) => x.querySelector(".oc-v").textContent === usd.format(v[i])), win: c.every((x, i) => x.classList.contains("win") === (Math.abs(v[i] - b) < 1 && !v.every((y) => Math.abs(y - b) < 1))) }; }, m);
      ok(r.nums && r.win, `staff: ${m} leads every card, right winner`);
      const y = await checkWhy(page); if (await page.$(".oc-why")) ok(!y.bad.length, `staff: why (${m}): ${y.txt}`);
      await page.screenshot({ path: `${OUT}/staff-${m}.png` });
    }
    ok((await page.$$eval("#optCards .oc-n small", (x) => x.map((y) => y.textContent))).every((t) => /% rate · [\d.]+% APR/.test(t)), "APR beside every rate");
    ok(await page.evaluate(() => /Lowest cost over 7 yrs: \$[\d,]+ \(/.test(calcSummary().text)), "calcSummary still reads the answers");
    await page.waitForTimeout(6500);
    ok(updates.some((u) => u.data && u.data.calcs[0].data.matter === "eq"), "staff: the picked question is saved, so the client link opens on it");
    await page.click('#optCards [data-edit="1"]'); await page.waitForTimeout(900);
    ok(await page.evaluate(() => { const r = document.getElementById("cards").children[1].getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; }), "staff: Edit option scrolls to that option");
    await ctx.close();
  })(),
  (async () => { const { ctx, page } = await staff(browser, fileOf(["a", "b", "c", "d"]), { width: 1366, height: 1100 }); await page.screenshot({ path: `${OUT}/staff-4.png`, fullPage: false });
    ok(await page.evaluate(() => [...document.querySelectorAll("#optCards .oc-v, #highlights .v")].every((x) => x.scrollWidth <= x.clientWidth + 1)), "staff: 4 options, no number spills"); await ctx.close(); })(),
  ... [[{ width: 390, height: 844 }, "phone"], [{ width: 1280, height: 900 }, "computer"]].map(async ([vp, tag]) => {
    const { ctx, page } = await clientLink(browser, fileOf(["a", "b", "c"], { matter: "pay" }), vp);
    ok((await page.textContent("#answerH")) === "What matters most to you?", `${tag}: client heading`);
    ok(await page.$eval('#highlights [data-m="pay"]', (x) => x.getAttribute("aria-pressed")) === "true", `${tag}: opens on the question staff picked`);
    ok(!(await page.$(".oc-e")), `${tag}: no Edit button for clients`);
    ok(await page.evaluate((w) => document.documentElement.scrollWidth <= w, vp.width), `${tag}: no sideways scroll`);
    await page.screenshot({ path: `${OUT}/client-${tag}.png`, fullPage: true });
    ok(/Jane Sample/.test(await page.textContent(".intro")) && /Stephanie Cramm/.test(await page.textContent("#introTeam.solo")) && /243972/.test(await page.textContent("#introTeam")), `${tag}: welcome names the client and Stephanie`);
    const hello = () => page.evaluate(() => document.getElementById("ifName").textContent);
    ok((await hello()) === "Jane, let's get you home." && /Prepared for Jane Sample/.test(await page.textContent(".intro .sample")), `${tag}: opens on the home, no address yet (${await hello()})`);
    ok(await page.evaluate(async () => { const i = [...document.querySelectorAll("#introTeam .it-av.s img, .intro-with img")]; await Promise.all(i.map((x) => x.decode())); return i.length === 2 && i.every((x) => x.naturalWidth === 160); }), `${tag}: Stephanie's photo loads`);
    const names = await page.evaluate(() => ["Jane & Tom Sample", "Jane Sample and Tom Sample", "Sample, Jane", "The Sample Family", "J. Sample", "Mary-Kate O'Sample", ""].map(firstNames).join("|"));
    ok(names === "Jane & Tom|Jane & Tom|Jane|||Mary-Kate|", `${tag}: first names (${names})`);
    const tagged = await page.evaluate(() => { const t = (f) => { state.scenarios.forEach(f); drawHello(); return document.getElementById("ifName").textContent; }; const r = [t((s) => { s.home_tag = "123 Main St"; }), t((s, i) => { if (i) delete s.home_tag; }), t((s) => { s.home_tag = "Home 1"; })]; t((s) => { delete s.home_tag; }); return r; });
    ok(tagged[0] === "Jane, picture yourself at 123 Main St" && tagged[1] === "Jane, let's get you home." && tagged[2] === tagged[1], `${tag}: the address shows only when every option is for that home (${tagged})`);
    ok(await page.evaluate(() => { const y = (q) => document.querySelector(q).getBoundingClientRect().top; return y("#introHomes") > y("#optCards"); }), `${tag}: Compare homes box sits under the answer`);
    const top = await page.evaluate(() => { const y = (q) => document.querySelector(q).getBoundingClientRect().top + scrollY; return { team: y("#introTeam"), answer: y("#answerH"), tiles: y("#highlights"), next: y("#nextSteps"), calls: [...document.querySelectorAll('a[href="tel:+13039316776"]')].filter((a) => a.offsetParent && a.getBoundingClientRect().top + scrollY < y("#answerH")).length }; });
    ok(vp.width < 700 ? top.tiles < 560 /* 480 + the required sentence at the top */ && top.team > top.tiles && top.team < top.next : top.team < top.answer, `${tag}: ${vp.width < 700 ? "the answer is on the first screen, the team sits above Next steps" : "the team sits beside the name"} (${JSON.stringify(top)})`);
    ok(!/rate quote/.test(await page.innerText(".intro")) && /Estimates, not a rate quote/.test(await page.innerText("footer.disclosure")), `${tag}: "Estimates, not a rate quote" sits in the footer`);
    await page.evaluate(() => { const sampleIn = (c) => { const s = CALCS[c.kind].blank({ price: 450000, rate: 6.875, rent: 2600, loan: 360000, value: 450000 }); Object.keys(s).forEach((x) => { if (c.data[x] === "" || c.data[x] == null) c.data[x] = s[x]; }); if (c.kind === "debt") c.data.debts = s.debts; }; ["cow", "rvb", "aff", "debt", "amort", "arm", "equity", "invest", "cash"].forEach((k) => { addCalc(k, null, true); sampleIn(file.calcs[file.calcs.length - 1]); }); drawTabs(); });
    if (vp.width < 700) {
      await page.click("#toolMenu"); ok(await page.$$eval("#planWays .pw", (b) => b.length === 12 && b.every((x) => x.offsetParent && x.scrollWidth <= x.clientWidth)) && !(await page.$(".pw-more")), "phone: the menu opens with every tool listed");
      await page.setViewportSize({ width: vp.width, height: 560 }); await page.click("#toolMenu"); await page.click("#toolMenu");
      const bar = () => page.evaluate(() => { const b = document.querySelector(".pw-bar b").getBoundingClientRect(), p = document.querySelector("#planWays").getBoundingClientRect(); return { y: b.top, x: b.left + 2, h: b.height, in: b.height > 20 && b.top >= p.top && b.bottom <= p.bottom && b.right <= p.right }; });
      await page.$eval("#planWays", (p) => { p.scrollTop = 0; }); await page.waitForTimeout(100); const b0 = await bar();
      await page.mouse.move(b0.x, b0.y + b0.h / 2); await page.mouse.down(); await page.mouse.move(b0.x, b0.y + b0.h / 2 + 400); await page.mouse.up(); await page.waitForTimeout(100); const b1 = await bar();
      ok(b0.in && b1.in && b1.y > b0.y && await page.$eval("#planWays", (p) => p.scrollTop + p.clientHeight >= p.scrollHeight - 2), "phone: a scroll bar shows, follows the list and can be dragged");
      await page.setViewportSize(vp);
      ok(await page.$$eval("#planWays .pw svg", (v) => new Set(v.map((x) => x.innerHTML)).size === v.length), "phone: every tool has its own icon");
      await page.click('#planWays .pw:has-text("Paying cash")').catch(() => page.click("#planWays .pw >> nth=9")); await page.waitForTimeout(500);
      ok(await page.evaluate(() => document.body.dataset.kind) === "cash" && !(await page.isVisible("#planWays")), "phone: picking one opens it and closes the menu");
      ok(/Explore all 12 tools/.test(await page.innerText("#toolMenu")), "phone: the bar invites people to explore the tools");
    } else await page.evaluate(() => activate(file.calcs.find((c) => c.kind === "cash").id));
    const bad = []; for (const k of await page.evaluate(() => file.calcs.map((c) => c.kind))) {
      const v = await page.evaluate((k) => { activate(file.calcs.find((c) => c.kind === k).id); const w = document.querySelector("#whatIf"), b = [...w.querySelectorAll("button")], prev = w.previousElementSibling; return { n: b.length, seen: !!w.offsetParent, under: prev && (prev.matches(".highlights, .pair-w") || prev.id === "optCards") && !!prev.offsetParent, self: b.some((x) => wayTabs()[x.dataset.way].kind === k) }; }, k);
      if (v.n !== 3 || !v.seen || !v.under || v.self) bad.push([k, v]); }
    ok(!bad.length, `${tag}: every tool has three "What if" questions right under its answer ${JSON.stringify(bad)}`);
    await page.evaluate(() => activate(file.calcs.find((c) => c.kind === "rvb").id)); await page.click("#rvbSec .results-head .seg button >> nth=2"); await page.waitForTimeout(200);
    ok(await page.isVisible(".pair-w + #whatIf"), `${tag}: the questions stay when the numbers change`); await page.click('#whatIf button:has-text("I wait to buy?")'); await page.waitForTimeout(400);
    ok(await page.evaluate(() => document.body.dataset.kind) === "cow", `${tag}: tapping a question opens the tool that answers it`);
    await page.evaluate(() => activate(file.calcs.find((c) => c.kind === "cash").id));
    ok(!(await page.isVisible("#introHomes")) && await page.isVisible("footer .est-line"), `${tag}: other tools skip the homes box and keep the footer line`);
    await page.emulateMedia({ media: "print" }); ok(await page.isVisible("footer .est-line") && /565968/.test(await page.innerText("footer.disclosure")), `${tag}: printouts carry the estimate line and NMLS numbers`); await page.emulateMedia({ media: "screen" });
    await page.evaluate(() => { activate(file.calcs[0].id); scrollTo(0, 0); }); await page.waitForTimeout(600);
    ok(top.calls === 1, `${tag}: Stephanie's Call button is there once, not twice`);
    if (tag === "phone") {
      ok(await page.$$eval("#optCards .oc.open", (x) => x.length) === 1 && await page.$("#optCards .oc.open.win"), "phone: only the winner is open");
      await page.click('[data-oc="2"]'); await page.waitForTimeout(80);
      ok(await page.evaluate(() => document.querySelectorAll("#optCards .oc")[2].classList.contains("open") && document.querySelectorAll("#optCards .oc.open").length === 1), "phone: tapping a card opens it");
      await page.click('[data-oc="2"]'); await page.waitForTimeout(80);
      ok(await page.$$eval("#optCards .oc.open", (x) => x.length) === 0, "phone: tapping again closes it");
    } else { await page.emulateMedia({ media: "print" }); await page.screenshot({ path: `${OUT}/client-print.png` }); }
    await ctx.close();
  }),
  (async () => { // Staff bar, client list, file, assistant and folded inputs (step 2)
    const { ctx, page } = await staff(browser, fileOf(["a", "b", "c"], { closing: { template: "Xpert Purchase", items: [{ name: "Underwriting Fee", amt: 1295, pct: 0, by: "B", apr: true }] } }), { width: 1440, height: 1000 });
    const vis = (q) => page.evaluate((q) => { const e = document.querySelector(q); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden"; }, q);
    ok(await page.evaluate(() => { const y = (q) => { const r = document.querySelector(q).getBoundingClientRect(); return r.top + r.height / 2; }; return Math.abs(y("#whoBtn") - y("#calcTabs")) < 12 && Math.abs(y("#whoBtn") - y("#tbShare")) < 12; }), "bar: client, tabs and Share sit on one row");
    ok(await page.evaluate(() => ["homeSec", "closingSec", "optionsSec"].every((id) => document.getElementById(id).classList.contains("folded"))), "a saved client opens with inputs folded");
    ok(/\$450,000.*taxes \$3,600\/yr/.test(await page.textContent("#homeSec .fold-sum")) && /Xpert Purchase/.test(await page.textContent("#closingSec .fold-sum")), "folded rows say what's in them");
    await page.screenshot({ path: `${OUT}/bar-closed.png`, fullPage: true });
    await page.click("#whoBtn"); ok(await vis("#search") && await vis("#newBtn") && await vis("#list [data-id]"), "client name opens the list, search and + New client");
    await page.screenshot({ path: `${OUT}/bar-list.png` });
    await page.keyboard.press("Escape"); ok(!(await vis("#search")), "Escape closes the list");
    await page.click("#waMore"); ok(await vis("#waLenders") && await vis("#waPre") && await vis("#waPrint") && await vis("#waCompare"), "For Jane: lenders, pre-approval, print, compare"); await page.screenshot({ path: `${OUT}/bar-menu.png` });
    await page.click("#waFile"); ok(await vis("#cName") && await vis("#backBtn") && await vis("#fileDet") && !(await vis("#waLenders")), "File & notes opens the client's file");
    await page.click("#notesBox > summary"); await page.click("#fileDet > summary"); ok(await vis("#cNotes") && await vis("#delBtn") && await vis("#archBtn"), "notes, archive and delete are there"); await page.screenshot({ path: `${OUT}/bar-file.png` });
    await page.mouse.click(200, 900); ok(!(await vis("#cName")), "clicking away closes the file");
    // A fourth option from under the cards (David 2026-12-21)
    ok(/Add option D/.test(await page.textContent("#ocMore")) && await vis('[data-more="add"]'), "+ Add option D sits under the cards"); await page.locator("#ocMore").scrollIntoViewIfNeeded(); await page.screenshot({ path: `${OUT}/add-d.png` });
    await page.click('[data-more="add"]'); await page.waitForTimeout(300); ok(await page.evaluate(() => state.scenarios.length === 4 && document.querySelectorAll("#optCards .oc").length === 4 && document.activeElement.id === "s3-name"), "it adds D and goes to its name");
    ok(/\+ another/.test(await page.textContent("#ocMore")) && !(await vis('[data-more="add"]')), "at four, it says how to compare more"); await page.screenshot({ path: `${OUT}/added-d.png` });
    await page.evaluate(() => { scrollTo(0, 0); document.querySelector('[data-remove="3"]').click(); fold("optionsSec", true); });
    await page.click("#homeSec .fold-btn"); ok(await vis("#price"), "Edit opens the home"); await page.fill("#price", "500000"); ok(/\$500,000/.test(await page.textContent("#homeSec .fold-sum")), "the line follows the edit");
    await page.screenshot({ path: `${OUT}/bar-edit.png` }); await page.click("#homeSec .fold-btn"); ok(!(await vis("#price")), "Done folds it");
    await page.click('.jump-links [data-to="closingSec"]'); ok(await vis("#feeTpl"), "Jump to opens the section it goes to");
    ok(!(await vis("#asLog")) && await vis("#quickIn") && await vis("#lenderBtn"), "assistant waits as one bar"); await page.fill("#quickIn", "make B 10% down"); await page.click("#quickBtn");
    ok(await vis("#asLog"), "asking opens the conversation"); await page.waitForTimeout(600); await page.screenshot({ path: `${OUT}/bar-assistant.png` }); await page.click("#asHide"); ok(!(await vis("#asLog")), "Hide tucks it away");
    ok(await vis("#ideasRow button"), "Show your client ideas are on the page");
    await page.click("#whoBtn"); await page.click("#newBtn"); await page.waitForTimeout(500);
    ok(await page.evaluate(() => document.activeElement.id === "cName") && await vis("#price"), "+ New client: name first, inputs open");
    // Nothing entered yet: no tiles and no amounts (David 2026-12-21: keep the bar, hide the tiles)
    await page.keyboard.press("Escape"); const quiet = () => page.evaluate(() => !/\$/.test(document.querySelector("#answerSec").innerText) && ["#highlights", "#resultsSec", "#chartsBox", "#jumpBar", "#optCards .oc"].every((q) => { const e = document.querySelector(q); return !e || !e.getClientRects().length; }));
    ok(await quiet() && /Let's build your client's options/.test(await page.textContent(".st h2")), "new client: no tiles, cards, table or amounts yet");
    await page.click('[data-start="home"]'); await page.fill("#price", "520000"); ok(await page.evaluate(() => document.querySelectorAll("#optCards .oc").length === state.scenarios.length && document.querySelectorAll("#highlights .tile").length === 4 && !document.body.classList.contains("ghosted")), "typing the home's price brings the answers in");
    await page.evaluate(() => { newComparison(); paneShow("client"); }); await page.click('[data-start="sample"]'); ok(await vis("#optCards .oc") && await vis("#resultsSec"), "Use the example numbers shows them");
    await page.evaluate(() => { newComparison(); paneShow("list"); }); await page.waitForTimeout(300);
    ok(await quiet() && /^Good (morning|afternoon|evening)/.test(await page.textContent(".st h2")) && await page.evaluate(() => document.querySelectorAll(".st-c").length === 2), "start screen: a greeting and the latest clients, no amounts");
    ok(await page.evaluate(() => { const y = (q) => { const r = document.querySelector(q).getBoundingClientRect(); return r.top + r.height / 2; }; return Math.abs(y("#whoBtn") - y("#calcTabs")) < 12 && Math.abs(y("#whoBtn") - y("#tbShare")) < 12; }) && /Choose a client/.test(await page.textContent("#whoBtn")) && !(await vis("#savedPane")), "start screen: the one-row bar, list tucked away");
    ok(await page.evaluate(() => [...document.querySelectorAll(".fold-sum")].every((e) => !/\$/.test(e.textContent))), "start screen: folded rows show no amounts");
    await page.click("#whoBtn"); ok(await vis("#list [data-id]") && await vis("#newBtn"), "Choose a client opens the list"); await page.keyboard.press("Escape");
    await page.click(".st-c"); await page.waitForFunction(() => current && current.id && document.querySelector("#optCards .oc")); ok(/Jane Sample/.test(await page.textContent("#whoBtn")), "a recent client opens in one tap");
    await page.click(".brandbar .logo-a"); await page.waitForTimeout(500); ok(/Choose a client/.test(await page.textContent("#whoBtn")) && await vis(".st"), "the logo goes home from an open client");
    await page.screenshot({ path: `${OUT}/bar-start.png` }); await ctx.close();
  })(),
  (async () => { // Refinance with cash back, two identical options (all tied), one option
    let x = await clientLink(browser, fileOf(["a", "c"], { payoff: 350000, closing: { template: "Xpert Refinance", items: [] } }), { width: 1280, height: 900 }, "Refinance Options");
    ok(/Cash back to you/.test(await x.page.textContent("#optCards")) && /loan/.test(await x.page.textContent(".oc-f")) && !/down/.test(await x.page.textContent("#optCards")), "refinance: cash back and loan amount, no down payment"); await x.page.screenshot({ path: `${OUT}/client-refi.png` }); await x.ctx.close();
    x = await clientLink(browser, fileOf(["a", "a"]), { width: 1280, height: 900 }); ok(!(await x.page.$(".oc.win")) && /same for every option/.test(await x.page.textContent("#optCards")), "ties: no winner"); await x.ctx.close();
    x = await clientLink(browser, fileOf(["a"]), { width: 1280, height: 900 }); ok(!(await x.page.$(".oc.win")) && !(await x.page.$(".oc-d")), "one option: plain card"); await x.ctx.close();
  })(),
  ...["compare", "rvb"].map(async (tool) => { const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 } }), page = await ctx.newPage(); await serve(page); await page.goto(`https://compare.thatmortgagecouple.com/workspace.html?tool=${tool}&embed=1`); await page.waitForFunction(() => document.body.classList.contains("public")); await page.waitForTimeout(800);
    ok(await page.evaluate(() => !document.querySelector(".tile, .oc") || ![...document.querySelectorAll(".tile, .oc")].some((x) => x.offsetParent)), `public ${tool}: no cards`);
    ok(await page.evaluate(() => [...document.querySelectorAll(".hl")].some((x) => x.offsetParent)), `public ${tool}: plain boxes still show`);
    if (tool === "compare") ok((await page.textContent("#answerH")) === "How they compare", "public compare: heading unchanged"); await ctx.close(); })
  ]);
  await browser.close();
  console.log(fail ? `\n${fail} FAILED` : "\nall passed"); process.exit(fail ? 1 : 0);
})();
