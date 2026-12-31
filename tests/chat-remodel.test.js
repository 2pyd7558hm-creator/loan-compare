// Run: node tests/chat-remodel.test.js   (free: no AI; the chat function is faked)
// Someone asking the website chat about paying for a remodel gets a button to the renovation calculator, with their numbers (David 2026-12-31).
const { chromium } = require("playwright"), http = require("http"), fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, ".."), TYPES = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg" };
const server = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(new URL(q.url, "http://x").pathname)); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "text/plain" }); fs.createReadStream(f).pipe(r); });
let fail = 0; const ok = (c, m, x) => { if (!c) { fail++; console.log("FAIL", m, x === undefined ? "" : JSON.stringify(x)); } else console.log("ok  ", m); };
(async () => {
  await new Promise((r) => server.listen(8771, r));
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 420, height: 860 } }); page.on("pageerror", (e) => ok(false, "page error", e.message));
  const profile = { goal: "heloc", home_value: 600000, current_balance: 300000, current_rate: 2.5, cash_out: 90000 };
  await page.route("**/challenges.cloudflare.com/**", (r) => r.fulfill({ contentType: "application/javascript", body: "window.turnstile={render:function(e,o){setTimeout(function(){o.callback&&o.callback('t')},20);return 1},reset:function(){},remove:function(){},execute:function(){},getResponse:function(){return 't'}};setTimeout(function(){window.tmcTsLoaded&&window.tmcTsLoaded()},0);" }));
  await page.route("**/functions/v1/draft-reader", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ kind: "customer", reply: "Good question.", message: "Good question.", question: "", quick_replies: [], recommendation: { headline: "", details: "" }, profile, scope: "mortgage", suggest_calc: "heloc_vs_cash_out", show_form: false }) }));
  await page.route(/fonts\.(googleapis|gstatic)\.com|pages\.dev/, (r) => r.abort());
  await page.goto("http://localhost:8771/chat.html?embed=1"); await page.waitForSelector("[data-chip]");
  const pick = (t, goal) => page.evaluate(([t, goal]) => { calcOffered.clear(); const was = profile; profile = goal ? { goal } : {}; const k = calcPick(t, null); profile = was; calcOffered.clear(); return k && k.kind; }, [t, goal]);
  for (const t of ["We want to remodel our kitchen", "how do I pay for a renovation", "Should I get a HELOC for a $90k remodel or do a cash-out refi?", "thinking about finishing the basement", "we need a new roof, what are my options", "looking to add a bathroom", "Tapping equity for home projects", "can I finance home improvements"]) ok(await pick(t) === "reno", `remodel: ${t}`, await pick(t));
  for (const [t, want] of [["I want to buy a fixer upper and renovate it", null], ["can I renovate a rental property", "invest"], ["we remodeled last year, what's a heloc", "heloc"], ["HELOC or cash-out refinance?", "heloc"], ["how much house can I afford", "aff"], ["do you do fix and flip renovation loans", null], ["what documents do I need", null]]) ok(await pick(t) === want, `not a remodel: ${t}`, await pick(t));
  ok(await pick("it needs a new kitchen", "buy_home") !== "reno", "someone buying a home isn't sent to it");
  await page.fill("#in", "We owe 300k at 2.5% and want to remodel for about 90k. HELOC?"); await page.click("#send"); await page.waitForSelector(".calcgo", { timeout: 15000 });
  const a = await page.$eval(".calcgo", (e) => [e.href, e.textContent]), u = new URL(a[0]);
  ok(/Ways to pay for a remodel/.test(a[1]) && (u.pathname.includes("renovation-keep-or-replace") || u.searchParams.get("tool") === "reno") && u.searchParams.get("value") === "600000" && u.searchParams.get("balance") === "300000" && u.searchParams.get("currate") === "2.5" && u.searchParams.get("cash") === "90000", "the reply gets the button, with their numbers", a);
  await page.screenshot({ path: "/tmp/shots/chat-remodel.png" });
  // The calculator reads those numbers: what they want to borrow becomes the project cost
  await browser.close(); server.close(); console.log(fail ? fail + " FAILED" : "all passed"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log("FAIL", e.message); process.exit(1); });
