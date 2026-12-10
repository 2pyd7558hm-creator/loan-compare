/* "Should I pay points?" (David 2026-12-09): one amount of cash, three places it could go.
   Pay points for a lower rate, keep it in savings, or pay it toward the loan right after closing.
   The person says how long they'll own the home and whether they might refinance; the loan ends at whichever comes first.
   We never predict future rates: a refinance simply ends this loan (the new loan starts over).
   Money ahead = how much less each choice costs by then than leaving the cash in checking at the no-points rate.
   Cost = points paid + interest - savings earnings. Principal paid down is the person's either way.
   Mortgage insurance is left out (David 2026-12-09): it depends on the loan type (FHA's doesn't come off at 20%), so a
   default would mislead. When the cash would get a buyer to 20% down, a taped note mentions it instead, and the chat
   can explain options such as single-premium mortgage insurance. Website (tool=points, site=new) and the staff workspace's Add a calculator menu. */

SITE_PREVIEW.push("points");
SITE_LABEL.points = "Should I pay points?";
BUBBLES.push(["points", "Should I pay points?"]);

// Month by month: interest and mortgage insurance paid by month m (m = 1..months), with an optional lump paid right after closing
function ptsRun(loan, ratePct, years, months, o = {}) {
  const r = ratePct / 1200, p = pmtC(loan, ratePct, years), price = o.price || 0, mi = o.mi || 0;
  const hasMI = mi > 0 && price > 0 && loan / price > 0.8;
  let b = Math.max(0, loan - (o.lump || 0)), sched = loan, int = 0, ins = 0, miEnd = 0, miOn = hasMI;
  const intAt = [0], miAt = [0];
  for (let m = 1; m <= months; m++) {
    if (miOn && (b <= price * 0.8 || sched <= price * 0.78)) { miOn = false; miEnd = m; }
    if (miOn) ins += loan * mi / 1200;
    if (b > 0.005) { const i = b * r; int += i; b -= Math.min(p - i, b); }
    sched -= Math.min(p - sched * r, sched);
    intAt.push(int); miAt.push(ins);
  }
  return { pay: p, intAt, miAt, miEnd: hasMI ? miEnd : 0, hasMI };
}

