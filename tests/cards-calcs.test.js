// Run: node tests/cards-calcs.test.js   (free; same needs as tests/cards.test.js)
// Rent vs buy and Cost of waiting as cards (David 2026-12-21): answer first, two cards with a plain reason, inputs folded to one line.
//   Staff + client links only; the public calculators keep their layout. Rent vs buy never opens with "renting is cheaper".
const { chromium } = require("playwright");
const { S, fileOf, clientLink, staff, serve, ok, OUT, failed } = require("./cards.test.js");
const base = { st: "CO", apprSrc: "custom", appr: 3, price: 450000, downPct: 5, rate: 6.5, term: 30, taxes: 3600, insurance: 2480, hoa: 0, mi: 0.55, years: 7 };
const rvb = { ...base, rent: 2400, rentGrowth: 3, closingPct: 3, maint: 1 };
const cow = { ...base, mode: "purchase", rateLater: 6, months: 12, curBal: 400000, curRate: 7.5, curYears: 28, newAmt: 400000, newTerm: 30, rateNow: 6.25, rateHope: 5.75, wait: 12 };
const file = () => { const f = fileOf(["a", "b", "c"]); f.calcs.push({ id: "r1", kind: "rvb", title: "Rent vs buy", shared: true, data: { ...rvb } }, { id: "w1", kind: "cow", title: "Cost of waiting", shared: true, data: { ...cow } }, { id: "w2", kind: "cow", title: "Refinance wait", shared: true, data: { ...cow, mode: "refi" } }); return f; };
const open = (page, id) => page.evaluate((id) => { syncActive(); file.active = id; showCalc(); }, id);
const read = (page, sec) => page.evaluate((sec) => {
  const q = (s) => [...document.querySelectorAll(sec + " " + s)], t = (e) => e.textContent.replace(/\s+/g, " ").trim(), w = document.documentElement;
  return { v: q(".rvb-hero > .v").map(t)[0], cards: q(".pair .oc").map((c) => ({ win: c.classList.contains("win"), t: t(c), v: t(c.querySelector(".oc-v")) })), boxes: q(".highlights .hl").length, sum: q(".in-sum").map(t)[0],
    inputs: q(".calc-in").some((e) => e.offsetParent), wide: w.scrollWidth - w.clientWidth, bad: /NaN|undefined|Infinity/.test(t(document.querySelector(sec))), summary: calcSummary().text };
}, sec);
const all = async (page, sec, name) => { await page.locator(sec).screenshot({ path: `${OUT}/${name}.png` }); };
const top = async (page, sec, name) => { await page.evaluate((s) => scrollTo(0, document.querySelector(s).getBoundingClientRect().top + scrollY - 130), sec); await page.waitForTimeout(900); await page.screenshot({ path: `${OUT}/${name}.png` }); };
(async () => {
  const browser = await chromium.launch();
  const only = process.argv[2]; // phone, link, staff or public; left out = all
  for (const [part, who, vp] of [["phone", "client", { width: 390, height: 844 }], ["link", "client", { width: 1280, height: 1000 }], ["staff", "staff", { width: 1440, height: 1000 }]]) {
    if (only && only !== part) continue;
    const { ctx, page } = await (who === "staff" ? staff : clientLink)(browser, file(), vp), n = `${who} ${vp.width}`;
    await open(page, "r1"); let r = await read(page, "#rvbSec");
    ok(/^Owning builds \$[\d,]+ in equity gain over 7 years/.test(r.v) && r.cards.length === 2 && r.cards[0].win && !/renting is cheaper/i.test(r.cards[0].t + r.cards[1].t), `${n}: rent vs buy leads with the equity, then Owning and Renting cards (${r.cards.map((c) => c.v)})`);
    ok(!r.bad && r.wide <= 0, `${n}: rent vs buy has no broken numbers and fits the screen (${r.wide})`);
    ok(!r.inputs && /\$2,400 rent/.test(r.sum), `${n}: inputs start folded to one line (${r.sum})`);
    ok(/Home price/.test(r.summary) && /Rent/.test(r.summary), `${n}: the summary for Stephanie still lists the folded inputs${/Home price/.test(r.summary) ? "" : " " + JSON.stringify(r.summary)}`);
    await top(page, "#rvbSec", `rvb-${who}-${vp.width}`); await all(page, "#rvbSec", `rvb-all-${who}-${vp.width}`);
    const before = r.cards[0].v; await page.click('#rvbSec .rvb-seg [data-v="1"]'); r = await read(page, "#rvbSec");
    ok(r.cards[0].v !== before && !/cheaper/i.test(r.cards.map((c) => c.t).join()), `${n}: the year pills move the cards (${before} to ${r.cards[0].v})`);
    await page.click("#rvbSec .in-btn"); await page.fill('#rvbSec [data-k="rent"]', "3000"); r = await read(page, "#rvbSec");
    ok(r.inputs && /\$3,000/.test(r.cards[1].t), `${n}: "Change the numbers" opens the inputs and the cards follow`);
    const edge = await page.evaluate(() => { const y = [...document.querySelectorAll("#rvbIn label.f")].filter((l) => l.offsetParent).slice(0, 3).map((l) => Math.round(l.querySelector("input").getBoundingClientRect().top)); return y; });
    ok(vp.width < 700 || new Set(edge).size === 1, `${n}: boxes still line up after opening (${edge})`);
    await page.click("#rvbSec .in-btn"); ok(!(await read(page, "#rvbSec")).inputs, `${n}: Done folds them again`);
    await open(page, "w1"); r = await read(page, "#cowSec");
    ok(/^Waiting 12 months could cost you \$[\d,]+ in equity/.test(r.v) && r.cards[0].win && r.boxes === 4 && !r.bad && r.wide <= 0, `${n}: cost of waiting leads with the equity (${r.v}) ${r.cards.map((c) => c.v)}`);
    ok(/lower, but only if rates/.test(r.cards[1].t), `${n}: a lower payment later is said honestly`);
    await top(page, "#cowSec", `cow-${who}-${vp.width}`);
    const sum = await page.evaluate(() => { const a = document.querySelector("#cowSec .rvb-hero em").textContent, c = document.querySelector("#cowSec .oc-v").textContent; return a === c.replace("+", ""); }); ok(sum, `${n}: the card and the answer show the same number`);
    await open(page, "w2"); r = await read(page, "#cowSec");
    ok(/^Waiting 12 months would cost \$[\d,]+ in savings/.test(r.v) && r.cards.length === 2 && !r.bad && r.wide <= 0, `${n}: refinance version (${r.v}) ${r.cards.map((c) => c.v)}`);
    await top(page, "#cowSec", `cowrefi-${who}-${vp.width}`);
    // Odd numbers: falling values, no savings today, more down than needed
    r = await page.evaluate(() => { const c = file.calcs.find((x) => x.id === "w2"); c.data.rateNow = 8; showCalc(); const a = document.querySelector("#cowSec .rvb-hero .v").textContent, w = !!document.querySelector("#cowSec .oc.win"); c.data.rateNow = 6.25; return { a, w }; });
    ok(/wouldn't lower your payment/.test(r.a) && !r.w, `${n}: no savings today means no winner`);
    r = await page.evaluate(() => { file.active = "w1"; const c = file.calcs.find((x) => x.id === "w1"); c.data.appr = -5; showCalc(); const a = document.querySelector("#cowSec .rvb-hero").textContent, w = !!document.querySelector("#cowSec .oc.win"); return { a, w, k: apprOf(c.data) }; });
    ok(r.k >= 0 || (/wouldn't cost you equity/.test(r.a) && !r.w), `${n}: falling home values are not sold as a win (${r.k})`);
    if (who === "staff") {
      const o = await page.evaluate(() => { addCalc("rvb"); return !document.querySelector("#rvbSec").classList.contains("in-fold"); });
      ok(o, "staff: a calculator you just added opens with its inputs showing");
    }
    await open(page, "r1"); await page.emulateMedia({ media: "print" }); r = await read(page, "#rvbSec"); ok(r.inputs, `${n}: printouts still list the inputs`);
    await ctx.close();
  }
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } }), page = await ctx.newPage(); await serve(page);
  for (const k of !only || only === "public" ? ["rvb", "cow"] : []) {
    await page.goto(`https://compare.thatmortgagecouple.com/workspace.html?tool=${k}&embed=1`); await page.waitForSelector(`#${k}Hl .hl`);
    const p = await page.evaluate((k) => ({ pair: !!document.querySelector(`#${k}Sec .pair`), bar: !!document.querySelector(`#${k}Sec .in-bar`), inputs: !!document.querySelector(`#${k}In`).offsetParent, n: document.querySelectorAll(`#${k}Hl .hl`).length, strip: !!document.querySelector("#rvbSec .rvb-why") }), k);
    const say = await page.evaluate(() => { try { return calcSummary().text; } catch (e) { return "ERROR " + e.message; } });
    ok(/Results/.test(say) && !/ERROR|undefined/.test(say), `public ${k}: "Talk this over" can sum up the answers (${say.slice(-90).replace(/\s+/g, " ")})`); // Rent vs buy broke here from Dec 12 to 21
    ok(!p.pair && !p.bar && p.inputs && p.n === 4 && (k !== "rvb" || p.strip), `public ${k}: unchanged (${JSON.stringify(p)})`);
  }
  await browser.close(); console.log(failed() ? failed() + " FAILED" : "All passed"); process.exit(failed() ? 1 : 0);
})();
