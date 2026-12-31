/* "My version" on client links (David 2026-12-22): a client can change the home price, the down payment and what matters
 * most, and it's still there when they come back. Stephanie's plan is never touched.
 *
 * Kept as a few changes on top of her plan, not as a copy, so a new rate from Stephanie shows up in their version too:
 *   { on, price, downs: [{ i, name, was, pct }], matter, calcs: { <tab id>: { price, down } }, was_price, opts }
 * Saved through draft-reader "mine" mode into client_versions (supabase/030_client_versions.sql), one row per client file.
 * Only prices, down payments and priorities are ever sent: income, debts and everything else they type in a calculator
 * stays on their screen. A home picked in Compare homes is part of their version too, but it's saved with their homes.
 * Staff devices opening the link start on Stephanie's plan, can look at the client's version, and never save over it.
 * Staff side: a note on top of the file (tmcMineStaffNote), lines under Client views (tmcMineHtml), and the view email.
 * Uses the workspace page's globals: $, sb, file, state, analyze, analyzeAll, activeCalc, showCalc, convPmi, loanClass... */
(function () {
  const FN = SUPABASE_URL + "/functions/v1/draft-reader";
  const esc = (x) => String(x ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const money = (v) => "$" + Math.round(+v || 0).toLocaleString("en-US");
  const pc = (v) => +(+v || 0).toFixed(2) + "%";
  const copy = (o) => JSON.parse(JSON.stringify(o));
  const L = "ABCDEFGH";
  const MIN_PRICE = 10000, MAX_PRICE = 50000000;
  const MATTER = { cost: "the lowest total cost", pay: "the lowest monthly payment", cash: "the least cash to close", eq: "the most equity" };
  const has = (cls) => document.body.classList.contains(cls);
  const token = () => window.tmcClientToken || (typeof clientToken !== "undefined" ? clientToken : null);
  const isClient = () => has("readonly") && !!token();
  const isStaff = () => has("staff") && !has("readonly");
  const staffDev = () => { try { if (localStorage.getItem("tmc_staff_device") === "1") return true; } catch (e) { /* private mode */ } return new URLSearchParams(location.search).get("notrack") === "1"; };

  /* ---------- The numbers ---------- */
  const mainOf = (calcs) => calcs.find((c) => c.kind === "compare") || null;
  // "30 Yr Fixed - 10% Down" has to say the new down payment
  const rename = (n, pct) => { let t = String(n || "").replace(/\d+(?:\.\d+)?\s*%(\s*down)/ig, `${+(+pct).toFixed(2)}%$1`); if (pct < 20) t = t.replace(/[,\s-]*\bno (?:P?MI)\b/i, ""); return t.trim(); };
  const MIN_DOWN = { conv: 3, fha: 3.5, va: 0, jumbo: 10 };
  const minDown = (s) => Math.min(MIN_DOWN[s.type] ?? 0, +s.downPct || 0);
  // A saved down payment counts only while Stephanie's option is still the same one
  const downFor = (m, s, i) => { const d = (m.downs || []).find((x) => x.i === i && x.name === (s.name || "") && Math.abs(x.was - (+s.downPct || 0)) < 0.001); return d ? d.pct : null; };
  function deriveCompare(o, m, home) {
    let d = copy(o);
    d.scenarios = (d.scenarios || []).map((s, i) => {
      const p = downFor(m, s, i); if (p === null || Math.abs(p - s.downPct) < 0.001) return s;
      const x = { ...s, downPct: p, name: rename(s.name, p) };
      if (x.type === "conv") { x.mi = convPmi(p, x.term, x.fthb); delete x.miMode; delete x.miUsd; }
      return x;
    });
    if (home && home.planWith) d = home.planWith(d, home.h);
    else if (m.price && (m.price !== Math.round(+o.price || 0) || d.scenarios.some((s) => s.home))) {
      const was = +o.price || 0;
      // taxes and insurance follow the price, the same way they do in Stephanie's boxes
      for (const k of ["taxes", "insurance"]) { const p = o[k === "taxes" ? "taxPct" : "insPct"] ?? (was ? (+o[k] || 0) / was * 100 : 0); d[k] = Math.round(m.price * p / 100 / 10) * 10; }
      d.price = m.price;
      d.scenarios.forEach((s) => { delete s.home; if (d.scAll && d.scAll.pct) s.credit = Math.round(m.price * d.scAll.v / 100); });
    }
    d.scenarios.forEach((s) => {
      const base = Math.max((s.home ? +s.home.price : +d.price) * (1 - s.downPct / 100), 0);
      if (s.miMode === "usd" && s.type === "conv") s.miUsd = Math.round(base * (+s.mi || 0) / 1200 * 100) / 100;
      // down payment help or a second loan can't be more than a smaller down payment
      const down = Math.round((s.home ? +s.home.price : +d.price) * s.downPct / 100); if (+s.amt2 > down && down > 0) s.amt2 = down;
    });
    if (MATTER[m.matter]) d.matter = m.matter;
    return d;
  }
  // The other calculators: which of their boxes are the home price and the down payment
  const KEYS = ["price", "taxes", "insurance", "hoa", "escrow", "downPct", "downUsd"];
  const pick = (d) => { const r = {}; KEYS.forEach((k) => { if (k in d) r[k] = d[k]; }); return r; };
  const priceIn = (d) => ("price" in d && +d.price > 0 ? Math.round(+d.price) : null);
  const downIn = (d) => { if (!("downPct" in d) || d.downPct === "" || d.downPct == null) return null; const r = amtRead(d.downPct, +d.price || 0, 100, d.downUsd); return r.blank ? null : +r.pct.toFixed(2); };
  function deriveCalc(o, id, m, home, main) {
    let d = copy(o); const own = (m.calcs || {})[id] || {};
    if (!("price" in d)) return d;
    const setPrice = (p) => {
      const was = +o.price || 0;
      if (was > 0) for (const k of ["taxes", "insurance"]) if (+d[k] > 0) d[k] = Math.round(+d[k] * p / was);
      if ("escAuto" in d && d.escAuto !== false) d.escrow = "";
      d.price = p;
    };
    const follows = main && (!(+o.price > 0) || Math.round(+o.price) === Math.round(+main.price)); // the same home as the plan, not a rental
    if (own.price) setPrice(own.price);
    else if (home && home.calcWith) d = home.calcWith(d, home.h);
    else if (m.price && follows) setPrice(m.price);
    const setDown = (p) => { d.downPct = p; if ("downUsd" in d) d.downUsd = 0; };
    const a = main && main.scenarios && main.scenarios[0], ad = a ? downFor(m, a, 0) : null, od = downIn(o);
    if (own.down != null) setDown(own.down);
    else if (ad !== null && follows && od !== null && Math.abs(od - a.downPct) < 0.01) setDown(ad);
    return d;
  }

  /* ---------- What the client changed ---------- */
  const blank = () => ({ on: true, price: null, downs: [], matter: null, calcs: {} });
  let mine = blank(), orig = null, home = null, last = {}, stash = {}, live = false, open = false, saveTimer = 0, applyTimer = 0, dirty = false, saved = "", undo = null, note = "", loaded = false;
  const main = () => (orig ? mainOf(orig) : null);
  function snap() { if (!orig && typeof file !== "undefined" && file) { if (typeof syncActive === "function") syncActive(); orig = file.calcs.map((c) => ({ id: c.id, kind: c.kind, data: copy(c.data) })); } return !!orig; }
  const isRefi = () => { try { return isRefiFile(); } catch (e) { return false; } };
  const cmpDiff = () => { const o = main(); return !!o && !isRefi() && ((!!mine.price && (mine.price !== Math.round(+o.data.price || 0) || (o.data.scenarios || []).some((s) => s.home))) || (o.data.scenarios || []).some((s, i) => { const p = downFor(mine, s, i); return p !== null && Math.abs(p - s.downPct) > 0.001; })); };
  const calcDiff = () => !!orig && orig.some((o) => o.kind !== "compare" && mine.calcs[o.id]);
  const diff = () => cmpDiff() || calcDiff() || !!home;
  const want = (o) => (o.kind === "compare" ? deriveCompare(o.data, mine, home) : deriveCalc(o.data, o.id, mine, home, (main() || {}).data));

  // Puts their version (or Stephanie's plan) into every tab. redraw false: the open calculator already shows it.
  function put(redraw) {
    if (!snap() || live) return;
    syncActive();
    const frv = activeCalc().kind === "compare" && state.frefi && state.frefi.view === "fr";
    for (const c of file.calcs) {
      const o = orig.find((x) => x.id === c.id); if (!o) continue;
      if (c.kind === "compare") {
        const d = mine.on ? want(o) : copy(o.data);
        if (MATTER[mine.matter]) d.matter = mine.matter;
        d.horizon = c.data.horizon; if (c.data.frefi) d.frefi = c.data.frefi; // years they tapped stay as they are
        c.data = d; continue;
      }
      if (!mine.on) { if (!stash[c.id]) { stash[c.id] = c.data; c.data = copy(o.data); } continue; }
      if (stash[c.id]) { c.data = stash[c.id]; delete stash[c.id]; } // the other boxes they changed come back with their version
      const w = pick(want(o)), key = JSON.stringify(w);
      if (key !== (last[c.id] || JSON.stringify(pick(o.data)))) { if (redraw !== false || c !== activeCalc()) Object.assign(c.data, w); last[c.id] = key; }
    }
    if (redraw === false) return;
    showCalc();
    if (frv && state.frefi) { state.frefi.view = "fr"; if (typeof frChanged === "function") frChanged(false); }
  }

  /* ---------- Saving ---------- */
  // Each option's payment and cash to close with their numbers, so Stephanie sees where they landed
  function outcome() {
    const o = main(); if (!o || !cmpDiff()) return [];
    const keep = { ...state };
    try { Object.assign(state, want(o)); return state.scenarios.slice(0, 4).map((s) => { const r = analyze(s); return { name: s.name || "", pay: Math.round(r.total), cash: Math.round(r.cashToClose) }; }); }
    catch (e) { return []; }
    finally { for (const k of Object.keys(state)) if (!(k in keep)) delete state[k]; Object.assign(state, keep); }
  }
  const post = (body, bye) => fetch(FN, { method: "POST", keepalive: !!bye, headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: "Bearer " + SUPABASE_KEY }, body: JSON.stringify({ mode: "mine", token: token(), ...body }) }).then((r) => r.json()).catch(() => ({}));
  function queueSave() { dirty = true; saved = ""; paint(); clearTimeout(saveTimer); saveTimer = setTimeout(() => saveNow(), 1200); }
  async function saveNow(bye) {
    clearTimeout(saveTimer);
    if (!dirty || staffDev()) { dirty = false; return; }
    dirty = false;
    const o = main(), j = await post({ action: "save", version: { ...mine, calcs: Object.fromEntries(Object.entries(mine.calcs).map(([id, c]) => [id, { ...c, title: (file.calcs.find((x) => x.id === id) || {}).title || "" }])), was_price: o ? Math.round(+o.data.price || 0) : 0, opts: outcome() } }, bye);
    if (dirty) return; // changed again meanwhile: the next save answers
    saved = j && j.ok ? "ok" : "err"; paint();
  }
  addEventListener("pagehide", () => { if (dirty) saveNow(true); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && dirty) saveNow(true); });

  /* ---------- The bar: right under the four answers (they stay first on the screen), or above another calculator ---------- */
  function place(el) {
    const cmp = activeCalc().kind === "compare", at = document.getElementById(cmp ? "highlights" : "answerSec");
    if (cmp ? at.nextElementSibling === el : at.previousElementSibling === el) return;
    at.insertAdjacentElement(cmp ? "afterend" : "beforebegin", el);
  }
  const downsNow = () => { const o = main(); return o ? (o.data.scenarios || []).map((s, i) => downFor(mine, s, i) ?? (+s.downPct || 0)) : []; };
  function sum() {
    const o = main(); if (!o) return "";
    const p = !mine.on ? +o.data.price : home ? home.h.price : mine.price || +o.data.price, mixed = !home && !(mine.on && mine.price) && o.data.scenarios.some((s) => s.home);
    const ds = [...new Set(mine.on ? downsNow() : o.data.scenarios.map((s) => +s.downPct || 0))].sort((a, b) => a - b);
    const dt = ds.length < 2 ? pc(ds[0]) : ds.length === 2 ? `${pc(ds[0])} or ${pc(ds[1])}` : `${pc(ds[0])} to ${pc(ds[ds.length - 1])}`;
    return `<b>${mixed ? "Your homes" : money(p)}</b>${mine.on && home ? ` · <button type="button" class="mv-l" data-mv="home">${esc(home.name)}</button>` : ""} · <b>${dt}</b> down`;
  }
  function say(changed) {
    if (staffDev()) return changed || mine.matter ? "You're on a staff device, so nothing here saves over your client's version." : "";
    if (saved === "err") return "Couldn't save just now. Your changes stay on this screen.";
    if (changed) return dirty ? "Saving…" : "Your price and down payment are saved, and Stephanie can see them. She'll confirm your rate.";
    if (mine.matter) return dirty ? "Saving…" : "What matters most to you is saved, and Stephanie can see it.";
    return "";
  }
  function over() { // a loan over the usual limit may not keep Stephanie's rate
    const o = main(); if (!mine.on || !o || !cmpDiff()) return "";
    const d = want(o), big = (s, x) => { const b = (s.home ? +s.home.price : +x.price) * (1 - s.downPct / 100); return s.type === "fha" ? b > (fhaLimit(where().st, where().county) || FHA_CEIL) : s.type === "conv" && ["jumbo", "unknown"].includes(loanClass(b, where().st, where().county).kind); };
    const i = d.scenarios.map((s, k) => (big(s, d) && !big(o.data.scenarios[k], o.data) ? L[k] : "")).filter(Boolean);
    return i.length ? `Option ${i.join(", ")} may be over the usual loan limit, so the rate and terms could change. Ask Stephanie.` : "";
  }
  function box() {
    let el = document.getElementById("mineBar");
    if (!el) {
      el = document.createElement("section"); el.id = "mineBar"; el.className = "mv"; el.setAttribute("aria-label", "Your version of the plan");
      place(el);
      el.innerHTML = '<div class="mv-top"></div><div class="mv-ed" hidden></div><p class="mv-n" role="status"></p><p class="mv-pr">My version: the home price or down payment was changed from the plan Stephanie prepared. Estimates only, not a rate quote.</p>';
      el.addEventListener("click", onClick); el.addEventListener("input", onInput); el.addEventListener("change", onChange);
      el.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("input")) e.target.blur(); if (e.key === "Escape" && open) { open = false; draw(); } });
    }
    return el;
  }
  function draw() { const el = box(); editor(el.querySelector(".mv-ed")); paint(); }
  function paint() {
    if (!isClient() || !snap()) return;
    const el = box(), cmp = activeCalc().kind === "compare", refi = isRefi(), changed = diff(), can = cmp && !refi && !live;
    el.hidden = live || !(can || changed || (cmp && mine.matter));
    if (el.hidden) return;
    place(el);
    el.classList.toggle("yours", changed && mine.on);
    const top = el.querySelector(".mv-top"), html = `${changed ? `<div class="seg" role="group" aria-label="Whose numbers to show"><button type="button" data-mv="mine" aria-pressed="${mine.on}">My version</button><button type="button" data-mv="hers" aria-pressed="${!mine.on}">Stephanie's plan</button></div>` : ""}${can ? `<span class="mv-s">${sum()}</span><button type="button" class="mv-b" data-mv="edit" aria-expanded="${open}">${open ? "Done" : changed ? "Change" : `Try your<span class="mv-w"> own numbers</span><span class="mv-ph">s</span>`}</button>` : ""}${undo ? '<button type="button" class="mv-l" data-mv="undo">Undo</button>' : ""}`;
    if (top._h !== html) {
      const f = top.contains(document.activeElement) ? document.activeElement.dataset.mv : null;
      top.innerHTML = top._h = html;
      if (f) { const b = top.querySelector(`[data-mv="${f}"]`); if (b) b.focus({ preventScroll: true }); }
    }
    el.querySelector(".mv-ed").hidden = !(open && can);
    const so = el.querySelector('[data-mv="over"]'); if (so) so.hidden = !changed;
    const n = el.querySelector(".mv-n"), t = [note, mine.on ? over() : "", open && !changed && !staffDev() ? "Your changes save by themselves, and Stephanie can see them." : say(changed)].filter(Boolean).join(" ");
    if (n.textContent !== t) n.textContent = t; n.hidden = !t;
  }
  // One down payment box when the options agree; one per option when comparing down payments is the point
  const perOpt = () => { const o = main(); return new Set(o.data.scenarios.map((s) => +s.downPct || 0)).size > 1; };
  function editor(ed) {
    if (!open || !main()) { ed.innerHTML = ""; return; }
    const o = main().data, ds = downsNow(), price = home ? home.h.price : mine.price || +o.price;
    const dBox = (i, lab) => `<label><span>${lab}</span><div class="affix"><input type="text" inputmode="decimal" autocomplete="off" data-dn="${i}" value="${+ds[Math.max(i, 0)].toFixed(2)}"><span>%</span></div><small data-eq="${i}"></small></label>`;
    ed.innerHTML = `<label class="mv-p"><span>Home price</span><div class="affix pre"><span>$</span><input type="text" inputmode="numeric" autocomplete="off" data-money data-pr value="${Math.round(price).toLocaleString("en-US")}"></div></label>
      ${perOpt() ? o.scenarios.map((s, i) => dBox(i, `Down, option ${L[i]}`)).join("") : dBox(-1, "Down payment")}
      <button type="button" class="mv-l" data-mv="over">Start over</button>`;
    eqs();
  }
  function eqs() { document.querySelectorAll("#mineBar [data-dn]").forEach((t) => { t.nextElementSibling.style.visibility = num(t.value) > 100 || /\$/.test(t.value) ? "hidden" : ""; }); const o = main().data, p = home ? home.h.price : mine.price || +o.price, ds = downsNow(); document.querySelectorAll("#mineBar [data-eq]").forEach((e) => { e.textContent = "= " + money(p * ds[Math.max(+e.dataset.eq, 0)] / 100); }); }
  const num = (v) => { const p = amtParse(v); return p.num; };
  function readPrice(v) { const p = Math.round(num(v)); return p >= MIN_PRICE && p <= MAX_PRICE ? p : null; }
  // Under 100 is a percent, more is dollars (50,000)
  function readDown(v) { const o = main().data, p = home ? home.h.price : mine.price || +o.price, r = amtRead(String(v), p, 100); return r.blank ? null : Math.min(100, +r.pct.toFixed(2)); }
  function setDowns(ix, pct, final) {
    const S = main().data.scenarios; note = "";
    S.forEach((s, i) => {
      if (ix >= 0 && i !== ix) return;
      const lo = minDown(s), p = Math.max(pct, lo);
      if (p > pct && final) note = `${s.type === "fha" ? "FHA loans need" : s.type === "va" ? "VA loans need" : s.type === "jumbo" ? "Jumbo loans usually need" : "Conventional loans need"} at least ${pc(lo)} down${S.length > 1 ? `, so option ${L[i]} uses that` : ""}.`;
      mine.downs = mine.downs.filter((d) => d.i !== i);
      if (Math.abs(p - s.downPct) > 0.001) mine.downs.push({ i, name: s.name || "", was: +s.downPct || 0, pct: p });
    });
  }
  function onInput(e) {
    const t = e.target; undo = null; note = "";
    if (t.matches("[data-pr]")) { const p = readPrice(t.value); if (!p) return; setPrice(p); }
    else if (t.matches("[data-dn]")) { const p = readDown(t.value); if (p === null) return; setDowns(+t.dataset.dn, p); }
    else return;
    mine.on = true; eqs(); queueSave();
    clearTimeout(applyTimer); applyTimer = setTimeout(() => put(), 350);
  }
  function onChange(e) { // leaving a box: tidy it up, and say when a loan type needs more down
    const t = e.target;
    if (t.matches("[data-pr]")) { const o = main().data; t.value = Math.round(home ? home.h.price : mine.price || +o.price).toLocaleString("en-US"); }
    else if (t.matches("[data-dn]")) {
      const p = readDown(t.value), i = +t.dataset.dn; if (p !== null) setDowns(i, p, true);
      const s = downsNow()[Math.max(i, 0)]; t.value = p === null || i >= 0 ? s : Math.max(p, Math.min(...downsNow())); eqs(); paint();
    }
  }
  function setPrice(p) {
    mine.price = p === Math.round(+main().data.price || 0) && !main().data.scenarios.some((s) => s.home) ? null : p;
    if (home) { home = null; if (window.tmcHomesLeavePlan) tmcHomesLeavePlan(); } // typing a price means it's no longer that home
  }
  function onClick(e) {
    const b = e.target.closest("[data-mv]"); if (!b) return; const a = b.dataset.mv;
    if (a === "home") { if (window.tmcCompareHomes) tmcCompareHomes.open(); return; }
    if (a === "edit") { open = !open; note = ""; if (open && !mine.on) { mine.on = true; put(); queueSave(); } draw(); if (open) { const i = document.querySelector("#mineBar [data-pr]"); i.focus({ preventScroll: true }); i.select(); } return; }
    if (a === "mine" || a === "hers") { const on = a === "mine"; if (on === mine.on) return; mine.on = on; if (!on) open = false; note = ""; put(); queueSave(); draw(); return; }
    if (a === "over") { undo = { mine: copy(mine), stash: Object.fromEntries(file.calcs.filter((c) => c.kind !== "compare").map((c) => [c.id, copy(c.data)])), home }; mine = { ...blank(), matter: mine.matter }; if (home) { home = null; if (window.tmcHomesLeavePlan) tmcHomesLeavePlan(); } last = {}; resetCalcs(); open = false; note = "You're back on Stephanie's plan."; }
    if (a === "undo" && undo) { mine = undo.mine; const u = undo; undo = null; note = ""; file.calcs.forEach((c) => { if (u.stash[c.id]) c.data = u.stash[c.id]; }); if (u.home && window.tmcHomesUsePlan) { home = u.home; tmcHomesUsePlan(u.home.h); } last = {}; }
    put(); queueSave(); draw();
  }
  function resetCalcs() { stash = {}; file.calcs.forEach((c) => { const o = orig.find((x) => x.id === c.id); if (o && c.kind !== "compare") c.data = copy(o.data); }); }

  /* ---------- Hooks the page calls ---------- */
  window.tmcMine = {
    // compare-homes.js: the home they picked for the whole plan (null = none). first: just loaded, not a tap.
    home(h, fns, first) {
      if (!isClient() || !snap()) return;
      home = h ? { h, ...fns } : null;
      if (h && !first) { mine.price = null; mine.on = true; for (const k of Object.keys(mine.calcs)) { delete mine.calcs[k].price; if (mine.calcs[k].down == null) delete mine.calcs[k]; } note = ""; undo = null; }
      if (first && !loaded) { paint(); return; } // start() puts it all in once their version is here
      if (first && staffDev()) mine.on = false;
      put(); if (!first && h) queueSave(); draw();
    },
    // a tap on "What matters most"
    matter(m) { if (!isClient() || live || !MATTER[m]) return; mine.matter = m; note = ""; queueSave(); },
    // a box changed in one of the other calculators: only its home price and down payment are kept
    calc() {
      if (!isClient() || live || !snap()) return;
      const c = activeCalc(), o = orig.find((x) => x.id === c.id); if (!o || c.kind === "compare" || !("price" in c.data)) return;
      const was = JSON.stringify(mine.calcs[c.id] || null), own = {}, rest = { ...mine, calcs: {} };
      const base = mine.on ? deriveCalc(o.data, o.id, rest, home, (main() || {}).data) : o.data, p = priceIn(c.data), d = downIn(c.data);
      if (p && p >= MIN_PRICE && p <= MAX_PRICE && p !== priceIn(base)) own.price = p;
      if (d !== null && d <= 100 && (downIn(base) === null || Math.abs(d - downIn(base)) > 0.01)) own.down = d;
      if (own.price || own.down != null) mine.calcs[c.id] = own; else delete mine.calcs[c.id];
      if (JSON.stringify(mine.calcs[c.id] || null) === was) return;
      undo = null; note = "";
      if (!mine.on) { mine.on = true; const keep = c.data; delete stash[c.id]; put(false); c.data = keep; }
      last[c.id] = JSON.stringify(pick(want(o)));
      queueSave();
    },
    // Present live: Stephanie's screen comes first; their version comes back when they stop following or she stops
    live(following) { live = !!following; orig = null; last = {}; stash = {}; snap(); if (!live) put(); draw(); },
    usesHome: () => mine.on && !!home && !live, // the numbers on screen are for the home they picked
    end() { if (!live) return; live = false; last = {}; stash = {}; put(); draw(); },
    paint
  };
  async function start() {
    if (!isClient() || !snap()) return;
    paint();
    const j = await post({ action: "load" }), v = j && j.version;
    loaded = true;
    if (!dirty) {
      if (v) { mine = { ...blank(), on: v.on !== false, price: v.price || null, matter: v.matter || null, calcs: Object.fromEntries(Object.entries(v.calcs || {}).map(([id, c]) => [id, { ...(c.price ? { price: c.price } : {}), ...(c.down != null ? { down: c.down } : {}) }])), downs: Array.isArray(v.downs) ? v.downs : [] }; if (staffDev()) mine.on = false; saved = "ok"; }
      else if (staffDev()) mine.on = !home;
      if (diff() || mine.matter) put();
    }
    draw();
  }
  window.tmcMineStart = start;
  if (window.tmcClientToken) start();

  /* ---------- Staff ---------- */
  // What they changed, next to Stephanie's plan (d: the Loan comparison's numbers now, or null)
  function changes(v, d) {
    const out = [];
    const p = v.price, now = d ? Math.round(+d.price || 0) : +v.was_price || 0;
    if (p && p !== now) out.push({ t: `a ${money(p)} home`, was: money(now) });
    const S = d ? d.scenarios || [] : null, ds = (v.downs || []).filter((x) => !S || downFor(v, S[x.i] || {}, x.i) !== null);
    if (ds.length) {
      const same = new Set(ds.map((x) => x.pct)).size === 1 && ds.length > 1;
      if (same && (!S || ds.length === S.length)) out.push({ t: `${pc(ds[0].pct)} down`, was: [...new Set(ds.map((x) => pc(x.was)))].join(" / ") });
      else [...ds].sort((a, b) => a.i - b.i).forEach((x) => out.push({ t: `${pc(x.pct)} down on option ${L[x.i]}`, was: pc(x.was) }));
    }
    return out;
  }
  // Under Client views
  window.tmcMineHtml = function (row, when) {
    const v = row && row.version; if (!v) return "";
    const li = changes(v, null).map((c) => `<li><b>${esc(c.t)}</b> (your plan had ${esc(c.was)})</li>`);
    (v.opts || []).forEach((o, i) => li.push(`<li>${L[i]}. ${esc(o.name)}: ${money(o.pay)}/mo · ${money(o.cash)} to close</li>`));
    Object.values(v.calcs || {}).forEach((c) => li.push(`<li>${c.title ? esc(c.title) : "A calculator"}: ${[c.price ? money(c.price) : "", c.down != null ? pc(c.down) + " down" : ""].filter(Boolean).join(", ")}</li>`));
    if (MATTER[v.matter]) li.push(`<li>Matters most: ${MATTER[v.matter]}</li>`);
    return li.length ? `<div class="vb-qs"><p class="vb-qh">Their version of the plan · ${esc(when)}</p><ul>${li.join("")}</ul></div>` : "";
  };
  // On top of the file: what they tried, with one tap to use it
  window.tmcMineStaffNote = async function () {
    const old = document.getElementById("mineNote"); if (old) old.remove();
    if (!isStaff() || typeof current === "undefined" || !current || !current.id) return;
    const id = current.id; let row = null;
    try { const { data } = await sb.from("client_versions").select("version, updated_at").eq("comparison_id", id).maybeSingle(); row = data; } catch (e) { return; }
    if (!current || current.id !== id || !row || !row.version) return;
    syncActive();
    const c = mainOf(file.calcs); if (!c || isRefi()) return;
    const v = row.version, ch = changes(v, c.data); if (!ch.length) return;
    const skip = "tmc_mine_skip:" + id + ":" + row.updated_at;
    try { if (sessionStorage.getItem(skip)) return; } catch (e) { /* show it */ }
    const who = ((current.client_name || "").trim().split(/\s+/)[0]) || "Your client";
    const n = document.createElement("div"); n.id = "mineNote"; n.className = "plan-home-note"; n.setAttribute("role", "status");
    const msg = (t, b) => { n.innerHTML = `<span class="phb-i" aria-hidden="true">✎</span><span class="phb-t">${t}</span><span class="phb-btns">${b}</span>`; };
    msg(`<b>${esc(who)}</b> tried ${ch.map((x) => `<b>${esc(x.t)}</b> (you have ${esc(x.was)})`).join(" and ")}.${MATTER[v.matter] ? ` Matters most: ${MATTER[v.matter]}.` : ""}`, '<button type="button" class="phb-b" data-use="1">Use in the plan</button><button type="button" class="phb-x" data-skip="1">Not now</button>');
    const hub = document.getElementById("hubSec"); hub.parentNode.insertBefore(n, hub);
    let before = null;
    n.addEventListener("click", (e) => {
      if (e.target.closest("[data-skip]")) { try { sessionStorage.setItem(skip, "1"); } catch (er) { /* fine */ } n.remove(); return; }
      if (!current || current.id !== id) { n.remove(); return; }
      if (e.target.closest("[data-use]")) {
        syncActive(); before = {}; const was = copy(c.data), m = { ...blank(), price: v.price, downs: v.downs || [] };
        file.calcs.forEach((x) => { before[x.id] = copy(x.data); if (x === c) x.data = deriveCompare(x.data, m, null); else if (x.kind !== "compare") x.data = deriveCalc(x.data, x.id, m, null, was); });
        showCalc(); calcChanged();
        msg(`The plan now uses ${ch.map((x) => `<b>${esc(x.t)}</b>`).join(" and ")}. Check the rates; it saves by itself.`, '<button type="button" class="phb-x" data-undo="1">Undo</button>');
      } else if (e.target.closest("[data-undo]") && before) { file.calcs.forEach((x) => { if (before[x.id]) x.data = before[x.id]; }); showCalc(); calcChanged(); n.remove(); }
    });
  };

  const css = document.createElement("style");
  css.textContent = `
.mv-ph { display: none } .mv { margin: 0 0 16px; } #highlights + .mv { margin: 16px 0 }
.mv { background: #fff; border-radius: 16px; padding: 10px 16px; box-shadow: 0 1px 2px rgba(27,42,58,.05); color: var(--navy, #1B2A3A) }
.mv[hidden], .mv [hidden] { display: none !important } .mv.yours { background: #E6F6F6 }
.mv-top { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 16px } .mv-s { font-size: 15.5px } .mv-s b { font-weight: 700 }
.mv-b { margin-left: auto; font: inherit; font-size: 15px; font-weight: 700; color: var(--navy, #1B2A3A); background: none; border: 1.5px solid var(--navy, #1B2A3A); border-radius: 999px; padding: 8px 16px; min-height: 40px; cursor: pointer }
.mv-l { font: inherit; font-size: 15px; font-weight: 600; color: #1f7f80; background: none; border: 0; padding: 6px 2px; text-decoration: underline; text-underline-offset: 3px; cursor: pointer }
.mv .seg button { min-height: 36px; padding: 6px 14px; font-size: 14.5px }
.mv-ed { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 12px 16px; margin: 12px 0 4px } .mv-ed label { flex: 0 1 170px; min-width: 0; font-size: 14px; font-weight: 600 } .mv-ed label > span { display: block; margin-bottom: 4px }
.mv-ed input { width: 100%; font-size: 17px } .mv-ed small { display: block; margin-top: 4px; font-size: 13.5px; font-weight: 400; color: #55606A } .mv-ed .mv-l { align-self: center; margin-left: auto }
.mv-n { margin: 6px 0 2px; font-size: 14px; line-height: 1.4; color: #55606A } .mv-pr { display: none }
@media (max-width: 640px) { .mv-w { display: none } .mv-ph { display: inline } .mv { padding: 12px 14px } .mv-top { gap: 8px 10px } .mv-s { flex: 1 1 0; min-width: 170px } .mv .seg { width: 100%; flex-wrap: nowrap } .mv .seg button { flex: 1 1 0; white-space: nowrap } .mv-ed label { flex: 1 1 calc(50% - 8px) } .mv-ed .mv-p { flex-basis: 100% } .mv-b { padding: 8px 14px } }
@media print { .mv { display: none !important } .mv.yours:not([hidden]) { display: block !important; background: none; box-shadow: none; padding: 0; margin: 6px 0 } .mv.yours > :not(.mv-pr) { display: none !important } .mv.yours .mv-pr { display: block; margin: 0; font-weight: 600 } #mineNote { display: none !important } }`;
  document.head.appendChild(css);
})();
