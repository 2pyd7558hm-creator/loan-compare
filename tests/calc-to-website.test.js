// Run: node tests/calc-to-website.test.js        (free: no AI, no database; same needs as tests/site-four.test.js)
//      node tests/calc-to-website.test.js live   (also opens every website page for real and checks it holds the same calculator)
// A bare calculator link opened by someone who isn't signed in goes to its page on the website (David 2026-12-27);
// everything else stays where it was.
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, ".."), HERE = "https://compare.thatmortgagecouple.com/workspace.html?", WWW = "https://www.thatmortgagecouple.com/calculators/", SBJS = "/tmp/sbjs/package/dist/umd/supabase.js";
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".jpg": "image/jpeg" };
const LIVE = process.argv[2] === "live", KEY = "sb-qrtyewmkarwtphcoqlko-auth-token";
let fail = 0; const ok = (c, m, x) => { if (!c) { fail++; console.log("FAIL", m, x === undefined ? "" : x); } else console.log("ok  ", m); };
const PAGES = { aff: "how-much-can-i-afford", rvb: "rent-vs-buy", cow: "cost-of-waiting", close: "cash-to-close", offers: "compare-loan-offers", points: "should-i-pay-points",
  buydown: "temporary-buydown", arm: "arm-vs-fixed", cash: "cash-vs-financing", heloc: "heloc-vs-cash-out", debt: "debt-consolidation", amort: "pay-off-faster",
  equity: "home-equity-growth", keep: "keep-or-sell", invest: "rental-income", dscr: "dscr", power: "buying-power", bah: "military-housing-allowance",
  refi: "when-to-refinance", reinvest: "payment-savings", homes: "compare-homes", reno: "renovation-keep-or-replace" };
