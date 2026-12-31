/* DRAFT calculators, group 2: giftkids, famloan, inherited. See calcs-draft-base.js. */
// The workspace has no page section for a draft yet, so each draft file adds its own
["giftkids", "famloan", "inherited"].forEach((k) => {
  if (document.getElementById(k + "Sec")) return;
  const s = document.createElement("section"); s.id = k + "Sec"; s.className = "calc-pane"; s.hidden = true;
  const at = document.getElementById("whatIf"); if (at) at.before(s);
});

/* ---------- Help one child now and keep it fair ---------- */
const GIFTKIDS_FORM = 20000, GIFTKIDS_LIFE = 15480000; // 2027: yearly amount per giver per receiver; lifetime per giver

// Years left on average at ages 40 to 100: Social Security's 2023 period life table (used in its 2026 Trustees Report), the men's and women's figures averaged
// (David 2026-12-31: no male or female question). Refresh when a new table comes out: https://www.ssa.gov/oact/STATS/table4c6.html
const LIFE_LEFT = [40.62, 39.71, 38.8, 37.91, 37.0, 36.11, 35.22, 34.33, 33.45, 32.56, 31.68, 30.8, 29.94, 29.07, 28.22, 27.37, 26.53, 25.7, 24.88, 24.06, 23.26, 22.47, 21.68, 20.91, 20.14, 19.39, 18.64, 17.89, 17.16, 16.44, 15.71, 15.01, 14.3, 13.61, 12.93, 12.26, 11.61, 10.96, 10.34, 9.74, 9.16, 8.6, 8.05, 7.53, 7.02, 6.53, 6.07, 5.62, 5.21, 4.82, 4.46, 4.12, 3.8, 3.51, 3.25, 3.0, 2.79, 2.59, 2.42, 2.27, 2.13];
const planAge = (age) => age >= 40 && age <= 100 ? Math.round(+age + LIFE_LEFT[Math.floor(age) - 40]) : null;
const GK_YEARS = 60; // as far ahead as we look

/* The parents' savings and home, year by year (index 0 = today). When savings run out, what they still need comes out of the home's value, so
   nobody is shown inheriting money the parents had to live on. out = the year savings run out, gone = the year the home's value is used up too. */
function giftkidsWalk(start, d) {
  const sav = [Math.max(0, start)], home = [Math.max(0, (+d.value || 0) - (+d.owed || 0))], spend = +d.spend || 0;
  let out = null, gone = null, used = 0;
  for (let y = 1; y <= GK_YEARS; y++) {
    const after = sav[y - 1] * (1 + (+d.growth || 0) / 100) - spend * growBy(d.spendUp, y - 1);
    if (after <= 0 && spend > 0 && out === null) out = y;
    used = used * (1 + (+d.homeUp || 0) / 100) + Math.max(0, -after); sav.push(Math.max(0, after));
    home.push(Math.max(0, (+d.value || 0) * growBy(d.homeUp, y) - owedAt(+d.owed || 0, +d.curRate || 0, +d.yrsLeft || 0, y * 12) - used));
    if (out !== null && gone === null && home[y] <= 0) gone = y;
  }
  return { sav, home, out, gone };
}
function giftkidsAt(d) {
  const gift = +d.gift || 0, assets = +d.assets || 0, newPrice = +d.newPrice || 0, own = +d.own || 0, rate = +d.rate || 0;
  const K = Math.max(1, +d.kids || 2), Y = Math.min(GK_YEARS, Math.max(1, Math.round(+d.years || 20)));
  const withGift = giftkidsWalk(assets - gift, d), without = giftkidsWalk(assets, d), all = giftkidsWalk(assets - gift * K, d);
  const left = (w) => w.sav[Y] + w.home[Y], estate = left(withGift), estate0 = left(without), estateAll = left(all);
  // Only the gift's own growth counts for the child helped: they pay the mortgage for the rest of the home
  const grown = gift * growBy(d.childUp, Y);
  // Split what's left so each other child gets `more` than the child helped. If there isn't enough, the others get all of it
  const split = (more) => { const each = (estate + more) / K, h = each - more, capped = h < 0; return { helped: grown + (capped ? 0 : h), others: capped ? estate / (K - 1) : each, capped }; };
  // Rebalance: everything = the gift with its growth + what the parents leave. t = the helped child's part of everything; null leaves it as it is
  const everything = grown + estate, how = +d.evenHow || 1, t = how === 2 ? 1 / K : how === 3 ? (+d.target || 0) / 100 : null;
  const want = t === null ? estate / K : t * everything - grown, toH = Math.min(estate, Math.max(0, want)), toO = K > 1 ? (estate - toH) / (K - 1) : 0;
  const pick = { how, toH, toO, helped: grown + toH, others: toO, low: want < -0.5, high: want > estate + 0.5, partH: estate > 0 ? toH / estate * 100 : 0, partO: estate > 0 ? toO / estate * 100 : 0, allH: everything > 0 ? (grown + toH) / everything * 100 : 0, allO: everything > 0 ? toO / everything * 100 : 0 };
  const loan0 = Math.max(0, newPrice - own), loan1 = Math.max(0, newPrice - own - gift), limit = GIFTKIDS_FORM * (+d.givers || 1) * (+d.getters || 1);
  return {
    K, Y, withGift, without, all, estate, estate0, grown, share: estate / K, share0: estate0 / K,
    pick, even: split(0), count: split(gift), more: split(grown), now: { ok: gift * K <= assets, each: grown + estateAll / K },
    loan0, loan1, pay0: pmtC(loan0, rate, 30), pay1: pmtC(loan1, rate, 30),
    shortDown: newPrice > 0 && own / newPrice < 0.03, miGone: newPrice > 0 && loan0 / newPrice > 0.8 && loan1 / newPrice <= 0.8,
    limit, overLimit: Math.max(0, gift - limit), enough: gift <= assets
  };
}
// "at 6.5% · APR 6.612%" for a new 30-year purchase loan
const giftkidsApr = (loan, rate) => `${pct(rate)} · APR ${loan > LEND_FEES ? aprTxt(aprFixed(loan, rate, 30, LEND_FEES)) : "–"}`;

