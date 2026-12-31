/* DRAFT calculators, group 2: giftkids, famloan, inherited. See calcs-draft-base.js. */
// The workspace has no page section for a draft yet, so each draft file adds its own
["giftkids", "famloan", "inherited"].forEach((k) => {
  if (document.getElementById(k + "Sec")) return;
  const s = document.createElement("section"); s.id = k + "Sec"; s.className = "calc-pane"; s.hidden = true;
  const at = document.getElementById("whatIf"); if (at) at.before(s);
});

/* ---------- Help one child now and keep it fair ---------- */
const GIFTKIDS_FORM = 20000, GIFTKIDS_LIFE = 15480000; // 2027: yearly amount per giver per receiver; lifetime per giver

// The year savings hit zero (null if not within 40 years), and what's left after `years`
function giftkidsWalk(start, d) {
  let bal = Math.max(0, start), out = null, left = bal;
  const spend = +d.spend || 0;
  for (let y = 1; y <= 40; y++) {
    bal = Math.max(0, bal * (1 + (+d.growth || 0) / 100) - spend * growBy(d.spendUp, y - 1));
    if (out === null && spend > 0 && bal <= 0) out = y;
    if (y === +d.years) left = bal;
  }
  return { out, left };
}
function giftkidsAt(d) {
  const gift = +d.gift || 0, assets = +d.assets || 0, newPrice = +d.newPrice || 0, own = +d.own || 0, rate = +d.rate || 0;
  const K = Math.max(2, +d.kids || 2), years = +d.years || 20;
  const withGift = giftkidsWalk(assets - gift, d), without = giftkidsWalk(assets, d);
  const estate = withGift.left + (+d.homeEq || 0) * growBy(d.homeUp, years), giftGrown = gift * growBy(d.growth, years);
  const share = (counted) => {
    const base = (estate + counted) / K, helped = base - counted;
    return helped < 0 ? { helped: 0, others: estate / (K - 1), capped: true } : { helped, others: base, capped: false };
  };
  const loan0 = Math.max(0, newPrice - own), loan1 = Math.max(0, newPrice - own - gift);
  const limit = GIFTKIDS_FORM * (+d.givers || 1) * (+d.getters || 1);
  return {
    estate, giftGrown, even: share(0), flat: share(gift), grown: share(giftGrown),
    savingsNow: Math.max(0, assets - gift), savingsLeft: withGift.left, runOut: withGift.out, noGiftRunOut: without.out,
    loan0, loan1, pay0: pmtC(loan0, rate, 30), pay1: pmtC(loan1, rate, 30),
    down0: newPrice ? Math.min(100, own / newPrice * 100) : 0, down1: newPrice ? Math.min(100, (own + gift) / newPrice * 100) : 0,
    shortDown: newPrice > 0 && own / newPrice < 0.03, miGone: newPrice > 0 && loan0 / newPrice > 0.8 && loan1 / newPrice <= 0.8,
    limit, overLimit: Math.max(0, gift - limit), enough: gift <= assets
  };
}
// "at 6.5% · APR 6.612%" for a new 30-year purchase loan
const giftkidsApr = (loan, rate) => `${pct(rate)} · APR ${loan > LEND_FEES ? aprTxt(aprFixed(loan, rate, 30, LEND_FEES)) : "–"}`;

