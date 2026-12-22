/* "Decide together" on client links (David 2026-12-22): two people answer apart, each on their own phone, then look at it
 * together. Nobody wins: what they agree on comes first, each gets a question to ask the other, and the shared plan starts in
 * the middle and needs a yes from both.
 *   Which home?      10 points each over what matters, then which home does it better. The points land on the homes. Only the
 *                    payment is ours; everything else is their call (we never rate schools or areas).
 *   The extra money  an amount a month split between their debts, the house, savings and living life. "Just me" is the same
 *                    tool for one person, kept on that phone only.
 * Saved through draft-reader "together" mode into couple_decisions (supabase/034_couple_decisions.sql). Each phone holds its own
 * key, and the server keeps the other person's answers back until both are done. A debt is its kind, balance, rate and payment:
 * no lender name, account number or income (David's card, 2026-12-21). Staff devices only practice: nothing leaves the screen.
 * Uses the workspace page's globals: file, state, activeCalc, analyze, isRefiFile, clientToken, SUPABASE_URL, SUPABASE_KEY. */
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
  const DEBT = { card: "Credit card", car: "Car loan", student: "Student loan", personal: "Personal loan", medical: "Medical bill", other: "Other debt" };
  const FIXED = { house: { l: "The house", d: "Extra on the mortgage", c: "#1f7f80", t: "#fff", on: "on the house", q: "What would you do with a paid-off house?" },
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
  let V = null, seats = {}, me = null, screen = "hub", setup = null, H = [], msg = "", askReset = false, adjust = false, free = 0, solo = null, dirty = null, saveT = 0, pollT = 0, polls = 0, busy = false, isOpen = false, table = false, draft = {}, picking = false;
  const other = () => (me === "a" ? "b" : "a"), nm = (s) => (V && V.names ? V.names[s] : ""), O = () => esc(nm(other()));
  const done = (t) => !!(V && V.mine && V.mine[t] && V.mine[t].done), both = (t) => done(t) && !!V.otherDone[t];
  function take(j) {
    if (!j || j.error) return false;
    if (j.key) { seats[j.me] = j.key; me = j.me; store.set("tmc_together:", { seats, me }); }
    if (!j.started || !j.me) { if (Object.keys(seats).length) { seats = {}; me = null; store.set("tmc_together:", null); } V = j.started ? j : null; if (screen !== "solo") screen = "hub"; draft = {}; return true; }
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
  async function flush() { clearTimeout(saveT); const b = dirty; if (!b) return; dirty = null; try { const j = await call(b); if (!dirty && j && !j.error && b.key === seats[me] && j.me) { const m = V && V.mine; V = j; if (m && screen !== "hub") V.mine = m; } } catch (e) { dirty = dirty || b; } }
  addEventListener("pagehide", () => { if (dirty && !staffDev()) fetch(FN, { method: "POST", keepalive: true, headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: "Bearer " + SUPABASE_KEY }, body: JSON.stringify({ mode: "together", token: token(), ...dirty }) }).catch(() => {}); });
  // While they wait or look together, the other phone's changes show up by themselves
  function poll() {
    clearTimeout(pollT); if (!isOpen || staffDev() || polls > 400) return;
    pollT = setTimeout(async () => {
      if (V && V.me) polls++;
      const live = V && V.me && ((screen === "home" || screen === "money") ? done(screen) : screen === "hub");
      if (live && !dirty && !busy && !setup && document.visibilityState === "visible") {
        try { const was = JSON.stringify(V), k = seats[me], j = await call({ action: "load", key: k }); if (!dirty && !busy && !setup && k === seats[me] && take(j) && JSON.stringify(V) !== was) { paintCard(); draw(); } } catch (e) { /* next time */ }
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

  /* ---------- Screens ---------- */
  const shareUrl = () => `${location.origin}${location.pathname}?c=${encodeURIComponent(token())}&together=1`;
  const shareTxt = () => `Want to figure this out together? Answer yours, then we'll look at both: ${shareUrl()}`;
  function hub() {
    const practiceNote = staffDev() ? '<p class="dt-warn">Practice: this is a staff device, so nothing here is saved or sent for your client.</p>' : "";
    const soloL = `<p class="dt-c">${link("solo", "It's just me")}</p>`;
    if (!V) return top("Decide together", "Answer apart, then look at both. No one has to be wrong.") + `<div class="dt-in">${note()}${practiceNote}<div class="dt-card"><div class="dt-names"><label>Your first name<input type="text" id="dtA" maxlength="24" autocomplete="given-name" value="${esc(draft.a || "")}"></label><label>Their first name<input type="text" id="dtB" maxlength="24" autocomplete="off" value="${esc(draft.b || "")}"></label></div>${btn("start", "Start")}</div>${soloL}</div>`;
    const reset = askReset ? `<div class="dt-card"><h3>Erase everything?</h3><p class="s">Both people's answers and the debts you typed will be gone.</p><div class="dt-pair">${btn("reset-no", "Keep it", { line: 1 })}${btn("reset-yes", "Erase it")}</div></div>` : `<p class="dt-c">${link("reset", "Start over")}</p>`;
    if (!V.me) return V.joined ? top(`${esc(nm("a"))} and ${esc(nm("b"))} already started`, "Open this on the phone you started with to see your answers.") + `<div class="dt-in">${note()}${soloL}${reset}</div>`
      : top(`Hi ${esc(nm("b"))}`, `${esc(nm("a"))} wants to figure something out with you. Answer yours, then you'll see both.`) + `<div class="dt-in">${note()}${practiceNote}${btn("join", `I'm ${esc(nm("b"))}`)}<p class="dt-c s">If you're ${esc(nm("a"))}, open this on the phone you started with.</p>${soloL}${reset}</div>`;
    const st = (t) => both(t) ? "See where you agree" : done(t) ? `Waiting for ${O()}` : V.otherDone[t] ? `${O()} is done. Your turn` : V.mine[t] ? "Finish yours" : "Start";
    const row = (t, h, p) => `<button type="button" class="dt-q" data-dt="go,${t}"><span><b>${h}</b><small>${p}</small></span><i>${st(t)} ›</i></button>`;
    const amt = V.money ? usd(V.money.amount) : "$500";
    const inv = V.joined ? "" : `<div class="dt-card"><h3>Bring ${O()} in</h3><p class="s">No sign-up. ${O()} opens it and answers.</p><div class="dt-pair"><a class="dt-btn" href="sms:?&amp;body=${encodeURIComponent(shareTxt())}">Text ${O()}</a>${btn("copy", draft.copied ? "Link copied" : "Copy the link", { line: 1 })}</div>${link("pass", "We're sharing one phone")}</div>`;
    return top(`Hi ${esc(nm(me))}. What are you two deciding?`, `${O()} sees your answers once you're both done. Stephanie sees only what you send her.`) +
      `<div class="dt-in">${note()}${practiceNote}${refi() ? "" : row("home", "Which home?", "Spread 10 points over what matters")}${row("money", `The extra ${amt}`, "Debts, the house, savings or fun")}${inv}${seats.a && seats.b ? `<p class="dt-c">${link("swap", `Switch to ${O()}`)}</p>` : ""}${soloL}${reset}</div>`;
  }
  const waiting = () => { const one = !!seats[other()]; return `<div class="dt-wait">${CK}<h2 id="dtH" tabindex="-1">Nice, ${esc(nm(me))}.</h2><p>${one ? `Now pass the phone to ${O()}.` : `We'll open both as soon as ${O()} is done.`}</p>${note()}${one ? btn("swap", `I'm ${O()}`) : V.joined ? "" : `<a class="dt-btn" href="sms:?&amp;body=${encodeURIComponent(shareTxt())}">Text ${O()} the link</a>${btn("pass", "We're sharing one phone", { line: 1 })}`}${link("undo", "Change my answers")}</div>`; };

  // Which home?
  const chosen = () => (V.homes || []).map((k) => H.find((h) => h.k === k)).filter(Boolean);
  const cheapest = (L) => { const lo = Math.min(...L.map((h) => h.pay)), w = L.filter((h) => h.pay - lo < 10); return w.length === 1 ? w[0].k : ""; };
  const homeAns = () => (V.mine.home = V.mine.home || { p: Object.fromEntries(IK.map((k) => [k, 0])), w: {}, done: false });
  function homePick() {
    if (H.length < 2) return top("Which home?", "Add the homes you're choosing between, then come back here.") + `<div class="dt-in">${note()}${btn("addhomes", H.length ? "Add another home" : "Add two homes")}</div>`;
    const on = draft.homes || (draft.homes = H.slice(0, 2).map((h) => h.k));
    return top("Which homes are you deciding between?", "Pick two or three.") + `<div class="dt-in">${note()}<div class="dt-card dt-pick">${H.map((h) => `<button type="button" data-dt="pick" data-k="${esc(h.k)}" aria-pressed="${on.includes(h.k)}">${h.svg(64)}<span><b>${esc(h.name)}</b><small>${usd(h.pay)}/mo</small></span><i aria-hidden="true">✓</i></button>`).join("")}</div>${V.mine.home || V.otherDone.home ? '<p class="dt-c s">Changing the homes starts this question over for both of you.</p>' : ""}${btn("picked", "Use these", { off: on.length < 2 })}<p class="dt-c">${link("addhomes", "Add a home")}</p></div>`;
  }
  function homeAsk() {
    const L = chosen(), a = homeAns(), l = 10 - sum(a.p), cheap = cheapest(L), lo = Math.min(...L.map((h) => h.pay)), next = Math.min(...L.filter((h) => h.k !== cheap).map((h) => h.pay));
    return top("What matters most to you?", `Spread 10 points. ${O()} won't see them until you're both done.`, `Just for ${esc(nm(me))}`) + `<div class="dt-in">${note()}<div class="dt-card dt-homes" style="grid-template-columns:repeat(${L.length},minmax(0,1fr))">${L.map((h) => `<div>${h.svg(96)}<b>${esc(h.name)}</b><span><em>${usd(h.pay)}</em>/mo</span></div>`).join("")}</div>
      <div class="dt-card">${IK.map((k) => `<div class="dt-row"><div class="dt-it"><span>${IT[k].l}</span><button type="button" class="dt-st" data-dt="p,${k},-1" aria-label="Fewer points: ${IT[k].l}"${a.p[k] ? "" : " disabled"}>−</button><b class="dt-n">${a.p[k]}</b><button type="button" class="dt-st" data-dt="p,${k},1" aria-label="More points: ${IT[k].l}"${l > 0 ? "" : " disabled"}>+</button></div>${!a.p[k] ? "" : k === "pay" ? `<p class="s">${cheap ? `${esc(L.find((h) => h.k === cheap).name)}, by ${usd(next - lo)} a month` : "About the same"}</p>` : `<div class="dt-pk" role="group" aria-label="Which home does better: ${IT[k].l}">${[...L.map((h) => [h.k, h.name]), ["", "Same"]].map(([v, t]) => `<button type="button" data-dt="w,${k}" data-k="${esc(v)}" aria-pressed="${(a.w[k] || "") === v}">${esc(t)}</button>`).join("")}</div>`}</div>`).join("")}</div><p class="dt-c">${link("repick", "Choose different homes")}</p></div>
      <div class="dt-stick">${btn("done", l ? `${l} point${l > 1 ? "s" : ""} left` : "I'm done", { off: l > 0 })}</div>`;
  }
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
      else { h = "Nothing pulls you the other way"; p = `${esc(L[lean.a].name)} does as well or better on everything that got points.`; dear = L[lean.a]; }
    } else if (lean.a >= 0 && lean.b >= 0) { h = t.a === t.b ? `You both care about ${IT[t.a].n}, but see it differently` : `It comes down to ${IT[t.a].n} or ${IT[t.b].n}`; p = gap(L[lean.a], L[lean.b]) + (dear ? " Is what it has worth that to both of you?" : ""); }
    else { const s = [...L].sort((x, y) => y.pay - x.pay); h = "One of you could go either way"; p = gap(s[0], s[s.length - 1]) + " That may be the place to start."; }
    const wish = [...new Set([...IK.filter((k) => A.a.p[k] + A.b.p[k] > 0).sort((x, y) => A.a.p[y] + A.b.p[y] - A.a.p[x] - A.b.p[x]).slice(0, 3), t.a, t.b])].slice(0, 4), sent = V.sent || {};
    return top(head, says) + `<div class="dt-in g2">${note()}
      <div class="dt-card"><h3>${h}</h3><p class="dt-gap">${p}</p>${dear ? (sent.pay ? '<p class="s" role="status">Sent. Stephanie will look at a seller credit, a rate buydown and your down payment.</p>' : `<button type="button" class="dt-btn o" data-dt="send,pay" data-k="${esc(dear.k)}">Ask if ${esc(dear.name)}'s payment can come down</button>`) : ""}</div>
      <div class="dt-card"><h3>Before you decide</h3>${asks(IT[t.a].q, IT[t.b].q)}</div>
      <div class="dt-card"><h3>Where your points landed</h3>${L.map((x, j) => `<div class="dt-sc">${x.svg(68)}<div><b>${esc(x.name)}</b> <span class="s">${usd(x.pay)}/mo</span><div class="dt-tr"><i style="width:${sc.a[j] * 5}%;background:#1B2A3A"></i><i style="width:${sc.b[j] * 5}%;background:#3CC0C1"></i></div><div class="dt-who"><span><i class="dt-dot" style="background:#1B2A3A"></i> ${esc(nm("a"))} ${short1(sc.a[j])}</span><span><i class="dt-dot" style="background:#3CC0C1"></i> ${esc(nm("b"))} ${short1(sc.b[j])}</span></div></div></div>`).join("")}<p class="s">A place to start, not a verdict.</p></div>
      <div class="dt-card"><h3>Or find one with all of it</h3><div class="dt-tags">${wish.map((k) => `<span>${IT[k].l}</span>`).join("")}</div>${sent.list ? '<p class="s" role="status">Your wish list is with Stephanie.</p>' : btn("send,list", "Send our wish list to Stephanie", { line: 1 })}</div>
      ${help}<p class="w">${link("undo", "Change my answers")}</p></div>`;
  }

  // The extra money
  function moneySetup() {
    const s = setup, solo1 = screen === "solo", bad = (d) => { const b = +d.bal, p = +d.pay, r = +d.rate; return b > 0 && p > 0 && p <= b * r / 1200 ? "That payment doesn't cover the interest. Please check it." : ""; };
    return top("What could you put toward it?", solo1 ? "This stays on this phone." : "Set this up once for both of you.") + `<div class="dt-in">${note()}<div class="dt-card"><h3>Extra each month</h3><div class="dt-chips" role="group" aria-label="Extra each month">${[200, 500, 1000].map((v) => `<button type="button" data-dt="amt,${v}" aria-pressed="${+s.amount === v}">${usd(v)}</button>`).join("")}<label class="dt-amt"><span>$</span><input type="text" inputmode="numeric" id="dtAmt" aria-label="Another amount" value="${s.amount}"></label></div></div>
      <div class="dt-card"><h3>Debts you're paying on</h3><p class="s">Rough numbers are fine. Leave out lender names. Skip this if you have none.</p>${s.debts.map((d, i) => `<div class="dt-debt"><select data-dd="${i},kind" aria-label="Kind of debt">${Object.entries(DEBT).map(([k, v]) => `<option value="${k}"${d.kind === k ? " selected" : ""}>${v}</option>`).join("")}</select><button type="button" class="dt-l" data-dt="debt-x,${i}">Remove</button><label>Balance<span class="dt-af"><i>$</i><input type="text" inputmode="numeric" data-dd="${i},bal" value="${esc(d.bal)}"></span></label><label>Rate<span class="dt-af r"><input type="text" inputmode="decimal" data-dd="${i},rate" value="${esc(d.rate)}"><i>%</i></span></label><label>Payment<span class="dt-af"><i>$</i><input type="text" inputmode="numeric" data-dd="${i},pay" value="${esc(d.pay)}"></span></label><p class="dt-bad" data-bad="${i}">${bad(d)}</p></div>`).join("")}${s.debts.length < 5 ? link("debt-add", s.debts.length ? "+ Add another debt" : "+ Add a debt") : ""}</div>
      ${!solo1 && (V.mine.money || V.otherDone.money) ? '<p class="dt-c s">Changing these starts the question over for both of you.</p>' : ""}${btn("setup", solo1 ? "See what it does" : "Next")}</div>`;
  }
  const num = (v) => { const n = parseFloat(String(v).replace(/[^\d.]/g, "")); return Number.isFinite(n) ? n : 0; };
  const newSetup = (M) => ({ amount: M ? M.amount : 500, debts: M ? copy(M.debts) : [{ kind: "card", bal: "", rate: "", pay: "" }] });
  function readSetup() { // the numbers, or a message about what's missing
    const amount = Math.round(Math.min(20000, num(setup.amount)) / 25) * 25; if (amount < 25) { msg = "How much extra could you put in each month? $25 or more."; return null; }
    const D = setup.debts.filter((d) => num(d.bal) || num(d.pay)).map((d) => ({ kind: d.kind, bal: Math.round(num(d.bal)), rate: Math.min(99, num(d.rate)), pay: Math.round(num(d.pay)) }));
    if (D.some((d) => !d.bal || !d.pay)) { msg = "Each debt needs a balance and a monthly payment."; return null; }
    if (D.some((d) => d.pay <= d.bal * d.rate / 1200)) { msg = "One payment doesn't cover its interest. Please check it."; return null; }
    return { amount, debts: D };
  }
  const moneyAns = () => (V.mine.money = V.mine.money || { x: Object.fromEntries(spots(V.money).map((s) => [s.k, 0])), done: false });
  function moneyAsk() {
    const M = V.money, S = spots(M), a = moneyAns(), l = M.amount - sum(a.x);
    return top(`Where should the extra ${usd(M.amount)} go?`, `${O()} won't see this until you're both done.`, `Just for ${esc(nm(me))}`) + `<div class="dt-in">${note()}<div class="dt-card">${bar(S, a.x, M.amount)}<div class="dt-sp">${steppers(S, a.x, M.amount, "me")}</div></div><p class="dt-c">${link("resetup", "Change the amount or debts")}</p></div><div class="dt-stick">${btn("done", l ? `${usd(l)} left to place` : "I'm done", { off: l > 0 })}</div>`;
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
        ${ok ? (sent.plan ? '<p class="s" role="status">Stephanie has your plan.</p>' : btn("send,plan", "Send our plan to Stephanie")) : '<p class="s">It takes both of you. Nobody gets outvoted.</p>'}</div>
      ${same ? "" : `<div class="dt-card"><h3>What's left to talk about</h3><p class="dt-gap">${esc(nm("a"))} would put ${usd((A[ga.k] || 0) - (B[ga.k] || 0))} more ${ga.on}. ${esc(nm("b"))} would put ${usd((B[gb.k] || 0) - (A[gb.k] || 0))} more ${gb.on}.</p>${asks(ga.q, gb.q)}</div>`}
      ${freed(M, Hm, x)}
      ${same ? "" : `<details class="dt-card w"${table ? " open" : ""}><summary>See all three side by side</summary>${P.map((p) => `<div class="dt-rw"><span>${p[0]}</span>${bar(S, p[1], M.amount)}</div>`).join("")}<div class="dt-key">${S.map((s) => `<span><i class="dt-dot" style="background:${s.c}"></i>${s.l}</span>`).join("")}</div><table><thead><tr><td></td>${P.map((p, i) => `<th scope="col"${i === 1 ? ' class="m"' : ""}>${p[0]}</th>`).join("")}</tr></thead><tbody>${M.debts.map((d, i) => row(`${debtName(M, i)} gone`, (z, r) => (r.end["d" + i] ? when(r.end["d" + i]) : "-"))).join("")}${Hm ? row("House done sooner by", (z, r) => short(r.soon)) : ""}${row("Lifetime interest saved", (z, r) => usd100(r.saved))}${row("Saved in 5 years", (z) => usd((z.save || 0) * 60))}${row("To enjoy each month", (z) => usd(z.life || 0))}</tbody></table>${hi && hi.r > (Hm ? Hm.rate : 0) ? `<p class="s">On interest alone, the ${debtName(M, hi.i).toLowerCase()} comes first at ${+(+hi.r).toFixed(3)}%. Enjoying your life counts too.</p>` : ""}</details>`}
      ${help}<p class="w">${link("undo", "Change my answers")}</p></div>`;
  }
  function soloView() {
    const M = solo.money, S = spots(M), x = solo.x, l = M.amount - sum(x), Hm = mortgage(), r = outcome(M, Hm, x, 0);
    return top("Pay it off faster. Still have a life.", `Where should the extra ${usd(M.amount)} a month go?`) + `<div class="dt-in g2">${note()}${warn()}<div class="dt-card" aria-live="polite">${l ? `<h3>${usd(l)} left to place</h3><p class="s">Put it anywhere, even on fun.</p>` : `<span class="s">Less interest over the life of your loans</span><div class="dt-big">${usd100(r.saved)}</div>${results(M, Hm, x, { ...r, saved: 0 })}`}</div><div class="dt-card">${bar(S, x, M.amount)}<div class="dt-sp">${steppers(S, x, M.amount, "solo")}</div>${link("resetup", "Change the amount or debts")}</div>${l ? "" : freed(M, Hm, x).replace('class="dt-card"', 'class="dt-card w"')}${help}<p class="w s">Saved on this phone only. ${link("solo-x", "Start over")}</p></div>`;
  }

  /* ---------- Drawing ---------- */
  let box = null, lastFocus = null;
  function build() {
    if (box) return; box = document.createElement("div"); box.id = "dtg"; box.className = "dt"; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-labelledby", "dtH");
    box.innerHTML = '<div class="dt-box"><div class="dt-nav"><button type="button" class="dt-back" data-dt="hub"><span aria-hidden="true">‹</span> Decide together</button><button type="button" class="dt-x" data-dt="close" aria-label="Close">×</button></div><div id="dtIn"></div></div>';
    document.body.appendChild(box);
    box.addEventListener("click", onClick); box.addEventListener("input", onInput);
    box.addEventListener("toggle", (e) => { if (e.target.tagName === "DETAILS") table = e.target.open; }, true);
    box.addEventListener("keydown", (e) => {
      if (e.key === "Escape") return close();
      if (e.key === "Enter" && e.target.matches("#dtA, #dtB")) return void act("start");
      if (e.key !== "Tab") return; // stay inside while it's open
      const f = [...box.querySelectorAll("button:not([disabled]), a[href], input, select, summary")].filter((x) => x.offsetParent); if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    });
  }
  function body() {
    if (screen === "solo") return setup ? moneySetup() : soloView();
    if (!V || !V.me || screen === "hub") return hub();
    if (screen === "home") { if (picking || chosen().length < 2) return homePick(); return both("home") && V.other.home ? homeTogether() : done("home") ? waiting() : homeAsk(); }
    if (setup || !V.money) { setup = setup || newSetup(V.money); return moneySetup(); }
    return both("money") && V.other.money ? moneyTogether() : done("money") ? waiting() : moneyAsk();
  }
  let shown = "";
  function draw(moved) {
    if (!isOpen) return;
    const a = document.activeElement, was = a && box.contains(a) ? [a.dataset.dt, a.dataset.k, a.dataset.dd, a.id] : null, el = document.getElementById("dtIn"), sc = box.scrollTop;
    el.innerHTML = body() + fine();
    box.querySelector(".dt-back").style.visibility = screen === "hub" ? "hidden" : "";
    const now = [screen, !!setup, me, el.querySelector("#dtH")?.textContent].join("|"), fresh = moved || (now !== shown && !was);
    shown = now;
    if (fresh) { box.scrollTop = 0; const h = el.querySelector("#dtH"); if (h) h.focus({ preventScroll: true }); return; }
    box.scrollTop = sc;
    if (was) { const f = [...el.querySelectorAll("button, input, select")].find((x) => (was[3] && x.id === was[3]) || (was[0] && x.dataset.dt === was[0] && x.dataset.k === was[1]) || (was[2] && x.dataset.dd === was[2])); if (f && !f.disabled) f.focus({ preventScroll: true }); }
  }
  function onInput(e) {
    const t = e.target;
    if (t.id === "dtA") draft.a = t.value; else if (t.id === "dtB") draft.b = t.value;
    else if (t.id === "dtAmt") { setup.amount = num(t.value) || ""; box.querySelectorAll('[data-dt^="amt,"]').forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.dt.split(",")[1] === +setup.amount))); }
    else if (t.dataset.dd) {
      const [i, k] = t.dataset.dd.split(","), d = setup.debts[i]; d[k] = k === "kind" ? t.value : t.value.replace(/[^\d.,]/g, "");
      const p = box.querySelector(`[data-bad="${i}"]`), b = num(d.bal), y = num(d.pay); if (p) p.textContent = b && y && y <= b * num(d.rate) / 1200 ? "That payment doesn't cover the interest. Please check it." : "";
    }
  }
  const onClick = (e) => { const b = e.target.closest("[data-dt]"); if (b && !b.disabled) act(b.dataset.dt, b.dataset.k); };
  const saveSolo = () => store.set("tmc_solo:", solo);
  async function act(cmd, k) {
    const [a, p1, p2, p3] = cmd.split(","); if (busy) return;
    const M = () => (screen === "solo" ? solo.money : V.money);
    if (a !== "copy") draft.copied = false;
    if (a === "close") return close();
    if (a === "hub") { await flush(); screen = "hub"; setup = null; picking = false; msg = ""; if (V && V.me) await send({ action: "load" }, true); return draw(true); }
    if (a === "start") { if (!(draft.a || "").trim() || !(draft.b || "").trim()) { msg = "Add both first names to start."; return draw(); } await send({ action: "start", a: draft.a.trim(), b: draft.b.trim() }); return draw(true); }
    if (a === "join") { await send({ action: "join" }); return draw(true); }
    if (a === "copy") { try { await navigator.clipboard.writeText(shareTxt()); draft.copied = true; } catch (e) { msg = shareUrl(); } return draw(); }
    if (a === "reset") { askReset = true; return draw(); } if (a === "reset-no") { askReset = false; return draw(); }
    if (a === "reset-yes") { askReset = false; clearTimeout(saveT); dirty = null; await send({ action: "reset" }); draft = {}; return draw(true); }
    // One phone for both: this phone holds the second key too, and shows one person at a time
    if (a === "pass" || a === "swap") {
      await flush(); const to = other();
      if (!seats[to]) { const sc = screen; if (!(await send({ action: "join" }))) return draw(); screen = sc; if (!seats[to]) return draw(true); }
      me = to; store.set("tmc_together:", { seats, me }); adjust = false; await send({ action: "load" }); return draw(true);
    }
    if (a === "go") { screen = p1; msg = ""; setup = null; picking = false; adjust = false; if (p1 === "home") await loadHomes(); return draw(true); }
    if (a === "addhomes") { back = { screen }; hide(); tmcCompareHomes.open(true); return; }
    if (a === "pick") { const s = draft.homes, i = s.indexOf(k); if (i >= 0) s.splice(i, 1); else { if (s.length > 2) s.shift(); s.push(k); } return draw(); }
    if (a === "picked") { if (await send({ action: "homes", homes: H.filter((h) => draft.homes.includes(h.k)).map((h) => h.k) })) picking = false; return draw(true); }
    if (a === "repick") { await flush(); draft.homes = [...V.homes]; picking = true; return draw(true); }
    if (a === "p") { const x = homeAns(); x.p[p1] = Math.max(0, x.p[p1] + Math.min(+p2, 10 - sum(x.p))); later({ action: "home", answer: x }); return draw(); }
    if (a === "w") { const x = homeAns(); if (k) x.w[p1] = k; else delete x.w[p1]; later({ action: "home", answer: x }); return draw(); }
    if (a === "m") {
      const x = p1 === "solo" ? solo.x : p1 === "ours" ? V.ours : moneyAns().x;
      x[p2] = Math.max(0, (x[p2] || 0) + Math.min(+p3, M().amount - sum(x)));
      if (p1 === "solo") saveSolo(); else if (p1 === "me") later({ action: "split", answer: V.mine.money });
      else { V.yes = { a: false, b: false }; if (!staffDev()) { clearTimeout(saveT); saveT = setTimeout(saveOurs, 700); oursDirty = true; } else await send({ action: "ours", ours: x, rev: V.rev }); }
      return draw();
    }
    if (a === "done") { const t = screen, ans = copy(V.mine[t]); ans.done = true; clearTimeout(saveT); dirty = null; await send({ action: t === "home" ? "home" : "split", answer: ans }); polls = 0; return draw(true); }
    if (a === "undo") { const t = screen, ans = { ...copy(V.mine[t]), done: false }; await send({ action: t === "home" ? "home" : "split", answer: ans }); adjust = false; return draw(true); }
    if (a === "adjust") { adjust = !adjust; if (!adjust) await saveOurs(); return draw(); }
    if (a === "yes") { await saveOurs(); const mine = me; me = p1; await send({ action: "ok", ours: V.ours, rev: V.rev, on: !(V.yes || {})[p1] }); if (me !== mine && seats[mine]) { me = mine; await send({ action: "load" }, true); } return draw(); }
    if (a === "free") { free = +p1; return draw(); }
    if (a === "send") { await send({ action: "send", kind: p1, home: k }); return draw(); }
    if (a === "solo") { screen = "solo"; msg = ""; solo = store.get("tmc_solo:"); if (!solo || !solo.money) { solo = null; setup = newSetup(V && V.money); } return draw(true); }
    if (a === "solo-x") { solo = null; store.set("tmc_solo:", null); setup = newSetup(); return draw(true); }
    if (a === "resetup") { await flush(); setup = newSetup(M()); return draw(true); }
    if (a === "amt") { setup.amount = +p1; return draw(); }
    if (a === "debt-add") { const used = setup.debts.map((d) => d.kind); setup.debts.push({ kind: Object.keys(DEBT).find((x) => !used.includes(x)) || "other", bal: "", rate: "", pay: "" }); return draw(); }
    if (a === "debt-x") { setup.debts.splice(+p1, 1); return draw(); }
    if (a === "setup") {
      const m = readSetup(); if (!m) return draw(true); msg = "";
      if (screen === "solo") { const same = solo && JSON.stringify(solo.money) === JSON.stringify(m); if (!same) solo = { money: m, x: startSplit(m) }; saveSolo(); setup = null; return draw(true); }
      if (await send({ action: "money", money: m })) setup = null; return draw(true);
    }
  }
  // One person starts from an even split, so there's an answer on screen right away
  function startSplit(m) { const S = spots(m), st = stepOf(m.amount), o = {}, each = Math.floor(m.amount / S.length / st) * st; S.forEach((s) => { o[s.k] = each; }); o[S[0].k] += m.amount - each * S.length; return o; }
  let oursDirty = false;
  async function saveOurs() { clearTimeout(saveT); if (!oursDirty) return true; oursDirty = false; const ok = await send({ action: "ours", ours: V.ours, rev: V.rev }, true); draw(); return ok; }
  async function loadHomes() { try { H = window.tmcHomesList ? await tmcHomesList() : []; } catch (e) { H = []; } }

  let back = null;
  const hide = () => { isOpen = false; clearTimeout(pollT); document.body.classList.remove("dt-open"); };
  async function open() {
    if (!tmcTogetherOk()) return;
    build(); lastFocus = document.activeElement; isOpen = true; document.body.classList.add("dt-open"); polls = 0; msg = "";
    if (!screen) screen = "hub";
    document.getElementById("dtIn").innerHTML = top("Decide together", "Loading…");
    await loadHomes(); await send({ action: "load" }); draw(true); poll();
  }
  async function close() { if (oursDirty) await saveOurs(); flush(); hide(); if (screen !== "hub") { screen = "hub"; setup = null; picking = false; } paintCard(); if (lastFocus && lastFocus.isConnected) lastFocus.focus({ preventScroll: true }); }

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
  window.tmcTogether = { open, start, paint: paintCard, homesClosed() { if (!back) return; const b = back; back = null; screen = b.screen; build(); isOpen = true; document.body.classList.add("dt-open"); loadHomes().then(() => { draft.homes = null; draw(true); poll(); }); } };

  const css = document.createElement("style");
  css.textContent = `
.dt { position: fixed; inset: 0; z-index: 2147483000; background: rgba(27,42,58,.45); display: none; justify-content: center; align-items: flex-start; overflow: auto; -webkit-overflow-scrolling: touch }
body.dt-open { overflow: hidden } body.dt-open .dt { display: flex } body.dt-open .pc-btn, body.dt-open .pc-hint { display: none }
.dt, .dt * { box-sizing: border-box } .dt-box { width: 100%; max-width: 860px; min-height: 100%; background: #F5F0E8; color: #1B2A3A; font: 17px/1.45 "Source Sans 3", system-ui, sans-serif; container-type: inline-size }
@media (min-width: 760px) { .dt { padding: 28px 16px } .dt-box { min-height: 0; border-radius: 20px; overflow: clip } }
.dt p, .dt h2, .dt h3, .dt ul { margin: 0 } .dt h2, .dt h3 { font-family: Lora, Georgia, serif; font-weight: 500; line-height: 1.2; letter-spacing: 0; text-wrap: balance; color: inherit } .dt h2 { font-size: 28px } .dt h2:focus { outline: none } .dt h3 { font-size: 21px; margin-bottom: 8px }
.dt button, .dt input, .dt select { font: inherit; color: inherit } .dt button { cursor: pointer } .dt button:disabled { opacity: .45; cursor: default } .dt :is(button, a, input, select, summary):focus-visible { outline: 3px solid #1f7f80; outline-offset: 2px }
.dt-nav { display: flex; justify-content: space-between; align-items: center; background: #1B2A3A; color: #fff; padding: 6px 8px 0 14px } .dt-nav button { background: none; border: 0; min-height: 44px; min-width: 44px; font-weight: 600; font-size: 16px } .dt-nav :focus-visible { outline-color: #3CC0C1 !important } .dt-x { font-size: 28px !important; line-height: 1 } .dt-back { padding: 0 6px }
.dt-top { background: #1B2A3A; color: #fff; padding: 8px 20px 22px } .dt-top p { color: #DCE3E9; margin-top: 6px } .dt-top .k { color: #C9D3DC; font-size: 15px; margin: 0 0 4px }
.dt-in { padding: 14px; display: grid; gap: 12px; align-items: start } .dt-in > * { min-width: 0 } .dt .s { color: #55606A; font-size: 15px } .dt-c { text-align: center }
.dt-card { background: #fff; border-radius: 18px; padding: 16px; box-shadow: 0 1px 4px rgba(27,42,58,.08) } .dt-warn { background: #FDF3E1; border-radius: 14px; padding: 11px 16px; font-size: 16px } .dt-msg { background: #E6F7F7; border-radius: 14px; padding: 11px 16px; grid-column: 1 / -1 }
.dt-btn { display: flex; align-items: center; justify-content: center; width: 100%; min-height: 48px; border: 1.5px solid #3CC0C1; border-radius: 99px; background: #3CC0C1; color: #1B2A3A !important; font-weight: 700 !important; padding: 8px 16px; line-height: 1.2; text-align: center; text-decoration: none } .dt-btn.o { background: #fff; border-color: #1B2A3A }
.dt-l { border: 0; background: none; color: #1f7f80 !important; font-weight: 700 !important; min-height: 44px; padding: 0 2px; text-align: left }
.dt-names { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px } .dt label { font-weight: 600; font-size: 15px; min-width: 0 } .dt input[type=text], .dt select { display: block; width: 100%; min-height: 46px; margin-top: 4px; border: 1.5px solid #D9D0C1; border-radius: 12px; background: #fff; padding: 8px 12px; font-size: 17px; font-weight: 400 }
.dt-q { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; background: #fff; border: 0; border-radius: 18px; padding: 16px; text-align: left; box-shadow: 0 1px 4px rgba(27,42,58,.08); min-height: 76px } .dt-q b { display: block; font: 500 21px/1.2 Lora, Georgia, serif } .dt-q small { font-size: 15px; color: #55606A } .dt-q i { font-style: normal; font-weight: 700; font-size: 15px; color: #1f7f80; text-align: right; flex: 0 0 auto; max-width: 42% }
.dt-pair { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 12px 0 4px } .dt-ours .dt-pair { margin-bottom: 10px }
.dt-homes { display: grid; gap: 10px; text-align: center } .dt-homes > div { min-width: 0 } .dt-homes svg { max-width: 100% } .dt-homes b { display: block; line-height: 1.2; overflow-wrap: anywhere } .dt-homes em { font: 500 21px Lora, Georgia, serif } .dt-homes span { font-size: 14px }
.dt-row { padding: 9px 0; border-top: 1px solid #E6DED1 } .dt-row:first-child { border: 0; padding-top: 0 } .dt-row:last-child { padding-bottom: 0 }
.dt-it { display: flex; align-items: center; gap: 8px } .dt-it > span { flex: 1; min-width: 0; font-weight: 600; line-height: 1.25 } .dt-it small { display: block; font-size: 15px; font-weight: 400; color: #55606A } .dt-sp { margin-top: 12px } .dt-sp .dt-it { padding: 9px 0; border-top: 1px solid #E6DED1 } .dt-sp .dt-it:first-child { border: 0 }
.dt-st { flex: none; width: 44px; height: 44px; border-radius: 50%; border: 1.5px solid #1B2A3A; background: #fff; font-size: 22px !important; line-height: 1 !important; padding: 0; touch-action: manipulation } .dt-n { flex: none; width: 28px; text-align: center; font: 500 21px Lora, Georgia, serif; font-variant-numeric: tabular-nums } .dt-n.m { width: 62px }
.dt-pk { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px } .dt-pk button { flex: 1 1 28%; border: 1.5px solid #D9D0C1; background: #fff; border-radius: 22px; min-height: 44px; padding: 4px 10px; font-size: 15px; font-weight: 600; line-height: 1.15 } .dt-pk [aria-pressed=true] { background: #E6F7F7; border-color: #1f7f80 }
.dt-pick { display: grid; gap: 8px } .dt-pick button { display: flex; align-items: center; gap: 12px; border: 1.5px solid #E6DED1; border-radius: 14px; background: #fff; padding: 8px 14px; text-align: left } .dt-pick span { flex: 1; min-width: 0 } .dt-pick b { display: block; overflow-wrap: anywhere } .dt-pick small { font-size: 15px; color: #55606A } .dt-pick i { font-style: normal; font-weight: 700; visibility: hidden } .dt-pick [aria-pressed=true] { border-color: #1f7f80; background: #E6F7F7 } .dt-pick [aria-pressed=true] i { visibility: visible }
.dt-stick { position: sticky; bottom: 0; background: #F5F0E8; padding: 10px 14px calc(12px + env(safe-area-inset-bottom, 0px)); border-top: 1px solid #E6DED1; z-index: 1 }
.dt-wait { display: grid; justify-items: center; gap: 14px; text-align: center; padding: 52px 24px 44px } .dt-wait .dt-btn { max-width: 360px } .dt-ck { display: grid; place-items: center; width: 58px; height: 58px; border-radius: 50%; background: #fff }
.dt-split { display: flex; gap: 2px; height: 36px; border-radius: 10px; overflow: hidden } .dt-split i { min-width: 0; display: flex; align-items: center; justify-content: center; font: 600 14px "Source Sans 3", system-ui, sans-serif; overflow: hidden } .dt-dot { display: inline-block; width: 12px; height: 12px; border-radius: 3px; flex: none } .dt-key { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 10px 0; font-size: 15px } .dt-key span { display: flex; align-items: center; gap: 6px }
.dt-res { list-style: none; padding: 0; margin: 4px 0 !important } .dt-res li { padding: 7px 0; border-top: 1px solid #E6DED1 } .dt-res li:first-child { border: 0 } .dt-big { font: 500 44px/1.15 Lora, Georgia, serif }
.dt-yes { display: flex; align-items: center; justify-content: center; border: 1.5px solid #1B2A3A; border-radius: 26px; background: #fff; min-height: 48px; padding: 6px 10px; font-weight: 700 !important; line-height: 1.15; text-align: center } .dt-yes[aria-pressed=true], .dt-yes.on { background: #1B2A3A; color: #fff !important; border-style: solid !important; border-color: #1B2A3A !important } .dt-yes.wait { border: 1.5px dashed #B9B0A1; color: #55606A; font-weight: 600 !important }
.dt-gap { margin: 0 0 14px !important } .dt-ask { display: grid; gap: 10px } .dt-ask p { background: #F5F0E8; border-radius: 14px; padding: 12px 14px; font: 500 19px/1.3 Lora, Georgia, serif } .dt-ask small { display: block; font: 700 15px "Source Sans 3", system-ui, sans-serif; color: #55606A; margin-bottom: 2px }
.dt-sc { display: flex; gap: 12px; align-items: center; margin: 12px 0 } .dt-sc > div { flex: 1; min-width: 0 } .dt-sc > svg { flex: none } .dt-tr { display: flex; gap: 2px; height: 16px; border-radius: 8px; overflow: hidden; background: #EFEAE1; margin: 6px 0 4px } .dt-who { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 12px; font-size: 15px }
.dt-tags { display: flex; flex-wrap: wrap; gap: 8px; margin: 2px 0 14px } .dt-tags span { background: #E6F7F7; border-radius: 99px; padding: 6px 13px; font-weight: 600 }
.dt-chips { display: flex; flex-wrap: wrap; gap: 8px; margin: 10px 0 12px } .dt-chips button { border: 1.5px solid #1B2A3A; background: #fff; border-radius: 99px; min-height: 44px; padding: 6px 14px; font-weight: 600 } .dt-chips [aria-pressed=true] { background: #1B2A3A; color: #fff } .dt-amt { position: relative; width: 104px } .dt-amt span { position: absolute; left: 13px; top: 9px; font-size: 17px; font-weight: 400 } .dt .dt-amt input { margin: 0; min-height: 44px; border-radius: 99px; padding-left: 25px }
.dt-debt { display: grid; grid-template-columns: 1.25fr .8fr 1fr; gap: 8px; padding: 12px 0; border-top: 1px solid #E6DED1 } .dt-debt select { grid-column: 1 / 3; margin: 0 } .dt-debt > .dt-l { justify-self: end } .dt-af { position: relative; display: block } .dt-af i { position: absolute; left: 11px; top: 13px; font-style: normal; font-weight: 400; font-size: 16px; line-height: 1.45; color: #55606A } .dt-af.r i { left: auto; right: 11px } .dt .dt-af input { padding: 8px 8px 8px 24px } .dt .dt-af.r input { padding: 8px 26px 8px 10px } .dt-bad { grid-column: 1 / -1; color: #9A3412; font-size: 15px } .dt-bad:empty { display: none }
.dt details summary { font: 500 20px Lora, Georgia, serif; cursor: pointer; min-height: 32px } .dt-rw { display: grid; grid-template-columns: 74px minmax(0, 1fr); gap: 10px; align-items: center; margin-top: 10px; font-weight: 600; line-height: 1.15 } .dt-rw > span { overflow-wrap: anywhere }
.dt table { width: 100%; min-width: 0; table-layout: fixed; border-collapse: collapse; margin: 10px 0; font-size: 15px; font-variant-numeric: tabular-nums } .dt :is(td, th) { padding: 8px 4px; text-align: right; border-top: 1px solid #E6DED1; vertical-align: top; line-height: 1.2; font-weight: 600; background: none; color: inherit } .dt tbody th { text-align: left; font-weight: 400; padding-left: 0 } .dt thead :is(td, th) { border: 0; min-width: 0; max-width: none; white-space: normal; position: static } .dt tr > :first-child { width: 34% } .dt tbody :is(td, th) { border-bottom: 0 } .dt tbody th { white-space: normal } .dt td { font-size: 14.5px; padding-inline: 2px } .dt :is(td, th).m { background: #E6F7F7 }
.dt-help { display: flex; align-items: center; gap: 14px } .dt-help img { border-radius: 50%; flex: none } .dt-help > div { flex: 1; min-width: 0 } .dt-help h3 { font-size: 19px; margin: 0 } .dt-help .dt-btn { width: auto; flex: none; padding: 8px 18px }
.dt-fine { font-size: 13px; line-height: 1.45; color: #55606A; padding: 6px 20px 24px }
@container (min-width: 680px) { .dt-top { padding: 6px 28px 28px } .dt h2 { font-size: 34px } .dt-in { padding: 20px 22px; gap: 16px } .dt-card { padding: 22px } .g2 { grid-template-columns: 1fr 1fr; align-items: stretch } .g2 .w { grid-column: 1 / -1 } .dt-res { display: grid; grid-template-columns: 1fr 1fr; column-gap: 28px } .dt-res li:nth-child(2) { border: 0 } .dt-in:not(.g2) { max-width: 600px; margin: auto } .dt-stick { padding-inline: calc(50% - 280px) } .dt table { font-size: 16px } }
.next-look > section + section { margin-top: 12px }
@media print { .dt { display: none !important } }`;
  document.head.appendChild(css);
  if (window.tmcClientToken) start();
})();
