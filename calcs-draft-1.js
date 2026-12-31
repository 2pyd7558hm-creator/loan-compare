/* DRAFT group 1 (see calcs-draft-base.js): moveup (remodel, move or stay), adu (in-law unit or rental unit), proceeds (cash from a sale). */

const moveupU = (v) => usd.format(Math.round(+v || 0));
// A yearly "true cost" can be below zero when the home gains more than it costs to live there
const moveupCost = (v) => v < -0.5 ? `${moveupU(-v)} ahead` : moveupU(Math.max(0, v));
const moveupHelocApr = (r) => `HELOC ${pct(+r)} variable · APR ${pct(+r)}`;
const moveupFixedApr = (loan, rate) => `${pct(+rate)} fixed · APR ${aprTxt(aprFixed(loan, +rate, 30, LEND_FEES))}`;

/* ---------- Remodel, move, or stay put? ---------- */
/* What a project tends to add to the home's value, as a percent of its cost: OUR rounded starting points, and people can change them. Never show a
   source's own figures: both are copyrighted. Read against two national surveys (checked 2026-12-31), leaning to the lower one: the National Association
   of REALTORS / NARI Remodeling Impact Reports (April 2025; outdoor features 2023) and Zonda's Cost vs. Value 2025. They roughly agree on windows, basement
   and an added bathroom. They differ a lot on patio and added room or suite. Flooring rests on the REALTORS survey alone. Look for new editions each year. */
const MU_KINDS = { kitchen: ["Kitchen", 60], bath: ["Bathroom", 50], addbath: ["Added bathroom", 50], basement: ["Finished basement", 70], room: ["Added room or suite", 45], floor: ["Flooring", 80], windows: ["Windows", 70], roof: ["Roof", 60],
  siding: ["Siding", 80], doors: ["Front or garage door", 90], deck: ["Deck", 80], patio: ["Patio", 50], hvac: ["Heating and cooling", 65], yard: ["Landscaping", 80], other: ["Something else", 50] };
const MU_KEYS = Object.keys(MU_KINDS), muPicked = (d) => MU_KEYS.filter((k) => d["p_" + k] === true);
MU_KEYS.forEach((k) => { AMTS.moveup["b_" + k] = { ...A_BACK, base: (d) => +d["c_" + k] || 0 }; });
// With two or more projects picked, the cost is their total and the share is weighted by what each one costs. With one or none, the two plain boxes are used
function muMix(d) {
  const picks = muPicked(d); if (picks.length < 2) return d;
  const cost = (k) => +d["c_" + k] || 0, project = picks.reduce((a, k) => a + cost(k), 0);
  return { ...d, project: project || "", back: project ? picks.reduce((a, k) => a + cost(k) * (+d["b_" + k] || 0), 0) / project : 0 };
}
function moveupAt(d) {
  d = muMix(d);
  const value = +d.value || 0, owed = +d.owed || 0, cur = +d.curRate || 0, left = +d.yrsLeft > 0 ? +d.yrsLeft : 1;
  const project = +d.project || 0, newPrice = +d.newPrice || 0, hr = +d.helocRate || 0, rate = +d.rate || 0, payYrs = +d.payYrs || 20;
  const Y = +d.years || 10, m = Y * 12, g = growBy(d.appr, Y), keepPct = 1 - (+d.sellPct || 0) / 100;
  const tiMo = (v) => v * (+d.ti || 0) / 1200;
  const start = value * keepPct - owed;
  const done = (o) => { o.cost = o.paid + start - o.end; return o; };
  const pay0 = pmtC(owed, cur, left), paid0 = paidIn(owed, cur, left, m), owed0 = owedAt(owed, cur, left, m);

  const stay = done({ mo: pay0 + tiMo(value), paid: paid0 + tiMo(value) * m, end: value * g * keepPct - owed0 });

  const line = lineFor(project), pay2 = pmtC(line, hr, payYrs), added = project * (+d.back || 0) / 100, value2 = value + added; // what the project adds stays flat: the rest of the home would grow without it (David 2026-12-31)
  const fix = done({ mo: pay0 + pay2 + tiMo(value2), paid: paid0 + paidIn(line, hr, payYrs, m) + tiMo(value2) * m,
    end: (value * g + added) * keepPct - owed0 - owedAt(line, hr, payYrs, m), line, pay2, value2, fits: owed + line <= value * HELOC_MAX / 100 });

  // Seller concessions come out of today's sale, so only moving pays them
  const give = value * concedePct(d) / 100, cash = start - give - (+d.closing || 0) - (+d.moving || 0), loan = Math.max(0, newPrice - cash), extra = Math.max(0, cash - newPrice);
  const pay = pmtC(loan, rate, 30);
  const move = done({ mo: pay + tiMo(newPrice), paid: paidIn(loan, rate, 30, m) + tiMo(newPrice) * m,
    end: newPrice * g * keepPct - owedAt(loan, rate, 30, m) + extra, loan, pay, cash, extra, ltv: newPrice > 0 ? loan / newPrice * 100 : 0 });

  // What the project really costs, in pieces: the bill, less what it brings back at the sale, plus interest, set-up costs and extra taxes and insurance
  const real = fix.cost - stay.cost, got = added * keepPct;
  const interest = paidIn(line, hr, payYrs, m) + owedAt(line, hr, payYrs, m) - line, setup = line - project, moreTi = tiMo(added) * m;
  return { start, give, stay, fix, move, real, realMo: real / m, parts: { project, added, got, interest, setup, moreTi } };
}

