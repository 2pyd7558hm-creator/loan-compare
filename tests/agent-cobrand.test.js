// Run: node tests/agent-cobrand.test.js   (free: no AI, no database, no RentCast; uses the pre-installed Playwright)
// The buyer's agent on a client file (David 2026-12-21, agent-cobrand.js + compare-homes.js):
//   1. Client link: "Your home team" shows Stephanie and the agent (photo/initials, brokerage, license, Call/Text).
//   2. Compare homes: after a home is added, "Keep Jenna in the loop?" shows, OFF; tapping it sends the buyer's yes.
//   3. Look up an address (RentCast faked): the home arrives with price, taxes, HOA; no extra questions for those.
//   4. Staff: File details > Buyer's agent writes file.agent (saved with the client), offers Arive's agent.
// Needs supabase-js UMD at /tmp/sbjs/package/dist/umd/supabase.js (see tests/compare-homes.test.js).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const SBJS = "/tmp/sbjs/package/dist/umd/supabase.js";
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml" };
const OUT = process.env.SHOTS || "/tmp/agent-shots";
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log("FAIL", m); } else console.log("ok  ", m); };
const AGENT = { name: "Jenna Ruiz", broker: "Front Range Realty", email: "jenna@example.com", phone: "(303) 555-0142", license: "FA.100012345" };