draftCalc("giftkids", {
  label: "Help one child now and keep it fair", rateKeys: ["rate"],
  title: () => "Help one child buy a home now, and keep it fair",
  intro: () => "See if your savings can spare a gift, what each child could end up with, and how you could even things out.",
  note: "Gift and fairness: savings grow at the yearly rate shown, minus what you take out. If they run out, what you still need comes out of your home's value. What the children share upon your passing is your savings plus your own home's value, less what you still owe on it. The child you help is credited with the gift and its growth, in the home they buy, a later one or another investment, not the whole home. The gift is never counted as coming back to you. Income taxes, care costs, other debts, selling costs and estate costs are not included. Growth is an estimate, not a promise. " + NOT_ADVISOR,
  blank: () => ({ gift: "", assets: "", spend: "", value: "", owed: "", newPrice: "", own: "", rate: "", kids: 2, spendUp: 3, growth: 6, homeUp: 3, childUp: 3, curRate: 4, yrsLeft: 20, years: 20, evenHow: 1, target: 50, givers: 2, getters: 1 }),
  ask: (d) => askCut(`I used your gift calculator. We may give one child ${usd.format(+d.gift || 0)}${+d.newPrice > 0 ? ` toward a ${usd.format(+d.newPrice)} home` : " toward a home"}. What does the loan need to see for a gift?`),
  mount(sec, d, changed) {
    const pv = (k, label, est) => `<label data-private><span>${label}${est ? ` <button type="button" class="est-btn" data-life="${k}">Estimate</button>` : ""}</span><input type="number" min="18" max="120" step="1" inputmode="numeric" autocomplete="off" data-pv="${k}" placeholder="Optional"></label>`;
    sec.innerHTML = `
      <div class="calc-head"><h2>How far ahead to plan</h2></div>
      <div class="panel fields calc-in">
        <div class="f wide pts-q"><span class="lab">How many years do you want to plan for?${infoBtn("How many years do you want to plan for?")}</span>
          <div class="gk-names gk-ages"><label><span>Years</span><input type="number" min="1" max="60" step="1" data-k="years" value="${esc(d.years)}"></label>
            ${pv("ageA", "Your age today")}${pv("planA", "Plan until age", true)}${pv("ageB", "Second person's age")}${pv("planB", "Plan until age", true)}
            <p class="hint" id="gkAgeHint"></p></div>
          ${helpBox("Type a number of years, or add your ages and we'll count the years for you. With two people, the money has to last until the later of the two, and what's left is shared then. Estimate is the average for men and women from Social Security's 2023 life table, used in its 2026 report. Many people live longer, so think about planning past it. Ages stay on this page. We don't save them or add them to links or messages.")}</div>
      </div>
      <div class="calc-head"><h2>The gift and your savings</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Gift you're thinking about", "gift", d, { pre: "$", step: 5000, help: "Money you'd give your child toward a home, with no repayment expected." })}
        ${numIn("Your savings and investments", "assets", d, { pre: "$", step: 10000, help: "Everything you have saved and invested today, before the gift. Don't include your home. It has its own box below." })}
        ${numIn("What you take out each year", "spend", d, { pre: "$", step: 1000, opt: true, help: "How much you take from savings in a year to live on, after Social Security, pensions and other income. Type 0 if you don't take any." })}
        ${numIn("What your savings earn a year", "growth", d, { suf: "%", step: 0.5, min: -10, help: "We start at 6%. It's an estimate, not a promise. If your money is in something safer, like CDs, try a lower number." })}
        ${numIn("Cost of living increase a year", "spendUp", d, { suf: "%", step: 0.5, help: "We start at 3% a year for the rising cost of living, so you take out a little more each year. Type 0 to keep it the same every year." })}
      </div>
      <div class="calc-head"><h2>Your children</h2></div>
      <div class="panel fields calc-in">
        ${askSeg("How many children do you have?", "kids", d, [1, 2, 3, 4, 5, 6].map((n) => [n, n]), "Pick 1 if you only want to see whether you can afford the gift, and whether to give it now or leave it later.").replace(/<\/div>$/, `<div class="gk-names" data-private>${[0, 1, 2, 3, 4, 5].map((i) => `<label><span></span><input type="text" data-nm="${i}" maxlength="20" autocomplete="off" spellcheck="false" placeholder="First name, optional"></label>`).join("")}<p class="hint">Names stay on this page. We don't save them, and we don't add them to links or messages.</p></div></div>`)}
      </div>
      <div class="calc-head"><h2>Your own home</h2></div>
      <div class="panel fields calc-in">
        ${numIn("What your home is worth", "value", d, { pre: "$", step: 10000, opt: true, help: "Optional. Your best estimate of what your home would sell for today. For many families, it's a big part of what the children share later." })}
        ${numIn("What you owe on it", "owed", d, { pre: "$", step: 5000, opt: true, hint: true, help: "The balance on your mortgage statement, plus any home equity loan or HELOC. Type 0 if your home is paid off." })}
        ${numIn("Yearly growth on your own home", "homeUp", d, { suf: "%", step: 0.5, min: -10, help: "We start at 3%. It's an estimate, not a promise. We use it only for the home you live in." })}
      </div>
      <div class="calc-head"><h2>The home your child is buying</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Price of your child's home", "newPrice", d, { pre: "$", step: 5000, opt: true, help: "Optional. Add the price of the home your child hopes to buy, and we'll show how the gift changes their payment." })}
        ${numIn("Yearly growth on the gift", "childUp", d, { suf: "%", step: 0.5, min: -10, help: "We start at 3%. It's an estimate, not a promise. We use it for what your gift could grow to, in the home your child buys, a later one or another investment." })}
        ${amtIn("Their own down payment money", "own", d, { step: 1000, opt: true, help: "Optional. How much your child can put down without your gift." })}
        ${numIn("Rate on your child's loan", "rate", d, { suf: "%", step: 0.125, help: RATE_HELP })}
      </div>
      <div class="calc-head"><h2>Assumptions you can change</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Rate on your own loan", "curRate", d, { suf: "%", step: 0.125, help: "You only need this if you still owe on your home. It's the rate on the loan you have now, not a rate we're offering." })}
        ${numIn("Years left on your own loan", "yrsLeft", d, { suf: "years", step: 1, help: "You only need this if you still owe on your home. It's how long until your loan is paid off." })}
        ${askSeg("Who is giving?", "givers", d, [[1, "One of us"], [2, "Two of us"]], "For 2027, each person can give up to $20,000 to each person before a gift tax form is usually needed. Two givers can give twice as much.")}
        ${askSeg("Who receives it?", "getters", d, [[1, "Just our child"], [2, "Our child and their partner"]], "The $20,000 yearly amount is for each person who receives a gift. Giving to your child and their partner can double it.")}
      </div>
      ${RATE_ASK("what the gift could do")}
      <div class="results-head"><h2>1. Will our money last after the gift?</h2><div><span class="seg-label" data-yl="Look ahead"></span>${segIn("years", d, [5, 10, 20, 30], "yrs")}</div></div>
      <div class="highlights gk-two" id="gkHl"></div>
      <div class="charts one" id="gkChartBox"><div class="chart"><h3>Your savings over time</h3><p id="gkChartP"></p><div id="gkChart"></div>
        <div class="legend"><span><i style="background:var(--s1)"></i>With the gift</span><span><i style="background:var(--s4)"></i>Without it</span></div></div></div>
      <div class="results-head"><h2 id="gkH2">2. What does each child end up with?</h2><div><span class="seg-label" data-yl="If you live another"></span>${segIn("years", d, [5, 10, 20, 30], "yrs")}</div></div>
      <div class="highlights" id="gkKids"></div>
      <p class="fine" id="gkGone"></p>
      <div class="results-head" id="gkEven"><h2>3. How could we even it out?</h2><div>${segPick("evenHow", d, [[1, "Leave it as it is"], [2, "Even it out"], [3, "Pick a split"]])}</div></div>
      <div id="gkBal">
        <label class="gk-split" data-show="evenHow=3"><span id="gkSplitT"></span><input type="range" min="0" max="100" step="5" data-k="target" value="${esc(d.target)}"></label>
        <div class="highlights" id="gkPick"></div>
        <h3 class="gk-more">Two other ways to do it</h3>
      </div>
      <div class="table-wrap"><table id="gkTable"></table></div>
      <p class="fine" id="gkFair"></p>
      <div class="results-head" id="gkTodayH"><h2>What the gift does today</h2></div>
      <div class="highlights" id="gkToday"></div>
      <details class="good-know"><summary>Good to know</summary><ul>
        <li>If you want the gift counted later, write it into your will or trust. An estate attorney can help.</li>
        <li>Fair doesn't have to mean equal. Many families talk it over with all of their children first, so nobody is surprised later.</li>
        <li>Giving cash is different from giving a house. A gifted house generally keeps your cost basis, while an inherited one generally resets to its value at the date of death. Ask a tax professional.</li>
        <li>The lender will ask for a gift letter: a signed note saying no repayment is expected.</li>
        <li>Think about future health and care costs before you give. They aren't counted here.</li>
        <li>Helping with a loan instead of a gift works differently. See the family loan calculator.</li>
      </ul></details>
      ${EX_BOX}`;
    // First names and ages live only in these boxes: never in the saved numbers, so they can't reach a link, and _plain leaves them out of what the chat and the form read
    const names = Array(6).fill(""), ages = { ageA: 0, planA: 0, ageB: 0, planB: 0 }; let plain = false;
    sec._plain = (fn) => { if (!names.some(Boolean) && !Object.values(ages).some(Boolean)) return fn(); plain = true; compute(); try { return fn(); } finally { plain = false; compute(); } };
    // Plan-until ages set the years: the later of the two people. Only the number of years is kept
    const fromAges = () => { const ys = [["ageA", "planA"], ["ageB", "planB"]].filter(([a, p]) => ages[a] > 0 && ages[p] > ages[a]).map(([a, p]) => ages[p] - ages[a]); if (ys.length) { d.years = Math.min(GK_YEARS, Math.max(...ys)); return true; } return false; };
    const setPv = (k, v) => { ages[k] = +v || 0; const el = sec.querySelector(`[data-pv="${k}"]`); if (el && el !== document.activeElement) el.value = v || ""; };
    const ageHint = (extra) => { const bad = [["ageA", "planA"], ["ageB", "planB"]].some(([a, p]) => ages[a] > 0 && ages[p] > 0 && ages[p] <= ages[a] && String(ages[p]).length >= String(ages[a]).length), two = ages.ageA && ages.planA && ages.ageB && ages.planB;
      sec.querySelector("#gkAgeHint").textContent = extra || (bad ? "The plan-until age needs to be past today's age." : (ages.planA || ages.planB) && fromAges() ? `We're planning ${d.years} years ahead${two ? ", until the later of the two" : ""}. Many people live longer than average, so think about planning past it.` : "Add ages if you'd like us to count the years for you. They stay on this page."); };
    const raw = d, compute = (d = amtsOf("giftkids", raw, sec)) => {
      const kidsN = Math.max(1, +d.kids || 2), nm = names.slice(0, kidsN).map((t) => plain ? "" : esc(t));
      sec.querySelectorAll("[data-nm]").forEach((el, i) => { const l = el.closest("label"); l.hidden = i >= kidsN; l.firstElementChild.textContent = i ? (kidsN === 2 ? "Your other child" : `Other child ${i}`) : kidsN === 1 ? "Your child" : "The child you help now"; });
      const $id = (id) => sec.querySelector("#" + id), hl = $id("gkHl"), tb = $id("gkTable"), fair = $id("gkFair"), kidsBox = $id("gkKids"), gone = $id("gkGone"), bal = $id("gkBal"), pickBox = $id("gkPick"), today = $id("gkToday"), U = usd.format;
      rateGate(sec, true); // only the payment card needs a rate, so nothing else waits for one
      const chat = sec.querySelector(".c-chat"); if (chat && fair.nextElementSibling !== chat) fair.after(chat); // the three questions stay together
      const yNow = Math.round(+raw.years) || 20, yBox = sec.querySelector('input[data-k="years"]'); if (yBox !== document.activeElement) yBox.value = yNow;
      sec.querySelectorAll('[data-seg="years"] button').forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.v === yNow)));
      sec.querySelectorAll("[data-yl]").forEach((e) => e.textContent = [5, 10, 20, 30].includes(yNow) ? e.dataset.yl : `${e.dataset.yl} ${yNow} yrs, or`);
      const eq = (+d.value || 0) - (+d.owed || 0); setHints(sec, { owed: +d.value > 0 ? (eq >= 0 ? `You have about ${U(eq)} in equity.` : "You owe more than it's worth.") : "" });
      const wipe = (box) => { hl.innerHTML = box || ""; bal.hidden = true; tb.innerHTML = pickBox.innerHTML = gone.innerHTML = fair.innerHTML = kidsBox.innerHTML = today.innerHTML = ""; [...sec.querySelectorAll(".results-head")].slice(1).concat($id("gkChartBox")).forEach((e) => e.hidden = true); };
      if (!(+d.gift > 0) || d.assets === "") { wipe(); setExample(sec, []); return; }
      const x = giftkidsAt(d), { K, Y } = x, gift = +d.gift, price = +d.newPrice || 0, rate = +d.rate, ageAt = (n) => plain ? "" : [ages.ageA, ages.ageB].filter((v) => v > 0).map((v) => v + n).join(" and "), age = !!ageAt(0), hasRate = rateIs(d.rate);
      if (!x.enough) {
        wipe(hlBox("Will our money last?", "Not enough for this gift", `The gift is more than your savings. You entered ${U(gift)} to give and ${U(+d.assets || 0)} saved. Try a smaller gift to see the rest.`, "good"));
        setExample(sec, ["The gift can't be more than the savings you entered."]); return;
      }
      sec.querySelectorAll(".results-head").forEach((e) => e.hidden = false); $id("gkChartBox").hidden = false;

      // 1. Will our money last after the gift?
      const yrs = (n) => `${n} year${n === 1 ? "" : "s"}`, lasts = (n) => n === null ? "more than 60 years" : `about ${yrs(n)}`, spends = +d.spend > 0, a = x.withGift, b = x.without, when = age ? `, when you're ${ageAt(Y)}` : "";
      const after = !a.out ? "" : a.gone ? ` After that, you may need to use your own home's value, which could be used up about ${yrs(a.gone)} from now.` : +d.value > 0 ? " After that, you may need to use your own home's value." : " After that, you'd need another source of money.";
      // Ways to use the home's value, only once savings would run out and there's a home to use. Each page is on our own website
      const page = (path, t) => `<a href="https://www.thatmortgagecouple.com/${path}/" target="_blank" rel="noopener">${t}</a>`;
      const useHome = a.out && a.home[a.out] > 0 ? `<br>Ways people do that: ${page("heloc-loans", "HELOC")}, ${page("blog/heloc-vs-cash-out-refinance", "cash-out refinance")} or ${page("reverse-mortgages", "reverse mortgage")}. You'd need to qualify, and each has its own costs.` : "";
      hl.innerHTML = (spends
        ? hlBox("If you give the gift, your savings would last", a.out === null ? "More than 60 years" : `About ${yrs(a.out)}`, `${age && a.out ? `That's until you're about ${ageAt(a.out)}. ` : ""}Without the gift, ${b.out === a.out ? "it's the same" : `they'd last ${lasts(b.out)}${age && b.out ? `, until you're about ${ageAt(b.out)}` : ""}`}.${after && "<br>" + after.trim()}${useHome}`, "good",
          `Each year your savings grow ${pct(+d.growth || 0, 2)} and you take out ${U(+d.spend)}, rising ${pct(+d.spendUp || 0, 2)} a year. Health and care costs aren't counted. We look ahead up to 60 years. With two people, we keep what you take out the same the whole time.`)
        : hlBox("Your savings after the gift", U(a.sav[0]), "That's what you'd have left today. Add what you take out each year to see how long it lasts.", "good")) +
        hlBox("Your savings right after the gift", U(a.sav[0]), `${parts([["Before the gift", +d.assets || 0], ["The gift", -gift]])}`) +
        hlBox(`What you'd have in ${yrs(Y)}`, about(x.estate), `${parts([["Your savings", a.sav[Y], `earning ${pct(+d.growth || 0, 2)} a year`], ["Equity in your home", a.home[Y], `growing ${pct(+d.homeUp || 0, 2)} a year`]])}Without the gift, it would be about ${about(x.estate0)}.`);
      const far = Math.max(Y, Math.min(45, a.out || 40), Math.min(45, b.out || 40)), span = Math.min(GK_YEARS, far <= 28 ? 30 : far <= 40 ? 40 : Math.ceil(far / 10) * 10), monthlyPts = (v) => Array.from({ length: span * 12 + 1 }, (_, m) => { const y = Math.floor(m / 12), f = m % 12 / 12; return f ? v[y] + (v[y + 1] - v[y]) * f : v[y]; }); // months
      $id("gkChartP").textContent = `This is your savings only, earning ${pct(+d.growth || 0, 2)} a year.${spends ? ` You take out ${U(+d.spend)} the first year, ${+d.spendUp ? `then ${pct(+d.spendUp, 2)} more each year for the cost of living` : "and the same every year after"}.` : ""} Your own home isn't counted here. The dotted line is ${yrs(Y)} from now${when}.`;
      lineChart($id("gkChart"), [{ color: "--s4", values: monthlyPts(b.sav) }, { color: "--s1", values: monthlyPts(a.sav) }], Y * 12, span * 12);

      // 2. What does each child end up with?
      const solo = K === 1, one = K === 2, H = nm[0], helpT = H || "The child you help", helpS = H || "the child you help";
      // With several other children, use their names only when all of them are filled in
      const rest = nm.slice(1), list = !one && rest.length && rest.every(Boolean) ? rest.slice(0, -1).join(", ") + " and " + rest[rest.length - 1] : "";
      const otherT = one ? rest[0] || "Your other child" : list ? `${list}, each` : `Each of your other ${K - 1} children`, otherS = one ? rest[0] || "your other child" : list ? `${list}, each` : "each of your other children";
      const gets = one ? `${otherT} gets` : `${list || "The others"} each get`, none = x.estate < 1, lost = x.share0 - x.share, gained = x.grown + x.share - x.share0;
      $id("gkH2").textContent = solo ? "2. Give it now or leave it later?" : "2. What does each child end up with?";
      [$id("gkEven"), tb.closest(".table-wrap"), fair, bal].forEach((e) => e.hidden = solo);
      const part = ["", "All", "Half", "One third", "One fourth", "One fifth", "One sixth"][K], shares = [[`${part} of your savings`, a.sav[Y] / K, "upon your passing"]].concat(+d.value > 0 ? [[`${part} of your own home`, a.home[Y] / K, `upon your passing${+d.owed > 0 ? ", less what you owe" : ""}`]] : []); // the parents' own home, never the one the child bought
      // One child: nothing to even out, so the choice is timing. later = what the gift would have become if it stayed with the parents
      const later = x.estate0 - x.estate, kept = (a.out === null || a.out > Y) && (b.out === null || b.out > Y), saves = hasRate && x.loan1 > 0 && !x.shortDown && x.pay0 > x.pay1;
      const up = +d.childUp || 0, grows = `We assume ${H ? `${H}'s` : "this"} gift ${up < 0 ? `loses ${pct(-up, 2)} a year` : up ? `keeps growing ${pct(up, 2)} a year` : "keeps its value"} for ${yrs(Y)}, in this home, a later one or another investment.`;
      if (solo) kidsBox.innerHTML =
        hlBox("If you give it now", about(x.grown), parts([["The gift", gift, "today"], [x.grown >= gift ? "Its growth" : "Its loss", x.grown - gift, `${pct(+d.childUp || 0, 2)} a year`]]) + grows + (saves ? `<br>${H || "Your child"} would also pay ${U(x.pay0 - x.pay1)}/mo less on the loan, which isn't counted here.` : ""), "",
          "We count only the gift and its own growth, not the whole home they buy, because your child pays the mortgage for the rest.") +
        hlBox("If you leave it later", about(later), kept ? `${parts([["The gift", gift, "kept in your savings"], [later >= gift ? "Its growth" : "Its loss", later - gift, `in your savings, ${pct(+d.growth || 0, 2)} a year`]])}That's if you don't end up needing it.` : `You'd have used your savings by then, so this is what giving it now would take from what you leave ${H || "your child"}.`) +
        hlBox("The difference", Math.abs(later - x.grown) < 50 ? "About the same" : `About ${about(Math.abs(later - x.grown))}`, `${Math.abs(later - x.grown) < 50 ? "" : `${later > x.grown ? "Leaving it later" : "Giving it now"} comes out higher in ${yrs(Y)}, on the yearly rates you entered. `}The bigger number isn't automatically the better choice.`);
      else kidsBox.innerHTML =
        hlBox(H ? `${H}, with help now` : "The child you help now", about(x.even.helped), parts([["The gift", gift, "today"], [x.grown >= gift ? "Its growth" : "Its loss", x.grown - gift, `${pct(+d.childUp || 0, 2)} a year`], ...shares]) + grows, "",
          "We count only the gift and its own growth, not the whole home they buy, because your child pays the mortgage for the rest.") +
        hlBox(otherT, about(x.even.others), `${parts([["The gift", 0], ...shares])}${none ? "<b>Nothing would be left to share on these numbers.</b>" : a.sav[Y] < 1 ? "<b>Your savings would be gone.</b> All that's left to share is your own home, if you still own it." : `That's about ${about(x.grown)} less than ${helpS}.`}`) +
        hlBox(`What ${one ? `${otherS} gives` : `${list || "the others"} each give`} up`, lost < 1 ? "Nothing" : `About ${about(lost)}`, `Without the gift, each child would get about ${about(x.share0)}. With it, ${helpS} comes out about ${about(Math.abs(gained))} ${gained >= 0 ? "ahead" : "behind"}.`, "",
          `The ${U(gift)} would have stayed in your savings, and all ${K} children would have shared what was left of it. So ${one ? `${otherS} gives` : `${list || "the others"} each give`} up only their own share of it, not all of it.`);

      gone.innerHTML = solo ? `<b>Why this is hard:</b> help now may be what gets ${H || "your child"} into a home, while keeping it means it's there if you need it. Once you give it, it doesn't come back to you.` : `<b>Why this is hard:</b> the gift doesn't come back to you or ${one ? otherS : "your other children"}. ${helpT} may sell that home, buy another or own it with a partner, so only what you still have can even things out.`;

      // 3. How could we even it out?
      const gap = (h, o) => Math.abs(h - o) < 50 ? "Even" : `${about(Math.abs(h - o))} ${h > o ? `more for ${helpS}` : `more for ${otherS}`}`;
      const row = (name, how, h, o) => `<tr><td><b>${name}</b><br><span class="est">${how}</span></td><td>${about(h)}</td><td>${about(o)}</td><td>${gap(h, o)}</td></tr>`;
      const q = x.pick, dg = one ? 0 : 1, P = (v) => pct(Math.round(v * 10 ** dg) / 10 ** dg, dg), othersEach = one ? otherS : list ? `${list} each` : "each of the others", tgt = q.how === 2 ? 100 / K : +d.target || 0;
      $id("gkSplitT").innerHTML = `Everything, gift included: <b>${helpT} ${P(tgt)}, ${one ? otherS : othersEach} ${P((100 - tgt) / (K - 1))}</b>`;
      const notAll = q.low ? `<b>The gift and its growth are already more than that share.</b> This is as close as you can get, with all of what you leave going to ${one ? otherS : "the others"}. ` : q.high ? `<b>What you leave isn't enough to reach that share.</b> This is as close as you can get. ` : "";
      pickBox.innerHTML = solo ? "" : none ? hlBox("Dividing what you leave", "Nothing left to divide", `On these numbers there'd be nothing to leave, so it can't be evened out later.`) :
        hlBox(`${helpT} ends up with`, about(q.helped), parts([["The gift and its growth", x.grown], ["From what you leave", q.toH, `${P(q.partH)} of it`]])) +
        hlBox(one ? `${otherT} ends up with` : `${otherT}${list ? "," : ""} ends up with`.replace("each, ends", "each, end"), about(q.others), parts([["The gift", 0], ["From what you leave", q.toO, `${P(q.partO)} of it${one ? "" : " each"}`]])) +
        hlBox("How to divide what you leave", `${P(q.partH)} and ${P(q.partO)}${one ? "" : " each"}`, `${notAll}Upon your passing, ${helpS} gets ${P(q.partH)} of your savings and home, and ${othersEach} ${one ? "gets" : list ? "get" : "gets"} ${P(q.partO)}. Counting the gift, that's ${P(q.allH)} and ${P(q.allO)}${one ? "" : " each"} of everything.${q.how === 1 ? "" : " A split like this has to be set up in your will or trust. An attorney can help."}`);
      const short = " There wouldn't be enough to do all of it.";
      tb.innerHTML = `<thead><tr><th>Other ways</th><th>${helpT}</th><th>${otherT}</th><th>The difference</th></tr></thead><tbody>
        ${row("Count the gift as part of their share", `${gets} ${U(gift)} more of your savings and home, the same as the gift.${x.count.capped ? short : ""}`, x.count.helped, x.count.others)}
        ${x.now.ok ? row(`Give ${one ? "both" : `all ${K}`} the same now`, `That's ${U(gift * K)} today.${spends ? ` Your savings would last ${lasts(x.all.out)}.` : ""} We assume each child puts it into a home they buy.`, x.now.each, x.now.each)
          : `<tr><td><b>Give ${one ? "both" : `all ${K}`} the same now</b><br><span class="est">That's ${U(gift * K)} today, more than your savings.</span></td><td>–</td><td>–</td><td>Not possible on these numbers</td></tr>`}</tbody>`;
      fair.innerHTML = `These totals assume you live another ${yrs(Y)}${age ? `, to about ${ageAt(Y)}` : ""}. They count the gift, its growth, and your savings and home upon your passing. None of these is the only right answer. Some families want it even, and some help the child who needs it most.`;

      // What the gift does today: these don't change with the years above
      const withTxt = x.loan1 > 0 ? parts([["With the gift", x.pay1, giftkidsApr(x.loan1, rate)], ["Without it", x.pay0, x.loan0 > 0 ? giftkidsApr(x.loan0, rate) : ""]]) : "", miTxt = x.miGone && x.loan1 > 0 ? "It also gets them to 20% down, so mortgage insurance isn't usually needed." : "";
      const extra = price > 0 && gift > price - (+d.own || 0) ? " The gift is more than they need for this home." : "";
      const child = !price ? hlBox(H ? `${H}'s payment` : "Your child's payment", "Add the home's price", "Type the price and a rate to see what the gift does for your child's payment.")
        : x.loan0 <= 0 ? hlBox(H ? `${H}'s payment` : "Your child's payment", "No loan needed", "They could already pay cash. Their own money covers the price on these numbers.")
        : !hasRate ? hlBox(H ? `${H}'s payment` : "Your child's payment", "Add a rate", "Type a rate for your child's loan, or tap Estimate beside that box.")
        : x.shortDown ? hlBox("What it could give them", "A down payment", `The gift could be what gets them in. Without it they may not have enough down, though some loans need little or nothing down. ${x.loan1 > 0 ? `With the gift, they'd pay ${U(x.pay1)}/mo at ${giftkidsApr(x.loan1, rate)}.` : "With the gift, they wouldn't need a loan."} ${miTxt}${extra}`)
        : hlBox(H ? `${H}'s payment` : "Your child's payment", x.loan1 > 0 ? `${U(x.pay0 - x.pay1)}/mo lower` : "No loan needed", `${withTxt || "The gift and their own money cover the price."}${miTxt}${extra}`, "",
          "Principal and interest on a 30-year fixed loan. Property taxes, homeowners insurance and any mortgage insurance are extra. Whether they can get the loan depends on their credit, income and the property.");
      const life = GIFTKIDS_LIFE * (+d.givers || 1);
      today.innerHTML = child + (!x.overLimit ? hlBox("Gift tax form", "Likely none", `The gift is within the ${U(x.limit)} that can be given this way in 2027. Ask a tax professional.`)
        : x.overLimit > life ? hlBox("Gift tax", "Ask a tax professional", `This is past the lifetime amount of ${U(life)}, so tax may be owed.`)
        : hlBox("Gift tax form", "Likely just a form", `The gift is ${U(x.overLimit)} over the ${U(x.limit)} yearly amount for 2027. That usually means filing Form 709. Tax is generally not owed until gifts pass ${U(GIFTKIDS_LIFE)} per giver in a lifetime. Ask a tax professional.`));
      // "Send to my child": plain numbers only, never names or ages
      { const est = d.est && d.est.rate ? 1 : 0, own = +d.own || 0, loan = (L, p, dn) => price > 0 && hasRate && L > LEND_FEES ? [p, rate, aprFixed(L, rate, 30, LEND_FEES), L, dn / price * 100, est] : null;
        sec._out = { gift: [gift], price: price > 0 ? [price] : null, with: loan(x.loan1, x.pay1, own + gift), without: x.shortDown ? null : loan(x.loan0, x.pay0, own), savings: [+d.assets || 0], home: +d.value > 0 ? [+d.value] : null, ends: [x.pick.helped, solo ? 0 : x.pick.others, Y, K] }; }
      setExample(sec, estLines(d, [
        price > 0 && hasRate && x.loan0 > 0 ? `Your child's loan: 30-year fixed at the ${pct(rate)} rate you entered. Without the gift ${U(x.loan0)}, with it ${U(x.loan1)}. APR counts ${U(LEND_FEES)} in lender fees. Taxes, insurance and mortgage insurance are extra.` : "Your child's loan isn't shown yet.",
        `Savings grow ${pct(+d.growth || 0, 2)} a year. You take out ${U(+d.spend || 0)} the first year, rising ${pct(+d.spendUp || 0, 2)} a year. If savings run out, the rest comes out of your home's value.`,
        `The gift changes ${pct(+d.childUp || 0, 2)} a year, and your own home ${pct(+d.homeUp || 0, 2)} a year. ${+d.value > 0 ? `Your home is worth ${U(+d.value)} today${+d.owed > 0 ? `, and you owe ${U(+d.owed)} at ${pct(+d.curRate || 0)} with ${yrs(+d.yrsLeft || 0)} left` : ""}.` : "Your own home isn't counted."} Growth is an estimate, not a promise.`,
        "Selling costs, income and estate taxes, other debts, care costs and the cost of settling an estate are not included."
      ]));
    };
    sec.addEventListener("input", (e) => {
      const k = e.target.dataset.pv;
      if (k) { setPv(k, e.target.value); fromAges(); ageHint(); compute(); changed(); }
      else if (e.target.dataset.k === "years") { setPv("planA", 0); setPv("planB", 0); ageHint(); } // their own number of years wins
    });
    sec.addEventListener("click", (e) => {
      const b = e.target.closest("[data-life]");
      if (b) { e.preventDefault(); const k = b.dataset.life, a = ages[k === "planA" ? "ageA" : "ageB"], v = planAge(a); if (!v) return ageHint(a ? "The estimate works for ages 40 to 100." : "Add an age first, then tap Estimate."); setPv(k, v); fromAges(); ageHint(); compute(); changed(); }
      else if (e.target.closest('[data-seg="years"] button')) { setPv("planA", 0); setPv("planB", 0); ageHint(); }
    });
    sec.addEventListener("input", (e) => { const i = e.target.dataset.nm; if (i === undefined) return; names[+i] = e.target.value.trim(); compute(); });
    wireCalc(sec, d, compute, changed);
    wireEstimates(sec, d, EST_KIND.giftkids); ageHint();
  }
}, {
  answer: "#gkHl", main: ["years", "gift", "assets", "growth", "spend", "spendUp", "kids", "value", "owed", "homeUp", "newPrice", "childUp", "own", "rate"], empty: ["gift", "assets", "spend", "value", "owed", "newPrice", "own"], req: ["gift", "assets"],
  ph: { gift: "What you'd give", assets: "Before the gift", spend: "Beyond your income", value: "Your best estimate", owed: "0 if paid off", newPrice: "Optional", own: "Optional" },
  groups: { years: "How far ahead to plan", gift: "The gift and your savings", kids: "Your children", value: "Your own home", newPrice: "The home your child is buying" },
  chips: (d) => [
    ["How does a gift letter work?", `We may give our child ${usd.format(+d.gift || 0)} for a down payment. What does the lender need for a gift letter?`],
    ["Gift or family loan?", "What is the difference for a mortgage between giving our child down payment money and lending it to them?"],
    ["What could they qualify for?", +d.newPrice > 0 ? `Our child is looking at a ${usd.format(+d.newPrice)} home. What would they need to get pre-approved?` : "What would our child need to get pre-approved for a home?"]
  ]
}, () => "conv30");

