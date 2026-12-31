// Run: node tests/reno.test.js   (free: no AI, no database; same needs as tests/compare-homes-web.test.js)
// Renovating? Keep your loan or replace it (calcs-site5.js). The numbers are worked out here a second way, month by month.
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, ".."), SITE = "https://compare.thatmortgagecouple.com/", SBJS = "/tmp/sbjs/package/dist/umd/supabase.js", OUT = process.env.SHOTS_DIR || "/tmp";
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".jpg": "image/jpeg" };
let fail = 0; const ok = (c, m, x) => { if (!c) { fail++; console.log("FAIL", m, x === undefined ? "" : JSON.stringify(x).slice(0, 1500)); } else console.log("ok  ", m); };
const near = (a, b, by) => Math.abs(a - b) <= by, money = (t) => +String(t).replace(/[^\d.]/g, "");
// Month by month: payment found by searching, not by formula
const walk = (b, rate, pay, months) => { let paid = 0; for (let m = 0; m < months && b > 0.005; m++) { b += b * rate / 1200; const p = Math.min(pay, b); b -= p; paid += p; } return { b, paid }; };
const payOf = (L, rate, months) => { let lo = 0, hi = L; for (let k = 0; k < 70; k++) { const p = (lo + hi) / 2; if (walk(L, rate, p, months).b > 0.01) lo = p; else hi = p; } return hi; };
const PANE = ".calc-pane:not([hidden]) ";

