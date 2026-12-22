// Run: node tests/partner-page.test.js   (free: no AI; uses the pre-installed Playwright)
// Partner agent pages (David 2026-12-22): /a/<slug> -> partner.html shows the agent + Stephanie and five tools;
// a tool opened from it shows "From <agent>'s page", the talk form gets "Let <first> know too", and the request names the agent.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const SBJS = "/tmp/sbjs/package/dist/umd/supabase.js";
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml" };
const OUT = process.env.SHOTS_DIR || "/tmp";
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log("FAIL", m); } else console.log("ok  ", m); };
const CARD = { slug: "jenna-ross", name: "Jenna Ross", broker: "Compass", phone: "(720) 555-0142", license: "FA.100012345", photo: null };
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { window.turnstile = { render: (el, o) => { setTimeout(() => o.callback("tok-1"), 30); return 1; }, reset() {} }; });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => { fail++; console.log("FAIL page error:", e.message); });
  const rpcs = [], leads = [];
  await page.route("https://compare.thatmortgagecouple.com/**", (r) => {
    const p = decodeURIComponent(new URL(r.request().url()).pathname);
    const f = path.join(ROOT, p === "/" ? "index.html" : p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory())
      return r.fulfill({ status: 404, contentType: "text/html", body: fs.readFileSync(path.join(ROOT, "404.html")) }); // GitHub Pages serves 404.html
    r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || "text/plain", body: fs.readFileSync(f) });
  });
  await page.route("**/cdn.jsdelivr.net/npm/@supabase/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: fs.readFileSync(SBJS) }));
  await page.route(/fonts\.(googleapis|gstatic)\.com|challenges\.cloudflare\.com|pages\.dev/, (r) => r.abort());
  await page.route("**/rest/v1/rpc/partner_page", (r) => {
    const b = JSON.parse(r.request().postData() || "{}"); rpcs.push(b);
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b.p_slug === "jenna-ross" ? CARD : null) });
  });
  await page.route("**/rest/v1/**", (r) => r.request().url().includes("partner_page") ? r.fallback() : r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.route("**/functions/v1/draft-reader", async (r) => {
    const b = JSON.parse(r.request().postData() || "{}");
    if (b.mode === "lead") { leads.push(b); return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) }); }
    return r.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });

  // The short link goes through 404.html to partner.html
  await page.goto("https://compare.thatmortgagecouple.com/a/jenna-ross");
  await page.waitForSelector(".hero h1", { timeout: 15000 });
  ok(/partner\.html\?a=jenna-ross/.test(page.url()), "/a/jenna-ross lands on the agent page");
  const txt = await page.textContent("#page");
  ok(/For Jenna Ross's buyers/i.test(txt) && /Stephanie Cramm/.test(txt) && /Compass/.test(txt), "both people and the brokerage show");
  ok(await page.locator(".t").count() === 5, "five tools");
  ok((await page.getAttribute(".p .ct a[href^='sms:']", "href")) === "sms:+17205550142", "Text Jenna goes to her mobile");
  ok(/sms:\+13039316776&body=.*Jenna%20Ross%20sent%20me/.test(await page.getAttribute(".next .btn", "href")), "Text Stephanie says Jenna sent them");
  ok(/is a real estate agent and is not part of Xpert/.test(txt) && /NMLS #2179191/.test(txt) && /EQUAL HOUSING LENDER/.test(txt), "disclosures + agent not part of Xpert");
  ok(rpcs[0] && rpcs[0].p_count === true, "the visit is counted once");
  await page.screenshot({ path: path.join(OUT, "partner-page-phone.png"), fullPage: true });

  // A tool from the page
  await page.click(".t[href*='tool=aff']");
  await page.waitForSelector(".pt-bar", { timeout: 15000 });
  ok(/From Jenna Ross's page/.test(await page.textContent(".pt-bar")), "the tool shows where it came from");
  ok(rpcs.length === 1, "no second visit counted (card kept for this visit)");
  // With numbers filled in (the answer shows, then Next steps)
  await page.goto("https://compare.thatmortgagecouple.com/workspace.html?tool=aff&site=new&partner=jenna-ross&income=120000&down=40000");
  await page.waitForSelector(".pt-bar", { timeout: 15000 });
  await page.waitForSelector("#talkBtn", { state: "visible", timeout: 15000 });
  await page.click("#talkBtn");
  await page.waitForSelector("#tPartner", { state: "visible" });
  ok(/Let Jenna know too/.test(await page.textContent(".pt-tell")), "talk form offers to tell Jenna");
  await page.fill("#tName", "Sam"); await page.fill("#tPhone", "3035550199");
  await page.check("#tOk"); await page.check("#tPartner");
  await page.waitForTimeout(200);
  await page.evaluate(() => window.tmcTalkTs && window.tmcTalkTs()); // the human check (stubbed) hands over its token
  await page.waitForTimeout(200);
  await page.click("#tSend");
  await page.waitForFunction(() => /Thank you/.test(document.getElementById("tStatus").textContent), null, { timeout: 8000 }).catch(async () => console.log("status:", await page.textContent("#tStatus")));
  ok(leads.length === 1 && leads[0].partner === "jenna-ross" && leads[0].partner_tell === true, "the request names Jenna and says to tell her");
  await page.screenshot({ path: path.join(OUT, "partner-tool-phone.png"), fullPage: false });

  // A plain website calculator never sends a partner
  await page.goto("https://compare.thatmortgagecouple.com/workspace.html?tool=aff&site=new");
  await page.waitForSelector("#talkBtn", { state: "attached" }); await page.waitForTimeout(800);
  ok(!(await page.$(".pt-bar")), "no agent bar without ?partner");

  // An unknown or switched-off agent
  await page.goto("https://compare.thatmortgagecouple.com/partner.html?a=nobody-here");
  await page.waitForSelector(".gone");
  ok(/isn't available/.test(await page.textContent(".gone")), "unknown agent: friendly message");

  // Computer size
  const pc = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  await pc.route("https://compare.thatmortgagecouple.com/**", (r) => { const f = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(f) && !fs.statSync(f).isDirectory() ? r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || "text/plain", body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: "" }); });
  await pc.route(/fonts\.(googleapis|gstatic)\.com|pages\.dev/, (r) => r.abort());
  await pc.route("**/rest/v1/rpc/partner_page", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(CARD) }));
  await pc.goto("https://compare.thatmortgagecouple.com/partner.html?a=jenna-ross");
  await pc.waitForSelector(".hero h1");
  await pc.screenshot({ path: path.join(OUT, "partner-page-computer.png"), fullPage: true });
  // Staff: partners.html (fake signed-in session)
  {
    const sp = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
    sp.on("pageerror", (e) => { fail++; console.log("FAIL staff page error:", e.message); });
    const REF = "qrtyewmkarwtphcoqlko", user = { id: "00000000-0000-4000-8000-000000000001", email: "staff@example.com", aud: "authenticated", role: "authenticated" };
    const db = [{ id: "p1", slug: "jenna-ross", name: "Jenna Ross", broker: "Compass", phone: "7205550142", email: "jenna@example.com", license: "FA.100012345", photo: null, page_on: true, visits: 42, leads: 3 }];
    const writes = [];
    await sp.route("https://compare.thatmortgagecouple.com/**", (r) => { const f = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(f) && !fs.statSync(f).isDirectory() ? r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || "text/plain", body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: "" }); });
    await sp.route("**/cdn.jsdelivr.net/npm/@supabase/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: fs.readFileSync(SBJS) }));
    await sp.route(/fonts\.(googleapis|gstatic)\.com|pages\.dev/, (r) => r.abort());
    await sp.route("**/rest/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
    await sp.route("**/auth/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(user) }));
    await sp.route("**/rest/v1/rpc/is_staff", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "true" }));
    await sp.route("**/rest/v1/comparisons**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ agent: { name: "Pat Lee", broker: "Summit Homes", email: "pat@example.com", phone: "3035550199" } }]) }));
    await sp.route("**/rest/v1/partner_agents**", (r) => {
      const q = r.request(); if (q.method() === "GET") return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(db) });
      const b = JSON.parse(q.postData() || "{}"); writes.push([q.method(), b]);
      const row = Object.assign({ id: "p2", visits: 0, leads: 0, page_on: true }, b);
      return r.fulfill({ status: q.method() === "POST" ? 201 : 200, contentType: "application/json", body: JSON.stringify(q.method() === "POST" ? row : [row]) });
    });
    await sp.addInitScript(([REF, user]) => { localStorage.setItem(`sb-${REF}-auth-token`, JSON.stringify({ access_token: "x.y.z", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user })); }, [REF, user]);
    await sp.goto("https://compare.thatmortgagecouple.com/partners.html");
    await sp.waitForSelector("#list details", { timeout: 15000 }).catch(async () => { console.log("staff page:", await sp.evaluate(() => [document.getElementById("list").innerHTML.slice(0, 300), getComputedStyle(document.querySelector(".wrap")).display, document.body.className])); await sp.screenshot({ path: path.join(OUT, "dbg-staff.png") }); });
    ok(/42/.test(await sp.textContent("#list details summary")), "staff list shows visits");
    await sp.fill("#newName", "Pat Lee"); await sp.click("#addBtn");
    await sp.waitForFunction(() => document.querySelectorAll("#list details").length === 2);
    const add = writes.find((w) => w[0] === "POST");
    ok(add && add[1].slug === "pat-lee" && add[1].broker === "Summit Homes" && add[1].phone === "3035550199", "adding a known agent fills their details and makes the link");
    ok(/compare\.thatmortgagecouple\.com\/a\/pat-lee/.test(await sp.textContent("#list")), "the link shows");
    await sp.screenshot({ path: path.join(OUT, "partners-staff.png"), fullPage: true });
  }
  await browser.close();
  console.log(fail ? `${fail} FAILED` : "All passed");
  process.exit(fail ? 1 : 0);
})();