/* ---------- Lending family money from your home equity ---------- */
const famloanMin = (years) => years <= 3 ? 4.62 : years <= 9 ? 4.8 : 5.23; // IRS minimum rates, January 2027, monthly payments

// Their loan from you at f%, your HELOC at h%. end > 0: still owed on the HELOC after they've paid you back; < 0: you're ahead
function famloanRun(d, f, h) {
  const amount = +d.amount || 0, years = +d.years || 15, P = pmtC(amount, f, years), bracket = (+d.bracket || 0) / 100;
  let fam = amount, line = amount + (+d.setup || 0);
  for (let m = 0; m < years * 12; m++) {
    const fi = fam * f / 1200, li = line * h / 1200, tax = (fi - (+d.deduct ? Math.max(li, 0) : 0)) * bracket;
    fam += fi - P; line += li - P + tax;
  }
  return { rate: f, P, end: line };
}
// The rate that leaves nothing owed and nothing extra (null if even 25% doesn't get there)
function famloanEven(d, h) {
  if (famloanRun(d, 0, h).end <= 0) return 0;
  if (famloanRun(d, 25, h).end > 0) return null;
  let lo = 0, hi = 25;
  for (let k = 0; k < 50; k++) { const mid = (lo + hi) / 2; if (famloanRun(d, mid, h).end > 0) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
function famloanAt(d) {
  const years = +d.years || 15, h = +d.helocRate || 0, usedHeloc = d.famRate === "" || d.famRate === null || d.famRate === undefined;
  const rate = usedHeloc ? h : +d.famRate || 0, min = famloanMin(years), rise = +d.rise || 0;
  const yours = famloanRun(d, rate, h), even = famloanEven(d, h);
  return {
    min, rate, usedHeloc, P: yours.P, end: yours.end, even, riseEnd: famloanRun(d, rate, h + rise).end,
    atMin: famloanRun(d, min, h), atHeloc: famloanRun(d, h, h), atEven: even === null ? null : famloanRun(d, even, h),
    low: rate < min && (+d.amount || 0) > 10000
  };
}
const famloanClose = (v, amount) => Math.abs(v) < Math.max(500, amount * 0.005);
const famloanEndTxt = (v) => Math.abs(v) < 50 ? "About even" : v > 0 ? `Still owe ${about(v)}` : `${about(-v)} ahead`;

draftCalc("famloan", {
  label: "Lending family money from your home equity", rateKeys: ["helocRate"],
  title: () => "Lending family money from your home equity",
  intro: () => "If you borrow on a home equity line (HELOC) to lend to family, see what rate would cover your cost and where you'd end up at the rate you have in mind.",
  note: "Family loan: their payments go to your HELOC each month, and the tax on the interest you collect is added back to it. If they pay more than you need, the extra is treated as earning the HELOC rate. The HELOC rate is held flat except in the what-if. Assumes every payment arrives on time. " + NOT_ADVISOR,
  blank: () => ({ amount: "", helocRate: "", famRate: "", years: 15, bracket: 22, deduct: 0, setup: 0, rise: 2 }),
  ask: (d) => askCut(`I'm thinking of using a home equity line to lend ${usd.format(+d.amount || 0)} to family over ${+d.years || 15} years. What should I know about the HELOC?`),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>The loan to your family</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Amount you'd lend", "amount", d, { pre: "$", step: 5000, help: "What you'd borrow on your home equity line and pass along." })}
        ${askSeg("Paid back over how many years?", "years", d, [3, 5, 9, 10, 15, 20, 30].map((v) => [v, v + ""]), "How long they'd have to pay you back, with equal monthly payments.")}
        ${numIn("Your HELOC rate", "helocRate", d, { suf: "%", step: 0.125, help: "The rate on your home equity line. It's variable, so it can change. An estimate or an estimate is fine." })}
        ${numIn("What you'd charge", "famRate", d, { suf: "%", step: 0.125, opt: true, help: "The yearly rate your family member would pay you. Leave it blank to use your HELOC rate." })}
      </div>
      <div class="calc-head"><h2>Taxes, costs and what-ifs</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Your tax rate on interest you collect", "bracket", d, { suf: "%", step: 1, help: "Federal plus state. Interest you're paid is generally taxable income. We start at 22%. Ask a tax professional." })}
        ${askSeg("Can you deduct the HELOC interest?", "deduct", d, [[0, "No / not sure"], [1, "Yes"]], "Often you can't when the money goes to someone else. Ask a tax professional before choosing Yes.")}
        ${numIn("HELOC set-up costs you'd pay", "setup", d, { pre: "$", step: 100, help: "If you'd open a new line, roughly 1.5% of it plus $1,700. Use 0 if you already have one with no new costs." })}
        ${askSeg("What if your HELOC rate went up by", "rise", d, [[1, "1 point"], [2, "2 points"], [3, "3 points"]], "Their rate stays fixed, but yours can move. This isn't a forecast.")}
      </div>
      ${RATE_ASK("what to charge")}
      <div class="results-head"><h2>What to charge</h2></div>
      <div class="highlights" id="flHl"></div>
      <div class="results-head"><h2>At different rates</h2></div>
      <div class="table-wrap"><table id="flTable"></table></div>
      <details class="good-know"><summary>Good to know</summary><ul>
        <li><b>A loan can't be called a gift.</b> If the money is for a down payment, a gift letter says no repayment is expected. So the lender has to know about a family loan, and its payment counts when they qualify. Many loans don't accept borrowed money for the down payment unless it's secured, such as by the home. FHA allows a family loan like that, with its own rules. Ask us before you sign anything.</li>
        <li><b>Your home backs the HELOC.</b> If they stop paying you, you still owe the money, and your home is at risk if you can't pay it.</li>
        <li>Your HELOC rate is variable. Theirs stays fixed, unless your note says otherwise.</li>
        <li>Put it in a written note and have an attorney look at it.</li>
        <li>Ask a tax professional about your HELOC interest. It's generally deductible only when the money is used to buy, build or greatly improve the home that secures it, and other rules apply to money you lend out.</li>
        <li>Many lenders require a first draw on a HELOC.</li>
      </ul></details>
      ${EX_BOX}`;
    const compute = () => {
      const hl = sec.querySelector("#flHl"), tb = sec.querySelector("#flTable"), has = rateIs(d.helocRate);
      rateGate(sec, has);
      const amount = +d.amount || 0;
      if (!has || !(amount > 0)) { hl.innerHTML = tb.innerHTML = ""; setExample(sec, []); return; }
      const box = sec.querySelector('input[data-k="famRate"]'), x = famloanAt(box && box.value === "" ? { ...d, famRate: "" } : d);
      const h = +d.helocRate, years = +d.years, rise = +d.rise, rt = pct(x.rate, 3);
      const at = x.usedHeloc ? `At your HELOC rate of ${rt} (you left your rate blank)` : `At ${rt}`;
      const say = famloanClose(x.end, amount) ? `${at}, it comes out close to even.` : x.end > 0 ? `${at}, you'd still owe about ${about(x.end)} on the HELOC after they've paid you back.` : `${at}, you'd come out about ${about(-x.end)} ahead.`;
      const irs = x.low ? `Your ${rt} is under it. Charging less can be treated as a gift. Ask a tax professional.`
        : amount <= 10000 ? "Loans of $10,000 or less between two people are generally exempt, unless the money buys investments."
        : `Your ${rt} is at or above it.`;
      const up = famloanClose(x.riseEnd, amount) ? "Close to even" : famloanEndTxt(x.riseEnd);
      hl.innerHTML =
        hlBox("To break even", x.even === null ? "More than 25%" : `Charge about ${pct(x.even, 2)}`, say + (x.even > h && +d.bracket > 0 && !+d.deduct ? ` It's more than your ${pct(h, 3)} HELOC rate because the interest they pay you is usually taxed.` : ""), "good",
          "Break-even is the rate where their payments pay off your HELOC, interest, set-up costs and the tax on what you collect, with nothing left over. Your HELOC rate is held flat.") +
        hlBox("Their payment to you", `${usd.format(x.P)}/mo`, `They'd pay that for ${years} years at ${rt}. Your HELOC: ${pct(h, 3)} variable · APR ${pct(h, 3)}`) +
        hlBox("IRS minimum for a loan this long", pct(x.min, 2), `That's for loans made in January 2027. It changes monthly. ${irs}`) +
        hlBox(`If your HELOC goes up ${rise} point${rise === 1 ? "" : "s"}`, up, `That's at ${pct(h + rise, 3)} the whole time, with them still paying ${rt}.`);
      const row = (name, r, cls = "") => r ? `<tr${cls}><td>${name}</td><td>${pct(r.rate, 2)}</td><td>${usd.format(r.P)}/mo</td><td>${famloanEndTxt(r.end)}</td></tr>` : "";
      tb.innerHTML = `<thead><tr><th></th><th>Rate</th><th>Their payment</th><th>Where you end up</th></tr></thead><tbody>
        ${row("IRS minimum", x.atMin)}${row("Matching your HELOC rate", x.atHeloc)}${row("Break-even", x.atEven)}${row("Your rate", { rate: x.rate, P: x.P, end: x.end }, ' class="strong"')}</tbody>`;
      setExample(sec, estLines(d, [
        `You borrow ${usd.format(amount)}${+d.setup > 0 ? ` plus ${usd.format(+d.setup)} in set-up costs` : ""} on a HELOC at the ${pct(h)} variable rate you entered.`,
        `They repay ${usd.format(amount)} over ${years} years at a fixed ${rt}: ${usd2(x.P)} a month, every payment on time.`,
        `Tax on the interest you collect: ${pct(+d.bracket || 0, 1)}. HELOC interest is ${+d.deduct ? "deducted at the same rate" : "not deducted"}.`,
        "Extra money is treated as earning the HELOC rate. Not included: missed payments, attorney costs, yearly HELOC fees."
      ]));
    };
    wireCalc(sec, d, compute, changed);
    wireEstimates(sec, d, EST_KIND.famloan);
  }
}, {
  answer: "#flHl", main: ["amount", "years", "helocRate", "famRate"], empty: ["amount", "famRate"], req: ["amount"],
  ph: { amount: "What you'd lend", famRate: "Optional" },
  chips: (d) => [
    ["How does a HELOC work?", "How does a home equity line work, including the first draw, the payments and how the rate can change?"],
    ["Can they use it for a down payment?", `If I lend a family member ${usd.format(+d.amount || 0)} for a down payment, how does that affect their mortgage?`],
    ["How much could I borrow?", "How much could I borrow on a home equity line, and what does it depend on?"]
  ]
}, () => "heloc");

