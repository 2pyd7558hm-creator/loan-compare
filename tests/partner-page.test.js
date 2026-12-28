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
  let cardNow = CARD;
  await page.route("**/rest/v1/rpc/partner_page", (r) => {
    const b = JSON.parse(r.request().postData() || "{}"); rpcs.push(b);
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b.p_slug === "jenna-ross" ? cardNow : null) });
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
  ok(!(await page.$(".search")), "no home search box when the agent has no search link");
  await page.screenshot({ path: path.join(OUT, "partner-page-phone.png"), fullPage: true });

  // A tool from the page
  await page.click(".t[href*='tool=aff']");
  await page.waitForSelector(".pt-bar", { timeout: 15000 });
  ok(/From Jenna Ross's page/.test(await page.textContent(".pt-bar")), "the tool shows where it came from");
  ok(rpcs.filter((x) => x.p_count).length === 1, "no second visit counted (the tool only checks for changes)");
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
  await page.goto("https://compare.thatmortgagecouple.com/workspace.html?tool=aff&site=new&stay=1");
  await page.waitForSelector("#talkBtn", { state: "attached" }); await page.waitForTimeout(800);
  ok(!(await page.$(".pt-bar")), "no agent bar without ?partner");

  // Staff add a photo after the buyer opened the page: going back shows it, without counting another visit
  const PHOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==";
  cardNow = Object.assign({}, CARD, { photo: PHOTO, search_url: "https://www.jennarosshomes.com/search" });
  await page.goto("https://compare.thatmortgagecouple.com/a/jenna-ross");
  await page.waitForSelector(".hero .team img[src^='data:image/jpeg']", { timeout: 10000 }).catch(() => {});
  ok(!!(await page.$(".hero .team img[src^='data:image/jpeg']")), "a photo added later shows on the page");
  ok(rpcs.filter((x) => x.p_count).length === 1, "still one visit counted");
  ok(await page.$eval(".search .btn2", (a) => a.href === "https://www.jennarosshomes.com/search" && a.target === "_blank" && /Search homes with Jenna/.test(a.textContent)), "Search homes with Jenna opens her own search in a new tab");
  await page.goto("https://compare.thatmortgagecouple.com/workspace.html?tool=aff&site=new&partner=jenna-ross");
  await page.waitForSelector(".pt-bar img", { timeout: 10000 }).catch(() => {});
  ok(!!(await page.$(".pt-bar img")), "and on the tool's bar");
  // The page is turned off while the buyer has it open
  cardNow = null;
  await page.reload();
  await page.waitForFunction(() => !document.querySelector(".pt-bar"), null, { timeout: 10000 }).catch(() => {});
  ok(!(await page.$(".pt-bar")) && await page.evaluate(() => window.tmcPartner === null), "a page turned off: the tool drops the agent bar");
  await page.goto("https://compare.thatmortgagecouple.com/a/jenna-ross");
  await page.waitForSelector(".gone", { timeout: 10000 }).catch(() => {});
  ok(!!(await page.$(".gone")), "and the agent page says it isn't available");
  cardNow = CARD;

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
    // Made-up Surefire agent list (agent_directory)
    let dirDb = [
      { id: 1, name: "Morgan Avery", first_name: "Morgan", last_name: "Avery", brokerage: "Peak Realty", city_state: "Denver, CO", email: "morgan@example.com", mobile: "7205550111", license: "FA100", contact_type: "Real Estate Agent", loans_closed: 4, dup_group: null, notes: null, imported_at: "2026-12-22T12:00:00Z" },
      { id: 2, name: "Morgan Avery", first_name: "Morgan", last_name: "Avery", brokerage: "Old Office", city_state: null, email: "mavery@example.com", contact_type: "Real Estate Agent", loans_closed: 0, dup_group: "D1", notes: null, imported_at: "2026-12-22T12:00:00Z" },
      { id: 3, name: "Jenna Ross", first_name: "Jenna", last_name: "Ross", brokerage: "Compass", email: "jenna@example.com", contact_type: "Real Estate Agent", loans_closed: 1, imported_at: "2026-12-22T12:00:00Z" }];
    const dirWrites = [];
    await sp.route("**/rest/v1/agent_directory**", (r) => {
      const q = r.request(), m = q.method();
      if (m === "GET") return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(dirDb) });
      if (m === "DELETE") { dirWrites.push(["DELETE"]); dirDb = []; return r.fulfill({ status: 204, body: "" }); }
      const b = JSON.parse(q.postData() || "[]"); dirWrites.push([m, b]); dirDb = dirDb.concat(b.map((x, i) => ({ id: 100 + i, imported_at: "2026-12-23T12:00:00Z", ...x })));
      return r.fulfill({ status: 201, body: "" });
    });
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
    ok(await sp.$eval('#tmcTabs .tt-me a[href="partners.html"]', (a) => a.textContent === "Agent pages" && a.getAttribute("aria-current") === "page"), "the account menu links to Agent pages");
    await sp.fill("#newName", "Pat Lee"); await sp.click("#addBtn");
    await sp.waitForFunction(() => document.querySelectorAll("#list details").length === 2);
    const add = writes.find((w) => w[0] === "POST");
    ok(add && add[1].slug === "pat-lee" && add[1].broker === "Summit Homes" && add[1].phone === "3035550199", "adding a known agent fills their details and makes the link");
    ok(/compare\.thatmortgagecouple\.com\/a\/pat-lee/.test(await sp.textContent("#list")), "the link shows");
    // Home search link: typed without https, saved with it; a bad one is refused
    await sp.evaluate(() => { document.querySelector('details[data-id="p1"]').open = true; });
    await sp.fill('details[data-id="p1"] [data-f="search_url"]', "jennarosshomes.com/search");
    await sp.click('details[data-id="p1"] [data-act="save"]');
    await sp.waitForFunction(() => /Saved/.test(document.querySelector('details[data-id="p1"] [data-msg]').textContent));
    ok(writes.some((w) => w[0] === "PATCH" && w[1].search_url === "https://jennarosshomes.com/search"), "the home search link saves with https://");
    await sp.fill('details[data-id="p1"] [data-f="search_url"]', "not a link");
    await sp.click('details[data-id="p1"] [data-act="save"]');
    ok(/check the home search link/.test(await sp.textContent('details[data-id="p1"] [data-msg]')), "a bad search link is refused");
    await sp.fill('details[data-id="p1"] [data-f="search_url"]', "");
    // Find an agent from the Surefire list
    ok(/Surefire list: 3 agents/.test(await sp.textContent("#dirInfo")), "the Surefire list count shows");
    await sp.fill("#newName", "avery");
    await sp.waitForSelector("#sugs:not([hidden]) button");
    const sugs = await sp.$$eval("#sugs button", (bs) => bs.map((b) => b.textContent));
    ok(sugs.length === 2 && /4 loans with us/.test(sugs[0]) && /Peak Realty/.test(sugs[0]) && /Maybe listed twice/.test(sugs[1]), "search shows Surefire agents, most loans first, duplicates flagged");
    await sp.fill("#newName", "jenna ross");
    await sp.waitForSelector("#sugs:not([hidden]) button");
    ok(/Has a page/.test(await sp.textContent("#sugs")), "an agent who already has a page says so");
    await sp.fill("#newName", "peak");
    await sp.waitForSelector("#sugs:not([hidden]) button");
    await sp.screenshot({ path: path.join(OUT, "partners-find-agent.png") });
    await sp.fill("#newName", "peak"); await sp.waitForSelector("#sugs:not([hidden]) button");
    await sp.$eval("#sugs button", (b) => b.click());
    ok(/Adding Morgan Avery/.test(await sp.textContent("#picked")), "picking shows who will be added");
    await sp.click("#addBtn");
    await sp.waitForFunction(() => document.querySelectorAll("#list details").length === 3);
    const add2 = writes.filter((w) => w[0] === "POST")[1];
    ok(add2 && add2[1].slug === "morgan-avery" && add2[1].broker === "Peak Realty" && add2[1].phone === "7205550111" && add2[1].license === "FA100" && add2[1].email === "morgan@example.com", "picking from Surefire fills brokerage, mobile, email and license");
    // Photo from a link: find, pick, OK box, save
    const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR42mP8z8DwnwEJMDIwMDAwAAAeEQH/vC3l6QAAAABJRU5ErkJggg==";
    const photoCalls = [];
    await sp.route("**/functions/v1/draft-reader", async (r) => {
      const b = JSON.parse(r.request().postData() || "{}"); photoCalls.push(b);
      if (b.url && /zillow/.test(b.url)) return r.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "blocked_site" }) });
      if (b.action === "get") return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: PNG }) });
      return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ photos: [PNG, PNG] }) });
    });
    const card1 = 'details[data-id="p1"]';
    await sp.evaluate((c) => { document.querySelector(c).open = true; }, card1);
    await sp.fill(`${card1} [data-picurl]`, "https://www.zillow.com/profile/jenna");
    await sp.click(`${card1} [data-act="findpic"]`);
    await sp.waitForFunction((c) => /doesn't allow copying/.test(document.querySelector(c + " .getpic").textContent), card1);
    ok(true, "Zillow links are refused with a plain message");
    await sp.fill(`${card1} [data-picurl]`, "peakrealty.com/agents/jenna-ross");
    await sp.click(`${card1} [data-act="findpic"]`);
    await sp.waitForSelector(`${card1} .pics .pic`);
    ok(photoCalls.at(-1).mode === "agent_photo" && photoCalls.at(-1).name === "Jenna Ross", "the link and agent's name go to the photo finder");
    await sp.click(`${card1} .pics .pic >> nth=1`);
    ok(await sp.isDisabled(`${card1} [data-act="usepic"]`), "can't save until the agent OK box is ticked");
    await sp.check(`${card1} [data-picok]`);
    await sp.screenshot({ path: path.join(OUT, "partners-photo-from-link.png") });
    await sp.click(`${card1} [data-act="usepic"]`);
    await sp.waitForFunction((c) => /Photo saved/.test(document.querySelector(c + " .getpic").textContent), card1);
    const pw = writes.filter((w) => w[0] === "PATCH" && w[1].photo).at(-1);
    ok(pw && /^data:image\/jpeg/.test(pw[1].photo) && pw[1].photo_source === "https://peakrealty.com/agents/jenna-ross" && pw[1].photo_ok_at, "saved: square photo, where it came from, when the agent OK'd it");
    ok(/Current photo from peakrealty\.com, OK'd by the agent/.test(await sp.textContent(card1)), "the card says where the photo came from");
    // Loading a new Surefire file: former agents and non-agents are left out, the list is replaced
    const csv = 'surefire_id,first_name,last_name,brokerage,city_state,email,mobile,license_number,contact_type,loans_closed,dup_group,notes,photo_url\n,Ana,"Diaz, Jr",Blue Door,"Aurora, CO",ANA@example.com,,,Real Estate Agent,2,,,https://cdn.example.com/ana.png\n,Bo,Kim,,,,,,Former Realtor,0,,Former Realtor in Surefire,https://cdn.example.com/bo.png\n,Cy,Ng,X,,cy@example.com,,,Not in Surefire,1,,,\n,Di,Fox,Y,,di@example.com,,,Realtor & Client,0,,,\n,Ed,Lo,Z,,ed@example.com,,,Not found in Surefire export,0,,,\n';
    const getsBefore = photoCalls.filter((b) => b.action === "get").length;
    const res = await sp.evaluate((t) => window.tmcLoadAgentList(t, "Agents-test.csv"), csv);
    const ins = dirWrites.filter((w) => w[0] === "POST").flatMap((w) => w[1]);
    ok(res.ok && res.kept === 2 && res.skipped === 3 && dirWrites[0][0] === "DELETE", "loading a file replaces the list and leaves out former agents");
    const gets = photoCalls.filter((b) => b.action === "get").slice(getsBefore);
    ok(res.photos === 1 && gets.length === 1 && gets[0].url === "https://cdn.example.com/ana.png", "only current agents' Surefire photos are fetched");
    ok(/^data:image\/jpeg/.test(ins[0].photo) && ins[0].photo_source === "https://cdn.example.com/ana.png" && !("photo_url" in ins[0]), "a private 160px copy is saved with the agent");
    ok(/1 photo saved/.test(await sp.textContent("#dirMsg")), "the message counts saved photos");
    await sp.fill("#newName", "ana di"); await sp.waitForSelector("#sugs button");
    ok(/Has a photo/.test(await sp.textContent("#sugs")), "suggestion shows the agent has a photo");
    await sp.$eval("#sugs button", (b) => b.click()); await sp.click("#addBtn");
    await sp.waitForFunction(() => !document.querySelector("#newName").value);
    const addPic = writes.filter((w) => w[0] === "POST").at(-1);
    ok(addPic && /^data:image\/jpeg/.test(addPic[1].photo) && addPic[1].photo_source === "https://cdn.example.com/ana.png", "adding that agent carries the photo onto their page");
    ok(ins[0] && ins[0].name === "Ana Diaz, Jr" && ins[0].email === "ana@example.com" && ins[0].city_state === "Aurora, CO" && ins[0].loans_closed === 2, "quoted CSV fields read right");
    ok(/Surefire list: 2 agents/.test(await sp.textContent("#dirInfo")), "count updates after loading");
    const bad = await sp.evaluate(() => window.tmcLoadAgentList("name,email\nX,y", "x.csv"));
    ok(!bad.ok && /doesn't look like/.test(await sp.textContent("#dirMsg")), "a wrong file is refused and nothing changes");
    await sp.screenshot({ path: path.join(OUT, "partners-staff.png"), fullPage: true });
  }
  await browser.close();
  console.log(fail ? `${fail} FAILED` : "All passed");
  process.exit(fail ? 1 : 0);
})();
