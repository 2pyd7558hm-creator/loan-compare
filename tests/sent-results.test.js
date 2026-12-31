// Run: node tests/sent-results.test.js   (free: no AI, no database; same needs as tests/drafts.test.js. SHOTS_DIR=folder saves pictures)
// "Send to my agent" / "Send to my child": private lines start off and never leave the page, the link opens a read-only page, Stop sharing works.
const { chromium } = require("playwright"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const ROOT = path.join(__dirname, ".."), SITE = "https://compare.thatmortgagecouple.com/", SBJS = "/tmp/sbjs/package/dist/umd/supabase.js", OUT = process.env.SHOTS_DIR;
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".css": "text/css", ".png": "image/png" };
let fail = 0, n = 0; const ok = (c, m, x) => { n++; if (!c) { fail++; console.log("FAIL", m, x === undefined ? "" : JSON.stringify(x).slice(0, 700)); } };
const CASES = {
  vadebt: { q: "&sample=1", btn: "Send to my agent", on: ["offer", "credit", "appr", "net", "loan"], off: ["debts", "dpay", "income", "pay"], secret: /45,000|1,210|120,000|45000|1210|120000/, title: /helps pay off debts/ },
  giftkids: { q: "&sample=1", btn: "Send to my child", on: ["gift", "price", "with", "without"], off: ["savings", "home", "ends"], secret: /900,?000|650,?000/, title: /gift could do/, family: 1, pay: 1 },
  aff: { q: "&site=new&income=144000&debts=600&down=90000", btn: "Send to my agent", on: ["price", "loan"], off: ["pay", "income", "debts", "down", "cash"], secret: /144,?000|90,?000|"debts"/, title: /price range/ },
  close: { q: "&site=new&price=500000&down=60000", btn: "Send to my agent", on: ["price", "costs", "escrow", "loan"], off: ["down", "cash"], secret: /60,?000|"cash"/, title: /closing costs/i },
  buydown: { q: "&loan=400000&rate=6.5", btn: "Send to my agent", on: ["cost", "kind", "pays"], off: ["loan"], secret: /"loan"/, title: /lower payment/i, pay: 1 }
};
(async () => {
  const browser = await chromium.launch(), db = new Map(), calls = [];
  const ctxOf = async (vp) => {
    const c = await browser.newContext({ viewport: vp, deviceScaleFactor: OUT ? 2 : 1, isMobile: vp.width < 600, hasTouch: vp.width < 600, permissions: ["clipboard-read", "clipboard-write"] });
    await c.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await c.route(/thatmortgagecouple\.pages\.dev/, (r) => r.fulfill({ contentType: "image/png", body: fs.existsSync("/home/user/canvas/logo.png") ? fs.readFileSync("/home/user/canvas/logo.png") : "" }));
    await c.route(/challenges\.cloudflare\.com/, (r) => r.fulfill({ contentType: "application/javascript", body: "window.turnstile={n:0,render(el,o){this.n++;setTimeout(()=>o.callback('tok'),50);return this.n},reset(){}}" }));
    await c.route("**/cdn.jsdelivr.net/**", (r) => r.fulfill({ contentType: "application/javascript", body: fs.readFileSync(SBJS) }));
    await c.route("**/rest/v1/**", (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
    await c.route("**/functions/v1/draft-reader", (r) => {
      const b = JSON.parse(r.request().postData() || "{}"), J = (x) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(x) }); calls.push(b);
      if (b.mode !== "sent") return J({ ok: true });
      if (b.action === "create") { const t = crypto.randomUUID(), s = crypto.randomUUID(); db.set(t, { ...b, s, at: new Date().toISOString() }); return J({ ok: true, token: t, stop: s, until: new Date(Date.now() + 5184e6).toISOString() }); }
      const x = db.get(b.token); if (!x) return J({ error: "gone" }); if (b.action === "stop") { if (b.stop === x.s) db.delete(b.token); return J({ ok: true }); }
      if (b.action === "page") { x.asked = true; return J({ ok: true }); } return J({ kind: x.kind, lines: x.lines, from: x.first_name, at: x.at, aud: x.audience, asked: !!x.asked });
    });
    await c.route(SITE + "**", (r) => { const f = path.join(ROOT, new URL(r.request().url()).pathname); return fs.existsSync(f) ? r.fulfill({ contentType: TYPES[path.extname(f)] || "text/plain", body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: "" }); });
    return c;
  };
  for (const [w, vp] of [["phone", { width: 390, height: 844 }], ["computer", { width: 1200, height: 1000 }]]) for (const [kind, k] of Object.entries(CASES)) {
    const at = `${kind} ${w}`, ctx = await ctxOf(vp), page = await ctx.newPage(); page.setDefaultTimeout(9000); page.on("pageerror", (e) => ok(false, at + ": page error", e.message));
    await page.goto(SITE + `workspace.html?tool=${kind}&stay=1${k.q}`); await page.waitForSelector(".calc-pane:not([hidden])");
    const see = page.locator(".calc-pane:not([hidden]) .c-see"), show = async () => { await page.waitForTimeout(700); if (await see.isVisible()) await see.click(); }; await show();
    if (kind === "vadebt" && await page.locator("[data-try]").count()) { await page.click("#sendBtn"); ok(/once the offer fits/.test(await page.innerText("#sLines")) && !await page.isVisible("#sWho"), at + ": can't send an offer that doesn't fit"); await page.locator("[data-try]").first().click(); await page.waitForTimeout(400); }
    ok((await page.innerText("#sendBtn")).trim() === k.btn, at + ": button", await page.innerText("#sendBtn")); await page.click("#sendBtn"); await page.waitForTimeout(500);
    const state = () => page.$$eval("#sendBox [data-line]", (l) => l.map((x) => [x.dataset.line, x.checked])), s0 = await state();
    ok(JSON.stringify(s0) === JSON.stringify([...k.on.map((x) => [x, true]), ...k.off.map((x) => [x, false])]), at + ": what starts on and off", s0);
    const txt = await page.innerText("#sendBox"); ok(!/NaN|undefined|Infinity|null|\$-|—|!/.test(txt), at + ": clean text", txt.match(/.{30}(NaN|undefined|Infinity|null|\$-|—|!).{20}/));
    ok(await page.isVisible("#sReach") === !k.family, at + ": asks for the agent only on agent sends");
    await page.click("#sMake"); ok(/first name/.test(await page.innerText("#sStatus")), at + ": needs a first name");
    await page.fill("#sMe", "Sam"); if (!k.family) { await page.click("#sMake"); ok(/agent's name/.test(await page.innerText("#sStatus")), at + ": needs the agent"); await page.fill("#sName", "Jenna Ross"); await page.fill("#sReach", "303555"); await page.click("#sMake"); ok(/10 digits/.test(await page.innerText("#sStatus")), at + ": checks the phone"); await page.fill("#sReach", w === "phone" ? "(303) 555-0142" : "jenna@example.com"); }
    await page.click("#sLines summary"); if (OUT) await page.locator("#sendBox").screenshot({ path: `${OUT}/box-${kind}-${w}.png` });
    ok(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 0, at + ": fits the screen");
    const prev = await page.innerText("#sLines .sp"); await page.click("#sMake"); await page.waitForSelector(".s-made");
    const sent = calls.filter((c) => c.action === "create").pop(), raw = JSON.stringify(sent); ok(JSON.stringify(Object.keys(sent.lines)) === JSON.stringify(k.on), at + ": only the lines left on are sent", sent.lines); ok(!k.secret.test(raw), at + ": nothing private leaves the page", raw.match(k.secret));
    ok(k.family ? !("agent_name" in sent) : sent.agent_name === "Jenna Ross", at + ": agent details", raw);
    const links = await page.$$eval(".s-made a.btn", (l) => l.map((a) => a.href)), url = await page.inputValue("#sUrl"); ok(links.some((h) => (k.family ? /^sms:\?&body=/ : w === "phone" ? /^sms:\+13035550142\?&body=Hi%20Jenna/ : /^sms:\?&body=Hi%20Jenna/).test(h)) && links.some((h) => (k.family || w === "phone" ? /^mailto:\?subject=/ : /^mailto:jenna@example\.com\?subject=/).test(h)) && links.every((h) => decodeURIComponent(h).includes(url)), at + ": text and email links", links);
    await page.click("#sCopy"); ok(await page.evaluate(() => navigator.clipboard.readText()) === url, at + ": copy");
    if (OUT) await page.locator("#sendBox").screenshot({ path: `${OUT}/made-${kind}-${w}.png` });
    // The other person, on their own device
    const c2 = await ctxOf(vp), p2 = await c2.newPage(); p2.on("pageerror", (e) => ok(false, at + ": reader page error", e.message)); await p2.goto(url); await p2.waitForSelector(".sp"); const got = await p2.innerText(".sp"), src = await p2.content();
    ok(calls[calls.length - 1].own === false, at + ": counts as opened"); ok(k.title.test(got) && /Sam sent you this/.test(got), at + ": their page", got.slice(0, 200)); ok(got.replace(/\s+/g, " ") === prev.replace(/\s+/g, " "), at + ": the preview is the same page", [prev, got]);
    ok(!k.secret.test(got) && !/Jenna|555-0142/.test(src), at + ": nothing private on their page"); ok(!await p2.$("input, select, textarea"), at + ": read only"); ok(/Not a pre-approval/.test(got) && /NMLS #2179191/.test(got) && /Equal Housing Lender/.test(got), at + ": disclosures");
    ok(!!k.pay === /360 payments/.test(got) && (!k.pay || /APR/.test(got)), at + ": loan details only with a payment"); ok(await p2.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, at + ": their page fits"); if (OUT) await p2.screenshot({ path: `${OUT}/page-${kind}-${w}.png`, fullPage: true });
    if (!k.family) { await p2.click("[data-ask]"); await p2.waitForSelector("text=Stephanie will be in touch"); ok(calls[calls.length - 1].action === "page", at + ": ask for my page"); } else ok(!/own buyers/.test(got), at + ": no agent offer for family");
    // Every line on: still clean, and a payment brings its loan details
    for (const x of k.off) await page.check(`[data-line="${x}"]`); const all = await page.innerText("#sLines .sp"); ok(!/NaN|undefined|Infinity|null|\$-|0% down,/.test(all) && (kind === "close" || /payments/.test(all) && /APR/.test(all)), at + ": every line on", all); if (OUT) await page.locator("#sendBox").screenshot({ path: `${OUT}/all-${kind}-${w}.png` });
    ok(await page.isVisible("#sMake") && !await page.$(".s-made"), at + ": a change needs a new link");
    if (kind === "vadebt") { await page.uncheck('[data-line="credit"]'); ok(!await page.isChecked('[data-line="net"]') && await page.isDisabled('[data-line="net"]'), at + ": what the seller keeps goes with the credit, since it gives it away"); }
    // Stop sharing
    await page.reload(); await page.waitForSelector(".calc-pane:not([hidden])"); await show(); await page.click("#sendBtn"); await page.click("[data-stop]"); await page.waitForFunction(() => /no longer works/.test(document.querySelector("#sStatus").textContent)); await p2.reload(); await p2.waitForSelector("h1"); ok(/isn't available/.test(await p2.innerText("body")), at + ": stopped");
    // Send to someone else, then the Talk form's own human check still loads
    await page.click("#sClose"); await page.click("#sendOther"); ok(!await page.isVisible("#sReach") && /someone else/.test(await page.innerText("#sHead")), at + ": someone else asks for no contact");
    await page.click("#talkBtn"); await page.waitForTimeout(300); ok(await page.evaluate(() => talkTs) === "tok", at + ": the Talk form's human check still works"); ok(/Save a link for myself/.test(await page.getAttribute("#linkBtn", "title")), at + ": renamed link button");
    if (OUT && !k.family) await page.locator("#nextSteps").screenshot({ path: `${OUT}/next-${kind}-${w}.png` });
    await ctx.close(); await c2.close();
  }
  // Calculators without a send list, client links and Compare homes don't show it
  const ctx = await ctxOf({ width: 1200, height: 900 }), p = await ctx.newPage(); for (const q of ["tool=heloc", "tool=homes", "tool=aff"]) { await p.goto(SITE + "workspace.html?" + q); await p.waitForTimeout(500); ok(!await p.isVisible("#sendBtn"), q + ": no send button"); }
  await browser.close(); console.log(fail ? `${fail} of ${n} failed` : `all ${n} passed`); process.exit(fail ? 1 : 0);
})();
