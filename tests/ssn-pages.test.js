// Run: node tests/ssn-pages.test.js   (free: no AI; the servers are faked)
// What Compare homes (website) and the Lender finder really send: made-up Social Security numbers are gone, listing numbers and amounts stay (David 2026-12-31).
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, ".."), SITE = "https://compare.thatmortgagecouple.com/";
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml" };
let fail = 0; const ok = (c, m) => { if (!c) fail++; console.log(c ? "ok  " : "FAIL", m); };
const HOME = { is_listing: true, address: "4821 Aspen Ct, Denver, CO", price: 485000, taxes: 3120, taxes_source: "listing", hoa: 0, hoa_source: "none_stated", credit: 0, buydown: "none", seller_offer: "", beds: 3, baths: 2, sqft: 1800, note: "" };
const FAKESB = `window.supabase={createClient(){const u={email:"test@example.com"},q=(t)=>{const o={insert:(r)=>{window.SAVED.push({t,r});return Promise.resolve({})},then:(f)=>f({data:[],error:null})};for(const k of["select","order","limit","eq","maybeSingle","single","delete","gte","in"])o[k]=()=>o;return o};window.SAVED=[];
  return{auth:{getSession:async()=>({data:{session:window.SIGNED?{access_token:"t",user:u}:null}}),getUser:async()=>({data:{user:u}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},from:q,
  rpc:async(n)=>({data:n==="is_staff"?true:n==="staff_lender_directory"?{programs:[{lender:"Sample Bank",program:"Sample loan",status:"active",min_fico:600,max_ltv:90,tags:[],states:[],occupancy:[]}]}:null,error:null}),functions:{invoke:async()=>({data:{}})}}}};`;
(async () => {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1100, height: 900 } }), sent = [];
  await ctx.addInitScript(() => { window.turnstile = { render: (el, o) => { setTimeout(() => o.callback("tok"), 30); return 1; }, reset() {} }; if (location.pathname.includes("lenders")) window.SIGNED = true; });
  await ctx.route("**/*", (r) => {
    const u = new URL(r.request().url()), f = path.join(ROOT, u.pathname), json = (o) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, body: JSON.stringify(o) });
    if (r.request().url().startsWith(SITE)) return fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ contentType: TYPES[path.extname(f)] || "text/plain", body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: "" });
    if (u.pathname.includes("supabase-js")) return r.fulfill({ contentType: "application/javascript", body: FAKESB });
    if (/draft-reader|lender-ask/.test(u.pathname)) {
      if (r.request().method() === "OPTIONS") return json({});
      const j = JSON.parse(r.request().postData()); sent.push(j);
      return json(j.mode === "listing" ? { home: HOME } : j.mode === "address" ? { on: true } : j.mode === "parse" ? { filters: { tags: [] }, needs_answer: true, note: "" } : { answer: "Sample Bank may fit.", matched: 1, used: 1, picks: [] });
    }
    return r.abort();
  });
  const p = await ctx.newPage(); p.on("pageerror", (e) => ok(false, "page error: " + e.message));
  await p.goto(SITE + "workspace.html?tool=homes&stay=1"); await p.waitForSelector('[data-act="paste"]', { timeout: 15000 });
  await p.click('[data-act="paste"]'); await p.fill("#chmPaste", "4821 Aspen Ct, Denver, CO 80202-1234 $485,000 MLS #202512345 agent 303-555-0123. My social is 123 45 6789"); await p.click('[data-act="readpaste"]');
  await p.waitForFunction(() => document.querySelector("[data-bnote]") || document.body.innerText.includes("Aspen"), null, { timeout: 15000 }); await p.waitForTimeout(600);
  const l = sent.find((x) => x.mode === "listing") || {};
  ok(l.text === "4821 Aspen Ct, Denver, CO 80202-1234 $485,000 MLS #202512345 agent 303-555-0123. My social is [removed]", "Compare homes sends: " + l.text);
  sent.length = 0;
  const q = await ctx.newPage(); q.on("pageerror", (e) => ok(false, "page error: " + e.message));
  await q.goto(SITE + "lenders.html"); await q.waitForSelector("#askBox", { timeout: 15000 }); await q.waitForTimeout(500);
  await q.fill("#askBox", "SSN 123456789, 690 score, $650,000 home, loan 585000, who allows this?"); await q.click("#askBtn"); await q.waitForSelector("#askOut .ans", { timeout: 15000 }); await q.waitForTimeout(300);
  const want = "SSN [removed], 690 score, $650,000 home, loan 585000, who allows this?";
  ok(sent.length === 2 && sent.every((x) => x.question === want), "Lender finder sends: " + sent.map((x) => x.mode + ": " + x.question).join(" | "));
  const saved = await q.evaluate(() => JSON.stringify(window.SAVED)); ok(saved.includes("690 score") && !/123456789/.test(saved), "Lender finder saves the search without it");
  await b.close(); console.log(fail ? `${fail} FAILED` : "All passed"); process.exit(fail ? 1 : 0);
})();
