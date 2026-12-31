/* "Decide together" on client links (David 2026-12-22): two people answer apart, on two phones or one passed over, then open both
 * together. Nobody wins: what they agree on comes first, each gets a question to ask the other, and the shared plan starts in
 * the middle and needs a yes from both. One question per screen; the answers slide by (round 2, same day: David loved the
 * result but the way there felt like a form).
 *   Which home?      tap up to three things that matter, in order, then this home or that one for each. Behind the scenes that
 *                    is ten points (5/3/2, 6/4 or 10), so answers saved before round 2 still open. Only the payment is ours;
 *                    everything else is their call (we never rate schools or areas).
 *   The extra money  an amount a month dropped a bill at a time into their debts, the house, savings and living life.
 *   Just me          both questions for one person, kept on that phone only.
 * First names come from the client file; we only ask for one that isn't there.
 * Saved through draft-reader "together" mode into couple_decisions (supabase/034_couple_decisions.sql). Each phone holds its own
 * key, and the server keeps the other person's answers back until both are done. A debt is its kind, balance, rate and payment:
 * no lender name, account number or income (David's card, 2026-12-21). Staff devices only preview: no answer leaves the screen.
 * Uses the workspace page's globals: file, state, activeCalc, analyze, isRefiFile, clientToken, firstNames, clientWho,
 * SUPABASE_URL, SUPABASE_KEY; and tmcHomesList, tmcHomesAdd, tmcHouse from compare-homes.js. */
