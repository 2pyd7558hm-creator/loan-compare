/* DRAFT calculator, group 6: vadebt. First idea and the rework both David, 2026-12-31: "I have a list of this number of debts, how do I get them
   all into the home, stay under the 4% limit, keep my debt to income below some number (55%?) and ensure that I can buy the home." The person moves
   the appraisal up or down and switches debts in or out; the checks follow. Loaded only by name (see calcs-draft-base.js). Rules checked 2026-12-31:
   - va.gov, "VA funding fee and loan closing costs": seller concessions can't be more than 4% of the home's reasonable value (the VA Notice
     of Value). They include credits for the funding fee, debt payoff and prepaid hazard insurance. Credits for closing costs have no VA limit.
     VA Pamphlet 26-7, chapter 8, topic 5: "payoff of credit balances or judgments on behalf of the buyer" is a concession; usual closing costs aren't.
   - Funding fee (va.gov, since April 7, 2023): first use 2.15%, used before 3.3%, 1.5% with 5% down, 1.25% with 10% down, none if exempt.
   - 38 CFR 36.4340: 41% debt-to-income is the standard, not a maximum. Above it a loan can still be approved with a written reason and a second look,
     which isn't needed when residual income beats VA's table by 20%. Table below = loans of $80,000 and up, (e)(2). The 55% is David's guide, not VA's.
   - Residual income takes off taxes, the house payment, debts, and upkeep and utilities at 14 cents a square foot (VA Pamphlet 26-7, chapter 4). */
const VA_CAP = 4, VD_ROWS = 8, VA_STD_DTI = 41, VA_SQFT = 0.14;
const VA_LEFT = { 1: ["West", 491, 823, 990, 1117, 1158], 2: ["South", 441, 738, 889, 1003, 1039], 3: ["Midwest", 441, 738, 889, 1003, 1039], 4: ["Northeast", 450, 755, 909, 1025, 1062] };
const vaLeft = (region, n) => { const t = VA_LEFT[region] || VA_LEFT[1]; return t[Math.min(5, Math.max(1, n))] + 80 * Math.max(0, Math.min(7, n) - 5); };
Object.assign(GUARD_MAX_PCT, { maxDti: 100, taxPay: 60 }); // 55% is a real answer here, not a slip for 5.5%
const vdPrice = (d) => +d.price || 0;
AMTS.vadebt = { downPct: amtOf("pct", 100, "the asking price", vdPrice, { max: 100 }), cc: amtOf("usd", 10, "the asking price", vdPrice, { max: 10 }), sellPct: A_SELL(vdPrice) };
DRAFT_SAMPLES.vadebt = { price: 500000, appr: 530000, income: 120000, rate: 6.625, n0: "Credit card", b0: 12000, m0: 360, n1: "Car loan", b1: 19000, m1: 420, n2: "Personal loan", b2: 8000, m2: 250, n3: "Store card", b3: 6000, m3: 180 };

const vdVal = (d) => +d.appr > 0 ? +d.appr : vdPrice(d);
const vdList = (d) => (d.debts || []).map((x, i) => ({ i, name: String(x.name || "").trim() || `Debt ${i + 1}`, bal: +x.bal || 0, pay: +x.pay || 0, on: x.payoff !== false })).filter((x) => x.bal > 0 || x.pay > 0);

/* One plan: which debts the seller pays off (a list of row numbers), what it's appraised for and the offer. Without an offer it finds the one where
   the seller keeps what a plain offer at the asking price would leave them, rounded up to the next $100. */
