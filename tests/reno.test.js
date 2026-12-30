// Run: node tests/reno.test.js   (free: no AI, no database; same needs as tests/compare-homes-web.test.js)
// Renovate and keep your low rate (calcs-site5.js). The numbers are worked out here a second way, month by month.
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, ".."), SITE = "https://compare.thatmortgagecouple.com/", SBJS = "/tmp/sbjs/package/dist/umd/supabase.js", OUT = process.env.SHOTS_DIR || "/tmp";
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".jpg": "image/jpeg" };
let fail = 0; const ok = (c, m, x) => { if (!c) { fail++; console.log("FAIL", m, x === undefined ? "" : JSON.stringify(x).slice(0, 1500)); } else console.log("ok  ", m); };
const near = (a, b, by) => Math.abs(a - b) <= by, money = (t) => +String(t).replace(/[^\d.]/g, "");
// Month by month: payment found by searching, not by formula
const walk = (b, rate, pay, months) => { let paid = 0; for (let m = 0; m < months && b > 0.005; m++) { b += b * rate / 1200; const p = Math.min(pay, b); b -= p; paid += p; } return { b, paid }; };
const payOf = (L, rate, months) => { let lo = 0, hi = L; for (let k = 0; k < 70; k++) { const p = (lo + hi) / 2; if (walk(L, rate, p, months).b > 0.01) lo = p; else hi = p; } return hi; };
const PANE = ".calc-pane:not([hidden]) ";