(function () {
  const FN = SUPABASE_URL + "/functions/v1/draft-reader";
  const esc = (x) => String(x ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const usd = (v) => "$" + Math.round(+v || 0).toLocaleString("en-US"), usd100 = (v) => usd(Math.round(v / 100) * 100);
  const copy = (o) => JSON.parse(JSON.stringify(o)), sum = (o) => Object.values(o || {}).reduce((a, b) => a + b, 0);
  const token = () => window.tmcClientToken || (typeof clientToken !== "undefined" ? clientToken : null);
  const isClient = () => document.body.classList.contains("readonly") && !!token();
  const staffDev = () => { try { if (localStorage.getItem("tmc_staff_device") === "1") return true; } catch (e) { /* private mode */ } return new URLSearchParams(location.search).get("notrack") === "1"; };
  const mem = {}, store = { get(k) { try { return JSON.parse(localStorage.getItem(k + token()) || "null") || mem[k] || null; } catch (e) { return mem[k] || null; } }, set(k, v) { mem[k] = v; try { v ? localStorage.setItem(k + token(), JSON.stringify(v)) : localStorage.removeItem(k + token()); } catch (e) { /* this visit only */ } } };
  const cmpCalc = () => (typeof file !== "undefined" && file && file.calcs.find((c) => c.kind === "compare")) || null;
  const refi = () => { try { return isRefiFile(); } catch (e) { return false; } };
  window.tmcTogetherOk = () => isClient() && !!cmpCalc();

  /* ---------- Words ---------- */
  const IT = {
    pay: { l: "A lower payment", want: "a lower payment", n: "the lower payment", w: "has the lower payment", q: "What would the lower payment make easier for you?" },
    commute: { l: "A shorter commute", want: "a shorter commute", n: "the shorter commute", w: "has the shorter commute", q: "What would you do with that time back?" },
    yard: { l: "A yard", want: "a yard", n: "the yard", w: "has the better yard", q: "What do you picture happening in that yard?" },
    school: { l: "Schools", want: "the right schools", n: "the schools", w: "has the schools you like", q: "What matters most to you in a school?" },
    ready: { l: "Move-in ready", want: "a move-in ready home", n: "being move-in ready", w: "is more move-in ready", q: "Which project would you dread most?" },
    room: { l: "Room to grow", want: "room to grow", n: "the extra room", w: "has more room to grow", q: "Who or what is the extra room for?" }
  };
  const IK = Object.keys(IT);
  // The this-home-or-that-home question for each one. The payment has none: that's our math, not their call.
  const ASK = { commute: "Which gets you to work faster?", yard: "Which yard would you use more?", school: "Which has the schools you'd pick?", ready: "Which could you move into tomorrow?", room: "Which gives you more room to grow?" };
  const ic = (p) => `<svg viewBox="0 0 40 40" width="40" height="40" fill="none" stroke="#1B2A3A" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const ICON = {
    pay: ic('<rect x="5" y="11" width="30" height="19" rx="3" fill="#CDEFEF"/><circle cx="20" cy="20.500" r="5" fill="#fff"/><path d="M10 16v0M30 25v0"/>'),
    commute: ic('<path d="M6 25v-5l3-1 4-7h13l5 7 3 1v5z" fill="#CDEFEF"/><path d="M10 19h20M19 12v7"/><circle cx="12.500" cy="26" r="3.500" fill="#fff"/><circle cx="27.500" cy="26" r="3.500" fill="#fff"/>'),
    yard: ic('<path d="M20 33V20"/><circle cx="20" cy="14" r="9" fill="#CDEFEF"/><path d="M20 24l5-4M4 33h32M7 33v-7M12 33v-7M28 33v-7M33 33v-7M5 29h9M26 29h9"/>'),
    school: ic('<path d="M7 14l13-6 13 6-13 6z" fill="#CDEFEF"/><path d="M12 17v8c4 4 12 4 16 0v-8M33 14v10"/>'),
    ready: ic('<circle cx="13" cy="20" r="7" fill="#CDEFEF"/><path d="M20 20h15v5M29 20v4"/><circle cx="12" cy="20" r="1.500"/>'),
    room: ic('<rect x="7" y="7" width="26" height="26" rx="3" fill="#CDEFEF"/><path d="M22 18l6-6M23 12h5v5M18 22l-6 6M12 23v5h5"/>'),
    card: ic('<rect x="5" y="10" width="30" height="20" rx="3" fill="#CDEFEF"/><path d="M5 16h30M10 25h7"/>'),
    other: ic('<path d="M10 6h20v28l-4-3-3 3-3-3-3 3-3-3-4 3z" fill="#CDEFEF"/><path d="M15 14h10M15 20h10"/>'),
    cam: ic('<rect x="5" y="12" width="30" height="21" rx="4" fill="#CDEFEF"/><path d="M14 12l2-4h8l2 4"/><circle cx="20" cy="22" r="6" fill="#fff"/>'),
    pin: ic('<path d="M20 35s11-10 11-18a11 11 0 0 0-22 0c0 8 11 18 11 18z" fill="#CDEFEF"/><circle cx="20" cy="17" r="4" fill="#fff"/>'),
    pen: ic('<path d="M7 33l2-8L27 7l6 6-18 18z" fill="#CDEFEF"/><path d="M23 11l6 6"/>')
  };
  const DEBT_ICON = { card: ICON.card, car: ICON.commute, student: ICON.school };
  // What they tap, in order, as the ten points the result (and the saved answer) is built on
  const POINTS = [[], [10], [6, 4], [5, 3, 2]];
  const toPoints = (rank) => Object.fromEntries(IK.map((k) => [k, POINTS[rank.length][rank.indexOf(k)] || 0]));
  const toRank = (p) => IK.filter((k) => p && p[k] > 0).sort((a, b) => p[b] - p[a]).slice(0, 3);
  const DEBT = { card: "Credit card", car: "Car loan", student: "Student loan", personal: "Personal loan", medical: "Medical bill", other: "Other debt" };
  const FIXED = { house: { l: "The house", d: "Pay it off sooner", c: "#1f7f80", t: "#fff", on: "on the house", q: "What would you do with a paid-off house?" },
    save: { l: "Savings", d: "For the surprises", c: "#3CC0C1", t: "#1B2A3A", on: "into savings", q: "How much in the bank would help you sleep?" },
    life: { l: "Living life", d: "Trips, date nights, fun", c: "#F0C98B", t: "#1B2A3A", on: "toward living life", q: "What would you be saddest to give up?" } };
  const SHADES = ["#1B2A3A", "#5B6F82", "#8496A6", "#A9B7C3", "#C9D3DC"];
  const debtName = (M, i) => { const k = M.debts[i].kind, same = M.debts.filter((d) => d.kind === k); return DEBT[k] + (same.length > 1 ? " " + (M.debts.slice(0, i + 1).filter((d) => d.kind === k).length) : ""); };
  // Everything the money can go to, in the order it's shown
  const spots = (M) => [...M.debts.map((d, i) => ({ k: "d" + i, l: debtName(M, i), d: `${usd(d.bal)} at ${+(+d.rate).toFixed(3)}%`, c: SHADES[i], t: i > 1 ? "#1B2A3A" : "#fff", on: `on the ${debtName(M, i).toLowerCase()}`, q: `How would it feel to have that ${debtName(M, i).toLowerCase()} gone?` })), ...Object.entries(FIXED).map(([k, v]) => ({ k, ...v }))];

  /* ---------- Money math: month by month ---------- */
  // The mortgage behind "the house": option A of the plan on their screen
  function mortgage() {
    const c = cmpCalc(); if (!c) return null;
    const run = () => { const s = state.scenarios && state.scenarios[0]; if (!s) return null; const a = analyze(s); return a.loan > 0 ? { bal: a.loan, rate: +s.rate || 0, pay: a.pi, term: +s.term || 30 } : null; };
    if (activeCalc() === c) return run();
    const keep = { ...state }; Object.assign(state, copy(c.data));
    try { return run(); } finally { for (const k of Object.keys(state)) if (!(k in keep)) delete state[k]; Object.assign(state, keep); }
  }
  // free: how much of a finished debt's payment (0, half, all) goes on to the next one, highest rate first, then the house
  function payoff(M, H, x, free, base) {
    const D = M.debts.map((d, i) => ({ k: "d" + i, b: +d.bal, r: d.rate / 1200, p: +d.pay + (base ? 0 : x["d" + i] || 0), end: 0 })).sort((a, b) => b.r - a.r);
    const h = H ? { k: "house", b: H.bal, r: H.rate / 1200, p: H.pay + (base ? 0 : x.house || 0), end: 0 } : null, all = h ? [...D, h] : D;
    let interest = 0;
    for (let m = 1; m <= 600 && all.some((d) => d.b > 0.005); m++) {
      let extra = 0; for (const d of D) if (d.end) extra += d.p * free;
      for (const d of all) {
        if (d.b <= 0.005) continue;
        const i = d.b * d.r, due = d.b + i, pay = Math.min(d.p + extra, due); extra = 0; interest += i; d.b = due - pay;
        if (d.b <= 0.005) { d.b = 0; d.end = m; }
      }
    }
    return { interest, end: Object.fromEntries(all.map((d) => [d.k, d.end])) };
  }
  function outcome(M, H, x, free) {
    const b = payoff(M, H, {}, 0, true), r = payoff(M, H, x, free || 0);
    return { end: r.end, saved: Math.max(0, b.interest - r.interest), soon: H ? b.end.house - r.end.house : 0 };
  }
  const when = (m) => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth() + m, 1).toLocaleDateString("en-US", { month: "short", year: "numeric" }); };
  const span = (n) => { const y = Math.floor(n / 12), m = n % 12; return [y ? `${y} year${y > 1 ? "s" : ""}` : "", m ? `${m} month${m > 1 ? "s" : ""}` : ""].filter(Boolean).join(", "); };
  const short = (n) => (!n ? "0" : n < 12 ? n + " mo" : +(n / 12).toFixed(1) + " yrs");
  function middle(M, a, b) {
    const o = {}; let best = null, left = M.amount;
    for (const { k } of spots(M)) { o[k] = Math.floor(((a[k] || 0) + (b[k] || 0)) / 2); left -= o[k]; if (best === null || o[k] > o[best]) best = k; }
    o[best] += left; return o;
  }
  window.tmcTogetherMath = { payoff, outcome, middle };

  /* ---------- Saving ---------- */
  // Staff devices: the same steps on this screen only, so Stephanie can try both sides without touching the client's answers
  let prac = null;
  function practice(b) {
    const both = (t) => prac["a_" + t]?.done && prac["b_" + t]?.done, view = (me) => { const o = me === "a" ? "b" : "a"; return copy({ started: true, me, names: prac.names, joined: prac.joined, homes: prac.homes, money: prac.money, mine: { home: prac[me + "_home"], money: prac[me + "_money"] }, otherDone: { home: !!prac[o + "_home"]?.done, money: !!prac[o + "_money"]?.done }, other: { home: both("home") ? prac[o + "_home"] : null, money: both("money") ? prac[o + "_money"] : null }, ours: prac.ours, rev: prac.rev, yes: { a: prac.a_ok === prac.rev, b: prac.b_ok === prac.rev }, sent: prac.sent }); };
    if (b.action === "start") { prac = { names: { a: b.a, b: b.b }, joined: false, homes: null, money: null, a_home: null, b_home: null, a_money: null, b_money: null, ours: null, rev: 0, a_ok: null, b_ok: null, sent: {} }; return { key: "a", ...view("a") }; }
    if (b.action === "reset" || !prac) { prac = null; return { started: false }; }
    if (b.action === "join") { prac.joined = true; return { key: "b", ...view("b") }; }
    const me = b.key; if (me !== "a" && me !== "b") return { started: true, me: null, names: prac.names, joined: prac.joined };
    const fresh = () => { prac.ours = null; prac.a_ok = prac.b_ok = null; prac.rev++; };
    if (b.action === "homes" && JSON.stringify(b.homes) !== JSON.stringify(prac.homes)) { prac.homes = b.homes; prac.a_home = prac.b_home = null; }
    if (b.action === "money" && JSON.stringify(b.money) !== JSON.stringify(prac.money)) { prac.money = copy(b.money); prac.a_money = prac.b_money = null; fresh(); }
    if (b.action === "home") prac[me + "_home"] = copy(b.answer);
    if (b.action === "split") { if (JSON.stringify(prac[me + "_money"]?.x) !== JSON.stringify(b.answer.x)) fresh(); prac[me + "_money"] = copy(b.answer); }
    if (b.action === "ours") { prac.ours = copy(b.ours); fresh(); prac.ours = copy(b.ours); }
    if (b.action === "ok") { prac.ours = copy(b.ours); prac[me + "_ok"] = b.on ? prac.rev : null; }
    if (b.action === "send") prac.sent[b.kind] = new Date().toISOString();
    return { ok: true, ...view(me) };
  }
  async function call(body) {
    if (staffDev()) return practice(body);
    const r = await fetch(FN, { method: "POST", headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: "Bearer " + SUPABASE_KEY }, body: JSON.stringify({ mode: "together", token: token(), ...body }) });
    return r.json();
  }

  /* ---------- Where we are ---------- */
  // screen: "open", "who", "which:1"...; hist: the screens Back returns to; two: two of us, or just me
  let V = null, seats = {}, me = null, screen = "open", hist = [], two = true, topic = "home", setup = null, H = [], picked = null, msg = "", adjust = false, free = 0, solo = null, dirty = null, saveT = 0, pollT = 0, polls = 0, goT = 0, busy = false, isOpen = false, table = false, names = null, copied = false;
  const other = () => (me === "a" ? "b" : "a"), nm = (s) => (V && V.names ? V.names[s] : ""), O = () => esc(nm(other()));
  const done = (t) => !!(V && V.mine && V.mine[t] && V.mine[t].done), both = (t) => done(t) && !!V.otherDone[t];
  function take(j) {
    if (!j || j.error) return false;
    if (j.key) { seats[j.me] = j.key; me = j.me; store.set("tmc_together:", { seats, me }); }
    if (!j.started || !j.me) { if (Object.keys(seats).length) { seats = {}; me = null; store.set("tmc_together:", null); } V = j.started ? j : null; return true; }
    V = j; me = j.me; return true;
  }
  async function send(body, quiet) {
    busy = !quiet; let j = null;
    try { j = await call({ key: seats[me] || undefined, ...body }); } catch (e) { /* below */ }
    busy = false;
    const ok = take(j);
    msg = ok ? (j.stale ? `${nm(other())} just changed this. Here's the latest.` : "") : body.action === "load" ? "" : body.action === "send" ? "That didn't send. Please try again, or call or text Stephanie at (303) 931-6776." : "That didn't save. Check your connection and try again.";
    paintCard();
    return ok && !j.stale;
  }
  // Answers save as they go, so closing the phone loses nothing
  function later(body) { dirty = { ...body, key: seats[me] }; clearTimeout(saveT); saveT = setTimeout(flush, 700); }
  async function flush() { clearTimeout(saveT); const b = dirty; if (!b) return; dirty = null; try { const j = await call(b); if (!dirty && j && !j.error && b.key === seats[me] && j.me) { const m = V && V.mine; V = j; if (m) V.mine = m; } } catch (e) { dirty = dirty || b; } }
  addEventListener("pagehide", () => { if (dirty && !staffDev()) fetch(FN, { method: "POST", keepalive: true, headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: "Bearer " + SUPABASE_KEY }, body: JSON.stringify({ mode: "together", token: token(), ...dirty }) }).catch(() => {}); });
  // While they wait or look together, the other phone's changes show up by themselves
  function poll() {
    clearTimeout(pollT); if (!isOpen || staffDev() || polls > 400) return;
    pollT = setTimeout(async () => {
      if (V && V.me) polls++;
      const live = V && V.me && two && /^(open|sealed|reveal|homeR|moneyR)$/.test(screen) && !sheet;
      if (live && !dirty && !busy && document.visibilityState === "visible") {
        try { const was = JSON.stringify(V), k = seats[me], j = await call({ action: "load", key: k }); if (!dirty && !busy && k === seats[me] && take(j) && JSON.stringify(V) !== was) { paintCard(); settle(); } } catch (e) { /* next time */ }
      }
      poll();
    }, polls < 60 ? 5000 : 15000);
  }

  /* ---------- Pieces ---------- */
  const btn = (a, t, o) => `<button type="button" class="dt-btn${o && o.line ? " o" : ""}" data-dt="${a}"${o && o.off ? " disabled" : ""}>${t}</button>`;
  const link = (a, t) => `<button type="button" class="dt-l" data-dt="${a}">${t}</button>`;
  const top = (h, p, k) => `<div class="dt-top">${k ? `<p class="k">${k}</p>` : ""}<h2 id="dtH" tabindex="-1">${h}</h2>${p ? `<p>${p}</p>` : ""}</div>`;
  const note = () => (msg ? `<p class="dt-msg" role="status">${esc(msg)}</p>` : "");
  const CK = '<span class="dt-ck" aria-hidden="true"><svg width="30" height="30" viewBox="0 0 30 30" fill="none" stroke="#1f7f80" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16l6 6L24 8"/></svg></span>';
  const help = '<div class="dt-card w dt-help"><img src="img/stephanie-headshot.jpg" alt="Stephanie Cramm" width="60" height="60"><div><h3>Stuck? Bring in Stephanie.</h3><p class="s">Sometimes a third person helps.</p></div><a class="dt-btn o" href="sms:+13039316776">Text</a></div>';
  const bar = (S, x, amount) => { const l = amount - sum(x); return `<div class="dt-split" aria-hidden="true">${S.filter((s) => x[s.k]).map((s) => `<i style="flex:${x[s.k]} 1 0;background:${s.c};color:${s.t}">${x[s.k] / amount >= 0.14 ? usd(x[s.k]) : ""}</i>`).join("")}${l > 0 ? `<i style="flex:${l} 1 0;background:#EFEAE1"></i>` : ""}</div>`; };
  const stepOf = (a) => (a <= 500 ? 25 : a <= 1500 ? 50 : 100);
  const steppers = (S, x, amount, who) => { const l = amount - sum(x), st = stepOf(amount); return S.map((s) => `<div class="dt-it"><span><i class="dt-dot" style="background:${s.c}"></i> ${s.l}<small>${s.d}</small></span><button type="button" class="dt-st" data-dt="m,${who},${s.k},-${st}" aria-label="Less: ${s.l}"${x[s.k] ? "" : " disabled"}>−</button><b class="dt-n m">${usd(x[s.k] || 0)}</b><button type="button" class="dt-st" data-dt="m,${who},${s.k},${st}" aria-label="More: ${s.l}"${l > 0 ? "" : " disabled"}>+</button></div>`).join(""); };
  const results = (M, Hm, x, r) => { const o = []; M.debts.forEach((d, i) => { if (x["d" + i]) o.push(`<b>${debtName(M, i)} gone</b> by ${when(r.end["d" + i])}`); }); if (x.house && Hm) o.push(`<b>House paid off</b> ${span(r.soon) || "a little"} sooner`); if (r.saved >= 50) o.push(`<b>${usd100(r.saved)} less interest</b> over the life of your loans`); if (x.save) o.push(`<b>${usd(x.save * 60)} saved</b> in 5 years`); if (x.life) o.push(`<b>${usd(x.life)} a month</b> to enjoy`); return `<ul class="dt-res">${o.map((t) => `<li>${t}</li>`).join("")}</ul>`; };
  const asks = (qa, qb) => qa === qb ? `<div class="dt-ask"><p><small>Ask each other</small>${qa}</p></div>` : `<div class="dt-ask"><p><small>${esc(nm("a"))}, ask ${esc(nm("b"))}</small>${qb}</p><p><small>${esc(nm("b"))}, ask ${esc(nm("a"))}</small>${qa}</p></div>`;
  const warn = () => (refi() ? "" : '<p class="dt-warn w">Still buying? Check with Stephanie before you pay off or close anything.</p>');
  function freed(M, Hm, x) {
    if (!M.debts.length) return "";
    const r = outcome(M, Hm, x, 0), f = M.debts.map((d, i) => ({ i, m: r.end["d" + i], p: +d.pay + (x["d" + i] || 0) })).filter((d) => d.m).sort((a, b) => a.m - b.m)[0];
    if (!f) return "";
    const a = outcome(M, Hm, x, free);
    return `<div class="dt-card"><h3>${when(f.m)}: ${usd(f.p)} a month comes free</h3><p class="s">That's when the ${debtName(M, f.i).toLowerCase()} is gone. What should that money do next?</p><div class="dt-chips" role="group" aria-label="What the freed-up money does next">${[[0, "Enjoy it"], [0.5, "Half and half"], [1, "Pay off the rest"]].map(([v, t]) => `<button type="button" data-dt="free,${v}" aria-pressed="${free === v}">${t}</button>`).join("")}</div><p>${Hm ? (a.soon > 0 ? `<b>House paid off ${span(a.soon)} sooner.</b> ` : "The house stays on schedule. ") : ""}About ${usd100(a.saved)} less interest in all.</p></div>`;
  }
  const fine = () => { const h = mortgage(); return `<p class="dt-fine">A way to talk things over, not financial advice. Estimates only, not a rate quote or an offer to lend.${h ? ` “The house” uses your plan's first option: ${usd(h.bal)} at ${+(+h.rate).toFixed(3)}% for ${h.term} years.` : ""} Payoff results assume the same extra every month, the same rates and no new charges. David Cramm NMLS #565968 · Stephanie Cramm NMLS #243972 · That Mortgage Couple, powered by Xpert Home Lending NMLS #2179191 · Equal Housing Lender</p>`; };

  /* ---------- Whose answers are on screen ---------- */
  const S0 = () => (solo = solo || store.get("tmc_solo:") || {}), saveSolo = () => store.set("tmc_solo:", solo);
  const homesNow = () => (two ? V && V.homes : S0().homes) || [], moneyNow = () => (two ? V && V.money : S0().money) || null;
  const homeAns = () => { const o = two ? V.mine : S0(); return (o.home = o.home || { p: toPoints([]), w: {}, done: false }); };
  const moneyAns = () => { if (!two) { S0().x = solo.x || {}; return solo; } return (V.mine.money = V.mine.money || { x: {}, done: false }); };
  const keep = (t) => (two ? later(t === "home" ? { action: "home", answer: { ...V.mine.home, done: false } } : { action: "split", answer: { ...V.mine.money, done: false } }) : saveSolo());
  const chosen = () => homesNow().map((k) => H.find((h) => h.k === k)).filter(Boolean);
  const toAsk = () => toRank(homeAns().p).filter((k) => ASK[k]);
  const cheapest = (L) => { const lo = Math.min(...L.map((h) => h.pay)), w = L.filter((h) => h.pay - lo < 10); return w.length === 1 ? w[0].k : ""; };
  const billOf = (a) => Math.max(25, Math.ceil(a / 5 / 25) * 25);
  // First names from the client file ("Maya & Chris Sample"); anything typed on the way wins
  function who() {
    if (V && V.names) return V.names; if (names) return names;
    let f = []; try { f = firstNames(clientWho).split(" & ").filter(Boolean).map((x) => x.slice(0, 24)); } catch (e) { /* none */ }
    return { a: f[0] || "", b: f[1] || "" };
  }

  /* ---------- Screens ---------- */
  const shareUrl = () => `${location.origin}${location.pathname}?c=${encodeURIComponent(token())}&together=1`;
  const shareTxt = () => `I did mine. Answer yours, then we'll open both together: ${shareUrl()}`;
  const face = (n, s, c) => `<span class="dt-av ${s} ${c || ""}" aria-hidden="true">${esc((n || "?")[0].toUpperCase())}</span>`;
  const mine = () => (two && V && V.me ? `<div class="dt-who1">${face(nm(me), me)} Just for ${esc(nm(me))}</div>` : "");
  const hd = (h, p, k) => `<div class="dt-hd">${k || ""}<h2 id="dtH" tabindex="-1">${h}</h2>${p ? `<p>${p}</p>` : ""}${note()}</div>`;
  const foot = (x) => `<div class="dt-ft">${x}</div>`;
  const TICK = '<span class="dt-tick" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5l3.5 3.5L13 4.5"/></svg></span>';
  const ENVELOPE = '<svg class="dt-env" viewBox="0 0 190 132" width="190" height="132" aria-hidden="true"><rect width="190" height="132" rx="14" fill="#fff"/><path d="M4 126L74 62M186 126L116 62" stroke="#D9D0C1" stroke-width="2"/><path d="M4 7Q95 104 186 7" fill="#F5F0E8" stroke="#D9D0C1" stroke-width="2"/><circle cx="95" cy="60" r="21" fill="#3CC0C1"/><path d="M85 62V54l10-8 10 8v8M91 66v-8h8v8" fill="none" stroke="#1B2A3A" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const drawn = (i, w) => (window.tmcHouse ? tmcHouse([{ style: "house", stories: 2, color: "blue" }, { style: "ranch", stories: 1, garage: 2, color: "tan" }][i], w) : "");
  const homeCard = (h, cmd, on, dim) => `<button type="button" class="dt-hm${dim ? " dim" : ""}" data-dt="${cmd}" data-k="${esc(h.k)}" aria-pressed="${!!on}"><span class="dt-sky">${h.svg(160)}</span><b>${esc(h.name)}</b><small>${usd(h.pay)}/mo</small>${TICK}</button>`;

  const VIEW = {
    open() {
      const n = who(), first = V && V.me && two ? nm(me) : two && n.a && n.b ? `${n.a} and ${n.b}` : n.a, hi = first ? esc(first) + ", let's " : "Let's ";
      const st = (t) => !two || !V || !V.me ? "" : both(t) ? "See where you agree" : done(t) ? `Waiting for ${O()}` : V.otherDone[t] ? `${O()} is done. Your turn` : V.mine[t] ? "Finish yours" : "";
      const card = (t, art, h) => `<button type="button" class="dt-tp" data-dt="topic,${t}"><span class="dt-art">${art}</span><b>${h}</b>${st(t) ? `<small>${st(t)}</small>` : ""}</button>`;
      const locked = two && V && !V.me, peek = refi() ? "" : `<div class="dt-peek" aria-hidden="true"><small>For example</small><b>${two ? "You both want a lower payment." : "One home fits you best."}</b>${[[0, two ? [50, 10] : [80]], [1, two ? [6, 40] : [20]]].map(([i, w]) => `<div class="dt-pr">${drawn(i, 58)}<div class="dt-tr">${w.map((x, j) => `<i style="width:${x}%;background:${j ? "#3CC0C1" : "#1B2A3A"}"></i>`).join("")}</div></div>`).join("")}</div>`;
      const seg = `<div class="dt-seg${two ? "" : " me"}" role="group" aria-label="Who is deciding"><button type="button" data-dt="two,1" aria-pressed="${two}">Two of us</button><button type="button" data-dt="two" aria-pressed="${!two}">Just me</button></div>`;
      const top1 = (h, p) => `<div class="dt-hero${peek ? "" : " one"}"><div><h2 id="dtH" tabindex="-1">${h}</h2><p>${p}</p></div>${peek}</div>`;
      const over = V && two ? `<p class="dt-c">${seats.a && seats.b ? link("swap", `Switch to ${O()}`) + " · " : ""}${link("reset", "Start over")}</p>` : "";
      if (locked) return V.joined
        ? top1(`${esc(nm("a"))} and ${esc(nm("b"))} already started.`, "Open this on the phone you started with to see your answers.") + `<div class="dt-bd dt-lift">${seg}${note()}${over}</div>`
        : top1(`${esc(nm("b"))}, ${esc(nm("a"))} wants your side.`, "Answer yours, then open both together.") + `<div class="dt-bd dt-lift">${seg}${note()}${btn("join", `I'm ${esc(nm("b"))}`)}<p class="dt-c s">If you're ${esc(nm("a"))}, open this on the phone you started with.</p>${over}</div>`;
      const bars = '<svg width="130" height="80" viewBox="0 0 130 80" aria-hidden="true"><rect x="8" y="34" width="24" height="42" rx="6" fill="#1B2A3A"/><rect x="38" y="16" width="24" height="60" rx="6" fill="#1f7f80"/><rect x="68" y="44" width="24" height="32" rx="6" fill="#3CC0C1"/><rect x="98" y="28" width="24" height="48" rx="6" fill="#F0C98B"/></svg>';
      return top1(hi + (refi() ? "make a plan." : "find your home."), two ? "Answer on your own. Then open both together." : "A few taps, and it all adds up for you.") +
        `<div class="dt-bd dt-lift">${seg}${note()}<h3 class="dt-c">What are you deciding?</h3><div class="dt-tps${refi() ? " one" : ""}">${refi() ? "" : card("home", drawn(0, 76) + drawn(1, 76), "Which home?")}${card("money", bars, two ? "Our extra money" : "My extra money")}</div>${over}${staffDev() ? '<p class="dt-c s">Preview: your answers here aren\'t saved.</p>' : two && V && V.me ? `<p class="dt-c s">${O()} sees your answers once you're both done. Stephanie sees only what you send.</p>` : ""}</div>`;
    },
    names() {
      const n = who(), one = n.a && !n.b;
      return hd(one ? "Who's deciding with you?" : "Who's deciding?", "First names are all we need.") + `<div class="dt-bd">${one ? "" : `<label class="dt-fd">Your first name<input type="text" id="dtA" maxlength="24" autocomplete="given-name" value="${esc(n.a)}"></label>`}<label class="dt-fd">Their first name<input type="text" id="dtB" maxlength="24" autocomplete="off" value="${esc(n.b)}"></label></div>` + foot(btn("named", "Next"));
    },
    who() {
      const n = who();
      return hd("Who's holding the phone?", "You'll each answer on your own.") + `<div class="dt-bd"><div class="dt-ppl">${["a", "b"].map((s) => `<button type="button" class="dt-pp" data-dt="iam,${s}">${face(n[s], s)}<b>${esc(n[s])}</b></button>`).join("")}</div><p class="dt-c">${link("rename", "Not your names?")}</p></div>`;
    },
    homes() {
      const on = picked || (picked = (homesNow().length ? chosen() : H.slice(0, 2)).map((h) => h.k)), n = on.length, redo = two && V && (V.mine.home || V.otherDone.home);
      return hd(n === 2 ? "Choosing between these two?" : n === 3 ? "Choosing between these three?" : "Which homes?", H.length < 2 ? "Add the ones you're choosing between." : redo ? "Changing the homes starts this over for both of you." : H.length > 3 ? "Pick two or three." : "Your homes from Compare homes.") +
        `<div class="dt-bd"><div class="dt-hs${H.length === 3 ? " t3" : ""}">${H.map((h) => homeCard(h, "pick", on.includes(h.k))).join("")}${H.length < 6 ? `<button type="button" class="dt-plus${H.length % 2 && H.length !== 3 ? "" : " row"}" data-dt="add"><span aria-hidden="true">+</span> Add a home</button>` : ""}</div></div>` + foot(btn("homesok", "Yes, these", { off: n < 2 }));
    },
    matter() {
      const R = toRank(homeAns().p);
      return hd("What matters most to you?", "Tap up to three, most important first.", mine()) + `<div class="dt-bd"><div class="dt-mt">${IK.map((k) => { const i = R.indexOf(k); return `<button type="button" data-dt="rank" data-k="${k}" aria-pressed="${i >= 0}">${ICON[k]}<span>${IT[k].l}</span>${i >= 0 ? `<i>${i + 1}</i>` : ""}</button>`; }).join("")}</div></div>` + foot(btn("next", "Next", { off: !R.length }));
    },
    which(i) {
      const k = toAsk()[i], L = chosen(), v = homeAns().w[k];
      return hd(ASK[k], "Your gut is fine.", mine()) + `<div class="dt-bd"><div class="dt-hs big n${L.length}">${L.map((h) => homeCard(h, "better", v === h.k, v && v !== h.k)).join("")}</div><p class="dt-c">${link("better", "About the same")}</p></div>`;
    },
    sealed() {
      const own = V.joined && !seats[other()], o = O();
      return `<div class="dt-mid">${ENVELOPE}<h2 id="dtH" tabindex="-1">Sealed, ${esc(nm(me))}.</h2><p>${own ? `We'll open both as soon as ${o} is done.` : `${o} can't see your answers yet. Now it's ${o}'s turn.`}</p>${note()}</div>` +
        foot(`${own ? "" : btn("hand", `${o} is right here`)}${V.joined || staffDev() ? "" : `<a class="dt-btn o" href="sms:?&amp;body=${encodeURIComponent(shareTxt())}">Text it to ${o}</a>`}<p class="dt-c">${V.joined || staffDev() ? "" : link("copy", copied ? "Link copied" : "Copy the link") + " · "}${link("undo", "Change my answers")}</p>`);
    },
    pass: () => `<div class="dt-mid">${face(nm(other()), other(), "huge")}<h2 id="dtH" tabindex="-1">Hand it to ${O()}.</h2><p>${O()}, tap when you've got it.</p>${note()}</div>` + foot(btn("imhere", `I'm ${O()}`)),
    reveal() {
      const A = (s) => (s === me ? V.mine : V.other)[topic], first = (s) => { const x = A(s); if (topic === "home") { const k = toRank(x.p)[0]; return [IT[k].l, ICON[k]]; } const t = [...spots(V.money)].sort((p, q) => (x.x[q.k] || 0) - (x.x[p.k] || 0))[0]; return [t.l, `<span class="dt-sw" style="background:${t.c}"></span>`]; };
      return `<div class="dt-mid"><h2 id="dtH" tabindex="-1">You're both done.</h2><p>Ready? Look at it together.</p><div class="dt-flip">${["a", "b"].map((s) => { const [l, i] = first(s); return `<div class="dt-fc"><div class="f1">${face(nm(s), s)}<span>${esc(nm(s))}</span></div><div class="f2"><small>First for ${esc(nm(s))}</small>${i}<span>${l}</span></div></div>`; }).join("")}</div></div>` + foot(btn("openboth", "Open them together"));
    },
    homeR: () => (two ? homeTogether() : homeSolo()),
    amount: () => hd("How much extra each month?", two ? "Set this up once for both of you." : "A rough estimate is fine.") + `<div class="dt-bd"><div class="dt-am">${[200, 500, 1000].map((v) => `<button type="button" data-dt="amt,${v}" aria-pressed="${!!moneyNow() && setup.amount === v}">${usd(v)}</button>`).join("")}<button type="button" class="ot" data-dt="amt-other">${moneyNow() && ![200, 500, 1000].includes(setup.amount) ? `${usd(setup.amount)}. Change it` : "Another amount"}</button></div></div>`,
    debts() {
      const D = setup.debts, left = ["card", "car", "student", "other"].filter((k) => !D.some((d) => d.kind === k)), redo = two && V && (V.mine.money || V.otherDone.money), M = { debts: D };
      return hd("Paying anything down?", redo ? "Changing these starts the question over for both of you." : "Tap what you have. No lender names needed.") + `<div class="dt-bd"><div class="dt-mt d">${D.map((d, i) => `<button type="button" class="has" data-dt="debt,${i}">${DEBT_ICON[d.kind] || ICON.other}<span>${debtName(M, i)}<small>${usd(d.bal)} at ${+(+d.rate).toFixed(3)}%</small></span></button>`).join("")}${D.length < 5 ? left.map((k) => `<button type="button" data-dt="debt,,${k}">${DEBT_ICON[k] || ICON.other}<span>${k === "other" ? "Something else" : DEBT[k]}</span></button>`).join("") : ""}</div>${D.length && D.length < 5 ? `<p class="dt-c">${link("debt,,", "+ Another debt")}</p>` : ""}</div>` + foot(btn("moneyok", D.length ? "Next" : "No debts, keep going"));
    },
    drop() {
      const M = moneyNow(), x = moneyAns().x, b = billOf(M.amount), l = M.amount - sum(x), n = Math.ceil(M.amount / b), left = Math.ceil(l / b);
      return hd(`Where should ${usd(M.amount)} go?`, "Tap to drop it in. Fun counts.", mine()) + `<div class="dt-bd"><div class="dt-bills" role="img" aria-label="${usd(l)} left">${Array.from({ length: n }, (_, i) => `<span class="${i < left ? "" : "u"}">${usd(i === n - 1 ? M.amount - b * (n - 1) : b)}</span>`).reverse().join("")}</div>
        ${spots(M).map((s) => `<div class="dt-jar"><i class="dt-fill" style="width:${(x[s.k] || 0) / M.amount * 100}%;background:${s.c}"></i><button type="button" class="dj" data-dt="put" data-k="${s.k}" aria-label="Add ${usd(Math.min(b, l || b))} to ${s.l}, now ${usd(x[s.k] || 0)}"${l > 0 ? "" : " disabled"}><span><b>${s.l}</b><small>${s.d}</small></span><em>${x[s.k] ? usd(x[s.k]) : ""}</em></button><button type="button" class="mn" data-dt="takeb" data-k="${s.k}" aria-label="Take some back from ${s.l}"${x[s.k] ? "" : " disabled"}>−</button></div>`).join("")}</div>` + foot(btn("next", l > 0 ? `${usd(l)} left` : "That feels right", { off: l > 0 }));
    },
    moneyR: () => (two ? moneyTogether() : moneySolo())
  };
  function homeSolo() {
    const L = chosen(), a = homeAns(), cheap = cheapest(L), win = (k) => (k === "pay" ? cheap : L.some((h) => h.k === a.w[k]) ? a.w[k] : "");
    const v = L.map((h) => IK.reduce((t, k) => t + (win(k) === h.k ? a.p[k] : win(k) ? 0 : a.p[k] / L.length), 0)), m = Math.max(...v), t = L.filter((h, i) => m - v[i] < 0.01), b = t.length === 1 ? t[0] : null;
    const o = b ? L.filter((h) => h !== b).sort((x, y) => v[L.indexOf(y)] - v[L.indexOf(x)])[0] : L[1], f = b || L[0], k = b && IK.filter((q) => a.p[q] && win(q) === o.k).sort((x, y) => a.p[y] - a.p[x])[0];
    const d = Math.abs(f.pay - o.pay), hi = f.pay > o.pay ? f : o, c = hi.cash - (hi === f ? o : f).cash;
    const cost = d < 10 ? "They cost about the same each month." : `${k && hi === o ? "It" : esc(hi.name)} costs ${usd(d)} more a month${c > 500 ? ` and ${usd100(c)} more to close` : ""}.`;
    return top(b ? `${esc(b.name)} fits you best.` : "It's a close call.", b ? "It does better on what you picked." : "They give you about the same of what you asked for.") + `<div class="dt-in g2">${note()}<div class="dt-card"><h3>What you'd be trading</h3><p>${k ? `${esc(o.name)} ${IT[k].w}. ` : ""}${cost}</p></div>
      <div class="dt-card"><h3>Where your picks landed</h3>${L.map((x, j) => `<div class="dt-sc">${x.svg(68)}<div><b>${esc(x.name)}</b> <span class="s">${usd(x.pay)}/mo</span><div class="dt-tr"><i style="width:${v[j] * 10}%;background:#1B2A3A"></i></div></div></div>`).join("")}<p class="s">A place to start, not a verdict.</p></div>${help}<p class="w s dt-c">Saved on this phone only.<br>${link("undo", "Change my answers")} · ${link("solo-x", "Start over")}</p></div>`;
  }
  function moneySolo() {
    const M = moneyNow(), S = spots(M), x = moneyAns().x, r = outcome(M, mortgage(), x, 0);
    return top(r.saved >= 50 ? `${usd100(r.saved)} less interest.` : "A plan you can live with.", x.life ? "And you still have a life." : "Every dollar has a job.") + `<div class="dt-in g2">${note()}${warn()}<div class="dt-card w"><h3>Your ${usd(M.amount)} a month</h3>${bar(S, x, M.amount)}<div class="dt-key">${S.filter((s) => x[s.k]).map((s) => `<span><i class="dt-dot" style="background:${s.c}"></i>${s.l}</span>`).join("")}</div>${results(M, mortgage(), x, { ...r, saved: 0 })}</div>${freed(M, mortgage(), x).replace('class="dt-card"', 'class="dt-card w"')}${help}<p class="w s dt-c">Saved on this phone only.<br>${link("undo", "Change my answers")} · ${link("solo-x", "Start over")}</p></div>`;
  }

  // Which home?, both answers open
  // A staff preview must never look like something went out
  const sentNote = (t) => `<p class="s" role="status">${staffDev() ? "Preview: nothing was sent. On a client's phone this emails Stephanie." : t}</p>`;
  function homeTogether() {
    const L = chosen(), A = { a: me === "a" ? V.mine.home : V.other.home, b: me === "b" ? V.mine.home : V.other.home }, S = ["a", "b"], cheap = cheapest(L);
    const win = (s, k) => (k === "pay" ? cheap : L.some((h) => h.k === A[s].w[k]) ? A[s].w[k] : ""), short1 = (n) => +n.toFixed(1);
    const sc = Object.fromEntries(S.map((s) => [s, L.map((h) => IK.reduce((t, k) => t + (win(s, k) === h.k ? A[s].p[k] : win(s, k) ? 0 : A[s].p[k] / L.length), 0))]));
    const lean = Object.fromEntries(S.map((s) => { const m = Math.max(...sc[s]), t = sc[s].filter((x) => m - x < 0.01); return [s, t.length === 1 ? sc[s].indexOf(t[0]) : -1]; }));
    const shared = IK.map((k) => [k, Math.min(A.a.p[k], A.b.p[k])]).filter((x) => x[1] > 0).sort((x, y) => y[1] - x[1]), want = shared.filter((x) => x[1] >= 2).slice(0, 2);
    const head = want.length || shared.length ? `You both want ${(want.length ? want : shared.slice(0, 1)).map((x) => IT[x[0]].want).join(" and ")}.` : "You see this differently. That's okay.";
    const same = lean.a >= 0 && lean.a === lean.b, says = same ? `You both lean toward ${esc(L[lean.a].name)}.` : S.map((s) => (lean[s] < 0 ? `${esc(nm(s))} could go either way.` : `${esc(nm(s))} leans toward ${esc(L[lean[s]].name)}.`)).join(" ");
    // What pulls each of them toward their home, more than it pulls the other
    const pull = (s) => { const o = s === "a" ? "b" : "a", c = IK.filter((k) => A[s].p[k] && (lean[s] < 0 || win(s, k) === L[lean[s]].k)); return (c.length ? c : IK.filter((k) => A[s].p[k])).sort((x, y) => (A[s].p[y] * 2 - A[o].p[y]) - (A[s].p[x] * 2 - A[o].p[x]))[0]; };
    const t = { a: pull("a"), b: pull("b") };
    let h, p, dear = null;
    const gap = (x, y) => { const d = Math.abs(x.pay - y.pay), hi = x.pay > y.pay ? x : y, c = hi.cash - (hi === x ? y : x).cash; if (d < 10) return `${esc(x.name)} and ${esc(y.name)} cost about the same each month.`; dear = hi; return `${esc(hi.name)} costs ${usd(d)} more a month${c > 500 ? ` and ${usd100(c)} more to close` : ""}.`; };
    if (same) {
      const pulls = IK.map((k) => { const v = {}; S.forEach((s) => { const w = win(s, k); if (w && w !== L[lean.a].k) v[w] = (v[w] || 0) + A[s].p[k]; }); const e = Object.entries(v).sort((x, y) => y[1] - x[1])[0]; return e ? [k, ...e] : null; }).filter((x) => x && x[2]).sort((x, y) => y[2] - x[2])[0];
      if (pulls) { const o = L.find((x) => x.k === pulls[1]); h = `The one thing to talk about: ${IT[pulls[0]].n}`; p = `${esc(o.name)} ${IT[pulls[0]].w}. ${gap(L[lean.a], o)}`; }
      else { h = "Nothing pulls you the other way"; p = `${esc(L[lean.a].name)} does as well or better on everything you picked.`; dear = L[lean.a]; }
    } else if (lean.a >= 0 && lean.b >= 0) { h = t.a === t.b ? `You both care about ${IT[t.a].n}, but see it differently` : `It comes down to ${IT[t.a].n} or ${IT[t.b].n}`; p = gap(L[lean.a], L[lean.b]) + (dear ? " Is what it has worth that to both of you?" : ""); }
    else { const s = [...L].sort((x, y) => y.pay - x.pay); h = "One of you could go either way"; p = gap(s[0], s[s.length - 1]) + " That may be the place to start."; }
    const wish = [...new Set([...IK.filter((k) => A.a.p[k] + A.b.p[k] > 0).sort((x, y) => A.a.p[y] + A.b.p[y] - A.a.p[x] - A.b.p[x]).slice(0, 3), t.a, t.b])].slice(0, 4), sent = V.sent || {};
    return top(head, says) + `<div class="dt-in g2">${note()}
      <div class="dt-card"><h3>${h}</h3><p class="dt-gap">${p}</p>${dear ? (sent.pay ? sentNote("Sent. Stephanie will look at a seller credit, a rate buydown and your down payment.") : `<button type="button" class="dt-btn o" data-dt="send,pay" data-k="${esc(dear.k)}">Ask if ${esc(dear.name)}'s payment can come down</button>`) : ""}</div>
      <div class="dt-card"><h3>Before you decide</h3>${asks(IT[t.a].q, IT[t.b].q)}</div>
      <div class="dt-card"><h3>Where your picks landed</h3>${L.map((x, j) => `<div class="dt-sc">${x.svg(68)}<div><b>${esc(x.name)}</b> <span class="s">${usd(x.pay)}/mo</span><div class="dt-tr"><i style="width:${sc.a[j] * 5}%;background:#1B2A3A"></i><i style="width:${sc.b[j] * 5}%;background:#3CC0C1"></i></div><div class="dt-who"><span><i class="dt-dot" style="background:#1B2A3A"></i> ${esc(nm("a"))} ${short1(sc.a[j])}</span><span><i class="dt-dot" style="background:#3CC0C1"></i> ${esc(nm("b"))} ${short1(sc.b[j])}</span></div></div></div>`).join("")}<p class="s">A place to start, not a verdict.</p></div>
      <div class="dt-card"><h3>Or find one with all of it</h3><div class="dt-tags">${wish.map((k) => `<span>${IT[k].l}</span>`).join("")}</div>${sent.list ? sentNote("Your wish list is with Stephanie.") : btn("send,list", "Send our wish list to Stephanie", { line: 1 })}</div>
      ${help}<p class="w">${link("undo", "Change my answers")}</p></div>`;
  }

  function moneyTogether() {
    const M = V.money, S = spots(M), Hm = mortgage(), A = me === "a" ? V.mine.money.x : V.other.money.x, B = me === "b" ? V.mine.money.x : V.other.money.x;
    const ov = S.reduce((t, s) => t + Math.min(A[s.k] || 0, B[s.k] || 0), 0), same = ov === M.amount, md = middle(M, A, B), x = V.ours || (V.ours = copy(md)), left = M.amount - sum(x), yes = V.yes || {}, ok = yes.a && yes.b, sent = V.sent || {};
    const gap = (p, q) => [...S].sort((s, u) => ((p[u.k] || 0) - (q[u.k] || 0)) - ((p[s.k] || 0) - (q[s.k] || 0)))[0], ga = gap(A, B), gb = gap(B, A), isMid = S.every((s) => (x[s.k] || 0) === md[s.k]);
    const P = [[esc(nm("a")), A], ["Middle", md], [esc(nm("b")), B]], R = P.map((p) => outcome(M, Hm, p[1], 0));
    const row = (t, f) => `<tr><th scope="row">${t}</th>${P.map((p, i) => `<td${i === 1 ? ' class="m"' : ""}>${f(p[1], R[i])}</td>`).join("")}</tr>`;
    const hi = M.debts.map((d, i) => ({ i, r: d.rate })).sort((p, q) => q.r - p.r)[0];
    return top(same ? `You agree on all ${usd(M.amount)}.` : ov >= M.amount * 0.35 ? `You already agree on ${usd(ov)} of the ${usd(M.amount)}.` : "You see this differently. That's okay.", same ? "Same plan, two phones. Go celebrate." : ov ? `Only ${usd(M.amount - ov)} left to talk about.` : "Here's a plan that starts in the middle.") + `<div class="dt-in g2">${note()}${warn()}
      <div class="dt-card w dt-ours"><h3>${same ? "Your plan" : isMid ? "A plan in the middle" : "Your plan, together"}</h3>${bar(S, x, M.amount)}<div class="dt-key">${S.filter((s) => x[s.k]).map((s) => `<span><i class="dt-dot" style="background:${s.c}"></i>${s.l}</span>`).join("")}</div>${left ? `<p><b>${usd(left)} left to place.</b></p>` : results(M, Hm, x, outcome(M, Hm, x, 0))}
        ${adjust ? `<div class="dt-sp">${steppers(S, x, M.amount, "ours")}</div>` : ""}<button type="button" class="dt-l" data-dt="adjust" aria-expanded="${adjust}">${adjust ? "Done moving it" : "Move it around"}</button>
        <div class="dt-pair">${["a", "b"].map((s) => (seats[s] ? `<button type="button" class="dt-yes" data-dt="yes,${s}" aria-pressed="${!!yes[s]}"${left ? " disabled" : ""}>${yes[s] ? "✓ Works" : "Works"} for ${s === me ? "me" : esc(nm(s))}</button>` : `<span class="dt-yes wait${yes[s] ? " on" : ""}">${yes[s] ? `✓ Works for ${esc(nm(s))}` : `Waiting for ${esc(nm(s))}`}</span>`)).join("")}</div>
        ${ok ? (sent.plan ? sentNote("Stephanie has your plan.") : btn("send,plan", "Send our plan to Stephanie")) : '<p class="s">It takes both of you. Nobody gets outvoted.</p>'}</div>
      ${same ? "" : `<div class="dt-card"><h3>What's left to talk about</h3><p class="dt-gap">${esc(nm("a"))} would put ${usd((A[ga.k] || 0) - (B[ga.k] || 0))} more ${ga.on}. ${esc(nm("b"))} would put ${usd((B[gb.k] || 0) - (A[gb.k] || 0))} more ${gb.on}.</p>${asks(ga.q, gb.q)}</div>`}
      ${freed(M, Hm, x)}
      ${same ? "" : `<details class="dt-card w"${table ? " open" : ""}><summary>See all three side by side</summary>${P.map((p) => `<div class="dt-rw"><span>${p[0]}</span>${bar(S, p[1], M.amount)}</div>`).join("")}<div class="dt-key">${S.map((s) => `<span><i class="dt-dot" style="background:${s.c}"></i>${s.l}</span>`).join("")}</div><table><thead><tr><td></td>${P.map((p, i) => `<th scope="col"${i === 1 ? ' class="m"' : ""}>${p[0]}</th>`).join("")}</tr></thead><tbody>${M.debts.map((d, i) => row(`${debtName(M, i)} gone`, (z, r) => (r.end["d" + i] ? when(r.end["d" + i]) : "-"))).join("")}${Hm ? row("House done sooner by", (z, r) => short(r.soon)) : ""}${row("Lifetime interest saved", (z, r) => usd100(r.saved))}${row("Saved in 5 years", (z) => usd((z.save || 0) * 60))}${row("To enjoy each month", (z) => usd(z.life || 0))}</tbody></table>${hi && hi.r > (Hm ? Hm.rate : 0) ? `<p class="s">On interest alone, the ${debtName(M, hi.i).toLowerCase()} comes first at ${+(+hi.r).toFixed(3)}%. Enjoying your life counts too.</p>` : ""}</details>`}
      ${help}<p class="w">${link("undo", "Change my answers")}</p></div>`;
  }
  /* ---------- Drawing ---------- */
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches, EASE = "cubic-bezier(.22,.9,.24,1)";
  let box = null, view = null, sheet = null, lastFocus = null;
  function build() {
    if (box) return; box = document.createElement("div"); box.id = "dtg"; box.className = "dt"; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-labelledby", "dtH");
    box.innerHTML = `<div class="dt-box"><div class="dt-nav"><button type="button" data-dt="back" aria-label="Back"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 4l-8 8 8 8"/></svg></button><div class="dt-pg" role="progressbar" aria-label="Progress" aria-valuemin="0" aria-valuemax="100"><i></i></div><button type="button" data-dt="close" aria-label="Close"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button></div><div class="dt-v"></div></div>`;
    document.body.appendChild(box); view = box.querySelector(".dt-v");
    box.addEventListener("click", (e) => { if (e.target === sheet) return closeSheet(); const b = e.target.closest("[data-dt], [data-qa]"); if (!b || b.disabled) return; if (b.dataset.qa) return tmcHomesAdd.answer(b.dataset.qa, b.closest(".dt-qq")); act(b.dataset.dt, b.dataset.k); });
    box.addEventListener("toggle", (e) => { if (e.target.tagName === "DETAILS") table = e.target.open; }, true);
    box.addEventListener("change", (e) => { if (e.target.id === "dtFile" && e.target.files.length) tmcHomesAdd.snap(e.target.files); });
    box.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.stopPropagation(); return sheet ? closeSheet() : close(); }
      if (e.key === "Enter" && e.target.matches("input")) { e.preventDefault(); if (e.target.dataset.qin) return tmcHomesAdd.answer(e.target.dataset.qin, e.target.closest(".dt-qq")); const b = (sheet || view.lastElementChild).querySelector(".dt-btn"); if (b) b.click(); return; }
      if (e.key !== "Tab") return; // stay inside while it's open
      const f = [...(sheet || box).querySelectorAll("button:not([disabled]), a[href], input, select, summary")].filter((x) => x.offsetParent && !x.closest("[inert]")); if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    });
    // Keep the bottom button above a phone's keyboard
    const vv = window.visualViewport; if (vv) { const fit = () => { if (!isOpen) return; const up = innerWidth < 760 && innerHeight - vv.height > 120; box.style.height = up ? vv.height + "px" : ""; box.style.top = up ? vv.offsetTop + "px" : ""; }; vv.addEventListener("resize", fit); vv.addEventListener("scroll", fit); }
  }
  // One person's way through, for the progress line
  function path() {
    const p = ["open"]; if (two && !(V && V.me)) p.push("who");
    if (topic === "home") p.push("homes", "matter", ...((two ? V && V.me : true) && homesNow().length ? toAsk().map((_, i) => "which:" + i) : ["which:0"])); else p.push("amount", "debts", "drop");
    if (two) p.push("sealed", "reveal"); p.push(topic === "home" ? "homeR" : "moneyR"); return p;
  }
  const html = () => { const [n, i] = screen.split(":"); return VIEW[n](+i || 0) + (/R$/.test(n) || n === "open" ? fine() : ""); };
  function draw(dir) {
    if (!isOpen) return;
    const n = screen.split(":")[0], old = view.lastElementChild;
    if (!dir && old && old.dataset.s === screen) { // same screen, new answer: keep their place
      const a = document.activeElement, was = a && old.contains(a) ? [a.dataset.dt, a.dataset.k, a.id] : null, sc = old.scrollTop;
      old.innerHTML = html(); old.scrollTop = sc;
      if (was) { const f = [...old.querySelectorAll("button, input, select")].find((x) => (was[2] && x.id === was[2]) || (was[0] && x.dataset.dt === was[0] && x.dataset.k === was[1])); if (f && !f.disabled) f.focus({ preventScroll: true }); else if (was) { const h = old.querySelector("h2"); if (h) h.focus({ preventScroll: true }); } }
    } else {
      const e = document.createElement("div"); e.className = "dt-scr" + (/^(sealed|pass|reveal)$/.test(n) ? " nv" : ""); e.dataset.s = screen; e.innerHTML = html(); e.id = "dtIn"; if (old) { old.removeAttribute("id"); old.inert = true; old.querySelectorAll("[id]").forEach((x) => x.removeAttribute("id")); }
      view.appendChild(e);
      const kill = () => { while (view.children.length > 1 && view.firstElementChild !== view.lastElementChild) view.firstElementChild.remove(); };
      if (!dir || !old || calm()) kill();
      else {
        const o = { duration: 430, easing: EASE }, w = dir > 0 ? 1 : -1; old.animate([{ transform: "none", opacity: 1 }, { transform: `translateX(${-28 * w}%)`, opacity: 0.3 }], { ...o, fill: "forwards" });
        e.animate([{ transform: `translateX(${100 * w}%)` }, { transform: "none" }], o).onfinish = () => { while (e.previousElementSibling) e.previousElementSibling.remove(); };
      }
      if (dir && !calm()) e.querySelectorAll(".dt-tr i, .dt-bills span").forEach((b, i) => b.animate([{ transform: "scaleX(0)" }, { transform: "none" }], { duration: 700, delay: 260 + i * 90, easing: EASE, fill: "backwards" }));
      const h = e.querySelector("h2"), f = innerWidth >= 760 && e.querySelector("input"); if (f) f.focus({ preventScroll: true }); else if (h) h.focus({ preventScroll: true });
    }
    const P = path(), at = P.indexOf(screen), pct = Math.round(Math.max(0, n === "pass" ? P.indexOf("sealed") : n === "names" ? 1 : at) / (P.length - 1) * 100), g = box.querySelector(".dt-pg");
    g.style.opacity = n === "open" || /R$/.test(n) ? 0 : 1; g.firstElementChild.style.width = pct + "%"; g.setAttribute("aria-valuenow", pct);
    box.classList.toggle("dark", /^(open|sealed|pass|reveal|homeR|moneyR)$/.test(n)); box.querySelector('[data-dt="back"]').style.visibility = hist.length ? "" : "hidden";
  }
  const go = (to) => { clearTimeout(goT); hist.push(screen); screen = to; draw(1); };
  const jump = (to, dir, h) => { clearTimeout(goT); hist = h || ["open"]; screen = to; draw(dir === undefined ? 1 : dir); };
  // Where a question picks up: the set-up, their own answer, waiting, the reveal or the result
  const seenKey = () => JSON.stringify([V.mine[topic], V.other[topic]]), seen = () => (store.get("tmc_seen:") || {})[topic] === seenKey();
  const sealed = () => (both(topic) && V.other[topic] ? (seen() ? topic + "R" : "reveal") : "sealed");
  function startAt() {
    if (topic === "home") { picked = null; if (chosen().length < 2) return "homes"; if (two ? done("home") : homeAns().done) return two ? sealed() : "homeR"; return two && V.otherDone.home || toRank(homeAns().p).length ? "matter" : "homes"; }
    const M = moneyNow(); setup = { amount: M ? M.amount : 500, debts: M ? copy(M.debts) : [] };
    if (!M) return "amount"; if (two ? done("money") : M.amount === sum(moneyAns().x)) return two ? sealed() : "moneyR"; return "drop";
  }
  const before = (s) => (/^(matter|which)/.test(s) ? ["open", "homes"] : s === "drop" ? ["open", "amount", "debts"] : ["open"]);
  const begin = () => { const s = startAt(); jump(s, 1, before(s)); };
  // The other phone changed something: move along if this screen no longer fits
  function settle() {
    if (!two || !isOpen) return; if (!V || !V.me) { if (screen !== "open" && !/^(who|names)$/.test(screen)) jump("open", -1, []); else draw(); return; }
    if (/^(sealed|reveal|homeR|moneyR)$/.test(screen)) {
      if (topic === "home" && chosen().length < 2) return jump("homes", -1);
      if (!done(topic)) return begin();
      const s = sealed(); if (s === "reveal" ? screen === "sealed" : s === "sealed" ? screen !== "sealed" : false) return jump(s, s === "sealed" ? -1 : 1);
      if (screen === "reveal" && box.querySelector(".dt-flip.on")) return;
    }
    draw();
  }
  async function finish(t) { // last tap: seal it
    clearTimeout(saveT); dirty = null; const a = two ? copy(V.mine[t]) : null; if (!two) { if (t === "home") solo.home.done = true; saveSolo(); return jump(t + "R"); }
    a.done = true; polls = 0; if (await send({ action: t === "home" ? "home" : "split", answer: a })) return jump(sealed()); draw();
  }

  /* ---------- Sheets that slide up ---------- */
  function openSheet(h, again) {
    if (!sheet) { sheet = document.createElement("div"); sheet.className = "dt-sh"; sheet.innerHTML = '<div role="dialog" aria-modal="true"></div>'; box.querySelector(".dt-box").appendChild(sheet); [view, box.querySelector(".dt-nav")].forEach((x) => { x.inert = true; }); if (!calm()) sheet.firstElementChild.animate([{ transform: "translateY(100%)" }, { transform: "none" }], { duration: 380, easing: EASE }); again = false; }
    sheet.firstElementChild.innerHTML = h; if (!again) { const f = sheet.querySelector("input:not([type=file]), button"); if (f) f.focus({ preventScroll: true }); }
  }
  function closeSheet() { if (!sheet) return; sheet.remove(); sheet = null; [view, box.querySelector(".dt-nav")].forEach((x) => { x.inert = false; }); if (adding) endAdd(); const h = view.lastElementChild && view.lastElementChild.querySelector("h2"); if (h) h.focus({ preventScroll: true }); }
  const field = (id, l, v, o = {}) => `<label class="dt-fd">${l}<span class="${o.c || ""}"><input type="text" id="${id}" inputmode="${o.m || "text"}" autocomplete="off" maxlength="${o.max || 14}" placeholder="${o.ph || ""}" value="${esc(v)}"></span></label>`;
  const num = (v) => { const n = parseFloat(String(v).replace(/[^\d.]/g, "")); return Number.isFinite(n) ? n : 0; }, valOf = (id) => { const e = document.getElementById(id); return e ? e.value.trim() : ""; };

  // Add a home without leaving: the same reader, address lookup and questions as Compare homes
  let adding = false, addWay = "", addHad = [];
  async function startAdd() { if (!window.tmcHomesAdd) return; addHad = H.map((h) => h.k); addWay = ""; adding = true; openSheet('<div class="dt-spin"><h2>One moment…</h2></div>'); await tmcHomesAdd.begin(paintAdd); paintAdd(true); }
  async function paintAdd(first) {
    if (!adding || !sheet) return; const s = tmcHomesAdd.state();
    if (s.busy) return openSheet(`<div class="dt-spin">${drawn(0, 150)}<h2>Finding this home…</h2><p class="s">This takes a few seconds.</p></div>`, true);
    if (s.q) return openSheet(`<h2>Almost there</h2><div class="dt-qq">${s.q}</div>`);
    if (s.added) { adding = false; const had = addHad; await endAdd(); closeSheet(); const fresh = H.filter((h) => !had.includes(h.k)).map((h) => h.k), now = (picked || []).filter((k) => H.some((h) => h.k === k)); picked = [...now, ...fresh].slice(-3); draw(); return; }
    const m = s.msg ? `<p class="dt-msg" role="status">${esc(s.msg)}</p>` : "", type = `<h2>${s.addr ? "What's the address?" : "Type it in"}</h2>${m}`;
    if (addWay === "type") return openSheet(s.addr ? `${type}${field("dtAddr", "Street, city and state", s.last || "", { max: 160, ph: "1190 Willow Ln, Erie, CO" })}${btn("lookup", "Find it")}` : `${type}${field("dtTA", "Address", "", { max: 120, ph: "1190 Willow Ln" })}<div class="dt-pair">${field("dtTP", "Price", "", { m: "numeric", c: "d" })}${field("dtTH", "HOA a month", "", { m: "numeric", c: "d" })}</div>${field("dtTT", "Property taxes a year, if you know them", "", { m: "numeric", c: "d" })}${btn("typein", "Add this home")}`);
    openSheet(`<h2>Add a home</h2>${m}<input type="file" id="dtFile" accept="image/*" multiple hidden><div class="dt-ways"><button type="button" data-dt="snap">${ICON.cam}Snap the listing</button><button type="button" data-dt="way,type">${s.addr ? ICON.pin + "Type the address" : ICON.pen + "Type it in"}</button></div><p class="s dt-c">A screenshot from any listing site works. We keep the numbers, never the picture.</p>`, first !== true);
  }
  async function endAdd() { adding = false; tmcHomesAdd.end(); await loadHomes(); }

  let editing = -1;
  function debtSheet(i, kind) {
    editing = i === "" ? -1 : +i; const d = setup.debts[editing] || { kind: kind || "", bal: "", rate: "", pay: "" };
    const sel = kind ? "" : `<label class="dt-fd">Kind of debt<select id="dtDK">${Object.entries(DEBT).map(([k, v]) => `<option value="${k}"${d.kind === k ? " selected" : ""}>${v}</option>`).join("")}</select></label>`;
    openSheet(`<h2>${d.kind ? (d.kind === "other" ? "Something else" : DEBT[d.kind]) : "Another debt"}</h2>${editing < 0 && kind ? `<input type="hidden" id="dtDK" value="${kind}">` : sel}${field("dtDB", "You owe about", d.bal, { m: "numeric", c: "d" })}<div class="dt-pair">${field("dtDR", "Rate", d.rate, { m: "decimal", c: "p", max: 6 })}${field("dtDP", "Monthly payment", d.pay, { m: "numeric", c: "d" })}</div><p class="dt-bad" role="alert"></p>${btn("debt-ok", "Done")}${editing >= 0 ? `<p class="dt-c">${link("debt-x", "Remove it")}</p>` : ""}`);
  }
  function debtOk() {
    const d = { kind: valOf("dtDK") || "other", bal: Math.round(num(valOf("dtDB"))), rate: Math.min(99, num(valOf("dtDR"))), pay: Math.round(num(valOf("dtDP"))) }, bad = (t) => { sheet.querySelector(".dt-bad").textContent = t; };
    if (!d.bal || !d.pay) return bad("Add what you owe and the monthly payment."); if (d.pay <= d.bal * d.rate / 1200) return bad("That payment doesn't cover the interest. Please check it.");
    if (editing >= 0) setup.debts[editing] = d; else setup.debts.push(d); closeSheet(); draw();
  }

  /* ---------- Taps ---------- */
  async function act(cmd, k) {
    const [a, p1, p2, p3] = cmd.split(","); if (busy) return;
    if (a !== "copy") copied = false; if (a !== "close") msg = "";
    if (a === "close") return close();
    if (a === "back") { clearTimeout(goT); if (dirty) flush(); if (hist.length) { screen = hist.pop(); draw(-1); if (screen === "open" && V && V.me && two) { await send({ action: "load" }, true); draw(); } } return; }
    if (a === "two") { two = p1 === "1"; return draw(); }
    if (a === "topic") { topic = p1; adjust = false; if (two && !V) { const n = who(); return go(n.a && n.b ? "who" : "names"); } if (two && !V.me) return draw(); return begin(); }
    if (a === "rename") { names = { ...who(), b: who().b }; return openSheet(`<h2>Your first names</h2>${field("dtNA", "You", names.a, { max: 24 })}${field("dtNB", "Deciding with you", names.b, { max: 24 })}${btn("renamed", "Done")}`); }
    if (a === "renamed") { names = { a: valOf("dtNA").slice(0, 24) || names.a, b: valOf("dtNB").slice(0, 24) || names.b }; closeSheet(); return draw(); }
    if (a === "named") { const n = who(), x = { a: document.getElementById("dtA") ? valOf("dtA") : n.a, b: valOf("dtB") }; if (!x.a || !x.b) { names = x.a || n.a ? { a: x.a || n.a, b: x.b } : null; msg = x.a ? "Add their first name to start." : "Add both first names to start."; const keepA = x.a, el = view.lastElementChild; draw(); const i = el.querySelector("#dtA"); if (i) i.value = keepA; return; } names = x; return go("who"); }
    if (a === "iam") { const n = who(), o = p1 === "a" ? "b" : "a"; if (!(await send({ action: "start", a: n[p1], b: n[o] }))) return draw(); if (!V || !V.me) return jump("open", -1, []); return begin(); }
    if (a === "join") { if (!(await send({ action: "join" })) || !V || !V.me) return draw(); const T = (refi() ? ["money"] : ["home", "money"]).filter((t) => V.otherDone[t]); if (T.length === 1) { topic = T[0]; return begin(); } return draw(); }
    if (a === "copy") { try { await navigator.clipboard.writeText(shareTxt()); copied = true; } catch (e) { msg = shareUrl(); } return draw(); }
    if (a === "reset") return openSheet(`<h2>Erase everything?</h2><p class="dt-c">Both people's answers and the debts you typed will be gone.</p><div class="dt-pair">${btn("reset-no", "Keep it", { line: 1 })}${btn("reset-yes", "Erase it")}</div>`);
    if (a === "reset-no") return closeSheet();
    if (a === "reset-yes") { closeSheet(); clearTimeout(saveT); dirty = null; const ok = await send({ action: "reset" }); if (ok) { names = null; store.set("tmc_seen:", null); jump("open", 0, []); } else draw(); return; }
    // One phone for both: this phone holds the second key too, and shows one person at a time
    if (a === "hand") return go("pass");
    if (a === "imhere" || a === "swap") {
      await flush(); const to = other();
      if (!seats[to]) { if (!(await send({ action: "join" }))) return draw(); if (!seats[to]) return jump("open", -1, []); }
      me = to; store.set("tmc_together:", { seats, me }); adjust = false; await send({ action: "load" }); return a === "swap" ? draw() : begin();
    }
    if (a === "pick") { const i = picked.indexOf(k); if (i >= 0) picked.splice(i, 1); else { if (picked.length > 2) picked.shift(); picked.push(k); } return draw(); }
    if (a === "add") return startAdd();
    if (a === "snap") return document.getElementById("dtFile").click();
    if (a === "way") { addWay = p1; return paintAdd(); }
    if (a === "lookup") return tmcHomesAdd.lookup(valOf("dtAddr"));
    if (a === "typein") return tmcHomesAdd.type({ address: valOf("dtTA"), price: valOf("dtTP"), hoa: valOf("dtTH"), taxes: valOf("dtTT") });
    if (a === "homesok") {
      const L = H.filter((h) => picked.includes(h.k)).map((h) => h.k), same = L.length === homesNow().length && L.every((x) => homesNow().includes(x)); // same homes in another order isn't a change
      if (!same) { if (!two) { S0().homes = L; solo.home = null; saveSolo(); } else { clearTimeout(saveT); dirty = null; if (!(await send({ action: "homes", homes: L }))) return draw(); } }
      return go("matter");
    }
    if (a === "rank") {
      const x = homeAns(), R = toRank(x.p), i = R.indexOf(k); if (i >= 0) R.splice(i, 1); else if (R.length < 3) R.push(k); else return;
      x.p = toPoints(R); x.done = false; for (const q of Object.keys(x.w)) if (!R.includes(q)) delete x.w[q]; keep("home"); draw();
      const b = view.lastElementChild.querySelector(`[data-k="${k}"] i`); if (b && !calm()) b.animate([{ transform: "scale(0)" }, { transform: "scale(1.2)" }, { transform: "none" }], { duration: 300 }); return;
    }
    if (a === "better") {
      const i = +screen.split(":")[1], q = toAsk()[i], x = homeAns(), at = screen; if (k) x.w[q] = k; else delete x.w[q]; keep("home");
      view.lastElementChild.querySelectorAll(".dt-hm").forEach((b) => { b.setAttribute("aria-pressed", String(b.dataset.k === k)); b.classList.toggle("dim", !!k && b.dataset.k !== k); });
      clearTimeout(goT); goT = setTimeout(() => { if (isOpen && screen === at) after(i); }, calm() ? 0 : k ? 420 : 120); return;
    }
    if (a === "next") {
      if (screen === "matter") { const x = homeAns(); x.p = toPoints(toRank(x.p)); return toAsk().length ? go("which:0") : finish("home"); } // answers from before round 2 become three picks here
      if (screen === "drop") return finish("money");
    }
    if (a === "openboth") {
      const e = view.lastElementChild; e.querySelector(".dt-flip").classList.add("on"); e.querySelector(".dt-ft").style.visibility = "hidden"; e.querySelector("h2").textContent = "Here's what came first."; e.querySelector(".dt-mid > p").style.visibility = "hidden";
      const s = store.get("tmc_seen:") || {}; s[topic] = seenKey(); store.set("tmc_seen:", s);
      goT = setTimeout(() => { if (isOpen && screen === "reveal") { if (both(topic)) jump(topic + "R"); else settle(); } }, calm() ? 1500 : 2700); return;
    }
    if (a === "amt") { setup.amount = +p1; return go("debts"); }
    if (a === "amt-other") return openSheet(`<h2>How much extra each month?</h2>${field("dtAmt", "Each month", setup.amount, { m: "numeric", c: "d" })}<p class="dt-bad" role="alert"></p>${btn("amt-ok", "Next")}`);
    if (a === "amt-ok") { const v = Math.round(Math.min(20000, num(valOf("dtAmt"))) / 25) * 25; if (v < 25) { sheet.querySelector(".dt-bad").textContent = "$25 or more, please."; return; } setup.amount = v; closeSheet(); return go("debts"); }
    if (a === "debt") return debtSheet(p1, p2); if (a === "debt-ok") return debtOk();
    if (a === "debt-x") { setup.debts.splice(editing, 1); closeSheet(); return draw(); }
    if (a === "moneyok") {
      const m = { amount: setup.amount, debts: setup.debts }, same = JSON.stringify(m) === JSON.stringify(moneyNow() && { amount: moneyNow().amount, debts: moneyNow().debts.map((d) => ({ kind: d.kind, bal: d.bal, rate: d.rate, pay: d.pay })) });
      if (!same) { if (!two) { S0().money = copy(m); solo.x = {}; saveSolo(); } else { clearTimeout(saveT); dirty = null; if (!(await send({ action: "money", money: m }))) return draw(); } }
      return go("drop");
    }
    if (a === "put" || a === "takeb") {
      const M = moneyNow(), x = moneyAns().x, b = billOf(M.amount); x[k] = a === "put" ? (x[k] || 0) + Math.min(b, M.amount - sum(x)) : Math.max(0, (x[k] || 0) - b); keep("money"); return glide();
    }
    if (a === "m") { // moving the shared plan
      const x = V.ours; x[p2] = Math.max(0, (x[p2] || 0) + Math.min(+p3, V.money.amount - sum(x))); V.yes = { a: false, b: false };
      if (!staffDev()) { clearTimeout(saveT); saveT = setTimeout(saveOurs, 700); oursDirty = true; } else await send({ action: "ours", ours: x, rev: V.rev });
      return draw();
    }
    if (a === "undo") {
      adjust = false; if (two) { if (!(await send({ action: topic === "home" ? "home" : "split", answer: { ...copy(V.mine[topic]), done: false } }))) return draw(); } else if (topic === "home") { solo.home.done = false; saveSolo(); }
      if (topic === "money") { const M = moneyNow(); setup = { amount: M.amount, debts: copy(M.debts) }; } else picked = null;
      const s = topic === "home" ? "matter" : "drop"; return jump(s, -1, before(s));
    }
    if (a === "adjust") { adjust = !adjust; if (!adjust) await saveOurs(); return draw(); }
    if (a === "yes") { await saveOurs(); const was = me; me = p1; await send({ action: "ok", ours: V.ours, rev: V.rev, on: !(V.yes || {})[p1] }); if (me !== was && seats[was]) { me = was; await send({ action: "load" }, true); } return draw(); }
    if (a === "free") { free = +p1; return draw(); }
    if (a === "send") { await send({ action: "send", kind: p1, home: k }); return draw(); }
    if (a === "solo-x") { solo = null; store.set("tmc_solo:", null); return jump("open", -1, []); }
  }
  const after = (i) => (toAsk()[i + 1] ? go("which:" + (i + 1)) : finish("home"));
  // Redraw, but let the bills and fills glide from where they were
  function glide() {
    const e = view.lastElementChild, get = () => [[...e.querySelectorAll(".dt-fill")], [...e.querySelectorAll(".dt-bills span")]], [f0, b0] = get(), w = f0.map((x) => x.style.width), c = b0.map((x) => x.className); draw();
    const [f, b] = get(), w1 = f.map((x) => x.style.width), c1 = b.map((x) => x.className); f.forEach((x, i) => { x.style.width = w[i]; }); b.forEach((x, i) => { x.className = c[i]; }); void e.offsetWidth; f.forEach((x, i) => { x.style.width = w1[i]; }); b.forEach((x, i) => { x.className = c1[i]; });
  }
  let oursDirty = false;
  async function saveOurs() { clearTimeout(saveT); if (!oursDirty) return true; oursDirty = false; const ok = await send({ action: "ours", ours: V.ours, rev: V.rev }, true); draw(); return ok; }
  async function loadHomes() { try { H = window.tmcHomesList ? await tmcHomesList() : []; } catch (e) { H = []; } }

  async function open() {
    if (!tmcTogetherOk() || isOpen) return;
    build(); lastFocus = document.activeElement; isOpen = true; document.body.classList.add("dt-open"); polls = 0; msg = ""; hist = []; screen = "open"; view.innerHTML = ""; if (refi()) topic = "money";
    view.innerHTML = '<div class="dt-scr nv"><div class="dt-mid"><p>Loading…</p></div></div>'; box.classList.add("dark");
    await Promise.all([loadHomes(), send({ action: "load" })]); view.innerHTML = ""; draw(); poll();
  }
  async function close() { clearTimeout(goT); closeSheet(); if (oursDirty) await saveOurs(); flush(); isOpen = false; clearTimeout(pollT); document.body.classList.remove("dt-open"); paintCard(); if (lastFocus && lastFocus.isConnected) lastFocus.focus({ preventScroll: true }); }

  /* ---------- The line under "Your homes" on the client link ---------- */
  const TWO = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5h11v8H8l-3 3v-3H3zM17 9h4v8h-2v3l-3-3h-5v-1"/></svg>';
  function paintCard() {
    const el = document.getElementById("introTogether"); if (!el) return;
    const show = tmcTogetherOk() && activeCalc().kind === "compare"; el.hidden = !show; if (!show) return;
    const T = refi() ? ["money"] : ["home", "money"], ready = V && V.me && T.some(both), turn = V && V.me && T.some((t) => V.otherDone[t] && !done(t));
    const [l, r] = V && V.started && !V.me && !V.joined ? [`${esc(nm("a"))} wants your side`, "Answer"] : ready ? ["See where you two agree", "Open"] : turn ? [`${O()} is done`, "Your turn"] : V && V.me ? ["Decide together", "Open"] : ["Two of you deciding?", "Decide together"];
    const h = `<button type="button" class="hm-add" data-together="1">${TWO}<b>${l}</b><span>${r} ›</span></button>`;
    if (el._h !== h) el.innerHTML = el._h = h;
  }
  async function start() {
    if (!tmcTogetherOk()) return;
    const s = store.get("tmc_together:"); if (s && s.seats && !staffDev()) { seats = s.seats; me = s.me; }
    paintCard();
    const invited = new URLSearchParams(location.search).get("together") === "1";
    if (invited) return open();
    if (staffDev()) return;
    try { take(await call({ action: "load", key: seats[me] || undefined })); paintCard(); } catch (e) { /* the plain line stays */ }
  }
  document.addEventListener("click", (e) => { if (e.target.closest && e.target.closest("[data-together]")) open(); });
  window.tmcTogether = { open, start, paint: paintCard };

  const css = document.createElement("style");
  css.textContent = `
.dt { position: fixed; inset: 0; z-index: 2147483000; background: rgba(27,42,58,.5); display: none; align-items: center; justify-content: center }
body.dt-open { overflow: hidden } body.dt-open .dt { display: flex } body.dt-open .pc-btn, body.dt-open .pc-hint { display: none }
.dt, .dt * { box-sizing: border-box } .dt-box { position: relative; width: 100%; height: 100%; overflow: hidden; background: #F5F0E8; color: #1B2A3A; font: 17px/1.45 "Source Sans 3", system-ui, sans-serif; display: flex; flex-direction: column; container-type: inline-size }
.dt.dark .dt-box { background: #1B2A3A }
@media (min-width: 760px) { .dt { padding: 24px 16px } .dt-box { max-width: 940px; max-height: 780px; border-radius: 22px; box-shadow: 0 24px 70px rgba(27,42,58,.35) } }
.dt p, .dt h2, .dt h3, .dt ul { margin: 0 } .dt h2, .dt h3 { font-family: Lora, Georgia, serif; font-weight: 500; line-height: 1.17; letter-spacing: 0; text-wrap: balance; color: inherit } .dt :is(.dt-hd, .dt-hero, .dt-mid, .dt-sh, .dt-lift) p { text-wrap: balance } .dt h2 { font-size: 31px } .dt h2:focus { outline: none } .dt h3 { font-size: 21px; margin-bottom: 8px } .dt svg { max-width: 100% }
.dt button, .dt input, .dt select { font: inherit; color: inherit } .dt button { cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent } .dt button:disabled { opacity: .45; cursor: default } .dt :is(button, a, input, select, summary):focus-visible { outline: 3px solid #1f7f80; outline-offset: 2px } .dt.dark .dt-nav :focus-visible, .dt .nv :focus-visible { outline-color: #3CC0C1 }
.dt-nav { position: relative; z-index: 3; flex: none; display: grid; grid-template-columns: 48px 1fr 48px; align-items: center; padding: calc(8px + env(safe-area-inset-top, 0px)) 8px 4px } .dt-nav button { border: 0; background: none; width: 48px; height: 48px; padding: 0; border-radius: 50%; display: grid; place-items: center } .dt.dark .dt-nav { color: #fff }
.dt-pg { width: 100%; max-width: 300px; height: 5px; margin: auto; border-radius: 5px; background: rgba(27,42,58,.13); overflow: hidden; transition: opacity .3s } .dt.dark .dt-pg { background: rgba(255,255,255,.2) } .dt-pg i { display: block; height: 100%; width: 0; border-radius: 5px; background: #3CC0C1; transition: width .5s cubic-bezier(.22,.9,.24,1) }
.dt-v { position: relative; flex: 1; min-height: 0; overflow: hidden } .dt-scr { position: absolute; inset: 0; overflow-y: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; display: flex; flex-direction: column; background: #F5F0E8 } .dt-scr > * { flex: none } .dt-scr.nv { background: #1B2A3A; color: #fff }
.dt-hd { padding: 14px 24px 18px; text-align: center } .dt-hd > p { color: #55606A; margin-top: 8px } .dt-who1 { display: inline-flex; align-items: center; gap: 8px; font-weight: 600; font-size: 15px; color: #55606A; margin-bottom: 10px }
.dt-av { display: grid; place-items: center; flex: none; width: 26px; height: 26px; border-radius: 50%; font: 600 14px Lora, Georgia, serif; background: #1B2A3A; color: #fff } .dt-av.b { background: #3CC0C1; color: #1B2A3A } .dt-av.huge { width: 148px; height: 148px; font-size: 68px; margin-bottom: 26px; background: #fff; color: #1B2A3A; box-shadow: 0 0 0 12px rgba(60,192,193,.16), 0 0 0 26px rgba(60,192,193,.08) } .dt-av.b.huge { background: #3CC0C1 }
.dt .dt-scr > .dt-bd { flex: 1 0 auto; width: 100%; max-width: 640px; margin: 0 auto; padding: 0 18px 18px } .dt-ft { position: sticky; bottom: 0; z-index: 2; width: 100%; max-width: 640px; margin: 0 auto; padding: 14px 18px calc(16px + env(safe-area-inset-bottom, 0px)); background: linear-gradient(rgba(245,240,232,0), #F5F0E8 24%) } .nv .dt-ft { background: none } .dt .s { color: #55606A; font-size: 15px } .dt-c { text-align: center }
.dt-btn { display: flex; align-items: center; justify-content: center; width: 100%; min-height: 54px; border: 0; border-radius: 99px; background: #3CC0C1; color: #1B2A3A !important; font-weight: 700 !important; font-size: 18px !important; padding: 8px 20px; line-height: 1.2; text-align: center; text-decoration: none; transition: transform .16s } .dt-btn:active:not(:disabled) { transform: scale(.97) } .dt-btn.o { background: #fff; box-shadow: inset 0 0 0 1.5px #1B2A3A } .nv .dt-btn.o { background: none; color: #fff !important; box-shadow: inset 0 0 0 1.5px rgba(255,255,255,.55) } .dt-ft .dt-btn + .dt-btn { margin-top: 10px } .dt-card .dt-btn { min-height: 48px; font-size: 17px !important }
.dt-l { border: 0; background: none; color: #1f7f80 !important; font-weight: 700 !important; min-height: 44px; padding: 0 4px } .nv .dt-l { color: #BFEDED !important } .dt-msg { background: #E6F7F7; color: #1B2A3A !important; border-radius: 14px; padding: 11px 16px; margin: 10px 0 0 !important; overflow-wrap: anywhere } .dt-in > .dt-msg { margin: 0 !important; grid-column: 1 / -1 } .dt-lift .dt-msg { margin: 0 0 14px !important } .dt-sh .dt-msg { margin: 0 0 14px !important }
.dt-hero { background: #1B2A3A; color: #fff; padding: 2px 24px 58px; text-align: center } .dt-hero > div > p { color: #DCE3E9; margin-top: 8px } .dt-peek { background: #fff; color: #1B2A3A; border-radius: 20px; padding: 12px 18px; margin: 18px auto 0; max-width: 330px; text-align: left; box-shadow: 0 14px 34px rgba(0,0,0,.28) } .dt-peek small { font-size: 14px; color: #55606A } .dt-peek b { display: block; font: 500 18px/1.2 Lora, Georgia, serif; margin-bottom: 4px } .dt-pr { display: grid; grid-template-columns: 58px 1fr; gap: 10px; align-items: center; padding: 3px 0 } .dt-tr i { transform-origin: left }
.dt .dt-scr > .dt-lift { margin-top: -34px; position: relative; flex: 1 0 auto } .dt-lift h3 { font-size: 23px; margin-bottom: 14px } .dt-lift > p { margin-top: 12px } .dt-seg { position: relative; display: grid; grid-template-columns: 1fr 1fr; max-width: 360px; margin: 0 auto 20px; padding: 5px; background: #fff; border-radius: 99px; box-shadow: 0 6px 20px rgba(27,42,58,.14) } .dt-seg button { position: relative; border: 0; background: none; border-radius: 99px; min-height: 46px; font-weight: 700 } .dt-seg [aria-pressed=true] { background: #1B2A3A; color: #fff }
.dt-tps, .dt-ppl { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap: 12px } .dt-tps.one { grid-template-columns: minmax(0,300px); justify-content: center } :is(.dt-tp, .dt-pp) { border: 0; background: #fff; border-radius: 22px; padding: 16px 10px 18px; box-shadow: 0 1px 3px rgba(27,42,58,.08); text-align: center; transition: transform .18s } :is(.dt-tp, .dt-pp):active { transform: scale(.97) } .dt-tp b { display: block; font: 500 21px/1.15 Lora, Georgia, serif } .dt-tp small { display: block; margin-top: 6px; font-size: 15px; font-weight: 700; color: #1f7f80; line-height: 1.25 } .dt-art { height: 84px; margin-bottom: 10px; display: flex; align-items: flex-end; justify-content: center } .dt-art svg { flex: 0 1 auto; min-width: 0; height: auto }
.dt-ppl { margin: 10px 0 14px } .dt-pp { padding: 26px 10px 22px } .dt-pp .dt-av { width: 92px; height: 92px; font-size: 42px; margin: 0 auto 14px } .dt-pp b { font: 500 24px/1.2 Lora, Georgia, serif; overflow-wrap: anywhere }
.dt-hs { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap: 12px; margin-bottom: 14px } .dt-hm { position: relative; border: 0; border-radius: 22px; background: #fff; padding: 0 0 14px; overflow: hidden; text-align: center; box-shadow: 0 1px 3px rgba(27,42,58,.08); transition: box-shadow .2s, opacity .25s } .dt-sky { display: grid; place-items: end center; height: 112px; margin-bottom: 12px; background: linear-gradient(#DDF1F2, #F2F8F6); overflow: hidden } .dt-sky svg { width: 88%; height: auto; max-height: 100% } .dt-hm b { display: block; padding: 0 8px; font: 500 20px/1.2 Lora, Georgia, serif; overflow-wrap: anywhere } .dt-hm small { font-size: 16px; color: #55606A } .dt-hm[aria-pressed=true] { box-shadow: 0 0 0 3px #1f7f80 } .dt-hm.dim { opacity: .4 }
.dt-tick { position: absolute; right: 10px; top: 10px; width: 30px; height: 30px; border-radius: 50%; background: #1f7f80; display: grid; place-items: center; transform: scale(0); transition: transform .28s cubic-bezier(.22,.9,.24,1) } .dt-hm[aria-pressed=true] .dt-tick { transform: none } .t3 > .dt-hm:nth-child(3) { grid-column: 1 / -1 } .t3 > .dt-hm:nth-child(3) .dt-sky svg { width: auto; height: 94px } .big .dt-sky { height: clamp(120px, 18vh, 160px) } .big .dt-sky svg { width: 98% }
.dt-plus { border: 2px dashed #C9BFAE; background: none; border-radius: 22px; min-height: 120px; font-weight: 700; color: #1f7f80 !important } .dt-plus.row { grid-column: 1 / -1; min-height: 64px }
.dt-mt { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap: 12px } .dt-mt button { position: relative; min-height: 116px; border: 0; background: #fff; border-radius: 22px; padding: 16px 8px 14px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 9px; font-weight: 600; line-height: 1.2; box-shadow: 0 1px 3px rgba(27,42,58,.08); transition: transform .2s, background .2s } .dt-mt button:active { transform: scale(.96) } .dt-mt :is([aria-pressed=true], .has) { background: #E6F7F7; box-shadow: 0 0 0 2.5px #1f7f80 } .dt-mt i { position: absolute; right: 10px; top: 10px; width: 32px; height: 32px; border-radius: 50%; background: #1B2A3A; color: #fff; display: grid; place-items: center; font: 600 17px Lora, Georgia, serif } .dt-mt small { display: block; font-size: 15px; font-weight: 400; color: #55606A } .dt-mt + .dt-c { margin-top: 8px }
.dt .dt-scr > .dt-mid { flex: 1 0 auto; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; gap: 14px; padding: 10px 26px } .dt-mid h2 { font-size: 34px } .dt-mid > p { color: #DCE3E9; max-width: 340px } .dt-env { width: 190px; height: auto; filter: drop-shadow(0 16px 26px rgba(0,0,0,.3)) }
.dt-flip { display: grid; grid-template-columns: repeat(2, minmax(0,170px)); gap: 14px; margin: 8px 0; perspective: 1100px; width: 100%; justify-content: center } .dt-fc { position: relative; height: 214px; transform-style: preserve-3d; transition: transform .8s cubic-bezier(.22,.9,.24,1) } .dt-fc:nth-child(2) { transition-delay: .18s } .dt-flip.on .dt-fc { transform: rotateY(180deg) } .dt-fc > div { position: absolute; inset: 0; border-radius: 22px; padding: 12px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; font: 500 21px/1.2 Lora, Georgia, serif; overflow-wrap: anywhere; backface-visibility: hidden; -webkit-backface-visibility: hidden } .dt-fc .f1 { background: #26394C; box-shadow: inset 0 0 0 1.5px rgba(255,255,255,.18) } .dt-fc .f1 .dt-av { width: 74px; height: 74px; font-size: 34px } .dt-fc .dt-av.a { background: #fff; color: #1B2A3A } .dt-fc .f2 { background: #fff; color: #1B2A3A; transform: rotateY(180deg) } .dt-fc small { font: 600 15px "Source Sans 3", system-ui, sans-serif; color: #55606A } .dt-sw { width: 40px; height: 40px; border-radius: 12px }
.dt-bills { display: flex; justify-content: center; align-items: center; gap: 6px; height: 56px; margin-bottom: 10px } .dt-bills span { flex: 0 1 62px; min-width: 0; height: 38px; border-radius: 9px; background: #1f7f80; color: #fff; display: grid; place-items: center; font-weight: 700; font-size: 16px; box-shadow: inset 0 0 0 2.5px rgba(255,255,255,.35); transition: transform .3s, opacity .3s } .dt-bills .u { opacity: .18; transform: translateY(8px) scale(.86) }
.dt-jar { position: relative; display: flex; align-items: center; min-height: 70px; margin-bottom: 10px; background: #fff; border-radius: 20px; overflow: hidden; box-shadow: 0 1px 3px rgba(27,42,58,.08) } .dt-fill { position: absolute; inset: 0 auto 0 0; opacity: .2; transition: width .45s cubic-bezier(.22,.9,.24,1) } .dt-jar .dj { position: relative; flex: 1; min-width: 0; align-self: stretch; border: 0; background: none; text-align: left; padding: 8px 6px 8px 18px; display: flex; align-items: center; gap: 10px } .dt-jar .dj:disabled { opacity: 1 } .dt-jar .dj > span { flex: 1; min-width: 0; line-height: 1.25 } .dt-jar small { display: block; font-size: 15px; color: #55606A } .dt-jar em { font: 500 24px Lora, Georgia, serif } .dt-jar .mn { position: relative; flex: none; width: 44px; height: 44px; margin-right: 12px; border: 0; border-radius: 50%; padding: 0; background: rgba(27,42,58,.09); font-size: 22px; line-height: 1 } .dt-jar .mn:disabled { visibility: hidden }
.dt-am { display: grid; gap: 12px } .dt-am button { border: 0; border-radius: 22px; min-height: 88px; background: #fff; font: 500 34px Lora, Georgia, serif; box-shadow: 0 1px 3px rgba(27,42,58,.08) } .dt-am [aria-pressed=true] { box-shadow: 0 0 0 2.5px #1f7f80 } .dt-am .ot { min-height: 56px; background: none; box-shadow: none; font: 700 18px "Source Sans 3", system-ui, sans-serif; color: #1f7f80 }
.dt-sh { position: absolute; inset: 0; z-index: 9; background: rgba(27,42,58,.5); display: flex; align-items: flex-end; justify-content: center } .dt-sh > div { width: 100%; max-width: 560px; max-height: 94%; overflow: auto; background: #F5F0E8; color: #1B2A3A; border-radius: 28px 28px 0 0; padding: 12px 20px calc(20px + env(safe-area-inset-bottom, 0px)) } .dt-sh > div::before { content: ""; display: block; width: 42px; height: 5px; border-radius: 5px; background: #CFC6B6; margin: 0 auto 14px } .dt-sh h2 { font-size: 26px; text-align: center; margin-bottom: 16px }
.dt-fd { display: block; font-weight: 600; font-size: 16px; margin-bottom: 12px; min-width: 0 } .dt-fd > span { position: relative; display: block } .dt .dt-fd :is(input, select) { display: block; width: 100%; min-height: 56px; margin-top: 5px; border: 1.5px solid #D9D0C1; border-radius: 16px; background: #fff; padding: 8px 16px; font-size: 20px; font-weight: 400 } .dt .dt-fd .d input { padding-left: 32px } .dt .dt-fd .p input { padding-right: 34px } .dt-fd .d::before, .dt-fd .p::after { position: absolute; top: 18px; font-size: 20px; line-height: 1; font-weight: 400; color: #55606A; margin-top: 0 } .dt-fd .d::before { content: "$"; left: 16px } .dt-fd .p::after { content: "%"; right: 16px } .dt-bad { color: #9A3412; text-align: center; margin-bottom: 10px !important } .dt-bad:empty { display: none }
.dt-ways { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap: 12px; margin-bottom: 14px } .dt-ways button { border: 0; background: #fff; border-radius: 22px; padding: 22px 10px; display: grid; justify-items: center; align-content: start; gap: 12px; font: 500 20px/1.2 Lora, Georgia, serif; box-shadow: 0 1px 3px rgba(27,42,58,.08) } .dt-spin { display: grid; justify-items: center; gap: 14px; padding: 22px 0 32px; text-align: center } .dt-spin h2 { margin: 0 } .dt-spin svg { animation: dtbob 1s ease-in-out infinite alternate } @keyframes dtbob { to { transform: translateY(-8px) } }
.dt-qq { font-size: 18px; text-align: center } .dt-qq .chm-chips { display: grid; gap: 10px; margin: 16px 0 0 } .dt-qq :is(.chm-chips, .chm-qin) button { min-height: 50px; border: 0; border-radius: 99px; background: #3CC0C1; color: #1B2A3A; font-weight: 700; padding: 8px 20px } .dt-qq .chm-qin { display: flex; align-items: center; justify-content: center; gap: 8px; margin-top: 16px } .dt-qq .chm-qin[hidden] { display: none } .dt-qq .chm-qin input { width: 150px; min-height: 50px; border: 1.5px solid #D9D0C1; border-radius: 14px; background: #fff; padding: 8px 14px; font-size: 20px }
.dt-top { background: #1B2A3A; color: #fff; padding: 8px 22px 24px } .dt-top p { color: #DCE3E9; margin-top: 6px } .dt-in { padding: 14px; display: grid; gap: 12px } .dt-in > * { min-width: 0 } .dt-card { background: #fff; border-radius: 18px; padding: 16px; box-shadow: 0 1px 4px rgba(27,42,58,.08) } .dt-warn { background: #FDF3E1; border-radius: 14px; padding: 11px 16px; font-size: 16px } .dt-pair { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap: 10px; margin: 12px 0 4px } .dt-ours .dt-pair { margin-bottom: 10px }
.dt-it { display: flex; align-items: center; gap: 8px } .dt-it > span { flex: 1; min-width: 0; font-weight: 600; line-height: 1.25 } .dt-it small { display: block; font-size: 15px; font-weight: 400; color: #55606A } .dt-sp { margin-top: 12px } .dt-sp .dt-it { padding: 9px 0; border-top: 1px solid #E6DED1 } .dt-sp .dt-it:first-child { border: 0 } .dt-st { flex: none; width: 44px; height: 44px; border-radius: 50%; border: 1.5px solid #1B2A3A; background: #fff; font-size: 22px !important; line-height: 1 !important; padding: 0 } .dt-n { flex: none; width: 62px; text-align: center; font: 500 21px Lora, Georgia, serif; font-variant-numeric: tabular-nums }
.dt-split { display: flex; gap: 2px; height: 36px; border-radius: 10px; overflow: hidden } .dt-split i { min-width: 0; display: flex; align-items: center; justify-content: center; font: 600 14px "Source Sans 3", system-ui, sans-serif; overflow: hidden } .dt-dot { display: inline-block; width: 12px; height: 12px; border-radius: 3px; flex: none } .dt-key { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 10px 0; font-size: 15px } .dt-key span { display: flex; align-items: center; gap: 6px }
.dt-res { list-style: none; padding: 0; margin: 4px 0 !important } .dt-res li { padding: 7px 0; border-top: 1px solid #E6DED1 } .dt-res li:first-child { border: 0 } .dt-big { font: 500 44px/1.15 Lora, Georgia, serif }
.dt-yes { display: flex; align-items: center; justify-content: center; border: 1.5px solid #1B2A3A; border-radius: 26px; background: #fff; min-height: 48px; padding: 6px 10px; font-weight: 700 !important; line-height: 1.15; text-align: center } .dt-yes[aria-pressed=true], .dt-yes.on { background: #1B2A3A; color: #fff !important; border-style: solid !important; border-color: #1B2A3A !important } .dt-yes.wait { border: 1.5px dashed #B9B0A1; color: #55606A; font-weight: 600 !important }
.dt-gap { margin: 0 0 14px !important } .dt-ask { display: grid; gap: 10px } .dt-ask p { background: #F5F0E8; border-radius: 14px; padding: 12px 14px; font: 500 19px/1.3 Lora, Georgia, serif } .dt-ask small { display: block; font: 700 15px "Source Sans 3", system-ui, sans-serif; color: #55606A; margin-bottom: 2px }
.dt-sc { display: flex; gap: 12px; align-items: center; margin: 12px 0 } .dt-sc > div { flex: 1; min-width: 0 } .dt-sc > svg { flex: none } .dt-tr { display: flex; gap: 2px; height: 16px; border-radius: 8px; overflow: hidden; background: #EFEAE1; margin: 6px 0 4px } .dt-who { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 12px; font-size: 15px }
.dt-tags { display: flex; flex-wrap: wrap; gap: 8px; margin: 2px 0 14px } .dt-tags span { background: #E6F7F7; border-radius: 99px; padding: 6px 13px; font-weight: 600 }
.dt-chips { display: flex; flex-wrap: wrap; gap: 8px; margin: 10px 0 12px } .dt-chips button { border: 1.5px solid #1B2A3A; background: #fff; border-radius: 99px; min-height: 44px; padding: 6px 14px; font-weight: 600 } .dt-chips [aria-pressed=true] { background: #1B2A3A; color: #fff } .dt-amt { position: relative; width: 104px } .dt-amt span { position: absolute; left: 13px; top: 9px; font-size: 17px; font-weight: 400 } .dt .dt-amt input { margin: 0; min-height: 44px; border-radius: 99px; padding-left: 25px }
.dt details summary { font: 500 20px Lora, Georgia, serif; cursor: pointer; min-height: 32px } .dt-rw { display: grid; grid-template-columns: 74px minmax(0, 1fr); gap: 10px; align-items: center; margin-top: 10px; font-weight: 600; line-height: 1.15 } .dt-rw > span { overflow-wrap: anywhere }
.dt table { width: 100%; min-width: 0; table-layout: fixed; border-collapse: collapse; margin: 10px 0; font-size: 15px; font-variant-numeric: tabular-nums } .dt :is(td, th) { padding: 8px 4px; text-align: right; border-top: 1px solid #E6DED1; vertical-align: top; line-height: 1.2; font-weight: 600; background: none; color: inherit } .dt tbody th { text-align: left; font-weight: 400; padding-left: 0 } .dt thead :is(td, th) { border: 0; min-width: 0; max-width: none; white-space: normal; position: static } .dt tr > :first-child { width: 34% } .dt tbody :is(td, th) { border-bottom: 0 } .dt tbody th { white-space: normal } .dt td { font-size: 14.5px; padding-inline: 2px } .dt :is(td, th).m { background: #E6F7F7 }
.dt-help { display: flex; align-items: center; gap: 14px } .dt-help img { border-radius: 50%; flex: none } .dt-help > div { flex: 1; min-width: 0 } .dt-help h3 { font-size: 19px; margin: 0 } .dt-help .dt-btn { width: auto; flex: none; padding: 8px 18px }
.dt-fine { font-size: 13px; line-height: 1.45; color: #55606A; padding: 6px 20px 24px }
@container (min-width: 680px) { .dt h2 { font-size: 38px } .dt-hd { padding: 16px 40px 24px } .dt-hero { padding: 14px 48px 70px } .dt-hero:not(.one) { display: grid; grid-template-columns: 1.15fr 1fr; gap: 34px; align-items: center; text-align: left } .dt-peek { margin: 0; max-width: none } .dt-tp { padding: 22px 16px 24px } .dt-tp b { font-size: 25px } .dt-art { height: 104px } .dt-mt { grid-template-columns: repeat(3, minmax(0,1fr)) } .dt-mt.d { grid-template-columns: repeat(2, minmax(0,1fr)) } .dt-mt button { min-height: 136px } .big .dt-sky { height: 220px } .big.n3 { grid-template-columns: repeat(3, minmax(0,1fr)) } .big.n3 .dt-sky { height: 150px } .dt-mid h2 { font-size: 42px } .dt-am { grid-template-columns: repeat(3, 1fr) } .dt-am button { min-height: 130px } .dt-am .ot { grid-column: 1 / -1 } .dt-jar { min-height: 62px } .dt-sh { align-items: center } .dt-sh > div { border-radius: 28px }
  .dt-top { padding: 6px 28px 28px } .dt-in { padding: 20px 22px; gap: 16px } .dt-card { padding: 22px } .g2 { grid-template-columns: 1fr 1fr; align-items: stretch } .g2 .w { grid-column: 1 / -1 } .dt-res { display: grid; grid-template-columns: 1fr 1fr; column-gap: 28px } .dt-res li:nth-child(2) { border: 0 } .dt table { font-size: 16px } }
@container (max-width: 520px) { .big.n3 { grid-template-columns: minmax(0,1fr) } .big.n3 .dt-hm { display: grid; grid-template-columns: 42% 1fr; padding: 0; text-align: left } .big.n3 .dt-sky { grid-row: 1 / 3; height: 108px; margin: 0 } .big.n3 b { align-self: end; padding: 0 44px 0 14px } .big.n3 small { padding-left: 14px } }
@media (max-width: 500px) and (max-height: 700px) { .dt h2 { font-size: 27px } .dt-hero { padding-bottom: 50px } .dt-peek { margin-top: 12px } .dt-art { height: 58px } .dt-tp { padding-block: 12px } .dt-mt button { min-height: 96px; padding-block: 10px } .dt-hd { padding-top: 4px } }
@media (prefers-reduced-motion: reduce) { .dt *, .dt *::before { transition: none !important; animation: none !important } }
.next-look > section + section { margin-top: 12px }
@media print { .dt { display: none !important } }`;
  document.head.appendChild(css);
  if (window.tmcClientToken) start();
})();
