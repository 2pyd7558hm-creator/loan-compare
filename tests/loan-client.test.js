// Run: node tests/loan-client.test.js   (free: no AI, no database; uses the pre-installed Playwright)
// "Open as a client" (David 2026-12-22): a priced Loan Estimate check becomes a client page (their other offer beside ours), or one
// more tab in a file they already have. Nothing already in a file changes, she picks when we may know them, no phone or email is copied.
// Needs supabase-js UMD at /tmp/sbjs/package/dist/umd/supabase.js (see tests/compare-homes.test.js).
const { chromium } = require("playwright"), fs = require("fs"), path = require("path"), LC = require("../loan-check.js");
const ROOT = path.join(__dirname, ".."), SBJS = "/tmp/sbjs/package/dist/umd/supabase.js", OUT = process.env.SHOTS_DIR || "/tmp", SITE = "https://compare.thatmortgagecouple.com/";
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json" };
let fail = 0; const ok = (c, m, x) => { if (!c) { fail++; console.log("FAIL", m, x === undefined ? "" : JSON.stringify(x).slice(0, 1200)); } else console.log("ok  ", m); };
const N = { q: { score: "740", live: "yes", home: "house", close: "ok" }, issued: "2026-12-10", loan: 450000, price: 500000, rate: 7.625, apr: 8.112, term: 30, fees: 6590, points: 4500, credits: 0, mi: 150, pi: 3185.08, type: "Conventional", purpose: "Purchase", state: "CO" }, A = { rate: 7.25, points: 0, fees: 1495, apr: 7.6, note: "", day: "2026-12-22" };

// ---- The numbers, without a browser ----
const T = (n, a) => LC.clientTab({ ...N, ...n }, { ...A, ...a }, "t"), S = (r) => r.tab.data.scenarios;
let r = T(); ok(S(r).length === 2 && S(r)[0].name === "Your other offer" && S(r)[0].points === 1 && S(r)[0].fees === 2090 && S(r)[0].downPct === 10 && S(r)[0].miUsd === 150 && S(r)[1].rate === 7.25 && S(r)[1].fees === 1495 && !r.say.length, "both options from the numbers we have", r);
r = T({ credits: 3000 }); ok(Math.abs(S(r)[0].points / 100 * 450000 + S(r)[0].fees - 3590) < 3, "lender credits come off their costs", S(r)[0]);
r = T({ type: "FHA", loan: 490937.5, price: 500000 }); ok(S(r)[0].type === "fha" && S(r)[0].downPct === 3.5, "FHA: the financed 1.75% isn't counted twice", S(r)[0]);
r = T({ purpose: "Refinance" }); ok(r.refi && /^Refinance Options/.test(r.title) && r.tab.needFees === "refi", "a refinance is set up as one");
ok(S(T({ odd: true })).length === 1 && S(T({ rate: null })).length === 1 && /only ours/.test(T({ rate: null }).say[0]) && /lender fees/.test(T({ fees: null }).say[0]), "gaps: says what's missing instead of guessing");
const HM = { total: 647, escrow: 562, tax: 333, ins: 229, other: 85, name: "HOA", worked: true, ask: false }, D = (h, n) => T({ home: h, ...n }).tab.data, mo = (d) => Math.round(d.taxes / 12 + d.insurance / 12 + d.hoa);
r = T({ home: HM }); ok(r.tab.data.taxes === 3996 && r.tab.data.insurance === 2748 && r.tab.data.hoa === 85 && Math.abs(r.tab.data.taxPct - 0.7992) < 1e-6 && /HOA of \$85 a month is worked out/.test(r.say.join()), "their form's taxes, insurance and HOA go in", r);
ok(mo(D({ ...HM, tax: null, ins: null })) === 647 && mo(D({ ...HM, other: null, ask: true, tax: null, ins: null })) === 647 && D({ ...HM, other: null, ask: true, tax: null, ins: null }).hoa === 0 && mo(D({ ...HM, other: null, ask: true, tax: null, ins: null }, { hoa: 85 })) === 647 && D({ ...HM, name: "Flood insurance" }).hoa === 0 && mo(D({ ...HM, name: "Flood insurance" })) === 647, "…always their total, and only an HOA is called one");
ok(LC.clientTab({ ...N, home: HM }, { call: "theirs" }, "t").tabs[1].data.other === 797, "…and in their own loan's tools");
ok(T({ price: null }) === null && T({ price: 300000 }) === null, "no page without a price that works");
const old = { price: 1, scenarios: [{ name: "Mine" }] }, v2 = { v: 2, active: "a", extra: 1, calcs: [{ id: "a", kind: "aff", data: { x: 1 } }] };
ok(JSON.stringify(LC.addTab(old, { id: "n" }, "o").calcs[0].data) === JSON.stringify(old) && JSON.stringify({ ...LC.addTab(v2, { id: "n" }, "o"), calcs: LC.addTab(v2, { id: "n" }, "o").calcs.slice(0, 1) }) === JSON.stringify(v2), "adding a tab leaves the rest of the file exactly as it was");
const C = ["Smith, Jane", "Bob Smith", "Pat & Sam Example", "Al Jones"].map((client_name) => ({ client_name })), who = (n, e, c) => LC.sameAs(n, e, c || C).map((h) => h.c.client_name + (h.same ? "!" : "")).join();
ok(who("John and Jane Smith") === "Smith, Jane!,Bob Smith" && who("Pat Q Example and Sam Example") === "Pat & Sam Example!" && who("Pat") === "" && who("Zed", "z@b.co", [{ client_name: "Q", client_email: "Z@b.co" }]) === "Q!", "who it might be: same name first, then last name", who("John and Jane Smith"));

