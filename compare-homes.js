/* "Compare homes" (David 2026-12-19): the buyer adds screenshots or photos of the listings they like (or pastes listing
 * text). draft-reader "listing" mode reads each one (price, taxes, HOA, seller offers) and throws the picture away.
 * We ask only for what's missing, then show each home's monthly payment and cash to close side by side, using one of the
 * loan options on their comparison and the page's own math (analyze(): MI, closing costs from the fee template,
 * prepaids, seller credit, buydowns). Our estimates: home insurance 0.55% of the price, taxes 0.80% when not shown.
 *
 * Where: client links (a "Compare homes" tab/card, see drawTabs) and the staff workspace (same tab; staff can also turn
 * a home into its own loan option). Only on purchase files with a Loan comparison.
 * Saved (numbers only, never pictures): client links through draft-reader "homes" mode, staff straight to compare_homes
 * (supabase/024_compare_homes.sql). Uses the workspace page's globals: $, sb, file, state, analyze, LETTERS, COLORS,
 * activeCalc, isRefiFile, current, clientToken, SUPABASE_URL, SUPABASE_KEY, renderCards, render, activate. */
(function () {
  const FN = SUPABASE_URL + "/functions/v1/draft-reader";
  const INS_PCT = 0.55, TAX_PCT = 0.80, MAX_HOMES = 6, MAX_PICS = 12;
  // David 2026-12-20: new construction in Colorado usually runs about 1.1% a year in taxes
  const NEW_CO_TAX_PCT = 1.1;
// Social Security numbers out of typed text: same filter as the website chat (tests/chat-ssn.test.js keeps every copy the same)
const SSN = /\d{3}-\d{2}-\d{4}|\d{3}(?:[ \t\u00A0._\u2010-\u2015\u2212-]{1,3}\d{2}[ \t\u00A0._\u2010-\u2015\u2212-]{1,3}|\/\d{2}\/|-\d{2})\d{4}|\d{9}/g;
const noSsn = (t, put) => String(t).replace(SSN, (m, i, s) => {
  const before = s.slice(0, i), after = s.slice(i + m.length);
  return /\d$/.test(before) || /^\d/.test(after) || (!/^\d{3}-\d{2}-/.test(m) && (/\$\s*$|\d[.,]$/.test(before) || /^[.,]\d/.test(after))) ? m : put;
});
// Home listings: numbers labeled as a listing, MLS or parcel number, and web addresses, are left alone
const HOME_IDS = /(https?:\/\/\S+|(?:www\.)?(?:zillow|redfin|realtor|homes|trulia)\.com\S*|\b(?:mls|listing|parcel|property|apn|zpid|recolorado|ires)(?:[\s®#:.]|\b(?:mls|id|number|num|no)\b)*[\d-]+)/gi;
const noSsnHome = (t, put) => String(t ?? "").split(HOME_IDS).map((x, i) => i % 2 ? x : noSsn(x, put)).join("");
  const isCO = (a) => /,\s*(CO|Colorado)\b/i.test(a || "");
  const taxPct = (h) => (h && h.new_build && isCO(h.address) ? NEW_CO_TAX_PCT : TAX_PCT);
  const ls = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } } };
  const esc = (x) => String(x ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const money = (v) => "$" + Math.round(+v || 0).toLocaleString("en-US");
  // The client link's token (the page sets tmcClientToken a moment after it first draws the tabs)
  const token = () => window.tmcClientToken || (typeof clientToken !== "undefined" ? clientToken : null);
  const isClient = () => document.body.classList.contains("readonly") && !!token();
  // The website version (workspace.html?tool=homes): anyone, nothing saved on our side
  const isPub = () => document.body.classList.contains("homes-pub");
  const isStaff = () => document.body.classList.contains("staff") && !document.body.classList.contains("readonly");
  const staffDev = () => ls.get("tmc_staff_device") === "1" || new URLSearchParams(location.search).get("notrack") === "1";

  let agentOn = false, agentBusy = false, addrOn = null, addrBusy = false, whatOpen = false, typeOpen = false, foundId = null, addrRest = "";
  // Website: a quick hello to Stephanie before the parts that cost money (David 2026-12-27). helloNeed: lookups ask first;
  // helloAsk: the card is up ("lookup" or "read"); helloAddr: the address waiting for it; hv: what they typed in the card.
  let helloNeed = false, helloAsk = "", helloAddr = "", helloBusy = false, helloMsg = "", hv = {};
  let guest = null; // Decide together's "Add a home" sheet, while it is up
  let homes = [], loan = 0, view = "add", show = "both", loadedFor = null, saveTimer = null, msg = "", pasteOpen = false, nextId = 1, batchNo = 0, addTo = null, preSent = {};

  /* ---------- Where the loan options come from ---------- */
  const cmpCalc = () => (typeof file !== "undefined" && file && file.calcs.find((c) => c.kind === "compare")) || null;
  // Runs fn with the Loan comparison's numbers on `state` (they're already there when it's the open tab)
  function withCompare(fn) {
    const c = cmpCalc(); if (!c) return null;
    if (activeCalc() === c) return fn();
    const keep = { ...state };
    Object.assign(state, JSON.parse(JSON.stringify(c.data)));
    try { return fn(); } finally { for (const k of Object.keys(state)) if (!(k in keep)) delete state[k]; Object.assign(state, keep); }
  }
  // Shown only on purchase files that have a Loan comparison
  window.tmcHomesOk = function () {
    try { return !!cmpCalc() && (isPub() || (!isRefiFile() && (isClient() || isStaff()))); } catch (e) { return false; }
  };

  /* ---------- The math for one home ---------- */
  const BD_YEARS = { "1-0": 1, "2-1": 2, "3-2-1": 3 };
  // Most a seller can pay toward the buyer's costs, as a % of the price (Fannie/Freddie by down payment, FHA 6%, VA 4%)
  function capPct(s) {
    const ltv = 1 - (+s.downPct || 0) / 100;
    if (s.type === "fha") return 6;
    if (s.type === "va") return 4;
    return ltv > 0.9 ? 3 : ltv > 0.75 ? 6 : 9;
  }
  function homeScenario(h, base) {
    const s = JSON.parse(JSON.stringify(base));
    const price = +h.price || 0;
    s.home = { price, taxes: +h.taxes || 0, insurance: Math.round(price * INS_PCT / 100), hoa: +h.hoa || 0, taxPct: price ? (+h.taxes || 0) / price * 100 : null, insPct: INS_PCT };
    const cap = Math.round(price * capPct(s) / 100);
    s.bd = BD_YEARS[h.buydown] || (h.credit && h.credit_use === "rate" ? 2 : 0);
    s.credit = Math.min(+h.credit || 0, cap);
    s.amt2 = 0;
    // A seller buydown with no dollar amount: the seller pays for it
    if (s.bd && BD_YEARS[h.buydown] && !(+h.credit > 0)) { s.credit = 0; const r0 = analyze(s); s.credit = Math.min(Math.round(r0.bdCost), cap); }
    return { s, capped: (+h.credit || 0) > cap ? capPct(s) : 0 };
  }
  function results() {
    return withCompare(() => {
      const opts = state.scenarios || []; if (!opts.length) return null;
      if (loan >= opts.length) loan = 0;
      const base = opts[loan];
      const list = homes.filter((h) => h.status === "ok" && h.price > 0).map((h) => {
        const { s, capped } = homeScenario(h, base);
        return { h, r: analyze(s), capped };
      });
      return { opts: opts.map((o, i) => ({ i, name: o.name, rate: o.rate, downPct: o.downPct, type: o.type, term: o.term })), list };
    });
  }

  /* ---------- "See my whole plan with this home" (David 2026-12-19) ----------
     The Loan comparison's own home becomes this one (price, taxes, insurance, HOA, seller credit or buydown on every
     option), so the comparison and Future Refinance follow it. On a client link it's only on their screen: Stephanie's
     saved plan never changes; she sees which home they picked and can use it with one tap. */
  function planWith(data, h) {
    const d = JSON.parse(JSON.stringify(data)), price = +h.price || 0;
    const insPct = d.insPct != null && +d.insPct > 0 ? +d.insPct : INS_PCT;
    Object.assign(d, { price, taxes: +h.taxes || 0, hoa: +h.hoa || 0, insurance: Math.round(price * insPct / 100), taxPct: price ? (+h.taxes || 0) / price * 100 : d.taxPct, insPct, scAll: null });
    d.scenarios = (d.scenarios || []).map((sc) => { const b = { ...sc }; delete b.home; const { s: x } = homeScenario(h, b); delete x.home; return x; });
    return d;
  }
  const planKey = (h) => h ? [h.address || "", h.price, h.taxes, h.hoa, h.credit, h.credit_use, h.buydown].join("|") : "";
  let planOn = "";
  // The welcome's "picture yourself at <address>" (workspace.html drawHello): only a real street address, only when the plan uses that home
  window.tmcPlanAddress = () => { const h = isClient() && window.tmcMine && tmcMine.usesHome() ? planHome() : null, a = h ? String(h.address || "").split(",")[0].trim() : ""; return /^\d+\S*\s+\S/.test(a) ? a : ""; };
  function planHome() { return homes.find((h) => h.inplan && h.status === "ok" && h.price > 0) || null; }
  // Other calculators (Cost of waiting, Rent vs buy...) that have a home price take this home too
  function calcWith(data, h) {
    const d = JSON.parse(JSON.stringify(data)), price = +h.price || 0;
    // A calculator with a home price box gets the home, also when its price was left blank (Cash to close, David 2026-12-20)
    if (!("price" in d)) return d;
    d.price = price;
    // no taxes on the listing: calculators that estimate from a % of price (taxPct) start blank so they estimate
    if ("taxes" in d) d.taxes = +h.taxes || ("taxPct" in d ? "" : 0);
    if ("insurance" in d) d.insurance = "insPct" in d ? Math.round(price * (+d.insPct || INS_PCT / 100)) : Math.round(price * INS_PCT / 100);
    if ("escAuto" in d && d.escAuto !== false) d.escrow = "";
    if ("hoa" in d) d.hoa = +h.hoa || 0;
    return d;
  }
  // Puts home h into every tab of the file (compare + calculators)
  function applyAll(h) {
    for (const c of file.calcs) c.data = c.kind === "compare" ? planWith(c.data, h) : calcWith(c.data, h);
    showCalc();
  }
  // Client links: the home they picked becomes part of "My version" (my-version.js), beside Stephanie's plan
  function syncPlan(first) {
    if (!isClient() || !cmpCalc() || !window.tmcMine) return;
    const h = planHome(), key = planKey(h);
    if (key === planOn) return;
    planOn = key;
    tmcMine.home(h, { planWith, calcWith, name: h ? shortName(h, homes.indexOf(h)) : "" }, first === true);
    if (window.tmcHello) tmcHello();
  }
  // They typed their own price or started over: no home in the plan anymore
  window.tmcHomesLeavePlan = function () { homes.forEach((x) => { x.inplan = false; }); planOn = ""; queueSave(); };
  window.tmcHomesUsePlan = function (h) { homes.forEach((x) => { x.inplan = x === h; }); planOn = planKey(h); queueSave(); };
  /* A little drawing of each home (David 2026-12-19): we never keep the screenshot, so the reader notes a few facts
     (style, stories, garage, porch, color) and we draw it in our line style with the teal roofline. */
  const LOOK_COLORS = { white: "#F4F1EA", gray: "#D3D7DB", blue: "#C9D6E2", tan: "#EAD9C2", brown: "#CDB49A", red: "#E2B8AE", green: "#CFDCC8", yellow: "#F0E1A8", black: "#8E969E" };
  const LOOK_ORDER = ["blue", "tan", "green", "gray", "yellow", "red"];
  function lookOf(h, i) {
    const l = h.look || {};
    return { style: ["house", "ranch", "townhome", "condo"].includes(l.style) ? l.style : "house", stories: Math.min(Math.max(+l.stories || 0, 0), 3),
      garage: Math.min(Math.max(+l.garage || 0, 0), 3), porch: !!l.porch, color: LOOK_COLORS[l.color] ? l.color : LOOK_ORDER[(i || 0) % LOOK_ORDER.length] };
  }
  function houseSvg(h, i, w) {
    const o = lookOf(h, i), c = LOOK_COLORS[o.color], base = 74;
    const multi = o.style === "townhome" || o.style === "condo";
    const st = o.stories || (o.style === "ranch" ? 1 : multi ? 2 : 1), wide = o.style === "ranch";
    const W = multi ? 64 : wide ? 70 : 54, gw = multi ? 0 : o.garage >= 2 ? 28 : o.garage ? 22 : 0;
    const x0 = (120 - W - gw) / 2, hh = o.style === "condo" ? 52 : st >= 3 ? 52 : st === 2 ? 40 : 26, top = base - hh;
    const flat = o.style === "condo", peak = top - (flat ? 0 : multi ? 12 : 18);
    let g = `<path d="M4 ${base} H116" stroke="#BDBDBD"/><path d="M6 ${base} q4 -9 8 0 q4 -9 8 0" fill="#DDEFE6"/>`;
    if (gw) {
      const gx = x0 + W, gy = base - 22;
      g += `<path d="M${gx} ${gy} H${gx + gw} V${base} H${gx}" fill="${c}"/><path d="M${gx - 2} ${gy} L${gx + gw / 2} ${gy - 8} L${gx + gw + 2} ${gy}" stroke="#3CC0C1" stroke-width="2.4"/>`
        + `<rect x="${gx + 4}" y="${gy + 8}" width="${gw - 8}" height="${base - gy - 8}" fill="#fff"/><path d="M${gx + 4} ${gy + 13} H${gx + gw - 4} M${gx + 4} ${gy + 18} H${gx + gw - 4}" stroke-width="1"/>`;
    } else g += `<path d="M100 ${base} q4 -9 8 0" fill="#DDEFE6"/>`;
    g += `<rect x="${x0}" y="${top}" width="${W}" height="${hh}" fill="${c}"/>`;
    if (flat) g += `<path d="M${x0 - 3} ${top} H${x0 + W + 3}" stroke="#3CC0C1" stroke-width="3"/>`;
    else g += `<path d="M${x0} ${top} L${x0 + W / 2} ${peak + 3} L${x0 + W} ${top}" fill="${c}"/><path d="M${x0 - 5} ${top + 2} L${x0 + W / 2} ${peak} L${x0 + W + 5} ${top + 2}" stroke="#3CC0C1" stroke-width="3"/>`;
    const win = (x, y) => `<rect x="${x}" y="${y}" width="9" height="9" fill="#fff"/><path d="M${x + 4.5} ${y} V${y + 9} M${x} ${y + 4.5} H${x + 9}" stroke-width="1"/>`;
    if (multi) { // two units side by side, each with a door
      g += `<path d="M${x0 + W / 2} ${top} V${base}" stroke-width="1.6"/>`;
      [x0 + 4, x0 + W / 2 + 4].forEach((x) => { g += `<rect x="${x}" y="${base - 15}" width="9" height="15" fill="#fff"/>` + win(x + 13, base - 16); for (let r = 1; r < Math.max(st, flat ? 3 : 2); r++) g += win(x + 2, base - 16 - r * 14) + win(x + 15, base - 16 - r * 14); });
    } else {
      const dx = x0 + W / 2 - 5;
      g += `<rect x="${dx}" y="${base - 15}" width="10" height="15" fill="#fff"/>` + win(x0 + 7, base - 16) + win(x0 + W - 16, base - 16);
      for (let r = 1; r < st; r++) g += win(x0 + 7, base - 16 - r * 14) + win(x0 + W / 2 - 4.5, base - 16 - r * 14) + win(x0 + W - 16, base - 16 - r * 14);
      if (o.porch) g += `<path d="M${dx - 9} ${base - 19} H${dx + 19} M${dx - 7} ${base - 19} V${base} M${dx + 17} ${base - 19} V${base}" stroke-width="1.6"/>`;
    }
    return `<svg class="chm-draw" viewBox="0 ${multi || st >= 3 ? 6 : 14} 120 ${multi || st >= 3 ? 72 : 64}" width="${w}" height="${Math.round(w * (multi || st >= 3 ? 72 : 64) / 120)}" aria-hidden="true" fill="none" stroke="#1B2A3A" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${g}</svg>`;
  }
  const LOOK_WORDS = (h, i) => {
    const o = lookOf(h, i), l = h.look || {};
    const st = { house: "", ranch: "Ranch", townhome: "Townhome", condo: "Condo" }[o.style];
    return [st, !st && l.stories ? `${l.stories} ${l.stories === 1 ? "story" : "stories"}` : "", o.garage ? `${o.garage}-car garage` : "", o.porch ? "front porch" : "", l.color && l.color !== "unknown" ? l.color : ""].filter(Boolean);
  };
  function lookEdit(h, i) {
    const o = lookOf(h, i), sel = (k, opts) => `<select data-h="${h.id}" data-look="${k}" aria-label="${k}">${opts.map(([v, t]) => `<option value="${v}"${String(o[k]) === String(v) ? " selected" : ""}>${t}</option>`).join("")}</select>`;
    return `<details class="chm-look"><summary>Not quite right? Change the look</summary><div class="chm-lk">
      ${sel("style", [["house", "House"], ["ranch", "Ranch"], ["townhome", "Townhome"], ["condo", "Condo"]])}
      ${sel("stories", [[1, "1 story"], [2, "2 stories"], [3, "3 stories"]])}
      ${sel("garage", [[0, "No garage"], [1, "1-car garage"], [2, "2-car garage"], [3, "3-car garage"]])}
      ${sel("color", Object.keys(LOOK_COLORS).map((k) => [k, k[0].toUpperCase() + k.slice(1)]))}
      <label class="chm-lkp"><input type="checkbox" data-h="${h.id}" data-look="porch"${o.porch ? " checked" : ""}> Porch</label></div></details>`;
  }
  const HOUSE = '<svg viewBox="1.2 1.5 28 28" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 25H10V18.6"/><path d="M8.2 19L17 11.2 25.8 19"/><path d="M23.8 18.6V25h3"/><path d="M21.2 13.6V10.6h2.2V15.6"/><path d="M22.3 8.6c-.9-.8.9-1.4 0-2.4s.6-1.4 0-2"/><path d="M12.6 25v-5h2.8v5"/><rect x="17.6" y="19.4" width="2.8" height="2.8" fill="currentColor" stroke="none"/></svg>';
  function usePlan(h) {
    homes.forEach((x) => { x.inplan = x === h; });
    syncPlan(); queueSave();
  }

  /* ---------- Website: the loan the visitor picks (type, down payment, our estimated rate) ---------- */
  const PUB_TYPES = [["conv", "Conventional"], ["fha", "FHA"], ["va", "VA"]], PUB_DOWN = { conv: 20, fha: 3.5, va: 0 };
  let pub = { type: "conv", down: 20, rate: 0, rateTyped: false };
  const pubEst = () => (typeof rateEst === "function" ? rateEst(pub.type === "conv" ? "conv30" : pub.type) : null);
  const pubRate = () => (pub.rateTyped && pub.rate > 0 ? pub.rate : (pubEst() || {}).rate || 6.875);
  // Conventional mortgage insurance by down payment (a typical good-credit figure, % a year; none at 20% down)
  const pubMi = () => pub.type !== "conv" ? 0 : pub.down >= 20 ? 0 : pub.down >= 15 ? 0.25 : pub.down >= 10 ? 0.4 : pub.down >= 5 ? 0.55 : 0.75;
  function pubScenario() {
    if (!isPub()) return;
    const label = (PUB_TYPES.find((x) => x[0] === pub.type) || PUB_TYPES[0])[1];
    const base = JSON.parse(JSON.stringify((state.scenarios && state.scenarios[0]) || {}));
    ["home", "credit", "bd", "amt2", "sample"].forEach((k) => delete base[k]);
    Object.assign(base, { name: `${label} 30-year fixed, ${+pub.down}% down`, type: pub.type, term: 30, rate: pubRate(), points: 0, fees: 1495, downPct: +pub.down, mi: pubMi() });
    state.scenarios = [base]; loan = 0;
  }
  function pubLoanHtml() {
    const e = pubEst();
    return `<div class="chm-loan pub"><div class="chm-lh"><b>Your loan</b><span>Change these to see how each home changes</span></div>
      <div class="chm-pt" role="group" aria-label="Loan type">${PUB_TYPES.map(([k, t]) => `<button type="button" class="chm-pill" data-ptype="${k}" aria-pressed="${pub.type === k}">${t}</button>`).join("")}</div>
      <div class="chm-pf"><label>Down payment<span><input type="number" inputmode="decimal" min="0" max="100" step="0.5" data-pdown="1" value="${+pub.down}">%</span></label>
      <label>Interest rate<span><input type="number" inputmode="decimal" min="1" max="15" step="0.125" data-prate="1" value="${pubRate()}">%</span></label></div>
      <p class="chm-pnote">30-year fixed. ${pub.rateTyped ? "Using the rate you entered." : e ? `Our estimated rate for this week, assuming 780+ credit. Not a quote; your rate depends on your situation.` : "An example rate, not a quote."}${pub.type === "conv" && pub.down < 20 ? " Includes estimated mortgage insurance." : ""}</p></div>`;
  }

  /* ---------- Reading a picture or pasted text ---------- */
  function loadImg(f) {
    return new Promise((ok, no) => {
      const url = URL.createObjectURL(f), im = new Image();
      im.onload = () => { ok(im); setTimeout(() => URL.revokeObjectURL(url), 1000); };
      im.onerror = () => { URL.revokeObjectURL(url); no(new Error("open")); };
      im.src = url;
    });
  }
  // A JPEG no bigger than the AI reads anyway. A very tall screenshot is cut into up to 4 pieces so its words stay readable.
  function shrink(im, sx, sy, sw, sh, max) {
    const k = Math.min(1, max / Math.max(sw, sh)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k));
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(im, sx, sy, sw, sh, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.82);
  }
  function pieces(im) {
    const w = im.naturalWidth, h = im.naturalHeight;
    if (h <= w * 2.4) return [shrink(im, 0, 0, w, h, 1568)];
    const n = Math.min(4, Math.ceil(h / (w * 2))), step = Math.ceil(h / n), out = [];
    for (let i = 0; i < n; i++) { const y = i * step; out.push(shrink(im, 0, y, w, Math.min(step + 40, h - y), 1568)); }
    return out;
  }
  /* ---------- Website visitors: "I'm human" check (Turnstile) before the first read ---------- */
  const TS_KEY = "0x4AAAAAAGbkbApInf63ml_s";
  const pubSession = (() => { try { let v = sessionStorage.getItem("tmc_homes_sess"); if (!v) { v = crypto.randomUUID(); sessionStorage.setItem("tmc_homes_sess", v); } return v; } catch (e) { return crypto.randomUUID(); } })();
  let tsTok = "", tsWidget = null, pubVerified = false, pubFirst = null;
  // ?hello=1 on the website page: try the "say hi first" step before it is switched on for everyone (HOMES_HELLO_FIRST)
  const HELLO_PREV = /[?&]hello=1\b/.test(location.search);
  // This browser's own code for "already said hi" (David 2026-12-27: per browser, not per internet connection), kept between visits
  const homesBrowser = (() => { try { let v = localStorage.getItem("tmc_homes_browser"); if (!v) { v = crypto.randomUUID(); localStorage.setItem("tmc_homes_browser", v); } return v; } catch (e) { return pubSession; } })();
  function tsLoad() {
    if (window.turnstile) { tsRender(); return; }
    window.tmcHomesTs = tsRender;
    const sc = document.createElement("script"); sc.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?onload=tmcHomesTs&render=explicit"; sc.async = true; document.head.appendChild(sc);
  }
  function tsRender() {
    const el = document.getElementById("chmTs"); if (!el || tsWidget !== null || !window.turnstile) return;
    tsWidget = window.turnstile.render(el, { sitekey: TS_KEY, appearance: "interaction-only", action: "homes",
      callback: (t) => { tsTok = t; }, "expired-callback": () => { tsTok = ""; }, "error-callback": () => { tsTok = ""; } });
  }
  async function waitHuman() { for (let i = 0; i < 60 && !pubVerified && !tsTok; i++) await new Promise((ok) => setTimeout(ok, 250)); }
  async function pubPost(payload) {
    await waitHuman();
    const r = await fetch(FN, { method: "POST", headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: "Bearer " + SUPABASE_KEY },
      body: JSON.stringify({ mode: "listing", public: true, session: pubSession, turnstile: pubVerified ? "" : tsTok, hello_preview: HELLO_PREV || undefined, browser: homesBrowser, ...payload }) });
    const j = await r.json().catch(() => ({ error: "server" }));
    if (j && j.home) pubVerified = true;
    if (j && j.error === "human_check") { pubVerified = false; tsTok = ""; try { if (window.turnstile && tsWidget !== null) window.turnstile.reset(tsWidget); } catch (e) { /* fine */ } }
    return j;
  }
  // The first read of a visit carries the check; pictures picked together wait for it, then go at once
  async function pubCall(payload) {
    if (!pubVerified && pubFirst) await pubFirst.catch(() => null);
    if (!pubVerified) { const p = pubPost(payload); pubFirst = p; return p; }
    return pubPost(payload);
  }
  async function callReader(payload) {
    if (payload.text) payload = { ...payload, text: noSsnHome(payload.text, "[removed]") };
    if (isPub()) return pubCall(payload);
    if (isClient()) {
      const r = await fetch(FN, { method: "POST", headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: "Bearer " + SUPABASE_KEY },
        body: JSON.stringify({ mode: "listing", token: token(), visitor: ls.get("tmc_v") || null, staff_device: staffDev(), ...payload }) });
      return r.json().catch(() => ({ error: "server" }));
    }
    const { data, error } = await sb.functions.invoke("draft-reader", { body: { mode: "listing", ...payload } });
    if (error) { let j = null; try { j = await error.context.json(); } catch (e) { /* no body */ } return j || { error: "server" }; }
    return data || { error: "server" };
  }
  const ERR = { limit: "That's all the listings we can read here for today. You can still type a home in.", busy: "We're busy right now. Try again in a minute, or type it in.",
    gone: "This plan isn't shared anymore.", human_check: "Please finish the quick \"I'm human\" check below, then try this one again.", off: "Reading pictures is turned off right now. You can type a home in.", too_big: "That picture is too big. Try a screenshot instead." };
  async function read(h, payload) {
    h.status = "reading"; draw();
    let j;
    try { j = await callReader(payload); } catch (e) { j = { error: "server" }; }
    if (j && j.home) {
      const x = j.home;
      if (!x.is_listing) { h.status = "err"; h.err = "This doesn't look like a home listing."; }
      else Object.assign(h, { status: "ok", address: x.address, price: x.price, taxes: x.taxes, taxes_source: x.taxes_source, hoa: x.hoa, hoa_source: x.hoa_source,
        credit: x.credit, credit_use: x.offer_choice ? "" : "costs", offer_choice: x.offer_choice, buydown: x.buydown === "other" ? "none" : x.buydown, other_offer: x.buydown === "other",
        seller_offer: x.seller_offer, beds: x.beds, baths: x.baths, sqft: x.sqft, note: x.note, est_taxes: false, look: x.look || null, new_build: !!x.new_build });
      if (h.status === "ok") { h.parts = [snap(h)]; combine(); }
    } else if (j && j.error === "hello") { h.status = "hello"; h.pay = payload; helloAsk = helloAsk || "read"; helloNeed = true; }
    else { h.status = "err"; h.err = ERR[j && j.error] || "We couldn't read this one. Try a clearer screenshot, or type it in."; }
    if (!homes.some((x) => x.status === "reading") && homes.length > MAX_HOMES) { homes = homes.slice(0, MAX_HOMES); msg = `Up to ${MAX_HOMES} homes at a time. We kept the first ${MAX_HOMES}.`; }
    draw(); queueSave();
  }

  /* ---------- Two screenshots of the same home become one home ----------
     On Redfin or Zillow the address is at the top and the taxes / HOA further down, so a buyer often sends two
     screenshots of one home. We put them together when: the buyer tapped "Another screenshot of this home", the
     street address matches, or two pictures picked together sit next to each other and one of them has no address
     (unless their prices disagree). "Not the same home? Split" undoes it. */
  const READ_KEYS = ["address", "price", "taxes", "taxes_source", "hoa", "hoa_source", "credit", "credit_use", "offer_choice", "buydown", "other_offer", "seller_offer", "beds", "baths", "sqft", "note", "thumb", "look", "new_build"];
  const snap = (h) => { const o = {}; READ_KEYS.forEach((k) => { o[k] = h[k]; }); return o; };
  const street = (a) => (a || "").split(",")[0].toLowerCase().replace(/[^a-z0-9 ]/g, " ")
    .replace(/\b(street|st|avenue|ave|road|rd|drive|dr|lane|ln|court|ct|place|pl|boulevard|blvd|way|circle|cir|terrace|ter|trail|trl|parkway|pkwy|unit|apt)\b/g, " ").replace(/\s+/g, " ").trim();
  const clash = (a, b) => a.price > 0 && b.price > 0 && Math.abs(a.price - b.price) > 0.01 * Math.max(a.price, b.price);
  const TAXR = ["none", "site_estimate", "listing"], HOAR = ["not_shown", "none_stated", "listing"];
  function mergeInto(g, h) {
    if (!g.address && h.address) g.address = h.address;
    ["price", "beds", "baths", "sqft"].forEach((k) => { if (!(+g[k] > 0) && +h[k] > 0) g[k] = h[k]; });
    if (!g.ans_taxes && TAXR.indexOf(h.taxes_source) > TAXR.indexOf(g.taxes_source)) { g.taxes = h.taxes; g.taxes_source = h.taxes_source; }
    if (!g.ans_hoa && HOAR.indexOf(h.hoa_source) > HOAR.indexOf(g.hoa_source)) { g.hoa = h.hoa; g.hoa_source = h.hoa_source; }
    if (+h.credit > (+g.credit || 0)) { g.credit = h.credit; g.offer_choice = h.offer_choice; g.credit_use = h.credit_use; }
    if ((!g.buydown || g.buydown === "none") && h.buydown && h.buydown !== "none") g.buydown = h.buydown;
    g.other_offer = !!(g.other_offer || h.other_offer); g.new_build = !!(g.new_build || h.new_build);
    if (h.seller_offer && !(g.seller_offer || "").includes(h.seller_offer)) g.seller_offer = g.seller_offer ? g.seller_offer + " · " + h.seller_offer : h.seller_offer;
    g.note = ""; // "only a price is shown" and the like no longer hold once the pictures are put together
    if (!g.thumb) g.thumb = h.thumb;
    const known = (l) => (l && l.style && l.style !== "unknown" ? 2 : 0) + (l && l.color && l.color !== "unknown" ? 1 : 0);
    if (!g.look_fix && known(h.look) > known(g.look)) g.look = h.look;
    if (h.buyer_note && !(g.buyer_note || "").includes(h.buyer_note)) g.buyer_note = ((g.buyer_note ? g.buyer_note + " · " : "") + h.buyer_note).slice(0, 300);
    g.parts = (g.parts || [snap(g)]).concat(h.parts || [snap(h)]);
  }
  function combine() {
    for (let i = 0; i < homes.length; i++) {
      const h = homes[i];
      if (h.status !== "ok" || !h.pic || h.solo) continue;
      let g = null;
      if (h.addTo) g = homes.find((x) => x.id === h.addTo && x.status === "ok") || null;
      if (!g && street(h.address)) g = homes.slice(0, i).find((x) => x.status === "ok" && street(x.address) === street(h.address) && !clash(x, h)) || null;
      if (!g && h.batch) {
        const p = homes[i - 1];
        if (p && p.status === "ok" && p.batch === h.batch && !p.solo && (!street(h.address) || !street(p.address)) && !clash(p, h)) g = p;
      }
      if (!g || g === h) continue;
      mergeInto(g, h); homes.splice(i, 1); i--;
    }
  }
  function split(g) {
    const i = homes.indexOf(g); if (i < 0 || !g.parts || g.parts.length < 2) return;
    homes.splice(i, 1, ...g.parts.map((p) => ({ ...p, id: nextId++, status: "ok", pic: true, solo: true, parts: [p] })));
  }
  async function addFiles(files) {
    msg = "";
    const list = [...files], b = list.length > 1 ? ++batchNo : 0, target = addTo; addTo = null;
    for (const f of list) {
      if (homes.length >= MAX_PICS || (!target && !b && homes.length >= MAX_HOMES)) { msg = `Up to ${MAX_HOMES} homes at a time. Remove one to add another.`; break; }
      const h = { id: nextId++, status: "reading", pic: true, batch: b, addTo: target }; homes.push(h); draw();
      let imgs;
      try { const im = await loadImg(f); imgs = pieces(im); h.thumb = shrink(im, 0, 0, im.naturalWidth, Math.min(im.naturalHeight, im.naturalWidth * 1.6), 240); }
      catch (e) { h.status = "err"; h.err = "We couldn't open that picture. Try a screenshot (a .jpg or .png)."; draw(); continue; }
      read(h, imgs.length > 1 ? { images: imgs } : { image: imgs[0] }); // the picture goes to the reader and nowhere else
    }
    draw();
  }

  /* ---------- What's still missing: one question at a time ---------- */
  const shortName = (h, i) => (h.address || "").split(",")[0].trim() || `Home ${i + 1}`;
  function questions() {
    const q = [];
    homes.forEach((h, i) => {
      if (h.status !== "ok") return;
      if (!(h.price > 0)) q.push({ h, i, k: "price" });
      else if (h.taxes_source === "none" && !h.ans_taxes) q.push({ h, i, k: "taxes" });
      else if (h.hoa_source === "not_shown" && !h.ans_hoa) q.push({ h, i, k: "hoa" });
      else if (h.credit > 0 && !h.credit_use) q.push({ h, i, k: "use" });
    });
    return q;
  }
  function qHtml(x) {
    const nm = `<b>${esc(shortName(x.h, x.i))}:</b> `;
    if (x.k === "price") return `<p>${nm}we couldn't find the price. What's the asking price?</p><div class="chm-qin"><span>$</span><input type="number" inputmode="numeric" min="0" step="1000" data-money data-qin="price" aria-label="Asking price"><button type="button" data-qa="price">OK</button></div>`;
    if (x.k === "taxes") { const est = Math.round(x.h.price * taxPct(x.h) / 100); return `<p>${nm}the listing doesn't show property taxes. Do you know them?</p><div class="chm-chips"><button type="button" data-qa="taxes-est">Use our estimate (${money(est / 12)}/mo)</button><button type="button" data-qa="taxes-type">I'll type it</button></div><div class="chm-qin" hidden data-qbox="taxes"><span>$</span><input type="number" inputmode="numeric" min="0" step="100" data-money data-qin="taxes" aria-label="Property taxes per year"><em>/yr</em><button type="button" data-qa="taxes">OK</button></div>`; }
    if (x.k === "hoa") return `<p>${nm}the listing doesn't say if there's an HOA. Is there one?</p><div class="chm-chips"><button type="button" data-qa="hoa-no">No HOA</button><button type="button" data-qa="hoa-type">Yes, I'll type it</button><button type="button" data-qa="hoa-unsure">Not sure</button></div><div class="chm-qin" hidden data-qbox="hoa"><span>$</span><input type="number" inputmode="numeric" min="0" step="5" data-money data-qin="hoa" aria-label="HOA dues per month"><em>/mo</em><button type="button" data-qa="hoa">OK</button></div>`;
    return `<p>${nm}the seller is offering ${money(x.h.credit)}. How would you like to use it?</p><div class="chm-chips"><button type="button" data-qa="use-costs">Toward closing costs</button><button type="button" data-qa="use-rate">Lower my payment (rate buydown)</button></div>`;
  }
  function answer(a, box) {
    const x = questions()[0]; if (!x) return;
    const h = x.h, val = (k) => +((box.querySelector(`[data-qin="${k}"]`) || {}).value || 0);
    if (a === "price") { const v = val("price"); if (v < 10000) return; h.price = Math.round(v); }
    else if (a === "taxes-est") { h.taxes = Math.round(h.price * taxPct(h) / 100); h.est_taxes = true; h.ans_taxes = true; }
    else if (a === "taxes-type" || a === "hoa-type") { const b = box.querySelector(`[data-qbox="${a.split("-")[0]}"]`); b.hidden = false; b.querySelector("input").focus(); return; }
    else if (a === "taxes") { const v = val("taxes"); if (!(v > 0)) return; h.taxes = Math.round(v); h.est_taxes = false; h.ans_taxes = true; }
    else if (a === "hoa-no" || a === "hoa-unsure") { h.hoa = 0; h.ans_hoa = true; h.hoa_unsure = a === "hoa-unsure"; }
    else if (a === "hoa") { const v = val("hoa"); if (!(v >= 0)) return; h.hoa = Math.round(v); h.ans_hoa = true; }
    else if (a === "use-costs" || a === "use-rate") h.credit_use = a === "use-rate" ? "rate" : "costs";
    draw(); queueSave();
  }

  const homeKey = (h) => (h.address || "") + "|" + h.price;
  /* ---------- Saving the list (numbers only) ---------- */
  function savable(res) {
    const by = new Map(((res && res.list) || []).map((x) => [x.h, x.r]));
    return homes.filter((h) => h.status === "ok" && h.price > 0).map((h) => {
      const r = by.get(h);
      return { address: noSsnHome(h.address, "[removed]"), price: h.price, taxes: h.taxes || 0, hoa: h.hoa || 0, credit: h.credit || 0, credit_use: h.credit_use === "rate" ? "rate" : "costs",
        buydown: h.buydown || "none", seller_offer: h.seller_offer || "", est_taxes: !!h.est_taxes, beds: h.beds || 0, baths: h.baths || 0, sqft: h.sqft || 0,
        pay: r ? Math.round(r.total) : 0, cash: r ? Math.round(r.cashToClose) : 0, pinned: !!h.pinned, inplan: !!h.inplan, look: h.look || null, buyer_note: noSsnHome(h.buyer_note, "[removed]").trim().slice(0, 300), new_build: !!h.new_build };
    });
  }
  function fromSaved(list) {
    return (list || []).map((x) => ({ id: nextId++, status: "ok", ...x, taxes_source: x.taxes ? "listing" : "none", hoa_source: "listing", ans_taxes: true, ans_hoa: true, credit_use: x.credit_use || "costs" }));
  }
  function queueSave(send) {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveNow(send), send ? 0 : 1500);
  }
  async function saveNow(send) {
    const res = results(), list = savable(res);
    if (isPub()) { try { localStorage.setItem("tmc_homes_web", JSON.stringify({ homes: list, pub })); } catch (e) { /* private mode */ } return true; }
    if (isClient()) {
      try {
        const r = await fetch(FN, { method: "POST", headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: "Bearer " + SUPABASE_KEY },
          body: JSON.stringify({ mode: "homes", action: "save", token: token(), homes: list, loan, send: !!send, staff_device: staffDev() }) });
        const j = await r.json().catch(() => ({}));
        return !!j.ok;
      } catch (e) { return false; }
    }
    if (isStaff() && typeof current !== "undefined" && current && current.id) {
      const now = Date.now();
      const { error } = await sb.from("compare_homes").upsert({ comparison_id: current.id, homes: list, loan, visitor: "staff", updated_at: new Date(now).toISOString(), notified_at: new Date(now + 1000).toISOString() }, { onConflict: "comparison_id" });
      return !error;
    }
    return false;
  }
  // "Get pre-approved for this home": emails Stephanie right away with this home and its numbers
  async function preapprove(h, btn) {
    btn.disabled = true; btn.textContent = "Sending…";
    const res = results(), r = res && res.list.find((x) => x.h === h);
    const home = savable(res).find((x) => x.address === noSsnHome(h.address, "[removed]") && x.price === h.price);
    let ok = false;
    try {
      const resp = await fetch(FN, { method: "POST", headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: "Bearer " + SUPABASE_KEY },
        body: JSON.stringify({ mode: "homes", action: "preapprove", token: token(), home, loan, homes: savable(res), staff_device: staffDev() }) });
      const j = await resp.json().catch(() => ({})); ok = !!j.ok;
    } catch (e) { ok = false; }
    if (ok) { preSent[homeKey(h)] = true; msg = `Thanks! Stephanie has your pre-approval request for ${shortName(h, homes.indexOf(h))} and will reach out soon.`; }
    else msg = "Couldn't send just now. Please try again, or call or text Stephanie at (303) 931-6776.";
    void r; draw();
  }
  let loading = null; // asked twice at once (the page and Decide together): both wait for the one read
  function loadSaved() { const p = loading = Promise.all([loading, readSaved()]).then(() => { if (loading === p) loading = null; }); return p; }
  async function readSaved() {
    const key = isPub() ? "web" : isClient() ? "c:" + token() : isStaff() && typeof current !== "undefined" && current ? "s:" + current.id : "new";
    if (key === loadedFor) return;
    loadedFor = key; homes = []; loan = 0; view = "add"; msg = "";
    let row = null;
    try {
      if (isPub()) {
        const v = JSON.parse(localStorage.getItem("tmc_homes_web") || "null");
        if (v && v.pub && PUB_DOWN[v.pub.type] !== undefined) pub = { type: v.pub.type, down: Math.min(100, Math.max(0, +v.pub.down || 0)), rate: +v.pub.rate || 0, rateTyped: !!v.pub.rateTyped };
        pubScenario();
        row = v && Array.isArray(v.homes) ? { homes: v.homes.slice(0, MAX_HOMES), loan: 0 } : null;
      } else if (isClient()) {
        const r = await fetch(FN, { method: "POST", headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: "Bearer " + SUPABASE_KEY }, body: JSON.stringify({ mode: "homes", action: "load", token: token() }) });
        row = await r.json().catch(() => null);
      } else if (key !== "new") {
        const { data } = await sb.from("compare_homes").select("homes, loan").eq("comparison_id", current.id).maybeSingle();
        row = data;
      }
    } catch (e) { row = null; }
    agentOn = !!(row && row.agent_on);
    if (row && Array.isArray(row.homes) && row.homes.length) { homes = fromSaved(row.homes); loan = Number.isInteger(row.loan) ? row.loan : 0; view = "compare"; }
    paintIntro(); syncPlan(true);
  }
  // Client links, under the answer: their own homes with payment and cash to close (David 2026-12-22). One slim line until they add one.
  function paintIntro() {
    const el = document.getElementById("introHomes"); if (!el || el.hidden || !isClient()) return;
    const res = results(), L = res ? [...res.list].sort((a, b) => (b.h.pinned ? 1 : 0) - (a.h.pinned ? 1 : 0)) : [];
    let html;
    if (!L.length) html = `<button type="button" class="hm-add" data-hmadd="1">${HOUSE}<b>Shopping for a home?</b><span>Compare ›</span></button>`;
    else {
      // Rank by the question picked at the top when it applies to homes (cash to close); otherwise by payment. Money only, never the home itself.
      const m = typeof matterNow === "function" && withCompare(matterNow) === "cash" ? "cash" : "pay", M = HOME_MATTERS[m], O = HOME_MATTERS[m === "cash" ? "pay" : "cash"], R = homeRank(L, m), many = L.length > 1 && R.ties < L.length;
      html = `<div class="hm-top"><h2>Your homes</h2><button type="button" class="hm-l" data-hmadd="1">+ Add a home</button></div><div class="hm-c">${L.slice(0, 4).map((x, i) => `<button type="button" class="hm-h${many && R.win[i] ? " win" : ""}">${houseSvg(x.h, homes.indexOf(x.h), 60)}<span class="hm-n"><b>${esc(nameOf(x))}</b><small>${money(O.f(x))}${m === "cash" ? "/mo" : " to close"}</small></span><span class="hm-p"><b>${money(R.v[i])}</b><i>${m === "cash" ? " to close" : "/mo"}</i>${many ? `<small>${R.win[i] ? (m === "cash" ? "Least cash" : "Lowest payment") : ""}</small>` : ""}</span></button>`).join("")}</div>
        <button type="button" class="hm-l">${L.length > 4 ? `See all ${L.length} homes` : L.length > 1 ? "Compare side by side" : "See the details"} ›</button>`;
    }
    if (el._html !== html) { el._html = html; el.innerHTML = html; }
  }
  let paintT = 0;
  window.tmcHomesPaint = () => { clearTimeout(paintT); paintT = setTimeout(paintIntro, 60); }; // the plan's numbers or question changed
  // Called by the page once a client link has drawn: brings their saved homes forward into the header card
  window.tmcHomesPeek = async function () {
    try { if (isClient() && window.tmcHomesOk() && !document.body.classList.contains("chm-open")) await loadSaved(); } catch (e) { /* the slim line stays */ paintIntro(); }
  };

  /* ---------- Staff: turn a home into its own loan option ---------- */
  function makeOption(h) {
    const c = cmpCalc(); if (!c) return;
    if (activeCalc() !== c) activate(c.id);
    if (state.scenarios.length >= 4) { msg = "The comparison has 4 options already. Remove one first, then try again."; draw(); return; }
    const { s } = homeScenario(h, state.scenarios[Math.min(loan, state.scenarios.length - 1)]);
    // Copying an option that already has a home's street in its name swaps that street out (David 2026-12-20)
    let base = String(s.name || "Option");
    const tags = [s.home_tag, ...homes.map((x, i) => shortName(x, i))].filter(Boolean);
    for (let again = true; again;) { again = false; for (const t of tags) if (base.endsWith(" - " + t)) { base = base.slice(0, -(t.length + 3)); again = true; } }
    s.home_tag = shortName(h, homes.indexOf(h));
    s.name = base + " - " + s.home_tag;
    state.scenarios.push(s);
    renderCards(); render();
    msg = `Added “${s.name}” as option ${LETTERS[state.scenarios.length - 1]} in the Loan comparison.`;
    draw();
  }

  /* ---------- Drawing ---------- */
  const css = document.createElement("style");
  css.textContent = `.chm { position: fixed; inset: 0; z-index: 2147483001; background: rgba(27,42,58,.45); display: none; align-items: flex-start; justify-content: center; overflow: auto; -webkit-overflow-scrolling: touch }
body.chm-open { overflow: hidden } body.chm-open .chm { display: flex }
.chm-box { background: var(--bg, #F5F0E8); width: min(980px, 100%); min-height: 100%; position: relative; font-size: 15px; color: var(--navy, #1B2A3A) }
@media (min-width: 760px) { .chm { padding: 28px 16px } .chm-box { min-height: 0; border-radius: 18px; box-shadow: 0 20px 60px rgba(0,0,0,.25) } }
.chm-head { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; gap: 10px; padding: 14px 16px 10px; background: var(--bg, #F5F0E8); border-bottom: 1px solid var(--line, #E6DED1) }
@media (min-width: 760px) { .chm-head { border-radius: 18px 18px 0 0; padding: 18px 24px 12px } }
.chm-head { flex-wrap: wrap }
.chm-steps { flex-basis: 100%; display: flex; align-items: center; gap: 1px; overflow-x: auto; margin-top: 2px; scrollbar-width: none }
.chm-steps > span { color: #9aa5ad; font-size: 14px }
.chm-steps button { flex: none; display: inline-flex; align-items: center; gap: 5px; border: 0; background: none; padding: 5px 7px; border-radius: 999px; font: inherit; font-size: 13px; font-weight: 600; color: #1f7f80; cursor: pointer; white-space: nowrap }
.chm-steps button b { width: 20px; height: 20px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: 11.5px; background: #E3F6F6; color: #1f7f80 }
.chm-steps button[aria-current] { background: var(--navy, #1B2A3A); color: #fff } .chm-steps button[aria-current] b { background: var(--teal, #3CC0C1); color: #fff }
.chm-steps button:disabled { color: #9aa5ad; cursor: default } .chm-steps button:disabled b { background: #ece7de; color: #9aa5ad }
.chm-what { background: #fff; border: 1px solid var(--line, #E6DED1); border-left: 4px solid var(--teal, #3CC0C1); border-radius: 12px; padding: 10px 14px; margin: 0 0 14px; font-size: 14.5px }
.chm-what ul { margin: 6px 0; padding-left: 20px } .chm-what li { margin: 3px 0 } .chm-what p { margin: 4px 0 0; color: var(--muted, #55606A) }
.chm-lh { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; width: 100% } .chm-lh b { font-family: Lora, Georgia, serif; font-size: 17px }
.chm-lh span { color: var(--muted, #55606A); font-size: 13px }
.chm-lps { display: flex; gap: 8px; width: 100%; margin-top: 6px }
.chm-lp { flex: 1; min-width: 0; display: flex; align-items: center; justify-content: center; gap: 8px; padding: 9px 6px; border-radius: 12px; border: 2px solid var(--line, #E6DED1); background: #fff; font: inherit; font-weight: 700; font-size: 15px; color: var(--navy, #1B2A3A); cursor: pointer }
.chm-lp .tag { width: 30px; height: 30px; border-radius: 50%; background: var(--c); color: #fff; display: inline-flex; align-items: center; justify-content: center; font-size: 16px; flex: none }
.chm-lp[aria-pressed="true"] { border-color: var(--navy, #1B2A3A); background: #EEF6F6; box-shadow: 0 0 0 2px rgba(60,192,193,.35) }
@media (max-width: 420px) { .chm-lp .nm { display: none } }
.chm-lname { display: flex; align-items: center; gap: 8px; margin-top: 8px; font-weight: 600; font-size: 14px; width: 100% }
.chm-lname .tag { width: 20px; height: 20px; border-radius: 50%; color: #fff; font-size: 11.5px; display: inline-flex; align-items: center; justify-content: center; flex: none }
.chm-sw { display: flex; align-items: center; gap: 8px; flex-wrap: nowrap; margin: 0 0 6px; font-size: 13px; color: var(--muted, #55606A) }
.chm-sw[hidden] { display: none } .chm-swc { margin-left: auto; white-space: nowrap } .chm-sw .chm-btn { white-space: nowrap; flex: none }
@media (max-width: 420px) { .chm-swc { display: none } .chm-sw .chm-btn { margin-left: auto } }
.chm-swt { white-space: nowrap; background: var(--teal, #3CC0C1); color: #fff; font-weight: 700; border-radius: 999px; padding: 4px 10px; transition: opacity .4s, transform .4s; animation: chmNudge 1.6s ease-in-out 2 }
.chm-swt.gone { opacity: 0; transform: translateX(10px); pointer-events: none }
@keyframes chmNudge { 0%, 100% { transform: none } 50% { transform: translateX(6px) } }
.chm-btn.sm { padding: 6px 12px; font-size: 13.5px }
.chm-tw.can-swipe:not(.at-end) { box-shadow: inset -14px 0 12px -12px rgba(27,42,58,.25) }
.chm-pre { border: 0; background: var(--teal, #3CC0C1); color: #fff; font: inherit; font-weight: 700; font-size: 13px; border-radius: 10px; padding: 7px 10px; cursor: pointer; white-space: normal; line-height: 1.2 }
.chm-pre:disabled { opacity: .6 } .chm-pre-ok { color: #1f7a4d; font-weight: 700; font-size: 13px; white-space: normal }
.chm-t .pre td { text-align: center; border-bottom: 0 }
@media (max-width: 640px) {
  .chm-t { font-size: 13.5px; width: auto; min-width: 100% }
  .chm-t th, .chm-t td { padding: 7px 7px }
  .chm-t th:first-child, .chm-t td:first-child { min-width: 84px; max-width: 96px; width: 92px; font-size: 13px }
  .chm-t thead th { font-size: 13.5px; min-width: 112px; max-width: 124px; width: 118px }
  .chm-t td:not(:first-child) { min-width: 112px; max-width: 124px; width: 118px }
}
.chm-head h2 { margin: 0; flex: 1; font-family: Lora, Georgia, serif; font-weight: 600; font-size: 22px }
.chm-x { width: 40px; height: 40px; border: 0; background: none; font-size: 28px; line-height: 1; cursor: pointer; border-radius: 10px; color: inherit }
.chm-x:hover { background: #e9e3d8 }
.chm-in { padding: 14px 16px calc(24px + env(safe-area-inset-bottom, 0px)) }
@media (min-width: 760px) { .chm-in { padding: 18px 24px 24px } }
.chm-in p { line-height: 1.45 } .chm-lead { margin: 0 0 12px; color: var(--muted, #55606A) }
.chm-btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; border: 0; border-radius: 999px; padding: 12px 18px; font: inherit; font-weight: 700; cursor: pointer; text-decoration: none }
.chm-btn.teal { background: var(--teal, #3CC0C1); color: #fff } .chm-btn.navy { background: var(--navy, #1B2A3A); color: #fff }
.chm-btn.out { background: #fff; color: var(--navy, #1B2A3A); box-shadow: inset 0 0 0 1.5px var(--navy, #1B2A3A) }
.chm-btn:disabled { opacity: .45; cursor: default } .chm-btn.wide { width: 100% }
.chm-link { background: none; border: 0; padding: 6px 4px; font: inherit; font-weight: 700; color: #1f7f80; cursor: pointer; text-decoration: underline; text-underline-offset: 3px }
.chm-add { display: grid; gap: 6px; max-width: 520px }
.chm-alt { display: flex; flex-wrap: wrap; gap: 4px 14px; justify-content: center }
.chm-addr label { display: block; font-weight: 700; font-size: 14px; margin-bottom: 6px }
.chm-addr-r { display: flex; gap: 8px } .chm-addr-r input { flex: 1; min-width: 0; border: 1px solid var(--line, #E6DED1); border-radius: 12px; padding: 10px 12px; font: inherit; font-size: 16px }
.chm-addr-r .chm-btn { width: auto; white-space: nowrap; padding-left: 16px; padding-right: 16px }
.chm-ag { background: #fff; border: 2px solid #3CC0C1; box-shadow: 0 0 0 4px rgba(60,192,193,.13); border-radius: 16px; padding: 12px 14px; margin: 14px 0 }
.chm-ag.on { border: 1px solid var(--line, #E6DED1); box-shadow: none; display: flex; gap: 10px; align-items: center; padding: 10px 12px }
.chm-agr { display: flex; gap: 10px; align-items: center }
.chm-agav { width: 40px; height: 40px; border-radius: 50%; flex: none; display: grid; place-items: center; background: #C9D3DC; color: #1B2A3A; font: 600 15px var(--font-display, Lora, Georgia, serif); border: 2px solid #3CC0C1; overflow: hidden }
.chm-agav img { width: 100%; height: 100%; object-fit: cover }
.chm-agt { flex: 1; font-size: 14px; line-height: 1.35; color: var(--muted, #55606A) } .chm-agt b { display: block; color: var(--navy, #1B2A3A); font-size: 15.5px }
.chm-ag.on .chm-agt b { display: inline; font-size: 14px }
.chm-sw2 { width: 52px; height: 30px; border-radius: 99px; background: #cfc8bc; border: 0; position: relative; flex: none; cursor: pointer; padding: 0; transition: background .15s }
.chm-sw2 i { position: absolute; left: 3px; top: 3px; width: 24px; height: 24px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.2); transition: left .15s }
.chm-sw2.on { background: #3CC0C1 } .chm-sw2.on i { left: 25px } .chm-sw2:disabled { opacity: .6 }
.chm-sw2:focus-visible { outline: 3px solid #1f7f80; outline-offset: 2px }
.chm-agl { list-style: none; margin: 10px 0 0; padding: 0; font-size: 14px }
.chm-agl li { padding: 2px 0 2px 22px; position: relative } .chm-agl li::before { position: absolute; left: 2px; font-weight: 700 }
.chm-agl li.y::before { content: "✓"; color: #1f7f80 } .chm-agl li.n::before { content: "✕"; color: #a0522d }
.chm-agf { font-size: 13px; color: var(--muted, #55606A); margin: 8px 0 0; line-height: 1.4 } .chm-agf b { color: var(--navy, #1B2A3A) }
@media (prefers-reduced-motion: reduce) { .chm-sw2, .chm-sw2 i { transition: none } }
.chm-paste textarea { width: 100%; min-height: 120px; border: 1px solid var(--line, #E6DED1); border-radius: 12px; padding: 10px; font: inherit; font-size: 16px; box-sizing: border-box }
.chm-thumbs { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; margin: 14px 0 }
.chm-th { background: #fff; border: 1px solid var(--line, #E6DED1); border-radius: 12px; padding: 8px; font-size: 13px; position: relative; min-width: 0 }
.chm-th img, .chm-th .chm-ph { display: block; width: 100%; height: 96px; object-fit: cover; object-position: top; border-radius: 8px; background: #e8edf0 }
.chm-th .chm-ph { display: flex; align-items: center; justify-content: center; color: #7d909e; font-size: 30px }
.chm-th b { display: block; margin-top: 6px; overflow-wrap: anywhere } .chm-th .ok { color: #1f7a4d } .chm-th .wait { color: #1f7f80 } .chm-th .bad { color: #9a3412; font-weight: 400 }
.chm-th .chm-pics { display: block; font-size: 12px; color: #55606A; margin-top: 2px }
.chm-th .chm-link.sm { display: block; font-size: 12.5px; padding: 4px 0 0; text-align: left; min-height: 0 }
.plan-home-note { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin: 0 0 12px; padding: 8px 16px 8px 12px; border-radius: 14px; background: #E6F6F6; border: 0; color: var(--navy, #1B2A3A); font-size: 15px; line-height: 1.35 }
.plan-home-note .phb-i { flex: none; width: 30px; height: 30px; border-radius: 50%; background: var(--teal, #3CC0C1); color: var(--navy, #1B2A3A); display: grid; place-items: center; font-weight: 800 }
.plan-home-note .phb-t { flex: 1 1 200px }
.plan-home-note .phb-b { border: 0; border-radius: 999px; background: var(--navy, #1B2A3A); color: #fff; font: inherit; font-size: 14px; font-weight: 700; padding: 7px 14px; cursor: pointer; white-space: nowrap }
.plan-home-note .phb-btns { display: flex; gap: 8px; align-items: center }
.plan-home-note .phb-x { border: 0; background: none; color: var(--muted, #55606A); font: inherit; font-size: 14px; font-weight: 600; text-decoration: underline; cursor: pointer }
@media print { .plan-home-note { display: none !important } }
.chm-plan { font-size: 13.5px; text-align: center; line-height: 1.25 }
.plan-home-note .phb-i svg { width: 20px; height: 20px }
.chm-hd { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 2px; height: 100% }
.chm-t thead th { vertical-align: top !important; text-align: center !important; height: 1px }
.chm-t thead th:first-child { text-align: left !important }
.chm-hd .chm-hn { flex: 1 1 auto; display: flex; align-items: flex-end; justify-content: center }
.chm-hd .chm-pin { margin: 0 0 6px !important }
.chm-t tr.grp.nx td { background: var(--teal, #3CC0C1); color: var(--navy, #1B2A3A); font-weight: 800; padding-top: 9px; padding-bottom: 9px }
.chm-t tr.pre.nx td { background: #E6F6F6; padding-top: 10px; padding-bottom: 10px; border-bottom: 1px solid #fff }
.chm-t tr.pre.nx td:first-child { background: #E6F6F6 }
.chm-nxl { font-weight: 700; color: var(--navy, #1B2A3A) }
.chm-useplan { display: inline-flex; flex-direction: column; align-items: center; gap: 3px; border: 0; background: var(--navy, #1B2A3A); color: #fff; font: inherit; font-weight: 700; font-size: 13px; line-height: 1.2; border-radius: 12px; padding: 8px 10px; cursor: pointer; white-space: normal; box-shadow: 0 3px 10px -4px rgba(27,42,58,.6) }
.chm-useplan svg { color: var(--teal, #3CC0C1) }
.chm-tip { display: flex; align-items: center; gap: 10px; width: 100%; text-align: left; border: 1.5px solid var(--teal, #3CC0C1); background: #E6F6F6; color: var(--navy, #1B2A3A); border-radius: 14px; padding: 9px 12px; margin: 0 0 12px; font: inherit; font-size: 14px; line-height: 1.3; cursor: pointer }
.chm-tip svg { flex: none; color: var(--teal-d, #2a8f90) } .chm-tip i { margin-left: auto; font-style: normal; font-weight: 800; font-size: 18px; color: var(--teal-d, #2a8f90); animation: chmBob 1.4s ease-in-out infinite }
@keyframes chmBob { 50% { transform: translateY(3px) } }
/* the "what to screenshot" demo: three screenshots flash, fly over and fill in one home */
.chm-demo { display: flex; align-items: center; justify-content: center; gap: 10px; padding: 4px 0 8px }
.dm-ph { position: relative; width: 116px; height: 132px; border: 3px solid var(--navy, #1B2A3A); border-radius: 16px; background: #fff; overflow: hidden; flex: none }
.dm-s { position: absolute; inset: 8px 7px; border-radius: 8px; background: #F3EEE8; padding: 7px; font-size: 11px; line-height: 1.25; display: flex; flex-direction: column; justify-content: center; gap: 3px; opacity: 0; animation: 9s ease-in-out infinite }
.dm-s b { font-size: 12px; color: var(--navy, #1B2A3A) } .dm-s span { color: var(--muted, #55606A) }
.dm-s .dm-img { display: block; height: 40px; border-radius: 5px; background: linear-gradient(160deg, #9fd8d8, #3CC0C1) }
.dm-s.s1 { animation-name: dmS1 } .dm-s.s2 { animation-name: dmS2 } .dm-s.s3 { animation-name: dmS3 }
.dm-flash { position: absolute; inset: 0; background: #fff; opacity: 0; animation: dmFlash 3s linear infinite; pointer-events: none }
.dm-ar { font-size: 22px; font-weight: 800; color: var(--teal, #3CC0C1) }
.dm-home { width: 128px; flex: none; border: 1.5px solid var(--teal, #3CC0C1); border-radius: 14px; background: #fff; padding: 8px 9px; display: flex; flex-direction: column; gap: 3px; font-size: 12px; color: var(--navy, #1B2A3A) }
.dm-home .dm-hi { color: var(--teal-d, #2a8f90) } .dm-home b { font-size: 12.5px }
.dm-home .l { opacity: .15; animation: 9s linear infinite; color: #1f7a4d; font-weight: 700 }
.dm-home .l1 { animation-name: dmL1 } .dm-home .l2 { animation-name: dmL2 } .dm-home .l3 { animation-name: dmL3 }
@keyframes dmS1 { 0% { opacity: 0; transform: scale(.92) } 4%, 22% { opacity: 1; transform: none } 30%, 100% { opacity: 0; transform: translateX(70px) scale(.5) } }
@keyframes dmS2 { 0%, 33% { opacity: 0; transform: scale(.92) } 37%, 55% { opacity: 1; transform: none } 63%, 100% { opacity: 0; transform: translateX(70px) scale(.5) } }
@keyframes dmS3 { 0%, 66% { opacity: 0; transform: scale(.92) } 70%, 88% { opacity: 1; transform: none } 96%, 100% { opacity: 0; transform: translateX(70px) scale(.5) } }
@keyframes dmFlash { 0%, 8% { opacity: 0 } 10% { opacity: .9 } 16%, 100% { opacity: 0 } }
@keyframes dmL1 { 0%, 28% { opacity: .15 } 31%, 97% { opacity: 1 } 100% { opacity: .15 } }
@keyframes dmL2 { 0%, 61% { opacity: .15 } 64%, 97% { opacity: 1 } 100% { opacity: .15 } }
@keyframes dmL3 { 0%, 94% { opacity: .15 } 96%, 99% { opacity: 1 } 100% { opacity: .15 } }
@media (prefers-reduced-motion: reduce) { .dm-s, .dm-flash, .dm-home .l, .chm-tip i { animation: none } .dm-s.s1 { opacity: 1 } .dm-home .l { opacity: 1 } }
.chm-3 { display: flex; gap: 6px; list-style: none; margin: 4px 0 6px; padding: 0; flex-wrap: wrap; justify-content: center }
.chm-3 li { display: inline-flex; align-items: center; gap: 6px; background: #F3EEE8; border-radius: 999px; padding: 4px 10px 4px 4px; font-size: 13.5px; font-weight: 600; color: var(--navy, #1B2A3A) }
.chm-3 li b { width: 20px; height: 20px; border-radius: 50%; background: var(--teal, #3CC0C1); color: var(--navy, #1B2A3A); display: grid; place-items: center; font-size: 12px }
.chm-what > p { text-align: center }
.chm.inline { position: static; display: block !important; inset: auto; background: none; overflow: visible; z-index: auto; padding: 0 }
.chm.inline .chm-box { width: 100%; min-height: 0; border-radius: 18px; border: 1px solid var(--line, #E6DED1); box-shadow: 0 2px 12px -6px rgba(27,42,58,.3) }
.chm.inline .chm-head { position: static; border-radius: 18px 18px 0 0 } .chm.inline .chm-x { display: none }
.chm-ts { padding: 0 16px 12px } .chm-ts:empty { padding: 0 }
.chm-loan.pub .chm-pt { display: flex; gap: 6px; flex-wrap: wrap; margin: 8px 0 }
.chm-pf { display: flex; gap: 12px; flex-wrap: wrap }
.chm-pf label { display: flex; flex-direction: column; gap: 3px; font-size: 13.5px; font-weight: 600; color: var(--muted, #55606A) }
.chm-pf label span { display: inline-flex; align-items: center; gap: 4px; color: var(--navy, #1B2A3A); font-weight: 700 }
.chm-pf input { width: 92px; font: inherit; font-size: 16px; font-weight: 700; padding: 7px 9px; border: 1px solid var(--line, #E6DED1); border-radius: 10px; background: #fff; color: var(--navy, #1B2A3A) }
.chm-pnote { margin: 8px 0 0; font-size: 13px; color: var(--muted, #55606A) }
.chm-th .chm-rm.ask { width: auto; padding: 0 10px; border-radius: 99px; background: #d93025; color: #fff; font-size: 13px; font-weight: 700 }
.chm-pin { display: inline-flex; align-items: center; gap: 4px; border: 1px solid var(--line, #E3DDD3); background: #fff; color: var(--muted, #55606A); border-radius: 99px; padding: 2px 9px 2px 7px; font: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; margin: 0 auto 5px; white-space: nowrap }
.chm-t th .chm-pin { display: flex; width: max-content }
.chm-pin[aria-pressed=true] { background: var(--teal, #3CC0C1); border-color: var(--teal, #3CC0C1); color: var(--navy, #1B2A3A) }
.chm-pin[aria-pressed=true] svg { fill: currentColor }
.chm-th .chm-pin.th { position: absolute; top: 4px; left: 4px; margin: 0; box-shadow: 0 1px 4px rgba(0,0,0,.18) }
.chm-t th.pinned { box-shadow: inset 0 3px 0 var(--teal, #3CC0C1) }
.chm-th .chm-rm { position: absolute; top: 4px; right: 4px; width: 28px; height: 28px; border-radius: 50%; border: 0; background: rgba(255,255,255,.92); font-size: 18px; line-height: 1; cursor: pointer; color: var(--navy, #1B2A3A) }
.ah-two { display: grid; grid-template-columns: 1fr auto 1fr; gap: 14px; align-items: stretch; margin-bottom: 4px }
.ah-or { align-self: center; font-size: 13px; font-weight: 700; color: #8a949b; background: #EFE8DC; border-radius: 999px; padding: 6px 9px }
.ah-card { background: #fff; border: 1.5px solid var(--line, #E6DED1); border-radius: 16px; padding: 18px; display: flex; flex-direction: column; gap: 10px; min-width: 0 }
.ah-card h3 { font-family: Lora, Georgia, serif; font-size: 19px; font-weight: 600; margin: 0; display: flex; gap: 10px; align-items: center; color: var(--navy, #1B2A3A) }
.ah-ic { flex: none; width: 40px; height: 40px; border-radius: 12px; background: #E3F6F6; color: #1f7f80; display: grid; place-items: center }
.ah-s { margin: 0; font-size: 14px; color: var(--muted, #55606A); line-height: 1.45 }
.ah-card > .chm-btn { width: 100%; margin-top: auto }
.ah-what { align-self: flex-start; font-size: 13.5px }
.ah-in { font: inherit; font-size: 16px; padding: 11px 12px; border: 1.5px solid #D9D0C2; border-radius: 10px; width: 100%; box-sizing: border-box; background: #FFFDF8; color: var(--navy, #1B2A3A) }
.ah-in:focus { outline: 2px solid var(--teal, #3CC0C1); outline-offset: 0 }
.ah-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px } .ah-grid label { font-size: 12.5px; color: var(--muted, #55606A); display: flex; flex-direction: column; gap: 3px; min-width: 0 }
.ah-grid .ah-in { padding: 9px 10px } .ah-grid .full { grid-column: 1 / -1 }
.ah-solo { max-width: 520px; margin: 12px auto 0 } .chm-what { margin-top: 12px }
.ah-quiet { margin: 14px 0 0; text-align: center; font-size: 14px; color: var(--muted, #55606A) } .ah-quiet .chm-link { font-size: 14px }
.ah-rest { margin: 0 0 14px; background: #FFF8EC; border: 1.5px solid #E9B95A; border-radius: 14px; padding: 12px 14px; font-size: 14.5px; line-height: 1.45; color: var(--navy, #1B2A3A) }
.ah-rest-b { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px } .ah-rest-b .chm-btn svg { width: 18px; height: 18px }
.ah-hello { margin: 0 0 16px; background: #fff; border: 2px solid var(--teal, #3CC0C1); border-radius: 16px; padding: 16px 18px; box-shadow: 0 6px 20px rgba(27,42,58,.08) }
.ah-hello h3 { margin: 0 0 6px; font-family: Lora, Georgia, serif; font-size: 21px; color: var(--navy, #1B2A3A) } .ah-hello > p { margin: 0 0 10px; font-size: 15px; line-height: 1.5; color: var(--navy, #1B2A3A) }
.ah-hello .ah-grid { margin-bottom: 4px } .ah-hello .chm-btn { margin-top: 10px } .ah-hello p.ah-s { margin: 6px 0 0 }
.ah-ok { display: flex; gap: 10px; align-items: flex-start; font-size: 12.5px; line-height: 1.45; color: var(--muted, #55606A); margin-top: 10px } .ah-ok input { width: 20px; height: 20px; margin: 1px 0 0; flex: none; accent-color: #167f80 } .ah-ok a { color: #167f80 }
.ah-hint { margin: 8px 0 0; font-size: 13px; color: var(--muted, #55606A) }
.ah-found { margin-top: 14px; background: #fff; border: 1.5px solid var(--teal, #3CC0C1); border-radius: 16px; padding: 14px 16px; display: flex; gap: 12px; align-items: flex-start }
.ah-found b { color: var(--navy, #1B2A3A) } .ah-found .ok { color: #1d7a46; font-weight: 700 } .ah-found p { margin: 4px 0; font-size: 14px; color: var(--muted, #55606A) } .ah-found .chm-btn { margin-top: 6px }
@media (max-width: 640px) { .ah-two { grid-template-columns: 1fr } .ah-or { justify-self: center } }
.chm-priv { font-size: 13px; color: var(--muted, #55606A); margin: 8px 0 0 }
.chm-msg { margin: 10px 0; padding: 8px 12px; border-radius: 10px; background: #fff4ec; color: #7c2d12; font-size: 14px }
.chm-msg.good { background: #e6f4ec; color: #1f5f3f }
.chm-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 10px; margin: 6px 0 12px }
.chm-card { background: #fff; border: 1px solid var(--line, #E6DED1); border-radius: 14px; padding: 10px 12px; font-size: 14px }
.chm-ch { display: flex; align-items: center; gap: 10px; margin-bottom: 2px }
.chm-ch .chm-draw { flex: none }
.chm-tags { display: flex; flex-wrap: wrap; gap: 4px; margin: 0 0 8px }
.chm-tags span { font-size: 12px; background: #F6F1E8; border-radius: 999px; padding: 2px 8px; color: var(--navy, #1B2A3A) }
.chm-look { margin-top: 8px; font-size: 13.5px }
.chm-look summary { color: #1f7f80; font-weight: 600; cursor: pointer }
.chm-lk { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; align-items: center }
.chm-lk select { font: inherit; font-size: 14px; padding: 4px 6px; border: 1px solid var(--line, #E6DED1); border-radius: 8px; background: #fff }
.chm-lkp { display: inline-flex; gap: 4px; align-items: center }
.chm-hd .chm-draw { display: block; margin: 0 auto 2px }
@media print { .chm-look { display: none } }
.chm-bn { display: block; margin-top: 10px; font-size: 13.5px }
.chm-bn span { display: block; color: #1f7f80; font-weight: 600; margin-bottom: 4px }
.chm-bn textarea { width: 100%; box-sizing: border-box; font: inherit; font-size: 16px; padding: 7px 9px; border: 1px solid var(--line, #E6DED1); border-radius: 8px; background: #FFFDF8; resize: vertical; min-height: 44px }
.chm-bn textarea:focus { outline: 2px solid var(--teal, #3CC0C1); outline-offset: 1px }
.chm-hnote { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font-size: 12px; font-weight: 400; color: var(--muted, #55606A); margin-top: 3px; line-height: 1.3 }
.chm-card h3 { margin: 0 0 6px; font-family: Lora, Georgia, serif; font-size: 16px; font-weight: 600 }
.chm-kv { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 3px 0 } .chm-kv > span:first-child { color: var(--muted, #55606A) }
.chm-kv label { display: inline-flex; align-items: center; gap: 2px; font-weight: 600 }
.chm-kv input { width: 96px; text-align: right; border: 1px solid transparent; border-bottom: 1px dashed #b6aa96; background: transparent; font: inherit; font-weight: 600; font-size: 15px; padding: 2px 2px; color: inherit }
.chm-kv input:focus { outline: none; border: 1px solid var(--teal, #3CC0C1); border-radius: 6px; background: #fff }
.chm-kv select { font: inherit; font-size: 14px; border: 1px solid var(--line, #E6DED1); border-radius: 8px; padding: 2px 4px; background: #fff }
.chm-est { font-size: 11px; font-weight: 700; color: #1f7f80; background: #E3F6F6; border-radius: 99px; padding: 1px 7px; margin-left: 4px; white-space: nowrap }
.chm-miss { color: #9a3412; font-weight: 700 } .chm-offer { color: #1f7a4d; font-weight: 700; text-align: right }
.chm-note { font-size: 12.5px; color: var(--muted, #55606A); margin-top: 4px }
.chm-q { background: var(--navy, #1B2A3A); color: #fff; border-radius: 16px; padding: 14px; margin: 4px 0 10px }
.chm-q p { margin: 0 0 10px }
.chm-chips { display: flex; flex-wrap: wrap; gap: 8px }
.chm-chips button { border: 1.5px solid rgba(255,255,255,.55); background: none; color: #fff; border-radius: 999px; padding: 8px 13px; font: inherit; font-size: 14.5px; font-weight: 600; cursor: pointer }
.chm-chips button:first-child { background: var(--teal, #3CC0C1); border-color: var(--teal, #3CC0C1) }
.chm-qin { display: flex; align-items: center; gap: 6px; margin-top: 10px } .chm-qin[hidden] { display: none }
.chm-qin input { width: 150px; border: 0; border-radius: 10px; padding: 9px 10px; font: inherit; font-size: 16px }
.chm-qin button { border: 0; border-radius: 999px; background: var(--teal, #3CC0C1); color: #fff; padding: 9px 16px; font: inherit; font-weight: 700; cursor: pointer }
.chm-qin em { font-style: normal; opacity: .8 }
.chm-left { font-size: 13px; color: var(--muted, #55606A) }
.chm-loan { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; background: #fff; border: 1px solid var(--line, #E6DED1); border-radius: 12px; padding: 8px 10px; font-size: 14px }
.chm-loan > span { color: var(--muted, #55606A); margin-right: 2px }
.chm-pill { border: 1px solid var(--line, #E6DED1); background: #fff; border-radius: 999px; padding: 6px 12px; font: inherit; font-size: 13.5px; font-weight: 600; cursor: pointer; color: inherit; display: inline-flex; align-items: center; gap: 6px }
.chm-pill[aria-pressed="true"] { background: var(--navy, #1B2A3A); color: #fff; border-color: var(--navy, #1B2A3A) }
.chm-pill .tag { width: 18px; height: 18px; border-radius: 50%; color: #fff; font-size: 11px; display: inline-flex; align-items: center; justify-content: center }
.chm-show { display: flex; gap: 6px; margin: 10px 0 8px }
/* Homes as cards: the tiles and cards share the loan comparison's styles (.tile and .oc in workspace.html) */
.chc { container-type: inline-size; margin: 18px 0 30px } .chc-q, .chc-every { font-family: Lora, Georgia, serif; font-weight: 500; color: var(--navy, #1B2A3A); margin: 0 0 14px; font-size: 27px; line-height: 1.15 } .chc-every { font-size: 21px; margin-bottom: 4px }
.chc-tiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px } .chc-tiles .tile .v { font-size: clamp(20px, 3.8cqi, 34px) }
.chc-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 250px), 1fr)); gap: 18px; align-items: start; margin-top: 40px } .chc-tiles + .chc-cards .oc.win { margin-top: -18px }
.chc .oc { max-width: 460px; border: 1px solid var(--line, #E6DED1) } .chc .oc-top { background: #E6F7F7; color: var(--navy, #1B2A3A); min-height: 88px; padding: 10px 16px } .chc .oc.win .oc-top { background: var(--teal, #3CC0C1) } .chc .oc-top svg { flex: none }
.chc .oc-v { font-size: 38px } .chc .oc h3 { font-family: inherit }
.chc-note { margin: 10px 0 0; font-style: italic; font-size: 14px; color: #55606A } .chc-act { border-top: 1px solid var(--line, #E6DED1); padding-top: 12px }
.chc-use { font: inherit; font-size: 15px; font-weight: 700; width: 100%; padding: 10px 14px; border-radius: 999px; border: 1.5px solid var(--navy, #1B2A3A); background: #fff; color: var(--navy, #1B2A3A); cursor: pointer } .chc-use:hover { background: #E6F7F7 } .chc .oc.win .chc-use { background: var(--teal, #3CC0C1); border-color: var(--teal, #3CC0C1) } .chc-in { color: #1f7f80; font-weight: 700; font-size: 15px }
@media (max-width: 760px) { .chc-q { font-size: 23px } .chc-tiles { gap: 8px } .chc-tiles .tile { padding: 12px 10px } .chc-tiles .tile .k { font-size: 12.5px } .chc-tiles .tile .v { font-size: 19px } .chc-tiles .tile .s { font-size: 12px } .chc-cards { grid-template-columns: minmax(0, 1fr); gap: 10px; margin-top: 14px } .chc-tiles + .chc-cards .oc.win { margin-top: 0 } .chc .oc { max-width: none } .chc .oc-top { min-height: 72px; padding: 8px 14px } }
.chm-tw { overflow-x: auto; border: 1px solid var(--line, #E6DED1); border-radius: 14px; background: #fff; -webkit-overflow-scrolling: touch }
.chm-t { border-collapse: collapse; font-size: 14px; width: 100%; font-variant-numeric: tabular-nums }
.chm-t th, .chm-t td { padding: 8px 10px; border-bottom: 1px solid var(--line, #E6DED1); text-align: right; white-space: nowrap }
.chm-t th:first-child, .chm-t td:first-child { text-align: left; position: sticky; left: 0; background: #fff; color: var(--muted, #55606A); font-weight: 400; white-space: normal; min-width: 96px; max-width: 130px; box-shadow: 1px 0 0 var(--line, #E6DED1) }
.chm-t thead th { font-family: Lora, Georgia, serif; font-size: 14px; font-weight: 600; color: var(--navy, #1B2A3A); vertical-align: bottom; white-space: normal; min-width: 104px }
.chm-t thead th small { display: block; font-family: "Source Sans 3", system-ui, sans-serif; font-weight: 400; color: var(--muted, #55606A); font-size: 12px }
.chm-t .grp td { background: #F7F3EC; color: #1f7f80 !important; font-weight: 700; font-size: 11.5px; letter-spacing: .1em; text-align: left }
.chm-t .tot td { font-weight: 700; color: var(--navy, #1B2A3A) } .chm-t .tot td:first-child { color: var(--navy, #1B2A3A); font-weight: 700 }
.chm-t .good { color: #1f7a4d } .chm-t .sub { display: block; font-size: 11.5px; font-weight: 400; color: var(--muted, #55606A) }
.chm-best { display: inline-block; font-size: 11px; font-weight: 700; color: #1f7a4d; background: #e6f4ec; border-radius: 99px; padding: 1px 7px; margin-top: 3px }
.chm-best.bd { color: #1f7f80; background: #E3F6F6 }
.chm-t .mk { color: #1f7f80; font-weight: 700 }
.chm-t button.chm-link { font-size: 13px; padding: 2px 0; white-space: normal }
.chm-foot { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 14px; align-items: center }
.chm-fine { font-size: 12.5px; color: var(--muted, #55606A); margin: 8px 2px 0; line-height: 1.4 }
@media print { .chm { display: none !important } }`;
  document.head.appendChild(css);

  const box = document.createElement("div");
  box.className = "chm"; box.id = "chm"; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-labelledby", "chmH");
  box.innerHTML = `<div class="chm-box"><div class="chm-head"><h2 id="chmH">Compare homes</h2><button type="button" class="chm-x" aria-label="Close">×</button><nav class="chm-steps" id="chmSteps" aria-label="Steps"></nav></div><div class="chm-in" id="chmIn"></div>
    <input type="file" id="chmFile" accept="image/*" multiple hidden></div>`;
  document.body.appendChild(box);
  const inEl = () => document.getElementById("chmIn");

  // Pin keeps a home: it stays first in the comparison and can't be removed until it's unpinned (David 2026-12-19)
  const PIN = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6l-1 6 4 4H6l4-4zM12 13v8"/></svg>';
  function pinBtn(h, onThumb) {
    return `<button type="button" class="chm-pin${onThumb ? " th" : ""}" data-pin="${h.id}" aria-pressed="${!!h.pinned}" title="${h.pinned ? "Pinned: it stays in your comparison. Tap to unpin." : "Pin this home so it stays in your comparison"}">${PIN}${h.pinned ? "Pinned" : "Pin"}</button>`;
  }
  function thumbHtml(h, i) {
    const pic = h.thumb ? `<img src="${h.thumb}" alt="">` : `<div class="chm-ph" aria-hidden="true">⌂</div>`;
    const st = h.status === "reading" ? `<b class="wait">Reading…</b>` : h.status === "hello" ? `<b class="wait">Ready to read after you say hi</b>` : h.status === "err" ? `<b class="bad">${esc(h.err)}</b>` : `<b class="ok">✓ ${esc(shortName(h, i))}</b>${h.price ? money(h.price) : '<span class="chm-miss">No price yet</span>'}`;
    const n = (h.parts || []).length;
    const more = h.status === "ok" ? `${n > 1 ? `<span class="chm-pics">${n} screenshots put together</span><button type="button" class="chm-link sm" data-split="${h.id}">Not the same home? Split</button>` : ""}<button type="button" class="chm-link sm" data-more="${h.id}">+ Another screenshot of this home</button>` : "";
    return `<div class="chm-th">${pic}${st}${more}${h.status === "ok" ? pinBtn(h, true) : ""}${h.status === "reading" || h.pinned ? "" : h.rmAsk ? `<button type="button" class="chm-rm ask" data-rm="${h.id}" aria-label="Yes, remove this home">Remove?</button>` : `<button type="button" class="chm-rm" data-rm="${h.id}" aria-label="Remove this home">×</button>`}</div>`;
  }
  /* ---------- The buyer's agent (David 2026-12-21; agent-cobrand.js, draft-reader agentFlush) ----------
     Client links only: once a home is in, the buyer can choose to keep their agent posted. Off until they turn it on. */
  const agentNow = () => (isClient() && window.tmcAgent ? window.tmcAgent() : null);
  function agentHtml() {
    const a = agentNow(); if (!a || !homes.some((h) => h.status === "ok")) return "";
    const first = esc(String(a.name).split(" ")[0]);
    const av = a.photo && /^data:image\/(jpeg|png|webp);base64,/.test(a.photo) ? `<img src="${a.photo}" alt="">` : esc(String(a.name).split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase());
    const sw = `<button type="button" class="chm-sw2${agentOn ? " on" : ""}" data-act="agent" role="switch" aria-checked="${agentOn}" aria-label="Keep ${first} in the loop"${agentBusy ? " disabled" : ""}><i></i></button>`;
    if (agentOn) return `<div class="chm-ag on"><span class="chm-agav">${av}</span><span class="chm-agt"><b>${first} is in the loop.</b> ${first} gets a short email when you add or pin a home, never your loan numbers.</span>${sw}</div>`;
    const nb = homes.some((h) => h.status === "ok" && h.new_build);
    return `<div class="chm-ag"><div class="chm-agr"><span class="chm-agav">${av}</span><span class="chm-agt"><b>Keep ${first} in the loop?</b> ${first} gets a short email when you add or pin a home.</span>${sw}</div>
      <ul class="chm-agl"><li class="y">The home's address, price and size</li><li class="y">Whether you pinned it or asked to get pre-approved for it</li><li class="n">Never your income, credit, savings or loan numbers</li></ul>
      <p class="chm-agf">Off until you turn it on. Turn it off any time here.${nb ? ` <b>New builds:</b> many builders only pay your agent if the agent is named before your first visit, so a heads-up helps.` : ""}</p></div>`;
  }
  async function agentSet(on) {
    agentBusy = true; draw();
    let ok = false;
    try {
      const r = await fetch(FN, { method: "POST", headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: "Bearer " + SUPABASE_KEY },
        body: JSON.stringify({ mode: "homes", action: "agent", on, token: token(), staff_device: staffDev() }) });
      const j = await r.json().catch(() => ({})); ok = !!j.ok;
      if (j.error === "staff") msg = "Only your client can turn this on, from their own phone or computer.";
    } catch (e) { ok = false; }
    agentBusy = false;
    if (ok) agentOn = on; else if (!msg) msg = "Couldn't change that just now. Please try again.";
    draw();
  }
  /* ---------- Look a home up by its address (RentCast, David 2026-12-21) ----------
     Client links and staff only. Price, HOA, size and new build from the listing; property taxes from the county record.
     Seller credits and buydowns aren't in public records, so a screenshot or the buyer still adds those. */
  async function addrPost(payload) {
    if (isPub()) {
      if (payload.action === "check") {
        const r = await fetch(FN, { method: "POST", headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: "Bearer " + SUPABASE_KEY },
          body: JSON.stringify({ mode: "address", public: true, action: "check", session: pubSession, browser: homesBrowser, hello_preview: HELLO_PREV || undefined }) });
        return r.json().catch(() => ({ error: "server" }));
      }
      return pubCall({ mode: "address", ...payload });
    }
    if (isClient()) {
      const r = await fetch(FN, { method: "POST", headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: "Bearer " + SUPABASE_KEY },
        body: JSON.stringify({ mode: "address", token: token(), staff_device: staffDev(), ...payload }) });
      return r.json().catch(() => ({ error: "server" }));
    }
    const { data, error } = await sb.functions.invoke("draft-reader", { body: { mode: "address", ...payload } });
    if (error) { let j = null; try { j = await error.context.json(); } catch (e) { /* no body */ } return j || { error: "server" }; }
    return data || { error: "server" };
  }
  async function addrCheck() {
    if (addrOn !== null || !(isClient() || isStaff() || isPub())) return;
    addrOn = false;
    try { const j = await addrPost({ action: "check" }); addrOn = !!(j && j.on); helloNeed = !!(j && j.hello); } catch (e) { addrOn = false; }
    if (addrOn && view === "add") draw();
  }
  const ADDR_ERR = { not_found: "We couldn't find that address. Check the spelling, or add a screenshot instead.", bad_address: "Type the full address, like 1190 Willow Ln, Erie, CO.",
    month_limit: "Address lookups are used up for this month. Add a screenshot instead.", limit: "That's all the lookups for today. Add a screenshot instead.", off: "Address lookup is off right now. Add a screenshot instead." };
  async function addrLookup(typed) {
    const inp = document.getElementById("chmAddr"); const v = noSsnHome(typed !== undefined ? typed : inp ? inp.value : "", " ").trim();
    if (v.length < 8) { if (guest) { msg = ADDR_ERR.bad_address; guest(); } else if (inp) inp.focus(); return; }
    if (homes.length >= MAX_HOMES) { msg = `Up to ${MAX_HOMES} homes at a time. Remove one to add another.`; draw(); return; }
    addrBusy = true; msg = ""; draw();
    let j;
    try { j = await addrPost({ action: "lookup", address: v }); } catch (e) { j = { error: "server" }; }
    addrBusy = false;
    // A lookup limit is never an error to the buyer (David 2026-12-22): their homes stay, and the other two ways are right there
    if (j && j.error === "hello") { helloAsk = "lookup"; helloAddr = v; helloNeed = true; draw(); const f = document.getElementById("chmHN"); if (f) { f.closest(".ah-hello").scrollIntoView({ behavior: "smooth", block: "center" }); f.focus({ preventScroll: true }); } return; }
    if (j && (j.error === "limit" || j.error === "month_limit")) { addrRest = j.error === "limit" ? "day" : "month"; addrOn = false; msg = ""; draw(); return; }
    if (!j || !j.home) { msg = ADDR_ERR[j && j.error] || "We couldn't look that up just now. Try again, or add a screenshot."; draw(); return; }
    const x = j.home;
    const facts = { address: x.address, price: x.price || 0, taxes: x.taxes || 0, taxes_source: x.taxes ? "listing" : "none", hoa: x.hoa || 0, hoa_source: x.hoa ? "listing" : "not_shown",
      beds: x.beds || 0, baths: x.baths || 0, sqft: x.sqft || 0, new_build: !!x.new_build, est_taxes: false,
      note: x.lot_only_tax ? "New build: the county tax record is only the lot so far." : !x.listed ? "Not listed for sale right now, so add the asking price." : "" };
    const same = homes.find((h) => h.status === "ok" && street(h.address) && street(h.address) === street(x.address));
    if (same) { // fill what the screenshot didn't show
      if (!(same.price > 0) && facts.price) same.price = facts.price;
      if (same.taxes_source !== "listing" && !same.ans_taxes && facts.taxes) { same.taxes = facts.taxes; same.taxes_source = "listing"; same.est_taxes = false; }
      if (same.hoa_source === "not_shown" && !same.ans_hoa && facts.hoa) { same.hoa = facts.hoa; same.hoa_source = "listing"; }
      ["beds", "baths", "sqft"].forEach((k) => { if (!(same[k] > 0) && facts[k]) same[k] = facts[k]; });
      same.new_build = !!(same.new_build || facts.new_build);
      msg = `Added the public record to ${shortName(same, homes.indexOf(same))}.`;
    } else {
      const nh = { id: nextId++, status: "ok", ...facts, credit: 0, credit_use: "costs", buydown: "none", seller_offer: "", looked_up: true };
      homes.push(nh); foundId = nh.id; msg = "";
    }
    draw(); queueSave();
  }
  /* Two equal ways in (David 2026-12-22: "most people are going to do address"): "Snap the listing" beside
     "Type the address" (lookup on) or "Type it in" (a short form, when lookups are off, e.g. the website for now). */
  const IC_CAM = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>', IC_PIN = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>', IC_PEN = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>';
  const full = () => homes.length >= MAX_HOMES;
  function addrCard() {
    return `<div class="ah-card"><h3><span class="ah-ic">${IC_PIN}</span>Type the address</h3>
      <p class="ah-s">We fill in the price, taxes and size from public records.</p>
      <input id="chmAddr" class="ah-in" type="text" autocomplete="street-address" maxlength="160" placeholder="1190 Willow Ln, Erie, CO" aria-label="Home address" value="${esc(helloAddr)}">
      <button type="button" class="chm-btn navy" data-act="lookup"${addrBusy || full() ? " disabled" : ""}>${addrBusy ? "Looking…" : "Look it up"}</button>
      ${helloNeed ? '<p class="ah-hint">Free. We\'ll ask for a quick hello first.</p>' : ""}</div>`;
  }
  function typeCard() {
    return `<div class="ah-card"><h3><span class="ah-ic">${IC_PEN}</span>Type it in</h3>
      <p class="ah-s">Know the numbers? Enter them. Leave taxes blank and we'll estimate.</p>
      <div class="ah-grid"><label class="full">Address<input id="chmTA" class="ah-in" type="text" autocomplete="street-address" maxlength="120" placeholder="1190 Willow Ln"></label>
      <label>Price<input id="chmTP" data-money class="ah-in" type="text" inputmode="numeric" placeholder="$510,000"></label><label>HOA / mo<input id="chmTH" data-money class="ah-in" type="text" inputmode="numeric" placeholder="$0"></label>
      <label class="full">Property taxes / yr (optional)<input id="chmTT" data-money class="ah-in" type="text" inputmode="numeric" placeholder="We'll estimate"></label></div>
      <button type="button" class="chm-btn navy" data-act="typeadd"${full() ? " disabled" : ""}>Add this home</button></div>`;
  }
  function restHtml() {
    if (!addrRest) return "";
    const n = homes.filter((h) => h.status === "ok").length;
    const head = addrRest === "day" ? "You've looked up a lot of homes today!" : "Address lookups are taking a little break.";
    return `<div class="ah-rest" role="status"><b>${head}</b> ${n ? `Your ${n === 1 ? "home is" : `${n} homes are`} saved right here. ` : ""}You can keep going: snap a screenshot of the listing, or type the numbers in.
      <span class="ah-rest-b"><button type="button" class="chm-btn teal sm" data-act="pick">${IC_CAM} Add a screenshot</button><button type="button" class="chm-btn out sm" data-act="typefocus">${IC_PEN} Type it in</button></span></div>`;
  }
  /* ---------- Say hi first (website, David 2026-12-27) ----------
     Typing a home in is always open. Address lookups (and screenshots past the first free ones) wait for a quick hello:
     first name, phone or email, and the same consent box as every other "Talk with Stephanie" form (draft-reader mode
     "lead", so it lands in Website leads and Stephanie's email). The server checks it too (HOMES_HELLO_FIRST). */
  function helloHtml() {
    if (!helloAsk) return "";
    const tt = document.getElementById("tText"), consent = tt ? tt.innerHTML : "";
    const what = helloAsk === "lookup" ? `look up ${helloAddr ? esc(helloAddr.split(",")[0]) : "this home"}` : "read your screenshot";
    return `<div class="ah-hello" role="region" aria-label="Say hi to Stephanie"><h3>Let's say hi first</h3>
      <p>Looking up homes is a free extra for buyers we're working with. Tell Stephanie who you are and we'll ${what} right away, plus any other homes you're considering. No hard credit check, no pressure.</p>
      <div class="ah-grid"><label class="full">First name<input id="chmHN" data-hello="n" class="ah-in" type="text" autocomplete="given-name" maxlength="60" value="${esc(hv.n || "")}"></label>
      <label>Phone<input data-hello="p" class="ah-in" type="tel" autocomplete="tel" maxlength="30" value="${esc(hv.p || "")}"></label>
      <label>Email<input data-hello="e" class="ah-in" type="email" autocomplete="email" maxlength="120" value="${esc(hv.e || "")}"></label></div>
      <p class="ah-s">A phone or an email is all we need.</p>
      ${consent ? `<label class="ah-ok"><input type="checkbox" data-hello="ok"${hv.ok ? " checked" : ""}><span>${consent}</span></label>` : ""}
      ${helloMsg ? `<div class="chm-msg">${esc(helloMsg)}</div>` : ""}
      <button type="button" class="chm-btn navy" data-act="hellosend"${helloBusy ? " disabled" : ""}>${helloBusy ? "Sending…" : "Send"}</button>
      <p class="ah-s">Rather not? Typing a home's numbers in is always free. <button type="button" class="chm-link" data-act="hellono">Type them in</button></p></div>`;
  }
  async function helloSend() {
    const tt = document.getElementById("tText"), name = (hv.n || "").trim(), phone = (hv.p || "").trim(), email = (hv.e || "").trim(), digits = phone.replace(/\D/g, "");
    const say = (t) => { helloMsg = t; draw(); };
    if (!name) return say("Please add your first name.");
    if (!phone && !email) return say("Please add a phone number or an email.");
    if (phone && !(digits.length === 10 || (digits.length === 11 && digits[0] === "1"))) return say("Please check the phone number (10 digits).");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return say("Please check the email address.");
    if (!hv.ok || !tt) return say("Please tick the box so we have your OK to contact you.");
    helloBusy = true; helloMsg = ""; draw();
    await waitHuman();
    const sm = window.tmcHomesSummary(), why = helloAsk === "lookup" ? `asked to look up ${helloAddr}` : "added listing screenshots";
    const link = (() => { const u = new URL(location.href); u.search = "?tool=homes"; u.hash = ""; return u.toString(); })();
    let j = {};
    try {
      const r = await fetch(FN, { method: "POST", headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: "Bearer " + SUPABASE_KEY },
        body: JSON.stringify({ public: true, session: pubSession, mode: "lead", source: "calculator", calculator: "Compare homes", turnstile: pubVerified ? "" : tsTok,
          first_name: name, phone, email, best_time: "", summary: `Said hi on Compare homes (${why}). ${sm.short}`.slice(0, 800),
          conversation: `They said hi on the website's Compare homes page so we could look up homes for them (${why}).\n\n${sm.text}`,
          profile: { homes_browser: homesBrowser }, consent: true, consent_text: tt.textContent.replace(/\s+/g, " ").trim(), page_url: link }) });
      j = await r.json().catch(() => ({}));
    } catch (e) { j = { error: "network" }; }
    helloBusy = false;
    if (!(j && j.ok)) {
      if (j && j.error === "human_check") { pubVerified = false; tsTok = ""; try { if (window.turnstile && tsWidget !== null) window.turnstile.reset(tsWidget); } catch (e) { /* fine */ } return say("Please finish the quick \"I'm human\" check below, then press the button again."); }
      return say("Sorry, that didn't go through. Please call or text Stephanie at (303) 931-6776, or type the numbers in yourself.");
    }
    pubVerified = true; helloNeed = false; hv = {}; const was = helloAsk; helloAsk = ""; helloMsg = "";
    msg = `Thanks, ${name}! Stephanie will say hi soon.`;
    homes.filter((h) => h.status === "hello").forEach((h) => { const pay = h.pay; delete h.pay; read(h, pay); });
    draw();
    if (was === "lookup" && helloAddr) { const v = helloAddr; helloAddr = ""; addrLookup(v); }
  }
  function foundHtml() {
    const h = homes.find((x) => x.id === foundId && x.status === "ok"); if (!h) return "";
    const i = homes.indexOf(h);
    const facts = [h.price ? `<span class="ok">${money(h.price)}</span>` : "", h.taxes ? `Taxes ${money(h.taxes)}/yr` : "", h.beds ? `${h.beds} bd${h.baths ? ` ${h.baths} ba` : ""}` : ""].filter(Boolean).join(" · ");
    return `<div class="ah-found"><span class="ah-ic">${IC_PIN}</span><div><b>✓ Found ${esc(shortName(h, i))}</b>${facts ? `<p>${facts}</p>` : ""}${h.note ? `<p>${esc(h.note)}</p>` : ""}
      <p>Is the seller offering money toward costs or a rate buydown? Public records don't show that. Add a screenshot of the listing and we'll catch it.</p>
      <button type="button" class="chm-btn teal sm" data-more="${h.id}">${IC_CAM} Add a screenshot of this home</button></div></div>`;
  }
  function typeAdd(typed) {
    const val = (id) => { if (typed) return String({ chmTA: typed.address, chmTP: typed.price, chmTH: typed.hoa, chmTT: typed.taxes }[id] || "").trim(); const e = document.getElementById(id); return e ? e.value.trim() : ""; };
    const amt = (v) => { const t = v.toLowerCase().replace(/[$,\s]/g, ""); const k = /k$/.test(t) ? 1000 : /m$/.test(t) ? 1e6 : 1; const n = parseFloat(t) * k; return isFinite(n) && n > 0 ? Math.round(n) : 0; };
    const price = amt(val("chmTP")), hoa = amt(val("chmTH")), taxes = amt(val("chmTT"));
    if (price < 10000) { msg = "Type the price, like 510,000."; draw(); const e = document.getElementById("chmTP"); if (e) e.focus(); return; }
    if (full()) { msg = `Up to ${MAX_HOMES} homes at a time. Remove one to add another.`; draw(); return; }
    const h = { id: nextId++, status: "ok", address: val("chmTA").slice(0, 120), price, taxes: taxes >= 50 ? taxes : 0, taxes_source: taxes >= 50 ? "listing" : "none", hoa: hoa < 20000 ? hoa : 0, hoa_source: hoa ? "listing" : "none_stated",
      ans_hoa: true, credit: 0, credit_use: "costs", buydown: "none", seller_offer: "", typed: true };
    if (!h.taxes) { h.taxes = Math.round(price * taxPct(h) / 100); h.est_taxes = true; h.ans_taxes = true; }
    homes.push(h); typeOpen = false; foundId = null; addrRest = "";
    msg = `Added ${shortName(h, homes.length - 1)}.`;
    draw(); queueSave();
  }
  function drawAdd() {
    const ok = homes.filter((h) => h.status === "ok").length, reading = homes.some((h) => h.status === "reading");
    return `<p class="chm-lead">Add up to ${MAX_HOMES} homes, any mix of ways. We'll line up payment and cash to close for each one.</p>
      ${restHtml()}
      ${helloHtml()}
      <div class="ah-two"><div class="ah-card"><h3><span class="ah-ic">${IC_CAM}</span>Snap the listing</h3>
        <p class="ah-s">Screenshots from Zillow, Redfin or any site. We read the price, taxes, HOA and seller offers.</p>
        <button type="button" class="chm-link ah-what" data-act="what" aria-expanded="${whatOpen}">What should I screenshot?</button>
        <button type="button" class="chm-btn teal" data-act="pick"${full() ? " disabled" : ""}>Add screenshots</button></div>
        <span class="ah-or">or</span>${addrOn ? addrCard() : typeCard()}</div>
      ${whatOpen ? `<div class="chm-what"><div class="chm-demo" aria-hidden="true">
          <div class="dm-ph"><div class="dm-s s1"><i class="dm-img"></i><b>123 Main St</b><span>$525,000</span></div><div class="dm-s s2"><b>Monthly payment</b><span>Taxes $350 · HOA $45</span></div><div class="dm-s s3"><b>Seller offer</b><span>$8,000 toward costs</span></div><i class="dm-flash"></i></div>
          <div class="dm-ar">→</div>
          <div class="dm-home"><span class="dm-hi">${HOUSE}</span><b>123 Main St</b><span class="l l1">✓ $525,000</span><span class="l l2">✓ Taxes &amp; HOA</span><span class="l l3">✓ $8,000 credit</span></div></div>
        <ol class="chm-3"><li><b>1</b>Address &amp; price</li><li><b>2</b>Monthly payment</li><li><b>3</b>Seller offers</li></ol>
        <p>Take as many screenshots as it takes. We'll put each home together.</p></div>` : ""}
      ${addrOn && typeOpen ? `<div class="ah-solo">${typeCard()}</div>` : ""}
      <p class="ah-quiet">${addrOn ? `Have the listing text or your own numbers? <button type="button" class="chm-link" data-act="paste">Paste listing text</button> · <button type="button" class="chm-link" data-act="typeopen">Enter the numbers yourself</button>` : `Copied the listing's details? <button type="button" class="chm-link" data-act="paste">Paste listing text</button>`}</p>
      ${pasteOpen ? `<div class="chm-paste"><textarea id="chmPaste" maxlength="6000" placeholder="Copy the listing's details (price, taxes, HOA...) and paste them here"></textarea><button type="button" class="chm-btn navy" data-act="readpaste">Read it</button></div>` : ""}
      ${msg ? `<div class="chm-msg${/^(Found|Added)/.test(msg) ? " good" : ""}">${esc(msg)}</div>` : ""}
      ${foundHtml()}
      ${homes.length ? `<div class="chm-thumbs">${homes.map(thumbHtml).join("")}</div>` : ""}
      ${agentHtml()}
      <p class="chm-priv">🔒 Screenshots are read once and then deleted.${addrOn ? " Addresses are looked up in public records." : ""} We only keep the numbers, never the pictures.</p>
      <div class="chm-foot"><button type="button" class="chm-btn navy" data-act="next"${!ok || reading ? " disabled" : ""}>${reading ? "Reading…" : "Next"}</button></div>`;
  }
  function field(h, k, label, unit) {
    const v = +h[k] || 0;
    return `<div class="chm-kv"><span>${label}</span><label>$<input data-money type="number" inputmode="numeric" min="0" data-h="${h.id}" data-k="${k}" value="${v || ""}" placeholder="0" aria-label="${esc(label)}">${unit ? `<small>${unit}</small>` : ""}</label></div>`;
  }
  function drawFound() {
    const qs = questions(), q = qs[0];
    const cards = homes.map((h, i) => {
      if (h.status !== "ok") return "";
      const offer = h.credit > 0 ? `${money(h.credit)} ${h.credit_use === "rate" ? "to lower the rate" : h.credit_use === "costs" ? "toward costs" : "offered"}` : h.buydown !== "none" && h.buydown ? `${h.buydown} rate buydown` : "";
      const lw = LOOK_WORDS(h, i);
      return `<div class="chm-card"><div class="chm-ch">${houseSvg(h, i, 96)}<h3>${esc(shortName(h, i))}</h3></div>
        ${lw.length ? `<div class="chm-tags">${lw.map((t) => `<span>${esc(t)}</span>`).join("")}</div>` : ""}
        ${field(h, "price", "Price")}
        ${field(h, "taxes", "Property taxes" + (h.est_taxes ? ' <span class="chm-est">our estimate</span>' : ""), "/yr")}
        ${field(h, "hoa", "HOA", "/mo")}
        <div class="chm-kv"><span>Home insurance</span><span>${money(h.price * INS_PCT / 100 / 12)}/mo<span class="chm-est">our estimate</span></span></div>
        ${field(h, "credit", "Seller credit")}
        <div class="chm-kv"><span>Seller buydown</span><select data-h="${h.id}" data-k="buydown" aria-label="Seller buydown">${["none", "1-0", "2-1", "3-2-1"].map((b) => `<option value="${b}"${(h.buydown || "none") === b ? " selected" : ""}>${b === "none" ? "None" : b}</option>`).join("")}</select></div>
        ${offer ? `<div class="chm-kv"><span>Seller offer</span><span class="chm-offer">${esc(offer)}</span></div>` : ""}
        ${h.seller_offer ? `<div class="chm-note">Listing says: “${esc(h.seller_offer)}”</div>` : ""}
        ${h.other_offer ? `<div class="chm-note">The listing mentions a special rate. Ask Stephanie how it compares.</div>` : ""}
        ${h.note ? `<div class="chm-note">${esc(h.note)}</div>` : ""}
        ${lookEdit(h, i)}
        <label class="chm-bn"><span>My notes</span><textarea rows="2" maxlength="300" data-h="${h.id}" data-bnote="1" placeholder="Strange hallway, beige paint, great yard…">${esc(h.buyer_note || "")}</textarea></label></div>`;
    }).join("");
    return `<p class="chm-lead">Here's what we found. Tap any number to fix it.</p>
      ${q ? `<div class="chm-q" id="chmQ">${qHtml(q)}</div><p class="chm-left">${qs.length === 1 ? "Last question" : qs.length + " questions left"}</p>` : ""}
      <div class="chm-cards">${cards}</div>
      <div class="chm-foot"><button type="button" class="chm-btn navy" data-act="compare"${q ? " disabled" : ""}>See them side by side</button><button type="button" class="chm-link" data-act="back">Add or remove homes</button></div>`;
  }
  /* ---------- Homes as cards (The Cards, step 4, David 2026-12-21) ----------
     The same pattern as the loan comparison: pick what matters, every home answers it, the winner says why. The full table stays
     below. Client links and staff; the website version keeps the table alone. Only money is ranked, never the home or its area. */
  let matter = "pay", openId = null; // openId: the card open on a phone (null = the winner, -1 = none)
  const HOME_MATTERS = {
    pay: { k: "Lowest monthly payment", row: "Monthly payment", f: (x) => x.r.total },
    cash: { k: "Least cash to close", row: "Cash to close", f: (x) => x.r.cashToClose },
    price: { k: "Lowest price", row: "Price", f: (x) => +x.h.price || 0 }
  };
  const nameOf = (x) => shortName(x.h, homes.indexOf(x.h));
  function homeRank(L, m) {
    const v = L.map(HOME_MATTERS[m].f), best = Math.min(...v), win = v.map((x) => Math.abs(x - best) < 1);
    const rest = v.map((x, i) => i).filter((i) => !win[i]).sort((a, b) => v[a] - v[b]);
    return { v, win, first: win.indexOf(true), next: rest.length ? rest[0] : -1, ties: win.filter(Boolean).length };
  }
  // The biggest reason home a beats home b on this question, then what it asks for in return
  function homeWhy(m, a, b) {
    const B = nameOf(b), top = (list) => list.filter((x) => x[0] > 0.5).sort((x, y) => y[0] - x[0])[0], diff = (x) => money(Math.abs(x));
    const pay = a.r.total - b.r.total, cash = a.r.cashToClose - b.r.cashToClose, cheaper = a.h.price < b.h.price;
    const why = m === "pay" ? top([[b.r.pi - a.r.pi, cheaper ? "the price is lower" : "the loan is smaller"], [(b.h.taxes - a.h.taxes) / 12, "the property taxes are lower"], [b.h.hoa - a.h.hoa, a.h.hoa ? "the HOA is lower" : "there's no HOA"], [b.r.mi - a.r.mi, "the mortgage insurance is lower"]])
      : m === "cash" ? top([[a.r.credit - b.r.credit, "the seller is helping more with your costs"], [(b.r.down - b.r.amt2) - (a.r.down - a.r.amt2), "the price is lower, so the down payment is too"], [(b.r.cashToClose + b.r.credit - b.r.down) - (a.r.cashToClose + a.r.credit - a.r.down), "the closing costs are lower"]]) : null;
    const lead = { pay: "Lowest payment", cash: "Least cash up front", price: `Priced ${diff(b.h.price - a.h.price)} under ${B}` }[m] + (why ? ` because ${why[1]}.` : ".");
    const trade = m !== "pay" && pay > 1 ? ` The trade: a payment ${diff(pay)} a month higher than ${B}.` : m !== "cash" && cash > 1 ? ` The trade: ${diff(cash)} more at closing than ${B}.`
      : m === "price" && pay < -1 ? ` The payment is ${diff(pay)} a month lower, too.` : "";
    return lead + trade;
  }
  function homeCards(L) {
    if (isPub()) return "";
    const n = L.length, phone = matchMedia("(max-width: 760px)").matches, keys = Object.keys(HOME_MATTERS), rank = {};
    keys.forEach((m) => { rank[m] = homeRank(L, m); });
    const R = rank[matter], M = HOME_MATTERS[matter], all = n > 1 && R.ties === n, open = openId === null ? (all ? L[0].h.id : L[R.first].h.id) : openId;
    const tiles = n < 2 ? "" : `<h3 class="chc-q">What matters most to you?</h3><div class="chc-tiles">${keys.map((m) => { const k = rank[m];
      return `<button type="button" class="hl tile" data-matter="${m}" aria-pressed="${m === matter}"><span class="k">${HOME_MATTERS[m].k}</span><span class="v">${money(k.v[k.first])}</span><span class="s"><span class="nm">${k.ties === n ? "The same for every home" : k.ties > 1 ? "A tie" : esc(nameOf(L[k.first]))}</span></span></button>`; }).join("")}</div>`;
    const cards = L.map((x, i) => {
      const h = x.h, win = n > 1 && R.win[i] && !all, isOpen = !phone || h.id === open;
      const note = n < 2 ? "" : all ? "The same for every home" : win ? (R.ties > 1 ? "Tied for the best here" : `${money(R.v[R.next] - R.v[i])} less than the next one`) : `${money(R.v[i] - R.v[R.first])} more than ${esc(nameOf(L[R.first]))}`;
      const facts = [matter === "price" ? "" : money(h.price), h.beds ? `${h.beds} bd` : "", h.baths ? `${h.baths} ba` : "", h.new_build ? "new build" : ""].filter(Boolean).join(" · ");
      const top = `${houseSvg(h, homes.indexOf(h), phone ? 56 : 78)}<span class="oc-n"><b>${esc(nameOf(x))}</b><small>${facts}</small></span>${phone ? `<span class="oc-q">${money(R.v[i])}</span>` : ""}`;
      const lines = keys.filter((m) => m !== matter).map((m) => { const w = n > 1 && rank[m].win[i] && rank[m].ties < n; return `<div class="oc-r${w ? " best" : ""}"><span>${HOME_MATTERS[m].row}</span><b>${money(rank[m].v[i])}</b></div>`; });
      if (x.r.bd) lines.push(`<div class="oc-r"><span>Payment in year 1</span><b>${money(x.r.pay1)}</b></div>`);
      lines.push(`<div class="oc-r"><span>Taxes${h.est_taxes ? " (our estimate)" : ""}</span><b>${money(h.taxes / 12)}/mo</b></div>`);
      if (L.some((y) => y.h.hoa > 0)) lines.push(`<div class="oc-r"><span>HOA</span><b>${h.hoa ? money(h.hoa) + "/mo" : "None"}</b></div>`);
      const act = isStaff() ? `<button type="button" class="chc-use" data-mkopt="${h.id}">Make this an option</button>` : h.inplan ? '<span class="chc-in">✓ Your plan uses this home</span>' : `<button type="button" class="chc-use" data-plan="${h.id}">Use this home in my plan</button>`;
      return `<article class="oc${win ? " win" : ""}${isOpen ? " open" : ""}"><h3>${phone ? `<button type="button" class="oc-top" data-ohome="${h.id}" aria-expanded="${isOpen}">${top}</button>` : `<span class="oc-top">${top}</span>`}</h3>${isOpen ? `<div class="oc-b"><div class="oc-k">${M.row}</div><div class="oc-v">${money(R.v[i])}</div>${note ? `<div class="oc-d">${note}</div>` : ""}${win && R.ties === 1 && R.next >= 0 ? `<p class="oc-why">${esc(homeWhy(matter, x, L[R.next]))}</p>` : ""}
        <div class="oc-rows">${lines.join("")}</div>${(h.buyer_note || "").trim() ? `<p class="chc-note">“${esc(h.buyer_note.trim())}”</p>` : ""}<div class="chc-act">${act}</div></div>` : ""}</article>`; }).join("");
    return `<div class="chc">${tiles}<div class="chc-cards">${cards}</div></div>`;
  }
  function drawCompare() {
    const res = results();
    if (!res) return `<p class="chm-lead">Compare homes needs a loan comparison to work from. Ask Stephanie to add one.</p>`;
    const L = [...res.list].sort((a, b) => (b.h.pinned ? 1 : 0) - (a.h.pinned ? 1 : 0)); // pinned homes stay up front
    if (!L.length) { view = "add"; return drawAdd(); }
    const o = res.opts[loan];
    const pills = res.opts.map((x) => `<button type="button" class="chm-lp" data-loan="${x.i}" aria-pressed="${x.i === loan}" aria-label="Option ${LETTERS[x.i]}: ${esc(x.name)}" style="--c:var(${COLORS[x.i]})"><span class="tag">${LETTERS[x.i]}</span><span class="nm">Option ${LETTERS[x.i]}</span></button>`).join("");
    const minPay = Math.min(...L.map((x) => x.r.total)), minCash = Math.min(...L.map((x) => x.r.cashToClose)), many = L.length > 1;
    const head = `<tr><th></th>${L.map((x) => `<th${x.h.pinned ? ' class="pinned"' : ""}><div class="chm-hd">${pinBtn(x.h)}${houseSvg(x.h, homes.indexOf(x.h), 84)}<span class="chm-hn">${esc(shortName(x.h, homes.indexOf(x.h)))}</span><small>${money(x.h.price)}${x.h.beds ? ` · ${x.h.beds} bd` : ""}${x.h.baths ? ` ${x.h.baths} ba` : ""}</small>${(x.h.buyer_note || "").trim() ? `<em class="chm-hnote" title="${esc(x.h.buyer_note.trim())}">“${esc(x.h.buyer_note.trim())}”</em>` : ""}</div></th>`).join("")}</tr>`;
    const row = (label, f, cls) => `<tr${cls ? ` class="${cls}"` : ""}><td>${label}</td>${L.map((x) => `<td>${f(x)}</td>`).join("")}</tr>`;
    const grp = (t) => `<tr class="grp"><td colspan="${L.length + 1}">${t}</td></tr>`;
    const anyMI = L.some((x) => x.r.mi > 0.5), anyHoa = L.some((x) => x.h.hoa > 0), anyBd = L.some((x) => x.r.bd > 0), anyCr = L.some((x) => x.r.credit > 0.5);
    let rows = "";
    if (show !== "cash") {
      rows += grp("MONTHLY") + row("Principal &amp; interest", (x) => money(x.r.pi));
      if (anyMI) rows += row("Mortgage insurance", (x) => x.r.mi > 0.5 ? money(x.r.mi) : "None");
      rows += row("Property taxes", (x) => money(x.h.taxes / 12) + (x.h.est_taxes ? '<span class="mk">*</span>' : ""));
      rows += row('Home insurance<span class="mk">*</span>', (x) => money(x.h.price * INS_PCT / 100 / 12));
      if (anyHoa) rows += row("HOA", (x) => x.h.hoa ? money(x.h.hoa) : "—");
      rows += row("Total monthly", (x) => `${money(x.r.total)}${x.r.bd ? `<br><span class="chm-best bd">Year 1: ${money(x.r.pay1)}</span>` : ""}${many && Math.round(x.r.total) === Math.round(minPay) ? '<br><span class="chm-best">Lowest</span>' : ""}`, "tot");
    }
    if (show !== "monthly") {
      rows += grp("CASH TO CLOSE") + row("Down payment", (x) => money(x.r.down - x.r.amt2) + `<span class="sub">${+o.downPct}%</span>`);
      rows += row("Closing costs &amp; prepaids", (x) => money(x.r.cashToClose - (x.r.down - x.r.amt2) + x.r.credit) + (x.r.bdCost > 0.5 ? `<span class="sub">incl. ${money(x.r.bdCost)} buydown</span>` : ""));
      if (anyCr) rows += row("Seller credit", (x) => x.r.credit > 0.5 ? `<span class="good">−${money(x.r.credit)}</span>${BD_YEARS[x.h.buydown] && !(+x.h.credit > 0) ? `<span class="sub">pays the ${esc(x.h.buydown)} buydown</span>` : ""}${x.capped ? `<span class="sub">max ${x.capped}% for this loan</span>` : ""}${x.r.creditUnused > 0.5 ? `<span class="sub">${money(x.r.creditUnused)} more than the costs</span>` : ""}` : "—");
      rows += row("Cash to close", (x) => `${money(x.r.cashToClose)}${many && Math.round(x.r.cashToClose) === Math.round(minCash) ? '<br><span class="chm-best">Least</span>' : ""}`, "tot");
    }
    if (isStaff()) rows += row("", (x) => `<button type="button" class="chm-link" data-mkopt="${x.h.id}">Make this an option</button>`);
    if (isClient()) {
      rows += `<tr class="grp nx" id="chmNext"><td colspan="${L.length + 1}">LIKE ONE? TAKE IT FURTHER</td></tr>`;
      rows += row('<span class="chm-nxl">Use it in my whole plan</span>', (x) => x.h.inplan ? '<span class="chm-pre-ok">✓ Your plan uses this home</span>' : `<button type="button" class="chm-useplan" data-plan="${x.h.id}">${HOUSE}<span>Use this home in my plan</span></button>`, "pre nx");
      rows += row('<span class="chm-nxl">Ready to make an offer?</span>', (x) => preSent[homeKey(x.h)] ? '<span class="chm-pre-ok">✓ Sent to Stephanie</span>' : `<button type="button" class="chm-pre" data-pre="${x.h.id}">Get pre-approved for this home</button>`, "pre nx");
    }
    return `${isPub() ? pubLoanHtml() : `<div class="chm-loan"><div class="chm-lh"><b>Your loan</b><span>Tap a letter to see these homes with another option</span></div><div class="chm-lps">${pills}</div><div class="chm-lname"><span class="tag" style="background:var(${COLORS[loan]})">${LETTERS[loan]}</span>${esc(o.name)}</div></div>`}
      ${homeCards(L)}
      ${isPub() ? "" : '<h3 class="chc-every">Every line, side by side</h3>'}
      <div class="chm-show" role="group" aria-label="What to show">${[["both", "Both"], ["monthly", "Monthly"], ["cash", "Cash to close"]].map(([k, t]) => `<button type="button" class="chm-pill" data-show="${k}" aria-pressed="${show === k}">${t}</button>`).join("")}</div>
      ${isClient() && !homes.some((h) => h.inplan) ? `<button type="button" class="chm-tip" data-gonext="1">${HOUSE}<span><b>Like one?</b> Use it in your whole plan: payment, Future Refinance and every calculator.</span><i aria-hidden="true">↓</i></button>` : ""}
      <div class="chm-sw" hidden><span class="chm-swt">Swipe for next home →</span><span class="chm-swc"></span><button type="button" class="chm-btn out sm" data-nexthome="1">Next home ›</button></div>
      <div class="chm-tw"><table class="chm-t"><thead>${head}</thead><tbody>${rows}</tbody></table></div>
      <p class="chm-fine"><span class="mk">*</span> Our estimate: home insurance ${INS_PCT}% of the price a year${L.some((x) => x.h.est_taxes) ? `, property taxes ${TAX_PCT}% when the listing doesn't show them${L.some((x) => x.h.est_taxes && taxPct(x.h) !== TAX_PCT) ? ` (${NEW_CO_TAX_PCT}% for new construction in Colorado)` : ""}` : ""}. ${o.type === "conv" && +o.downPct < 20 ? (isPub() ? "Mortgage insurance is our estimate for good credit. " : "Mortgage insurance from the same option. ") : ""}${anyBd ? "Year 1 is the payment while the seller's buydown lasts. " : ""}${isPub() ? "Closing costs are our typical purchase fees for each price." : "Closing costs follow your plan's fees for each price."} Estimates only, not a rate quote or a loan offer. Equal Housing Lender.</p>
      ${msg ? `<div class="chm-msg${/^Added|^Sent|^Thanks/.test(msg) ? " good" : ""}">${esc(msg)}</div>` : ""}
      ${agentHtml()}
      <div class="chm-foot">${isClient() ? '<button type="button" class="chm-btn navy" data-act="send">Send these to Stephanie</button>' : isPub() ? '<button type="button" class="chm-btn navy" data-act="pubsend">Have Stephanie check these</button>' : ""}<button type="button" class="chm-link" data-act="back">‹ Add or change homes</button>${isStaff() && !(typeof current !== "undefined" && current) ? '<span class="chm-left">Save this client to keep these homes.</span>' : ""}</div>`;
  }
  let drawnView = null;
  let inline = false;
  function draw() {
    if (guest) guest();
    const el = inEl(); if (!el || !(inline || document.body.classList.contains("chm-open"))) return;
    if (view === "found" && !homes.some((h) => h.status === "ok")) view = "add";
    if (view !== drawnView) { // a new step starts at its top
      const first = drawnView === null; drawnView = view; box.scrollTop = 0;
      if (inline && !first) setTimeout(() => { if (window.tmcScrollTo) tmcScrollTo(box); else box.scrollIntoView({ behavior: "smooth", block: "start" }); }, 30);
    }
    el.innerHTML = view === "compare" ? drawCompare() : view === "found" ? drawFound() : drawAdd();
    drawSteps();
    if (view === "compare") swipeUi();
    paintIntro(); syncPlan(true);
  }
  // Steps bar under the title (David 2026-12-19: going back shouldn't get lost at the bottom)
  function stepOk(k) {
    const ok = homes.some((h) => h.status === "ok"), reading = homes.some((h) => h.status === "reading");
    if (k === "add") return true;
    if (k === "found") return ok && !reading;
    return ok && !reading && !questions().length;
  }
  function drawSteps() {
    const nav = document.getElementById("chmSteps"); if (!nav) return;
    const S = [["add", "Add homes"], ["found", "Check numbers"], ["compare", "Compare"]];
    nav.innerHTML = S.map(([k, t], i) => `<button type="button" data-step="${k}"${view === k ? ' aria-current="step"' : ""}${stepOk(k) ? "" : " disabled"}><b>${i + 1}</b>${t}</button>`).join('<span aria-hidden="true">›</span>');
  }
  // Phones: the next home peeks in from the right; a "Swipe for next home" tag + Next home button (like the loan table)
  let swiped = false;
  function swipeUi() {
    const w = box.querySelector(".chm-tw"), t = w && w.querySelector("table"), bar = box.querySelector(".chm-sw");
    if (!w || !t || !bar) return;
    const n = t.rows[0].cells.length - 1, first = t.rows[0].cells[0].offsetWidth, colW = n ? (t.scrollWidth - first) / n : 1;
    const over = n > 1 && w.scrollWidth > w.clientWidth + 4;
    bar.hidden = !over; w.classList.toggle("can-swipe", over);
    if (!over) return;
    const shown = () => Math.max(1, Math.floor((w.clientWidth - first + 12) / colW));
    const at = () => Math.min(n - 1, Math.round(w.scrollLeft / colW));
    const paint = () => {
      const i = at(), end = w.scrollLeft + w.clientWidth >= w.scrollWidth - 4, last = Math.min(n, i + shown());
      w.classList.toggle("at-end", end);
      bar.querySelector(".chm-swc").textContent = `${shown() > 1 ? `Homes ${i + 1}–${last}` : `Home ${i + 1}`} of ${n}`;
      const nx = bar.querySelector("[data-nexthome]");
      nx.textContent = end ? "‹ First home" : "Next home ›"; nx.dataset.nexthome = end ? "0" : String(i + 1);
      bar.querySelector(".chm-swt").classList.toggle("gone", swiped || end);
    };
    w._colW = colW;
    w.addEventListener("scroll", () => { if (w.scrollLeft > 20) swiped = true; paint(); }, { passive: true });
    paint();
  }

  /* ---------- Events ---------- */
  box.addEventListener("click", async (e) => {
    if (e.target === box || e.target.closest(".chm-x")) { close(); return; }
    const t = e.target.closest("[data-act],[data-rm],[data-pin],[data-plan],[data-gonext],[data-ptype],[data-qa],[data-loan],[data-show],[data-mkopt],[data-more],[data-split],[data-step],[data-nexthome],[data-pre],[data-matter],[data-ohome]"); if (!t) return;
    const d = t.dataset;
    if (d.matter) { matter = d.matter; openId = null; draw(); const b = box.querySelector(`[data-matter="${matter}"]`); if (b) b.focus({ preventScroll: true }); return; }
    if (d.ohome) { openId = t.getAttribute("aria-expanded") === "true" ? -1 : +d.ohome; draw(); const b = box.querySelector(`[data-ohome="${d.ohome}"]`); if (b) b.focus({ preventScroll: true }); return; }
    if (d.rm) {
      const h = homes.find((x) => String(x.id) === d.rm); if (!h || h.pinned) return;
      if (h.status === "ok" && !h.rmAsk) { homes.forEach((x) => { x.rmAsk = false; }); h.rmAsk = true; draw(); setTimeout(() => { if (h.rmAsk) { h.rmAsk = false; draw(); } }, 4000); return; }
      homes = homes.filter((x) => x !== h); msg = ""; draw(); paintIntro(); queueSave(); return;
    }
    if (d.ptype) { pub.type = d.ptype; pub.down = PUB_DOWN[d.ptype]; pub.rateTyped = false; pubScenario(); draw(); queueSave(); return; }
    if (d.gonext) { const r = document.getElementById("chmNext"); if (r) r.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    if (d.plan) {
      const h = homes.find((x) => String(x.id) === d.plan); if (!h) return;
      usePlan(h); close();
      const hub = document.getElementById("mineBar"); if (hub) setTimeout(() => window.scrollTo({ top: Math.max(0, hub.getBoundingClientRect().top + scrollY - 12), behavior: "smooth" }), 80);
      return;
    }
    if (d.pin) { const h = homes.find((x) => String(x.id) === d.pin); if (h) { h.pinned = !h.pinned; h.rmAsk = false; draw(); paintIntro(); queueSave(); } return; }
    if (d.qa) { answer(d.qa, t.closest(".chm-q")); return; }
    if (d.more) { addTo = +d.more; $("chmFile").click(); return; }
    if (d.step) { if (!t.disabled) { view = d.step; msg = ""; draw(); if (view === "compare") queueSave(); } return; }
    if (d.nexthome) { const w = box.querySelector(".chm-tw"); if (w) w.scrollTo({ left: +d.nexthome * (w._colW || 120), behavior: "smooth" }); swiped = true; return; }
    if (d.pre) { const h = homes.find((x) => String(x.id) === d.pre); if (h) preapprove(h, t); return; }
    if (d.split) { const g = homes.find((x) => String(x.id) === d.split); if (g) { split(g); draw(); queueSave(); } return; }
    if (d.loan) { loan = +d.loan; draw(); queueSave(); return; }
    if (d.show) { show = d.show; draw(); return; }
    if (d.mkopt) { const h = homes.find((x) => String(x.id) === d.mkopt); if (h) makeOption(h); return; }
    const a = d.act;
    if (a !== "lookup" && a !== "what") foundId = null;
    if (a === "pick") { addTo = null; $("chmFile").click(); }
    else if (a === "agent") { if (!agentBusy) agentSet(!agentOn); }
    else if (a === "what") { whatOpen = !whatOpen; draw(); }
    else if (a === "typeopen") { typeOpen = !typeOpen; pasteOpen = false; draw(); const e = document.getElementById("chmTA"); if (typeOpen && e) e.focus(); }
    else if (a === "typeadd") typeAdd();
    else if (a === "typefocus") { const e = document.getElementById("chmTA"); if (e) { e.scrollIntoView({ behavior: "smooth", block: "center" }); e.focus({ preventScroll: true }); } }
    else if (a === "lookup") addrLookup();
    else if (a === "hellosend") { if (!helloBusy) helloSend(); }
    else if (a === "hellono") { helloAsk = ""; helloMsg = ""; homes = homes.filter((h) => h.status !== "hello"); typeOpen = true; draw(); const e = document.getElementById("chmTA"); if (e && helloAddr && !e.value) e.value = helloAddr; helloAddr = ""; if (e) { e.scrollIntoView({ behavior: "smooth", block: "center" }); e.focus({ preventScroll: true }); } }
    else if (a === "paste") { pasteOpen = !pasteOpen; draw(); if (pasteOpen) $("chmPaste").focus(); }
    else if (a === "readpaste") {
      const v = ($("chmPaste").value || "").trim(); if (v.length < 15) return;
      if (homes.length >= MAX_HOMES) { msg = `Up to ${MAX_HOMES} homes at a time. Remove one to add another.`; draw(); return; }
      pasteOpen = false; const h = { id: nextId++, status: "reading" }; homes.push(h); read(h, { text: v });
    }
    else if (a === "type") {
      if (homes.length >= MAX_HOMES) { msg = `Up to ${MAX_HOMES} homes at a time. Remove one to add another.`; draw(); return; }
      homes.push({ id: nextId++, status: "ok", address: "", price: 0, taxes: 0, taxes_source: "none", hoa: 0, hoa_source: "not_shown", credit: 0, credit_use: "costs", buydown: "none" });
      view = "found"; draw();
    }
    else if (a === "next") { view = "found"; draw(); }
    else if (a === "compare") { view = "compare"; msg = ""; draw(); queueSave(); }
    else if (a === "back") { view = "add"; msg = ""; draw(); } // David 2026-12-20: straight to the add step, at its top
    else if (a === "pubsend") {
      clearTimeout(saveTimer); saveNow(false);
      const b = document.getElementById("talkBtn"); if (b) b.click();
    }
    else if (a === "send") {
      t.disabled = true; clearTimeout(saveTimer);
      const ok = await saveNow(true);
      msg = ok ? "Sent! Stephanie has these homes and your numbers, and she'll be in touch." : "Couldn't send just now. Please try again, or call or text Stephanie at (303) 931-6776.";
      draw();
    }
  });
  box.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { close(); return; }
    if (e.key === "Enter" && e.target.id === "chmAddr") { e.preventDefault(); addrLookup(); return; }
    if (e.key === "Enter" && /^chmT[APHT]$/.test(e.target.id || "")) { e.preventDefault(); typeAdd(); return; }
    const q = e.target.closest && e.target.closest("[data-qin]");
    if (q && e.key === "Enter") { e.preventDefault(); answer(q.dataset.qin, q.closest(".chm-q")); }
    if (e.target.id === "chmAddr" && e.key === "Enter") { e.preventDefault(); addrLookup(); }
  });
  // The buyer's own notes on a home (David 2026-12-20: "strange hallway or beige paint"): saved as they type, no redraw
  box.addEventListener("input", (e) => {
    const t = e.target;
    if (t.dataset && t.dataset.hello) { hv[t.dataset.hello] = t.type === "checkbox" ? t.checked : t.value; return; }
    if (!t.dataset || !t.dataset.bnote) return;
    const h = homes.find((x) => String(x.id) === t.dataset.h); if (!h) return;
    h.buyer_note = t.value.slice(0, 300); queueSave();
  });
  // Fixing a number on a home card
  box.addEventListener("change", (e) => {
    const t = e.target, h = t.dataset && homes.find((x) => String(x.id) === t.dataset.h);
    if (t.id === "chmFile") { addFiles(t.files); t.value = ""; return; }
    if (t.dataset && (t.dataset.pdown || t.dataset.prate)) {
      const v = +t.value;
      if (t.dataset.pdown) pub.down = Math.min(100, Math.max(pub.type === "fha" ? 3.5 : 0, isFinite(v) ? v : PUB_DOWN[pub.type]));
      else if (v >= 1 && v <= 15) { pub.rate = v; pub.rateTyped = true; } else { pub.rateTyped = false; }
      pubScenario(); draw(); queueSave(); return;
    }
    if (!h || t.dataset.bnote) return;
    if (t.dataset.look) {
      const i = homes.indexOf(h), l = lookOf(h, i), k2 = t.dataset.look;
      l[k2] = k2 === "porch" ? t.checked : k2 === "stories" || k2 === "garage" ? +t.value : t.value;
      h.look = l; h.look_fix = true; draw(); queueSave(); return;
    }
    const k = t.dataset.k;
    if (k === "buydown") h.buydown = t.value;
    else {
      h[k] = Math.max(0, Math.round(+t.value || 0));
      if (k === "taxes") { h.est_taxes = false; h.ans_taxes = true; if (h.taxes) h.taxes_source = "listing"; }
      if (k === "hoa") h.ans_hoa = true;
      if (k === "credit" && h.credit && !h.credit_use) h.credit_use = "costs";
    }
    draw(); queueSave();
  });

  let lastFocus = null;
  async function open(add) {
    if (!window.tmcHomesOk()) return;
    lastFocus = document.activeElement;
    document.body.classList.add("chm-open");
    inEl().innerHTML = `<p class="chm-lead">Loading…</p>`;
    await loadSaved();
    if (add === true) view = "add";
    draw();
    addrCheck();
    box.querySelector(".chm-x").focus();
  }
  function close() {
    document.body.classList.remove("chm-open");
    if (homes.some((h) => h.status === "ok")) { clearTimeout(saveTimer); saveNow(false); }
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  window.tmcCompareHomes = { open, close, mountPublic };
  // Decide together (decide-together.js): their homes with this plan's payment and cash to close, pinned ones first
  window.tmcHomesList = async function () {
    if (!window.tmcHomesOk || !tmcHomesOk()) return [];
    await loadSaved();
    const res = results(), L = res ? [...res.list].sort((a, b) => (b.h.pinned ? 1 : 0) - (a.h.pinned ? 1 : 0)) : [];
    return L.map((x) => ({ k: homeKey(x.h), name: nameOf(x), price: x.h.price, pay: Math.round(x.r.total), cash: Math.round(x.r.cashToClose), svg: (w) => houseSvg(x.h, homes.indexOf(x.h), w) }));
  };
  window.tmcHouse = (look, w) => houseSvg({ look }, 0, w);
  // Decide together adds a home without leaving its own screen: it shows the ways in and the questions, we do the reading, lookup and saving
  let addHad = 0, addSaid = "";
  window.tmcHomesAdd = {
    async begin(paint) { await loadSaved(); homes = homes.filter((h) => h.status === "ok"); addHad = homes.length; msg = ""; addSaid = ""; guest = paint; await addrCheck(); },
    state() {
      const bad = homes.find((h) => h.status === "err"), ok = homes.filter((h) => h.status === "ok").length, q = questions()[0], busy = addrBusy || homes.some((h) => h.status === "reading");
      return { busy, q: !busy && q ? qHtml(q) : "", added: !busy && !q && (ok > addHad || /^Added/.test(msg)), msg: bad ? bad.err : addrRest && !msg ? "Address lookups are taking a little break. You can snap the listing or type it in." : msg, addr: !!addrOn, last: addSaid };
    },
    snap(files) { homes = homes.filter((h) => h.status !== "err"); addTo = null; addFiles(files); },
    lookup(v) { addSaid = v; homes = homes.filter((h) => h.status !== "err"); addrLookup(v); },
    type(x) { homes = homes.filter((h) => h.status !== "err"); typeAdd(x); },
    answer,
    end() { guest = null; msg = ""; homes = homes.filter((h) => h.status !== "err"); if (homes.length && !questions().length) view = "compare"; paintIntro(); syncPlan(true); if (homes.length) queueSave(); }
  };
  if (window.tmcHomesMountTo) { const el = window.tmcHomesMountTo; window.tmcHomesMountTo = null; mountPublic(el); }
  // The website page shows Compare homes right in the page instead of full screen
  async function mountPublic(el) {
    inline = true; box.classList.add("inline"); el.appendChild(box);
    box.removeAttribute("aria-modal"); box.setAttribute("role", "region");
    const ts = document.createElement("div"); ts.id = "chmTs"; ts.className = "chm-ts"; box.querySelector(".chm-box").appendChild(ts);
    pubScenario();
    await loadSaved(); draw();
    if (window.tmcToolReady) tmcToolReady(); // the page stays out of sight until now (workspace.html)
    tsLoad(); addrCheck();
    if (typeof ratesReady !== "undefined" && ratesReady.then) ratesReady.then(() => { if (!pub.rateTyped) { pubScenario(); draw(); } });
  }
  // "Talk this over with Stephanie" on the website: the homes and numbers they're sending
  window.tmcHomesSummary = function () {
    const res = results(), L = res ? res.list : [], o = res && res.opts[0];
    const usd = (v) => money(v);
    const lines = L.map((x, i) => [`${i + 1}) ${noSsnHome(x.h.address, "[removed]") || "A home (no address)"}: ${usd(x.h.price)}${x.h.beds ? ` · ${x.h.beds} bd` : ""}${x.h.baths ? ` ${x.h.baths} ba` : ""}`,
      `   Payment about ${usd(x.r.total)}/mo · Cash to close ${usd(x.r.cashToClose)}`,
      `   Taxes ${usd(x.h.taxes || 0)}/yr${x.h.est_taxes ? " (our estimate)" : ""} · HOA ${x.h.hoa ? usd(x.h.hoa) + "/mo" : "none"}${x.r.credit > 0.5 ? ` · Seller credit ${usd(x.r.credit)}` : ""}`,
      x.h.seller_offer ? `   Listing says: "${x.h.seller_offer}"` : "", (x.h.buyer_note || "").trim() ? `   Their note: "${noSsnHome(x.h.buyer_note, "[removed]").trim()}"` : ""].filter(Boolean).join("\n"));
    const loanTxt = o ? `${o.name} at ${pubRate()}%${pub.rateTyped ? " (rate they entered)" : " (our estimate)"}` : "";
    return { title: "Compare homes", text: `Compare homes on the website: ${L.length} home${L.length === 1 ? "" : "s"}${loanTxt ? ", with " + loanTxt : ""}\n\n${lines.join("\n\n")}`,
      short: `Compared ${L.length} home${L.length === 1 ? "" : "s"} on the website${L[0] ? `: ${shortName(L[0].h, 0)} ${usd(L[0].h.price)}, about ${usd(L[0].r.total)}/mo` : ""}` };
  };

  // Staff: when the client is looking at their plan with one of their homes, say so in the file, with a one-tap switch
  window.tmcHomesStaffNote = async function () {
    const old = document.getElementById("planHomeNote"); if (old) old.remove();
    if (!isStaff() || typeof current === "undefined" || !current || !current.id || !cmpCalc()) return;
    const id = current.id;
    let row = null;
    try { const { data } = await sb.from("compare_homes").select("homes").eq("comparison_id", id).maybeSingle(); row = data; } catch (e) { return; }
    if (!current || current.id !== id || !row || !Array.isArray(row.homes)) return;
    const h = row.homes.find((x) => x && x.inplan && x.price > 0); if (!h) return;
    if (typeof syncActive === "function") syncActive();
    const c = cmpCalc(), now = +c.data.price || 0;
    if (Math.round(now) === Math.round(h.price) && Math.round(+c.data.taxes || 0) === Math.round(+h.taxes || 0)) return;
    const skip = "tmc_planhome_skip:" + id + ":" + planKey(h);
    try { if (sessionStorage.getItem(skip)) return; } catch (e) { /* show it */ }
    const who = ((current.client_name || "").trim().split(/\s+/)[0]) || "Your client";
    const n = document.createElement("div"); n.id = "planHomeNote"; n.className = "plan-home-note"; n.setAttribute("role", "status");
    n.innerHTML = `<span class="phb-i">${HOUSE}</span><span class="phb-t"><b>${esc(who)}</b> is looking at the plan with <b>${esc((h.address || "a home").split(",")[0])}</b> at <b>${money(h.price)}</b>. Your plan uses ${money(now)}.</span><span class="phb-btns"><button type="button" class="phb-b" data-use="1">Use this home in the plan</button><button type="button" class="phb-x" data-skip="1">Not now</button></span>`;
    const hub = document.getElementById("hubSec"); hub.parentNode.insertBefore(n, hub);
    n.addEventListener("click", (e) => {
      if (e.target.closest("[data-skip]")) { try { sessionStorage.setItem(skip, "1"); } catch (er) { /* fine */ } n.remove(); return; }
      if (!e.target.closest("[data-use]")) return;
      if (typeof syncActive === "function") syncActive();
      applyAll(fromSaved([h])[0]);
      if (typeof calcChanged === "function") calcChanged();
      n.innerHTML = `<span class="phb-i" aria-hidden="true">✓</span><span class="phb-t">The plan now uses <b>${esc((h.address || "this home").split(",")[0])}</b> at <b>${money(h.price)}</b>. It saves by itself.</span>`;
      setTimeout(() => n.remove(), 6000);
    });
  };
})();