// The card for what the project really costs: the bill, what comes back, and what's added on the way
function muReal(x, d) {
  const U = moveupU, p = x.parts, Y = +d.years, R = Math.round, total = R(x.real), picks = muPicked(d), many = picks.length > 1, rows = [["The remodel", R(p.project), many ? picks.filter((k) => +d["c_" + k] > 0).map((k) => `${MU_KINDS[k][0].toLowerCase()} ${U(d["c_" + k])}`).join(", ") : ""], ["You'd get back when you sell", -R(p.got), many ? `about ${pct(d.back, 0)} of the cost overall, less selling costs` : ""], ["Interest", R(p.interest)], ["Set-up costs", R(p.setup)]];
  rows.push(["Extra taxes and insurance", total - rows.reduce((a, r) => a + r[1], 0)]); // so the lines always add up to the total
  return hlBox("What the project really costs", total > 0 ? U(total) : `${U(-total)} ahead`,
    `${total > 0 ? `That's over ${Y} years, or about ${U(x.realMo)}/mo.` : `On these numbers, it brings back more than it costs over ${Y} years.`}${parts(rows)}The total takes off what you'd get back when you sell.`, "",
    `The project adds about ${U(p.added)} to your home's value, and after selling costs you'd get back about ${U(p.got)}. The longer you stay, the more your home's growth can help offset what you spent. We don't count that here, because your home could grow without the project too.`);
}

draftCalc("moveup", {
  label: "Remodel, move, or stay put?", rateKeys: ["helocRate", "rate"],
  title: () => "Remodel, move, or stay put?",
  intro: () => "Thinking about more space or a fresh kitchen? See what staying, remodeling or moving could cost you each month and over the years you'd live there.",
  note: "Remodel, move or stay: true cost = everything paid over the years shown, plus what you'd walk away with if you sold today, minus what you'd walk away with if you sold at the end. Property taxes and insurance are a percent of today's value and stay flat. Home value growth and what a project adds to the value are estimates, not a promise. Repairs, utilities, mortgage insurance, income taxes and what cash could earn elsewhere are left out. " + NOT_ADVISOR,
  blank: () => ({ value: "", owed: "", curRate: "", yrsLeft: "", project: "", ...Object.fromEntries(MU_KEYS.flatMap((k) => [["p_" + k, false], ["c_" + k, ""], ["b_" + k, MU_KINDS[k][1]]])), newPrice: "", back: 50, helocRate: "", rate: "", payYrs: 20, sellPct: 6, concede: "", closing: 4800, moving: 5000, appr: 3, ti: TI_PCT, years: 10 }),
  ask: (d0, d = muMix(d0)) => askCut(`I used your remodel or move calculator. My home is worth about ${moveupU(d.value)}, a project would cost ${moveupU(d.project)}, and a move would be to a ${moveupU(d.newPrice)} home. Can we talk it through?`),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>Your home today</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Home value", "value", d, { pre: "$", step: 5000, help: "Your best estimate of what it would sell for today. An agent or a recent sale nearby can help." })}
        ${numIn("Mortgage balance", "owed", d, { pre: "$", step: 1000, help: "What you still owe, from your mortgage statement. Type 0 if it's paid off." })}
        ${numIn("Your current mortgage rate", "curRate", d, { suf: "%", step: 0.125, help: "This is your existing loan, not a rate we're offering." })}
        ${numIn("Years left on it", "yrsLeft", d, { suf: "years", step: 1, help: "How many years until your loan is paid off. Type 0 if you don't have one." })}
      </div>
      <div class="calc-head"><h2>The two choices</h2></div>
      <div class="panel fields calc-in">
        <div class="f wide pts-q mu-what"><span class="lab">What are you remodeling?${infoBtn("What are you remodeling?")}</span><input type="hidden" id="muPicks">
          <div class="mu-picks">${MU_KEYS.map((k) => `<label><input type="checkbox" data-k="p_${k}"${d["p_" + k] ? " checked" : ""}> ${MU_KINDS[k][0]}</label>`).join("")}</div>
          ${MU_KEYS.map((k) => `<div class="mu-row" data-mu="${k}" hidden>${numIn(`${MU_KINDS[k][0]} cost`, "c_" + k, d, { pre: "$", step: 1000 })}${amtIn("Cost you'd get back", "b_" + k, d, { step: 5 })}</div>`).join("")}
          <p class="hint" id="muSum"></p>
          ${helpBox("Check everything you're planning. With two or more, each one gets its own cost and its own share you'd get back. The shares are our rounded estimates, based on national surveys of agents and remodelers. Your home and your area can be very different, so change any of them.")}</div>
        ${numIn("Cost of the remodel", "project", d, { pre: "$", step: 1000, help: "A contractor's bid is best. Add a cushion for surprises." })}
        ${amtIn("Cost you'd get back", "back", d, { step: 5, help: "What the project could add to your home's value, as a percent of what it costs or in dollars. We start with our own rounded estimate for each kind of project, based on national surveys of agents and remodelers. Your home and your area can be very different, so change it if you know better, or ask your agent." })}
        ${numIn("Price of the home you'd move to", "newPrice", d, { pre: "$", step: 5000, help: "What a home with the space you want sells for now." })}
        ${numIn("HELOC rate", "helocRate", d, { suf: "%", step: 0.125, help: "The rate on a home equity line to pay for the remodel. It can change over time." })}
        ${numIn("Rate on a new home loan", "rate", d, { suf: "%", step: 0.125, help: "A 30-year fixed rate for the home you'd move to. " + RATE_HELP })}
      </div>
      <div class="calc-head"><h2>Assumptions you can change</h2></div>
      <div class="panel fields calc-in">
        ${askSeg("Years to pay off the remodel", "payYrs", d, [[10, "10"], [15, "15"], [20, "20"]], "How fast you'd pay back the home equity line. Fewer years means a higher payment and less interest.")}
        ${amtIn("Commissions and selling costs", "sellPct", d, { step: 0.5, help: "Agent commissions, title and other selling costs. Commissions are negotiable." })}
        ${concedeIn(d, " Counted only on selling your home today, if you move.")}
        ${amtIn("Costs to buy", "closing", d, { step: 100, help: "Rough closing costs on the next home: lender fees, appraisal, title and recording." })}
        ${numIn("Moving costs", "moving", d, { pre: "$", step: 500, help: "Movers, truck, new locks and the small things that add up." })}
        ${numIn("Home value growth", "appr", d, { suf: "% / yr", step: 0.25, min: -10, help: "An estimate, not a promise. Home values can also fall. Try 0 or a negative number." })}
        ${numIn("Taxes and insurance", "ti", d, { suf: "% of value / yr", step: 0.05, help: "A year of property taxes and homeowners insurance as a percent of the home's value." })}
      </div>
      ${RATE_ASK("what remodeling or moving could cost", true)}
      <div class="results-head"><h2 id="muH"></h2><div><span class="seg-label">How long you'd stay</span>${segIn("years", d, [3, 5, 10, 15], "yrs")}</div></div>
      <div class="highlights" id="muHl"></div>
      <div class="table-wrap"><table id="muTable"></table></div>
      <details class="good-know"><summary>Good to know</summary><ul>
        <li>Some things can't be remodeled, like your commute, your schools or the size of your lot.</li>
        <li>Most remodels don't bring back everything they cost when you sell. What you get back depends on the project, your area and how long you stay.</li>
        <li>Get two or three bids, and keep a cushion for surprises.</li>
        <li>A home equity line has a variable rate, so the payment can change. Many lenders require a first draw.</li>
      </ul></details>
      ${EX_BOX}`;
    // One project keeps the two plain boxes and fills in its usual share. A second one gives every project its own boxes, and the first keeps what was typed
    const setBox = (k, v) => { d[k] = v; const el = sec.querySelector(`input[data-k="${k}"]`); if (el) el.value = v; };
    sec.addEventListener("input", (e) => {
      const k = (e.target.dataset.k || "").slice(2); if (e.target.type !== "checkbox" || !MU_KINDS[k]) return;
      const was = muPicked(d), now = e.target.checked ? [...was, k] : was.filter((x) => x !== k);
      if (now.length === 1 && was.length < 2) setBox("back", `${MU_KINDS[now[0]][1]}%`);
      if (was.length === 1 && now.length === 2) { setBox("c_" + was[0], d.project); setBox("b_" + was[0], d.back); }
      if (was.length === 2 && now.length === 1) { setBox("project", d["c_" + now[0]]); setBox("back", d["b_" + now[0]]); }
    }, true);
    const showPicks = (n) => {
      const picks = muPicked(n), many = picks.length > 1;
      sec.querySelectorAll("[data-mu]").forEach((el) => { el.hidden = !many || !picks.includes(el.dataset.mu); });
      ["project", "back"].forEach((k) => { sec.querySelector(`input[data-k="${k}"]`).closest(".f").hidden = many; });
      sec.querySelector("#muPicks").value = picks.map((k) => MU_KINDS[k][0]).join(", ") || "not picked";
      if (many) { const v = n.project || ""; d.project = v; sec.querySelector('input[data-k="project"]').value = v; }
      sec.querySelector("#muSum").textContent = many ? (n.project ? `That's ${moveupU(n.project)} in all. It could add about ${pct(n.back, 0)} of that to your home's value.` : "Type what each one would cost.") : "";
    };
    const raw = d, compute = (d = muMix(amtsOf("moveup", raw, sec))) => {
      showPicks(d);
      const hl = sec.querySelector("#muHl"), tb = sec.querySelector("#muTable"), ok = rateIs(d.helocRate) && rateIs(d.rate);
      rateGate(sec, ok);
      sec.querySelector("#muH").textContent = `Over ${d.years} years`;
      const clear = (why) => { tb.innerHTML = ""; hl.innerHTML = why ? hlBox("One more thing", "Check a box", why, "good") : ""; setExample(sec, ["Fill in your numbers to see what's behind the results."]); };
      if (["value", "owed", "curRate", "yrsLeft", "project", "newPrice"].some((k) => d[k] === "") || !ok) return clear("");
      if (!(+d.value > 0)) return clear("Type what your home is worth.");
      if (!(+d.project > 0)) return clear("Type what the remodel would cost.");
      if (!(+d.newPrice > 0)) return clear("Type the price of the home you'd move to.");
      if (+d.owed > 0 && !(+d.yrsLeft > 0)) return clear("Type how many years are left on your loan.");
      const x = moveupAt(d), { stay, fix, move } = x, Y = +d.years, U = moveupU;
      const diff = move.cost - fix.cost, close = Math.abs(diff) < 5000 || Math.abs(diff) < 0.03 * Math.max(Math.abs(fix.cost), Math.abs(move.cost));
      const shortCash = move.cash < 0.03 * +d.newPrice;
      const head = close ? "It's close" : diff > 0 ? `About ${about(diff)} less` : `About ${about(-diff)} less`;
      const warn = `${fix.fits ? "" : " Today's value may not support borrowing that much for the remodel."}${shortCash ? " You may need more cash to move." : ""}`;
      const vsToday = (mo) => { const g = Math.round(mo) - Math.round(stay.mo); return `${g === 0 ? "the same as" : `${U(Math.abs(g))} ${g > 0 ? "more" : "less"} than`} today's ${U(stay.mo)}`; };
      const moveLoan = move.loan > 0
        ? `The new loan would be ${U(move.loan)}, at ${U(move.pay)}/mo principal and interest.<br>${moveupFixedApr(move.loan, d.rate)}${move.ltv > 100 ? "<br><b>That loan is more than the home's price,</b> so this move may not work as shown." : move.ltv > 80 ? "<br>Mortgage insurance isn't counted." : ""}`
        : `No new loan needed${move.extra >= 1 ? `, and about ${about(move.extra)} is left over` : ""}.`;
      hl.innerHTML =
        hlBox(close ? "Remodel or move?" : diff > 0 ? "Remodeling costs less" : "Moving costs less", head, `That's the difference in true cost over ${Y} years.${warn}`, "good",
          `For each path we add up every payment over ${Y} years, add what you'd walk away with if you sold today, and take away what you'd walk away with if you sold then. It's close when the two are within $5,000 or 3%.`) +
        hlBox("If you remodel", `${U(fix.mo)}/mo`, `That's ${vsToday(fix.mo)}, with taxes and insurance. It includes ${U(fix.pay2)}/mo on a ${U(fix.line)} line for ${d.payYrs} years.<br>${moveupHelocApr(d.helocRate)}${fix.fits ? "" : `<br><b>Today's value may not support borrowing that much.</b> Home equity lines can go up to ${HELOC_MAX}% of the value, counting both loans.`}`) +
        hlBox("If you move", `${U(move.mo)}/mo`, `That's ${vsToday(move.mo)}, with taxes and insurance.<br>${moveLoan}${shortCash ? `<br><b>You may need more cash to move.</b> ${move.cash < 0 ? `Selling now would leave you about ${about(-move.cash)} short after costs.` : `Selling now would leave about ${about(move.cash)} after costs.`}` : ""}<br>Selling now takes off ${sellCostTxt(d, +d.value)}.`) +
        muReal(x, d);
      const row = (name, o, note) => `<tr><td>${name}</td><td>${U(o.mo)}${note ? `<br><span class="est">${note}</span>` : ""}</td><td>${U(o.paid)}</td><td>${sgn(Math.round(o.end))}</td><td>${moveupCost(o.cost)}</td></tr>`;
      tb.innerHTML = `<thead><tr><th>Path</th><th>Monthly cost</th><th>Paid over ${Y} years</th><th>You'd have if you sold then</th><th>True cost</th></tr></thead><tbody>
        ${row("Stay", stay, "")}${row("Remodel", fix, moveupHelocApr(d.helocRate))}${row("Move", move, move.loan > 0 ? moveupFixedApr(move.loan, d.rate) : "no new loan")}</tbody>`;
      setExample(sec, estLines(d, [
        +d.owed > 0 ? `Your current loan: ${U(d.owed)} at ${pct(+d.curRate)} with ${+d.yrsLeft} years left, ${usd2(pmtC(+d.owed, +d.curRate, +d.yrsLeft))}/mo principal and interest.` : "No mortgage on your home today.",
        `Remodel: a ${U(fix.line)} home equity line at the ${pct(+d.helocRate)} variable rate you entered, paid off over ${d.payYrs} years, ${usd2(fix.pay2)}/mo. The line covers the ${U(d.project)} project and roughly ${U(fix.line - d.project)} in set-up costs. The rate is held the same here, though it can change.`,
        move.loan > 0 ? `Move: a ${U(move.loan)} 30-year fixed loan at the ${pct(+d.rate)} rate you entered, ${usd2(move.pay)}/mo principal and interest. APR ${aprTxt(aprFixed(move.loan, +d.rate, 30, LEND_FEES))}, counting ${U(LEND_FEES)} in lender fees.` : "Move: the sale covers the new home, so there's no new loan.",
        `Home values grow ${pct(+d.appr || 0, 2)} a year, and the remodel adds ${pct(+d.back || 0, 1)} of its cost, which we hold flat. Selling costs are ${pct(+d.sellPct || 0, 2)}, including agent commissions${x.give > 0 ? `, plus ${pct(concedePct(d), 2)} seller concessions on today's sale if you move` : ""}. Costs to buy ${U(d.closing)} and moving ${U(d.moving)}.`,
        `Property taxes and insurance are ${pct(+d.ti || 0, 2)} of value a year, held flat. Repairs, utilities, mortgage insurance and income taxes are left out.`
      ]));
    };
    wireCalc(sec, d, compute, changed);
    wireEstimates(sec, d, EST_KIND.moveup);
  }
}, {
  answer: "#muHl", main: ["value", "owed", "curRate", "yrsLeft", "p_kitchen", "project", "back", "newPrice", "helocRate", "rate"],
  empty: ["value", "owed", "curRate", "yrsLeft", "project", "newPrice"], req: ["value", "owed", "curRate", "yrsLeft", "project", "newPrice"],
  ph: { value: "Your best estimate", owed: "From your statement", curRate: "From your statement", yrsLeft: "Years", project: "A bid or an estimate", newPrice: "A price nearby" },
  groups: { value: "Your home today", p_kitchen: "The two choices" },
  chips: (d0, d = muMix(d0)) => [
    ["Which fits me better?", CALCS.moveup.ask(d)],
    ["Can I borrow for this?", `My home is worth about ${moveupU(d.value)} and I owe ${moveupU(d.owed)}. Could I borrow ${moveupU(d.project)} to remodel?`],
    ["Buy before I sell?", "If I move, can I buy the next home before I sell the one I have?"]
  ]
}, (d, k) => k === "helocRate" ? "heloc" : k === "coRate" ? "cashout" : "conv30");

