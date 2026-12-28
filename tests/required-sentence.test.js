// Run: node tests/required-sentence.test.js   (free: no AI, no database; same needs as tests/cards.test.js, plus python3 with pdfplumber)
// The sentence federal rules require on a written estimate made for one person (Reg Z 1026.19(e)(2)(ii)):
// exact words, top of the first page, at least 12-point (16px on screen), on client links and on printouts.
// Not on the public calculators (advertising) or a staff member's own screen.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const fs = require("fs"), path = require("path");
const { fileOf, clientLink, staff, serve, ok, OUT, failed } = require("./cards.test.js");
const WORDS = "Your actual rate, payment, and costs could be higher. Get an official Loan Estimate before choosing a loan.";
fs.mkdirSync(OUT, { recursive: true });
const PY = `
import json, logging, sys, pdfplumber
logging.disable(logging.CRITICAL)
with pdfplumber.open(sys.argv[1]) as d:
    c = [x for x in d.pages[0].chars if x["text"].strip()]
    c.sort(key=lambda x: (round(x["top"]), x["x0"]))
    n = len(sys.argv[2].replace(" ", ""))
    print(json.dumps({"text": "".join(x["text"] for x in c[:n]), "size": min(x["size"] for x in c[:n]), "pages": len(d.pages)}))
`;
async function paper(page, name) {
  const f = path.join(OUT, `required-${name}.pdf`); await page.pdf({ path: f, preferCSSPageSize: true, printBackground: false });
  const r = JSON.parse(execFileSync("python3", ["-c", PY, f, WORDS], { encoding: "utf8" }));
  ok(r.text === WORDS.replace(/ /g, ""), `${name}: first words on the first printed page`);
  ok(r.size >= 12, `${name}: printed at ${r.size.toFixed(1)} point (${r.pages} pages)`);
}
const seen = (page) => page.evaluate(() => { const e = document.getElementById("mustSay"), r = e.getBoundingClientRect(), s = getComputedStyle(e); return { on: !!e.offsetParent, text: e.textContent, top: r.top + scrollY, px: parseFloat(s.fontSize), wide: document.documentElement.scrollWidth > innerWidth }; });
(async () => {
  const browser = await chromium.launch();
  for (const [name, vp] of [["phone", { width: 390, height: 844 }], ["computer", { width: 1280, height: 900 }]]) {
    const { ctx, page } = await clientLink(browser, fileOf(["a", "b", "c", "d"]), vp);
    await page.waitForTimeout(800); const s = await seen(page);
    ok(s.on && s.text === WORDS && s.top === 0 && s.px >= 16 && !s.wide, `client link, ${name}: exact words at the top, ${s.px}px`);
    await page.screenshot({ path: path.join(OUT, `required-${name}.png`) });
    await paper(page, `client-link-${name}`);
    await page.emulateMedia({ media: "print" }); // sections shown only on paper must not fade in from invisible
    ok(await page.evaluate(() => getComputedStyle(document.getElementById("optionsSec")).display !== "none" && getComputedStyle(document.getElementById("optionsSec")).animationName === "none"), `client link, ${name}: Loan options print solid`);
    await ctx.close();
  }
  { const { ctx, page } = await clientLink(browser, fileOf(["a", "b"]), { width: 1280, height: 900 });
    // Every calculator on a client link prints with it too, however wide its tables are
    for (const k of await page.evaluate(() => Object.keys(CALCS).filter((k) => k !== "compare"))) {
      await page.evaluate((k) => { addCalc(k, null, true); activate(file.calcs.filter((c) => c.kind === k).pop().id); }, k);
      ok((await seen(page)).on, `${k}: shown on screen`); await paper(page, `client-link-${k}`);
    }
    await ctx.close(); }
  { // The widest table: four options with seven-figure amounts
    const f = fileOf(["a", "b", "c", "d"]); Object.assign(f.calcs[0].data, { price: 4250000, taxes: 34000, insurance: 23375 });
    const { ctx, page } = await clientLink(browser, f, { width: 1280, height: 900 }); await paper(page, "client-link-big-numbers"); await ctx.close(); }
  { const { ctx, page } = await staff(browser, fileOf(["a", "b"]), { width: 1280, height: 900 });
    ok(!(await seen(page)).on, "staff screen: not shown"); await paper(page, "staff-printout");
    const copied = () => page.evaluate(() => ({ email: clientMessage().body, text: clientText() }));
    let m = await copied(); for (const k of ["email", "text"]) ok(/\$\d/.test(m[k]) && m[k].startsWith("Hi Jane") && m[k].endsWith("\n\n" + WORDS), `Copy message, ${k}: ends with the sentence when it shows dollar amounts`);
    await page.evaluate(() => { state.scenarios = [state.scenarios[0]]; }); m = await copied(); // one option: just the link, no amounts
    for (const k of ["email", "text"]) ok(!/\$\d/.test(m[k]) && !m[k].includes(WORDS), `Copy message, ${k}: unchanged with no dollar amounts`);
    await ctx.close(); }
  { const ctx = await browser.newContext(), page = await ctx.newPage(); await serve(page);
    await page.route("**/rest/v1/rpc/get_shared_comparison", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
    await page.goto("https://compare.thatmortgagecouple.com/workspace.html?c=11111111-2222-4333-8444-555555555555&notrack=1"); await page.waitForSelector("#vClientMissing:not([hidden])");
    ok(!(await seen(page)).on, "link that's turned off: not shown");
    await page.goto("https://compare.thatmortgagecouple.com/workspace.html?tool=compare&stay=1"); await page.waitForTimeout(1500);
    ok(!(await seen(page)).on, "public calculator: not shown");
    await page.emulateMedia({ media: "print" }); ok(!(await seen(page)).on, "public calculator printout: not shown"); await ctx.close(); }
  await browser.close(); console.log(failed() ? `\n${failed()} FAILED` : "\nall passed"); process.exit(failed() ? 1 : 0);
})();