(async () => {
  const browser = await chromium.launch();
  const context = async (signedIn) => {
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com|challenges\.cloudflare\.com|googletagmanager/, (r) => r.abort());
    await ctx.route("**/cdn.jsdelivr.net/**", (r) => r.fulfill({ contentType: "application/javascript", body: fs.readFileSync(SBJS) }));
    await ctx.route("**/*.supabase.co/**", (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
    await ctx.route("https://compare.thatmortgagecouple.com/**", (r) => { const f = path.join(ROOT, new URL(r.request().url()).pathname); fs.existsSync(f) ? r.fulfill({ contentType: TYPES[path.extname(f)] || "text/plain", body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: "" }); });
    if (!LIVE) await ctx.route("https://www.thatmortgagecouple.com/**", (r) => r.fulfill({ contentType: "text/html", body: "<title>website</title>" }));
    if (signedIn) await ctx.addInitScript(([k]) => { if (location.hostname.startsWith("compare")) localStorage.setItem(k, JSON.stringify({ access_token: "a.b.c", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: "u1", email: "staff@example.com" } })); }, [KEY]);
    return ctx;
  };
  const land = async (ctx, q) => { const p = await ctx.newPage(); let sent = ""; p.on("request", (r) => { if (!sent && r.isNavigationRequest() && r.url().startsWith("https://www.")) sent = r.url(); }); await p.goto(HERE + q, { waitUntil: "commit" }).catch(() => {}); await p.waitForTimeout(LIVE ? 1500 : 500); const u = sent || p.url(); return { p, u }; }; // u: where we sent them (the website then tidies its own address)
  const out = await context(false);
  const goes = async (q, want, m) => { const { p, u } = await land(out, q); ok(u === want, m || `${q} -> ${want.replace(WWW, "/calculators/")}`, u); await p.close(); };
  const stays = async (ctx, q, m) => { const { p, u } = await land(ctx, q); const drawn = await p.evaluate(() => document.body && document.body.className).catch(() => ""); ok(u === HERE + q, m, u); await p.close(); return drawn; };

  for (const [k, slug] of Object.entries(PAGES)) await goes("tool=" + k, WWW + slug + "/");
  await goes("tool=rvb&site=new", WWW + "rent-vs-buy/");
  await goes("tool=all", WWW); await goes("tool=all&site=new", WWW); await goes("tool=all&t=rvb&site=new", WWW + "rent-vs-buy/");
  await goes("tool=compare", WWW + "compare-loan-offers/"); await goes("tool=all&t=compare", WWW + "compare-loan-offers/");
  await goes("tool=compare&site=new", WWW + "compare-loan-offers/");
  await goes("tool=rvb&site=new&from=down-payment-d30&utm_source=surefire&utm_campaign=a%20b", WWW + "rent-vs-buy/?from=down-payment-d30&utm_source=surefire&utm_campaign=a+b", "campaign tags go along");
  await goes("tool=aff&site=new&income=120000&down=40000&state=CO", WWW + "how-much-can-i-afford/?income=120000&down=40000&state=CO", "plain numbers go along");
  const N = "eyJwcmljZSI6NTAwMDAwfQ_-".repeat(30);
  await goes("tool=rvb&site=new&n=" + N, WWW + "rent-vs-buy/?n=" + N, "a copied link to my numbers goes along, whole");
  await goes("tool=all&t=aff&n=" + N, WWW + "how-much-can-i-afford/?n=" + N, "so does one from the all-in-one page");
  await goes("from=x-1&tool=dscr", WWW + "dscr/?from=x-1", "tag before the tool name goes along");

  await stays(out, "tool=rvb&site=new&embed=1", "embed=1 stays");
  await stays(out, "tool=aff&site=new&partner=jenna-ross", "an agent page's tool stays");
  await stays(out, "tool=keep&site=new&stay=1&value=500000", "a client's home report link stays");
  await stays(out, "tool=constructor", "an unknown tool stays");
  await stays(out, "c=tok123", "a client link stays"); await stays(out, "c=tok123&t=rvb", "a client link to one tab stays");
  await stays(out, "clients=1", "the Workspace stays");
  { const p = await out.newPage(); await p.goto("https://compare.thatmortgagecouple.com/loan-check.html?from=went-elsewhere-d0"); await p.waitForTimeout(500); ok(/loan-check\.html\?from=went-elsewhere-d0$/.test(p.url()), "the loan offer check email link stays", p.url()); await p.close(); }
  { const p = await out.newPage(); await p.route("https://thatmortgagecouple.com/old", (r) => r.fulfill({ contentType: "text/html", body: `<iframe src="${HERE}tool=rvb" width=800 height=800></iframe>` })); await p.goto("https://thatmortgagecouple.com/old"); await p.waitForTimeout(800); ok(p.frames().some((f) => f.url() === HERE + "tool=rvb"), "a calculator framed in our website without embed=1 stays", p.frames().map((f) => f.url())); await p.close(); }
  const staff = await context(true);
  for (const q of ["tool=all", "tool=compare", "tool=rvb&site=new", "tool=homes"]) await stays(staff, q, `signed-in staff: ${q} stays`);

  // The real pages: each holds its calculator, hands it the numbers whole, and leaves none where Google's script reads. That script is
  // replaced by one that notes the address and the page before (what Google reports), here and after a click to another page.
  if (LIVE) { await out.route(/googletagmanager\.com/, (r) => r.fulfill({ contentType: "application/javascript", body: "window.__ga=[location.href,document.referrer,JSON.stringify([...dataLayer].map(a=>[...a]))].join(' ')" }));
    const todo = Object.entries(PAGES), leak = /612000|123456|eyJw/; await Promise.all([0, 1, 2, 3].map(async () => { while (todo.length) {
    const [k, slug] = todo.shift(), p = await out.newPage(); await p.goto(HERE + "tool=" + k + "&price=612000&income=123456&from=test-tag&n=" + N).catch(() => {});
    await p.waitForFunction(() => window.__ga && /price=/.test((document.querySelector("iframe.calcframe") || {}).src || ""), null, { timeout: 15000 }).catch(() => {});
    const [src, ga] = await p.evaluate(() => [(document.querySelector("iframe.calcframe") || {}).src || "", window.__ga || ""]).catch(() => ["", ""]), q = new URLSearchParams(src.split("?")[1]);
    ok(p.url().startsWith(WWW + slug + "/") && q.get("tool") === k && q.get("embed") === "1" && q.get("price") === "612000" && q.get("n") === N, `live: ${slug} holds ${k} and is handed the numbers whole`, src);
    ok(ga.includes("from=test-tag") && !leak.test(ga), `live: ${slug} shows Google the tag but no numbers`, ga);
    if (k === "aff") { await p.evaluate(() => { location.href = "/calculators/"; }); await p.waitForFunction(() => window.__ga && location.pathname === "/calculators/", null, { timeout: 15000 }).catch(() => {}); const g2 = await p.evaluate(() => window.__ga || ""); ok(g2 && !leak.test(g2), "live: nor on the next page they open", g2); }
    await p.close();
  } })); }
  await browser.close(); console.log(fail ? fail + " FAILED" : "all passed"); process.exit(fail ? 1 : 0);
})();
