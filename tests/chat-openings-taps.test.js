// Run: node tests/chat-openings-taps.test.js   (free: no AI; nothing live is touched)
// Opens the corner chat as each kind of website page would and taps every choice: an answer appears at once, with no AI call and no human check.
const { chromium } = require("playwright"), fs = require("fs"), path = require("path"), ROOT = path.join(__dirname, "..");
const C = "https://compare.thatmortgagecouple.com", W = "https://www.thatmortgagecouple.com", { OPENINGS, openingFor } = require("../chat-openings.js");
const PAGES = ["/", "/heloc-loans/", "/rental-equity-loans/", "/blog/debt-consolidation-with-home-equity/", "/mortgage-basics/refinance/", "/mortgage-basics/private-mortgage-insurance/", "/are-you-overpaying/", "/past-clients/", "/mortgage-basics/foreclosure/", "/keep-the-house/", "/reverse-mortgages/", "/renovation-loans/", "/construction-loans/", "/manufactured-home-loans/", "/non-warrantable-condo-loans/", "/loan-programs/va-loans/", "/loan-programs/fha-loans/", "/loan-programs/conventional-loans/", "/loan-programs/usda-loans/", "/loan-programs/jumbo-loans/", "/blog/2027-loan-limits-colorado/", "/loan-programs/fixed-rate-mortgage/", "/loan-programs/interest-only-mortgage/", "/temporary-buydowns/", "/chfa-loans/", "/mortgage-basics/credit/", "/bank-statement-loans/", "/asset-based-loans/", "/cannabis-industry-mortgages/", "/doctor-loans/", "/pilot-loans/", "/itin-and-foreign-national-mortgages/", "/dscr-loans/", "/airbnb-and-short-term-rental-loans/", "/hard-money-loans/", "/1031-exchange/", "/house-hacking/", "/second-homes/", "/first-time-home-buyers/", "/moving-up/", "/buying-together/", "/mortgage-basics/how-much-house-can-i-afford/", "/mortgage-basics/closing-costs/", "/pre-qualify/", "/castle-rock/", "/colorado/", "/for-real-estate-agents/"];
let fail = 0, taps = 0; const bad = (m) => { fail++; console.log("FAIL", m); };
(async () => {
  for (const o of OPENINGS) if (!PAGES.some((p) => openingFor(p).id === o.id)) bad("no page here for " + o.id);
  const b = await chromium.launch(), todo = [...PAGES];
  await Promise.all([390, 320, 400, 390].map(async (width) => {
    const ctx = await b.newContext({ viewport: { width, height: 640 } }); let ai = 0, human = 0;
    await ctx.route("**/*", (r) => { const u = new URL(r.request().url());
      if (u.origin === W) { const at = /^\/calculators\/$/.test(u.pathname) ? "list" : "site"; return r.fulfill({ contentType: "text/html", body: `<body style="margin:0"><iframe style="width:100%;height:630px;border:0" src="${C}/chat.html?embed=1&find=1&look=site&open=page&at=${at}&pg=${encodeURIComponent(u.pathname)}"></iframe>` }); }
      if (u.origin === C) { const f = path.join(ROOT, u.pathname); return fs.existsSync(f) ? r.fulfill({ contentType: /\.js$/.test(f) ? "application/javascript" : "text/html", body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: "" }); }
      if (/jsdelivr/.test(u.host) && fs.existsSync("/tmp/sbjs/package/dist/umd/supabase.js")) return r.fulfill({ contentType: "application/javascript", body: fs.readFileSync("/tmp/sbjs/package/dist/umd/supabase.js") });
      if (/challenges/.test(u.host)) human++; if (/draft-reader/.test(u.pathname)) ai++; return r.abort(); });
    await ctx.addInitScript(() => { try { sessionStorage.clear(); } catch (e) { /* not ours */ } }); // every tap starts a fresh chat
    const page = await ctx.newPage(); page.on("pageerror", (e) => bad("error: " + e.message));
    for (let p; (p = todo.shift());) {
      const o = openingFor(p), n = o.picks ? o.picks.length : 4;
      for (let i = 0; i < Math.max(n, 1); i++) {
        await page.goto(W + p); const f = page.frameLocator("iframe"); await f.locator(".greet .qt").waitFor();
        if (!i) { const t = (await f.locator(".greet").innerText()).split("\n"); if (t[0] !== o.h || (o.s && !t.includes(o.s))) bad(p + " says " + t); if (await f.locator(".chips button").count() !== n) bad(p + " number of choices"); if (await f.locator("#log").evaluate((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollTop > 0)) bad(`${p}: the greeting is out of view at ${width}`); }
        if (!n) continue;
        const b1 = f.locator(".chips button").nth(i), label = await b1.innerText(); await b1.click({ timeout: 4000 }); taps++;
        const r = await f.locator("#log").evaluate((e) => ({ you: [...e.querySelectorAll(".msg.u")].map((x) => x.textContent).join("|"), got: e.querySelectorAll(".rec,.fcard,.msg.a:not(.greet)").length, wait: e.querySelectorAll(".msg.t").length, text: e.innerText }));
        if (r.you !== label || !r.got || r.wait || /about my numbers/i.test(r.text)) bad(`${p} "${label}": ${JSON.stringify(r).slice(0, 200)}`);
      }
    }
    if (ai || human) bad(`AI ${ai}, human check ${human}`);
  }));
  await b.close(); console.log(fail ? fail + " failed" : `all passed: ${PAGES.length} pages, ${taps} choices, no AI`); process.exit(fail ? 1 : 0);
})();
