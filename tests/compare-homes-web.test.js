// Run: node tests/compare-homes-web.test.js   (free: no AI; uses the pre-installed Playwright)
// Website version of Compare homes (workspace.html?tool=homes, David 2026-12-20): loan type + down payment + estimated rate,
// screenshots or pasted text go to the listing reader with the human check, homes stay in this browser,
// "Have Stephanie check these" opens the talk form with the homes in it.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const SBJS = "/tmp/sbjs/package/dist/umd/supabase.js";
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml" };
const OUT = process.env.SHOTS_DIR || "/tmp";
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log("FAIL", m); } else console.log("ok  ", m); };
const LISTINGS = [
  { is_listing: true, address: "4821 Aspen Ct, Denver, CO", price: 485000, taxes: 3120, taxes_source: "listing", hoa: 0, hoa_source: "none_stated", credit: 0, buydown: "none", offer_choice: false, seller_offer: "", beds: 3, baths: 2, sqft: 1800, note: "", look: { style: "house", stories: 2, garage: 2, porch: false, color: "blue" } },
  { is_listing: true, address: "1190 Willow Ln, Denver, CO", price: 510000, taxes: 3480, taxes_source: "listing", hoa: 45, hoa_source: "listing", credit: 10000, buydown: "none", offer_choice: false, seller_offer: "$10,000 toward closing costs", beds: 4, baths: 2.5, sqft: 2100, note: "", look: { style: "ranch", stories: 1, garage: 1, porch: true, color: "tan" } },
];
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { window.turnstile = { render: (el, o) => { setTimeout(() => o.callback("tok-1"), 30); return 1; }, reset() {} }; });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => { fail++; console.log("FAIL page error:", e.message); });
  const reads = [], leads = [];
  let n = 0;
  await page.route("https://compare.thatmortgagecouple.com/**", (r) => {
    const f = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.fulfill({ status: 404, body: "" });
    r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || "text/plain", body: fs.readFileSync(f) });
  });
  await page.route("**/cdn.jsdelivr.net/npm/@supabase/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: fs.readFileSync(SBJS) }));
  await page.route(/fonts\.(googleapis|gstatic)\.com|challenges\.cloudflare\.com/, (r) => r.abort());
  await page.route("**/rest/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.route("**/functions/v1/draft-reader", async (r) => {
    const b = JSON.parse(r.request().postData() || "{}");
    if (b.mode === "listing") { reads.push(b); return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ home: LISTINGS[n++ % 2] }) }); }
    if (b.mode === "lead") { leads.push(b); return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) }); }
    return r.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await page.goto("https://compare.thatmortgagecouple.com/workspace.html?tool=homes");
  await page.waitForSelector("#homesPub .chm", { timeout: 15000 });
  ok(/Compare homes/.test(await page.textContent(".intro h1")), "page title says Compare homes");
  ok(!(await page.isVisible("#hubSec")), "no calculator tabs on this page");
  ok(await page.isVisible("#homesPub [data-act='paste'], #homesPub [data-act]"), "add step shows in the page (not full screen)");
  await page.screenshot({ path: path.join(OUT, "web-homes-add.png"), fullPage: false });

  // Paste two listings as text
  for (const t of ["4821 Aspen Ct, Denver CO. Price $485,000. Taxes $3,120 per year. 3 beds 2 baths.", "1190 Willow Ln, Denver CO. Price $510,000. HOA $45. Seller offers $10,000 toward costs."]) {
    await page.click("#homesPub [data-act='paste']");
    await page.fill("#homesPub textarea", t);
    await page.click("#homesPub [data-act='readpaste']");
    await page.waitForTimeout(400);
  }
  await page.waitForFunction(() => document.querySelectorAll("#homesPub .chm-home, #homesPub [data-rm]").length >= 2, null, { timeout: 8000 }).catch(() => {});
  ok(reads.length === 2 && reads.every((b) => b.public === true && b.session), "reads go as website reads with a session: " + reads.length);
  ok(reads[0].turnstile === "tok-1" && reads[1].turnstile === "", "first read carries the human check, the next one doesn't need it");

  { const nx = await page.$("#homesPub [data-act='next']"); if (nx) await nx.click(); }
  await page.waitForSelector("#homesPub .chm-card .chm-draw", { timeout: 8000 }).catch(() => {});
  ok((await page.$$("#homesPub .chm-card .chm-draw")).length === 2, "Check numbers cards show a drawing of each home");
  ok(/2-car garage/.test(await page.textContent("#homesPub .chm-card")), "and what we noted (2-car garage)");
  await page.click("#homesPub .chm-card .chm-look summary");
  await page.selectOption("#homesPub .chm-card [data-look='color']", "green"); await page.waitForTimeout(200);
  ok(/green/.test(await page.textContent("#homesPub .chm-card")), "Change the look updates the drawing's color");
  await page.fill("#homesPub .chm-card [data-bnote]", "Strange hallway, beige paint"); await page.waitForTimeout(100);
  await page.screenshot({ path: path.join(OUT, "web-homes-found.png"), fullPage: true });
  // Go to compare (answer any questions with defaults by clicking next/compare)
  for (let i = 0; i < 6 && !(await page.$("#homesPub .chm-t")); i++) {
    const b = await page.$("#homesPub [data-act='compare'], #homesPub [data-act='next'], #homesPub [data-qa]");
    if (!b) break; await b.click(); await page.waitForTimeout(250);
  }
  ok(await page.$("#homesPub .chm-t"), "side by side shows");
  ok((await page.$$("#homesPub .chm-t thead .chm-draw")).length === 2, "each home has its drawing at the top of its column");
  ok(await page.$$eval("#homesPub [data-ptype]", (b) => b.map((x) => x.textContent).join("/")) === "Conventional/FHA/VA", "loan type pills Conventional / FHA / VA");
  const pay = async () => page.$eval("#homesPub .chm-t", (t) => [t.innerText.replace(/\s+/g, " ").slice(0, 400)]);
  const p1 = await pay();
  await page.fill("#homesPub [data-pdown]", "10"); await page.dispatchEvent("#homesPub [data-pdown]", "change"); await page.waitForTimeout(200);
  const p2 = await pay();
  ok(JSON.stringify(p1) !== JSON.stringify(p2), "down payment changes the numbers: " + p1.join(" ") + " -> " + p2.join(" "));
  await page.click("#homesPub [data-ptype='fha']"); await page.waitForTimeout(200);
  ok(await page.$eval("#homesPub [data-pdown]", (i) => i.value) === "3.5", "FHA starts at 3.5% down");
  await page.fill("#homesPub [data-prate]", "6.25"); await page.dispatchEvent("#homesPub [data-prate]", "change"); await page.waitForTimeout(2000);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("tmc_homes_web") || "null"));
  ok(saved && saved.homes.length === 2 && saved.pub.type === "fha", "homes + loan saved in this browser only");
  ok(saved && saved.homes[0].look && saved.homes[0].look.garage === 2, "the look is saved with the home (no picture)");
  ok(saved && saved.homes.some((h) => h.buyer_note === "Strange hallway, beige paint"), "My notes saved with the home");
  ok(/Strange hallway/.test(await page.textContent("#homesPub .chm-t thead")), "and shown under the home in the side by side");
  await page.screenshot({ path: path.join(OUT, "web-homes-compare.png"), fullPage: true });

  // Reload: homes come back
  await page.reload(); await page.waitForSelector("#homesPub .chm", { timeout: 15000 }); await page.waitForTimeout(500);
  ok(await page.$("#homesPub .chm-t"), "a new visit shows the saved homes side by side");
  ok(await page.$eval("#homesPub [data-prate]", (i) => i.value) === "6.25", "typed rate kept");

  // Have Stephanie check these -> talk form with the homes
  await page.click("#homesPub [data-act='pubsend']"); await page.waitForTimeout(400);
  ok(await page.isVisible("#talk"), "Have Stephanie check these opens the talk form");
  const sum = await page.evaluate(() => window.tmcHomesSummary());
  ok(/2 homes/.test(sum.text) && /Aspen/.test(sum.text) && /6\.25%/.test(sum.text) && /Seller credit/.test(sum.text) && /Their note: "Strange hallway/.test(sum.text), "summary lists both homes, rate, seller credit");
  await page.screenshot({ path: path.join(OUT, "web-homes-talk.png"), fullPage: false });
  // David 2026-12-20: "Add or change homes" from the side by side goes straight to the add step, its top in view
  await page.click("#homesPub [data-act='back']"); await page.waitForTimeout(900);
  ok(await page.isVisible("#homesPub [data-act='pick']") && !(await page.$("#homesPub .chm-t")), "Add or change homes goes straight to adding screenshots");
  const topY = await page.$eval("#homesPub [data-act='pick']", (b) => b.getBoundingClientRect().top);
  ok(topY > 0 && topY < 900, "and the add button is on screen (" + Math.round(topY) + ")");

  // David 2026-12-22: typing a home is an equal way in. Lookups off -> "Type it in" card; on -> "Type the address"
  for (const on of [false, true]) {
    const c2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await c2.addInitScript(() => { window.turnstile = { render: (el, o) => { setTimeout(() => o.callback("tok-2"), 30); return 1; }, reset() {} }; });
    const p2 = await c2.newPage(); p2.on("pageerror", (e) => { fail++; console.log("FAIL page error:", e.message); });
    const sent = [];
    await p2.route("https://compare.thatmortgagecouple.com/**", (r) => { const f = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.fulfill({ status: 404, body: "" }); r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || "text/plain", body: fs.readFileSync(f) }); });
    await p2.route("**/cdn.jsdelivr.net/npm/@supabase/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: fs.readFileSync(SBJS) }));
    await p2.route(/fonts\.(googleapis|gstatic)\.com|challenges\.cloudflare\.com/, (r) => r.abort());
    await p2.route("**/rest/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
    await p2.route("**/functions/v1/draft-reader", (r) => {
      const b = JSON.parse(r.request().postData() || "{}"); sent.push(b);
      if (b.mode === "address" && b.action === "check") return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ on }) });
      if (b.mode === "address" && sent.filter((x) => x.mode === "address" && x.address).length > 1) return r.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ error: "limit" }) });
      if (b.mode === "address") return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ home: { found: true, listed: true, address: "1190 Willow Ln, Erie, CO 80516", price: 510000, taxes: 3480, hoa: 0, beds: 4, baths: 2.5, sqft: 2100, new_build: false } }) });
      return r.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    });
    await p2.goto("https://compare.thatmortgagecouple.com/workspace.html?tool=homes");
    await p2.waitForSelector("#homesPub .ah-two", { timeout: 15000 }); await p2.waitForTimeout(600);
    if (!on) {
      ok(await p2.isVisible("#chmTP") && !(await p2.$("#chmAddr")), "lookups off: 'Type it in' card beside 'Snap the listing'");
      await p2.fill("#chmTA", "88 Elm St, Parker, CO"); await p2.fill("#chmTP", "$450,000"); await p2.fill("#chmTH", "40");
      await p2.click('#homesPub [data-act="typeadd"]'); await p2.waitForTimeout(300);
      ok(/Added 88 Elm St/.test(await p2.textContent("#homesPub")), "typed home added on the add step");
      await p2.click('#homesPub [data-act="next"]'); await p2.waitForTimeout(300);
      ok(!(await p2.$("#chmQ")) && /3600/.test(await p2.$eval('#homesPub [data-k="taxes"]', (i) => i.value)), "no questions; taxes estimated at 0.80% ($3,600/yr)");
      await p2.click('#chmSteps [data-step="add"]');
    } else {
      ok(await p2.isVisible("#chmAddr") && !(await p2.$("#chmTP")), "lookups on: 'Type the address' card");
      await p2.screenshot({ path: path.join(OUT, "web-homes-add-lookup.png") });
      await p2.fill("#chmAddr", "1190 Willow Ln, Erie, CO"); await p2.press("#chmAddr", "Enter");
      await p2.waitForSelector("#homesPub .ah-found", { timeout: 8000 });
      const lk = sent.find((b) => b.mode === "address" && b.address);
      ok(lk && lk.public === true && lk.session && lk.turnstile === "tok-2", "website lookup goes with the human check");
      ok(/Found 1190 Willow Ln/.test(await p2.textContent("#homesPub .ah-found")) && await p2.$("#homesPub .ah-found [data-more]"), "found box invites a screenshot for seller offers");
      await p2.click('#homesPub [data-act="typeopen"]');
      ok(await p2.isVisible("#chmTP"), "'Enter the numbers yourself' opens the form");
      // a second lookup hits the daily limit: a warm note, homes kept, both other ways right there
      await p2.fill("#chmAddr", "77 Ridge View Dr, Erie, CO"); await p2.click('#homesPub [data-act="lookup"]');
      await p2.waitForSelector("#homesPub .ah-rest", { timeout: 8000 });
      const rest = await p2.textContent("#homesPub .ah-rest");
      ok(/looked up a lot of homes today/.test(rest) && /home is saved/.test(rest) && !/error|sorry/i.test(rest), "limit note is friendly and says the home is saved: " + rest.replace(/\s+/g, " ").slice(0, 120));
      ok(await p2.$('#homesPub .ah-rest [data-act="pick"]') && await p2.$('#homesPub .ah-rest [data-act="typefocus"]'), "note offers Add a screenshot and Type it in");
      ok(!(await p2.$("#chmAddr")) && await p2.isVisible("#chmTP") && (await p2.$$("#homesPub .chm-th")).length === 1, "address card swaps to the Type it in form; the home stays");
      await p2.screenshot({ path: path.join(OUT, "web-homes-limit.png") });
    }
    await c2.close();
  }
  await browser.close();
  console.log(fail ? `${fail} FAILED` : "All passed");
  process.exit(fail ? 1 : 0);
})();
