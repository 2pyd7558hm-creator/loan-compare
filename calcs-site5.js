/* "Renovate and keep your low rate" (new website only), Dec 30, 2026. David: someone with a 2% first mortgage wants to renovate;
   HELOC vs cash-out didn't talk about the project.   workspace.html?tool=reno
   It stays out of tool=all until David approves it (SITE4_HOLD) and isn't in the staff menu or on client links.
   Rules it follows:
   - Stephanie's HELOC rules (2026-12-09): 90% limit counting both loans, variable, interest-only minimum, costs come out of the
     line (1.5% origination + $1,700, "roughly"). The line is sized so the whole project is still paid for after those costs.
   - We have no pricing for a fixed-rate second mortgage, so its rate box has no Estimate button and stays optional.
   - The renovation line based on the home's value after the work: no figures or lender names here, and "not available in all states"
     (Investor Directory note, 2026-12-13).
   - Wording (David via Website, 2026-12-30): no "often higher / often lower" about a loan, and many HELOCs do need a first draw. */

SITE_PREVIEW.push("reno");
SITE4_HOLD.push("reno");
SITE_LABEL.reno = "Renovate and keep your low rate";
EST_KIND.reno = (d, k) => k === "helocRate" ? "heloc" : "cashout";

// Everything the page shows. Months count from the day the line opens; the project is drawn evenly over the build.
function renoAt(d) {
  const value = +d.value || 0, owed = +d.owed || 0, cur = +d.curRate || 0, left = Math.max(1, +d.yrsLeft || 1), project = +d.project || 0;
  const need = Math.round(project * (1 + (+d.cushion || 0) / 100)), orig = Math.min(20, +d.orig || 0) / 100, other = +d.other || 0;
  const line = Math.round((need + other) / (1 - orig)), costs = line - need;
  const room = value * HELOC_MAX / 100 - owed, spare = room - line, fits = Math.max(0, (room * (1 - orig) - other) / (1 + (+d.cushion || 0) / 100));
  const B = +d.build || 6, yrs = +d.years || 10, hr = +d.helocRate || 0, fr = +d.fixRate || 0, cr = +d.coRate || 0, curPay = pmtC(owed, cur, left);
  const drawn = (m) => costs + need * Math.min(m, B) / B, io = (m) => Math.round(drawn(m) * hr / 12) / 100;
  // HELOC: interest only on what's drawn during the work, then paid off by the end of year `yrs`
  const heloc = (y) => { let paid = 0; for (let m = 1; m <= B; m++) paid += io(m); const after = pmtC(line, hr, (y * 12 - B) / 12); return { after, paid: paid + after * (y * 12 - B) }; };
  // Fixed-rate second: the whole amount on day one, paid off over `y` years
  const fixed = (y) => { const pay = pmtC(line, fr, y); return { pay, paid: pay * y * 12 }; };
  const m = yrs * 12, curA = amortAt(owed, cur, curPay, m), h = heloc(yrs), f = fr ? fixed(yrs) : null;
  const coCosts = +d.coCosts || 0, coLoan = owed + need + coCosts, coPay = pmtC(coLoan, cr, 30), coA = amortAt(coLoan, cr, coPay, m);
  const over = (paid, end) => paid + end - owed - need;
  return { value, owed, cur, left, project, need, line, costs, room, spare, fits, B, yrs, hr, fr, cr, curPay, drawn, io, heloc, fixed, h, f,
    fApr: fr ? aprFixed(line, fr, yrs, costs) : null, coLoan, coCosts, coPay, coApr: cr ? aprFixed(coLoan, cr, 30, coCosts) : null,
    blended: owed + line > 0 ? (owed * cur + line * hr) / (owed + line) : 0,
    keepCost: over(curA.paid + curA.end + h.paid, 0), coCost: over(coA.paid, coA.end) };
}