draftCalc("giftkids", {
  label: "Help one child now and keep it fair", rateKeys: ["rate"],
  title: () => "Help one child buy a home now, and keep it fair",
  intro: () => "See what a gift could do for your child today, whether your savings can spare it, and three ways families even things out later.",
  note: "Gift and fairness: savings grow at the yearly rate shown, minus what you take out, and never go below zero. What's left later is your savings plus your home equity grown at the rate shown. Income taxes, care costs, debts and estate costs are not included. Growth is an estimate, not a promise. " + NOT_ADVISOR,
  blank: () => ({ gift: "", assets: "", newPrice: "", homeEq: "", kids: 2, own: "", rate: "", spend: 0, spendUp: 3, growth: 4, homeUp: 3, years: 20, givers: 2, getters: 1 }),
  ask: (d) => askCut(`I used your gift calculator. We may give one child ${usd.format(+d.gift || 0)} toward a ${usd.format(+d.newPrice || 0)} home. What does the loan need to see for a gift?`),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>The gift and the home</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Gift you're thinking about", "gift", d, { pre: "$", step: 5000, help: "Money you'd give your child toward a home, with no repayment expected." })}
        ${numIn("Your savings and investments", "assets", d, { pre: "$", step: 10000, help: "What you have saved today, before the gift. Leave out the home you live in." })}
        ${numIn("Price of your child's home", "newPrice", d, { pre: "$", step: 5000, help: "The price of the home your child hopes to buy. An estimate is fine." })}
        ${amtIn("Their own down payment money", "own", d, { step: 1000, opt: true, help: "Optional. What your child can put down without your gift." })}
        ${numIn("Your home's value minus what you owe", "homeEq", d, { pre: "$", step: 10000, opt: true, help: "Optional. Your equity: what your home is worth, less any loans on it." })}
        ${askSeg("How many children do you have?", "kids", d, [[2, "2"], [3, "3"], [4, "4"], [5, "5"], [6, "6"]], "The number of people who would share what you leave, counting the one you're helping.")}
      </div>
      <div class="calc-head"><h2>Your savings over time</h2></div>
      <div class="panel fields calc-in">
        ${numIn("What you take out of savings each year", "spend", d, { pre: "$", step: 1000, help: "What you spend from savings in a year, beyond your income. Use 0 if you don't take any out." })}
        ${numIn("That amount rises each year by", "spendUp", d, { suf: "%", step: 0.5, help: "Prices tend to go up over time. We start at 3%." })}
        ${numIn("Savings grow each year by", "growth", d, { suf: "%", step: 0.5, min: -10, help: "An estimate, not a promise. We start at 4%. Try a lower number too." })}
        ${numIn("Your home's value grows each year by", "homeUp", d, { suf: "%", step: 0.5, min: -10, help: "An estimate, not a promise. We start at 3%." })}
        ${askSeg("Who is giving?", "givers", d, [[1, "One of us"], [2, "Two of us"]], "Each giver has their own yearly gift amount for tax forms.")}
        ${askSeg("Who receives it?", "getters", d, [[1, "Just our child"], [2, "Our child and their partner"]], "Each person who receives a gift has their own yearly amount.")}
        ${numIn("Rate on your child's loan", "rate", d, { suf: "%", step: 0.125, help: RATE_HELP })}
      </div>
      ${RATE_ASK("what the gift could do")}
      <div class="results-head"><h2>Today</h2><div><span class="seg-label">Looking ahead</span>${segIn("years", d, [5, 10, 20, 30], "yrs")}</div></div>
      <div class="highlights" id="gkHl"></div>
      <div class="results-head"><h2 id="gkH">Three ways to keep it fair</h2></div>
      <div class="table-wrap"><table id="gkTable"></table></div>
      <p class="fine" id="gkFair"></p>
      <details class="good-know"><summary>Good to know</summary><ul>
        <li>If you want the gift counted later, write it into your will or trust. An estate attorney can help.</li>
        <li>Giving cash is different from giving a house. A gifted house generally keeps your cost basis, while an inherited one generally resets to its value at the date of death. Ask a tax professional.</li>
        <li>The lender will ask for a gift letter: a signed note saying no repayment is expected.</li>
        <li>Think about future health and care costs before you give. They aren't counted here.</li>
        <li>Helping with a loan instead of a gift works differently. See the family loan calculator.</li>
      </ul></details>
      ${EX_BOX}`;
    const raw = d, compute = (d = amtsOf("giftkids", raw, sec)) => {
      const hl = sec.querySelector("#gkHl"), tb = sec.querySelector("#gkTable"), fair = sec.querySelector("#gkFair"), has = rateIs(d.rate);
      rateGate(sec, has);
      if (!has || !(+d.gift > 0) || !(+d.newPrice > 0) || d.assets === "") { hl.innerHTML = tb.innerHTML = fair.innerHTML = ""; setExample(sec, []); return; }
      const x = giftkidsAt(d), gift = +d.gift, price = +d.newPrice, rate = +d.rate, Y = +d.years;
      sec.querySelector("#gkH").textContent = `Three ways to keep it fair, ${Y} years from now`;
      if (!x.enough) {
        hl.innerHTML = hlBox("Can you spare it?", "The gift is more than your savings", `You entered ${usd.format(gift)} to give and ${usd.format(+d.assets || 0)} saved. Try a smaller gift to see the rest.`, "good");
        tb.innerHTML = fair.innerHTML = ""; setExample(sec, ["The gift can't be more than the savings you entered."]); return;
      }
      const after = x.loan1 > 0 ? `${usd.format(x.pay1)}/mo at ${giftkidsApr(x.loan1, rate)}` : "no loan payment, because the gift and their money cover the price";
      const before = x.loan0 > 0 ? `${usd.format(x.pay0)}/mo at ${giftkidsApr(x.loan0, rate)}` : "no loan";
      const miTxt = x.miGone && x.loan1 > 0 ? " It also gets them to 20% down, so mortgage insurance isn't usually needed." : "";
      const extra = x.down1 >= 100 && gift > price - (+d.own || 0) ? ` The gift is more than they need for this home.` : "";
      let first;
      if (x.loan0 <= 0) first = hlBox("For your child today", "They could already pay cash", "Their own money covers the price on these numbers.", "good");
      else if (x.shortDown) first = hlBox("For your child today", "It could be the down payment", `Without it they may not have enough down, though some loans need little or nothing down. With the gift: ${after}.${miTxt}${extra}`, "good");
      else first = hlBox("For your child today", `${usd.format(x.pay0 - x.pay1)}/mo lower payment`, `With the gift: ${after}. Without it: ${before}.${miTxt}${extra}`, "good",
        "Principal and interest on a 30-year fixed loan. Property taxes, homeowners insurance and any mortgage insurance are extra. Whether they can get the loan depends on their credit, income and the property.");
      let lasts;
      if (!(+d.spend > 0)) lasts = "To see how long it lasts, add what you take out of savings each year.";
      else if (x.runOut === null) lasts = "With what you take out, it lasts more than 40 years on these numbers.";
      else lasts = `With what you take out, it lasts until year ${x.runOut}. Without the gift, ${x.noGiftRunOut === null ? "it lasts more than 40 years" : x.noGiftRunOut === x.runOut ? `also year ${x.noGiftRunOut}` : `until year ${x.noGiftRunOut}`}.`;
      const life = GIFTKIDS_LIFE * (+d.givers || 1);
      const form = !x.overLimit ? hlBox("Gift tax form", "Likely none", `Within the ${usd.format(x.limit)} that can be given this way in 2027. Ask a tax professional.`)
        : x.overLimit > life ? hlBox("Gift tax", "Ask a tax professional", `This is past the lifetime amount of ${usd.format(life)}, so tax may be owed.`)
        : hlBox("Gift tax form", "Likely a form, not a bill", `The gift is ${usd.format(x.overLimit)} over the ${usd.format(x.limit)} yearly amount for 2027. That usually means filing Form 709. Tax is generally not owed until gifts pass ${usd.format(GIFTKIDS_LIFE)} per giver in a lifetime. Ask a tax professional.`);
      hl.innerHTML = first + hlBox("Can you spare it?", `${usd.format(x.savingsNow)} left in savings`, `${lasts}`, "", "Savings minus the gift, then grown each year at your rate, minus what you take out. Health and care costs aren't counted. We look ahead up to 40 years.") + form;
      const row = (name, r) => `<tr><td>${name}</td><td>${usd.format(r.helped)}</td><td>${usd.format(r.others)}</td></tr>`;
      tb.innerHTML = `<thead><tr><th>Way to split</th><th>The child you help now inherits</th><th>Each other child inherits</th></tr></thead><tbody>
        ${row("Split what's left evenly", x.even)}${row(`Count the gift as ${usd.format(gift)}`, x.flat)}${row(`Count the gift plus its growth (${usd.format(x.giftGrown)})`, x.grown)}</tbody>`;
      fair.innerHTML = `In every row, the child you help also had the ${usd.format(gift)} up front. None of these is the right answer. Families choose different ones.` +
        (x.estate > 0 && (x.flat.capped || x.grown.capped) ? " Where the child you help shows $0, the gift is already more than an equal share. These numbers don't have them paying any back." : "") +
        (x.estate <= 0 ? " On these numbers there is nothing left to split by then." : ` What's left to split after ${Y} years: about ${about(x.estate)}.`);
      setExample(sec, estLines(d, [
        x.loan1 > 0 || x.loan0 > 0 ? `Your child's loan: 30-year fixed at the ${pct(rate)} rate you entered. Without the gift ${usd.format(x.loan0)}, with it ${usd.format(x.loan1)}. APR counts ${usd.format(LEND_FEES)} in lender fees. Taxes, insurance and mortgage insurance are extra.` : "Their own money covers the price, so there is no loan.",
        `Savings grow ${pct(+d.growth || 0, 2)} a year; you take out ${usd.format(+d.spend || 0)} the first year, rising ${pct(+d.spendUp || 0, 2)} a year. Home equity of ${usd.format(+d.homeEq || 0)} grows ${pct(+d.homeUp || 0, 2)} a year. Growth is an estimate, not a promise.`,
        "Selling costs, income and estate taxes, debts, care costs and the cost of settling an estate are not included."
      ]));
    };
    wireCalc(sec, d, compute, changed);
    wireEstimates(sec, d, EST_KIND.giftkids);
  }
}, {
  answer: "#gkHl", main: ["gift", "assets", "newPrice", "own", "homeEq", "spend", "kids", "rate"], empty: ["gift", "assets", "newPrice", "homeEq", "own"], req: ["gift", "assets", "newPrice"],
  ph: { gift: "What you'd give", assets: "Before the gift", newPrice: "An estimate is fine", own: "Optional", homeEq: "Optional" },
  chips: (d) => [
    ["How does a gift letter work?", `We may give our child ${usd.format(+d.gift || 0)} for a down payment. What does the lender need for a gift letter?`],
    ["Gift or family loan?", "What is the difference for a mortgage between giving our child down payment money and lending it to them?"],
    ["What could they qualify for?", `Our child is looking at a ${usd.format(+d.newPrice || 0)} home. What would they need to get pre-approved?`]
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
        ? hlBox("Sell it", `Selling gives you about ${about(x.sellShare)} now`, `${owners > 1 ? `That's your share, split ${owners} ways, after` : "That's after"} ${sellCostTxt(d, value)}${owed > 0 ? ", and paying off the loan" : ""}. Taxes and estate costs aren't counted.`, "good")
        : hlBox("Sell it", `Selling would come up about ${about(-x.sellShare)} short`, `The loan and selling costs add up to more than the home would bring${owners > 1 ? ". This is your share of the gap" : ""}. An attorney can tell you who would owe it.`, "good");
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
