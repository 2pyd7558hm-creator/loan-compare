/* DRAFT calculator, group 6: vadebt (David 2026-12-31: "what does the purchase price of a home need to be if I'm a vet and I want to pay down
   debt ... the upper and lower ends ... send to their real estate agent ... a toggle ... between buyer and seller").
   Loaded only by name (see calcs-draft-base.js). Rules checked 2026-12-31:
   - va.gov, "VA funding fee and loan closing costs": seller concessions can't be more than 4% of the home's reasonable value (the VA Notice
     of Value). They include credits for the funding fee, debt payoff and prepaid hazard insurance. Credits for closing costs have no VA limit.
   - VA Pamphlet 26-7, chapter 8, topic 5: "payoff of credit balances or judgments on behalf of the buyer" is a concession; the buyer's normal
     closing costs and usual discount points are not.
   - Funding fee (va.gov, since April 7, 2023): first use 2.15%, used before 3.3%, 1.5% with 5% down, 1.25% with 10% down, none if exempt.
   The debt list and the buyer's debts are private: the list never leaves the page, and the agent's message leaves debts out unless they tick a box. */
const VA_CAP = 4, VD_ROWS = 6;
AMTS.vadebt = { downPct: A_DOWN, cc: A_CLOSE, sellPct: A_SELL(nNew) };
DRAFT_SAMPLES.vadebt = { newPrice: 500000, debts: 45000, pays: 1150, rate: 6.625 };

// One offer. help: false = a plain offer with nothing from the seller. Assumes the home appraises for the price unless `value` is given
function vdOffer(d, P, help = true, value = P) {
  const down = (+d.newPrice || 0) * (+d.downPct || 0) / 100, base = Math.max(0, Math.min(P, value) - down), dp = P > 0 ? down / P * 100 : 0, use = +d.fee;
  const feePct = use === 3 ? 0 : dp >= 10 ? 1.25 : dp >= 5 ? 1.5 : use === 2 ? 3.3 : 2.15, fee = base * feePct / 100, sellerFee = help && +d.feeBy === 2 ? fee : 0;
  const cap = value * VA_CAP / 100, room = Math.max(0, Math.floor(cap - sellerFee + 1e-6)), debt = help ? Math.min(+d.debts || 0, room) : 0, cc = help ? +d.cc || 0 : 0;
  const costs = P * (+d.sellPct || 0) / 100, loan = base + fee - sellerFee, rate = +d.rate || 0;
  return { P, down, feePct, fee, sellerFee, cap, room, debt, cc, costs, loan, net: P - costs - debt - cc - sellerFee, pay: rate > 0 ? pmtC(loan, rate, 30) : 0, gap: Math.max(0, P - value) };
}
function vadebtAt(d) {
  const P0 = +d.newPrice || 0, W = +d.debts || 0, C = +d.cc || 0, s = (+d.sellPct || 0) / 100, c = VA_CAP / 100;
  const plain = vdOffer(d, P0, false), low = vdOffer(d, P0);
  // The price where the seller keeps what a plain offer would leave them: once if all the debt fits under 4%, once at the 4% limit
  let P = P0;
  for (let k = 0; k < 8; k++) {
    const o = vdOffer(d, P), f = +d.feeBy === 2 ? o.feePct / 100 : 0, all = (P0 * (1 - s) + W + C - f * o.down) / (1 - s - f);
    P = W <= all * c - f * (all - o.down) ? all : (P0 * (1 - s) + C) / (1 - s - c);
  }
  const high = vdOffer(d, Math.ceil(P / 100 - 1e-6) * 100), mine = +d.offer > 0 ? vdOffer(d, +d.offer) : null, at = mine || high;
  const freed = W > 0 ? (+d.pays || 0) * at.debt / W : 0, f = +d.feeBy === 2 ? at.feePct / 100 : 0;
  return { plain, low, high, mine, at, freed, left: W - at.debt, extra: at.loan - plain.loan, morePay: at.pay - plain.pay,
    interest: at.pay > 0 ? (at.pay - plain.pay) * 360 - (at.loan - plain.loan) : 0, fullValue: W > 0 ? (W - f * at.down) / (c - f) : 0,
    what: +d.appr > 0 ? vdOffer(d, at.P, true, +d.appr) : null, apr: at.pay > 0 && at.loan > LEND_FEES ? aprFixed(at.loan, +d.rate, 30, LEND_FEES + at.fee - at.sellerFee) : null };
}
// The debts to pay off in full that drop the most from the monthly payments without going over the money available
function vdBest(list, money) {
  let best = { pay: 0, bal: 0, set: [] };
  for (let m = 1; m < 1 << list.length; m++) {
    const set = list.filter((_, i) => m >> i & 1), bal = set.reduce((a, x) => a + x.bal, 0), pay = set.reduce((a, x) => a + x.pay, 0);
    if (bal <= money + 0.5 && (pay > best.pay || (pay === best.pay && bal < best.bal))) best = { pay, bal, set };
  }
  return best;
}

