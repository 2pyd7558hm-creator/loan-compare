// Run: node tests/openhouse.test.js   (free: no AI, no database)
// Open house sheet (David 2026-12-22): staff type or look up a made-up listing, pick three ways to buy, print one page.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, ".."), SBJS = "/tmp/sbjs/package/dist/umd/supabase.js";
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml" };
const OUT = process.env.SHOTS_DIR || "/tmp";
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log("FAIL", m); } else console.log("ok  ", m); };
const m = require("../openhouse-math.js");
// Math: a $500,000 home, $3,000 taxes, no HOA, 20% down at 7%
const r = m.option({ price: 500000, taxes: 3000, hoa: 0 }, { program: "conv", downPct: 20, rate: 7 });
ok(r.loan === 400000 && r.pi === 2661, "P&I on $400,000 at 7% is $2,661");
ok(r.monthly === Math.round(2661.21 + 250 + 2750 / 12), "monthly adds taxes and insurance");
ok(r.cash === 100000 + 4800 + 2750 + 750 + 688, "cash to close: down + closing costs + insurance + 3 months escrow");
ok(r.apr > 7 && r.apr < 7.05, "APR a little over the rate (lender fees): " + r.apr);
const f = m.option({ price: 500000, taxes: 3000 }, { program: "fha", downPct: 3.5, rate: 6.5 });
ok(f.upfront === 8444 && f.loan === 490944 && f.mi === Math.round(490944 * 0.0055 / 12), "FHA adds 1.75% upfront and 0.55% a year");
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage(); p.on("pageerror", (e) => { fail++; console.log("FAIL page error:", e.message); });
  const calls = [];
  await p.route("**/*", (rt) => {
    const u = new URL(rt.request().url());
    if (u.host === "compare.thatmortgagecouple.com") { const f = path.join(ROOT, u.pathname); return fs.existsSync(f) && !fs.statSync(f).isDirectory() ? rt.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || "text/plain", body: fs.readFileSync(f) }) : rt.fulfill({ status: 404, body: "" }); }
    if (u.host === "cdn.jsdelivr.net") return rt.fulfill({ status: 200, contentType: "application/javascript", body: fs.readFileSync(SBJS) });
    if (u.host.endsWith("supabase.co")) {
      if (/rpc\/is_staff/.test(u.pathname)) return rt.fulfill({ status: 200, contentType: "application/json", body: "true" });
      if (/auth\/v1/.test(u.pathname)) return rt.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ id: "u1", email: "staff@example.com", aud: "authenticated", role: "authenticated" }) });
      if (/partner_agents/.test(u.pathname)) return rt.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ slug: "jenna-ross", name: "Jenna Ross", broker: "Compass", phone: "7205550142", license: "FA.100012345", photo: null }) });
      if (/functions\/v1\/draft-reader/.test(u.pathname)) { calls.push(JSON.parse(rt.request().postData() || "{}"));
        return rt.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ home: { found: true, listed: true, address: "123 Example Ln, Castle Rock, CO 80104", price: 615000, taxes: 4210, tax_year: "2025", hoa: 0, hoa_known: false, beds: 4, baths: 3, sqft: 2310 } }) }); }
      return rt.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    }
    return rt.abort();
  });
  await p.addInitScript(() => localStorage.setItem("sb-qrtyewmkarwtphcoqlko-auth-token", JSON.stringify({ access_token: "x.y.z", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: "u1", email: "staff@example.com", aud: "authenticated", role: "authenticated" } })));
  await p.goto("https://compare.thatmortgagecouple.com/openhouse.html?a=jenna-ross");
  await p.waitForSelector("#maker:not([hidden])", { timeout: 15000 });
  ok(/Jenna Ross's open house/.test(await p.textContent("#forWho")), "made for Jenna");
  ok(await p.$eval('[data-i="0"][data-f="rate"]', (e) => +e.value > 5), "rates start at our estimates");
  ok(await p.isDisabled("#printBtn"), "can't print without a price");
  await p.fill("#addr", "123 Example Ln, Castle Rock CO"); await p.click("#lookBtn");
  await p.waitForFunction(() => /Found it/.test(document.getElementById("lookMsg").textContent));
  ok(calls[0] && calls[0].mode === "address", "look up goes to the address lookup");
  const sheet = await p.textContent("#sheet");
  ok(/123 Example Ln/.test(sheet) && /\$615,000/.test(sheet) && /4 bd · 3 ba · 2,310 sq ft/.test(sheet), "the home fills in");
  ok((sheet.match(/% \/ /g) || []).length === 3, "three ways to buy, each with rate / APR");
  ok(/APR\) for 360 monthly payments of/.test(sheet) && /NMLS #2179191/.test(sheet) && /Equal Housing Lender/.test(sheet) && /not part of Xpert/.test(sheet), "disclosures carry the example terms");
  ok(await p.$("#sheet .qr svg") !== null, "QR code drawn");
  ok(!(await p.isDisabled("#printBtn")), "ready to print");
  await p.selectOption('[data-i="2"][data-f="program"]', "va");
  ok(/VA/.test(await p.textContent("#sheet table")) && await p.$eval('[data-i="2"][data-f="downPct"]', (e) => e.value === "0"), "switching to VA sets 0% down");
  await p.screenshot({ path: path.join(OUT, "openhouse-maker.png"), fullPage: true });
  await p.emulateMedia({ media: "print" });
  const h = await p.$eval("#sheet", (e) => e.scrollHeight <= e.clientHeight + 1);
  ok(h, "the sheet fits on one page");
  await p.pdf({ path: path.join(OUT, "openhouse-sheet.pdf"), format: "Letter", printBackground: true });
  await p.screenshot({ path: path.join(OUT, "openhouse-print.png"), clip: { x: 0, y: 0, width: 816, height: 1056 } });
  await b.close();
  console.log(fail ? `${fail} FAILED` : "All passed"); process.exit(fail ? 1 : 0);
})();