/* ---------- Add a place for Mom, or to rent out? ---------- */
// Where you'd be after Y years: money in minus money out, plus what the unit adds at sale (it grows with the home at a rate they can change, David 2026-12-31), less what's still owed
function aduTotal(d, Y) {
  const line = lineFor(+d.project || 0), hr = +d.helocRate || 0, payYrs = +d.payYrs || 20;
  const pay = pmtC(line, hr, payYrs), added = (+d.project || 0) * (+d.back || 0) / 100, tiMo = added * (+d.ti || 0) / 1200;
  const net = (+d.rent || 0) * (+d.use === 1 ? 1 - (+d.opex || 0) / 100 : 1);
  const m = Y * 12, cash = (net - tiMo) * m - pay * Math.min(m, payYrs * 12);
  const left = owedAt(line, hr, payYrs, m), worth = added * growBy(d.appr, Y) * (1 - (+d.sellPct || 0) / 100);
  return { line, pay, added, tiMo, net, flow: net - pay - tiMo, cash, left, worth, total: cash + worth - left };
}
function aduAt(d) {
  const x = aduTotal(d, +d.years || 10);
  let even = null;
  for (let y = 0; y <= 40; y++) if (aduTotal(d, y).total >= 0) { even = y; break; }
  return { ...x, even, fits: (+d.owed || 0) + x.line <= (+d.value || 0) * HELOC_MAX / 100 };
}