// ---- Stephanie's page to the client page ----
(async () => {
  const browser = await chromium.launch(), user = { id: "00000000-0000-4000-8000-000000000001", email: "staff@example.com", aud: "authenticated", role: "authenticated" };
  const uuid = (k) => `aaaaaaaa-0000-4000-8000-00000000000${k}`;
  async function run(lead, files, answer) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }), page = await ctx.newPage(), db = { files: files.map((f) => ({ notes: null, client_email: null, archived: false, shared: false, updated_at: "2026-12-01T12:00:00Z", share_token: uuid(9), ...f })), leads: [{ id: uuid(7), created_at: "2026-12-22T18:00:00Z", phone: "3035550199", email: "pat@example.com", status: "new", ...lead }], posts: [], patches: [] };
    page.setDefaultTimeout(12000); page.on("pageerror", (e) => { fail++; console.log("FAIL page error:", e.message); });
    await page.route(SITE + "**", (q) => { const f = path.join(ROOT, new URL(q.request().url()).pathname); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return q.fulfill({ status: 404, body: "" }); q.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || "text/plain", body: fs.readFileSync(f) }); });
    await page.route("**/cdn.jsdelivr.net/npm/@supabase/**", (q) => q.fulfill({ status: 200, contentType: "application/javascript", body: fs.readFileSync(SBJS) }));
    await page.route(/fonts\.(googleapis|gstatic)\.com|challenges\.cloudflare\.com|pages\.dev/, (q) => q.abort());
    const J = (q, x) => q.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(x) });
    await page.route("**/rest/v1/**", (q) => J(q, [])); await page.route("**/functions/v1/**", (q) => J(q, {})); await page.route("**/auth/v1/**", (q) => J(q, user)); await page.route("**/rest/v1/rpc/is_staff", (q) => J(q, true));
    await page.route("**/rest/v1/web_leads**", (q) => { if (q.request().method() === "PATCH") Object.assign(db.leads[0], JSON.parse(q.request().postData())); J(q, db.leads); });
    await page.route("**/rest/v1/loan_check_answers**", (q) => J(q, [{ id: uuid(8), lead_id: uuid(7), numbers: lead.profile.loan_check, answer: { ...A, ...answer }, created_at: "2026-12-22T18:30:00Z", seen_at: null }]));
    await page.route("**/rest/v1/comparisons**", (q) => {
      const m = q.request().method(), u = new URL(q.request().url()), id = (u.searchParams.get("id") || "").replace("eq.", ""), one = /pgrst\.object/.test(q.request().headers().accept || ""), row = db.files.find((f) => f.id === id);
      if (m === "POST") { const b = JSON.parse(q.request().postData()), n = { id: uuid(5), client_code: "TMC-1099", notes: null, shared: false, archived: false, share_token: uuid(9), updated_at: "2026-12-22T19:00:00Z", ...b }; db.posts.push(b); db.files.push(n); return J(q, one ? n : [n]); }
      if (m === "PATCH") { const b = JSON.parse(q.request().postData()), at = u.searchParams.get("updated_at"); if (at && at !== "eq." + row.updated_at) return J(q, []); db.patches.push(b); Object.assign(row, JSON.parse(JSON.stringify(b)), { updated_at: new Date().toISOString() }); return J(q, one ? row : [row]); }
      return J(q, id ? one ? row : [row] : db.files);
    });
    await page.addInitScript((user) => localStorage.setItem("sb-qrtyewmkarwtphcoqlko-auth-token", JSON.stringify({ access_token: "x.y.z", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user })), user);
    await page.goto(SITE + "loan-checks.html"); await page.waitForSelector('[data-act="client"]');
    return { page, db, ctx, opened: async () => { await page.waitForURL(/workspace\.html/); await page.waitForFunction(() => typeof current !== "undefined" && current && current.id && file && file.calcs.some((c) => c.title === "Your other offer") && !file.calcs.some((c) => c.id === file.active && c.needFees) && document.querySelector("#optCards .oc")); return page.evaluate(() => ({ id: current.id, act: activeCalc().title, sc: state.scenarios.map((x) => [x.name, x.rate, x.points, x.fees, x.downPct]), items: state.closing.items.map((i) => i.name), tabs: file.calcs.map((c) => c.title), pay: analyzeAll().map((x) => Math.round(x.pi)), msg: document.getElementById("tabStatus").textContent, refi: isRefiFile() })); } };
  }
  const lead = (name, n) => ({ first_name: name, profile: { loan_check: { ...N, ...n } } });

  // 1. Someone new: one tap
  let t = await run(lead("Pat Example and Sam Example"), []); await t.page.screenshot({ path: path.join(OUT, "client-1-button.png"), fullPage: true }); await t.page.click('[data-act="client"]'); let o = await t.opened();
  ok(o.sc[0][0] === "Your other offer" && o.sc[1][1] === 7.25 && o.sc[0][3] === 2090 && o.sc[1][3] === 1495 && o.pay[0] === 3185, "one tap: their offer is A, ours is B, and the payment matches their form", o);
  ok(o.items.length > 5 && !o.items.some((i) => /underwrit|process/i.test(i)), "the rest of the closing costs are in, without a second set of lender fees", o.items);
  const p = t.db.posts[0]; ok(t.db.posts.length === 1 && p.client_name === "Pat Example and Sam Example" && /^Purchase Options/.test(p.title) && p.data.st === "CO" && !/3035550199|pat@example/.test(JSON.stringify(p)) && !("shared" in p), "phone and email aren't copied, and their link starts off", p);
  await t.page.waitForTimeout(6000); ok(t.db.files[0].data.calcs[0].data.closing.items.length > 5 && !t.db.files[0].data.calcs[0].needFees, "the finished page saves itself"); await t.page.screenshot({ path: path.join(OUT, "client-2-page.png") });
  await t.page.goto(SITE + "loan-checks.html"); await t.page.waitForSelector(".req"); ok(/Open their client page/.test(await t.page.innerText(".req")) && !(await t.page.$('[data-act="client"]')), "afterwards it links to the page, so no second copy"); await t.ctx.close();

  // 2. We know them, and their link is on: she picks the file, it gets one more tab, hidden until she says so
  const mine = { v: 2, active: "a", ph: "keep me", calcs: [{ id: "a", kind: "compare", title: "Loan comparison", shared: true, data: { price: 400000, taxes: 3200, insurance: 2200, hoa: 0, appreciation: 3, horizon: 7, taxPct: 0.8, insPct: 0.55, closing: { template: "Xpert Purchase", items: [{ name: "Appraisal Fee", amt: 850, pct: 0, by: "B", apr: false, prepaid: false }] }, scenarios: [{ name: "30 Yr Fixed", type: "conv", term: 30, rate: 7, points: 0, fees: 0, downPct: 20, mi: 0 }] } }] };
  const known = { id: uuid(1), client_name: "Pat & Sam Example", client_code: "TMC-1042", title: "Purchase Options", notes: "Her own note", shared: true, archived: true, data: mine };
  t = await run(lead("Pat Example and Sam Example"), [known, { id: uuid(2), client_name: "Al Jones", client_code: "TMC-1043", title: "Purchase Options", data: mine }]); await t.page.click('[data-act="client"]'); await t.page.waitForSelector(".hit");
  ok(/Do we already know them/.test(await t.page.innerText(".asc")) && /Same name · TMC-1042 · Archived/.test(await t.page.innerText(".hit")) && !t.db.posts.length && !t.db.patches.length, "a match is offered, and nothing is saved until she picks", await t.page.innerText(".asc")); await t.page.screenshot({ path: path.join(OUT, "client-3-known.png"), fullPage: true });
  await t.page.fill("[data-find]", "jones"); ok(/Al Jones/.test(await t.page.innerText(".found")), "she can find someone else");
  await t.page.click(".hit"); o = await t.opened(); const first = t.db.patches[0], keep = JSON.stringify(mine.calcs[0]);
  ok(o.id === uuid(1) && o.act === "Your other offer" && t.db.posts.length === 0 && Object.keys(first).join() === "data" && JSON.stringify(first.data.calcs[0]) === keep && first.data.ph === "keep me" && first.data.active === "a" && first.data.calcs[1].shared === false, "one more tab, hidden from their link; everything else exactly as it was", first);
  ok(/hidden from their link/.test(o.msg), "and it says so", o.msg); await t.page.waitForTimeout(6000); const f = t.db.files[0]; const was = mine.calcs[0].data, now = f.data.calcs[0].data; /* opening a file fills in blanks (as it always has); no value that was there may change */ ok(Object.keys(was).every((k) => JSON.stringify(was[k]) === JSON.stringify(now[k])) && f.data.calcs[0].shared && f.data.ph === "keep me" && f.data.calcs[1].shared === false && f.notes === "Her own note" && f.title === "Purchase Options" && f.client_name === "Pat & Sam Example", "still true after the workspace saves", f); await t.ctx.close();

  // 3. The file changed in the meantime: nothing is overwritten
  t = await run(lead("Pat Example"), [{ ...known, shared: false }]); await t.page.click('[data-act="client"]'); await t.page.waitForSelector(".hit"); await t.page.route("**/rest/v1/comparisons?*updated_at=eq*", (q) => q.fulfill({ status: 200, contentType: "application/json", body: "[]" })); await t.page.click(".hit"); await t.page.waitForFunction(() => /just changed that file/.test(document.body.innerText)); ok(!t.db.patches.length, "a file someone just changed isn't overwritten"); await t.ctx.close();
  // 4. A purchase for someone whose file is a refinance: its own page, same client number
  t = await run(lead("Pat Example"), [{ ...known, title: "Refinance Options: 30 Yr Fixed" }]); await t.page.click('[data-act="client"]'); await t.page.click(".hit"); o = await t.opened(); ok(!o.refi && t.db.posts[0].client_code === "TMC-1042" && t.db.posts[0].client_name === "Pat & Sam Example" && !t.db.patches.some((x) => x.data && x.data.calcs[0].id === "a"), "a purchase never lands in a refinance file", t.db.posts[0]); await t.ctx.close();
  // 5. No price and no last name: asks only that
  t = await run(lead("Pat", { price: undefined }), []); await t.page.click('[data-act="client"]'); await t.page.click('[data-act="newclient"]'); ok(/add the home price/.test(await t.page.innerText(".asc")), "asks for the price it needs"); await t.page.fill("[data-need=price]", "500,000"); await t.page.fill("[data-name]", "Pat Example"); await t.page.click('[data-act="newclient"]'); o = await t.opened(); ok(t.db.posts[0].client_name === "Pat Example" && o.pay[0] === 3185, "then makes the page"); await t.ctx.close();
  // 6. Refinance, new client
  t = await run(lead("Rae Example", { purpose: "Refinance" }), []); await t.page.click('[data-act="client"]'); o = await t.opened(); ok(o.refi && o.sc.length === 2, "a refinance opens as one", o); await t.ctx.close();
  // 7. Theirs is better: their loan alone, with tools, and it says whose offer it is. In a file with the link on, every new tab starts hidden
  t = await run(lead("Pat Example and Sam Example", { rate: 6.75, apr: 7.231 }), [], { call: "theirs", years: 7 }); await t.page.click('[data-act="client"]'); await t.page.waitForURL(/workspace\.html/); await t.page.waitForFunction(() => typeof current !== "undefined" && current && file && !activeCalc().needFees && document.querySelector("#optCards .oc")); const k = t.db.posts[0];
  ok(k.data.calcs.length === 3 && k.data.calcs[0].data.scenarios.length === 1 && !/With us|7\.25/.test(JSON.stringify(k)) && /couldn't beat it/.test(k.notes) && await t.page.isVisible("#theirsNote"), "their loan only, labeled as another lender's offer", k);
  await t.page.waitForTimeout(6000); const doc = JSON.parse(JSON.stringify(t.db.files[0])); ok(doc.data.calcs.every((c) => c.theirs) && doc.data.calcs[0].data.frefi.on, "…and stays that way after saving", doc.data.calcs.map((c) => [c.title, c.theirs]));
  await t.page.evaluate((d) => { document.body.classList.remove("staff"); document.body.classList.add("readonly"); setState(d); }, doc.data); ok(/made easier to use/.test(await t.page.innerText(".intro h1")) && await t.page.isVisible("#theirsNote"), "the client link says so too", await t.page.innerText(".intro")); await t.page.screenshot({ path: path.join(OUT, "client-4-theirs.png") });
  await t.page.evaluate((id) => { file.active = id; showCalc(); }, doc.data.calcs[1].id); ok(await t.page.isVisible("#theirsNote") && /122,5|122,6/.test(await t.page.innerText("#amHl")), "the extra payments tool uses their loan", await t.page.innerText("#amHl")); await t.ctx.close();
  t = await run(lead("Pat Example", { rate: 6.75 }), [known], { call: "theirs", years: 7 }); await t.page.click('[data-act="client"]'); await t.page.click(".hit"); await t.page.waitForURL(/workspace\.html/); const u = t.db.patches[0].data; ok(u.calcs.length === 4 && JSON.stringify(u.calcs[0]) === JSON.stringify(mine.calcs[0]) && u.calcs.slice(1).every((c) => c.shared === false), "added to a file: three hidden tabs, the rest untouched", u.calcs.map((c) => [c.title, c.shared])); await t.ctx.close();
  await browser.close(); console.log(fail ? fail + " FAILED" : "All passed"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log("FAIL", e.stack); process.exit(1); });
