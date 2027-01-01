// Run: node tests/phone-dash.test.js   (free; nothing live is touched)
// Phone boxes add dashes while typing, pasting, autofilling and deleting, on every page that has one.
const { chromium } = require("playwright"), fs = require("fs"), path = require("path"), ROOT = path.join(__dirname, "..");
let fail = 0; const is = (got, want, m) => { const c = got === want; if (!c) fail++; console.log(c ? "ok  " : "FAIL", m, c ? "" : `got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`); };
(async () => {
  const b = await chromium.launch(), ctx = await b.newContext(), page = await ctx.newPage(), O = "https://compare.thatmortgagecouple.com";
  await ctx.route("**/*", (r) => {
    const u = new URL(r.request().url()), f = path.join(ROOT, decodeURIComponent(u.pathname));
    if (u.origin !== O) return r.abort();
    if (u.pathname === "/blank") return r.fulfill({ contentType: "text/html", body: '<input type="tel" id="p"><script src="/phone-dash.js"></script><script>p.addEventListener("input",()=>window.seen=p.value)</script>' });
    return fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ path: f }) : r.fulfill({ status: 404, body: "" });
  });
  await page.goto(O + "/blank");
  const val = () => page.inputValue("#p"), caret = () => page.$eval("#p", (e) => e.selectionStart), k = (x) => page.keyboard.press(x);
  const put = (v) => page.$eval("#p", (e, v) => { e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); }, v);
  const at = (n) => page.$eval("#p", (e, n) => { e.focus(); e.setSelectionRange(n, n); }, n);
  await page.click("#p");
  let steps = []; for (const c of "3035550199") { await page.keyboard.type(c); steps.push(await val()); }
  is(steps.join(" "), "3 30 303 303-5 303-55 303-555 303-555-0 303-555-01 303-555-019 303-555-0199", "typing adds the dashes");
  is(await page.evaluate(() => window.seen), "303-555-0199", "the page's own code sees the dashes");
  steps = []; for (let i = 0; i < 10; i++) { await k("Backspace"); steps.push(await val()); }
  is(steps.join(" "), "303-555-019 303-555-01 303-555-0 303-555 303-55 303-5 303 30 3 ", "deleting from the end clears it all");
  await page.keyboard.type("303-555-0199"); is(await val(), "303-555-0199", "typing your own dashes is fine");
  await at(2); await k("Backspace"); is(await val(), "335-550-199", "deleting in the middle"); is(await caret(), 1, "cursor stays put");
  await page.keyboard.type("0"); is(await val(), "303-555-0199", "retyping in the middle"); is(await caret(), 2, "cursor stays put after typing");
  await at(4); await k("Backspace"); await k("Backspace"); is(await val(), "305-550-199", "Backspace gets past a dash");
  await put("303-555-0199"); await at(3); await k("Delete"); await k("Delete"); is(await val(), "303-550-199", "Delete gets past a dash");
  await k("ControlOrMeta+a"); await page.evaluate(() => document.execCommand("insertText", false, "(303) 555-0199")); is(await val(), "303-555-0199", "pasting (303) 555-0199");
  for (const [v, w] of [["3035550199", "303-555-0199"], ["303.555.0199", "303-555-0199"], ["+13035550199", "303-555-0199"], ["+1 (303) 555-0199", "303-555-0199"], ["+44 20 7946 0958", "+44 20 7946 0958"], ["303-555-0199 x12", "303-555-0199 x12"], ["303555019912", "303555019912"], ["", ""]]) { await put(v); is(await val(), w, `filled in as "${v}"`); }
  for (const [f, sel] of [["schedule-preview.html", "#phone"], ["chat.html", "#lPhone"], ["workspace.html", "#tPhone"], ["workspace.html", "#agPhone"], ["workspace.html", null], ["loan-check.html", null], ["partners.html", null], ["lenders.html", null]]) {
    await page.goto(O + "/" + f, { waitUntil: "domcontentloaded" }); await page.waitForTimeout(300);
    const r = await page.evaluate((sel) => { let e = sel && document.querySelector(sel); if (sel && !e) return "no box"; if (!e) { e = document.createElement("input"); e.dataset.f = "phone"; document.body.append(e); } e.value = "3035550199"; e.dispatchEvent(new Event("input", { bubbles: true })); return e.value; }, sel);
    if (sel === "#agPhone" && r === "no box") { console.log("--   agPhone is drawn only for signed-in staff"); continue; }
    is(r, "303-555-0199", f + " " + (sel || "(box added later)"));
  }
  await b.close(); console.log(fail ? fail + " FAILED" : "All passed"); process.exit(fail ? 1 : 0);
})();
