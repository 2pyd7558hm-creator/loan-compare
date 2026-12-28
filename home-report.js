/* The home report page (David 2026-12-21). Reads one home through home_report(token), and saves each thing the client tries
   through home_report_save (SQL 032), so it's there next month and Stephanie's list can use it. Numbers: home-report-math.js. */
(function () {
  const sb = supabase.createClient("https://qrtyewmkarwtphcoqlko.supabase.co", "sb_publishable_8lBhstmey8uIbNnJelcbqQ_H8WpOHKT");
  const H = HomeMath, $ = (id) => document.getElementById(id), T = (id, t) => { $(id).textContent = t; };
  const usd = (n) => "$" + Math.round(n).toLocaleString("en-US"), K = (n) => usd(Math.round(n / 1000) * 1000), C = (n) => usd(Math.round(n / 100) * 100);
  const token = location.hash.slice(1), MONTHS = "January February March April May June July August September October November December".split(" ");
  const monthOf = (iso, year) => { const [y, m] = iso.split("-"); return MONTHS[+m - 1] + (year ? " " + y : ""); };
  const span = (n) => { const y = Math.floor(n / 12), m = n % 12; return [y && `${y} year${y > 1 ? "s" : ""}`, m && `${m} month${m > 1 ? "s" : ""}`].filter(Boolean).join(" and "); };
  const ANSWERS = { stay: "Good to know. Enjoy it. We'll keep these light.", project: "Fun. Stephanie will reach out with a few ways to pay for it.", move: "Stephanie will reach out. She won't share your name with an agent unless you ask. Until then, you can try keep or sell with your numbers filled in.", curious: "That's what this is for. Look around any time." };
  // home-report.html#example: a view-only report anyone can open (the closing-day page links to it). Reads and saves nothing.
  const EXAMPLE = token === "example" && { first_name: "Marcus", street: "9 Juniper Ct", sample: true, state: {}, facts: { st: "CO", price: 450000, loan: 405000, rate: 6.375, years: 30, bought: "2025-12-18", first_pay: "2026-02-01", asof: "2027-01-01", mi: "conv", value: 463500, last_value: 462000, low: 440000, high: 487000, sold: [{ st: "Juniper Ct", beds: 3, price: 459000, days: 17 }, { st: "Birch St", beds: 3, price: 471000, days: 14 }] } };
  let F, S, market = 0, X = 0, first = {}, timers = {}, sample = false;

  // Save one thing, once they've stopped moving the slider. fail: put the honest message where they're looking.
  function save(kind, value, wait, msg) {
    if (EXAMPLE) return;
    clearTimeout(timers[kind]);
    timers[kind] = setTimeout(async () => {
      let ok = false;
      try { const { data, error } = await sb.rpc("home_report_save", { p_token: token, p_kind: kind, p_value: String(value) }); ok = !error && data && data.ok; } catch (e) {}
      if (!ok && msg) T(msg, "That didn't save. Please try again, or text Stephanie.");
    }, wait || 0);
  }
  function headline(v) {
    const last = monthOf(`${F.asof.slice(0, 4)}-${String((+F.asof.slice(5, 7) + 10) % 12 + 1).padStart(2, "0")}`), st = F.street_name;
    const paid = v.step > 0 ? `${C(v.step)} off your loan` : "";
    if (v.change == null) return ["Your first home report.", `Here's where ${st} stands today. Each month we'll show you what changed.`];
    if (v.change < -500) return [v.parts && v.yours > v.parts.down ? "Prices dipped. You're still ahead." : "Prices dipped a little this month.", `Since ${last}, your home's value slipped about ${K(-v.change)}.${paid ? ` Your payment still took ${paid}.` : ""}`];
    if (v.change > 500) return [v.parts ? `You own a little more of ${st}.` : `Good news on ${st}.`, `Since ${last}, your home gained about ${K(v.change)}${paid ? ` and your payment took another ${paid}` : ""}.`];
    return [`Steady on ${st}.`, `Prices held still since ${last}.${paid ? ` Your payment took another ${paid}.` : ""}`];
  }
  function chart(v) {
    const box = $("ch"), svg = box.querySelector("svg"); box.hidden = !v.years; if (!v.years) return;
    const n = v.years.length, all = v.years.flatMap((p) => [p.value, p.owe]), lo = Math.min(...all) * .92, hi = Math.max(...all) * 1.02;
    const x = (i) => 8 + i * 400 / (n - 1), y = (a) => 166 - (a - lo) / (hi - lo) * 156, pt = (k) => v.years.map((p, i) => `${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`);
    const e = v.years[n - 1], m = v.years[Math.max(0, n - 2)], clash = Math.abs(y(e.value) - y(e.owe)) < 22 ? 10 : 0;
    svg.setAttribute("aria-label", `Since ${v.years[0].year} the home went from ${K(v.years[0].value)} to ${K(e.value)}, and the loan from ${K(v.years[0].owe)} to ${K(e.owe)}. The space between them is yours.`);
    svg.innerHTML = `<polygon points="${pt("value").join(" ")} ${pt("owe").reverse().join(" ")}" fill="#3CC0C1" opacity=".22"/><polyline points="${pt("value").join(" ")}" fill="none" stroke="#1f7f80" stroke-width="2.5" stroke-linejoin="round"/><polyline points="${pt("owe").join(" ")}" fill="none" stroke="#1B2A3A" stroke-width="2.5"/><line id="cx" y1="6" y2="166" stroke="#55606A" visibility="hidden"/>
<g font-size="14" fill="#1B2A3A" font-weight="600"><text x="414" y="${y(e.value) + 5 - clash}">Value</text><text x="414" y="${y(e.owe) + 5 + clash}">Loan</text>${y(m.owe) - y(m.value) > 30 ? `<text x="${x(n - 2)}" y="${(y(m.value) + y(m.owe)) / 2 + 5}" text-anchor="middle">Yours</text>` : ""}</g><g font-size="13" fill="#55606A"><text x="8" y="186">${v.years[0].year}</text><text x="408" y="186" text-anchor="end">Today</text></g>`;
    chart.at = { years: v.years, x };
  }
  function draw() {
    const v = H.view(F, S, market), hasLoan = !!F.loan, [h, sub] = headline(H.view(F, {}, market));
    T("ad", `${F.first_name} · ${F.street} · ${monthOf(F.asof)}`); T("hd", h); T("sb", sub);
    // Yours
    T("eq", !v.known ? "Let's find out" : v.yours > 0 ? K(v.yours) : "Not yet");
    const since = v.change == null || !v.known ? null : v.change + v.step;
    $("chg").className = "up" + (since != null && since < 0 && !v.moved ? " dn" : "");
    T("chg", !v.known ? "Tell us about what you owe, and we'll show how much of the home is yours." : v.moved ? "Using your numbers" : v.yours <= 0 ? "Today you owe about what it's worth. Each payment moves you forward." : since == null ? "" : since > 0 ? `About ${C(since)} more than last month` : `About ${C(-since)} less than last month${v.parts && v.yours > v.parts.down ? `, and ${K(v.yours - v.parts.down)} more than you started with` : ""}`);
    $("split").hidden = !v.parts || v.yours <= 0;
    if (v.parts) {
      const g = v.parts.grew; $("p1").style.flex = `${Math.max(.01, v.parts.down)} 1 0`; $("p2").style.flex = `${Math.max(.01, v.parts.paid)} 1 0`; $("p3").style.flex = `${Math.max(.01, g)} 1 0`; $("p3").hidden = g <= 0; $("p1").parentNode.hidden = g < 0;
      T("v1", usd(v.parts.down)); T("v2", K(v.parts.paid)); T("l3", g < 0 ? "Prices since you bought" : "Your home grew"); T("v3", (g < 0 ? "−" : "") + K(Math.abs(g)));
    }
    T("balSum", hasLoan ? "Paid extra? Fix what you owe" : "Add what you owe"); if (hasLoan) $("bal").placeholder = Math.round(v.months ? H.owed(F, v.months) : F.loan).toLocaleString("en-US");
    // Value
    T("val", K(v.value)); T("rg", S.adj ? `Your number. Our estimate is ${K(F.value)}` : F.low && F.high ? `Likely between ${K(F.low)} and ${K(F.high)}` : "");
    T("an", S.adj ? `${S.adj > 0 ? "+" : "−"}${Math.abs(S.adj)}%. We'll remember this and move it with the market.` : "This is our estimate. If you've remodeled, move it up."); chart(v);
    // Extra payments
    const x = H.extra(F, S, X); $("cExtra").hidden = !x || v.owe <= 0;
    if (x) {
      const up = H.ahead(F, first);
      T("xh", first.plan ? "Your payoff plan" : first.extra ? "Pick up where you left off" : "Pay it off sooner");
      T("xp", first.plan ? (up > 0 ? `If you've sent ${usd(first.plan)} extra every month since ${monthOf(first.plan_at)}, you're about ${span(up)} ahead.` : `You're set on ${usd(first.plan)} extra a month. We'll show how far ahead it puts you.`) : first.extra ? `Last time you tried ${usd(first.extra)} extra a month.` : "See what a little extra each month does.");
      T("xv", usd(X)); T("yr", X ? `Paid off ${span(x.months)} sooner.` : "Move the slider to see the difference."); T("sv", X ? `About ${K(x.interest)} less interest.` : "");
      const same = S.plan && S.plan === X; $("keep").disabled = !X || same; T("keep", same ? "This is your plan" : S.plan ? "Change my plan to this" : "Make this my plan");
    }
    // Nearby
    const sold = (F.sold || []).slice(0, 3); $("cSold").hidden = !sold.length;
    T("soldP", sold.length === 1 ? "One home like yours sold in the last month." : `${["", "", "Two", "Three"][sold.length]} homes like yours sold in the last month.`);
    $("sold").textContent = ""; sold.forEach((q) => { const d = document.createElement("div"), a = document.createElement("span"), s = document.createElement("span"), b = document.createElement("b"); d.className = "sold"; s.className = "s"; a.append(q.st, document.createElement("br"), s); s.textContent = `${q.beds} bed · sold in ${q.days} days`; b.textContent = usd(q.price); d.append(a, b); $("sold").append(d); });
    // Their rate
    $("cRate").hidden = !v.refi; const pct = `${F.rate}%`;
    if (v.refi === "keep") { T("rh", `Your ${pct} is a keeper`); T("rp", "Refinancing wouldn't save you money right now, so we won't pitch it. If that changes, you'll hear from us."); }
    else if (v.refi === "look") { T("rh", "Your rate may be worth a look"); T("rp", `You're at ${pct}, which is above today's average. Ask Stephanie to check whether a refinance would really save you money after costs.`); }
    else if (v.refi) { T("rh", "We're watching your rate"); T("rp", `At ${pct}, a refinance probably wouldn't pay for itself yet. We'll tell you if that changes.`); }
    // Mortgage insurance while they have it; otherwise room for a project (never in Texas)
    const mi = v.insurance, room = !mi && hasLoan && v.room >= 25000 && F.st !== "TX"; $("cRoom").hidden = !mi && !room;
    if (mi) {
      T("mh", mi === "ask" ? "You may be able to drop mortgage insurance" : "Dropping mortgage insurance");
      T("mp", mi === "ask" ? "You may owe little enough to ask your loan servicer to remove it." : mi === "fha" ? "FHA mortgage insurance often stays for the life of the loan. Stephanie can tell you when a different loan could end it." : `Not yet. You owe about ${Math.round(v.ltv * 100)}% of what the home may be worth. We'll keep an eye on it.`);
      T("ms", mi === "fha" ? "" : "Many conventional loans let you ask after two years, once you owe 75% or less. Your servicer decides, using its own appraisal or inspection.");
    } else if (room) { T("mh", v.refi === "keep" ? "A project, without losing that rate" : "Room for a project"); T("mp", `You may have room to borrow about ${K(v.room)} on a second loan and leave the first one alone.`); T("ms", "That's up to 80% of the home's value, if you qualify."); }
    const m = H.milestone(F, S); $("cNext").hidden = !m;
    if (m) T("np", m.goal ? `Under ${usd(m.goal)} left to pay, around ${monthOf(m.at, true)}. Paying extra gets you there sooner.` : "Under $25,000 to go. Paying it off is in sight.");
    // Whatever cards are left fill the row
    const row = ["cRate", "cRoom", "cNext"].filter((id) => !$(id).hidden); row.forEach((id) => { $(id).className = "card " + ["", "w6", "w3", "w2"][row.length]; });
    ["cExtra", "cSold"].forEach((id, i, a) => { $(id).className = "card " + ($(a[1 - i]).hidden ? "w6" : "w3"); });
    document.querySelectorAll("#chips button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.a === S.answer)));
    if (S.answer) T("ans", EXAMPLE ? "In your own report, Stephanie would see your answer." : ANSWERS[S.answer]); $("kos").hidden = S.answer !== "move";
    const q = new URLSearchParams({ tool: "keep", site: "new", stay: "1", value: Math.round(v.value) }); if (hasLoan) { q.set("balance", Math.round(v.owe)); q.set("currate", F.rate); } if (F.st) q.set("state", F.st);
    $("kos").href = "workspace.html?" + q; $("kos").target = "_blank"; $("kos").rel = "noopener";
    $("often").value = S.often || "monthly"; T("soldBtn", S.sold ? "I still own this home" : "I sold this home");
  }
  function wire() {
    $("adj").value = S.adj || 0; $("x").value = X; if (S.bal) $("bal").value = S.bal.toLocaleString("en-US");
    $("adj").addEventListener("input", (e) => { S.adj = +e.target.value; draw(); save("value", S.adj, 900, "an"); });
    $("x").addEventListener("input", (e) => { X = +e.target.value; T("kp", ""); draw(); save("extra", X, 900, "kp"); });
    $("bal").addEventListener("input", (e) => {
      const n = +e.target.value.replace(/[^0-9.]/g, "") || 0, max = F.loan || 20000000;
      if (n > max) { T("balMsg", F.loan ? `That's more than the ${usd(F.loan)} you borrowed. Please check it.` : "Please check that number."); return; }
      S.bal = Math.round(n); S.bal_at = F.asof; T("balMsg", n ? "Thanks. We'll use your number." : F.loan ? "Back to our estimate." : ""); draw(); save("balance", S.bal, 900, "balMsg");
    });
    $("keep").addEventListener("click", () => { clearTimeout(timers.extra); S.plan = X; T("kp", EXAMPLE ? "In your own report, we'd save this and show how far ahead it puts you." : `Saved. Next month we'll show how far ahead ${usd(X)} has put you. Remember to send the extra to your loan servicer.`); draw(); save("plan", X, 0, "kp"); });
    $("chips").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; S.answer = b.dataset.a; draw(); save("answer", S.answer, 0, "ans"); });
    $("often").addEventListener("change", (e) => { S.often = e.target.value; T("prefMsg", S.often === "stop" ? "Okay. We'll stop. This page still works any time." : "Saved."); save("often", S.often, 0, "prefMsg"); });
    $("soldBtn").addEventListener("click", () => { S.sold = !S.sold; T("prefMsg", S.sold ? "Thanks for telling us. Congratulations, if that's the word." : "Got it."); draw(); save("sold", S.sold ? "yes" : "no", 0, "prefMsg"); });
    document.addEventListener("click", (e) => { const a = e.target.closest("[data-c]"); if (a) save("contact", a.dataset.c); });
    // A real visit: a person scrolled, tapped or typed. Email scanners that only load the page don't count.
    const real = () => { ["pointerdown", "keydown", "wheel", "touchmove"].forEach((t) => removeEventListener(t, real)); save("visit", innerWidth < 800 ? "phone" : "computer"); };
    ["pointerdown", "keydown", "wheel", "touchmove"].forEach((t) => addEventListener(t, real, { passive: true }));
    const svg = $("ch").querySelector("svg"), tip = $("ch").querySelector(".tip");
    const show = (e) => { const at = chart.at; if (!at) return; const b = svg.getBoundingClientRect(), z = 470 / b.width, n = at.years.length, i = Math.max(0, Math.min(n - 1, Math.round(((e.clientX - b.left) * z - 8) / (400 / (n - 1))))), p = at.years[i], l = $("cx");
      l.setAttribute("x1", at.x(i)); l.setAttribute("x2", at.x(i)); l.setAttribute("visibility", "visible"); tip.hidden = false; tip.textContent = `${i < n - 1 ? p.year : "Today"}: ${K(p.value - p.owe)} yours`; const w = tip.offsetWidth / 2; tip.style.left = Math.max(w, Math.min(b.width - w, at.x(i) / z)) + "px"; };
    svg.addEventListener("pointermove", show); svg.addEventListener("pointerdown", show); svg.addEventListener("pointerleave", () => { tip.hidden = true; const l = $("cx"); if (l) l.setAttribute("visibility", "hidden"); });
  }
  async function start() {
    const stop = (h, p) => { if (h) { T("oopsH", h); } if (p) T("oopsP", p); $("oops").hidden = false; };
    if (!EXAMPLE && !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(token)) return stop();
    let r; try { r = EXAMPLE ? { data: EXAMPLE } : await sb.rpc("home_report", { p_token: token }); } catch (e) { r = { error: e }; }
    if (r.error) return stop("We couldn't open your report", "Please refresh the page in a minute. If it still doesn't open, text Stephanie at (303) 931-6776.");
    if (!r.data) return stop();
    try { const j = await (await fetch("rates.json")).json(); market = +j.pmms.y30 || 0; } catch (e) {}
    F = Object.assign({}, r.data.facts, { first_name: r.data.first_name, street: r.data.street, street_name: r.data.street.replace(/^\d+\s+/, "") }); S = r.data.state || {}; sample = !!r.data.sample;
    if (!F.value) return stop("Your report isn't ready yet", "We're checking your home's value. Stephanie will let you know when it's ready.");
    first = Object.assign({}, S); X = S.plan || S.extra || (F.loan ? 200 : 0);
    if (EXAMPLE) { $("prefs").hidden = true; T("ans", "In your own report, one tap tells Stephanie."); $("seen").textContent = "This is an example, and nothing you try is saved."; }
    $("sample").hidden = !sample; draw(); wire(); $("page").hidden = false;
  }
  addEventListener("hashchange", () => location.reload());
  start();
})();