const VADEBT = {
  label: "VA: ask the seller to pay off your debts",
  title: () => "Could the seller pay off your debts?",
  intro: () => "With a VA loan, a seller can pay off some of what you owe when you buy. See what to offer, what the home needs to appraise for, and the most the seller can cover.",
  note: `VA offer with debt payoff: VA limits seller concessions to 4% of the home's reasonable value, which comes from the VA appraisal. We assume the home appraises for the offer price unless you type another number. The highest price is where the seller keeps about what a plain offer would leave them, rounded up to the next $100. The seller's own mortgage and other fixed costs are the same either way, so they're left out. Payments are principal and interest on a 30-year fixed VA loan. Property taxes and insurance are not included. Not affiliated with or endorsed by the Department of Veterans Affairs. ${NOT_ADVISOR}`,
  blank: () => ({ newPrice: "", debts: "", pays: "", rate: "", fee: 1, feeBy: 1, downPct: 0, cc: "", sellPct: 5, offer: "", appr: "", view: 1 }),
  ask: (d) => askCut(`I'm looking at a ${usd.format(+d.newPrice || 0)} home with a VA loan and have ${usd.format(+d.debts || 0)} in debts. How could a seller concession pay some of them off?`),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>The home and your debts</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Price without any help", "newPrice", d, { pre: "$", step: 5000, help: "What you'd offer for the home if the seller weren't paying off any debts. The asking price is a good place to start." })}
        ${numIn("Debts you'd like paid off", "debts", d, { pre: "$", step: 500, help: "Credit cards, car loans, personal loans and other balances. Add them together. You can list them one by one under the results." })}
        ${numIn("Payments on those debts / mo", "pays", d, { pre: "$", step: 25, opt: true, help: "The minimum payments on those debts, added together." })}
        ${askSeg("Have you used a VA loan before?", "fee", d, [[1, "No"], [2, "Yes"], [3, "I'm exempt from the fee"]], "This sets the VA funding fee: 2.15% the first time and 3.3% after that, or less with 5% or more down. Many veterans who get VA disability compensation don't pay it.")}
        ${numIn("Interest rate", "rate", d, { suf: "%", step: 0.125, help: "The rate on a new 30-year VA loan. If you leave it blank, we use an estimate." })}
      </div>
      <div class="calc-head"><h2>The offer</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Try your own offer price", "offer", d, { pre: "$", step: 1000, opt: true, help: "Optional. Leave it blank and the results use the highest price in the range." })}
        ${numIn("What if it appraises for", "appr", d, { pre: "$", step: 1000, opt: true, help: "Optional. See what changes if the appraisal comes in under or over your offer." })}
        ${amtIn("Closing costs the seller pays", "cc", d, { step: 100, opt: true, help: "Optional. Your normal closing costs, such as title, appraisal and lender fees. The seller can pay these on top of the 4%." })}
        ${amtIn("Down payment", "downPct", d, { step: 0.5, help: "VA loans can start at no money down." })}
        ${askSeg("Who pays the VA funding fee?", "feeBy", d, [[1, "Add it to my loan"], [2, "Ask the seller"]], "When the seller pays it, it uses up part of the same 4%, so less is left for your debts.")}
        ${amtIn("Seller's selling costs", "sellPct", d, { step: 0.5, help: "Agent commissions and other costs that go up with the price. A higher price costs the seller a little more, so the offer makes up for it. Commissions are negotiable." })}
      </div>
      <div class="results-head"><h2>What to offer</h2><div><span class="seg-label">Show it for</span>${segPick("view", d, [[1, "Buyer"], [2, "Seller"]])}</div></div>
      <div class="highlights" id="vdHl"></div>
      <div class="calc-head"><h2>Side by side</h2></div>
      <div class="table-wrap"><table id="vdTable"></table></div>
      <div id="vdBuyer">
        <div class="calc-head"><h2>Which debts should go first?</h2></div>
        <div class="panel" data-private>
          <p class="vd-p">List your debts to see which ones free up the most each month. The list stays on this page. Only the totals go into the boxes above.</p>
          <div class="vd-rows">${Array.from({ length: VD_ROWS }, (_, i) => `<div class="vd-row"${i > 2 ? " hidden" : ""}><label><span>Debt ${i + 1}</span><input type="text" data-dn="${i}" maxlength="24" autocomplete="off" placeholder="${["Credit card", "Car loan", "Personal loan"][i] || "Name"}"></label><label><span>Balance</span><input type="number" min="0" step="100" inputmode="decimal" data-db="${i}" placeholder="$"></label><label><span>Monthly</span><input type="number" min="0" step="10" inputmode="decimal" data-dp="${i}" placeholder="$"></label></div>`).join("")}</div>
          <button type="button" class="btn link" id="vdMore">+ Add another debt</button>
          <div id="vdBest" class="vd-best" role="status"></div>
        </div>
      </div>
      <div class="calc-head"><h2>Send it to your real estate agent</h2></div>
      <div class="panel vd-send" data-private>
        <label class="vd-tick"><input type="checkbox" id="vdShow"> Include my total debt and payments</label>
        <textarea id="vdMsg" rows="16" readonly aria-label="Message for your real estate agent"></textarea>
        <div class="actions"><button type="button" class="btn primary" id="vdCopy">Copy the message</button><a class="btn" id="vdMail" href="#">Email it</a><span id="vdOk" role="status"></span></div>
      </div>
      <details class="good-know"><summary>Good to know</summary><ul>
        <li>The 4% also has to cover anything extra the seller gives you, such as your VA funding fee, prepaid insurance, or a temporary rate buydown.</li>
        <li>Your normal closing costs don't count toward the 4%, so the seller can pay those too.</li>
        <li>The price, the debt payoff and any other credits all go in the purchase contract. The appraiser and the lender both see it.</li>
        <li>The money goes straight to the companies you owe. It can't come to you as cash.</li>
        <li>If the home appraises for less than your offer, you can ask for a lower price, bring the difference in cash, or walk away. VA contracts include a clause that protects your deposit when the appraisal is low.</li>
        <li>Paying off a debt can make it easier to qualify. A debt that's only partly paid may keep the same monthly payment.</li>
        <li>The seller can say no. Homes with several offers leave less room to ask.</li>
        <li>Talk with us before you write the offer, so the loan and the contract match.</li>
      </ul></details>
      ${EX_BOX}`;
    const $q = (s) => sec.querySelector(s), U = usd.format, list = Array.from({ length: VD_ROWS }, () => ({ name: "", bal: 0, pay: 0 }));
    const debts = () => list.map((x, i) => ({ ...x, name: x.name || `Debt ${i + 1}` })).filter((x) => x.bal > 0);
    const raw = d, compute = (d = amtsOf("vadebt", raw, sec)) => {
      const hl = $q("#vdHl"), tb = $q("#vdTable"), ready = +d.newPrice > 0 && +d.debts > 0, buyer = +d.view !== 2, est = rateIs(raw.rate) ? null : rateEst("va");
      ["pays", "rate", "offer", "appr", "cc"].forEach((k) => { const b = $q(`input[data-k="${k}"]`); if (b) b.placeholder = k === "rate" && est ? `Est. ${est.rate}` : "Optional"; });
      $q("#vdBuyer").hidden = !buyer; $q(".vd-send").hidden = !ready;
      if (!ready) { hl.innerHTML = ""; tb.innerHTML = ""; $q("#vdBest").innerHTML = ""; setExample(sec, []); return; }
      if (est) d = { ...d, rate: est.rate, est: { ...(d.est || {}), rate: est } };
      const x = vadebtAt(d), { plain, low, high, at } = x, W = +d.debts, P0 = +d.newPrice, fits = x.left < 1, all = debts(), known = !fits && all.length > 1 && all.some((y) => y.pay > 0) && Math.abs(all.reduce((a, y) => a + y.bal, 0) - W) < 1, rate = +d.rate || 0, has = at.pay > 0;
      const name = x.mine ? `At your ${U(at.P)} offer` : `At ${U(at.P)}`, diff = at.net - plain.net, same = Math.abs(diff) < 250, apr = x.apr ? `, APR ${aprTxt(x.apr)}` : "", rt = `${pct(rate)}${est ? " estimated rate" : ""}${apr}`;
      const gone = known ? vdBest(all, at.debt).pay : x.freed; // with a list, count only the payments that really go away
      const net = gone - x.morePay, appr = `The home needs to appraise for at least what you offer.`;
      const other = [at.cc > 0 && `${U(at.cc)} of your closing costs`, at.sellerFee > 0 && `your ${U(at.sellerFee)} VA funding fee`].filter(Boolean).join(" and ");
      const apCard = () => { const w = x.what; if (!w) return ""; const v = +d.appr;
        return v < at.P - 0.5 ? hlBox(`If it appraises for ${U(v)}`, `${U(w.gap)} short`, `Your loan is based on the lower number. You'd ask for a lower price, bring ${U(w.gap)} more in cash, or walk away. The most the seller could pay toward your debts would be ${U(w.debt)}.`)
          : hlBox(`If it appraises for ${U(v)}`, "You're covered", w.debt > at.debt + 1 ? `The 4% is based on the appraisal, so the seller could pay up to ${U(w.debt)} toward your debts at the same ${U(at.P)} price.` : "The appraisal supports your offer. The debt payoff stays the same."); };
      hl.innerHTML = (buyer
        ? hlBox("Your offer range", `${U(P0)} to ${U(high.P)}`, `${parts([[`Debts paid at ${U(P0)}`, low.debt, "The seller keeps less than from a plain offer"], [`Debts paid at ${U(high.P)}`, high.debt, "The seller keeps about the same as from a plain offer"]])}${appr}${other && !x.mine ? ` The seller would also pay ${other}.` : ""}`, "good",
            `VA lets a seller give you up to 4% of the home's appraised value toward debts and other extras. At the low end the money comes out of what the seller would keep. At the high end the price goes up enough to cover it, including ${pct(+d.sellPct || 0, 2)} selling costs on the higher price. Going above that price adds to your loan without helping the seller or you much.`) +
          (x.mine ? hlBox(name, `${U(at.debt)} of debts paid`, `The seller would keep ${same ? "about the same as" : `about ${U(Math.abs(diff))} ${diff > 0 ? "more" : "less"} than`} from a plain ${U(P0)} offer.${other ? ` They'd also pay ${other}.` : ""}`) : "") +
          hlBox(fits ? "Debts left over" : "Debts that won't fit", U(Math.max(0, x.left)), fits ? `${name}, all ${U(W)} fits under VA's 4% limit.` : `${name}, VA's 4% limit is ${U(at.cap)}. Paying off all ${U(W)} would take a home that appraises for about ${about(x.fullValue)}.`) +
          (has && +d.pays > 0 ? hlBox(net >= 0 ? "Freed up each month" : "More each month", monthly(Math.abs(net)), `${parts([["Debt payments gone", gone, fits ? "" : known ? "Only debts paid off in full" : `About ${pct(at.debt / W * 100, 0)} of your ${U(+d.pays)} a month`], ["Added to your house payment", -x.morePay, rt]])}${fits ? "" : known ? "This uses the best mix from your list below." : "It depends on which debts you pay off. List them below to see the best ones."}`, "", "This compares the offer with a plain offer at your starting price, using principal and interest on a 30-year VA loan. A slightly higher price can also raise property taxes a little.") : "") +
          (has ? hlBox("What it costs over time", x.extra > 1 ? about(x.interest) : "$0 extra", x.extra > 1 ? `That's the interest if you keep the loan for 30 years, because it would be ${U(x.extra)} bigger. Paying extra with the money you free up brings it down.` : `Your loan isn't any bigger than with a plain offer.`) : "") + apCard()
        : hlBox("The seller would keep", U(at.net), `${parts([["Sale price", at.P], ["Selling costs", -at.costs, pct(+d.sellPct || 0, 2) + " of the price"], ["Toward the buyer's debts", -at.debt], at.cc > 0 && ["Buyer's closing costs", -at.cc], at.sellerFee > 0 && ["Buyer's VA funding fee", -at.sellerFee]])}This is before the seller's own mortgage and other costs, which are the same either way.`, "good") +
          hlBox(`Compared with a plain ${U(P0)} offer`, same ? "About the same" : `${U(Math.abs(diff))} ${diff > 0 ? "more" : "less"}`, `A plain offer would leave the seller ${U(plain.net)} after selling costs.`) +
          hlBox("The home needs to appraise for", U(at.P), "If the appraisal comes in lower, the price and the credit may both need to change."));
      // Side by side
      const cols = [["Plain offer", plain], [`Same price, with help`, low], ["Highest price", high]].concat(x.mine ? [["Your offer", x.mine]] : []), row = (l, f, cls = "") => `<tr class="${cls}"><td>${l}</td>${cols.map(([, o]) => `<td>${f(o)}</td>`).join("")}</tr>`, z = (v) => v > 0.5 ? U(v) : "$0";
      tb.innerHTML = `<thead><tr><th></th>${cols.map(([n]) => `<th>${n}</th>`).join("")}</tr></thead><tbody>
        ${row("Offer price, and the appraisal it needs", (o) => U(o.P), "strong")}${row("Seller pays toward debts", (o) => z(o.debt))}
        ${at.cc > 0 ? row("Seller pays toward closing costs", (o) => z(o.cc)) : ""}${at.sellerFee > 0 ? row("Seller pays the VA funding fee", (o) => z(o.sellerFee)) : ""}
        ${buyer ? row("Your loan", (o) => U(o.loan)) + (has ? row(`Principal and interest, ${rt}`, (o) => monthly(o.pay)) : "") : row("Selling costs", (o) => U(o.costs))}
        ${row("Seller keeps", (o) => U(o.net), "strong")}</tbody>`;
      drawBest(at.debt);
      // The agent's message
      const show = $q("#vdShow").checked, L = [`Hi, I'd like to talk about an offer using my VA loan, with the seller paying off some of my debts at closing.`, "",
        `Offer price: ${U(at.P)}${at.P !== P0 ? ` (instead of ${U(P0)})` : ""}`, `Seller pays toward my debts: up to ${U(at.debt)}`, at.cc > 0 && `Seller pays toward my closing costs: ${U(at.cc)}`, at.sellerFee > 0 && `Seller pays my VA funding fee: about ${U(at.sellerFee)}`,
        show && `My debts: ${U(W)} in all${+d.pays > 0 ? `, ${U(+d.pays)} a month` : ""}`, "",
        `What the seller keeps: about ${U(at.net)} after ${pct(+d.sellPct || 0, 2)} selling costs. A plain ${U(P0)} offer would leave about ${U(plain.net)}.`, `Appraisal: the home needs to appraise for at least ${U(at.P)}.`,
        `VA limit: concessions can be up to 4% of the appraised value, or ${U(at.cap)} here. My normal closing costs don't count toward that.`, `Contract: the price and every credit need to be in it. Please check the amounts with my lender before we write the offer.`, "",
        `Loan questions: ${BRAND.name}, powered by ${BRAND.company} ${BRAND.phone}`, `${BRAND.nmls}. Equal Housing Lender.`, "These are estimates, not a loan approval or a commitment to lend."];
      const msg = L.filter((t) => t !== false).join("\n"); const mb = $q("#vdMsg"); mb.value = msg; if (mb.offsetParent) { mb.style.height = "auto"; mb.style.height = mb.scrollHeight + 4 + "px"; } $q("#vdMail").href = `mailto:?subject=${encodeURIComponent("VA offer idea")}&body=${encodeURIComponent(msg)}`; $q("#vdOk").textContent = "";
      setExample(sec, estLines(d, [
        has ? `${U(at.loan)} VA loan on a ${U(at.P)} home (${pct(at.down / at.P * 100, 1)} down), 30-year fixed at the ${pct(rate)} rate you entered, ${usd2(at.pay)}/mo principal and interest. APR ${x.apr ? aprTxt(x.apr) : pct(rate)}, counting ${U(LEND_FEES)} in lender fees${at.fee - at.sellerFee > 0 ? " and the VA funding fee" : ""}.` : "",
        at.fee > 0 ? `VA funding fee: ${pct(at.feePct, 2)} of the loan, ${U(at.fee)}, ${at.sellerFee > 0 ? "paid by the seller and counted in the 4%" : "added to the loan"}.` : "No VA funding fee is counted, because you said you're exempt.",
        `Seller concessions are held to 4% of the appraised value. Selling costs are ${pct(+d.sellPct || 0, 2)} of the price.`,
        "Property taxes, insurance and any HOA are not included. VA loans have no monthly mortgage insurance.", "Subject to VA eligibility, the VA appraisal and lender approval."
      ]));
    };
    function drawBest(money) {
      const all = debts(), el = $q("#vdBest"); if (!all.length) { el.innerHTML = ""; return; }
      const b = vdBest(all, money), spare = money - b.bal, rest = all.filter((x) => !b.set.includes(x)).sort((p, q) => q.pay / q.bal - p.pay / p.bal);
      el.innerHTML = b.set.length ? `<b>${b.pay > 0 ? `Pay off ${joinList(b.set.map((x) => esc(x.name)))} to free up ${monthly(b.pay)}.` : `${joinList(b.set.map((x) => esc(x.name)))} would fit.`}</b>${parts(b.set.map((x) => [esc(x.name), x.bal, x.pay > 0 ? `${monthly(x.pay)} goes away` : ""]))}${rest.length && spare > 50 ? `<p>That leaves ${U(spare)}. It could go toward ${esc(rest[0].name)}, but that payment may stay the same until it's paid in full.</p>` : ""}`
        : `<b>None of these can be paid off in full with ${U(money)}.</b><p>It could still go toward one of them, but the payment may stay the same until it's paid in full.</p>`;
    }
    wireCalc(sec, d, compute, changed);
    // The debt list: kept on the page only. Its totals fill the two boxes above
    $q("#vdBuyer").addEventListener("input", (e) => {
      const t = e.target.dataset, i = t.dn ?? t.db ?? t.dp; if (i === undefined) return;
      if (t.dn !== undefined) list[+i].name = e.target.value.trim(); else {
        list[+i][t.db !== undefined ? "bal" : "pay"] = Math.max(0, +e.target.value || 0);
        const all = debts(); if (all.length) [["debts", "bal"], ["pays", "pay"]].forEach(([k, f]) => { const v = all.reduce((a, x) => a + x[f], 0); raw[k] = v || (k === "pays" ? "" : v); const b = $q(`input[data-k="${k}"]`); if (b) b.value = raw[k]; });
      }
      compute(); changed();
    });
    new ResizeObserver(() => { const m = $q("#vdMsg"); if (m && m.offsetParent && Math.abs(m.scrollHeight + 4 - m.offsetHeight) > 8) { m.style.height = "auto"; m.style.height = m.scrollHeight + 4 + "px"; } }).observe($q(".vd-send")); // tall enough to read the whole message
    $q("#vdMore").onclick = (e) => { const h = $q(".vd-row[hidden]"); if (h) { h.hidden = false; h.querySelector("input").focus(); } e.target.hidden = !$q(".vd-row[hidden]"); };
    $q("#vdShow").onchange = () => compute();
    $q("#vdCopy").onclick = async () => { const m = $q("#vdMsg"); let ok = true; try { await navigator.clipboard.writeText(m.value); } catch (e) { m.focus(); m.select(); try { ok = document.execCommand("copy"); } catch (er) { ok = false; } } $q("#vdOk").textContent = ok ? "Copied. Paste it into a text or email." : "Press and hold the message to copy it."; };
    wireEstimates(sec, d, EST_KIND.vadebt);
  }
};