function vdPlan(d, ids, value, offer) {
  const list = vdList(d), inn = list.filter((x) => ids.includes(x.i)), out = list.filter((x) => !ids.includes(x.i)), sum = (l, k) => l.reduce((a, x) => a + x[k], 0);
  const ask = vdPrice(d), s = (+d.sellPct || 0) / 100, cc = inn.length ? +d.cc || 0 : 0, W = sum(inn, "bal"), down = ask * (+d.downPct || 0) / 100;
  const base = (P) => Math.max(0, Math.min(P, value) - down), feePct = (P) => { const dp = P > 0 ? down / P * 100 : 0; return +d.fee === 3 ? 0 : dp >= 10 ? 1.25 : dp >= 5 ? 1.5 : +d.fee === 2 ? 3.3 : 2.15; };
  const feeAt = (P) => base(P) * feePct(P) / 100, sellerFee = (P) => inn.length && +d.feeBy === 2 ? feeAt(P) : 0;
  let P = ask;
  if (offer) P = offer; else if (inn.length) { for (let k = 0; k < 60; k++) P = (ask * (1 - s) + W + cc + sellerFee(P)) / (1 - s); P = Math.ceil(P / 100 - 1e-6) * 100; }
  const fee = feeAt(P), sf = sellerFee(P), loan = base(P) + fee - sf, rate = +d.rate || 0, pi = rate > 0 ? pmtC(loan, rate, 30) : 0;
  const extras = ((+d.taxes || 0) + (+d.insurance || 0)) / 12 + (+d.hoa || 0), house = pi + extras, kept = sum(out, "pay"), total = house + kept, inc = (+d.income || 0) / 12;
  const cap = value * VA_CAP / 100, costs = P * s, net = P - costs - W - cc - sf, dti = inc > 0 && pi > 0 ? total / inc * 100 : null;
  const n = Math.round(+d.fam || 0), left = n > 0 && dti !== null ? inc * (1 - (+d.taxPay || 0) / 100) - total - (+d.sqft || 0) * VA_SQFT : null;
  return { ids, inn, out, P, value, W, cc, fee, feePct: feePct(P), sellerFee: sf, cap, used: W + sf, down, loan, pi, extras, house, kept, gone: sum(inn, "pay"), total, dti, costs, net, leftBal: sum(out, "bal"),
    gap: Math.max(0, P - value), left, need: n > 0 ? vaLeft(+d.region || 1, n) : 0, okCap: W + sf <= cap + 0.5, okVal: P <= value + 0.5, okDti: dti === null || dti <= (+d.maxDti || 0) + 1e-9, more: net - ask * (1 - s) };
}
// The debts that free up the most each month and still pass. pick(ids) makes the plan to test; a plan over the debt-to-income limit is used only when none passes
function vdBest(ids, pick) {
  let best = null, soft = null; const beats = (a, b) => !b || a.gone > b.gone + 0.001 || (Math.abs(a.gone - b.gone) < 0.001 && a.W > b.W);
  for (let m = 1; m < 1 << ids.length; m++) { const p = pick(ids.filter((_, i) => m >> i & 1)); if (!p || !p.okCap || !p.okVal || p.W <= 0) continue; if (p.okDti) { if (beats(p, best)) best = p; } else if (beats(p, soft)) soft = p; }
  return best || soft;
}
function vadebtAt(d) {
  const list = vdList(d), V = vdVal(d), ask = vdPrice(d), want = list.filter((x) => x.on && x.bal > 0).map((x) => x.i), now = vdPlan(d, [], Math.max(V, ask)), plan = vdPlan(d, want, V, +d.offer > 0 ? +d.offer : 0);
  const okAll = plan.okCap && plan.okVal && plan.okDti, same = Math.min(ask, V), fix = {};
  if (want.length && !(plan.okCap && plan.okVal)) {
    fix.fit = vdBest(want, (ids) => vdPlan(d, ids, V)); // the same appraisal, fewer debts
    fix.flat = vdBest(want, (ids) => vdPlan(d, ids, V, same)); // no higher price: the seller gives up the difference
    fix.up = vdBest(want, (ids) => { const p = vdPlan(d, ids, 1e9); return vdPlan(d, ids, Math.max(V, p.P)); }); // the home appraises for the offer
    if (fix.flat && fix.fit && fix.flat.gone <= fix.fit.gone) fix.flat = null;
    if (fix.up && (fix.up.value <= V || (fix.fit && fix.up.gone <= fix.fit.gone))) fix.up = null;
  }
  const lowV = V > ask ? ask : Math.round(V * 0.98 / 1000) * 1000, low = want.length && plan.okCap && plan.okVal ? vdBest(want, (ids) => vdPlan(d, ids, lowV, Math.min(ask, lowV))) : null;
  const grew = plan.loan - now.loan;
  return { list, want, V, ask, now, plan, okAll, fix, low, lowV, grew, morePay: plan.pi - now.pi, interest: (plan.pi - now.pi) * 360 - grew, allValue: plan.used / (VA_CAP / 100), incNeed: plan.total / ((+d.maxDti || 1) / 100) * 12,
    apr: plan.pi > 0 && plan.loan > LEND_FEES ? aprFixed(plan.loan, +d.rate, 30, LEND_FEES + plan.fee - plan.sellerFee) : null, aprNow: now.pi > 0 && now.loan > LEND_FEES ? aprFixed(now.loan, +d.rate, 30, LEND_FEES + now.fee) : null };
}

