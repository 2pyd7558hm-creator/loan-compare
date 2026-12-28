// Run: node tests/site-four.test.js   (free: no AI, no database; same needs as tests/compare-homes-web.test.js)
// The four website calculators added Dec 27, 2026: military housing allowance, buying power, future refinance, reinvest the difference.
// The numbers are worked out here a second way (month by month, or by searching), so the formulas aren't checked against themselves.
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, ".."), SITE = "https://compare.thatmortgagecouple.com/", SBJS = "/tmp/sbjs/package/dist/umd/supabase.js", OUT = process.env.SHOTS_DIR || "/tmp";
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".jpg": "image/jpeg" };
let fail = 0; const ok = (c, m, x) => { if (!c) { fail++; console.log("FAIL", m, x === undefined ? "" : JSON.stringify(x).slice(0, 1500)); } else console.log("ok  ", m); };
const near = (a, b, by) => Math.abs(a - b) <= by, money = (t) => +String(t).replace(/[^\d.]/g, "");
// Month by month: payment found by searching, not by formula
const walk = (b, rate, pay, months) => { let paid = 0; for (let m = 0; m < months && b > 0.005; m++) { b += b * rate / 1200; const p = Math.min(pay, b); b -= p; paid += p; } return { b, paid }; };
const payOf = (L, rate, months) => { let lo = 0, hi = L; for (let k = 0; k < 70; k++) { const p = (lo + hi) / 2; walk(L, rate, p, months).b > 0.01 ? lo = p : hi = p; } return hi; };