const PTS_YEARS = [1, 2, 3, 5, 7, 10, 15, 30];
const PTS = {
  label: "Should I pay points?", tag: "Should I pay points?", rateKeys: ["rateNo", "rateYes"],
  title: () => "Should I pay points, or keep the cash?",
  intro: () => "Paying points lowers your rate, but only pays off if you keep the loan long enough. Tell us how long you'll own the home and whether you might refinance, and see what that cash does best: points, savings or an extra payment on the loan.",
  note: "Should I pay points: compares three uses of the same cash by the time you sell or refinance. Cost = points paid + interest, less what savings would earn. Principal you pay down is yours either way. Payments are principal and interest on a fixed-rate loan; mortgage insurance, taxes and homeowners insurance are left out. Future rates are not predicted.",
  // Down payment starts empty on the website; from a client's Loan comparison in the staff workspace it carries over (David 2026-12-09)
  blank: (b = {}) => ({ price: b.price || "", downPct: b.price && b.downPct != null ? b.downPct : "", term: [15, 20, 30].includes(+b.term) ? +b.term : 30, rateNo: b.rate || "", rateYes: "", cost: "", ownYrs: 10, refi: 0, save: 2 }),
  ask: (d) => askCut(`I could pay ${usd.format(ptsCash(d))} in points to lower my rate from ${pct(+d.rateNo || 0)} to ${pct(+d.rateYes || 0)} on a ${usd.format(ptsLoan(d))} loan. I plan to own the home about ${d.ownYrs} years${+d.refi ? ` and might refinance in about ${d.refi} year${+d.refi === 1 ? "" : "s"}` : ""}. Should I pay the points or keep the cash?`),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>Your loan and the points</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Home price", "price", d, { pre: "$", step: 5000 })}
        ${amtIn("Down payment", "downPct", d, { help: "What you plan to put down: a dollar amount (like 50,000) or a percent of the price (like 10). Don't count the cash you're deciding about: we compare it as a bigger down payment below." })}
        ${numIn("Rate with no points", "rateNo", d, { suf: "%", step: 0.125, help: "Rate you'd get without paying points." })}
        ${numIn("Rate with points", "rateYes", d, { suf: "%", step: 0.125, help: "Lower rate you'd get by paying points." })}
        ${amtIn("Cost of the points", "cost", d, { help: "What the points cost: in dollars (like 4,000) or in points (like 1). One point is 1% of the loan. This is the cash you're deciding about. We compare paying the points with three other things that cash could do." })}
        ${termIn(d, [[30, "30 years"], [20, "20 years"], [15, "15 years"]])}
        <div class="f wide pts-q"><span class="lab">How long will you own the home?${infoBtn("How long will you own the home")}</span>${segIn("ownYrs", d, [3, 5, 7, 10, 15, 30], "yrs")}<input type="hidden" data-k="ownYrs">${helpBox("Your best guess. If you sell, the loan is paid off and the points stop working for you.")}</div>
        <div class="f wide pts-q"><span class="lab">Might you refinance?${infoBtn("Might you refinance")}</span><div class="seg" data-seg="refi" role="group">${[[0, "Not planning to"], [1, "In 1 yr"], [2, "In 2 yrs"], [3, "In 3 yrs"], [5, "In 5 yrs"]].map(([v, t]) => `<button type="button" data-v="${v}" aria-pressed="${+d.refi === v}">${t}</button>`).join("")}</div><input type="hidden" data-k="refi">${helpBox("If rates drop, many people refinance to a lower rate. A refinance pays off this loan and starts a new one, so the points you paid now stop working for you then. We don't guess where rates will go: pick when you think you might.")}</div>
        ${numIn("Savings account earns", "save", d, { suf: "% / yr", step: 0.25, help: "What the cash would earn if you kept it. We start at 2%, about what a savings account pays. Change it if your money earns more." })}
      </div>
      <div class="rate-ask" data-rateask hidden><b>Type both rates above to compare.</b></div>
      <div class="results-head"><h2>What your cash does best</h2></div>
      <div class="highlights" id="ptHl"></div>
      <div class="pts-note" id="ptNote"></div>
      <div class="results-head"><h2>Money ahead, by when the loan ends</h2></div>
      <p class="pts-sub">How much less each choice costs than leaving the cash in checking. The best choice in each row is highlighted.</p>
      <div class="table-wrap"><table id="ptTable"></table></div>
      ${EX_BOX}`;
    const compute = () => {
      // Down payment and points: dollars or percent, figured out from what was typed (David 2026-12-09)
      const price = +d.price || 0, dn = ptsDown(d), loan = ptsLoan(d), term = +d.term || 30, rA = +d.rateNo || 0, rB = +d.rateYes || 0;
      amtShow(sec, "downPct", dn.blank || !price ? "" : dn.unit === "pct" ? `= ${usd.format(dn.usd)}` : `= ${pct(dn.pct, 1)} of the price`,
        dn.blank || !price ? "" : dn.usd > price ? "That's more than the home price. Please check this number." : dn.unit === "pct" && dn.num > 100 ? "That's more than 100%. Please check this number." :
        dn.guessed && dn.unit === "usd" && dn.num < 1000 ? `Did you mean $${dn.num.toLocaleString("en-US")} down? Please check this number.` : "");
      const pc = ptsPts(d), cash = pc.usd;
      amtShow(sec, "cost", pc.blank || !loan ? "" : pc.unit === "pct" ? `= ${usd.format(cash)} (${+pc.num.toFixed(3)} point${pc.num === 1 ? "" : "s"})` : `= ${+(cash / loan * 100).toFixed(3)} point${+(cash / loan * 100).toFixed(3) === 1 ? "" : "s"}`,
        pc.blank || !loan ? "" : pc.guessed && pc.num > 5 && pc.num < 500 ? `Is that $${pc.num.toLocaleString("en-US")} or ${pc.num} points? Type the dollar amount (like 4,000) or the points (like 1.5).` : cash > loan * 0.025 + 0.5 ? "That's more than 2.5 points, which is a lot. Worth double-checking your quote." : "");
      const has = rateIs(d.rateNo) && rateIs(d.rateYes); rateGate(sec, has);
      const hl = sec.querySelector("#ptHl"), tb = sec.querySelector("#ptTable");
      if (!has || !(loan > 0) || !(cash > 0)) { hl.innerHTML = ""; tb.innerHTML = ""; setExample(sec, ["Type the home price, both rates and the cost of the points to compare."]); return; }
      const N = term * 12, mi = 0, save = (+d.save || 0) / 100;
      const own = +d.ownYrs || 10, refi = +d.refi || 0, yrs = refi && refi < own ? refi : own, H = Math.min(yrs * 12, N);
      const base = ptsRun(loan, rA, term, N, { price, mi }), pts = ptsRun(loan, rB, term, N, { price, mi }), xtra = ptsRun(loan, rA, term, N, { price, mi, lump: cash });
      const baseCost = (m) => base.intAt[m] + base.miAt[m];
      const ahead = {
        pts: (m) => baseCost(m) - (cash + pts.intAt[m] + pts.miAt[m]),
        save: (m) => cash * (Math.pow(1 + save, m / 12) - 1),
        xtra: (m) => baseCost(m) - (xtra.intAt[m] + xtra.miAt[m])
      };
      const NAMES = { pts: "Pay the points", save: "Keep it in savings", xtra: "Pay it toward the loan" };
      const ING = { pts: "paying the points", save: "keeping it in savings", xtra: "paying it toward the loan" };
      const best = (m) => Object.keys(ahead).reduce((a, k) => ahead[k](m) > ahead[a](m) ? k : a, "pts");
      const paySave = base.pay - pts.pay, payback = paySave > 0 ? Math.ceil(cash / paySave) : null;
      let be = null; if (rB < rA) for (let t = 1; t <= N; t++) if (ahead.pts(t) >= 0) { be = t; break; }
      const when = (t) => t < 24 ? `${t} months` : `about ${(t / 12).toFixed(1).replace(/\.0$/, "")} years`;
      const yTxt = `${yrs} year${yrs === 1 ? "" : "s"}`, why = refi && refi < own ? `you refinance in about ${yTxt}` : `you sell in about ${yTxt}`;
      const b = best(H), runner = Object.keys(ahead).filter((k) => k !== b).reduce((a, k) => ahead[k](H) > ahead[a](H) ? k : a, b === "pts" ? "save" : "pts");
      const gap = ahead[b](H) - ahead[runner](H);
      // The answer: a traffic light for paying points, then the plain words
      const bestOther = (m) => Object.keys(ahead).filter((k) => k !== "pts").reduce((a, k) => ahead[k](m) > ahead[a](m) ? k : a, "save");
      const lightAt = (m) => ahead.pts(m) < 0 ? "red" : ahead.pts(m) - ahead[bestOther(m)](m) > cash * 0.15 ? "green" : "yellow";
      const pH = ahead.pts(H), other = bestOther(H), ownH = Math.min(own * 12, N);
      // A refinance only happens if rates drop enough, so "might refinance" is uncertain (David 2026-12-09): when the answer
      // differs between refinancing then and keeping the loan as long as they own the home, it's a judgment call, not red or green.
      const refiPlan = refi && refi < own, split = refiPlan && lightAt(H) !== lightAt(ownH);
      const light = split ? "yellow" : lightAt(H);
      const LIGHT = { red: "Not worth it", yellow: "Judgment call", green: "Yes, makes sense" };
      let verdict;
      // Refinance answer laid out as two cases (David 2026-12-10): keep the loan as planned, or refinance
      const caseTxt = (m) => ahead.pts(m) >= 0 ? `paying points saves you about <b>${usd.format(ahead.pts(m))}</b>.` : `you'd lose about <b>${usd.format(-ahead.pts(m))}</b> on the points.`;
      if (split) verdict = `<b>It depends on whether you refinance.</b> ${be ? `Points pay for themselves in ${when(be)}.` : "Points don't pay for themselves within the loan term."}<ul class="pts-cases"><li><b>Keep this loan ${own} years</b> (as you plan): ${caseTxt(ownH)}</li><li><b>Refinance in about ${yTxt}:</b> ${caseTxt(H)}</li></ul>You'd only refinance if rates drop enough to cover the costs, and on a bigger loan a smaller drop does it. If you're fairly sure you'll refinance, keep your cash.`;
      else if (light === "red") verdict = `Hold onto your cash: there are better uses for it. Points don't pay off until ${be ? when(be) : "after the term"}, and ${why}. ${ING[b][0].toUpperCase() + ING[b].slice(1)} leaves you about ${usd.format(ahead[b](H) - pH)} ahead of paying points.`;
      else if (light === "green") verdict = `Points pay off after ${when(be)}, and you'd keep the loan ${yTxt}. Paying them leaves you about ${usd.format(pH - ahead[other](H))} ahead of the next best choice, ${ING[other]}.`;
      else verdict = `It's close. Points pay off after ${be ? when(be) : "a while"}, and ${why}. ${b === "pts" ? `Paying them comes out only about ${usd.format(pH - ahead[other](H))} ahead of ${ING[other]}` : `${ING[b][0].toUpperCase() + ING[b].slice(1)} comes out about ${usd.format(ahead[b](H) - pH)} ahead of paying points`}, so it depends on whether you'd rather lower the payment or keep the cash.`;
      const refiLine = refi && refi < own ? ` When you refinance, this loan ends and the new loan starts over, so points paid now stop working for you then. Cash you kept could go toward the new loan's costs or points instead.` : "";
      const verdictHelp = `<b>Not worth it:</b> the loan ends or is refinanced before you break even on the points. <b>Judgment call:</b> points come out ahead, but not by much, or the answer changes depending on whether you refinance. <b>Yes, makes sense:</b> points clearly come out on top.<br><br><b>Methodology:</b> We follow your cash until this loan ends (${why}). We estimate your savings earn ${pct(+d.save || 0, 2)} a year (change it under Adjust loan details). For each choice we add up the points paid and interest, take off what savings would earn, and compare with leaving the cash in checking. Principal you pay down is yours either way, so it isn't a cost.${refiLine} Rates in the future aren't predicted.<br><br><b>Things to try:</b> tap other years for owning the home or refinancing to see where the answer changes.`;
      const ptsHelp = `Two ways to count it. <b>Payment method:</b> ${usd.format(cash)} ÷ ${usd2(paySave)} lower payment = ${payback ? when(payback) : "never"}. That's when the lower payment has paid back the points in cash. <b>Counting everything:</b> at the lower rate more of each payment goes to principal, so you're truly ahead ${be ? `after ${when(be)}` : "only after the term"}, counting the interest saved and the faster paydown. The table below also counts what the cash could have earned in savings. The extra paydown is real, but you only get it back when you sell or refinance.`;
      const saveHelp = `Cash kept in savings earns about ${pct(+d.save || 0, 2)} a year, and it stays yours: for emergencies, repairs, or the costs of a future refinance. Many people keep this cash if they think they may refinance or move in the next few years.`;
      const xtraHelp = `<b>Extra payment right after closing:</b> the ${usd.format(cash)} goes straight to the loan balance. The payment stays the same, but you pay less interest and the loan is paid off sooner. The cash becomes equity: you can't spend it again without selling or borrowing.`;
      hl.innerHTML =
        hlBox(refiPlan ? `Paying points, maybe refinancing in ${yTxt}` : `Paying points, keeping the loan ${yTxt}`, `<span class="tl tl-${light}">${LIGHT[light]}</span>`, verdict, "good pts-answer", verdictHelp) +
        hlBox("Paying points", be ? `Pays off in ${when(be)}` : "Doesn't pay off", `${usd2(paySave)}/mo lower payment<br>${pct(rB)} rate · APR ${aprTxt(aprFixed(loan, rB, term, cash))}<br>by year ${yrs}: ${aheadTxt(ahead.pts(H))}`, "", ptsHelp) +
        hlBox("Keeping the cash", `${usd.format(Math.max(0, ahead.save(H)))} earned`, `If you keep the ${usd.format(cash)} in savings at ${pct(+d.save || 0, 2)} a year, you'd earn about ${usd.format(Math.max(0, ahead.save(H)))} by year ${yrs}, and the ${usd.format(cash)} is still yours.`, "", saveHelp) +
        hlBox("Extra payment", aheadTxt(ahead.xtra(H)), `by year ${yrs}, mostly interest saved: same payment, paid off sooner`, "", xtraHelp);
      // Another way to use this cash: only when it would get them to 20% down (mortgage insurance, depending on the loan type)
      const dnPct = price > 0 ? (price - loan) / price * 100 : 0, reach = price > 0 && dnPct < 20 && (price - loan + cash) / price >= 0.2 - 1e-9;
      sec.querySelector("#ptNote").innerHTML = reach ? `<div class="dyk"><span class="tape" aria-hidden="true"></span><div class="paper"><h3>Another way to use this cash</h3><p>With ${pct(dnPct, 1)} down, this ${usd.format(cash)} could get you to 20% down, which can mean no mortgage insurance on a conventional loan. Ask us how that compares with paying points.</p></div></div>` : "";
      const rows = PTS_YEARS.filter((y) => y <= term).concat(PTS_YEARS.includes(yrs) ? [] : [yrs]).sort((a, z) => a - z);
      tb.innerHTML = `<thead><tr><th>If the loan ends in</th>${Object.values(NAMES).map((n) => `<th>${n}</th>`).join("")}</tr></thead><tbody>
        ${rows.map((y) => { const m = y * 12, w = best(m);
          return `<tr${y === yrs ? ' class="strong"' : ""}><td>${y} year${y === 1 ? "" : "s"}</td>${Object.keys(NAMES).map((k) => `<td class="${k === w ? "best" : ""}">${aheadTxt(ahead[k](m))}</td>`).join("")}</tr>`; }).join("")}</tbody>`;
      setExample(sec, [
        `A ${usd.format(price)} home with ${pct(price ? (price - loan) / price * 100 : 0, 1)} down: a ${usd.format(loan)} ${term}-year fixed loan at the ${pct(rA)} rate you entered (${usd2(base.pay)}/mo principal and interest, APR ${aprTxt(aprFixed(loan, rA, term, 0))}), or ${pct(rB)} with ${usd.format(cash)} in points (${usd2(pts.pay)}/mo, APR ${aprTxt(aprFixed(loan, rB, term, cash))}).`,
        `Savings earn ${pct(+d.save || 0, 2)} a year. Mortgage insurance isn't included; with less than 20% down, a loan may have it, depending on the loan type.`,
        "Each APR counts the points as a finance charge. Taxes, insurance and closing costs other than points are left out because they're the same for every choice.",
        "These are the rates you typed, not offers from us. Future rates aren't predicted. To see what we can do, use the \"Let's chat about it\" button."
      ]);
    };
    wireCalc(sec, d, compute, changed);
  }
};
const ptsDown = (d) => amtRead(d.downPct, +d.price || 0, 100, d.downUsd);
const ptsLoan = (d) => Math.max(0, (+d.price || 0) - Math.min(+d.price || 0, ptsDown(d).usd));
const ptsPts = (d) => amtRead(d.cost, ptsLoan(d), 5, d.costPts === undefined ? undefined : +d.costPts ? 0 : 1);
const ptsCash = (d) => ptsPts(d).usd;
const ptsUnder20 = (d) => +d.price > 0 && ptsLoan(d) / +d.price > 0.8;
const aheadTxt = (v) => Math.abs(v) < 1 ? "$0" : v > 0 ? `${usd.format(v)} ahead` : `${usd.format(-v)} behind`;

Object.assign(CALCS, { points: PTS });
Object.assign(COMPACT, {
  points: {
    answer: "#ptHl", chatTitle: "Explain it to me", main: ["price", "downPct", "rateNo", "rateYes", "cost", "ownYrs", "refi"], empty: ["price", "downPct", "cost"], req: ["price", "downPct", "rateNo", "rateYes", "cost"],
    ph: { price: "Home price", downPct: "Like 50,000 or 10%", rateNo: "From your quote", rateYes: "From your quote", cost: "Like 4,000 or 1 point" },
    chips: (d) => [
      ["Why this answer?", ptsUnder20(d) ? "Explain what the math says for my numbers and why points do or don't make sense. I'm under 20% down, so also cover my mortgage insurance options." : "Explain what the math says for my numbers on this calculator, and why paying points does or doesn't make sense for me."],
      ["What if I refinance later?", "If I might refinance in a couple of years, does paying points still make sense?"],
      ["Points or a bigger down payment?", `Is it better to use ${usd.format(ptsCash(d))} for points or for a bigger down payment?`]
    ]
  }
});