const VADEBT = {
  label: "VA: roll your debts into the home",
  title: () => "How many debts can you roll into the home?",
  intro: () => "With a VA loan, the seller can pay off some of your debts at closing. List them, switch them in or out, and see what to offer and what you'd pay each month.",
  note: `VA offer with debt payoff: VA limits seller concessions to 4% of the home's reasonable value, which comes from the VA appraisal. The offer is the price where the seller keeps about what a plain offer at the asking price would leave them, rounded up to the next $100. The seller's own mortgage and other fixed costs are the same either way, so they're left out. The house payment is principal and interest on a 30-year fixed VA loan plus the property taxes, homeowners insurance and HOA shown. The debt-to-income limit is a guide you can change, not a VA rule or an approval. Not affiliated with or endorsed by the Department of Veterans Affairs. ${NOT_ADVISOR}`,
  blank: () => ({ price: "", appr: "", income: "", rate: "", fee: 1, feeBy: 1, taxes: "", insurance: "", taxPct: 0.008, insPct: 0.0055, hoa: 0, maxDti: 55, offer: "", downPct: 0, cc: "", sellPct: 5, fam: "", region: 1, sqft: 2000, taxPay: 22,
    debts: Array.from({ length: VD_ROWS }, () => ({ name: "", kind: "other", bal: "", rate: "", pay: "", payoff: true })) }),
  ask: (d) => askCut(`I'm looking at a ${usd.format(vdPrice(d))} home with a VA loan and have ${usd.format(vdList(d).reduce((a, x) => a + x.bal, 0))} in debts. How could a seller concession pay some of them off?`),
  mount(sec, d, changed) {
    const used = d.debts.reduce((n, x, i) => x.name || +x.bal || +x.pay ? i + 1 : n, 0), rows = Math.max(3, used), hints = ["Credit card", "Car loan", "Personal loan", "Store card"];
    const inp = (i, k, pv, lab) => `<div class="affix pre"><span>$</span><input type="number" min="0" step="${k === "bal" ? 100 : 10}" data-list="debts" data-row="${i}" data-k="${k}" data-pv="${pv}${i}" value="${esc(d.debts[i][k])}" aria-label="${lab}, debt ${i + 1}"></div>`;
    sec.innerHTML = `
      <div class="calc-head"><h2>The home and your income</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Asking price", "price", d, { pre: "$", step: 5000, help: "What the seller is asking, or what you'd offer if they weren't paying off any debts." })}
        ${numIn("What it could appraise for", "appr", d, { pre: "$", step: 5000, opt: true, help: "Your best estimate. If you leave it blank, we use the asking price. If you think the home is priced low, try a higher number. Try a lower one too, in case the appraisal comes in under." })}
        ${numIn("Annual income (before taxes)", "income", d, { pre: "$", step: 1000, help: "Everyone who will be on the loan." })}
        ${numIn("Interest rate", "rate", d, { suf: "%", step: 0.125, help: "The rate on a new 30-year VA loan. If you leave it blank, we use an estimate." })}
        ${numIn("Property taxes / yr", "taxes", d, { pre: "$", step: 100, help: "We start with 0.80% of the asking price. The listing usually shows the real number." })}
        ${numIn("Homeowners insurance / yr", "insurance", d, { pre: "$", step: 100, help: "We start with 0.55% of the asking price. It's an estimate." })}
        ${numIn("HOA / mo", "hoa", d, { pre: "$", step: 10, help: "Monthly homeowners association dues. Use 0 if there are none." })}
        ${askSeg("Have you used a VA loan before?", "fee", d, [[1, "No"], [2, "Yes"], [3, "I'm exempt from the fee"]], "This sets the VA funding fee: 2.15% the first time and 3.3% after that, or less with 5% or more down. Many veterans who get VA disability compensation don't pay it.")}
      </div>
      <div class="calc-head"><h2>Your debts</h2></div>
      <div class="panel calc-in" id="vdDebts">
        <p class="vd-p">Add each debt, then switch it on to have the seller pay it off, or off to keep paying it yourself.</p>
        ${d.debts.map((x, i) => `<div class="vd-row"${i >= rows ? " hidden" : ""}>
          <label class="vd-n"><span>Debt ${i + 1}</span><input type="text" maxlength="30" autocomplete="off" data-list="debts" data-row="${i}" data-k="name" data-pv="n${i}" value="${esc(x.name)}" placeholder="${hints[i] || "Name"}"></label>
          <label class="vd-b"><span>Balance</span>${inp(i, "bal", "b", "Balance")}</label><label class="vd-m"><span>Payment / mo</span>${inp(i, "pay", "m", "Monthly payment")}</label>
          <label class="vd-s"><span>Roll it in</span><input type="checkbox" class="vd-sw" role="switch" data-list="debts" data-row="${i}" data-k="payoff"${x.payoff !== false ? " checked" : ""} aria-label="Roll in debt ${i + 1}"></label></div>`).join("")}
        <button type="button" class="btn link" id="vdMore"${rows >= VD_ROWS ? " hidden" : ""}>+ Add a debt</button>
      </div>
      <div class="calc-head"><h2>Limits and the offer</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Debt-to-income limit", "maxDti", d, { suf: "%", step: 1, help: `Your house payment and the debts you keep, as a share of your income before taxes. VA has no hard maximum. Above ${VA_STD_DTI}%, VA asks the lender to take a closer look. We start at 55% because it's a good guide. Each lender sets its own limit.` })}
        ${numIn("Try your own offer", "offer", d, { pre: "$", step: 1000, opt: true, help: "Optional. Leave it blank and we work out the offer for you." })}
        ${askSeg("Who pays the VA funding fee?", "feeBy", d, [[1, "Add it to my loan"], [2, "Ask the seller"]], "When the seller pays it, it uses up part of the same 4%, so less is left for your debts.")}
        ${amtIn("Closing costs the seller pays", "cc", d, { step: 100, opt: true, help: "Optional. Your normal closing costs, such as title, appraisal and lender fees. The seller can pay these on top of the 4%." })}
        ${amtIn("Down payment", "downPct", d, { step: 0.5, help: "VA loans can start at no money down." })}
        ${amtIn("Seller's selling costs", "sellPct", d, { step: 0.5, help: "Agent commissions and other costs that go up with the price. A higher price costs the seller a little more, so the offer makes up for it. Commissions are negotiable." })}
      </div>
      <div class="calc-head"><h2>Money left to live on</h2></div>
      <div class="panel fields calc-in">
        ${numIn("People in your household", "fam", d, { step: 1, opt: true, help: "Optional. VA looks at what's left each month after taxes, your house payment and your debts. It calls this residual income, and the amount it looks for goes up with the size of the household." })}
        ${selIn("Part of the country", "region", d, Object.entries(VA_LEFT).map(([k, v]) => [k, v[0]]), "VA's guideline is different by region. Colorado is in the West, Florida is in the South and New Hampshire is in the Northeast.")}
        ${numIn("Size of the home", "sqft", d, { suf: "sq ft", step: 100, help: "VA counts 14 cents a square foot each month for upkeep and utilities." })}
        ${numIn("Taxes taken from your pay", "taxPay", d, { suf: "%", step: 1, help: "Federal, state, Social Security and Medicare together. 22% is our estimate. Your pay stub shows the real number. VA disability pay isn't taxed." })}
      </div>
      <div class="results-head"><h2>Does it all fit?</h2></div>
      <div class="highlights" id="vdHl"></div>
      <div class="vd-after">
        <div class="vd-plan"><div class="calc-head"><h2>Side by side</h2></div>
        <div class="table-wrap"><table id="vdTable"></table></div></div>
        <details class="good-know vd-plan"><summary>The seller's side</summary><div class="vd-in" id="vdSeller"></div></details>
        <details class="good-know" id="vdSend"><summary>A message for your real estate agent</summary><div class="vd-in" data-private>
          <p class="vd-p" id="vdWait"></p>
          <div id="vdReady"><label class="vd-tick"><input type="checkbox" id="vdShow"> Include my total debts and payments</label>
          <textarea id="vdMsg" rows="16" readonly aria-label="Message for your real estate agent"></textarea>
          <div class="actions"><button type="button" class="btn primary" id="vdCopy">Copy the message</button><a class="btn" id="vdMail" href="#">Email it</a><span id="vdOk" role="status"></span></div>
          <p class="hint">Or use "Send to my agent" under your results. It makes a page your agent can read, and you pick what's on it.</p></div></div></details>
        <details class="good-know"><summary>Good to know</summary><ul>
          <li>Passing these checks doesn't mean you're approved. A lender also looks at your credit, your job and the money you have left to live on.</li>
          <li>The 4% also has to cover anything extra the seller gives you, such as your VA funding fee, prepaid insurance or a temporary rate buydown. Your normal closing costs don't count toward it.</li>
          <li>The price, the debt payoff and any other credits all go in the purchase contract. The appraiser and the lender both see it.</li>
          <li>The money goes straight to the companies you owe. It can't come to you as cash.</li>
          <li>If the home appraises for less than your offer, you can ask for a lower price, bring the difference in cash, or walk away. VA contracts include a clause that protects your deposit when the appraisal is low.</li>
          <li>We only roll in a debt when all of it can be paid. A debt that's partly paid may keep the same monthly payment.</li>
          <li>The seller can say no. Homes with several offers leave less room to ask.</li>
          <li>Talk with us before you write the offer, so the loan and the contract match.</li>
        </ul></details>
      </div>
      ${EX_BOX}`;
    const $q = (s) => sec.querySelector(s), U = usd.format, names = (l) => joinList(l.map((x) => esc(x.name))), P1 = (v) => pct(v, 1); let plans = [];
    const raw = d, compute = (d = amtsOf("vadebt", raw, sec)) => {
      const hl = $q("#vdHl"), tb = $q("#vdTable"), est = rateIs(raw.rate) ? null : rateEst("va"), box = (k, t) => { const b = $q(`input[data-k="${k}"]`); if (b) b.placeholder = t; };
      box("rate", est ? `Est. ${est.rate}` : "Your rate"); ["offer", "cc", "fam"].forEach((k) => box(k, "Optional")); box("appr", vdPrice(d) > 0 ? vdPrice(d).toLocaleString("en-US") : "Same as asking price");
      sec.querySelectorAll("#vdDebts .vd-row[hidden] input").forEach((x) => { x.tabIndex = -1; });
      const x0 = vdList(d), ready = vdPrice(d) > 0 && x0.some((x) => x.bal > 0); $q(".vd-after").hidden = !ready;
      if (!ready) { hl.innerHTML = vdPrice(d) > 0 ? hlBox("Almost there", "Add your debts", "Put in each balance and monthly payment above, and we'll work out what to offer.") : ""; tb.innerHTML = ""; setExample(sec, []); return; }
      if (est) d = { ...d, rate: est.rate, est: { ...(d.est || {}), rate: est } };
      const x = vadebtAt(d), { plan: p, now, V, ask, fix } = x, has = p.pi > 0, rate = +d.rate || 0, none = !x.want.length, lim = +d.maxDti || 0, sfT = p.sellerFee > 0 ? " and funding fee" : "";
      const rt = (apr) => `${pct(rate)}${est ? " estimated rate" : ""}${apr ? `, APR ${aprTxt(apr)}` : ""}`, near = Math.abs(p.more) < 250;
      const line = (ok, t, v, s) => `<span class="vd-ck ${ok === null ? "na" : ok ? "ok" : "no"}"><i aria-hidden="true">${ok === null ? "?" : ok ? "✓" : "✕"}</i><span><b>${t}</b><small>${s}</small></span><em>${v}</em></span>`;
      const checks = (none ? "" : line(p.okCap, `Within VA's 4% limit`, p.okCap ? "Fits" : `${U(p.used - p.cap)} over`, `Debts${sfT} of ${U(p.used)}. The limit is ${U(p.cap)}.${p.okCap ? "" : ` It would take an appraisal of about ${about(x.allValue)} to fit them all.`}`)) +
        line(p.okVal, "At or under the appraisal", p.okVal ? "Fits" : `${U(p.gap)} over`, `An offer of ${U(p.P)}, with the home appraising for ${U(V)}.${p.okVal ? "" : ` You'd need ${U(p.gap)} in cash to cover the difference.`}`) +
        (p.dti === null ? line(null, "Debt-to-income", "Not yet", has ? "Add your income to check it." : "Add a rate to check it.") : line(p.okDti, `Debt-to-income under ${P1(lim)}`, P1(p.dti), `${monthly(p.total)} going out, from ${monthly(+d.income / 12)} of income. VA has no hard maximum, and ${lim === 55 ? "55% is a good guide" : "this is the limit you set"}.${p.okDti ? "" : ` You'd need about ${about(x.incNeed)} a year at this limit.`} <button type="button" class="br-sell" data-to="maxDti">Change the limit</button>`)) +
        (p.left === null ? line(null, "Money left to live on", "Optional", `VA looks at this too. <button type="button" class="br-sell" data-to="fam">Add your household size to check it</button>`)
          : (() => { const need = p.dti > VA_STD_DTI ? p.need * 1.2 : p.need; return line(p.left >= need, "Money left to live on", monthly(p.left), `${p.left >= need ? "That's over" : "That's under"} the ${monthly(need)} to look for with ${Math.round(+d.fam)} in your household${p.dti > VA_STD_DTI ? `, which is VA's guideline plus 20% because debt-to-income is over ${VA_STD_DTI}%` : ""}. It's an estimate.`); })());
      // What would work: each choice sets the boxes for them
      plans = [];
      const go = (q, set, t, s) => { plans.push([q, set]); return `<button type="button" class="vd-try" data-try="${plans.length - 1}"><span><b>${t}</b><small>${s}</small></span><em>Try it</em></button>`; };
      const dtiT = (q) => q.dti === null ? "" : ` Debt-to-income would be ${P1(q.dti)}.`, keep = (q) => { const l = q.out.filter((y) => x.want.includes(y.i)); return l.length ? ` You'd keep paying ${names(l)}.` : ""; }, gives = (q) => `The seller would keep about ${U(Math.abs(q.more))} less than from a plain ${U(ask)} offer.`;
      const opts = [fix.fit && go(fix.fit, {}, `Roll in ${names(fix.fit.inn)}`, `Offer ${U(fix.fit.P)}.${keep(fix.fit)}${dtiT(fix.fit)}`),
        fix.up && go(fix.up, { appr: fix.up.value }, `See it at a ${U(fix.up.value)} appraisal`, `Roll in ${names(fix.up.inn)} and offer ${U(fix.up.P)}.${keep(fix.up)}${dtiT(fix.up)}`),
        fix.flat && go(fix.flat, { offer: fix.flat.P }, `Offer ${U(fix.flat.P)} and roll in ${names(fix.flat.inn)}`, `${gives(fix.flat)}${keep(fix.flat)}${dtiT(fix.flat)}`)].filter(Boolean).join("");
      const bad = !(p.okCap && p.okVal), can4 = p.okCap, offT = +d.offer > 0;
      const said = none ? "No debts are rolled in, so this is a plain offer at the asking price." : `${bad ? "To roll in" : "That rolls in"} ${names(p.inn)} (${U(p.W)})${bad ? `, the offer would need to be this high.` : offT ? `. The seller would keep ${near ? "about the same as" : `about ${U(Math.abs(p.more))} ${p.more > 0 ? "more" : "less"} than`} from a plain ${U(ask)} offer.` : `, and the seller keeps about the same as from a plain ${U(ask)} offer.`}`;
      const tip = !p.okDti && !bad ? `<p class="vd-tip">To bring debt-to-income down, ${p.out.some((y) => y.pay > 0) ? "roll in a debt with a bigger payment, " : ""}look at a lower price or add income from someone else on the loan.</p>` : "";
      hl.innerHTML = hlBox(bad ? "Not all of it fits yet" : x.okAll ? "It fits. What to offer" : "What to offer", U(p.P), `${said}<span class="vd-cks">${checks}</span>${opts ? `<span class="vd-ways"><strong>What would work</strong>${opts}</span>` : bad ? `<p class="vd-tip">None of these debts can be paid off in full at this appraisal. Try a higher appraisal, or switch off the largest one.</p>` : tip}`, x.okAll ? "good" : "") + (!can4 ? "" :
        (has ? hlBox("Your house payment", monthly(p.house), parts([["Principal and interest", p.pi, rt(x.apr)], ["Taxes and insurance", ((+d.taxes || 0) + (+d.insurance || 0)) / 12], +d.hoa > 0 && ["HOA", +d.hoa]])) +
          hlBox("Everything you'd pay each month", monthly(p.total), `${parts([["House payment", p.house], ["Debts you keep", p.kept]])}${none ? "" : `That's ${monthly(Math.abs(now.total - p.total))} ${now.total >= p.total ? "less" : "more"} than buying at the asking price and keeping every debt.`}`) : "") +
        hlBox("Debts you'd still have", p.out.length ? U(p.leftBal) : "None", p.out.length ? parts(p.out.map((y) => [esc(y.name), y.bal, y.pay > 0 ? monthly(y.pay) : ""])) : "Every debt on your list would be paid off at closing.") +
        (has && x.grew > 1 ? hlBox("What it costs over time", about(x.interest), `That's the interest on the extra ${U(x.grew)} if you keep the loan for all 30 years. Paying extra with some of the money you free up brings it down.`) : "") +
        (x.low || (x.want.length && !bad) ? hlBox(`If it only appraises for ${U(x.lowV)}`, x.low ? `Roll in ${U(x.low.W)}` : "No room for these debts", x.low ? `Your backup: offer ${U(x.low.P)} and have the seller pay off ${names(x.low.inn)}. ${gives(x.low)}${dtiT(x.low)}` : `The 4% limit would be ${U(x.lowV * VA_CAP / 100)}, and none of these debts can be paid off in full with that.`) : ""));
      sec.querySelectorAll(".vd-plan").forEach((e) => { e.hidden = !can4; });
      // Side by side
      const row = (l, a, b, cls = "") => `<tr class="${cls}"><td>${l}</td><td>${a}</td><td>${b}</td></tr>`, r2 = (l, f, cls) => row(l, f(now), f(p), cls);
      tb.innerHTML = `<thead><tr><th></th><th>Asking price, keep every debt</th><th>${none ? "Your plan" : "Debts rolled in"}</th></tr></thead><tbody>
        ${r2("Offer", (o) => U(o.P), "strong")}${r2("Your loan", (o) => U(o.loan))}${has ? r2(`Principal and interest, ${pct(rate)}`, (o) => `${monthly(o.pi)}<span class="est">APR ${aprTxt((o === now ? x.aprNow : x.apr) || rate)}</span>`) + r2("Taxes, insurance and HOA", (o) => monthly(o.extras)) : ""}
        ${r2("Debt payments", (o) => monthly(o.kept))}${has ? r2("Total going out", (o) => monthly(o.total), "strong") : ""}${p.dti !== null ? r2("Debt-to-income", (o) => P1(o.dti)) : ""}${r2("Debts left to pay", (o) => U(o.leftBal))}</tbody>`;
      $q("#vdSeller").innerHTML = `${parts([["Sale price", p.P], ["Selling costs", -p.costs, `${pct(+d.sellPct || 0, 2)} of the price`], p.W > 0 && ["Buyer's debts", -p.W], p.cc > 0 && ["Buyer's closing costs", -p.cc], p.sellerFee > 0 && ["Buyer's VA funding fee", -p.sellerFee], ["The seller keeps", p.net]])}<p>A plain ${U(ask)} offer would leave the seller ${U(ask - now.costs)}. This is before their own mortgage and other costs, which are the same either way.</p>`;
      // The agent's message, once the offer itself works
      const can = !bad && !none; $q("#vdReady").hidden = !can; $q("#vdWait").textContent = can ? "It has the offer and what the seller pays. It leaves out your list of debts and your income." : none ? "Switch on at least one debt and we'll write it for you." : "We'll write it once the offer is within the 4% limit and the appraisal.";
      if (can) sec._out = { offer: [p.P, ask], credit: [p.W], cc: p.cc > 0 ? [p.cc] : null, fee: p.sellerFee > 0 ? [p.sellerFee] : null, appr: [Math.max(p.P, Math.ceil(p.used / (VA_CAP / 100) / 100) * 100)], net: [p.net, +d.sellPct || 0, ask, ask - now.costs], loan: [1],
        debts: [p.W + p.leftBal], dpay: [p.gone + p.kept], income: +d.income > 0 ? [+d.income] : null, pay: has && x.apr ? [p.house, p.pi, rate, x.apr, p.loan, p.down / p.P * 100, est || (d.est && d.est.rate) ? 1 : 0] : null }; // "Send to my agent"
      const L = ["Hi, I'd like to talk about an offer using my VA loan, with the seller paying off some of my debts at closing.", "", `Asking price: ${U(ask)}`, `Offer price: ${U(p.P)}`, `Seller pays toward my debts: ${U(p.W)}`, p.cc > 0 && `Seller pays toward my closing costs: ${U(p.cc)}`, p.sellerFee > 0 && `Seller pays my VA funding fee: about ${U(p.sellerFee)}`,
        $q("#vdShow").checked && `My debts: ${U(p.W + p.leftBal)} in all, ${U(p.gone + p.kept)} a month`, "",
        `What the seller keeps: about ${U(p.net)} after ${pct(+d.sellPct || 0, 2)} selling costs. A plain ${U(ask)} offer would leave about ${U(ask - now.costs)}.`, `Appraisal: the home needs to appraise for at least ${U(Math.max(p.P, Math.ceil(p.used / (VA_CAP / 100) / 100) * 100))}.`,
        "VA limit: seller concessions can be up to 4% of the appraised value. My normal closing costs don't count toward that.", "Contract: the price and every credit need to be in it. Please check the amounts with my lender before we write the offer.", "",
        `Loan questions: ${BRAND.name}, powered by ${BRAND.company} ${BRAND.phone}`, `${BRAND.nmls}. Equal Housing Lender.`, "These are estimates, not a loan approval or a commitment to lend."];
      const msg = L.filter((t) => t !== false).join("\n"), mb = $q("#vdMsg"); mb.value = msg; tall(); $q("#vdMail").href = `mailto:?subject=${encodeURIComponent("VA offer idea")}&body=${encodeURIComponent(msg)}`; $q("#vdOk").textContent = "";
      setExample(sec, estLines(d, [
        has ? `${U(p.loan)} VA loan on a ${U(p.P)} home (${P1(p.down / p.P * 100)} down), 30-year fixed at the ${pct(rate)} rate you entered, ${usd2(p.pi)}/mo principal and interest. APR ${x.apr ? aprTxt(x.apr) : pct(rate)}, counting ${U(LEND_FEES)} in lender fees${p.fee - p.sellerFee > 0 ? " and the VA funding fee" : ""}.${p.gap > 0 ? " The loan is based on the appraisal, because the offer is higher." : ""}` : "",
        p.fee > 0 ? `VA funding fee: ${pct(p.feePct, 2)} of the loan, ${U(p.fee)}, ${p.sellerFee > 0 ? "paid by the seller and counted in the 4%" : "added to the loan"}.` : "No VA funding fee is counted, because you said you're exempt.",
        `Seller concessions are held to 4% of the appraised value. Selling costs are ${pct(+d.sellPct || 0, 2)} of the price.`,
        "Taxes, insurance and HOA are the same in both columns. A higher price can raise property taxes a little. VA loans have no monthly mortgage insurance.",
        p.left !== null ? `Money left to live on: income less ${pct(+d.taxPay || 0, 1)} for taxes, the house payment, the debts you keep, and 14 cents a square foot for upkeep and utilities.` : "",
        "Subject to VA eligibility, the VA appraisal and lender approval."
      ]));
    };
    const tall = () => { const m = $q("#vdMsg"); if (m && m.offsetParent && Math.abs(m.scrollHeight + 4 - m.offsetHeight) > 6) { m.style.height = "auto"; m.style.height = m.scrollHeight + 4 + "px"; } };
    wireCalc(sec, d, compute, changed);
    $q("#vdSend").addEventListener("toggle", tall);
    // "Try it": switch the debts and fill in the boxes for them, with everything still theirs to change
    $q("#vdHl").addEventListener("click", (e) => {
      const b = e.target.closest("[data-try]"); if (!b) return; const [q, set] = plans[+b.dataset.try];
      raw.debts.forEach((y, i) => { if (+y.bal > 0) y.payoff = q.ids.includes(i); const c = $q(`input[data-row="${i}"][data-k="payoff"]`); if (c) c.checked = y.payoff !== false; });
      raw.offer = ""; Object.assign(raw, set); ["offer", "appr"].forEach((k) => { const el = $q(`input[data-k="${k}"]`); if (el) el.value = raw[k]; });
      compute(); changed();
    });
    moreLink(sec);
    $q("#vdMore").onclick = (e) => { const r = $q("#vdDebts .vd-row[hidden]"); if (r) { r.hidden = false; r.querySelectorAll("input").forEach((y) => y.removeAttribute("tabindex")); r.querySelector("input").focus(); } e.target.hidden = !$q("#vdDebts .vd-row[hidden]"); };
    $q("#vdShow").onchange = () => compute();
    $q("#vdCopy").onclick = async () => { const m = $q("#vdMsg"); let ok = true; try { await navigator.clipboard.writeText(m.value); } catch (e) { m.focus(); m.select(); try { ok = document.execCommand("copy"); } catch (er) { ok = false; } } $q("#vdOk").textContent = ok ? "Copied. Paste it into a text or email." : "Press and hold the message to copy it."; };
    wireEstimates(sec, d, EST_KIND.vadebt);
    // The simple view puts the debt list first; the home reads better first
    requestAnimationFrame(() => { const main = $q(".c-main"), list = $q("#vdDebts"), head = list && list.previousElementSibling; if (main && list && main.previousElementSibling === list) main.after(head, list); });
  }
};

draftCalc("vadebt", VADEBT, {
  answer: "#vdHl", blocks: ["#vdDebts"],
  main: ["price", "appr", "income", "rate", "taxes", "insurance", "hoa", "fee"],
  empty: ["price", "income"],
  req: ["price"],
  moreText: "Adjust limits and the offer",
  ph: { price: "What the seller is asking", income: "Everyone on the loan", taxes: "From the listing", insurance: "Estimate" },
  chips: (d) => [
    ["Can the seller pay off my debts?", VADEBT.ask(d)],
    ["Which debts help me qualify?", "On a VA loan, which debts should be paid off first to help me qualify?"],
    ["What if the appraisal is low?", "What happens on a VA loan if the home appraises for less than my offer?"]
  ]
}, () => "va");

(function () {
  const st = document.createElement("style"); st.textContent = `
.vd-p { margin: 0 0 12px } .vd-in { margin-top: 10px } .vd-in p { margin: 8px 0 } .vd-in .mu-parts > span:last-child { font-weight: 600 }
#vdDebts .vd-row[hidden], .vd-after[hidden], .vd-plan[hidden], #vdReady[hidden], .need-main .vd-after { display: none !important }
.vd-row { display: grid; grid-template-columns: 1.6fr 1fr 1fr 84px; gap: 6px 14px; align-items: end; padding: 10px 0; border-top: 1px solid var(--line, #d5dfe3) } .vd-row label { min-width: 0; display: block; font-size: 14px } .vd-row label > span { display: block; margin-bottom: 4px; color: var(--muted, #55606a) } .vd-row input:not(.vd-sw) { width: 100%; min-width: 0; box-sizing: border-box } .vd-s { text-align: center } .vd-s .vd-sw { display: inline-block; margin-bottom: 9px !important; vertical-align: bottom }
#vdTable .est { display: block; margin: 0 }
@media (max-width: 600px) { .vd-row { grid-template-columns: 1fr 1fr } .vd-n { grid-column: 1 } .vd-s { grid-column: 2; grid-row: 1; text-align: right } .vd-b { grid-row: 2 } .vd-m { grid-row: 2 } }
.vd-sw { appearance: none; -webkit-appearance: none; width: 46px !important; height: 26px !important; border-radius: 99px; background: #b9c4cb; position: relative; cursor: pointer; margin: 0; flex: none; transition: background .15s; border: 0; padding: 0 }
.vd-sw::after { content: ""; position: absolute; top: 3px; left: 3px; width: 20px; height: 20px; border-radius: 50%; background: #fff; transition: left .15s } .vd-sw:checked { background: var(--teal-dark, #0d7f80) } .vd-sw:checked::after { left: 23px } .vd-sw:focus-visible { outline: 3px solid var(--navy, #1B2A3A); outline-offset: 2px }
.vd-cks, .vd-ways { display: block; margin-top: 12px } .vd-ck { display: grid; grid-template-columns: 26px 1fr auto; gap: 10px; align-items: start; padding: 9px 0; border-top: 1px solid var(--line, #d5dfe3) }
.vd-ck i { font-style: normal; font-weight: 700; width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; font-size: 14px; background: #eef1f3; color: #55606a } .vd-ck.ok i { background: var(--good-bg, #e3f3ea); color: var(--good, #1f7a4d) } .vd-ck.no i { background: #fdf0d9; color: #8a5a00 }
.vd-ck b, .vd-try b { display: block; color: var(--navy, #1B2A3A) } .vd-ck small, .vd-try small { display: block; font-size: 14px; line-height: 1.45; color: var(--muted, #55606a) } .vd-ck em { font-style: normal; font-weight: 600; white-space: nowrap; color: var(--navy, #1B2A3A) } .vd-ck.no em { color: #8a5a00 } .vd-ck .br-sell { margin: 0; padding: 2px 0 }
.vd-ways strong { display: block; margin-bottom: 8px; color: var(--navy, #1B2A3A) } .vd-try { display: flex; width: 100%; justify-content: space-between; align-items: center; gap: 12px; text-align: left; font: inherit; background: #eef9f9; border: 1.5px solid var(--teal, #3CC0C1); border-radius: 12px; padding: 11px 14px; margin: 0 0 8px; cursor: pointer; color: inherit } .vd-try:hover { background: #e0f4f4 } .vd-try em { font-style: normal; font-weight: 600; white-space: nowrap; color: var(--teal-dark, #0d7f80) }
.vd-tip { margin: 10px 0 0 } .vd-tick { display: flex; gap: 8px; align-items: center; margin-bottom: 10px } .vd-tick input { width: 20px; height: 20px; margin: 0 }
#vdMsg { width: 100%; box-sizing: border-box; font: inherit; font-size: 15px; line-height: 1.5; padding: 12px; border: 1px solid var(--line, #d5dfe3); border-radius: 10px; background: #fff; color: inherit; resize: vertical } #vdReady .actions { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-top: 10px }
@media print { .vd-ways { display: none } }`; document.head.appendChild(st);
  if (document.getElementById("vadebtSec")) return;
  const s = document.createElement("section"); s.id = "vadebtSec"; s.className = "calc-pane"; s.hidden = true;
  const at = document.getElementById("whatIf"); if (at) at.before(s);
})();