// Value added: 50% of the cost to start (Denver-area estimates found Dec 31, 2026 run about 25% to 80%, none from a real study)
draftCalc("adu", {
  label: "Add a place for Mom, or to rent out?", rateKeys: ["helocRate"],
  title: () => "Add a place for Mom, or to rent out?",
  intro: () => "An in-law unit, a basement apartment or a backyard cottage can bring in rent or give someone you love a place to live. See what it could cost each month and when it might pay for itself.",
  note: "In-law or rental unit: paid for with a home equity line. Where you'd be = rent or savings coming in, minus loan payments and added taxes and insurance, plus what the unit adds to a later sale, minus what's still owed. Rent, savings and the HELOC rate are held flat. What the unit adds and home value growth are estimates, not a promise. Income taxes, permit surprises and time with no renter beyond the expense percent are left out. " + NOT_ADVISOR,
  blank: () => ({ value: "", owed: "", curRate: "", yrsLeft: "", project: "", use: 1, rent: "", opex: 25, back: 50, helocRate: "", payYrs: 20, sellPct: 6, appr: 3, ti: TI_PCT, years: 10 }),
  ask: (d) => askCut(`I used your added unit calculator. It would cost about ${moveupU(d.project)} and ${+d.use === 1 ? "rent for" : "save us"} ${moveupU(d.rent)}/mo. How could I pay for it?`),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>Your home today</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Home value", "value", d, { pre: "$", step: 5000, help: "Your best estimate of what it would sell for today." })}
        ${numIn("Mortgage balance", "owed", d, { pre: "$", step: 1000, help: "What you still owe, from your mortgage statement. Type 0 if it's paid off." })}
        ${numIn("Your current mortgage rate", "curRate", d, { suf: "%", step: 0.125, help: "This is your existing loan, not a rate we're offering." })}
        ${numIn("Years left on it", "yrsLeft", d, { suf: "years", step: 1, help: "How many years until your loan is paid off. Type 0 if you don't have one." })}
      </div>
      <div class="calc-head"><h2>The new space</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Cost to build it", "project", d, { pre: "$", step: 1000, help: "A contractor's bid is best. Include permits and utility hookups." })}
        ${askSeg("Who is it for?", "use", d, [[1, "Rent it out"], [2, "For family"]], "Renting it out has costs like repairs and empty months. For family, we count what you'd stop paying elsewhere.")}
        ${numIn("Rent, or what it saves / mo", "rent", d, { pre: "$", step: 50, help: "Rent it could bring in, or what you'd stop paying for a loved one's housing or care." })}
        ${numIn("HELOC rate", "helocRate", d, { suf: "%", step: 0.125, help: "The rate on a home equity line to pay for the work. It can change over time." })}
      </div>
      <div class="calc-head"><h2>Assumptions you can change</h2></div>
      <div class="panel fields calc-in">
        ${amtIn("Rental expenses", "opex", d, { step: 1, help: "Repairs, empty months, added utilities and management, as a share of the rent." }).replace('<label class="f"', `<label class="f" data-show="use=1"${+d.use === 1 ? "" : " hidden"}`)}
        ${amtIn("Cost added to home value", "back", d, { step: 5, help: "How much the unit might add to your home's value, as a percent of what it costs or in dollars. We start at half. Estimates we found for the Denver area run from about 25% to 80%, so this is our rough estimate and what you get back varies widely. An agent can tell you what homes with a unit have sold for nearby." })}
        ${askSeg("Years to pay it off", "payYrs", d, [[10, "10"], [15, "15"], [20, "20"]], "How fast you'd pay back the home equity line. Fewer years means a higher payment and less interest.")}
        ${amtIn("Commissions and selling costs", "sellPct", d, { step: 0.5, help: "Agent commissions, title and other selling costs. Commissions are negotiable." })}
        ${numIn("Home value growth", "appr", d, { suf: "% / yr", step: 0.25, min: -10, help: "An estimate, not a promise. Home values can also fall. Try 0 or a negative number, like -2." })}
        ${amtIn("Taxes and insurance on the addition", "ti", d, { step: 0.05, help: "A year of extra property taxes and insurance, as a percent of the value the unit adds." })}
      </div>
      ${RATE_ASK("the monthly cost and when it could pay for itself", false)}
      <div class="results-head"><h2>Does it pay for itself?</h2><div><span class="seg-label">Looking ahead</span>${segIn("years", d, [5, 10, 15, 20], "yrs")}</div></div>
      <div class="highlights" id="adHl"></div>
      <div class="table-wrap"><table id="adTable"></table></div>
      <details class="good-know"><summary>Good to know</summary><ul>
        <li>Many Colorado cities must now allow these units on single-family lots. Check your city and your HOA.</li>
        <li>Permits and utility hookups take time and money.</li>
        <li>Renting it out adds landlord duties.</li>
        <li>Some loans can count part of the rent from a unit that's already there, usually when you buy or refinance without taking cash out. Ask us.</li>
        <li>Your homeowners insurance may need to change.</li>
        <li>A home equity line has a variable rate, so the payment can change. Many lenders require a first draw.</li>
      </ul></details>
      ${EX_BOX}`;
    const raw = d, compute = (d = amtsOf("adu", raw, sec)) => {
      const hl = sec.querySelector("#adHl"), tb = sec.querySelector("#adTable"), ok = rateIs(d.helocRate);
      rateGate(sec, ok);
      const clear = (why) => { tb.innerHTML = ""; hl.innerHTML = why ? hlBox("One more thing", "Check a box", why, "good") : ""; setExample(sec, ["Fill in your numbers to see what's behind the results."]); };
      if (["value", "owed", "curRate", "yrsLeft", "project"].some((k) => d[k] === "") || !ok) return clear("");
      if (!(+d.value > 0)) return clear("Type what your home is worth.");
      if (!(+d.project > 0)) return clear("Type what it would cost to build.");
      const x = aduAt(d), Y = +d.years, g = +d.appr || 0, U = moveupU, fam = +d.use !== 1, rent = +d.rent || 0;
      const fromStart = x.even !== null && x.even <= 1 && x.flow >= 0;
      const head = x.even === null ? "Not within 40 years"
        : fromStart ? "From the start"
        : `In about ${Math.max(1, x.even)} year${x.even > 1 ? "s" : ""}`;
      const slips = x.even !== null && aduTotal(d, 40).total < 0;
      const what = fam ? "savings" : "rent";
      const sub = `That counts what it adds to a later sale${rent > 0 ? "" : `. Add ${fam ? "what it would save" : "what it could rent for"} each month to see the other side`}${slips ? ". The monthly shortfall puts it behind again later on" : ""}${x.fits ? "" : ". Today's value may not support borrowing that much"}.`;
      const after = x.net - x.tiMo;
      hl.innerHTML =
        hlBox(fam ? "When it saves enough to pay for itself" : "When it pays for itself", head, sub, "good",
          `For each year we add up the ${what} coming in, take away the loan payments and extra taxes and insurance, add what the unit would add to a sale after selling costs, and take away what you'd still owe.`) +
        hlBox("Each month while paying it off", Math.round(x.flow) >= 0 ? `${U(x.flow)} left over` : `${U(-x.flow)} out of pocket`,
          `${parts([[fam ? "What you'd save" : "Rent after expenses", x.net], [`Payment on a ${U(x.line)} line`, -x.pay, moveupHelocApr(d.helocRate)], ["Taxes and insurance", -x.tiMo]])}After the ${d.payYrs} years, ${after >= 0 ? `about ${U(after)}/mo stays with you` : `it costs about ${U(-after)}/mo`}.${x.fits ? "" : `<br><b>Today's value may not support borrowing that much.</b> Home equity lines can go up to ${HELOC_MAX}% of the value, counting both loans.`}`) +
        hlBox(`After ${Y} years`, x.total >= 0 ? `${about(x.total)} ahead` : `${about(-x.total)} behind`,
          `${x.cash >= 0 ? `${about(x.cash)} more came in than went out` : `${about(-x.cash)} more went out than came in`}. The unit adds about ${about(x.worth)} at sale, and ${x.left >= 1 ? `${about(x.left)} is still owed` : "the line is paid off"}.`) +
        hlBox("Added to your home's value", `About ${about(x.added)}`,
          `That's ${pct(+d.back || 0, 1)} of the ${U(d.project)} building cost. ${g ? `If home values ${g > 0 ? "rise" : "fall"} ${pct(Math.abs(g), 2)} a year, it could be about` : "If home values stay the same, it would still be about"} ${about(x.added * growBy(g, Y))} in ${Y} years, before selling costs. This is an estimate, not an appraisal, and it varies widely.<button type="button" class="br-sell" data-to="back">Change the ${pct(+d.back || 0, 1)}</button><button type="button" class="br-sell" data-to="appr">Change the home value growth</button>`, "",
          "What a unit adds depends on its size, whether it's detached, attached or in the basement, and what buyers nearby pay. We start at half of the cost. Estimates we found for the Denver area run from about 25% to 80%.");
      const rows = [1, 3, 5, 10, 15, 20].map((y) => [y, aduTotal(d, y)]);
      tb.innerHTML = `<thead><tr><th>After</th><th>Money in minus out</th><th>Added to a sale</th><th>Still owed</th><th>Where you'd be</th></tr></thead><tbody>
        ${rows.map(([y, r]) => `<tr${y === Y ? ' class="strong"' : ""}><td>${y} year${y === 1 ? "" : "s"}</td><td>${sgn(Math.round(r.cash))}</td><td>${U(r.worth)}</td><td>${U(r.left)}</td><td>${sgn(Math.round(r.total))}</td></tr>`).join("")}</tbody>`;
      setExample(sec, estLines(d, [
        `A ${U(x.line)} home equity line at the ${pct(+d.helocRate)} variable rate you entered, paid off over ${d.payYrs} years, ${usd2(x.pay)}/mo. It covers the ${U(d.project)} project and roughly ${U(x.line - d.project)} in set-up costs. The rate is held the same here, though it can change.`,
        fam ? `Savings of ${U(rent)}/mo, held flat.` : `Rent of ${U(rent)}/mo, held flat, less ${pct(+d.opex || 0, 1)} for expenses.`,
        `The unit adds ${pct(+d.back || 0, 1)} of its cost to the home's value, and that part changes ${pct(+d.appr || 0, 2)} a year. Selling costs are ${pct(+d.sellPct || 0, 1)}.`,
        `Extra taxes and insurance are ${pct(+d.ti || 0, 2)} of the added value a year.`,
        "Your current mortgage stays as it is. Income taxes are left out."
      ]));
    };
    moreLink(sec);
    wireCalc(sec, d, compute, changed);
    wireEstimates(sec, d, EST_KIND.adu);
  }
}, {
  answer: "#adHl", main: ["value", "owed", "curRate", "yrsLeft", "project", "rent", "helocRate"],
  empty: ["value", "owed", "curRate", "yrsLeft", "project", "rent"], req: ["value", "owed", "curRate", "yrsLeft", "project"],
  ph: { value: "Your best estimate", owed: "From your statement", curRate: "From your statement", yrsLeft: "Years", project: "A bid or an estimate", rent: "Per month" },
  groups: { value: "Your home today", project: "The new space" },
  chips: (d) => [
    ["How could I pay for it?", CALCS.adu.ask(d)],
    ["Would rent count?", "If I add a unit and rent it out, can a lender count that rent?"],
    ["HELOC or cash-out?", `I want to borrow about ${moveupU(d.project)} to add a unit. Would a HELOC or a cash-out refinance fit better?`]
  ]
}, (d, k) => k === "helocRate" ? "heloc" : k === "coRate" ? "cashout" : "conv30");