const only = process.argv[2]; // phone or computer; left out = all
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

  for (const [vp, w] of [[PHONE, "phone"], [PC, "computer"]]) {
    if (only && only !== w) continue;
    const page = await open(vp, "tool=reno"); let r = await results(page);
    ok(!r.hl.length && r.h1 === "Renovate and keep your low rate", `${w}: starts with questions only`, r.h1);
    await fill(page, { value: 600000, owed: 300000, curRate: 2, yrsLeft: 25, project: 100000 });
    r = await see(page); ok(r.ask && !r.hl.length, `${w}: asks for a rate, or offers an estimate`);
    await page.click(".est-all"); r = await results(page);
    ok(r.hl.length === 4 && /Estimated HELOC rate 8\.5%/.test(r.ex) && /Estimated cash-out rate/.test(r.ex) && r.hl[2].v === "Add a rate" && r.rows[0].length === 3, `${w}: estimates fill the HELOC and refinance; no made-up fixed rate`, [r.hl, r.rows[0], r.ex]);
    ok(!(await page.$('[data-est="fixRate"]')), `${w}: no Estimate button on the fixed rate`); await shot(page, `${w}-reno-1-no-fixed-rate`);
    await fill(page, { fixRate: 8.5 }); r = await results(page);
    const co = +(await page.inputValue('[data-k="coRate"]')), h = heloc(6, 10, 8.5), f = payOf(L, 8.5, 120);
    ok(/^Yes/.test(r.hl[0].v) && r.hl[0].s.includes(`borrow about ${comma(Math.round(L / 100) * 100)}`) && r.hl[0].s.includes("support about $240,000"), `${w}: the equity`, r.hl[0]);
    ok(near(money(r.hl[1].v), h.after, 1) && r.hl[1].s.includes(`from ${comma(h.ios[0])} to ${comma(h.ios[5])}/mo`) && /Variable/.test(r.hl[1].s), `${w}: HELOC payments`, [r.hl[1], h]);
    ok(near(money(r.hl[2].v), f, 1) && /APR (8\.[5-9]|9\.)/.test(r.hl[2].s), `${w}: fixed-rate second`, [r.hl[2], f]);
    ok(/fixed 8\.5% you entered/.test(r.ex), `${w}: a typed fixed rate never reads as our estimate`, r.ex);
    const loan = 300000 + need + 4600, a = walk(300000, 2, payOf(300000, 2, 300), 120), b = walk(loan, co, payOf(loan, co, 360), 120), diff = b.paid + b.b - (a.paid + a.b + h.paid);
    ok(near(money(r.hl[3].v), diff, 75) && /more/.test(r.hl[3].v), `${w}: what giving up the 2% costs`, [r.hl[3], diff]);
    const pay = r.rows.filter((x) => /^\d+ years$/.test(x[0])), mo = r.rows.filter((x) => /^Month/.test(x[0]));
    ok(pay.length === 4 && [5, 10, 15, 20].every((y, i) => { const z = heloc(6, y, 8.5), p = payOf(L, 8.5, y * 12); return near(money(pay[i][1]), z.after, 1) && near(money(pay[i][2]), z.paid - need, 3) && near(money(pay[i][3]), p, 1) && near(money(pay[i][4]), p * y * 12 - need, 3); }), `${w}: pay-off table`, pay);
    ok(mo.length === 4 && [1, 2, 4, 6].every((m, i) => mo[i][0] === `Month ${m}` && near(money(mo[i][2]), h.ios[m - 1], 1)), `${w}: month by month`, mo);
    const text = [r.h1, r.note, r.ex, r.all].join(" ");
    ok(!/often (higher|lower)|usually not required|(?<![\d.])95%/i.test(text) && /aren't available in all states/.test(text) && !r.bad && r.wide <= 0, `${w}: wording rules; fits the screen`, [r.wide, r.bad, text.match(/.{30}(often (higher|lower)|usually not required|(?<![\d.])95%).{20}/i)]);
    await shot(page, `${w}-reno-2-results`);
    await page.click('[data-seg="build"] [data-v="12"]'); r = await results(page); ok(near(money(r.hl[1].v), heloc(12, 10, 8.5).after, 1), `${w}: a 12-month build`, r.hl[1]);
    await page.click('[data-seg="years"] [data-v="5"]'); r = await results(page); ok(near(money(r.hl[1].v), heloc(12, 5, 8.5).after, 1) && !r.bad, `${w}: paid off in 5 years`, r.hl[1]);
    await fill(page, { value: 420000 }); r = await results(page); ok(/short/.test(r.hl[0].v) && near(money(r.hl[0].v), L - 78000, 51) && /after the work/.test(r.hl[0].s) && /project of about/.test(r.hl[0].s), `${w}: says when today's equity isn't enough`, r.hl[0]);
    await shot(page, `${w}-reno-3-short`);
    await fill(page, { value: 250000 }); r = await results(page); ok(!r.bad && !/[-−]\$|\$[-−]/.test(r.hl[0].s), `${w}: owing more than it's worth`, r.hl[0]);
    await fill(page, { value: 600000, curRate: 12 }); r = await results(page); ok(/less/.test(r.hl[3].v), `${w}: with a 12% loan it says refinancing costs less`, r.hl[3]);
    await page.click(".c-more"); await fill(page, { coRate: "" }); r = await results(page); ok(r.hl[3].v === "Add a rate" && !r.bad, `${w}: no refinance rate`, r.hl[3]); await shot(page, `${w}-reno-4-details`); await page.context().close();
  }
  let page = await open(PHONE, "tool=reno&value=600,000&balance=300000&currate=2&yearsleft=25&project=100000"), r = await results(page); ok(r.ask && !r.hl.length, "a link with their numbers fills the boxes and asks for the rate");
  await page.click(".est-all"); r = await results(page); ok(r.hl.length === 4 && r.chips.length === 3 && r.chips.every((q) => q.length <= 200), "and one tap opens the answer", r.chips);
  const link = await page.evaluate(() => calcLink()); await page.context().close(); page = await open(PHONE, link.split("?")[1]); ok((await results(page)).hl[1].v === r.hl[1].v, "a copied link brings the same numbers back", link); await page.context().close();
  page = await open(PC, "tool=all&site=new"); ok(await page.evaluate(() => !file.calcs.some((c) => c.kind === "reno") && !STAFF_KINDS.includes("reno")), "not on the all-calculators page or staff menu until David approves"); await page.context().close();
  await browser.close(); console.log(fail ? fail + " FAILED" : "all passed"); process.exit(fail ? 1 : 0);
})();
