// Run: node tests/chat-follow.test.js   (free: no AI, no network to our chat function; uses the pre-installed Playwright)
// After the AI's first answer, a tapped answer to a question we know gets its next question at once, with no AI call
// (David 2027-01-01), and the AI gets every answer together at the end. The chat function is faked here.
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, ".."), SHOTS = process.env.SHOTS || "";
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".css": "text/css", ".png": "image/png" };
const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "text/plain" }); fs.createReadStream(f).pipe(res);
});
const ai = (message, question, quick_replies, profile, more) => ({ kind: "customer", reply: [message, question].filter(Boolean).join(" "), message, question, quick_replies, recommendation: { headline: "", details: "" }, suggest_calc: "none",
  profile: { goal: "buy_home", first_time_buyer: -1, price: 0, savings: 0, home_value: 0, current_balance: 0, credit: "unknown", payment_history: "unknown", role: "borrower", product_tags: [], ...profile }, scope: "mortgage", show_form: false, licensing: "unknown", ...more });
let fail = 0;
const ok = (c, m) => { if (!c) fail++; console.log(c ? "ok  " : "FAIL", m); };
(async () => {
  await new Promise((r) => server.listen(8766, r));
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 393, height: 760 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  page.on("pageerror", (e) => ok(false, "page error: " + e.message));
  let calls = [], replies = [];
  await page.route("**/challenges.cloudflare.com/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript",
    body: "window.turnstile={render:function(el,o){setTimeout(function(){o&&o.callback&&o.callback('test-token')},20);return 1},reset:function(){},remove:function(){},execute:function(){},getResponse:function(){return 'test-token'}};setTimeout(function(){window.tmcTsLoaded&&window.tmcTsLoaded()},0);" }));
  await page.route("**/functions/v1/draft-reader", async (r) => { calls.push(JSON.parse(r.request().postData() || "{}")); await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(replies[Math.min(calls.length, replies.length) - 1]) }); });
  await page.route(/fonts\.(googleapis|gstatic)\.com|pages\.dev/, (r) => r.abort());
  const start = async (first, list, url) => { calls = []; replies = list; await page.goto("http://localhost:8766/chat.html?embed=1" + (url || "")); await page.evaluate(() => sessionStorage.clear()); await page.waitForTimeout(300); await page.fill("#in", first); await page.click("#send"); await page.waitForSelector(".msg.q.live .chips button", { timeout: 9000 }); await page.waitForTimeout(300); };
  const chips = () => page.$$eval(".msg.q.live .chips button", (b) => b.map((x) => x.dataset.chip));
  const q = () => page.$eval(".msg.q.live .qt", (e) => e.textContent).catch(() => "");
  const tap = async (c) => { const was = await q(); const t = Date.now(); await page.click(`.msg.q.live [data-chip="${c}"]`); await page.waitForFunction((w) => { const e = document.querySelector(".msg.q.live .qt"); return e && e.textContent !== w; }, was, { timeout: 9000 }).catch(() => 0); return Date.now() - t; };
  const shot = (n) => SHOTS ? page.screenshot({ path: path.join(SHOTS, n + ".png") }) : 0;
  const DONE = ai("Here's how that fits together.", "Have you started looking at homes yet?", ["Yes", "Not yet"], { state: "CO", credit: "620_679", first_time_buyer: 0 });

  // 1. David's chat: physician loan, low score, owned before
  await start("Tell me about the physician loan for a new dentist", [ai("Our physician loan has no monthly mortgage insurance.", "Is your score 680 or higher?", ["680 or higher", "Under 680"], { product_tags: ["doctor"] }), DONE]);
  ok((await chips()).includes("620 to 679"), "the AI's own score question gets our score ranges, so it's asked once");
  let ms = await tap("620 to 679");
  ok(calls.length === 1 && ms < 600, `score tapped: next question in ${ms} ms, no AI`);
  ok(/Physician loans usually look for a higher score/.test(await page.textContent("#log")), "the reply speaks to that score");
  ok(/first home/.test(await q()), "next: first home? (not the career question any more)"); await shot("1-score");
  ms = await tap("I've bought before"); ok(calls.length === 1 && ms < 600 && /state/.test(await q()), `owned before: next question in ${ms} ms, no AI`); await shot("2-owned");
  await tap("Colorado"); await tap("$500k to $750k"); ok(/saved/.test(await q()) && calls.length === 1, "state and price: still no AI");
  await tap("Over $50k"); await page.waitForTimeout(600);
  ok(calls.length === 2, `then one AI call (${calls.length - 1})`);
  const n = calls[1] || {};
  ok(/620 to 679/.test(n.note) && /bought before/.test(n.note) && /Colorado/.test(n.note) && /\$500k to \$750k/.test(n.note) && /over \$50k/.test(n.note), "carrying every answer: " + n.note);
  ok(n.profile.credit === "620_679" && n.profile.state === "CO" && n.profile.goal === "buy_home", "and the facts");
  ok(n.history.filter((h) => h.who === "a").length === 1, "our own questions aren't sent as the AI's replies");

  // 2. Nothing known or asked before is asked again
  await start("I want to buy a $450k condo in Colorado with 5% down. Can you help?", [ai("Sounds good.", "Roughly what's your credit score range?", ["740+", "Below 740"], { price: 450000, down_payment: 22500, state: "CO" }), DONE]);
  await tap("740+"); ok(/first home/.test(await q()) && calls.length === 1, "price, state and down payment known: goes to first home");
  await tap("My first home"); await page.waitForTimeout(500); ok(calls.length === 2, "nothing left to ask: the AI weighs it");

  // 3. The AI's last detail after it weighed the basics: Stephanie, once; yes opens the form at once
  await start("I want to buy in Colorado. Can you help?", [ai("Great.", "Have your payments been on time?", ["Yes", "No"], { price: 450000, savings: 30000, state: "CO", credit: "740_plus", first_time_buyer: 1 })]);
  await page.evaluate(() => { log.splice(0, 0, { who: "u", text: "hi", raw: "hi" }, { who: "a", ai: true, text: "Hello." }); });
  await tap("Yes, all on time"); ok(/Stephanie/.test(await q()) && calls.length === 1, "on-time payments: Stephanie is offered at once"); await shot("3-stephanie");
  await page.click('[data-chip="Yes, please"]'); await page.waitForTimeout(300); ok(!(await page.$eval("#lead", (e) => e.hidden)) && calls.length === 1, "yes: her form opens at once, no AI");
  await start("Can I buy?", [ai("You have good options.", "Would you like Stephanie to reach out?", ["Yes, please", "Not yet"], {})]);
  await tap("Not yet"); ok(/What else/.test(await q()) && calls.length === 1 && await page.$eval("#lead", (e) => e.hidden), "not yet: no form, no AI, chat goes on");

  // 4. Typed answers and questions
  await start("I want to buy a home. Can you help?", [ai("Great.", "Which state are you buying in?", ["Colorado", "Texas"], {}), ai("Yes, often.", "Anything else?", ["No"], {})]);
  await page.fill("#in", "colorado"); await page.click("#send"); await page.waitForTimeout(300); ok(calls.length === 1 && /first home/.test(await q()), "a typed state works like a tap");
  await page.fill("#in", "Can I use gift money?"); await page.click("#send"); await page.waitForTimeout(800); ok(calls.length === 2 && /Colorado/.test(calls[1].note) && /gift money/.test(calls[1].note), "a typed question goes to the AI with the answers so far");
  await start("I want to buy a home. Can you help?", [ai("Great.", "Which state are you buying in?", ["Colorado", "Texas"], {}), DONE]);
  await tap("Another state"); await page.fill("#in", "Texas"); await page.click("#send"); await page.waitForTimeout(500); ok(calls.length === 2 && calls[1].profile.state === "TX", "another state goes to the AI right away");

  // 5. Left to the AI
  const own = async (label, first, a) => { await start(first, [a, DONE]); const c = await chips(); await tap(c[0]); await page.waitForTimeout(400); ok(calls.length === 2 && c.join() === a.quick_replies.join(), label + ": the AI's own question and answer"); };
  const CQ = "Roughly where's your credit score?", CC = ["700 or higher", "Under 700"];
  await own("rates asked", "What are your rates?", ai("About that.", CQ, CC, {}));
  await own("afford asked", "How much can I afford?", ai("Let's see.", CQ, CC, {}));
  await own("agent", "I have a buyer with good credit", ai("Happy to help.", CQ, CC, { role: "realtor" }));
  await own("divorce", "I'm getting divorced and want to buy", ai("We can help.", CQ, CC, {}));
  await own("teammate state", "I want to buy a home. Can you help?", ai("A teammate can help.", CQ, CC, { state: "GA" }, { licensing: "teammate" }));
  await own("a question we don't know", "I want to buy a home. Can you help?", ai("Nice.", "Is this for a first home or an investment property?", ["First home", "Investment"], {}));

  // 6. Refinance, and the corner chat on the website
  await start("I want to refinance. Can you help?", [ai("Sure.", "What's the main goal of your refinance?", ["Lower payment", "Cash out"], { goal: "unknown" }), DONE]);
  await tap("Take cash out"); await tap("Colorado"); ok(/worth/.test(await q()) && calls.length === 1, "refinance: goal, state, then the home's value, no AI");
  calls = []; replies = [ai("Great.", CQ, CC, {}), DONE];
  await page.route("https://compare.thatmortgagecouple.com/**", async (r) => { const u = new URL(r.request().url()); await r.fulfill({ response: await page.request.get("http://localhost:8766" + u.pathname) }); });
  await page.route("https://www.thatmortgagecouple.com/", (r) => r.fulfill({ status: 200, contentType: "text/html", body: '<iframe name="c" style="width:380px;height:700px;border:0" src="https://compare.thatmortgagecouple.com/chat.html?embed=1&find=1&at=site"></iframe>' }));
  await page.goto("https://www.thatmortgagecouple.com/");
  const f = page.frame("c"); await f.waitForSelector("#in"); await f.waitForTimeout(500); await f.fill("#in", "Can a teacher buy a home with a smaller deposit?"); await f.click("#send");
  await f.waitForSelector('[data-chip="Not sure"]', { timeout: 9000 }); await f.waitForTimeout(300); await f.click('[data-chip="Not sure"]'); await f.waitForTimeout(300);
  ok(calls.length === 1 && /first home/.test(await f.$eval(".msg.q.live .qt", (e) => e.textContent)), "corner chat: same instant next question");
  // 7. A plain goal typed first starts its quick questions at once (David 2027-01-01)
  const open = async (t) => { calls = []; replies = [DONE]; await page.goto("http://localhost:8766/chat.html?embed=1"); await page.waitForTimeout(250); await page.fill("#in", t); await page.click("#send"); await page.waitForTimeout(350); return page.$eval("#log", (e) => e.textContent); };
  let tx = await open("I'm thinking abiut buying in the spring"); ok(!calls.length && /In the spring, got it/.test(tx) && /first home/.test(tx), "buying in the spring: instant, and it heard the timing");
  for (const c of ["My first home", "Colorado", "$300k to $500k", "$10k to $25k", "740+"]) await tap(c);
  await page.waitForTimeout(700); ok(calls.length === 1 && /spring/.test(calls[0].note) && /first home/.test(calls[0].note) && /740/.test(calls[0].note), "then one AI call that still knows about spring: " + (calls[0] || {}).note);
  tx = await open("We want to buy in Colorado next year"); ok(!calls.length && /Next year, got it/.test(tx), "next year");
  tx = await open("looking to refinance"); ok(!calls.length && /refinance to do for you/.test(tx), "refinance");
  for (const t of ["Can I buy in the spring with bad credit?", "I want to buy but my credit is late", "I want to buy an investment property with my brother", "I'm getting divorced and buying", "I want to buy in Texas", "Let's talk about churches", "I don't want to buy yet", "I want to buy an FHA home"]) { await open(t); await page.waitForTimeout(500); ok(calls.length === 1, "still the AI's: " + t); }
  // 8. A goal tapped after the AI's question carries on, no wait and no fresh start; one offer at a time
  await start("Let's talk about churches", [ai("I'd be no help with that one, I just do home loans.", "Is there a home you're hoping to buy, or one you own now?", ["Buy a home", "Refinance"], { goal: "unknown" }, { scope: "off_topic" })]);
  await tap("Buy a home"); ok(calls.length === 1 && /Sure, happy to/.test(await page.textContent("#log")) && /first home/.test(await q()), "Buy a home, mid-chat: instant");
  await start("Can I buy?", [ai("It may fit you well.", "Would you like Stephanie to call or text you?", ["Yes, please", "Not yet"], {}, { suggest_calc: "affordability" })]);
  ok(!(await page.$(".calcgo")), "no calculator beside Stephanie's question"); await tap("Not yet"); ok(!!(await page.$(".calcgo")), "the calculator comes after Not yet");
  // 9. A simple typed question gets its yes and the next question at once (David 2027-01-02: "Can I buy a rental home?" waited on the AI)
  tx = await open("Can I buy a rental home?"); ok(!calls.length && /Yes, we help people buy rental homes all the time/.test(tx) && /Which state/.test(tx), "rental home: instant"); await shot("9-rental");
  for (const c of ["Colorado", "$300k to $500k", "Over $50k"]) await tap(c);
  ok(/rent for/.test(await q()) && !calls.length, "then the rent"); await page.fill("#in", "2400"); await page.click("#send"); await page.waitForTimeout(300); await tap("740+"); await page.waitForTimeout(700);
  ok(calls.length === 1 && /rental home/.test(calls[0].note) && /2,400/.test(calls[0].note) && calls[0].profile.goal === "investment" && calls[0].profile.occupancy === "investment", "one AI call with all of it: " + (calls[0] || {}).note);
  tx = await open("Do you do VA loans?"); ok(!calls.length && /Yes, we do VA loans/.test(tx) && /buy, or to refinance/.test(tx), "VA loans: instant"); await shot("9-va");
  await page.fill("#in", "What about FHA?"); await page.click("#send"); await page.waitForTimeout(300); ok(!calls.length && /Yes, we do FHA loans/.test(await page.textContent("#log")), "a second simple question right after: instant too");
  await tap("Buy a home"); ok(/first home/.test(await q()), "buy: the buyer questions"); await tap("My first home"); ok(/state/.test(await q()), "and on");
  for (const c of ["Colorado", "$300k to $500k", "$10k to $25k", "620 to 679"]) await tap(c); await page.waitForTimeout(700);
  ok(calls.length === 1 && /VA loans/.test(calls[0].note) && /FHA/.test(calls[0].note) && calls[0].profile.goal === "buy_first_home" && !("_path" in calls[0].profile), "the AI hears both questions: " + (calls[0] || {}).note);
  tx = await open("Do you do VA loans?"); await tap("Refinance"); ok(/refinance to do for you/.test(await q()) && !calls.length, "refinance: its own questions");
  tx = await open("Can I buy a rental?"); await page.fill("#in", "can I buy a second home"); await page.click("#send"); await page.waitForTimeout(300); ok(/Which state/.test(await q()) && !calls.length, "an unanswered question is asked again for the new topic");
  tx = await open("Can I take cash out in Colorado?"); ok(!calls.length && /worth/.test(tx), "cash out in Colorado: goes straight to the home's value");
  tx = await open("Do you have down payment assistance?"); for (const c of ["My first home", "Colorado", "$300k to $500k", "$10k to $25k"]) await tap(c); ok(/income/.test(await q()), "down payment help: also asks income");
  tx = await open("What is an FHA loan?"); ok(!calls.length && /FHA is built for/.test(tx), "what is FHA: its ready-made answer"); await shot("9-what");
  tx = await open("Can I build a home?"); ok(!calls.length && /have the land/.test(tx), "build a home");
  for (const t of ["Can I buy a rental home with bad credit?", "Can I buy a rental home in Texas?"]) { await open(t); await page.waitForTimeout(500); ok(calls.length === 1, "left to the AI: " + t); }
  await start("I'm an agent. Can you help my client?", [ai("Happy to.", "What do they need?", ["A loan"], { role: "realtor" }), DONE]); await page.fill("#in", "Do you do VA loans?"); await page.click("#send"); await page.waitForTimeout(600); ok(calls.length === 2, "mid-chat with an agent: the AI");
  await browser.close(); server.close(); console.log(fail ? `\n${fail} failed` : "\nall passed"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