/* ---------- We inherited a house ---------- */
function inheritedAt(d) {
  const value = +d.value || 0, owed = +d.owed || 0, owners = Math.max(1, +d.owners || 1), rate = +d.rate || 0;
  const sell = (+d.sellPct || 0) / 100, years = +d.years || 10, m = years * 12, tiMo = value * (+d.ti || 0) / 1200;
  const known = +d.curRate > 0 && +d.yrsLeft > 0, curRate = known ? +d.curRate : rate, yrs = known ? +d.yrsLeft : 30;
  const loanPay = owed > 0 ? pmtC(owed, curRate, yrs) : 0, balance = owedAt(owed, curRate, yrs, m);
  const give = value * concedePct(d) / 100; // on a sale now, not on one years away
  const net = value * (1 - sell) - give - owed, sellShare = net / owners, sellEnd = sellShare > 0 ? sellShare * growBy(d.ret, years) : sellShare;
  let buy = null;
  if (owners > 1) {
    const others = Math.max(0, value - owed) * (owners - 1) / owners, loan = owed + others + (+d.coCosts || 0), pay = pmtC(loan, rate, 30);
    buy = { others, each: others / (owners - 1), loan, pay, mo: pay + tiMo, ltv: value ? loan / value * 100 : 0, equity: value * growBy(d.appr, years) * (1 - sell) - owedAt(loan, rate, 30, m) };
  }
  const live = owners === 1 ? { mo: loanPay + tiMo, equity: value * growBy(d.appr, years) * (1 - sell) - balance } : null;
  let rent = null;
  if (+d.rent > 0) {
    const income = +d.rent * (1 - (+d.opex || 0) / 100) - tiMo, flow = income - loanPay;
    // Loan payments stop once the existing loan is paid off
    const cash = income * m - paidIn(owed, curRate, yrs, m), end = (cash + value * growBy(d.appr, years) * (1 - sell) - balance) / owners;
    rent = { flow, share: flow / owners, end };
  }
  return { net, sellShare, sellEnd, loanPay, assumedPay: owed > 0 && !known, tiMo, balance, buy, live, rent };
}
const inheritedMo = (v) => `${v < 0 ? "−" : ""}${usd.format(Math.abs(v))}/mo`;