const only = process.argv[2]; // phone, computer or links; left out = all
(async () => {
  const browser = await chromium.launch();
  const open = async (vp, q) => {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: vp.width < 600, hasTouch: vp.width < 600 }), page = await ctx.newPage(); page.setDefaultTimeout(8000);
    page.on("pageerror", (e) => { fail++; console.log("FAIL page error:", e.message); });
    await page.route(/fonts\.(googleapis|gstatic)\.com|challenges\.cloudflare\.com/, (r) => r.abort());
    await page.route("**/cdn.jsdelivr.net/**", (r) => r.fulfill({ contentType: "application/javascript", body: fs.readFileSync(SBJS) }));
    await page.route("**/rest/v1/**", (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
    await page.route(SITE + "**", (r) => { const f = path.join(ROOT, new URL(r.request().url()).pathname); return fs.existsSync(f) ? r.fulfill({ contentType: TYPES[path.extname(f)] || "text/plain", body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: "" }); });
    await page.goto(SITE + "workspace.html?" + q + "&stay=1"); await page.waitForSelector(PANE); return page;
  };
  const results = (page) => page.evaluate(() => { const s = document.querySelector(".calc-pane:not([hidden])"), T = (e) => e.textContent.replace(/\s+/g, " ").trim(), vis = (e) => e.offsetParent !== null;
    return { h1: T(document.querySelector(".intro h1")), hl: [...s.querySelectorAll(".highlights .hl")].filter(vis).map((h) => ({ k: T(h.querySelector(".k")).replace(/i$/, ""), v: T(h.querySelector(".v")), s: T(h.querySelector(".s")) })),
      rows: [...s.querySelectorAll(".table-wrap tbody tr")].map((r) => [...r.cells].map(T)), ex: T(document.querySelector("#exSlot") || document.body), note: T(document.querySelector("#calcNote")),
      ask: [...s.querySelectorAll("[data-rateask]")].some(vis), wide: document.documentElement.scrollWidth - document.documentElement.clientWidth, bad: /NaN|undefined|Infinity|\$\{/.test(s.innerText), all: s.textContent, chips: [...s.querySelectorAll(".c-chip")].map((c) => c.dataset.q) }; });
  const see = async (page) => { await page.click(".c-see"); await page.waitForTimeout(500); return results(page); };
  const fill = async (page, o) => { for (const [k, v] of Object.entries(o)) await page.fill(PANE + `[data-k="${k}"]`, String(v)); };
  const shot = async (page, n) => { await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(400); await page.screenshot({ path: `${OUT}/${n}.png`, fullPage: true }); };
  const PHONE = { width: 390, height: 844 }, PC = { width: 1100, height: 1000 };

  // The line pays the set-up costs (1.5% + $1,700) and still leaves the project and its 15% cushion
  const need = 115000, L = (need + 1700) / 0.985;
  const heloc = (B, yrs, rate) => { let bal = L - need, paid = 0; const ios = []; for (let m = 1; m <= B; m++) { bal += need / B; const i = bal * rate / 1200; ios.push(i); paid += i; } const p = payOf(bal, rate, yrs * 12 - B); return { ios, after: p, paid: paid + p * (yrs * 12 - B) }; };
  const comma = (v) => "$" + Math.round(v).toLocaleString("en-US");

  // Keep or replace, like for like: whatever keeping costs in a month also goes toward the new loan when that's more than its payment
  const compare = (cur, left, hr, co, B, yrs) => {
    const h = heloc(B, yrs, hr), mp = payOf(300000, cur, left * 12), cp = payOf(300000 + need + 4600, co, 360); let a = 300000, c = 300000 + need + 4600, pa = 0, pc = 0;
    for (let m = 1; m <= yrs * 12; m++) { a *= 1 + cur / 1200; const p = Math.min(mp, a); a -= p; const k = p + (m <= B ? h.ios[m - 1] : h.after); pa += k; c *= 1 + co / 1200; const q = Math.min(c, Math.max(cp, k)); c -= q; pc += q; }
    return pc + c - pa - a;
  };
  const steps = (page) => page.evaluate(() => [...document.querySelectorAll(".rn-time li")].map((l) => ({ t: l.querySelector(".rn-t").textContent, a: l.querySelector(".rn-a").textContent, s: l.querySelector(".rn-s").textContent, over: [...l.querySelectorAll("i")].reduce((n, e) => n + parseFloat(e.style.width), 0) })));

  for (const [vp, w] of [[PHONE, "phone"], [PC, "computer"]]) {
    if (only && only !== w) continue;
    const page = await open(vp, "tool=reno"); let r = await results(page);
    ok(!r.hl.length && r.h1 === "Renovating? Keep your loan or replace it", `${w}: starts with questions only`, r.h1);
    ok((await page.$$eval("#renoSec .c-group", (e) => e.map((x) => x.textContent))).length === 3, `${w}: the boxes come in three groups`);
    ok((await page.$$eval("#renoSec .c-opt-h", (e) => e.map((x) => x.textContent.slice(0, 6)))).join() === "AHELOC,BFixed,CCash-" && (await page.$$eval('#renoSec .c-opt [data-k]', (e) => e.map((x) => x.dataset.k))).join() === "helocRate,fixRate,coRate", `${w}: the three choices are A, B and C`); await shot(page, `${w}-reno-0-start`);
    await fill(page, { value: 600000, owed: 300000, curRate: 2, yrsLeft: 25, project: 100000 });
    r = await see(page); ok(!r.ask && /our estimate, not a quote/.test(r.all) && (await page.inputValue('[data-k="coRate"]')) === "", `${w}: skipped rates use our estimates, labeled, and the boxes stay blank`);
    ok(r.hl.length === 3 && /Estimated HELOC rate 8\.5%/.test(r.ex) && /Estimated cash-out rate/.test(r.ex) && r.rows[0].length === 3, `${w}: estimates fill the HELOC and the new loan; no made-up fixed rate`, [r.hl, r.rows[0]]);
    ok(!(await page.$('[data-est="fixRate"]')), `${w}: no Estimate button on the fixed rate`);
    const co = +(await page.getAttribute('[data-k="coRate"]', "placeholder")).replace("Est. ", ""), h = heloc(6, 10, 8.5), f = payOf(L, 8.5, 120), mp = payOf(300000, 2, 300), cp = payOf(300000 + need + 4600, co, 360);
    const saved = (t) => money(t.match(/costs about (\$[\d,]+) less/)[1]);
    ok(r.hl[0].v === "Keep your 2% loan" && near(saved(r.hl[0].s), compare(2, 25, 8.5, co, 6, 10), 75) && /keeping it costs/.test(r.hl[0].s) && !/same amount/.test(r.hl[0].s) && /You have the equity/.test(r.hl[0].s), `${w}: at 2%, keep it`, [r.hl[0], compare(2, 25, 8.5, co, 6, 10)]);
    ok(/an estimated \$4,600 in closing costs \(actual costs vary\)/.test(r.hl[2].s), `${w}: says the closing costs are our estimate`, r.hl[2]);
    const flip = +r.hl[0].s.match(/were about ([\d.]+)% or more/)[1]; ok(compare(flip, 25, 8.5, co, 6, 10) < 0 && compare(flip - 0.125, 25, 8.5, co, 6, 10) >= 0, `${w}: replacing starts to win at ${flip}%`);
    const st = await steps(page);
    ok(st.length === 4 && near(money(st[0].a), mp, 1) && st[1].a === `${comma(mp + h.ios[0])} to ${comma(mp + h.ios[5])}/mo` && near(money(st[2].a), mp + h.after, 1) && near(money(st[3].a), mp, 1) && st.every((x) => x.over <= 100.1), `${w}: the payment timeline includes the mortgage`, st);
    ok(near(money(r.hl[1].v), mp + h.after, 1) && near(money(r.hl[2].v), cp, 1), `${w}: total payments side by side`, r.hl);
    ok(!(await page.isVisible("#rnStage")), `${w}: the tables start folded`); await shot(page, `${w}-reno-1-no-fixed-rate`);
    await fill(page, { fixRate: 8.5 }); r = await results(page);
    ok(r.hl.length === 4 && near(money(r.hl[2].v), mp + f, 1) && /APR (8\.[5-9]|9\.)/.test(r.hl[2].s) && /fixed 8\.5% you entered/.test(r.ex), `${w}: fixed-rate second joins in, never as our estimate`, [r.hl[2], mp + f]);
    ok(r.hl.slice(1).map((h) => h.k[0]).join("") === "ABC" && /cash-out refinance/.test(r.hl[3].k), `${w}: the answers carry the same letters`, r.hl.map((h) => h.k));
    { // Taxes and insurance (optional, David 2026-12-31): the same amount joins every payment; the answer doesn't move
      const b4 = r, s0 = await steps(page); await fill(page, { taxes: 3600, insurance: 2400 }); r = await results(page); const s1 = await steps(page);
      ok(r.hl[0].v === b4.hl[0].v && r.hl[0].s === b4.hl[0].s && r.hl.slice(1).every((h, i) => near(money(h.v), money(b4.hl[i + 1].v) + 500, 1) && /with taxes and insurance/.test(h.s)), `${w}: taxes and insurance add $500 to every choice`, r.hl);
      ok(s1.every((x, i) => near(money(x.a.split(" to ")[0]), money(s0[i].a.split(" to ")[0]) + 500, 1) && x.over <= 100.1) && /\$500 taxes and insurance/.test(s1[0].s) && r.wide <= 0 && !r.bad, `${w}: and to every step of the timeline`, s1);
      await shot(page, `${w}-reno-7-taxes`); await fill(page, { insurance: "" }); r = await results(page); ok(near(money(r.hl[1].v), money(b4.hl[1].v) + 300, 1) && /with property taxes/.test(r.hl[1].s) && /Insurance is extra/.test(r.all), `${w}: one without the other works, and says what's extra`, r.hl[1]);
      await fill(page, { taxes: "" }); r = await results(page); ok(r.hl[1].v === b4.hl[1].v && /Taxes and insurance are extra/.test(r.all), `${w}: blank again: principal and interest only`);
    }
    { // "Not what you pay? Type it in", in the Today step (David 2026-12-31)
      const b4 = r, P = "#rnHl ", today = async () => (await steps(page))[0], use = async (v, all = true) => { await page.click(P + '[data-pay="open"]'); await page.fill("#rnPayIn", String(v)); await page.setChecked("#rnPayAll", all); await page.click(P + '[data-pay="save"]'); r = await results(page); };
      await use(1800); let t = await today(), ti = 1800 - mp;
      ok(t.a === "$1,800/mo" && /assumed/.test(t.s) && near(money(t.s.match(/\+ (\$[\d,]+)/)[1]), ti, 1) && r.hl.slice(1).every((h, i) => near(money(h.v), money(b4.hl[i + 1].v) + ti, 1)) && r.hl[0].s === b4.hl[0].s, `${w}: $1,800 today: the rest is assumed taxes and insurance, in every choice`, [t, r.hl]);
      ok(/assumed from the \$1,800\.00 payment/.test(r.ex) && r.wide <= 0 && !r.bad, `${w}: and the fine print says it's assumed`); await shot(page, `${w}-reno-8-my-payment`);
      await use(900); t = await today(); ok(near(money(t.a), mp, 1) && /doesn't fit this loan/.test(r.all) && r.hl[1].v === b4.hl[1].v, `${w}: less than the loan's payment: says so, changes nothing`, t); await shot(page, `${w}-reno-9-payment-off`);
      await use(1500, false); ok(/doesn't fit this loan/.test(r.all), `${w}: loan only, higher than it works out to`); const y = +(await page.innerText(P + '[data-pay="fit"]')).match(/[\d.]+/)[0];
      ok(near(payOf(300000, 2, y * 12), 1500, 8), `${w}: offers the years left that fit (${y})`); await page.click(P + '[data-pay="fit"]'); r = await results(page); ok(+(await page.inputValue('[data-k="yrsLeft"]')) === y && near(money((await today()).a), 1500, 8) && /matches the \$1,500/.test(r.all), `${w}: one tap uses them`, await today());
      await fill(page, { yrsLeft: 25, taxes: 3600, insurance: 2400 }); await use(1800); ok((await today()).a === "$1,800/mo", `${w}: close to the taxes they typed: shows what they pay`); await use(3000); ok(near(money((await today()).a), mp + 500, 1) && /doesn't fit/.test(r.all), `${w}: far off the taxes they typed: keeps theirs`, await today());
      await page.click(P + '[data-pay="undo"]'); await fill(page, { taxes: "", insurance: "" }); r = await results(page); ok(r.hl[1].v === b4.hl[1].v && !(await page.isVisible(P + '[data-pay="undo"]')), `${w}: undo puts it back`);
    }
    await page.click(".rn-more summary"); await page.waitForTimeout(300); r = await results(page);
    const pay = r.rows.filter((x) => /^\d+ years$/.test(x[0])), mo = r.rows.filter((x) => /^Month/.test(x[0]));
    ok(pay.length === 4 && [5, 10, 15, 20].every((y, i) => { const z = heloc(6, y, 8.5), p = payOf(L, 8.5, y * 12); return near(money(pay[i][1]), z.after, 1) && near(money(pay[i][2]), z.paid - need, 3) && near(money(pay[i][3]), p, 1) && near(money(pay[i][4]), p * y * 12 - need, 3); }), `${w}: pay-off table`, pay);
    ok(mo.length === 4 && [1, 2, 4, 6].every((m, i) => mo[i][0] === `Month ${m}` && near(money(mo[i][2]), h.ios[m - 1], 1)), `${w}: month by month`, mo);
    const text = [r.h1, r.note, r.ex, r.all].join(" ");
    ok(!/often (higher|lower)|usually not required|(?<![\d.])95%/i.test(text) && /aren't available in all states/.test(text) && !r.bad && r.wide <= 0, `${w}: wording rules; fits the screen with the tables open`, [r.wide, r.bad]);
    await shot(page, `${w}-reno-2-results`);
    await fill(page, { curRate: 5 }); r = await results(page); { const c = compare(5, 25, 8.5, co, 6, 10); ok(c > 0 && /^Keep your 5%/.test(r.hl[0].v) && /even if you paid the same amount/.test(r.hl[0].s) && near(saved(r.hl[0].s), c, 75), `${w}: at 5%`, [r.hl[0], c]); } await shot(page, `${w}-reno-5-five-percent`);
    await fill(page, { curRate: 9 }); r = await results(page); { const c = compare(9, 25, 8.5, co, 6, 10); ok(c < 0 && /^Replace it/.test(r.hl[0].v) && /replacing it costs/.test(r.hl[0].s) && /if you keep paying the same amount/.test(r.hl[0].s) && near(saved(r.hl[0].s), -c, 75) && /Keeping would cost less if/.test(r.hl[0].s), `${w}: at 9%, replace it`, [r.hl[0], c]); } await shot(page, `${w}-reno-6-replace`);
    await fill(page, { curRate: flip }); r = await results(page); ok(r.hl[0].v === "It's close", `${w}: near the tipping point it says it's close`, r.hl[0]);
    await fill(page, { curRate: 9, value: 500000 }); r = await results(page); ok(/^Keep/.test(r.hl[0].v) && /^Replacing it probably isn't an option.*84% of your home's value/.test(r.hl[0].s) && /Probably not available/.test(r.all), `${w}: never says replace when the new loan wouldn't fit`, r.hl[0]);
    await fill(page, { curRate: 2, value: 600000, yrsLeft: 6 }); r = await results(page); { const s6 = await steps(page); ok(s6.length === 5 && /Years 6 to 10/.test(s6[3].t) && near(money(s6[3].a), h.after, 1) && s6[4].a === "$0/mo", `${w}: a mortgage that ends first`, s6); }
    await fill(page, { yrsLeft: 1 }); await page.click('[data-seg="build"] [data-v="12"]'); r = await results(page); { const s1 = await steps(page); ok(s1.length === 4 && near(money(s1[2].a), heloc(12, 10, 8.5).after, 1) && !r.bad, `${w}: a mortgage that ends during the work`, s1); }
    await fill(page, { yrsLeft: 25 }); await page.click('[data-seg="years"] [data-v="5"]'); { const s5 = await steps(page); ok(near(money(s5[2].a), mp + heloc(12, 5, 8.5).after, 1), `${w}: 12-month build, paid off in 5 years`, s5); }
    await fill(page, { value: 420000 }); r = await results(page); ok(/short on equity/.test(r.hl[0].v) && near(money(r.hl[0].v), L - 78000, 51) && /after the work/.test(r.hl[0].s) && /project of about/.test(r.hl[0].s), `${w}: says when today's equity isn't enough`, r.hl[0]);
    await shot(page, `${w}-reno-3-short`);
    await fill(page, { value: 250000 }); r = await results(page); ok(!r.bad && !/[-−]\$|\$[-−]/.test(r.hl[0].s), `${w}: owing more than it's worth`, r.hl[0]);
    await fill(page, { value: 600000, coRate: 7 }); r = await results(page); ok(/Fixed 7%/.test(r.hl[3].s) && /The HELOC rate here is our estimate/.test(r.all), `${w}: a typed rate is used, the skipped one is estimated`, r.hl[3]);
    await fill(page, { project: "" }); r = await results(page); ok(!r.hl.length && !r.ask && !(await page.isVisible(".rn-more")) && /add the project cost\./.test(await page.innerText("#renoSec [data-must]")), `${w}: it won't run without the project cost, and says so`);
    await fill(page, { project: 100000 });
    await page.click(".c-more"); await page.waitForTimeout(300); await shot(page, `${w}-reno-4-details`); r = await results(page); ok(r.wide <= 0 && !r.bad, `${w}: the detailed view fits`); await page.context().close();
  }
  if (only && only !== "links") { await browser.close(); console.log(fail ? fail + " FAILED" : "all passed"); process.exit(fail ? 1 : 0); }
  let page = await open(PHONE, "tool=reno&value=600,000&balance=300000&currate=2&yearsleft=25&project=100000"), r = await results(page); ok(!r.ask, "a link with their numbers never asks for a rate");
  ok(r.hl.length === 3 && r.chips.length === 3 && r.chips.every((q) => q.length <= 200), "and it opens on the answer", r.chips);
  console.log("tipping point by years left:", await page.evaluate(() => [29, 25, 15, 8].map((y) => [y, renoFlip({ ...file.calcs[0].data, yrsLeft: y })].join(": ")).join(", ")));
  const link = await page.evaluate(() => calcLink()); await page.context().close(); page = await open(PHONE, link.split("?")[1]); ok((await results(page)).hl[1].v === r.hl[1].v, "a copied link brings the same numbers back", link); await page.context().close();
  page = await open(PC, "tool=all&site=new"); ok(await page.evaluate(() => file.calcs.some((c) => c.kind === "reno" && c.title === "Renovating?") && STAFF_KINDS.includes("reno")), "on the all-calculators page, and in the staff menu"); await page.context().close();
  await browser.close(); console.log(fail ? fail + " FAILED" : "all passed"); process.exit(fail ? 1 : 0);
})();
