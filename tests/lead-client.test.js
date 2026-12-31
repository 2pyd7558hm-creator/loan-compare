// Run: node tests/lead-client.test.js   (free: no AI, no database; uses the pre-installed Playwright)
// Website lead -> workspace client (David 2026-12-30): one button, only when staff press it. Made-up people only.
// Needs supabase-js UMD at /tmp/sbjs/package/dist/umd/supabase.js (see tests/compare-homes.test.js).
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, ".."), SBJS = "/tmp/sbjs/package/dist/umd/supabase.js", OUT = process.env.SHOTS_DIR || "/tmp", SITE = "https://compare.thatmortgagecouple.com/";
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json" };
let fail = 0; const ok = (c, m, x) => { if (!c) { fail++; console.log("FAIL", m, x === undefined ? "" : JSON.stringify(x).slice(0, 1500)); } else console.log("ok  ", m); };
const uuid = (k) => `aaaaaaaa-0000-4000-8000-0000000000${String(k).padStart(2, "0")}`, LEAD = uuid(7);
const user = { id: uuid(1), email: "staff@example.com", aud: "authenticated", role: "authenticated" };
(async () => {
  const browser = await chromium.launch();
  async function run(profile, files = [], o = {}) {
    const ctx = await browser.newContext(o.phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
    const db = { n: 20, posts: [], gone: [], filePatches: [], files: files.map((f) => ({ notes: null, client_email: null, archived: false, shared: false, updated_at: "2026-12-01T12:00:00Z", share_token: uuid(9), data: { v: 2, active: "a", calcs: [{ id: "a", kind: "aff", title: "Affordability", shared: true, data: { income: 1 } }] }, ...f })),
      lead: { id: LEAD, created_at: "2026-12-30T17:00:00Z", first_name: "Robin", phone: "3035550199", email: "robin@example.com", status: "new", archived_at: null, summary: "SUMMARYWORD", conversation: "CHATWORD", consent_text: "ok", consent_at: "2026-12-30T17:00:00Z", page_url: "https://www.example.com/", profile, ...o.lead } };
    await ctx.route(SITE + "**", (q) => { const f = path.join(ROOT, new URL(q.request().url()).pathname); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return q.fulfill({ status: 404, body: "" }); q.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || "text/plain", body: fs.readFileSync(f) }); });
    await ctx.route("**/cdn.jsdelivr.net/npm/@supabase/**", (q) => q.fulfill({ status: 200, contentType: "application/javascript", body: fs.readFileSync(SBJS) }));
    await ctx.route(/fonts\.(googleapis|gstatic)\.com|challenges\.cloudflare\.com|pages\.dev/, (q) => q.abort());
    const J = (q, x, h) => q.fulfill({ status: 200, contentType: "application/json", headers: h, body: JSON.stringify(x) });
    await ctx.route("**/rest/v1/**", (q) => J(q, [])); await ctx.route("**/functions/v1/**", (q) => J(q, {})); await ctx.route("**/auth/v1/**", (q) => J(q, user)); await ctx.route("**/rest/v1/rpc/is_staff", (q) => J(q, true));
    await ctx.route("**/rest/v1/web_leads**", (q) => {
      const u = new URL(q.request().url()), one = /pgrst\.object/.test(q.request().headers().accept || ""), lc = db.lead.profile && db.lead.profile.loan_client;
      if (q.request().method() === "PATCH") {
        if (o.beforeClaim) { o.beforeClaim(db); o.beforeClaim = null; }
        const now = db.lead.profile && db.lead.profile.loan_client, nul = u.searchParams.get("profile->loan_client"), eq = u.searchParams.get("profile->loan_client->>id");
        if (nul === "is.null" && now || eq && eq !== "eq." + (now || {}).id) return J(q, []);
        Object.assign(db.lead, JSON.parse(q.request().postData()));
      }
      J(q, one ? db.lead : [db.lead], { "content-range": "0-0/1", "access-control-expose-headers": "content-range" });
    });
    await ctx.route("**/rest/v1/comparisons**", (q) => {
      const m = q.request().method(), u = new URL(q.request().url()), id = (u.searchParams.get("id") || "").replace("eq.", ""), one = /pgrst\.object/.test(q.request().headers().accept || ""), row = db.files.find((f) => f.id === id);
      if (m === "POST") { const b = JSON.parse(q.request().postData()), k = db.n++, n = { id: uuid(k), client_code: "TMC-10" + k, notes: null, client_email: null, shared: false, archived: false, share_token: uuid(9), updated_at: "2026-12-30T19:00:00Z", ...b }; db.posts.push(b); db.files.push(n); return J(q, one ? n : [n]); }
      if (m === "DELETE") { db.gone.push(id); db.files = db.files.filter((f) => f.id !== id); return J(q, []); }
      if (m === "PATCH") { const b = JSON.parse(q.request().postData()); db.filePatches.push(b); Object.assign(row, b); return J(q, one ? row : [row]); }
      return J(q, id ? one ? row : [row] : db.files);
    });
    await ctx.addInitScript((user) => localStorage.setItem("sb-qrtyewmkarwtphcoqlko-auth-token", JSON.stringify({ access_token: "x.y.z", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user })), user);
    const page = await ctx.newPage(); page.setDefaultTimeout(12000);
    page.on("pageerror", (e) => { fail++; console.log("FAIL page error:", e.message); }); page.on("dialog", (d) => { console.log("     dialog:", d.message()); d.accept(); });
    const leads = async (p = page) => { await p.goto(SITE + "leads.html"); await p.waitForSelector('#filters [data-f="all"]'); await p.click('[data-f="all"]'); await p.waitForSelector(".lead"); };
    const opened = async (p = page) => { await p.waitForURL(/workspace\.html/); await p.waitForFunction(() => typeof current !== "undefined" && current && current.id && !autoBusy); return p.evaluate(() => ({ id: current.id, name: $("cName").value, title: $("cTitle").value, notes: $("cNotes").value, st: file.st, kinds: file.calcs.map((c) => [c.kind, c.shared !== false]), active: activeCalc().kind, price: state.price, payoff: state.payoff, tpl: state.closing && state.closing.template, sc: state.scenarios.map((x) => [x.name, x.type, x.downPct, x.term]), aff: (file.calcs.find((c) => c.kind === "aff") || {}).data, heloc: (file.calcs.find((c) => c.kind === "heloc") || {}).data })); };
    const make = async (name) => { await leads(); await page.click('[data-act="client"]'); await page.fill("[data-name]", name); await page.click('[data-act="newclient"]'); return opened(); };
    await leads();
    return { page, ctx, db, leads, opened, make };
  }
  const buy = { first_name: "", goal: "buy_first_home", first_time_buyer: 1, veteran: 0, price: 450000, down_payment: 45000, income_yearly: 120000, monthly_debts: 400, savings: 60000, debts_known: true, state: "CO", area: "Aurora", credit: "680_739", timeline: "this spring", situation: "SITUATIONWORD", good_to_know: ["PRIVATEWORD"], occupancy: "primary", property_type: "single_family" };

  // 1. A buyer with numbers
  let t = await run(buy); await t.page.screenshot({ path: path.join(OUT, "lead-1-button.png") });
  await t.page.click('[data-act="client"]'); ok(await t.page.inputValue("[data-name]") === "Robin", "their first name is filled in");
  await t.page.click('[data-act="newclient"]'); ok(/last name/.test(await t.page.innerText(".asc .err")) && !t.db.posts.length, "a first name alone asks for the last name");
  await t.page.fill("[data-name]", "Robin Sample"); ok(!(await t.page.innerText(".asc .err")), "typing clears the message"); await t.page.screenshot({ path: path.join(OUT, "lead-2-name.png") });
  await t.page.click('[data-act="newclient"]'); let o = await t.opened();
  ok(o.name === "Robin Sample" && o.price === 450000 && o.st === "CO" && o.sc.length === 2 && o.sc.every((x) => x[2] === 10) && /^Purchase Options/.test(o.title) && o.tpl, "price, state and down payment are in, with closing costs", o);
  ok(o.aff && o.aff.income === 120000 && o.aff.debts === 400 && o.aff.down === 45000 && JSON.stringify(o.kinds) === '[["compare",true],["aff",false]]' && o.active === "compare", "affordability is ready, hidden from their link", o);
  const post = JSON.stringify(t.db.posts), data = JSON.stringify(t.db.posts[0].data);
  ok(!/3035550199|robin@example|CHATWORD|SUMMARYWORD|PRIVATEWORD|SITUATIONWORD/.test(post) && !/spring|680/.test(data) && !("shared" in t.db.posts[0]), "no contact details, chat or life details copied; link starts off", post);
  ok(/Credit: 680 to 739/.test(o.notes) && /starting estimates/.test(o.notes), "notes for staff", o.notes); console.log(o.notes);
  await t.page.waitForTimeout(6500); await t.page.screenshot({ path: path.join(OUT, "lead-3-client.png") });
  ok(t.db.posts.length === 1 && t.db.files.length === 1 && t.db.lead.status === "contacted" && t.db.lead.profile.loan_client.id === o.id && t.db.lead.profile.price === 450000, "one client, and the lead remembers it");
  // 2. Again
  await t.leads(); ok(!(await t.page.$('[data-act="client"]')) && /In the workspace/.test(await t.page.innerText(".lead")), "afterwards the button opens their page"); await t.page.screenshot({ path: path.join(OUT, "lead-4-after.png") });
  await t.page.click(".actions a.go"); ok((await t.opened()).id === o.id && t.db.posts.length === 1, "same client, no second one");
  await t.page.goto(SITE + "workspace.html?lead=" + LEAD); ok((await t.opened()).id === o.id && t.db.posts.length === 1, "an old address opens the same client");
  t.db.files = []; ok((await t.make("Robin Sample")).name === "Robin Sample" && t.db.posts.length === 2, "if that client was deleted, it can be made again"); await t.ctx.close();

  // 3. Someone already here
  t = await run(buy, [{ id: uuid(5), client_name: "Robin & Lee Sample", client_code: "TMC-1005", title: "Mine" }, { id: uuid(6), client_name: "Other Person", client_code: "TMC-1006" }]);
  const was = JSON.stringify(t.db.files[0].data); await t.page.click('[data-act="client"]'); await t.page.fill("[data-name]", "Robin Sample");
  ok((await t.page.$$(".hit")).length === 1 && /Same name · TMC-1005/.test(await t.page.innerText(".hit")), "someone we already have is offered"); await t.page.screenshot({ path: path.join(OUT, "lead-5-known.png") });
  await t.page.click(".hit"); o = await t.opened(); ok(o.id === uuid(5) && !t.db.posts.length && t.db.lead.profile.loan_client.id === uuid(5) && JSON.stringify(t.db.files[0].data) === was, "their own file opens, unchanged"); await t.ctx.close();
  t = await run(buy, [{ id: uuid(5), client_name: "Robin Sample", client_code: "TMC-1005" }]); await t.make("Robin Sample"); ok(t.db.posts.length === 1 && !("client_code" in t.db.posts[0]), "a different person with the same name gets their own number"); await t.ctx.close();

  // 4. Two people at the same moment
  t = await run(buy, [], { beforeClaim: (db) => { db.files.push({ ...db.files[0], id: uuid(50), client_name: "Robin Sample" }); db.lead.profile = { ...db.lead.profile, loan_client: { id: uuid(50) } }; } });
  o = await t.make("Robin Sample"); ok(o.id === uuid(50) && t.db.files.length === 1 && t.db.gone.length === 1, "both pressed at once: one client", t.db.files.map((f) => f.id)); await t.ctx.close();

  // 5. Other kinds of leads
  const kind = async (p, o) => { const t = await run(p, [], o), r = await t.make("Robin Sample"); r.posts = t.db.posts; if (o && o.shot) { await t.page.waitForTimeout(600); await t.page.screenshot({ path: path.join(OUT, o.shot) }); } await t.page.waitForTimeout(5500); r.n = t.db.files.length; await t.ctx.close(); return r; };
  o = await kind({ goal: "buy_home", income_yearly: 90000, monthly_debts: 0, savings: 20000, state: "CO" }, { phone: true, shot: "lead-6-afford-phone.png" });
  ok(JSON.stringify(o.kinds) === '[["compare",true],["aff",false]]' && o.price >= 150000 && o.price < 500000 && o.price % 5000 === 0 && o.aff.income === 90000 && o.aff.down === 20000 && o.n === 1 && /Price: they didn't give one/.test(o.notes) && /monthly debts, so that part is a sample/.test(o.notes), "no price but income: a suggested price", o); console.log(o.price, o.notes);
  // Doctor loans: from the chat's tag, or only from their own words; never from what the assistant said
  const doc = (o) => o.sc.some((x) => x[1] === "pro" && x[2] === 0) && o.sc.some((x) => x[1] === "conv" || x[1] === "jumbo");
  o = await kind({ goal: "buy_home", income_yearly: 260000, monthly_debts: 1800, debts_known: true, state: "CO", product_tags: ["doctor"] }, { shot: "lead-7-doctor.png" });
  ok(doc(o) && o.sc.length === 3 && o.aff.program === "pro" && o.price > 500000 && o.price < 1500000 && /doctor loans/.test(o.notes), "doctor loan, no price: doctor beside regular, suggested price", o); console.log(o.price, o.sc, o.notes);
  o = await kind({ goal: "buy_home", price: 600000, down_payment: 60000, state: "CO" }, { lead: { conversation: "Assistant: Hi!\nBorrower: do you have physician home loans?" } });
  ok(doc(o) && o.sc.some((x) => x[1] === "pro" && x[2] === 10) && !/physician/.test(JSON.stringify(o.posts)), "doctor loan spotted in their words, words not copied", o);
  o = await kind({ goal: "buy_home", price: 600000, down_payment: 60000, state: "CO" }, { lead: { summary: "Has medical debt from a doctor visit.", conversation: "Assistant: We have doctor loans too.\nBorrower: no thanks" } });
  ok(!o.sc.some((x) => x[1] === "pro"), "not a doctor: no doctor loan", o.sc);
  o = await kind({ goal: "buy_home", price: 1500000, down_payment: 75000, state: "CO", product_tags: ["doctor"] }); ok(doc(o) && o.sc.some((x) => x[1] === "jumbo" && x[2] === 10), "big doctor loan sits beside a 10% down jumbo", o.sc);
  o = await kind({ goal: "buy_home", price: 400000, credit: "580_619", state: "CO" }); ok(o.sc.every((x) => x[1] === "fha") && o.sc.length === 2, "low credit: FHA choices", o.sc);
  o = await kind({ goal: "buy_home", price: 500000, state: "CO", product_tags: ["bank_stmt"] }); ok(o.sc[0][2] === 10 && o.sc[1][2] === 20 && /bank statement/.test(o.notes), "bank statement loan: 10% and 20% down, and a note", o);
  // The price range in their own words: the chat saves one number, often the top of the range
  const chat = (...l) => ({ lead: { conversation: l.join("\n") } }), ask = "Assistant: That helps. About what price range are you thinking?";
  o = await kind({ goal: "unknown", price: 900000, first_time_buyer: 1, state: "CO", credit: "680_739", product_tags: ["doctor"] }, { ...chat("Borrower: physician loans?", ask, "Borrower: $500k to $900K"), shot: "lead-10-range.png" });
  ok(o.price === 700000 && doc(o) && /they said \$500,000 to \$900,000, so we used the middle, \$700,000/.test(o.notes) && !/900,?000/.test(JSON.stringify(o.posts[0].data)), "range: the middle, range only in the notes", o); console.log(o.sc, o.notes);
  o = await kind({ goal: "buy_home", state: "CO", income_yearly: 300000 }, chat(ask, "Borrower: 450-550k")); ok(o.price === 500000, "range with no saved price beats the income guess", o.price);
  o = await kind({ goal: "buy_home", price: 610000, state: "CO" }, chat(ask, "Borrower: $500k to $750k")); ok(o.price === 610000 && /They also said/.test(o.notes), "an exact price inside the range stays", o);
  // Words only
  t = await run({ goal: "buy_home" }); await t.page.goto(SITE + "workspace.html"); await t.page.waitForTimeout(1200);
  const read = (...l) => t.page.evaluate((c) => JSON.stringify(leadPriceSaid({ conversation: c })), l.join("\n"));
  for (const [want, ...l] of [
    ['{"lo":600000,"hi":800000}', ask, "Borrower: 600 to 800"], ['{"lo":1200000,"hi":1500000}', ask, "Borrower: 1.2-1.5M"], ['{"lo":800000,"hi":1100000}', ask, "Borrower: 800-1.1M"],
    ['{"lo":500000,"hi":700000}', "Borrower: I make $250k to $300k, looking at homes between $500,000 and $700,000"], ['{"hi":300000}', "Borrower: Price range: under $300k."], ['{"lo":750000}', "Borrower: Price range: over $750k."],
    ['{"at":625000}', "Borrower: The house is $625,000 and it's in Denver"], ["null", "Assistant: About how much do you have saved?", "Borrower: $50k to $75k"], ["null", "Assistant: What is your household income?", "Borrower: $100k to $150k"],
    ["null", "Borrower: I have $60k to $80k in student loans"], ["null", ask, "Borrower: Not sure yet"], ["null", "Assistant: Homes around $500k to $600k are common.", "Borrower: ok"], ["null", "Assistant: What price range? And your credit score?", "Borrower: 680 to 739"],
    ['{"lo":400000,"hi":500000}', ask, "Borrower: $300k to $400k", "Borrower: actually our price range is $400k to $500k"] ]) { const got = await read(...l); ok(got === want, "price words: " + l[l.length - 1].slice(10), got); }
  ok(await t.page.evaluate(() => JSON.stringify(leadPriceSaid({ summary: "First-time buyer, income $200k. Price $500k-$700k, credit 680-739." }))) === '{"lo":500000,"hi":700000}', "the summary's range is a fallback"); await t.ctx.close();
  // "For [client]" shows only with a client; the Share box asks for the guesses to be checked
  t = await run({ goal: "buy_home", price: 600000, state: "CO", product_tags: ["doctor"] }); await t.page.goto(SITE + "workspace.html"); await t.page.waitForTimeout(1500);
  ok(!(await t.page.isVisible("#waMore")), "no client open: no For button"); await t.page.screenshot({ path: path.join(OUT, "lead-8-nobody.png") });
  await t.make("Robin Sample"); ok(/For Robin/.test(await t.page.innerText("#waMore")) && await t.page.isVisible("#waMore"), "client open: For Robin");
  await t.page.keyboard.press("Escape"); await t.page.click("#tbShare"); ok(await t.page.isVisible("#spGuess"), "sharing asks to check the guesses"); await t.page.screenshot({ path: path.join(OUT, "lead-9-share.png") });
  await t.page.click("#spGuessOk"); await t.page.waitForTimeout(6500); ok(!(await t.page.isVisible("#spGuess")) && /Starting guesses \(checked\)/.test(t.db.files[0].notes), "checked: warning gone, saved", t.db.files[0].notes);
  const mi = await t.page.evaluate(() => state.scenarios.map((x) => [x.type, analyze(x).mi || 0, x.rate])); ok(mi.every((x) => x[0] !== "pro" || !x[1]) && mi.some((x) => x[0] === "conv" && x[1] > 0), "doctor loan has no monthly MI", mi);
  await t.page.evaluate(() => applyPreset("doctor")); ok(await t.page.evaluate(() => state.scenarios.map((x) => x.type).join() === "pro,pro,conv" && [...$("preset").options].some((x) => x.value === "doctor")), "Doctor quick start"); await t.ctx.close();
  // Doctor loans in the typing box, with the AI's answers faked (it knows no doctor type: see DOC_HINT in workspace.html)
  t = await run({ goal: "buy_home" }); let sent = null, answer = null; await t.ctx.route("**/functions/v1/draft-reader", (q) => { if (q.request().method() === "OPTIONS") return q.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } }); sent = JSON.parse(q.request().postData()); q.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(answer) }); });
  await t.page.goto(SITE + "workspace.html"); await t.page.waitForTimeout(1500);
  const say = async (v, a) => { answer = a; sent = null; await t.page.fill("#quickIn", v); await t.page.click("#quickBtn"); await t.page.waitForTimeout(900); return t.page.evaluate(() => state.scenarios.map((x) => [x.type, x.downPct, analyze(x).mi || 0, x.name])); };
  const opt = (type, down_pct) => ({ type, term: 30, arm: 0, rate: null, points: null, down_pct, buydown: 0, seller_credit: null, second_amount: null, second_rate: null }), act = (op, index, type, down_pct) => ({ op, index, type, term: 0, arm: -1, rate: 0, points: -1, down_pct, buydown: -1, seller_credit: -1, value: 0, state: "", county: "", calc: "none", flag: false });
  o = await say("$700,000, CO, doctor loan vs conv 5% down", { kind: "draft", question: null, draft: { price: 700000, state: "CO", county: null, jumbo_all: true, facts: {}, assumptions: [], credit_reports: 1, options: [opt("jumbo", null), opt("conv", 5)] } });
  ok(/Workspace note/.test(sent.note) && o.length === 2 && o[0][0] === "pro" && o[0][1] === 0 && !o[0][2] && o[1][0] === "conv" && o[1][2] > 0, "typed note: doctor loan beside conventional", o);
  o = await say("add a physician loan 10% down", { kind: "chat", reply: "Added.", actions: [act("add_option", -1, "jumbo", 10)] }); ok(o.length === 3 && o[2][0] === "pro" && o[2][1] === 10 && !o[2][2] && sent.form.options[0].type === "doctor", "typed change: adds a doctor loan", o);
  o = await say("make A 5% down", { kind: "chat", reply: "Done.", actions: [act("update_option", 0, "keep", 5)] }); ok(o[0][0] === "pro" && o[0][1] === 5, "a later change keeps it a doctor loan", o);
  await t.page.evaluate(() => { newComparison(); asReset(); paneShow("list"); });
  o = await say("$1,500,000, CO, jumbo 10% down vs jumbo 20% down", { kind: "draft", question: null, draft: { price: 1500000, state: "CO", county: null, jumbo_all: true, facts: {}, assumptions: [], credit_reports: 1, options: [opt("jumbo", 10), opt("jumbo", 20)] } }); ok(o.every((x) => x[0] === "jumbo") && !/Workspace note/.test(sent.note), "jumbo notes are unchanged", o);
  await t.page.evaluate(() => { $("aiOn").checked = false; newComparison(); asReset(); paneShow("list"); }); o = await say("$700,000, CO, physician loan 0% down vs conv 5% down", {}); ok(sent === null && o[0][0] === "pro" && o[1][0] === "conv", "AI reader off: typed rules know doctor loans", o); await t.ctx.close();
  o = await kind({ goal: "heloc", home_value: 600000, current_balance: 300000, current_rate: 3.25, cash_out: 50000, state: "CO" });
  ok(/^Refinance Options/.test(o.title) && o.price === 600000 && o.payoff === 300000 && o.heloc && o.heloc.owed === 300000 && o.heloc.curRate === 3.25 && o.heloc.cash === 50000 && /refi/i.test(o.tpl), "equity: refinance plus HELOC vs cash-out", o);
  o = await kind({ goal: "refi_lower_payment", home_value: 500000 }); ok(o.price === 500000 && /guess at 80%/.test(o.notes) && /^Refinance/.test(o.title), "refinance without a balance says it's a guess", o);
  o = await kind({ goal: "va_purchase", veteran: 1, price: 500000, state: "CO" }); ok(o.sc.some((x) => x[1] === "va" && x[2] === 0), "VA buyer gets VA", o);
  o = await kind({ goal: "buy_home", price: 500000, down_payment: 125000 }); ok(o.sc.length === 2 && o.sc.every((x) => x[2] === 25) && o.sc[1][3] === 15, "25% down: 30 vs 15 years", o);
  o = await kind({ goal: "buy_home", price: 500000 }); ok(o.sc.length === 3 && /examples/.test(o.notes), "no down payment: common choices, and says so", o);
  o = await kind({ goal: "investment", price: 400000, occupancy: "investment" }); ok(o.sc.every((x) => x[1] === "conv" && x[2] === 25), "rental: 25% down conventional", o);
  o = await kind(null, { lead: { page_url: SITE + "workspace.html?tool=rvb" } }); ok(o.kinds.length === 1 && /only a sample/.test(o.notes) && /website calculator/.test(o.notes), "a lead with no numbers says the price is a sample", o);
  // 6. Loan Estimate requests keep their own page
  t = await run({ loan_check: { price: 1 } }); ok(!(await t.page.$('[data-act="client"]')) && /Price it/.test(await t.page.innerText(".lead")), "Loan Estimate requests still go through Price it"); await t.ctx.close();
  await browser.close(); console.log(fail ? `${fail} FAILED` : "all passed"); process.exit(fail ? 1 : 0);
})();