draftCalc("inherited", {
  label: "We inherited a house", rateKeys: ["rate"],
  title: () => "We inherited a house. Keep it, rent it, sell it, or buy the others out?",
  intro: () => "This can be a lot to sort through, especially while you're grieving. There's no rush to decide here. These numbers lay the choices side by side.",
  note: "Inherited house: selling takes off the selling costs and any loan, then splits what's left evenly. A buyout is a new 30-year loan for the old balance, the others' shares of value minus what's owed, and closing costs. Rent is kept flat. Income taxes, probate and repairs beyond the rental percent are not included. Home growth and returns are estimates, not a promise. " + NOT_ADVISOR,
  blank: () => ({ value: "", owed: 0, owners: 2, rent: "", curRate: "", yrsLeft: "", rate: "", sellPct: 6, concede: "", coCosts: COST_CO, opex: 25, ti: TI_PCT, appr: 3, ret: 5, years: 10 }),
  ask: (d) => askCut(`We inherited a home worth about ${usd.format(+d.value || 0)}${+d.owed > 0 ? ` with ${usd.format(+d.owed)} still owed` : ""}. What would it take for one of us to keep it with a new loan?`),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>The house</h2></div>
      <div class="panel fields calc-in">
        ${numIn("What it's worth today", "value", d, { pre: "$", step: 5000, help: "A best estimate is fine. An appraisal or an agent's opinion can tell you more." })}
        ${numIn("Still owed on it", "owed", d, { pre: "$", step: 1000, help: "Any mortgage or home equity line left on the house. Use 0 if it's paid off." })}
        ${numIn("Rate on that loan", "curRate", d, { suf: "%", step: 0.125, help: "This is your existing loan, not a rate we're offering. The statement shows it." })}
        ${numIn("Years left on it", "yrsLeft", d, { suf: "years", step: 1, help: "How many years of payments are left. The servicer or statement can tell you." })}
        ${askSeg("Who shares it?", "owners", d, [[1, "Just me"], [2, "2"], [3, "3"], [4, "4"], [5, "5"]], "The number of people who inherit, counting you. We treat the shares as equal.")}
        ${numIn("Rent it could bring in / mo", "rent", d, { pre: "$", step: 50, opt: true, help: "Optional. What similar homes nearby rent for. Leave it blank to skip renting." })}
        ${numIn("Rate on a new 30-year loan", "rate", d, { suf: "%", step: 0.125, help: RATE_HELP })}
      </div>
      <div class="calc-head"><h2>Costs and guesses</h2></div>
      <div class="panel fields calc-in">
        ${amtIn("Commissions and selling costs", "sellPct", d, { step: 0.5, help: "Agent commissions, title and other selling costs. Commissions are negotiable." })}
        ${concedeIn(d, " Counted only on a sale now.")}
        ${amtIn("Closing costs on a new loan", "coCosts", d, { step: 100, help: "A rough figure for a buyout loan, added to the loan." })}
        ${amtIn("Rental expenses", "opex", d, { step: 1, help: "Empty months, repairs and a manager. We start at 25% of rent." })}
        ${amtIn("Taxes and insurance / yr", "ti", d, { step: 0.05, help: "Property taxes and homeowners insurance together. They can change after a home changes hands." })}
        ${numIn("Home value grows each year by", "appr", d, { suf: "%", step: 0.5, min: -10, help: "An estimate, not a promise. We start at 3%." })}
        ${numIn("Sale cash could earn each year", "ret", d, { suf: "%", step: 0.5, min: -10, help: "What the money could earn if you sell and set it aside. Never guaranteed." })}
      </div>
      ${RATE_ASK("what keeping it could cost")}
      <div class="results-head"><h2>Your choices</h2><div><span class="seg-label">Looking ahead</span>${segIn("years", d, [5, 10, 15], "yrs")}</div></div>
      <div class="highlights" id="ihHl"></div>
      <div class="table-wrap"><table id="ihTable"></table></div>
      <details class="good-know"><summary>Good to know</summary><ul>
        <li>The tax value of an inherited home generally resets to its value at the date of death, so selling soon often means little taxable gain. Ask a tax professional.</li>
        <li>Get an appraisal as of the date of death and keep it.</li>
        <li>Buying the others out may be treated as a regular refinance instead of cash-out, even soon after you inherit. It takes a written agreement signed by everyone, and you can't take any of the cash yourself.</li>
        <li>The estate may need to finish probate or transfer the title before anyone can sell or borrow. An attorney can tell you.</li>
        <li>If there's a mortgage, talk with the servicer before you assume anything about the loan.</li>
        <li>The rate estimate is for a home you live in. Terms for a rental may differ.</li>
        <li>Any new loan depends on your credit, income and the property.</li>
      </ul></details>
      ${EX_BOX}`;
    const raw = d, compute = (d = amtsOf("inherited", raw, sec)) => {
      const hl = sec.querySelector("#ihHl"), tb = sec.querySelector("#ihTable");
      const value = +d.value || 0, owed = +d.owed || 0, owners = +d.owners || 1, rate = +d.rate || 0;
      // The old loan's boxes only matter when something is still owed
      ["curRate", "yrsLeft"].forEach((k) => { const i = sec.querySelector(`input[data-k="${k}"]`); if (i) i.closest("label").hidden = !(owed > 0); });
      const known = +d.curRate > 0 && +d.yrsLeft > 0, needRate = owners > 1 || (owed > 0 && !known), ok = !needRate || rateIs(d.rate);
      rateGate(sec, ok);
      if (!ok || !(value > 0)) { hl.innerHTML = tb.innerHTML = ""; setExample(sec, []); return; }
      const x = inheritedAt(d), Y = +d.years, mine = owners > 1 ? "your share" : "you";
      const assumed = x.assumedPay ? ` We don't know the old loan's payment, so we figured it at ${pct(rate)} over 30 years. Add its rate and years left for a closer number.` : "";
      const answer = x.sellShare >= 0
        ? hlBox("If you sell it now", `About ${about(x.sellShare)}`, `${owners > 1 ? `That's your share, split ${owners} ways, after` : "That's after"} ${sellCostTxt(d, value)}${owed > 0 ? ", and paying off the loan" : ""}. Taxes and estate costs aren't counted.`, "good")
        : hlBox("If you sell it now", `About ${about(-x.sellShare)} short`, `The loan and selling costs add up to more than the home would bring${owners > 1 ? ". This is your share of the gap" : ""}. An attorney can tell you who would owe it.`, "good");
      let keep;
      if (x.buy) {
        const b = x.buy;
        const big = b.ltv > 100 ? " The loan would be more than the home is worth, so it would need cash in." : b.ltv > 80 ? " A loan this size may need mortgage insurance or some cash in. Mortgage insurance isn't counted here." : "";
        keep = hlBox(owners === 2 ? "Buy the other person out" : "Buy the others out", `${usd.format(b.mo)}/mo`,
          `That's a ${usd.format(b.pay)} loan payment at ${pct(rate)} · APR ${b.loan > +d.coCosts ? aprTxt(aprFixed(b.loan, rate, 30, +d.coCosts || 0)) : "–"}, plus taxes and insurance. ${b.each > 0 ? `${owners === 2 ? "The other person gets" : "Each of the others gets"} about ${about(b.each)}.` : "There is no equity to pay out on these numbers."}${big}`, "",
          `A new 30-year loan of ${usd.format(b.loan)}: ${usd.format(owed)} still owed, ${usd.format(b.others)} for the others and ${usd.format(+d.coCosts || 0)} in closing costs. Their shares use the full value with no selling costs taken off. Your family may agree on something else.`);
      } else keep = hlBox("Live in it", `${usd.format(x.live.mo)}/mo`, `${owed > 0 ? "The current loan payment plus taxes and insurance." : "Taxes and insurance. No loan payment."} Upkeep and utilities are extra.${assumed}`);
      const rentBox = x.rent ? hlBox("Rent it out", `${inheritedMo(x.rent.share)}`,
        `${x.rent.share < 0 ? `It costs ${owners > 1 ? "each of you" : "you"} money each month.` : `That's ${owners > 1 ? "your share" : "yours"} each month, before income taxes.`} After ${Y} years it comes to ${sgn(x.rent.end)} for ${mine}, compared with ${sgn(x.sellEnd)} from selling now.${assumed}`, "",
        `Rent less ${pct(+d.opex || 0, 0)} for expenses, less taxes, insurance and any loan payment. After ${Y} years adds up that cash and what you'd keep from selling then. Rent is kept flat.`) : "";
      hl.innerHTML = answer + keep + rentBox +
        hlBox(`Sell and save it, ${Y} years`, sgn(x.sellEnd), x.sellShare > 0 ? `That's if your ${about(x.sellShare)} earned ${pct(+d.ret || 0, 2)} a year. It's not guaranteed.` : "There would be no sale cash to set aside.");
      const row = (name, mo, now, later) => `<tr><td>${name}</td><td>${mo}</td><td>${now}</td><td>${later}</td></tr>`;
      tb.innerHTML = `<thead><tr><th></th><th>Each month</th><th>Cash today</th><th>After ${Y} years</th></tr></thead><tbody>
        ${row("Sell now", "Nothing", `${sgn(x.sellShare)} to ${mine}`, `${sgn(x.sellEnd)} saved`)}
        ${x.rent ? row("Keep and rent it", `${inheritedMo(x.rent.share)} to ${mine}`, "$0", `${sgn(x.rent.end)} for ${mine}`) : ""}
        ${x.buy ? row(owners === 2 ? "Buy the other person out and keep it" : "Buy the others out and keep it", `You pay ${usd.format(x.buy.mo)}`, "You get no cash", `${sgn(x.buy.equity)} equity if sold then`)
          : row("Live in it", `You pay ${usd.format(x.live.mo)}`, "$0", `${sgn(x.live.equity)} equity if sold then`)}</tbody>`;
      setExample(sec, estLines(d, [
        x.buy ? `Buyout loan: ${usd.format(x.buy.loan)}, 30-year fixed at the ${pct(rate)} rate you entered, ${usd2(x.buy.pay)}/mo principal and interest. APR counts ${usd.format(+d.coCosts || 0)} in closing costs.` : "",
        owed > 0 ? (x.assumedPay ? `The old loan's payment is unknown, so it's figured on ${usd.format(owed)} at the ${pct(rate)} rate you entered over 30 years.` : `Existing loan: ${usd.format(owed)} at ${pct(+d.curRate)} with ${+d.yrsLeft} years left (${usd2(x.loanPay)}/mo).`) : "No loan on the house now.",
        `Taxes and insurance ${pct(+d.ti || 0, 2)} of value a year; home value grows ${pct(+d.appr || 0, 2)} a year; selling costs ${pct(+d.sellPct || 0, 2)}${concedePct(d) > 0 ? `, plus ${pct(concedePct(d), 2)} seller concessions on a sale now` : ""}; sale cash earns ${pct(+d.ret || 0, 2)} a year.${x.rent ? ` Rent ${usd.format(+d.rent)} a month, kept flat, with ${pct(+d.opex || 0, 0)} for rental expenses.` : ""}`,
        "Income taxes, probate and estate costs, mortgage insurance and major repairs are not included."
      ]));
    };
    wireCalc(sec, d, compute, changed);
    wireEstimates(sec, d, EST_KIND.inherited);
  }
}, {
  answer: "#ihHl", main: ["value", "owed", "curRate", "yrsLeft", "owners", "rent", "rate"], empty: ["value", "rent", "curRate", "yrsLeft"], req: ["value"],
  ph: { value: "Your best estimate", rent: "Optional", curRate: "From the statement", yrsLeft: "Years" },
  chips: (d) => [
    ["How does a buyout loan work?", `We inherited a home worth about ${usd.format(+d.value || 0)}. How does a loan to buy out the other heirs work?`],
    ["When can we borrow on it?", "We inherited a house. What has to happen with the title or estate before we can get a loan on it?"],
    ["What about the old mortgage?", "We inherited a house that still has a mortgage. What should we ask the loan servicer?"]
  ]
}, () => "cashout");