draftCalc("vadebt", VADEBT, {
  answer: "#vdHl",
  main: ["newPrice", "debts", "pays", "rate", "fee"],
  empty: ["newPrice", "debts", "pays"],
  req: ["newPrice", "debts"],
  moreText: "Adjust the offer",
  ph: { newPrice: "Asking price, or what you'd offer", debts: "Balances added together" },
  chips: (d) => [
    ["Can the seller pay off my debts?", VADEBT.ask(d)],
    ["Which debts help me qualify?", "On a VA loan, which debts should be paid off first to help me qualify?"],
    ["What if the appraisal is low?", "What happens on a VA loan if the home appraises for less than my offer?"]
  ]
}, () => "va");

(function () {
  const st = document.createElement("style"); st.textContent = `
#vdBuyer .calc-head, #vadebtSec .calc-head:has(+ .vd-send) { margin-top: 26px }
#vadebtSec .calc-head:has(+ .vd-send[hidden]), .need-main .calc-head:has(+ .vd-send) { display: none }
.vd-p { margin: 0 0 12px } .vd-row { display: grid; grid-template-columns: 1.4fr 1fr 1fr; gap: 10px; margin-bottom: 10px } .vd-row[hidden] { display: none }
.vd-row label { min-width: 0; font-size: 14px } .vd-row span { display: block; margin-bottom: 4px } .vd-row input { width: 100%; min-width: 0 }
.vd-best { margin-top: 10px } .vd-best p { margin: 6px 0 0 } .vd-tick { display: flex; gap: 8px; align-items: center; margin-bottom: 10px } .vd-tick input { width: 20px; height: 20px; margin: 0 }
.vd-send[hidden], #vdBuyer[hidden] { display: none } #vdMsg { width: 100%; box-sizing: border-box; font: inherit; font-size: 15px; line-height: 1.5; padding: 12px; border: 1px solid var(--line, #d5dfe3); border-radius: 10px; background: #fff; color: inherit; resize: vertical }
.vd-send .actions { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-top: 10px }
.need-main #vdBuyer, .need-main .vd-send { display: none }`; document.head.appendChild(st);
  if (document.getElementById("vadebtSec")) return;
  const s = document.createElement("section"); s.id = "vadebtSec"; s.className = "calc-pane"; s.hidden = true;
  const at = document.getElementById("whatIf"); if (at) at.before(s);
})();