async function serve(page, extra) {
  await page.route("https://compare.thatmortgagecouple.com/**", (r) => {
    const f = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.fulfill({ status: 404, body: "" });
    r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || "text/plain", body: fs.readFileSync(f) });
  });
  await page.route("**/cdn.jsdelivr.net/npm/@supabase/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: fs.readFileSync(SBJS) }));
  await page.route(/fonts\.(googleapis|gstatic)\.com|challenges\.cloudflare\.com/, (r) => r.abort());
  await page.route("**/rest/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  if (extra) await extra(page);
}
function sampleFile(agent) {
  const cmp = { price: 499999, taxes: 4000, insurance: 2750, hoa: 0, appreciation: 3, cashReturn: 6, horizon: 7, taxPct: 0.8, insPct: 0.55, scAll: null, closing: { template: "Purchase", items: [] },
    scenarios: [{ name: "30 Yr Fixed - 0 Points, 20% Down", type: "conv", term: 30, rate: 6.875, points: 0, fees: 1495, downPct: 20, mi: 0 }, { name: "30 Yr Fixed - 0 Points, 10% Down", type: "conv", term: 30, rate: 6.875, points: 0, fees: 1495, downPct: 10, mi: 0.4 }] };
  return { v: 2, active: "t1", agent, calcs: [{ id: "t1", kind: "compare", title: "Loan comparison", shared: true, data: cmp }] };
}

(async () => {
  if (!fs.existsSync(SBJS)) { console.log("Missing " + SBJS); process.exit(1); }
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  for (const [vp, tag] of [[{ width: 390, height: 844 }, "phone"], [{ width: 1366, height: 900 }, "computer"]]) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, ...(tag === "phone" ? { isMobile: true, hasTouch: true } : {}) });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => { fail++; console.log("FAIL page error:", e.message); });
    const calls = [];
    let savedRow = null;
    await serve(page, async (p) => {
      await p.route("**/rest/v1/rpc/get_shared_comparison", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ client_name: "John Jones", title: "Purchase Options: 30 Yr Fixed", data: sampleFile(AGENT), updated_at: "2026-12-20T12:00:00Z" }]) }));
      await p.route("**/functions/v1/draft-reader", async (r) => {
        const b = JSON.parse(r.request().postData() || "{}"); calls.push(b);
        const J = (x) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(x) });
        if (b.mode === "address" && b.action === "check") return J({ on: true });
        if (b.mode === "address") return J({ home: { found: true, listed: true, address: "1190 Willow Ln, Erie, CO 80516", price: 510000, taxes: 3480, tax_year: "2025", hoa: 45, hoa_known: true, beds: 4, baths: 2.5, sqft: 2100, new_build: true, builder: "", lot_only_tax: false } });
        if (b.mode === "homes" && b.action === "load") return J(savedRow || { homes: [], loan: null, agent_on: false });
        if (b.mode === "homes" && b.action === "agent") return J({ ok: true, agent_on: b.on });
        if (b.mode === "homes") { savedRow = { homes: b.homes, loan: b.loan, agent_on: false }; return J({ ok: true }); }
        if (b.mode === "more") return J(b.action === "list" ? { kinds: [] } : { ok: true });
        return J({});
      });
    });
    await page.goto("https://compare.thatmortgagecouple.com/workspace.html?c=11111111-2222-4333-8444-555555555555&notrack=1");
    await page.waitForSelector("#introTeam", { timeout: 15000 });
    const team = await page.textContent("#introTeam");
    ok(/Stephanie Cramm/.test(team) && /Jenna Ruiz/.test(team) && /Front Range Realty/.test(team) && /FA\.100012345/.test(team), `${tag}: home team shows both people`);
    ok(await page.$('#introTeam a[href="tel:+13035550142"]') && await page.$('#introTeam a[href="sms:+13035550142"]'), `${tag}: agent Call/Text links`);
    await page.evaluate(() => scrollTo(0, 0));
    await page.locator(".intro").screenshot({ path: `${OUT}/1-home-team-${tag}.png` });

    // Compare homes: look up an address
    await page.evaluate(() => tmcCompareHomes.open());
    await page.waitForSelector('#chm [data-act="addr"]', { timeout: 10000 });
    ok(!(await page.$("#chm .chm-ag")), `${tag}: no agent card before any home`);
    await page.click('#chm [data-act="addr"]');
    await page.fill("#chmAddr", "1190 Willow Ln, Erie, CO");
    await page.screenshot({ path: `${OUT}/2-address-${tag}.png` });
    await page.click('#chm [data-act="lookup"]');
    await page.waitForSelector("#chm .chm-th .ok");
    const look = calls.find((b) => b.mode === "address" && b.action === "lookup");
    ok(look && look.token && look.address === "1190 Willow Ln, Erie, CO", `${tag}: lookup sent the address with the link token`);
    ok(await page.$("#chm .chm-ag") && !(await page.$("#chm .chm-ag.on")), `${tag}: agent card shows after the first home, off`);
    ok(/New builds/.test(await page.textContent("#chm .chm-ag")), `${tag}: new-build tip shows for a new build`);
    await page.locator("#chm .chm-ag").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${OUT}/3-keep-in-loop-${tag}.png` });
    await page.click('#chm [data-act="agent"]');
    await page.waitForSelector("#chm .chm-ag.on");
    const ag = calls.find((b) => b.mode === "homes" && b.action === "agent");
    ok(ag && ag.on === true, `${tag}: buyer's yes sent`);
    await page.locator("#chm .chm-ag").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${OUT}/4-in-the-loop-${tag}.png` });
    // the looked-up home needs no tax/HOA questions
    await page.click('#chm [data-act="next"]');
    await page.waitForSelector("#chm .chm-card");
    ok(!(await page.$("#chm #chmQ")), `${tag}: no questions left (price, taxes, HOA all found)`);
    await page.click('#chm [data-act="compare"]');
    await page.waitForSelector("#chm .chm-t");
    await page.waitForTimeout(1800);
    const save = [...calls].reverse().find((b) => b.mode === "homes" && b.action === "save");
    ok(save && save.homes[0].new_build === true && save.homes[0].taxes === 3480, `${tag}: saved home keeps new_build and taxes`);
    await ctx.close();
  }

  // Staff: File details > Buyer's agent
  {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 1000 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => { fail++; console.log("FAIL page error:", e.message); });
    const REF = "qrtyewmkarwtphcoqlko", user = { id: "00000000-0000-4000-8000-000000000001", email: "staff@example.com", aud: "authenticated", role: "authenticated" };
    const row = { id: "aaaaaaaa-0000-4000-8000-000000000001", client_name: "John Jones", client_code: "TMC-1042", title: "Purchase Options: 30 Yr Fixed", notes: null, shared: true, share_token: "11111111-2222-4333-8444-555555555555", updated_at: "2026-12-20T12:00:00Z",
      data: sampleFile(undefined), arive: { buyersAgent: { name: "Jenna Ruiz", email: "jenna@example.com", phone: "3035550142", company: "Front Range Realty" } } };
    const updates = [];
    await serve(page, async (p) => {
      await p.route("**/auth/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(user) }));
      await p.route("**/rest/v1/rpc/is_staff", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "true" }));
      await p.route("**/rest/v1/comparisons**", (r) => {
        const req = r.request();
        if (req.method() === "PATCH") { const b = JSON.parse(req.postData() || "{}"); updates.push(b); return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...row, ...b }) }); }
        const u = req.url();
        if (/id=eq\./.test(u)) return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(row) });
        if (/agent/.test(u)) return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ agent: { name: "Pat Lee", broker: "Summit Homes", email: "pat@example.com", phone: "3035550199" } }]) });
        return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ ...row, data: undefined }]) });
      });
      await p.route("**/rest/v1/compare_homes**", (r) => /agent_on/.test(r.request().url()) ? r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ agent_on: true, agent_on_at: "2026-12-20T16:43:00Z", agent_log: [{ at: "2026-12-20T16:58:00Z", what: "Emailed Jenna: 1190 Willow Ln (added a new build)" }, { at: "2026-12-20T16:43:00Z", what: "Updates turned on by the buyer" }] }]) }) : r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
      await p.route("**/functions/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
    });
    await page.addInitScript(([REF, user]) => { localStorage.setItem(`sb-${REF}-auth-token`, JSON.stringify({ access_token: "x.y.z", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user })); }, [REF, user]);
    await page.goto("https://compare.thatmortgagecouple.com/workspace.html");
    await page.waitForSelector("#list [data-id]", { state: "attached", timeout: 15000 }); if (await page.evaluate(() => innerWidth >= 1100)) await page.click("#whoBtn");
    await page.click("#list [data-id]");
    await page.waitForFunction(() => typeof current !== "undefined" && current && current.id);
    await page.click("#waMore"); await page.click("#waFile"); // File & notes opens from the client bar
    await page.evaluate(() => { document.getElementById("fileDet").open = true; });
    await page.waitForSelector("#agUseArive");
    ok(/Jenna Ruiz/.test(await page.textContent("#agSug")), "staff: Arive's agent offered");
    await page.click("#agUseArive");
    ok(await page.evaluate(() => file.agent && file.agent.name === "Jenna Ruiz" && file.agent.email === "jenna@example.com"), "staff: Use fills file.agent");
    await page.fill("#agLic", "FA.100012345");
    ok(await page.evaluate(() => file.agent.license === "FA.100012345"), "staff: typing updates file.agent");
    await page.waitForSelector("#agUpd .on");
    ok(/turned them on/.test(await page.textContent("#agUpd")) && /Emailed Jenna/.test(await page.textContent("#agUpd")), "staff: updates status + log shows");
    await page.locator("#agentBox").scrollIntoViewIfNeeded();
    await page.locator("#agentBox").screenshot({ path: `${OUT}/5-staff-agent.png` });
    await page.waitForTimeout(6500); // auto-save after it holds still
    ok(updates.some((b) => b.data && b.data.agent && b.data.agent.license === "FA.100012345"), "staff: auto-save stores the agent with the client");
    await page.uncheck("#agShow");
    ok(await page.evaluate(() => file.agent.show === false), "staff: hiding from the link is saved");
    await ctx.close();
  }
  await browser.close();
  console.log(fail ? `\n${fail} FAILED` : "\nall passed");
  process.exit(fail ? 1 : 0);
})();
