// Run: node tests/compare-homes.test.js   (free: no AI, no database; uses the pre-installed Playwright)
// Checks "Compare homes" on a client link (compare-homes.js, David 2026-12-19):
//   1. The "Compare homes" card shows on the phone tool cards and as a tab, and opens full screen.
//   2. Screenshots go to the listing reader (faked here) one by one; a tall screenshot goes as pieces; the picture is
//      never sent anywhere else (the save call carries numbers only).
//   3. Only the missing facts are asked, one at a time; then the side-by-side matches the page's own math (analyze()).
//   4. Seller credit lowers cash to close; a seller 2-1 buydown shows a year-1 payment; "Send these to Stephanie" saves.
// Needs supabase-js UMD at /tmp/sbjs/package/dist/umd/supabase.js (npm pack @supabase/supabase-js@2.119.2; jsdelivr is blocked here).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const SBJS = "/tmp/sbjs/package/dist/umd/supabase.js";
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml" };
const SHOTS = path.join(ROOT, "tests", "fixtures");

let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log("FAIL", m); } else console.log("ok  ", m); };

// What the fake reader "finds" in each picture, in order
const LISTINGS = [
  { is_listing: true, address: "4821 Aspen Ct, Denver, CO", price: 485000, taxes: 3120, taxes_source: "listing", hoa: 0, hoa_source: "none_stated", credit: 0, buydown: "none", offer_choice: false, seller_offer: "", beds: 3, baths: 2, sqft: 1800, note: "" },
  { is_listing: true, address: "1190 Willow Ln, Denver, CO", price: 510000, taxes: 3480, taxes_source: "listing", hoa: 45, hoa_source: "listing", credit: 10000, buydown: "none", offer_choice: true, seller_offer: "$10,000 toward closing costs or rate buydown", beds: 4, baths: 2.5, sqft: 2100, note: "" },
  { is_listing: true, address: "77 Ridge View Dr, Denver, CO", price: 499000, taxes: 0, taxes_source: "none", hoa: 120, hoa_source: "listing", credit: 0, buydown: "2-1", offer_choice: false, seller_offer: "Seller-paid 2-1 buydown", beds: 3, baths: 2, sqft: 1700, note: "", new_build: true },
  { is_listing: true, address: "2260 Cedar St, Denver, CO", price: 465000, taxes: 3900, taxes_source: "listing", hoa: 0, hoa_source: "not_shown", credit: 0, buydown: "none", offer_choice: false, seller_offer: "", beds: 3, baths: 2, sqft: 1650, note: "" },
];