const only = process.argv[2]; // phone, computer or links; left out = all
(async () => {
  const browser = await chromium.launch();
  const open = async (vp, q) => {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: vp.width < 600, hasTouch: vp.width < 600 }), page = await ctx.newPage(); page.setDefaultTimeout(8000);
    page.on("pageerror", (e) => { fail++; console.log("FAIL page error:", e.message); });
    await page.route(/fonts\.(googleapis|gstatic)\.com|challenges\.cloudflare\.com/, (r) => r.abort());
    await page.route("**/cdn.jsdelivr.net/**", (r) => r.fulfill({ contentType: "application/javascript", body: fs.readFileSync(SBJS) }));
    await page.route("**/rest/v1/**", (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
    await page.route(SITE + "**", (r) => { const f = path.join(ROOT, new URL(r.request().url()).pathname); fs.existsSync(f) ? r.fulfill({ contentType: TYPES[path.extname(f)] || "text/plain", body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: "" }); });
    await page.goto(SITE + "workspace.html?" + q + "&stay=1"); await page.waitForSelector(".calc-pane:not([hidden])"); return page;
  };
  const results = (page) => page.evaluate(() => { const s = document.querySelector(".calc-pane:not([hidden])"), T = (e) => e.textContent.replace(/\s+/g, " ").trim(), vis = (e) => e.offsetParent !== null;
    return { h1: T(document.querySelector(".intro h1")), hl: [...s.querySelectorAll(".highlights .hl")].filter(vis).map((h) => ({ k: T(h.querySelector(".k")).replace(/i$/, ""), v: T(h.querySelector(".v")), s: T(h.querySelector(".s")) })),
      rows: [...s.querySelectorAll(".table-wrap tbody tr")].map((r) => [...r.cells].map(T)), head: [...s.querySelectorAll(".table-wrap thead th")].map(T), ex: T(document.querySelector("#exSlot") || document.body), note: T(document.querySelector("#calcNote")),
      ask: [...s.querySelectorAll("[data-rateask]")].some(vis), wide: document.documentElement.scrollWidth - document.documentElement.clientWidth, bad: /NaN|undefined|Infinity|\$\{/.test(s.innerText), chips: [...s.querySelectorAll(".c-chip")].map((c) => c.dataset.q) }; });
  const see = async (page) => { await page.click(".c-see"); await page.waitForTimeout(500); return results(page); };
  const PHONE = { width: 390, height: 844 }, PC = { width: 1100, height: 1000 };
  const shot = async (page, n) => { await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(400); await page.screenshot({ path: `${OUT}/${n}.png`, fullPage: true }); };

  for (const [vp, w] of [[PHONE, "phone"], [PC, "computer"]]) {
    if (only && only !== w) continue;
    // ---- Military housing allowance ----
    let page = await open(vp, "tool=bah"), r = await results(page);
    ok(!r.hl.length && /housing allowance cover/.test(r.h1), `${w} bah: starts with questions only`, r.h1);
    await page.fill('.calc-pane:not([hidden]) [data-k="bah"]', "2700"); r = await see(page); ok(r.ask && !r.hl.length, `${w} bah: asks for a rate, or offers an estimate`);
    await page.click(".est-all"); r = await results(page); ok(r.hl.length === 4 && /Freddie Mac/.test(r.ex) && /Estimated APR/.test(r.ex), `${w} bah: the estimate fills in, with its APR`, r.ex);
    await page.fill('.calc-pane:not([hidden]) [data-k="rate"]', "6.5"); r = await results(page);
    { const P = money(r.hl[0].v), L = P * 1.0215, pi = payOf(L, 6.5, 360), tot = pi + P * 0.0135 / 12, up = (P + 1000) * 1.0215, V = P * 1.03 ** 3;
      ok(tot <= 2700 && payOf(up, 6.5, 360) + (P + 1000) * 0.0135 / 12 > 2700, `${w} bah: ${P} is the most $2,700 covers`, tot);
      ok(near(money(r.hl[2].v), V * 0.94 - walk(L, 6.5, pi, 36).b, 2), `${w} bah: money left after selling in 3 years`, r.hl[2]);
      ok(near(money(r.hl[1].v), 4800 + P * 0.0055 + P * 0.0135 / 4, 2), `${w} bah: cash still needed`, r.hl[1]);
      ok(near(money(r.rows.at(-1)[1]), tot, 0.05), `${w} bah: the table adds up`); }
    ok(/not affiliated with/.test(r.ex) && /not affiliated with/.test(r.note) && !r.bad && r.wide <= 0, `${w} bah: says we're not the VA or the military; fits the screen`, [r.wide, r.bad]);
    await shot(page, `${w}-1-military`);
    await page.click('[data-seg="yrs"] [data-v="2"]'); r = await results(page); ok(/short|\$/.test(r.hl[2].v), `${w} bah: 2 years: ${r.hl[2].v}`);
    await page.click(".c-more"); await page.fill('.calc-pane:not([hidden]) [data-k="appr"]', "-3"); r = await results(page); ok(/short/.test(r.hl[2].v) && /owe more/.test(r.hl[2].s), `${w} bah: falling values say so plainly`, r.hl[2]);
    await page.click('button.info[aria-label*="BAH"]'); const [pop] = await Promise.all([page.context().waitForEvent("page"), page.click('.help a[href*="travel.dod.mil"]')]); ok(!!pop, `${w} bah: the rate lookup link opens`); await page.context().close();

    // ---- Buying power ----
    page = await open(vp, "tool=power"); await page.fill('.calc-pane:not([hidden]) [data-k="price"]', "500000"); await page.fill('.calc-pane:not([hidden]) [data-k="downPct"]', "10"); await page.fill('.calc-pane:not([hidden]) [data-k="rate"]', "6.5"); r = await see(page);
    { const tot = (P, rate) => payOf(P - 50000, rate, 360) + P * 0.0135 / 12, budget = tot(500000, 6.5), buys = (rate) => { let lo = 50000, hi = 2e6; for (let k = 0; k < 45; k++) { const m = (lo + hi) / 2; tot(m, rate) < budget ? lo = m : hi = m; } return lo; };
      const up = buys(7), dn = buys(6); ok(near(money(r.hl[1].v), 500000 - up, 501) && near(money(r.hl[2].v), dn - 500000, 501), `${w} power: half a point up or down`, [r.hl, up, dn]);
      ok(near(money(r.hl[0].v), (dn - up) / 2, 501), `${w} power: the answer`); const row = r.rows.find((x) => /^5\.75%/.test(x[0])); ok(row && near(money(row[3]), buys(5.75), 501) && near(money(row[1]), tot(500000, 5.75), 1), `${w} power: a table row`, row); }
    ok(r.rows.length === 7 && r.rows.every((x) => /APR/.test(x[0])) && /mortgage insurance/.test(r.ex) && !r.bad && r.wide <= 0, `${w} power: an APR beside every rate; mortgage insurance mentioned under 20% down`, r.rows);
    await shot(page, `${w}-2-buying-power`); await page.fill('.calc-pane:not([hidden]) [data-k="downPct"]', "50,000"); const r2 = await results(page); ok(r2.hl[0].v === r.hl[0].v, `${w} power: $50,000 and 10% give the same answer`, r2.hl[0]); await page.context().close();

    // ---- Future refinance ----
    page = await open(vp, "tool=refi"); await page.fill('.calc-pane:not([hidden]) [data-k="bal"]', "400000"); await page.fill('.calc-pane:not([hidden]) [data-k="curRate"]', "7.25"); await page.fill('.calc-pane:not([hidden]) [data-k="yrsLeft"]', "28"); r = await see(page);
    const oldPay = payOf(400000, 7.25, 336), ahead = (rate, m, at = 0, roll = true, term = 360) => { const o = walk(400000, 7.25, oldPay, at).b, L = o + (roll ? 4000 : 0), p = payOf(L, rate, term), a = walk(o, 7.25, oldPay, m), b = walk(L, rate, p, m); return a.paid + a.b - (b.paid + b.b + (roll ? 0 : 4000)); };
    const worth = (at) => { for (let x = 7.125; x > 2; x -= 0.125) if (ahead(x, 60, at) >= 0) return x; };
    ok(near(money(r.hl[0].v), worth(0), 0.0001), `${w} refi: worth it at ${r.hl[0].v}`, worth(0)); ok(ahead(money(r.hl[0].v) + 0.125, 60) < 0, `${w} refi: and not an eighth higher`);
    ok(near(money(r.hl[1].v), oldPay - payOf(404000, 6.25, 360), 1), `${w} refi: monthly change at 1% lower`, r.hl[1]);
    { let be = 1; while (ahead(6.25, be) < 0) be++; ok(r.hl[2].v.toLowerCase().includes(String(be)), `${w} refi: costs earned back in ${be} months`, r.hl[2]); ok(near(money(r.hl[2].s.replace(/^Keep it 5 years/, "")), ahead(6.25, 60), 2), `${w} refi: ahead after 5 years`, r.hl[2].s); }
    { const o = oldPay * 336 - 400000, n = payOf(404000, 6.25, 360) * 360 - 400000; ok(near(money(r.hl[3].v), Math.abs(n - o), 40) && /less|more/.test(r.hl[3].v) && /more/.test(r.hl[3].v) === n > o, `${w} refi: interest to the end`, [r.hl[3], n - o]); }
    const all = [r.h1, r.note, r.ex, ...r.hl.map((h) => h.k + h.v + h.s), await page.innerText(".intro p")].join(" "); ok(!/rates (will|are going to|should|tend to) (fall|drop|come down)|when rates (fall|drop)/i.test(all) && /not (offers and not )?a forecast/.test(all), `${w} refi: never says rates will fall`);
    ok(r.rows.length === 5 && r.rows.every((x) => /APR/.test(x[0])) && !r.bad && r.wide <= 0, `${w} refi: an APR beside every rate; fits the screen`, r.rows); await shot(page, `${w}-3-future-refinance`);
    await page.click('[data-seg="when"] [data-v="3"]'); r = await results(page); ok(near(money(r.hl[0].v), worth(36), 0.0001), `${w} refi: in 3 years, ${r.hl[0].v}`, worth(36));
    await page.fill('.calc-pane:not([hidden]) [data-k="bal"]', "20000"); r = await results(page); ok(/Hard to say yes/.test(r.hl[0].v) || money(r.hl[0].v) < 5, `${w} refi: a small balance isn't talked into it`, r.hl[0]);
    await page.fill('.calc-pane:not([hidden]) [data-k="bal"]', "400000"); await page.fill('.calc-pane:not([hidden]) [data-k="yrsLeft"]', "3"); r = await results(page); ok(/Not a fit/.test(r.hl[0].v) && !r.bad, `${w} refi: nothing left to refinance`, r.hl[0]);
    await page.context().close();

    // ---- Reinvest the difference ----
    page = await open(vp, "tool=reinvest"); await page.fill('.calc-pane:not([hidden]) [data-k="monthly"]', "250"); r = await see(page);
    { const g = (mo, y, n) => { let b = 0; for (let m = 0; m < n * 12; m++) b = b * (1 + y / 1200) + mo; return b; }; ok(near(money(r.hl[0].v), g(250, 6, 10), 1) && near(money(r.hl[1].v), g(250, 2, 10), 1), `${w} reinvest: 10 years`, r.hl); ok(near(money(r.rows.at(-1)[3]), g(250, 6, 30), 1), `${w} reinvest: 30 years`); }
    ok(/not investment advice/.test(r.note) && /Not guaranteed/.test(r.hl[0].s) && !r.bad && r.wide <= 0, `${w} reinvest: says it's not advice or a promise`); await shot(page, `${w}-4-reinvest`);
    await page.click(".c-more"); await page.fill('.calc-pane:not([hidden]) [data-k="ret"]', "-4"); r = await results(page); ok(/lost/.test(r.hl[0].s), `${w} reinvest: a loss reads as a loss`, r.hl[0]); await page.context().close();
  }
  if (only && only !== "links") { await browser.close(); console.log(fail ? fail + " FAILED" : "all passed"); process.exit(fail ? 1 : 0); }
  // Links with numbers, chat questions, and what stays the same
  let page = await open(PHONE, "tool=bah&bah=2,400&rate=6.25"), r = await results(page); ok(r.hl.length === 4 && r.chips.length === 3 && r.chips.every((q) => q.length <= 200), "a link with their allowance opens on the answer"); 
  const link = await page.evaluate(() => calcLink()); await page.context().close(); page = await open(PHONE, link.split("?")[1]); ok((await results(page)).hl[0].v === r.hl[0].v, "a copied link brings the same numbers back", link); await page.context().close();
  for (const [q, k] of [["tool=power&price=450000&down=45000&rate=6.5", 3], ["tool=refi&balance=350000&currate=7&yearsleft=27", 4], ["tool=reinvest&monthly=200", 3]]) { page = await open(PHONE, q); r = await results(page); ok(r.hl.length === k && !r.bad, "opens on the answer: " + q, r.hl); await page.context().close(); }
  for (const [q, t] of [["tool=cow&site=new", "Adjust loan details"], ["tool=dscr", "Adjust loan details"], ["tool=refi", "Adjust loan details"], ["tool=reinvest", "Adjust the details"]]) { page = await open(PC, q); ok(await page.innerText(".calc-pane:not([hidden]) .c-more") === t, `${q}: the button says "${t}"`); await page.context().close(); }
  page = await open(PC, "tool=all&site=new"); ok(!(await page.evaluate(() => file.calcs.some((c) => SITE4_HOLD.includes(c.kind)))), "not on the all-calculators page until David approves"); await page.context().close();
  page = await open(PC, "tool=cow"); const old = await page.evaluate(() => { document.body.classList.remove("public"); const o = {}; for (const k of ["power", "bah", "reinvest"]) { const s = document.getElementById(k + "Sec"), d = CALCS[k].blank({ rate: 6.5, price: 500000, downPct: 20 }); if (k === "bah") d.bah = 2700; if (k === "reinvest") d.monthly = 250; CALCS[k].mount(s, d, () => {}); o[k] = [CALCS[k].title(d), s.querySelector(".highlights .v").textContent]; } o.staff = STAFF_KINDS.includes("refi"); return o; });
  ok(old.power[0] === "Buying power at different rates" && /2,528/.test(old.power[1]) && old.bah[0] === "What your housing allowance could buy" && old.reinvest[0] === "What your savings could grow to" && !old.staff, "staff and client-link versions are as they were", old);
  await browser.close(); console.log(fail ? fail + " FAILED" : "all passed"); process.exit(fail ? 1 : 0);
})();
