// Run: node tests/link-numbers.test.js   (free: no AI, no database; same needs as tests/site-four.test.js)
// Plain numbers in a calculator link (?price=650000&down=40000...) fill in the boxes of every website calculator (David 2026-12-12).
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, ".."), HERE = "https://compare.thatmortgagecouple.com/workspace.html?", SBJS = "/tmp/sbjs/package/dist/umd/supabase.js";
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".jpg": "image/jpeg" };
let fail = 0; const ok = (c, m, x) => { if (!c) { fail++; console.log("FAIL", m, x === undefined ? "" : JSON.stringify(x)); } else console.log("ok  ", m); };
const buy = "price=650000&down=65000&rate=6.5", bought = { price: 650000, downPct: 10, rate: 6.5 };
const CASES = [ // tool, link, boxes
  ["close", "price=650000&down=40000", { price: 650000, downPct: 40000, taxes: 5200, insurance: 3575 }], ["close", "price=650000&downpct=20", { price: 650000, downPct: 20 }],
  ["close", "down=40000", { price: "", downPct: 40000 }], ["close", "price=650000&down=0", { price: 650000, downPct: 0 }],
  ["points", buy + "&term=15", { price: 650000, downPct: 65000, rateNo: 6.5, term: 15 }], ["points", "price=650000&downpct=20&term=25", { price: 650000, downPct: 20, term: 30 }],
  ["offers", buy + "&term=15", { loan: 585000, term: 15, rateA: "", rateB: "" }], ["offers", "loan=410000", { loan: 410000 }],
  ["aff", "income=120000&debts=400&down=40000", { income: 120000, debts: 400, down: 40000 }], ["cow", buy, bought], ["equity", buy, bought],
  ["rvb", buy + "&rent=2600", { ...bought, rent: 2600 }], ["invest", buy + "&rent=2600", { ...bought, rent: 2600 }], ["dscr", buy + "&rent=2600", { ...bought, rent: 2600 }],
  ["cash", buy + "&savings=700000", { ...bought, liquid: 700000 }], ["buydown", buy, { loan: 585000, rate: 6.5 }], ["arm", buy, { loan: 585000, fixedRate: 6.5 }],
  ["amort", "balance=300000&currate=5", { loan: 300000, rate: 5 }], ["heloc", "value=600000&balance=300000&currate=4&cash=50000", { value: 600000, owed: 300000, curRate: 4, cash: 50000 }],
  ["debt", "value=600000&balance=300000&currate=4", { value: 600000, mBal: 300000, mRate: 4 }], ["keep", "value=600000&balance=300000&currate=4&rent=2600", { price: 600000, owed: 300000, curRate: 4, rent: 2600 }],
  ["power", "price=650000&down=65000&rate=6.5", { price: 650000, downPct: 65000, rate: 6.5 }], ["bah", "bah=2700&rate=6", { bah: 2700, rate: 6 }],
  ["refi", "balance=300000&currate=7&yearsleft=25", { bal: 300000, curRate: 7, yrsLeft: 25 }], ["reinvest", "monthly=250", { monthly: 250 }]];
(async () => {
  const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com|challenges\.cloudflare\.com/, (r) => r.abort());
  await ctx.route("**/cdn.jsdelivr.net/**", (r) => r.fulfill({ contentType: "application/javascript", body: fs.readFileSync(SBJS) }));
  await ctx.route("**/*.supabase.co/**", (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
  await ctx.route("https://compare.thatmortgagecouple.com/**", (r) => { const f = path.join(ROOT, new URL(r.request().url()).pathname); fs.existsSync(f) ? r.fulfill({ contentType: TYPES[path.extname(f)] || "text/plain", body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: "" }); });
  const todo = CASES.slice();
  await Promise.all([0, 1, 2, 3].map(async () => { while (todo.length) {
    const [k, link, want] = todo.shift(), p = await ctx.newPage(); p.on("pageerror", (e) => ok(false, `${k} page error`, e.message));
    await p.goto(`${HERE}tool=${k}&site=new&embed=1&${link}`); await p.waitForSelector(`#${k}Sec:not([hidden]) [data-k]`, { state: "attached" });
    const got = await p.evaluate(([k, keys]) => Object.fromEntries(keys.map((x) => [x, (document.querySelector(`#${k}Sec [data-k="${x}"]`) || {}).value])), [k, Object.keys(want)]);
    ok(Object.entries(want).every(([x, v]) => v === "" ? got[x] === "" : got[x] !== "" && Number(String(got[x]).replace(/[$,%\s]/g, "")) === v), `${k}?${link}`, got);
    if (k === "close" && /down=40000/.test(link) && /price/.test(link)) { const t = await p.textContent("#clHl"); ok(/\$40,000/.test(t) && !/NaN/.test(t), "close: the answer shows right away, with exactly $40,000 down", t); }
    await p.close();
  } }));
  await browser.close(); console.log(fail ? fail + " FAILED" : "all passed"); process.exit(fail ? 1 : 0);
})();