(async () => {
  if (!fs.existsSync(SBJS)) { console.log("Missing " + SBJS + ": run  mkdir -p /tmp/sbjs && cd /tmp/sbjs && npm pack @supabase/supabase-js@2.119.2 && tar xzf *.tgz"); process.exit(1); }
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch();
  // Fixture "screenshots": a normal phone screenshot and a very tall one (made here so nothing real is stored)
  {
    const p = await browser.newPage();
    await p.setContent("<canvas id=c></canvas>");
    const mk = async (w, h, f) => { const b64 = await p.evaluate(([w, h]) => { const c = document.getElementById("c"); c.width = w; c.height = h; const g = c.getContext("2d"); g.fillStyle = "#dde"; g.fillRect(0, 0, w, h); g.fillStyle = "#333"; g.font = "48px sans-serif"; g.fillText("Listing $485,000", 40, 120); return c.toDataURL("image/png").split(",")[1]; }, [w, h]); fs.writeFileSync(path.join(SHOTS, f), Buffer.from(b64, "base64")); };
    await mk(660, 1434, "shot-normal.png"); await mk(660, 4300, "shot-tall.png");
    await p.close();
  }
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => { fail++; console.log("FAIL page error:", e.message); });
  const reads = [], saves = [], mores = [];
  let savedRow = null, readN = 0;
  await page.route("https://compare.thatmortgagecouple.com/**", (r) => {
    const f = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.fulfill({ status: 404, body: "" });
    r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || "text/plain", body: fs.readFileSync(f) });
  });
  await page.route("**/cdn.jsdelivr.net/npm/@supabase/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: fs.readFileSync(SBJS) }));
  await page.route(/fonts\.(googleapis|gstatic)\.com|challenges\.cloudflare\.com/, (r) => r.abort());
  let file = null;
  // (Playwright tries the newest route first, so this catch-all goes before the specific ones)
  await page.route("**/rest/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.route("**/rest/v1/rpc/get_shared_comparison", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ client_name: "John Jones", title: "Purchase Options: 30 Yr Fixed", data: file, updated_at: "2026-12-16T12:00:00Z" }]) }));
  await page.route("**/functions/v1/draft-reader", async (r) => {
    const b = JSON.parse(r.request().postData() || "{}");
    if (b.mode === "listing") { reads.push(b); const x = LISTINGS[readN++ % LISTINGS.length]; await new Promise((ok) => setTimeout(ok, 150)); return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ home: x }) }); }
    if (b.mode === "more") { mores.push(b); return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b.action === "list" ? { kinds: [] } : { ok: true }) }); }
    if (b.mode === "homes" && b.action === "load") return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(savedRow || { homes: [], loan: null }) });
    if (b.mode === "homes") { saves.push(b); savedRow = { homes: b.homes, loan: b.loan }; return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, saved: b.homes.length }) }); }
    return r.fulfill({ status: 200, contentType: "application/json", body: "{}" }); // view tracking etc.
  });

  // A client file like John's: the Purchase fee template, options A (15% down, 1 pt), B (20% down), C (25% down), plus Cost of waiting
  await page.goto("https://compare.thatmortgagecouple.com/workspace.html?tool=cow&stay=1");
  file = await page.evaluate(() => {
    const items = JSON.parse(JSON.stringify(DEFAULT_FEE_TEMPLATES.find((t) => /^purchase/i.test(t.name) || /Xpert Purchase/i.test(t.name)) || DEFAULT_FEE_TEMPLATES[0])).items;
    const cmp = { price: 499999, taxes: 4000, insurance: 2750, hoa: 0, appreciation: 3, cashReturn: 6, horizon: 7, taxPct: 0.8, insPct: 0.55, scAll: null, closing: { template: "Purchase", items },
      scenarios: [
        { name: "30 Yr Fixed - 1 Point, 15% Down", type: "conv", term: 30, rate: 7.875, points: 1, fees: 1495, downPct: 15, mi: 0.3 },
        { name: "30 Yr Fixed - 0 Points, 20% Down", type: "conv", term: 30, rate: 6.875, points: 0, fees: 1495, downPct: 20, mi: 0 },
        { name: "30 Yr Fixed - 0 Points, 25% Down", type: "conv", term: 30, rate: 6.75, points: 0, fees: 1495, downPct: 25, mi: 0 }] };
    return { v: 2, active: "t1", calcs: [{ id: "t1", kind: "compare", title: "Loan comparison", shared: true, data: cmp }, { id: "t2", kind: "cow", title: "Cost of waiting", shared: true, data: CALCS.cow.blank({ price: 499999, rate: 6.875, downPct: 20 }) }] };
  });

  await page.goto("https://compare.thatmortgagecouple.com/workspace.html?c=11111111-2222-4333-8444-555555555555&notrack=1");
    await page.waitForSelector("#planWays .pw", { state: "attached", timeout: 15000 });
  const cards = await page.$$eval("#planWays .pw b", (b) => b.map((x) => x.textContent));
  ok(cards.includes("Compare homes"), `phone tool cards include Compare homes: ${cards.join(" / ")}`);
  ok(/all 4 tools/.test(await page.textContent("#toolMenu")), "the tool menu counts it: " + (await page.textContent("#toolMenu")));
  ok(await page.$("#calcTabs [data-homes]"), "Compare homes is also a tab");
  // the sliding tab row shows it slides: teal arrow on the side with more tabs (David 2026-12-19)
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(500);
  ok(!(await page.isVisible("#tabWrap")) && await page.isVisible("#toolMenu"), "phones get one tool menu, not the sliding tabs too");
  await page.evaluate(() => { document.body.classList.remove("has-tools"); dispatchEvent(new Event("resize")); }); await page.waitForTimeout(300); // the sliding row itself (computers, staff) still works
  const arrows = async () => page.evaluate(() => ({ cls: document.getElementById("tabWrap").className, l: getComputedStyle(document.querySelector(".tab-arr.l")).display, r: getComputedStyle(document.querySelector(".tab-arr.r")).display, x: document.getElementById("calcTabs").scrollLeft }));
  let ar = await arrows();
  ok(ar.r === "grid" && ar.l === "none", `tab row: right arrow only at the start (${ar.cls})`);
  await page.locator(".tabbar").screenshot({ path: "/tmp/tabs-start.png" });
  await page.click(".tab-arr.r", { force: true }); await page.waitForTimeout(700);
  ar = await arrows();
  ok(ar.x > 50 && ar.l === "grid", `tapping › slides the tabs (scrollLeft ${ar.x}, left arrow ${ar.l})`);
  await page.locator(".tabbar").screenshot({ path: "/tmp/tabs-moved.png" });
  await page.evaluate(() => { const b = document.getElementById("calcTabs"); b.style.scrollBehavior = "auto"; b.scrollLeft = 0; b.style.scrollBehavior = ""; document.body.classList.add("has-tools"); }); await page.waitForTimeout(200);
  ok(await page.isVisible("#introHomes"), "the homes line shows under the answer");
  await page.screenshot({ path: "/tmp/ch-0-header.png" });
  ok(/Shopping for a home/.test(await page.textContent("#introHomes")) && !(await page.$("#introHomes .hm-h")), "one slim line before any homes are added");
  await page.screenshot({ path: "/tmp/ch-1-cards.png" });

  // Open it from the card, on the Cost of waiting tab so the loan numbers come from the saved comparison
  await page.click("#toolMenu"); await page.click('#planWays .pw:has-text("Cost of waiting")');
  await page.click("#toolMenu"); await page.click('#planWays .pw:has-text("Compare homes")');
  await page.waitForSelector("#chm .chm-btn.teal");
  ok(await page.evaluate(() => document.body.classList.contains("chm-open")), "opens full screen");
  await page.screenshot({ path: "/tmp/ch-2-add.png" });

  // Four screenshots: three normal, one very tall
  await page.setInputFiles("#chmFile", [path.join(SHOTS, "shot-normal.png"), path.join(SHOTS, "shot-normal.png"), path.join(SHOTS, "shot-tall.png"), path.join(SHOTS, "shot-normal.png")]);
  await page.waitForFunction(() => document.querySelectorAll(".chm-th .ok").length === 4, null, { timeout: 15000 });
  ok(reads.length === 4, `four reads (${reads.length})`);
  ok(reads.every((b) => b.token && (b.image || b.images)), "each read carries the link token and the picture");
  ok(reads.filter((b) => Array.isArray(b.images) && b.images.length >= 2).length === 1, "the tall screenshot went as pieces");
  ok(reads.every((b) => (b.image || b.images.join("")).length < 1200000), "pictures were shrunk before sending");
  await page.screenshot({ path: "/tmp/ch-3-read.png" });

  await page.click('[data-act="next"]');
  await page.waitForSelector("#chmQ");
  const q1 = await page.textContent("#chmQ p");
  ok(/Willow/.test(q1) && /seller is offering/.test(q1), "first question: how to use Willow's seller money: " + q1);
  await page.screenshot({ path: "/tmp/ch-4-question.png" });
  await page.click('[data-qa="use-costs"]');
  const q2 = await page.textContent("#chmQ p");
  ok(/Ridge View/.test(q2) && /property taxes/.test(q2), "then Ridge View's missing taxes: " + q2);
  ok(/\$457\/mo/.test(await page.textContent("#chmQ")), "Ridge View is new construction in Colorado: estimate uses 1.1% ($457/mo)");
  await page.click('[data-qa="taxes-est"]');
  const q3 = await page.textContent("#chmQ p");
  ok(/Cedar/.test(q3) && /HOA/.test(q3), "then Cedar's HOA: " + q3);
  ok(!(await page.$('[data-act="compare"]:not([disabled])')), "side by side waits until the questions are done");
  await page.click('[data-qa="hoa-no"]');
  ok(!(await page.$("#chmQ")), "no more questions (Aspen said no HOA, Willow showed one)");
  await page.click('[data-act="compare"]');
  await page.waitForSelector(".chm-t");
  await page.screenshot({ path: "/tmp/ch-5-compare.png", fullPage: false });

  // Homes as cards (David 2026-12-21): one question at a time, right winner, a "why" whose dollars match the table's numbers
  for (const m of ["price", "cash", "pay"]) {
    await page.click(`.chc-tiles [data-matter="${m}"]`);
    const c = await page.evaluate((m) => {
      const rows = [...document.querySelectorAll(".chm-t tr")].map((tr) => [...tr.children].map((td) => td.innerText.trim())), num = (t) => +(t.match(/\$([\d,]+)/) || [0, "0"])[1].replace(/,/g, "");
      const get = (l) => rows.find((r) => r[0] === l).slice(1).map(num), pay = get("Total monthly"), cash = get("Cash to close"), price = [...document.querySelectorAll(".chm-t thead small")].map((x) => num(x.textContent));
      const v = { pay, cash, price }[m], best = Math.min(...v), cards = [...document.querySelectorAll(".chc .oc")], w = cards.findIndex((x) => x.classList.contains("win")), why = (document.querySelector(".chc .oc-why") || {}).textContent || "";
      const diffs = [pay, cash, price].flatMap((a) => a.map((x) => Math.abs(x - a[w]))), bad = (why.match(/\$[\d,]+/g) || []).map((x) => num(x)).filter((x) => !diffs.some((d) => Math.abs(d - x) <= 1));
      return { ok: v[w] === best && num(cards[w].querySelector(".oc-v").textContent) === best && !bad.length, open: document.querySelectorAll(".chc .oc.open").length, why, phone: innerWidth <= 760, over: document.querySelector("#chmIn").scrollWidth - document.querySelector("#chmIn").clientWidth };
    }, m);
    ok(c.ok && c.over <= 1 && (!c.phone || c.open === 1), `home cards (${m}): ${c.why} ${JSON.stringify(c)}`);
  }
  await page.screenshot({ path: "/tmp/ch-5b-cards.png" });

  // Same math as the page: each home on option A, checked against analyze()
  const check = await page.evaluate(() => {
    const cells = [...document.querySelectorAll(".chm-t tr")].map((tr) => [...tr.children].map((td) => td.innerText.trim()));
    return { cells, head: cells[0] };
  });
  const rowOf = (label) => check.cells.find((r) => r[0].startsWith(label));
  const tot = rowOf("Total monthly"), cash = rowOf("Cash to close"), credit = rowOf("Seller credit");
  ok(tot && tot.length === 5, "four homes side by side: " + (tot || []).join(" | "));
  ok(credit && /−\$10,000/.test(credit[2]), "Willow's $10,000 seller credit is subtracted: " + (credit || []).join(" | "));
  ok(tot && /Year 1/.test(tot[3]), "Ridge View shows its year-1 buydown payment: " + (tot || [])[3]);
  const want = await page.evaluate(() => {
    const s = JSON.parse(JSON.stringify(file.calcs.find((c) => c.kind === "compare").data.scenarios[0]));
    const keep = { ...state }; Object.assign(state, JSON.parse(JSON.stringify(file.calcs.find((c) => c.kind === "compare").data)));
    try { s.home = { price: 485000, taxes: 3120, insurance: Math.round(485000 * 0.0055), hoa: 0 }; s.credit = 0; s.bd = 0; const r = analyze(s); return { total: Math.round(r.total), cash: Math.round(r.cashToClose) }; }
    finally { Object.assign(state, keep); }
  });
  ok(tot && tot[1].startsWith("$" + want.total.toLocaleString("en-US")), `Aspen monthly ${tot && tot[1].split("\n")[0]} = page math $${want.total.toLocaleString("en-US")}`);
  ok(cash && cash[1].startsWith("$" + want.cash.toLocaleString("en-US")), `Aspen cash to close ${cash && cash[1].split("\n")[0]} = page math $${want.cash.toLocaleString("en-US")}`);
  const mi = rowOf("Mortgage insurance");
  ok(mi && /\$/.test(mi[1]), "option A (15% down) shows mortgage insurance: " + (mi || []).join(" | "));

  // Switch to option B: no MI row
  await page.click('.chm-lp[data-loan="1"]');
  ok(!(await page.$('.chm-t td:text-is("Mortgage insurance")')), "option B (20% down): no mortgage insurance row");
  await page.screenshot({ path: "/tmp/ch-6-option-b.png" });

  // David 2026-12-19 feedback: tight columns so the next home peeks in, a swipe tag + Next home, steps bar, big A/B/C
  const lay = await page.evaluate(() => { const w = document.querySelector(".chm-tw"), th = [...document.querySelectorAll(".chm-t thead th")].map((x) => x.getBoundingClientRect());
    return { wr: w.getBoundingClientRect().right, h1: th[1].right, h2l: th[2].left, h2r: th[2].right, sw: !document.querySelector(".chm-sw").hidden, steps: [...document.querySelectorAll("#chmSteps button")].map((b) => b.textContent + (b.hasAttribute("aria-current") ? "*" : "")) }; });
  ok(lay.h1 < lay.wr && lay.h2l < lay.wr - 40, `on a phone the first home and part of the next show (cols end ${Math.round(lay.h1)}, next starts ${Math.round(lay.h2l)}, box ${Math.round(lay.wr)})`);
  ok(lay.sw, "Swipe for the next home bar shows");
  ok(lay.steps.join("/") === "1Add homes/2Check numbers/3Compare*", "steps bar: " + lay.steps.join(" / "));
  ok((await page.$$("#chm .chm-lp")).length === 3 && await page.isVisible(".chm-lname"), "big A/B/C buttons with the option's name");
  await page.click("#chm [data-nexthome]"); await page.waitForTimeout(700);
  ok(await page.$eval(".chm-tw", (w) => w.scrollLeft) > 60, "Next home scrolls to the next home");
  ok(await page.$eval(".chm-swt", (x) => x.classList.contains("gone")), "the swipe tag goes away once they've moved");
  await page.screenshot({ path: "/tmp/ch-6b-next.png" });
  await page.click('#chmSteps [data-step="found"]');
  ok(await page.isVisible(".chm-card"), "steps bar goes back to Check numbers");
  await page.click('#chmSteps [data-step="add"]');
  ok(!(await page.isVisible(".chm-what")) && await page.isVisible('[data-act="what"]'), "Add homes has a 'What should I screenshot?' link, demo folded away");
  await page.click('[data-act="what"]');
  ok(await page.isVisible(".chm-what"), "the link opens what to screenshot");
  await page.screenshot({ path: "/tmp/ch-6c-add.png" });
  await page.click('#chmSteps [data-step="compare"]');
  await page.waitForSelector(".chm-t");
  // Get pre-approved for one home
  await page.click('.chm-t [data-pre]');
  await page.waitForSelector(".chm-pre-ok");
  const pre = saves.find((b) => b.action === "preapprove");
  ok(pre && pre.home && pre.home.address && pre.home.pay > 0 && pre.home.cash > 0 && pre.homes.length === 4 && pre.loan === 1, "Get pre-approved sends that home with its payment and cash, plus the list: " + (pre && pre.home.address));
  ok(/Thanks!/.test(await page.textContent(".chm-msg")), "tells them Stephanie has the request");
  await page.screenshot({ path: "/tmp/ch-6d-pre.png" });

  // Saved numbers only, never pictures; "Send these to Stephanie"
  await page.click('[data-act="send"]');
  await page.waitForSelector(".chm-msg.good");
  const last = saves.filter((b) => b.action !== "preapprove").pop();
  ok(last && last.send === true && last.homes.length === 4 && last.loan === 1, "Send saves 4 homes on option B with send=true");
  ok(saves.every((b) => !/data:image/.test(JSON.stringify(b))), "no picture is ever in a save");
  ok(last && last.homes[1].credit === 10000 && last.homes[1].pay > 0 && last.homes[1].cash > 0, "saved home has its payment and cash to close");
  await page.screenshot({ path: "/tmp/ch-7-sent.png" });

  // Close and reopen on a new visit: the saved homes come back straight to the side by side
  await page.click(".chm-x");
  ok(!(await page.evaluate(() => document.body.classList.contains("chm-open"))), "X closes it");
  await page.reload();
  await page.waitForSelector("#toolMenu:not([hidden])", { timeout: 15000 });
  await page.click("#toolMenu"); await page.click('#planWays .pw:has-text("Compare homes")');
  await page.waitForSelector(".chm-t");
  ok((await page.$$(".chm-t thead th")).length === 5, "a new visit shows the saved homes side by side");
  // Pin a home: it moves to the front, can't be removed, and the header card leads with it (David 2026-12-19)
  const heads = async () => page.$$eval(".chm-t thead th", (t) => t.slice(1).map((x) => x.textContent));
  const before = await heads();
  await page.click(".chm-t thead th:nth-child(4) [data-pin]");
  const after = await heads();
  const nm = (x) => x.replace(/^(Pinned|Pin)/, "").split("$")[0].trim();
  ok(/^Pinned/.test(after[0]) && nm(after[0]) === nm(before[2]), "pinning the 3rd home moves it first: " + after[0]);
  ok(await page.$(".chm-t thead th.pinned"), "pinned column gets the teal top line");
  const pinTops = await page.$$eval(".chm-t thead .chm-pin", (b) => b.map((x) => Math.round(x.getBoundingClientRect().top)));
  const priceTops = await page.$$eval(".chm-t thead small", (b) => b.map((x) => Math.round(x.getBoundingClientRect().top)));
  ok(new Set(pinTops).size === 1 && new Set(priceTops).size === 1, `pins and prices line up across the columns (${pinTops} / ${priceTops})`);
  ok(await page.isVisible(".chm-tip") && await page.isVisible(".chm-useplan"), "the 'Like one?' tip and 'Use this home in my plan' buttons show");
  await page.click(".chm-tip"); await page.waitForTimeout(700);
  await page.screenshot({ path: "/tmp/ch-next-rows.png" });
  await page.screenshot({ path: "/tmp/ch-pin-compare.png" });
  await page.click('#chmSteps [data-step="add"]');
  const thumbs = await page.$$eval(".chm-th", (t) => t.map((x) => ({ pin: !!x.querySelector('[data-pin][aria-pressed="true"]'), rm: !!x.querySelector("[data-rm]") })));
  ok(thumbs.filter((x) => x.pin).length === 1 && thumbs.every((x) => x.pin !== x.rm), "pinned home has no remove button; the others do");
  const n0 = (await page.$$(".chm-th")).length;
  await page.click(".chm-th [data-rm]");
  ok((await page.$$(".chm-th")).length === n0 && (await page.textContent(".chm-th .chm-rm.ask")).includes("Remove"), "the x asks Remove? first instead of removing right away");
  await page.screenshot({ path: "/tmp/ch-pin-add.png" });
  await page.click(".chm-th .chm-rm.ask");
  ok((await page.$$(".chm-th")).length === n0 - 1, "second tap removes it");
  await page.click(".chm-x"); await page.waitForTimeout(1800);
  const pinnedSt = nm(after[0]);
  const mine = await page.$$eval("#introHomes .hm-h", (c) => c.map((x) => x.querySelector(".hm-n b").textContent + " " + x.querySelector(".hm-p b").textContent));
  ok(mine[0].startsWith(pinnedSt) && mine.every((t) => /\$[\d,]+$/.test(t)), "their homes show as cards with payments, pinned first: " + mine.join(" / "));
  ok(savedRow.homes.filter((h) => h.pinned).length === 1, "the pin is saved with the homes");
  await page.reload();
  await page.waitForSelector("#introHomes:not([hidden])", { timeout: 15000 }); await page.waitForTimeout(800);
  ok((await page.textContent("#introHomes .hm-n b")) === pinnedSt, "after a reload their pinned home still leads");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: "/tmp/ch-header-real.png" });
  // "See my whole plan with this home": the Loan comparison follows that home on their screen only (David 2026-12-19)
  const price0 = await page.$eval("#price", (e) => e.value);
  await page.click("#introHomes"); await page.waitForSelector(".chm-t");
  const pick = await page.$eval(".chm-t [data-plan]", (b) => b.dataset.plan);
  const pickPrice = await page.evaluate((id) => { const td = document.querySelector(`.chm-t [data-plan="${id}"]`).closest("td"); return document.querySelectorAll(".chm-t thead th")[td.cellIndex].querySelector("small").textContent.split(" ")[0]; }, pick);
  await page.click(`.chm-t [data-plan="${pick}"]`); await page.waitForTimeout(1800);
  ok(!(await page.evaluate(() => document.body.classList.contains("chm-open"))), "choosing it closes Compare homes");
  ok(await page.isVisible("#mineBar") && await page.isVisible('#mineBar [data-mv="home"]') && await page.getAttribute('#mineBar [data-mv="mine"]', "aria-pressed") === "true", "their version, with that home: " + (await page.textContent("#mineBar .mv-top")).trim());
  const priceNow = await page.$eval("#price", (e) => e.value);
  ok("$" + Number(priceNow).toLocaleString("en-US") === pickPrice && priceNow !== price0, `The home now uses that price (${priceNow}, was ${price0}, home ${pickPrice})`);
  ok(savedRow.homes.filter((h) => h.inplan).length === 1, "the choice is saved with their homes");
  ok(String(await page.evaluate(() => file.calcs.find((c) => c.kind === "cow").data.price)) === priceNow, "Cost of waiting uses that home's price too");
  await page.screenshot({ path: "/tmp/ch-plan-bar.png" });
  await page.reload();
  await page.waitForSelector("#introHomes:not([hidden])", { timeout: 15000 }); await page.waitForTimeout(1200);
  // this test's link is a staff device (notrack), which opens on Stephanie's plan; the client's version is one tap away
  if (await page.getAttribute('#mineBar [data-mv="mine"]', "aria-pressed") !== "true") { await page.click('#mineBar [data-mv="mine"]'); await page.waitForTimeout(400); }
  ok(await page.isVisible('#mineBar [data-mv="home"]') && (await page.$eval("#price", (e) => e.value)) === priceNow, "after a reload the plan still shows their home");
  if (await page.getAttribute('#mineBar [data-mv="mine"]', "aria-pressed") === "true") await page.click('#mineBar [data-mv="hers"]');
  await page.waitForTimeout(600);
  ok((await page.$eval("#price", (e) => e.value)) === price0, "Stephanie's plan puts her numbers back");
  ok(String(await page.evaluate(() => file.calcs.find((c) => c.kind === "cow").data.price)) === "499999", "and Cost of waiting is back to Stephanie's price");
  await page.click('#mineBar [data-mv="edit"]'); await page.click('#mineBar [data-mv="over"]'); await page.waitForTimeout(1800);
  ok(savedRow.homes.every((h) => !h.inplan), "Start over takes the home out of their version, and that's saved too");
  // "Want to see more?": tools Stephanie didn't include; a tap asks her (David 2026-12-19)
  const sm = await page.$$eval("#seeMore .sm-t b", (b) => b.map((x) => x.textContent));
  ok(await page.isVisible("#seeMore") && sm.join("/") === "Future Refinance/Rent vs buy/Extra payments", "Want to see more? lists the tools not in the plan: " + sm.join(" / "));
  await page.click('#seeMore [data-more-ask="fr"]'); await page.waitForTimeout(400);
  ok(mores.some((b) => b.action === "ask" && b.kind === "fr" && b.token), "tapping Ask Stephanie sends the ask for Future Refinance");
  ok(/✓ Asked/.test(await page.textContent('#seeMore [data-more-ask="fr"]')) && /Stephanie will add Future Refinance/.test(await page.textContent("#seeMore")), "it turns to ✓ Asked with a thank-you");
  await (await page.$("#seeMore")).screenshot({ path: "/tmp/ch-see-more.png" });
  // Stephanie's side: the file shows a note with a one-tap "Use this home in the plan" (page switched to staff mode here)
  const note = await page.evaluate(async () => {
    document.body.classList.remove("readonly"); document.body.classList.add("staff");
    current = { id: "x1", client_name: "John Jones" };
    sb.from = () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { homes: [{ address: "456 Park Ave, Denver, CO", price: 550000, taxes: 4400, hoa: 0, credit: 0, buydown: "none", inplan: true }] } }) }) }) });
    await tmcHomesStaffNote();
    const n = document.getElementById("planHomeNote"); if (!n) return null;
    const t = n.textContent;
    n.querySelector("[data-use]").click();
    return { t, price: document.getElementById("price").value, after: n.textContent };
  });
  ok(note && /John is looking at the plan with 456 Park Ave at \$550,000\. Your plan uses \$499,999/.test(note.t), "Stephanie's note: " + (note && note.t));
  ok(note && note.price === "550000" && /now uses/.test(note.after), "Use this home in the plan switches her plan to $550,000: " + (note && note.price));
  const mn = await page.evaluate(async () => {
    let upd = null;
    sb.from = () => ({ select: () => ({ eq: () => ({ is: async () => ({ data: [{ kind: "rvb", asked_at: "2026-12-19T12:00:00Z" }] }) }) }), update: (v) => ({ eq: () => ({ eq: async () => { upd = v; return {}; } }) }) });
    await moreStaffNote();
    const n = document.getElementById("moreNote"); if (!n) return null;
    const t = n.textContent; n.querySelector("[data-more-add]").click(); await new Promise((r) => setTimeout(r, 100));
    return { t, has: file.calcs.some((c) => c.kind === "rvb"), upd, gone: !document.getElementById("moreNote") };
  });
  ok(mn && /John asked to see Rent vs buy/.test(mn.t), "Stephanie's file says: " + (mn && mn.t));
  ok(mn && mn.has && mn.upd && mn.upd.added === true && mn.gone, "Add it adds Rent vs buy to the file and marks the ask done");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: "/tmp/ch-plan-staff.png" });

  // Computer size
  const big = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  await big.route("https://compare.thatmortgagecouple.com/**", (r) => { const f = path.join(ROOT, new URL(r.request().url()).pathname); r.fulfill({ status: fs.existsSync(f) ? 200 : 404, contentType: TYPES[path.extname(f)] || "text/plain", body: fs.existsSync(f) && !fs.statSync(f).isDirectory() ? fs.readFileSync(f) : "" }); });
  await big.route("**/cdn.jsdelivr.net/npm/@supabase/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: fs.readFileSync(SBJS) }));
  await big.route(/fonts\.(googleapis|gstatic)\.com|challenges\.cloudflare\.com/, (r) => r.abort());
  await big.route("**/rest/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await big.route("**/rest/v1/rpc/get_shared_comparison", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ client_name: "John Jones", title: "Purchase Options: 30 Yr Fixed", data: file, updated_at: "2026-12-16T12:00:00Z" }]) }));
  await big.route("**/functions/v1/draft-reader", (r) => { const b = JSON.parse(r.request().postData() || "{}"); r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b.mode === "homes" ? savedRow : {}) }); });
  await big.goto("https://compare.thatmortgagecouple.com/workspace.html?c=11111111-2222-4333-8444-555555555555&notrack=1");
  await big.waitForSelector("#calcTabs [data-homes]", { timeout: 15000 });
  await big.screenshot({ path: "/tmp/ch-8-computer-tabs.png" });
  await big.click("#introHomes");
  await big.waitForSelector(".chm-t");
  await big.waitForTimeout(2200); await big.screenshot({ path: "/tmp/ch-9-computer.png" });

  // Two screenshots of one home (Redfin: address at the top, taxes/HOA further down) become one home (David 2026-12-19)
  {
    const m = await ctx.newPage();
    m.on("pageerror", (e) => { fail++; console.log("FAIL page error:", e.message); });
    const Q = [];
    const L = (o) => ({ is_listing: true, address: "", price: 0, taxes: 0, taxes_source: "none", hoa: 0, hoa_source: "not_shown", credit: 0, buydown: "none", offer_choice: false, seller_offer: "", beds: 0, baths: 0, sqft: 0, note: "", ...o });
    await m.route("https://compare.thatmortgagecouple.com/**", (r) => {
      const f = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname));
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.fulfill({ status: 404, body: "" });
      r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || "text/plain", body: fs.readFileSync(f) });
    });
    await m.route("**/cdn.jsdelivr.net/npm/@supabase/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: fs.readFileSync(SBJS) }));
    await m.route(/fonts\.(googleapis|gstatic)\.com|challenges\.cloudflare\.com|pages\.dev/, (r) => r.abort());
    await m.route("**/rest/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
    await m.route("**/rest/v1/rpc/get_shared_comparison", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ client_name: "John Jones", title: "Purchase Options", data: file, updated_at: "2026-12-16T12:00:00Z" }]) }));
    await m.route("**/functions/v1/draft-reader", async (r) => {
      const b = JSON.parse(r.request().postData() || "{}");
      if (b.mode === "listing") { const x = Q.shift(); await new Promise((ok) => setTimeout(ok, x.wait || 100)); return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ home: x }) }); }
      if (b.mode === "homes" && b.action === "load") return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ homes: [], loan: null }) });
      return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
    });
    await m.goto("https://compare.thatmortgagecouple.com/workspace.html?c=11111111-2222-4333-8444-555555555555&notrack=1");
    await m.waitForSelector("#introHomes:not([hidden])", { timeout: 15000 });
    // "Ask about your plan" says hello once a visit: glow + hint, then tucks to "✦ Ask" on phones (David 2026-12-19)
    await m.waitForSelector(".pc-hint.on", { timeout: 5000 });
    ok(await m.$eval("#pcOpen", (b) => b.classList.contains("pc-glow")), "Ask button glows with the hint above it");
    await m.waitForTimeout(500); await m.screenshot({ path: "/tmp/ch-ask-hello.png" });
    await m.waitForFunction(() => !document.querySelector(".pc-hint") && document.getElementById("pcOpen").classList.contains("pc-tuck"), null, { timeout: 12000 });
    await m.waitForTimeout(600);
    ok((await m.$eval("#pcOpen", (b) => b.getBoundingClientRect().width)) < 110, "then the button tucks down to a small Ask button");
    await m.screenshot({ path: "/tmp/ch-ask-tucked.png" });
    await m.click("#introHomes");
    await m.waitForSelector("#chm .chm-btn.teal");
    const shot = path.join(SHOTS, "shot-normal.png");
    const homesN = () => m.$$eval(".chm-th", (x) => x.length);
    const settle = () => m.waitForFunction(() => !document.querySelector(".chm-th .wait"), null, { timeout: 10000 });
    // 1) two picked together: the top (address, no taxes) is read SLOWER than the details shot
    Q.push(L({ address: "1190 Willow Ln, Denver, CO", price: 510000, beds: 4, wait: 400 }), L({ price: 510000, taxes: 3480, taxes_source: "listing", hoa: 45, hoa_source: "listing", credit: 10000, offer_choice: true, seller_offer: "$10,000 toward costs or buydown" }));
    await m.setInputFiles("#chmFile", [shot, shot]); await settle();
    ok(await homesN() === 1, "two screenshots of one home picked together became one home");
    ok(/2 screenshots put together/.test(await m.textContent(".chm-th")), "it says 2 screenshots were put together");
    // 2) "+ Another screenshot of this home"
    Q.push(L({ address: "77 Ridge View Dr, Denver, CO", price: 499000, taxes: 4100, taxes_source: "listing" }));
    await m.setInputFiles("#chmFile", [shot]); await settle();
    Q.push(L({ hoa: 120, hoa_source: "listing" }));
    const [fc] = await Promise.all([m.waitForEvent("filechooser"), m.click('.chm-th:has-text("77 Ridge View") [data-more]')]);
    await fc.setFiles([shot]); await settle();
    ok(await homesN() === 2, "the extra screenshot joined Ridge View");
    // 3) same street address later (Lane vs Ln) joins too
    Q.push(L({ address: "1190 Willow Lane, Denver", price: 510000, sqft: 2100 }));
    await m.setInputFiles("#chmFile", [shot]); await settle();
    ok(await homesN() === 2, "same address in a later screenshot joined Willow");
    // 4) two different homes picked together, one without an address and a different price: kept apart
    Q.push(L({ address: "9 Oak St, Denver, CO", price: 400000 }), L({ price: 600000 }));
    await m.setInputFiles("#chmFile", [shot, shot]); await settle();
    ok(await homesN() === 4, "different prices are not put together (" + (await homesN()) + ")");
    await m.screenshot({ path: "/tmp/ch-merge-add.png", fullPage: false });
    // The merged numbers
    await m.click('#chm [data-act="next"]');
    const val = (name, k) => m.$eval(`.chm-card:has(h3:text-is("${name}")) [data-k="${k}"]`, (i) => i.value);
    ok(await val("1190 Willow Ln", "taxes") === "3480" && await val("1190 Willow Ln", "hoa") === "45" && await val("1190 Willow Ln", "credit") === "10000" && await val("1190 Willow Ln", "price") === "510000",
      "Willow has the address from one shot and taxes, HOA, seller credit from the other");
    ok(await val("77 Ridge View Dr", "hoa") === "120" && await val("77 Ridge View Dr", "taxes") === "4100", "Ridge View has its HOA from the extra screenshot");
    const q = await m.textContent("#chmQ").catch(() => "");
    ok(/Willow/.test(q) && /seller is offering/.test(q), "the first question is Willow's seller money (no taxes/HOA questions for it): " + q.slice(0, 80));
    // 5) Split undoes it
    await m.click('#chm [data-act="back"]');
    await m.click('.chm-th:has-text("1190 Willow") [data-split]');
    ok(await homesN() === 6, "Split turns Willow's 3 screenshots back into 3 homes (" + (await homesN()) + ")");
    await m.close();
  }

  await browser.close();
  console.log(fail ? `\n${fail} FAILED` : "\nAll passed");
  process.exit(fail ? 1 : 0);
})();