/* ---------- What will I walk away with if I sell? ---------- */
function proceedsAt(d, price = +d.value || 0) {
  const fees = price * ((+d.agentPct || 0) + (+d.otherPct || 0)) / 100, credit = +d.credit || 0;
  const costs = fees + credit + (+d.fix || 0), loans = (+d.owed || 0) + (+d.owed2 || 0), net = price - loans - costs;
  const gain = +d.paid > 0 ? price - fees - credit - +d.paid - (+d.improve || 0) : null;
  const limit = +d.lived ? (+d.filing === 2 ? 500000 : 250000) : 0;
  return { price, costs, loans, net, gain, limit, over: gain === null ? 0 : Math.max(0, gain - limit) };
}

draftCalc("proceeds", {
  label: "What will I walk away with if I sell?",
  title: () => "What will I walk away with if I sell?",
  intro: () => "Start with what your home might sell for, take away the costs and your loans, and see what could be left for you.",
  note: "Sale proceeds: sale price minus agent commissions, other selling costs, any credit to the buyer, repairs and staging, and the loan balances you typed. The tax check is a rough look only: sale price minus commissions, other selling costs, the buyer credit, what you paid and improvements. Loan payoff interest, escrow refunds and property tax credits are left out. " + NOT_ADVISOR,
  blank: () => ({ value: "", owed: "", owed2: "", agentPct: 5, otherPct: 1, credit: 0, fix: 0, paid: "", improve: "", filing: 1, lived: 1 }),
  ask: (d) => askCut(`I used your sale calculator. My home might sell for ${moveupU(d.value)} and I owe ${moveupU((+d.owed || 0) + (+d.owed2 || 0))}. What could I buy next?`),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>Your home and loans</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Sale price you expect", "value", d, { pre: "$", step: 5000, help: "Your best estimate of what it would sell for. An agent or a recent sale nearby can help." })}
        ${numIn("Mortgage balance", "owed", d, { pre: "$", step: 1000, help: "What you still owe, from your mortgage statement. Type 0 if it's paid off." })}
        ${numIn("Second loan or HELOC", "owed2", d, { pre: "$", step: 1000, help: "Optional. Anything else borrowed against the home. It gets paid off at closing too." })}
      </div>
      <div class="calc-head"><h2>Costs to sell</h2></div>
      <div class="panel fields calc-in">
        ${amtIn("Agent commissions", "agentPct", d, { step: 0.25, help: "What you'd pay the agents. Commissions are negotiable." })}
        ${amtIn("Other selling costs", "otherPct", d, { step: 0.25, help: "Title, recording, transfer fees and other closing costs." })}
        ${amtIn("Credit to the buyer", "credit", d, { step: 500, help: "Money you agree to put toward the buyer's costs, if any." })}
        ${numIn("Repairs and staging", "fix", d, { pre: "$", step: 500, help: "What you'd spend to get the home ready to sell." })}
      </div>
      <div class="calc-head"><h2>A rough tax check</h2></div>
      <div class="panel fields calc-in">
        ${numIn("What you paid for it", "paid", d, { pre: "$", step: 5000, help: "Optional. The price when you bought it. Homes you inherited or were given follow different rules." })}
        ${numIn("Improvements you made", "improve", d, { pre: "$", step: 1000, help: "Optional. Things like an addition or a new roof. Everyday repairs generally don't count." })}
        ${askSeg("Who is filing?", "filing", d, [[1, "Just me"], [2, "Married, filing together"]], "This changes how much gain can be left out of your taxes.")}
        ${askSeg("Owned and lived there 2 of the last 5 years?", "lived", d, [[1, "Yes"], [0, "No"]], "The usual test for leaving a gain on your home out of your taxes.")}
      </div>
      <div class="results-head"><h2>What's left for you</h2></div>
      <div class="highlights" id="prHl"></div>
      <div class="table-wrap"><table id="prTable"></table></div>
      <details class="good-know"><summary>Good to know</summary><ul>
        <li>Your payoff is a bit more than the balance on your statement, because of interest up to the closing day.</li>
        <li>If your loan has an escrow account, any money left in it usually comes back to you later.</li>
        <li>Commissions are negotiable.</li>
        <li>In Colorado, property taxes are paid the year after, so expect to give the buyer a tax credit at closing.</li>
      </ul></details>
      ${EX_BOX}`;
    const raw = d, compute = (d = amtsOf("proceeds", raw, sec)) => {
      const hl = sec.querySelector("#prHl"), tb = sec.querySelector("#prTable"), U = moveupU;
      const clear = (why) => { tb.innerHTML = ""; hl.innerHTML = why ? hlBox("One more thing", "Check a box", why, "good") : ""; setExample(sec, ["Fill in your numbers to see what's behind the results."]); };
      if (d.value === "" || d.owed === "") return clear("");
      if (!(+d.value > 0)) return clear("Type the price you expect to sell for.");
      const x = proceedsAt(d), cap = U(x.limit);
      const head = x.net >= 50 ? `About ${about(x.net)}` : x.net <= -50 ? `About ${about(-x.net)}` : "About break even";
      let tax, taxSub;
      if (x.gain === null) { tax = "Add what you paid"; taxSub = "It's optional. Open the details and type the price you paid to check the tax."; }
      else if (x.gain <= 0) { tax = "No gain showing"; taxSub = "The sale comes in at or under what you put into the home. A tax professional can confirm."; }
      else if (x.over <= 0) { tax = `Under ${cap}`; taxSub = `You'd have a gain of about ${about(x.gain)}, and up to ${cap} can be left out. Ask a tax professional how it applies to you.`; }
      else {
        tax = `${about(x.over)} may be taxed`;
        taxSub = `You'd have a gain of about ${about(x.gain)}${x.limit ? `, with up to ${cap} left out` : ". The usual amount left out needs 2 of the last 5 years owned and lived in"}. Ask a tax professional.`;
      }
      hl.innerHTML =
        hlBox(x.net <= -50 ? "What you'd need to bring" : "What you'd take home", head, x.net >= 0 ? `That's after selling costs and paying off your loans, on a ${U(x.price)} sale.` : `The ${U(x.price)} sale doesn't cover the selling costs and loans.`, "good",
          `${U(x.price)} sale price, less ${U(x.costs)} in selling costs, less ${U(x.loans)} in loans.`) +
        hlBox("Costs to sell", `About ${about(x.costs)}`, `That's ${pct((+d.agentPct || 0) + (+d.otherPct || 0), 2)} of the price for commissions and other costs${+d.credit > 0 || +d.fix > 0 ? `, plus ${U((+d.credit || 0) + (+d.fix || 0))} in buyer credit, repairs and staging` : ""}.`) +
        hlBox("Loans paid off", U(x.loans), x.loans > 0 ? `That's your ${U(d.owed)} mortgage${+d.owed2 > 0 ? ` and ${U(d.owed2)} second loan or HELOC` : ""}. You'd also owe a little interest up to closing.` : "No loans to pay off") +
        hlBox("Tax check", tax, taxSub, "", "Gain is the sale price minus commissions, other selling costs, any buyer credit, what you paid and your improvements. Repairs and staging aren't counted. Up to $250,000 of gain, or $500,000 if married filing together, can be left out if you owned and lived in the home 2 of the last 5 years.");
      const rows = [["5% less", 0.95], ["Your price", 1], ["5% more", 1.05]].map(([n, f]) => [n, proceedsAt(d, +d.value * f)]);
      tb.innerHTML = `<thead><tr><th>Sale price</th><th>Costs to sell</th><th>Loans</th><th>You keep</th></tr></thead><tbody>
        ${rows.map(([n, r]) => `<tr${n === "Your price" ? ' class="strong"' : ""}><td>${U(r.price)} <span class="est">(${n.toLowerCase()})</span></td><td>${U(r.costs)}</td><td>${U(r.loans)}</td><td>${sgn(Math.round(r.net))}</td></tr>`).join("")}</tbody>`;
      setExample(sec, [
        `A sale price of ${U(x.price)}, which is your estimate and not an appraisal.`,
        `Commissions ${pct(+d.agentPct || 0, 2)} and other selling costs ${pct(+d.otherPct || 0, 2)} of the price, ${U(d.credit)} credit to the buyer and ${U(d.fix)} for repairs and staging.`,
        `Loan balances of ${U(x.loans)} as you typed them. Interest up to closing, escrow refunds and property tax credits are left out.`,
        "The tax check covers federal gain on a home only and is rough. Ask a tax professional."
      ]);
    };
    wireCalc(sec, d, compute, changed);
  }
}, {
  answer: "#prHl", moreText: "Add more details", main: ["value", "owed", "owed2"], empty: ["value", "owed", "owed2", "paid", "improve"], req: ["value", "owed"],
  ph: { value: "Your best estimate", owed: "From your statement", owed2: "Optional", paid: "Optional", improve: "Optional" },
  chips: (d) => [
    ["What could I buy next?", CALCS.proceeds.ask(d)],
    ["Buy before I sell?", "Can I buy my next home before I sell this one?"],
    ["How much down do I need?", "How much down payment would I need for my next home?"]
  ]
});

// Each calculator needs its own section on the page. Made here only if the page (or the draft base) hasn't already.
["moveup", "adu", "proceeds"].forEach((k) => {
  if (document.getElementById(k + "Sec")) return;
  const s = document.createElement("section"); s.id = k + "Sec"; s.className = "calc-pane"; s.hidden = true;
  const at = document.getElementById("whatIf"); if (at) at.before(s);
});
