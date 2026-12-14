// Run: node tests/chat-instant.test.js   (free: no AI, no network to our chat function; uses the pre-installed Playwright)
// Checks the parts of the website chat that must answer instantly with no AI (David 2026-12-13, chat quality suite):
//   1. Greeting buttons start the quick questions at once, and the tap answers move to the next question at once,
//      with NO call to the chat function until the basics are in; then exactly ONE call carrying all the answers.
//   2. Website button questions (chat.html?embed=1&send=1&q=...) show their ready-made card with no AI call.
// The chat function is faked here, so this never touches the live chat or its limits.
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const { CARDS, cardFor } = require("../chat-cards.js");
const ROOT = path.join(__dirname, "..");
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".css": "text/css", ".png": "image/png", ".pdf": "application/pdf" };
const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "text/plain" }); fs.createReadStream(f).pipe(res);
});
const FAKE = { kind: "customer", reply: "Thanks! Here's what fits. Would you like Stephanie to reach out?", message: "Thanks! Here's what fits.", question: "Would you like Stephanie to reach out?",
  quick_replies: ["Yes please", "Not yet"], recommendation: { headline: "", details: "" }, profile: {}, scope: "mortgage", show_form: false, timing: { total_ms: 10, ai_calls: 1, calls: [] } };
const MAX_MS = 600; // an instant answer shows up well under this (the page's own typing animation starts right away)

let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log("FAIL", m); } else console.log("ok  ", m); };
(async () => {
  await new Promise((r) => server.listen(8765, r));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 420, height: 860 } });
  const calls = [];
  // A stand-in "I'm human" check that passes at once (the real one can't run here, and we never tick it in tests)
  await page.route("**/challenges.cloudflare.com/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript",
    body: "window.turnstile={render:function(el,o){setTimeout(function(){o&&o.callback&&o.callback('test-token')},20);return 1},reset:function(){},remove:function(){},execute:function(){},getResponse:function(){return 'test-token'}};setTimeout(function(){window.tmcTsLoaded&&window.tmcTsLoaded()},0);" }));
  await page.route("**/functions/v1/draft-reader", async (r) => { calls.push(JSON.parse(r.request().postData() || "{}")); await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(FAKE) }); });
  await page.route(/fonts\.(googleapis|gstatic)\.com|pages\.dev/, (r) => r.abort());

  // 1. Each greeting path: tap through the quick questions with the first tap answer each time
  const PATHS = { "Buy a home": ["My first home", "Colorado", "$300k to $500k", "$10k to $25k", "680 to 739"], "Refinance": ["Lower my payment", "Colorado", "500", "300", "Over 6%", "2 to 5 years", "2,400", "740+"],
    "Tap my home's equity": ["Home projects", "Colorado", "600", "300", "Under 4%", "Over 5 years", "50", "740+"] };
  for (const [hello, answers] of Object.entries(PATHS)) {
    calls.length = 0;
    await page.goto("http://localhost:8765/chat.html?embed=1");
    await page.waitForSelector(`[data-chip="${hello}"]`);
    let t = Date.now();
    await page.click(`[data-chip="${hello}"]`);
    let worst = 0;
    for (const a of answers) {
      const before = await page.locator(".msg.q").count();
      await page.waitForFunction((n) => document.querySelectorAll(".msg.q").length > n || document.querySelector(".msg.q.live") , before - 1, { timeout: 5000 });
      worst = Math.max(worst, Date.now() - t);
      if (calls.length) break;
      // tap the chip if there is one, otherwise type the answer
      const chip = page.locator(`.msg.q.live [data-chip="${a}"]`);
      await page.waitForTimeout(50);
      t = Date.now();
      if (await chip.count()) await chip.first().click({ timeout: 3000 }).catch(() => null);
      else { await page.fill("#in", a); await page.press("#in", "Enter"); }
      await page.waitForTimeout(400);
    }
    await page.waitForTimeout(1500);
    ok(worst < MAX_MS + 400, `${hello}: each quick question showed in ${worst} ms or less`);
    ok(calls.length === 1, `${hello}: one chat call after the quick questions (got ${calls.length})`);
    if (calls[0]) ok(/Colorado/.test(calls[0].note) && calls[0].note.split(". ").length >= 3, `${hello}: the call carries all the answers together: "${String(calls[0].note).slice(0, 110)}…"`);
  }

  // 2. Button questions get their ready-made card with no AI call
  const qs = [...new Set(Object.values(CARDS).map((c) => c.q || "").filter(Boolean))];
  const sample = ["Is a conventional loan right for me?", "Can I use my VA loan benefit?", "Should I refinance?", "HELOC or cash-out refi?", "I'm self-employed. How can I qualify?", ...qs].filter((q, i, a) => a.indexOf(q) === i && cardFor(q)).slice(0, 12);
  for (const q of sample) {
    calls.length = 0;
    const t = Date.now();
    await page.goto(`http://localhost:8765/chat.html?embed=1&send=1&q=${encodeURIComponent(q)}`);
    const shown = await page.waitForFunction(() => document.querySelectorAll("#log .msg.a").length >= 2, null, { timeout: 5000 }).then(() => true, () => false);
    await page.waitForTimeout(800);
    ok(shown && calls.length === 0, `card with no AI: "${q.slice(0, 60)}" (${Date.now() - t} ms incl. page load, ${calls.length} calls)`);
  }
  await browser.close(); server.close();
  console.log(fail ? `\n${fail} failed` : "\nall passed");
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); server.close(); process.exit(1); });
