// Run: node tests/units.test.js   (free: no AI, no database; same needs as tests/compare-homes-web.test.js)
// Every cost box on the live calculators takes dollars or a percent (David 2026-12-31). Each box is typed both ways and has to give the same results,
// and what is saved keeps its meaning (a percent box saves a percent, a dollar box saves dollars).
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, ".."), SITE = "https://compare.thatmortgagecouple.com/", SBJS = "/tmp/sbjs/package/dist/umd/supabase.js";
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".jpg": "image/jpeg" };
let n = 0, bad = 0; const ok = (c, m, x) => { n++; if (!c) { bad++; console.log("FAIL", m, x === undefined ? "" : JSON.stringify(x).slice(0, 900)); } };
// Numbers to start from, then for each box: the percent and the dollars that mean the same
const RUN = {
  rvb: { d: { rent: 2500, price: 500000, downPct: 10, rate: 6.5, taxes: 4000, insurance: 2750 }, pct: { downPct: [15, 75000], closingPct: [3, 15000], sellPct: [5, 25000], maint: [1, 5000] }, usd: { taxes: [0.7, 3500], insurance: [0.5, 2500] } },
  cow: { d: { price: 500000, downPct: 10, rate: 6.5, rateLater: 6, months: 12 }, pct: { downPct: [15, 75000] }, usd: { taxes: [0.7, 3500] } },
  equity: { d: { price: 500000, downPct: 10, rate: 6.5 }, pct: { downPct: [15, 75000] } },
  invest: { d: { price: 400000, downPct: 25, rate: 7, rent: 3000 }, pct: { downPct: [30, 120000], closingPct: [2, 8000], vacancy: [5, 150], mgmt: [8, 240], repairs: [6, 180], capex: [4, 120] }, usd: { taxes: [1, 4000], insurance: [0.5, 2000] } },
  cash: { d: { price: 500000, downPct: 20, rate: 6.5 }, pct: { downPct: [30, 150000] }, usd: { closing: [2, 10000], cashClose: [1, 5000] } },
  keep: { d: { price: 500000, owed: 300000, curRate: 3.5, yrsLeft: 25, rent: 3000 }, pct: { sellPct: [6, 30000], vacancy: [5, 150], mgmt: [8, 240], repairs: [6, 180] }, usd: { taxes: [0.8, 4000] } },
  dscr: { d: { price: 400000, downPct: 25, rate: 7, rent: 3000 }, pct: { downPct: [30, 120000], points: [2, 5600] }, usd: { taxes: [1, 4000] } },
  heloc: { d: { value: 600000, owed: 300000, curRate: 3.5, yrsLeft: 25, cash: 80000, helocRate: 8.5, coRate: 7 }, pct: { helocOrig: [1.5, 1200] }, usd: { coOther: [1, 3800] } },
  close: { d: { price: 500000, downPct: 5, taxes: 4000, insurance: 2500 }, usd: { closing: [1, 5000], sellerCredit: [2, 10000], deposit: [1, 5000], taxes: [0.7, 3500] } },
  bah: { d: { bah: 2700, rate: 6.5 }, near: { sell: 6, tax: 0.8, ins: 0.55 } },
  power: { d: { price: 500000, rate: 6.5 }, pct: { tax: [0.8, 4000], ins: [0.5, 2500] } },
  reno: { d: { value: 600000, owed: 300000, curRate: 3.25, yrsLeft: 25, project: 100000, helocRate: 8.5, coRate: 7 }, pct: { cushion: [20, 20000] }, near: { orig: 1.5 }, usd: { taxes: [0.7, 4200] } },
};
(async () => {
  const browser = await chromium.launch(), only = process.argv[2];
  for (const [kind, c] of Object.entries(RUN)) { if (only && only !== kind) continue; for (const vp of [{ width: 390, height: 844 }, { width: 1200, height: 1000 }]) {
    const w = `${kind} ${vp.width < 600 ? "phone" : "computer"}`, ctx = await browser.newContext({ viewport: vp }), page = await ctx.newPage(); page.setDefaultTimeout(6000);
    page.on("pageerror", (e) => ok(false, `${w}: page error`, e.message));
    await page.route(/^https?:/, (r) => r.abort());
    await page.route("**/cdn.jsdelivr.net/**", (r) => r.fulfill({ contentType: "application/javascript", body: fs.readFileSync(SBJS) }));
    await page.route(SITE + "**", (r) => { const f = path.join(ROOT, new URL(r.request().url()).pathname); return fs.existsSync(f) ? r.fulfill({ contentType: TYPES[path.extname(f)] || "text/plain", body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: "" }); });
    try {
      await page.goto(SITE + "workspace.html?tool=rvb&stay=1"); await page.waitForSelector("input[data-k]", { state: "attached", timeout: 15000 }); await page.waitForTimeout(300);
      await page.evaluate(([kind, over]) => {
        if (["bah", "power", "keep", "dscr", "heloc", "close", "reno"].includes(kind)) document.body.classList.add("newsite");
        const sec = document.createElement("section"), d = { ...CALCS[kind].blank({}), ...over }; sec.id = kind + "Unit"; document.body.prepend(sec); CALCS[kind].mount(sec, d, () => {}); window.U = { sec, d };
        sec.querySelectorAll("[hidden]").forEach((e) => { if (e.querySelector("input")) e.hidden = false; });
      }, [kind, c.d]);
      const set = (k, v) => page.evaluate(([k, v]) => { const { sec, d } = U, b = sec.querySelector(`input[data-k="${k}"]`); if (!b) return null; b.value = v; b.dispatchEvent(new Event("input", { bubbles: true })); const live = +d[k];
        b.dispatchEvent(new Event("change", { bubbles: true })); const T = [...sec.querySelectorAll(".highlights, .pair, table")].map((e) => e.textContent.replace(/\s+/g, " ")).join("|"), g = b.closest("label").querySelector(".guard-note"); return { live, val: d[k], box: b.value, note: g ? g.textContent : "", T }; }, [k, String(v)]);
      for (const [k, [p, u]] of Object.entries(c.pct || {})) { const a = await set(k, p), b = await set(k, u); if (!a) { ok(false, `${w} ${k}: no box`); continue; } const plain = typeof b.val === "number";
        if (plain) ok(Math.abs(b.val - p) < 0.002 && +b.box === b.val && b.live === b.val && /We changed \$/.test(b.note), `${w} ${k}: $${u} is saved as ${p}%`, b); ok(a.T === b.T && a.T.length > 20, `${w} ${k}: same results for ${p}% and $${u}`, [a, b]); ok(!/changed|Reading/.test(a.note), `${w} ${k}: a plain percent stays`, a.note); await set(k, p); }
      for (const [k, [p, u]] of Object.entries(c.usd || {})) { const b = await set(k, u), a = await set(k, p); if (!a) { ok(false, `${w} ${k}: no box`); continue; }
        ok(a.val === u && a.live === u && a.T === b.T && /We changed/.test(a.note), `${w} ${k}: ${p}% is saved as $${u}`, [a, b]); ok(b.val === u && !b.note, `${w} ${k}: plain dollars stay`, b); }
      // The price or loan depends on the box itself: the percent it settles on has to give those dollars back
      for (const [k, p] of Object.entries(c.near || {})) { const usd = await page.evaluate((k) => { const { sec, d } = U, r = unitRule(sec.querySelector(`input[data-k="${k}"]`), k); return UNIT_OF[r.of](sec, d) * d[k] / 100; }, k);
        const b = await set(k, Math.round(usd)); ok(b && Math.abs(b.val - p) < 0.02, `${w} ${k}: $${Math.round(usd)} is about ${p}%`, b); }
      const over = Object.keys(c.pct || {}).find((k) => k === "vacancy" || k === "maint"); if (over) { const b = await set(over, 900000); ok(b.val <= 100 && /more than/.test(b.note), `${w} ${over}: too many dollars asks to check`, b); }
    } catch (e) { ok(false, `${w}: stopped`, e.message); }
    await ctx.close(); } }
  await browser.close(); console.log(`${n - bad} of ${n} checks passed`); process.exit(bad ? 1 : 0);
})();