const RENO = {
  label: SITE_LABEL.reno, tag: "Renovate, keep your rate", rateKeys: ["helocRate"],
  title: () => "Renovate and keep your low rate",
  intro: () => "Love your home and your mortgage rate? You can borrow for the project and leave your first mortgage alone. See if you have the equity, what the payment looks like as the work gets done, and what it costs to pay off.",
  note: "Renovate and keep your low rate: your first mortgage stays as it is. The home equity line (HELOC) is drawn evenly over the project with interest-only payments on what's been used, then paid off by the year you pick. HELOC rates are variable and are shown at one rate the whole time. The fixed-rate second mortgage is borrowed all at once. Set-up costs come out of the money borrowed. The refinance comparison counts every payment and what's still owed.",
  blank: () => ({ value: "", owed: "", curRate: "", yrsLeft: "", project: "", build: 6, cushion: 15, helocRate: "", fixRate: "", orig: 1.5, other: 1700, coRate: "", coCosts: 4600, years: 10 }),
  ask: (d) => askCut(`I'm planning a ${usd.format(+d.project || 0)} renovation. My home is worth about ${usd.format(+d.value || 0)} and I owe ${usd.format(+d.owed || 0)} at ${pct(+d.curRate || 0)}. How could I pay for it and keep my rate?`),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>Your home and your project</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Home value today", "value", d, { pre: "$", step: 5000, help: "Your best guess of what it would sell for now, before the work." })}
        ${numIn("Mortgage balance", "owed", d, { pre: "$", step: 1000, help: "What you still owe. Your latest mortgage statement shows it." })}
        ${numIn("Your current mortgage rate", "curRate", d, { suf: "%", step: 0.125, help: "The rate on the loan you have now (it's on your statement). This is your existing loan, not a rate we're offering." })}
        ${numIn("Years left on it", "yrsLeft", d, { suf: "years", step: 1, min: 1, help: "A 30-year loan from 2021 has about 25 years left." })}
        ${numIn("Project cost", "project", d, { pre: "$", step: 5000, help: "Your contractor's bid, or your best guess for now. We add a cushion for surprises on top." })}
        ${askSeg("How long will the work take?", "build", d, [[3, "3 mo"], [6, "6 mo"], [9, "9 mo"], [12, "12 mo"]], "With a HELOC you use the money as the bills come in. We spread the draws evenly over this time.")}
        ${numIn("Cushion for surprises", "cushion", d, { suf: "% of project", step: 5, help: "Old wiring, a change of heart on the tile. 10% to 20% is common. With a HELOC, you only pay interest on the cushion if you use it. Our numbers assume you do." })}
      </div>
      <div class="calc-head"><h2>Two ways to borrow and keep your loan</h2></div>
      <div class="panel fields calc-in">
        ${numIn("HELOC rate", "helocRate", d, { suf: "%", step: 0.125, help: RATE_HELP + " HELOC rates are variable, so the rate and the payment can go up or down." })}
        ${numIn("Fixed-rate second mortgage", "fixRate", d, { suf: "%", step: 0.125, help: "Optional. A second mortgage with a rate that doesn't change, also called a home equity loan. Type a rate you've been quoted to see it beside the HELOC, or ask us for one in the chat below." })}
        ${numIn("Origination fee", "orig", d, { suf: "%", step: 0.25, help: "The fee to set up the second loan, as a percent of the amount. Roughly 1.5%; it's often 1% to 2% and can be more. It comes out of the money you borrow." })}
        ${numIn("Other set-up costs", "other", d, { pre: "$", step: 100, help: "Appraisal, title, recording and similar: roughly $1,700, and they can be more or less. They come out of the money you borrow." })}
      </div>
      <div class="calc-head"><h2>For comparison: replacing your loan</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Cash-out refinance rate", "coRate", d, { suf: "%", step: 0.125, help: "A cash-out refinance replaces your first mortgage with one bigger new 30-year loan at a new rate." })}
        ${numIn("Refinance closing costs", "coCosts", d, { pre: "$", step: 100, help: "Roughly $4,600 for lender fees, appraisal, title and recording. Added to the new loan here." })}
      </div>
      ${RATE_ASK("the payments and what the project could cost")}
      <div class="results-head"><h2>Your project</h2><div><span class="seg-label">Pay it off in</span>${segIn("years", d, [5, 10, 15, 20], "yrs")}</div></div>
      <div class="highlights" id="rnHl"></div>
      <div class="results-head"><h2>While the work is going on</h2></div>
      <div class="table-wrap"><table id="rnStage"></table></div>
      <div class="results-head"><h2>What it costs to pay off</h2></div>
      <div class="table-wrap"><table id="rnPay"></table></div>
      <details class="good-know"><summary>Good to know before you start</summary><ul>
        <li>Many lenders require a first draw when a HELOC opens, so you may start paying interest on some of the money right away.</li>
        <li>Some renovation lines can be based on what your home will be worth after the work, instead of today's value. They aren't available in all states. Ask us if your equity is tight.</li>
        <li>Get at least two or three written bids, and agree on a payment schedule tied to finished work.</li>
        <li>Interest may be tax deductible when the money goes to substantially improve the home that secures the loan. Limits apply, so please ask a tax professional.</li>
      </ul></details>
      ${EX_BOX}`;
    const compute = () => {
      const has = rateIs(d.helocRate), q = (s) => sec.querySelector(s); rateGate(sec, has);
      const x = renoAt(d);
      if (!has || !(x.value > 0) || !(x.project > 0)) { ["#rnHl", "#rnStage", "#rnPay"].forEach((s) => { q(s).innerHTML = ""; }); setExample(sec, ["Type your numbers and a HELOC rate to see the payments."]); return; }
      const rate0 = pct(x.cur), ok = x.spare >= 0, about = (v) => usd.format(Math.round(v / 100) * 100), diff = x.coCost - x.keepCost, coLtv = x.coLoan / x.value * 100, r = (l, ...c) => `<td>${l}</td>${c.map((v) => `<td>${v}</td>`).join("")}`;
      q("#rnHl").innerHTML =
        hlBox("Do you have the equity?", ok ? "Yes, on these numbers" : `About ${about(-x.spare)} short`,
          ok ? `You'd borrow about ${about(x.line)}, and your home could support about ${about(x.room)} on top of your ${rate0} loan.`
            : `You'd borrow about ${about(x.line)}, and today's value supports about ${about(Math.max(0, x.room))}. ${x.fits >= 1000 ? `A project of about ${about(x.fits)} would fit, or you could pay part in cash.` : "Paying part in cash could help."} Some renovation lines use your home's value after the work instead (not available in all states).`, ok ? "good" : "",
          `Home equity lines can go up to ${HELOC_MAX}% of your home's value, counting both loans: ${usd.format(x.value)} × ${HELOC_MAX}% − ${usd.format(x.owed)} owed = ${usd.format(x.room)}. The amount you'd borrow is your ${usd.format(x.project)} project, a ${pct(+d.cushion || 0)} cushion and roughly ${usd.format(x.costs)} in set-up costs. This isn't an approval: what you can borrow depends on your credit, income, the property and the appraisal.`) +
        hlBox("With a HELOC", `${usd.format(x.h.after)}/mo`, `after the work is done, to pay it off by year ${x.yrs}. While you build, it goes from ${usd.format(x.io(1))} to ${usd.format(x.io(x.B))}/mo, interest only. Variable rate, ${pct(x.hr)} · APR ${pct(x.hr)}`, "",
          `This is on top of the ${usd.format(x.curPay)}/mo principal and interest you pay now. The rate and payment can change. The minimum payment on a HELOC is usually interest only during the draw period (often 10 years): ${usd2(x.io(x.B))}/mo with everything drawn. Paying only that doesn't bring the balance down. For a home equity line the APR is the interest rate and doesn't include fees.`) +
        (x.f ? hlBox("With a fixed-rate second", `${usd.format(x.f.pay)}/mo`, `from the first month, paid off in ${x.yrs} years. The rate stays at ${pct(x.fr)} · APR ${aprTxt(x.fApr)}`, "", `This is on top of the ${usd.format(x.curPay)}/mo principal and interest you pay now. You get all ${usd.format(x.line)} on day one and pay interest on all of it from the start, even before the contractor needs it.`)
          : hlBox("With a fixed-rate second", "Add a rate", "Type a rate you've been quoted in the fixed-rate box to see it beside the HELOC, or ask us for one.")) +
        (x.cr ? hlBox(`If you gave up your ${rate0} instead`, `About ${about(Math.abs(diff))} ${diff >= 0 ? "more" : "less"}`, `in interest and costs over ${x.yrs} years than keeping it and adding the HELOC. All ${usd.format(x.coLoan)} would be at ${pct(x.cr)} · APR ${aprTxt(x.coApr)}`, "",
            `A cash-out refinance would replace your loan with a new 30-year loan at ${usd.format(x.coPay)}/mo principal and interest. We count every payment and what you'd still owe after ${x.yrs} years, both ways.${coLtv > CO_MAX ? ` This loan would be ${pct(coLtv, 0)} of your home's value, and cash-out refinances usually stop at ${CO_MAX}%, so it may not be an option.` : ""} Keeping your ${rate0} and adding the HELOC works out to a blended rate of ${pct(x.blended, 2)} across both loans.`)
          : hlBox(`If you gave up your ${rate0} instead`, "Add a rate", "Type a cash-out refinance rate under Adjust loan details to compare."));
      const months = [...new Set([1, 1 / 3, 2 / 3, 1].map((p, i) => i ? Math.round(x.B * p) : 1))]; // a few steps, so it stays short on a phone
      const fx = (v) => x.f ? v() : null, cells = (...c) => c.filter((v) => v !== null);
      q("#rnStage").innerHTML = `<thead><tr>${cells("", "Used so far", "HELOC payment", fx(() => "Fixed-rate payment")).map((t) => `<th>${t}</th>`).join("")}</tr></thead><tbody>
        ${months.map((m) => `<tr>${r(...cells(`Month ${m}`, usd.format(x.drawn(m)), `${usd.format(x.io(m))}/mo`, fx(() => `${usd.format(x.f.pay)}/mo`)))}</tr>`).join("")}
        <tr class="strong">${r(...cells("After the work", usd.format(x.line), `${usd.format(x.h.after)}/mo`, fx(() => `${usd.format(x.f.pay)}/mo`)))}</tr></tbody>`;
      q("#rnPay").innerHTML = `<thead><tr>${cells("Pay it off in", "HELOC payment after the work", "HELOC interest and costs", fx(() => "Fixed-rate payment"), fx(() => "Fixed-rate interest and costs")).map((t) => `<th>${t}</th>`).join("")}</tr></thead><tbody>
        ${[5, 10, 15, 20].map((y) => { const h = x.heloc(y), f = x.f ? x.fixed(y) : null; return `<tr${y === x.yrs ? ' class="strong"' : ""}>${r(...cells(`${y} years`, `${usd.format(h.after)}/mo`, usd.format(h.paid - x.need), f && `${usd.format(f.pay)}/mo`, f && usd.format(f.paid - x.need)))}</tr>`; }).join("")}</tbody>`;
      setExample(sec, estLines(d, [
        `Your current loan stays as it is: ${usd.format(x.owed)} at the ${rate0} you entered, ${x.left} years left, ${usd2(x.curPay)}/mo principal and interest. Taxes and insurance are extra and don't change here.`,
        `HELOC: ${usd.format(x.line)} at the ${pct(x.hr)} variable rate you entered, drawn evenly over ${x.B} months with interest-only payments, then ${x.yrs * 12 - x.B} payments of ${usd2(x.h.after)}. The rate and payment can change.`,
        x.f ? `Fixed-rate second mortgage: ${usd.format(x.line)} at the fixed ${pct(x.fr)} you entered, ${x.yrs * 12} payments of ${usd2(x.f.pay)}. Estimated APR ${aprTxt(x.fApr)}, counting roughly ${usd.format(x.costs)} in set-up costs. We use the same costs for both.` : "",
        `Set-up costs of roughly ${usd.format(x.costs)} (${pct(+d.orig || 0, 2)} origination + ${usd.format(+d.other || 0)} other; could be more) come out of the money borrowed, leaving ${usd.format(x.need)} for the project and cushion.`,
        x.cr ? `Cash-out refinance: ${usd.format(x.coLoan)}, 30-year fixed at the ${pct(x.cr)} rate you entered. 360 payments of ${usd2(x.coPay)} principal and interest. Estimated APR ${aprTxt(x.coApr)}, counting roughly ${usd.format(x.coCosts)} in closing costs.` : ""
      ]));
    };
    wireCalc(sec, d, compute, changed);
    wireEstimates(sec, d, EST_KIND.reno);
    // The refinance comparison starts at our estimate, shown in its box and in the "Example only" list. A rate they typed stays put.
    ratesReady.then(() => {
      const e = rateEst("cashout"), box = sec.querySelector('input[data-k="coRate"]');
      if (!e || !box || rateIs(d.coRate) || d.coSeen) return;
      d.coSeen = 1; d.est.coRate = e; d.coRate = e.rate; box.value = e.rate; compute(); changed();
    });
  }
};
CALCS.reno = RENO;

COMPACT.reno = {
  answer: "#rnHl", main: ["value", "owed", "curRate", "yrsLeft", "project", "build", "helocRate", "fixRate"], empty: ["value", "owed", "curRate", "yrsLeft", "project"], req: ["value", "owed", "curRate", "yrsLeft", "project"],
  ph: { value: "Your best guess", owed: "From your statement", curRate: "From your statement", yrsLeft: "Like 25", project: "A bid or your best guess", fixRate: "Optional: if you have a quote" },
  chips: (d) => [
    ["How could I pay for this?", RENO.ask(d)],
    ["Can I use the after-remodel value?", "Can I borrow for a renovation based on what my home will be worth after the work is done?"],
    ["HELOC or fixed-rate second?", `For a ${usd.format(+d.project || 0)} renovation, how do I choose between a HELOC and a fixed-rate second mortgage?`]
  ]
};
