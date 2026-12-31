/* "Renovating? Keep your loan or replace it" (new website only), Dec 30, 2026. David: someone with a 2% first mortgage wants to renovate;
   HELOC vs cash-out didn't talk about the project.   workspace.html?tool=reno
   Reworked the same day (David: "a bit to digest"): it answers keep or replace first (at 2% people know, at 5% they may not), then shows
   one payment timeline with their mortgage included, then each choice's total monthly payment. The tables sit behind "See the details".
   David approved it for the website on Dec 30, 2026; also in the staff menu and on client links.
   Dec 31 (David): it needs the home, the loan and the project; a rate that's skipped uses our estimate, labeled as one, and the box
   stays blank. Property taxes and insurance are optional and add the same amount to every payment. On client files the boxes fold away and open with a tap.
   Rules it follows:
   - Stephanie's HELOC rules (2026-12-09): 90% limit counting both loans, variable, interest-only minimum, costs come out of the
     line (1.5% origination + $1,700, "roughly"). The line is sized so the whole project is still paid for after those costs.
   - We have no pricing for a fixed-rate second mortgage, so its rate box has no Estimate button and stays optional.
   - The renovation line based on the home's value after the work: no figures or lender names here, and "not available in all states"
     (Investor Directory note, 2026-12-13).
   - Wording (David via Website, 2026-12-30): no "often higher / often lower" about a loan, and many HELOCs do need a first draw. */

SITE_PREVIEW.push("reno");
SITE_LABEL.reno = "Renovating? Keep your loan or replace it";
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
  const h = heloc(yrs), f = fr ? fixed(yrs) : null, coCosts = +d.coCosts || 0, coLoan = owed + need + coCosts, coPay = pmtC(coLoan, cr, 30), leftM = Math.round(left * 12);
  const mort = (m) => m <= leftM ? curPay : 0, second = (m) => m <= B ? io(m) : m <= yrs * 12 ? h.after : 0;
  /* Keep or replace, like for like: the same money goes to either one. If keeping costs more in a month, the difference also goes
     toward the new loan; otherwise paying the HELOC off sooner would make keeping look better than it is. */
  let keepPaid = 0, coPaid = 0, coBal = coLoan, matched = false; // matched: extra went toward the new loan
  for (let m = 1; m <= yrs * 12; m++) {
    const k = mort(m) + second(m), due = coBal * (1 + cr / 1200), p = Math.min(due, Math.max(coPay, k));
    keepPaid += k; coPaid += p; coBal = due - p; if (k > coPay + 1) matched = true;
  }
  const keepEnd = amortAt(owed, cur, curPay, yrs * 12).end;
  return { value, owed, cur, left, project, need, line, costs, room, spare, fits, B, yrs, hr, fr, cr, curPay, drawn, io, heloc, fixed, h, f,
    fApr: fr ? aprFixed(line, fr, yrs, costs) : null, coLoan, coCosts, coPay, coApr: cr ? aprFixed(coLoan, cr, 30, coCosts) : null,
    leftM, mort, second, matched, blended: owed + line > 0 ? (owed * cur + line * hr) / (owed + line) : 0,
    diff: coPaid + coBal - keepPaid - keepEnd };
}

// The current rate where replacing starts to cost less, in eighths (null when that's not between 1% and 15%)
function renoFlip(d) {
  for (let r = 1; r <= 15; r += 0.125) if (renoAt({ ...d, curRate: r }).diff < 0) return r > 1 ? r : null;
  return null;
}

const RENO_MUST = [["value", "home value"], ["owed", "mortgage balance"], ["curRate", "current mortgage rate"], ["yrsLeft", "years left on the mortgage"], ["project", "project cost"]];
const renoMiss = (d) => RENO_MUST.filter(([k]) => !(+d[k] > 0)).map((m) => m[1]);
const MUST = `<div class="rate-ask" data-must hidden></div>`; // what it still needs: above the boxes on client files, so nobody hunts for it
const RENO_FEES = 4600; // Stephanie's rough number, for the website and files without a template
const renoFees = (d) => d.coTpl ? Math.round(d.coTpl.amt + (d.coTpl.pct || 0) / 100 * ((+d.owed || 0) + (+d.project || 0) * (1 + (+d.cushion || 0) / 100))) : RENO_FEES;
// The numbers it runs on: a skipped HELOC or new loan rate becomes our estimate. `d` itself isn't changed.
function renoRates(d) {
  const v = { ...d, est: { ...(d.est || {}) } }, skipped = [];
  ["helocRate", "coRate"].forEach((k) => { if (rateIs(d[k])) return; delete v.est[k]; const e = rateEst(EST_KIND.reno(d, k)); if (e) { v[k] = e.rate; v.est[k] = e; skipped.push(k); } });
  if (v.coCosts === "" || v.coCosts == null) { v.coCosts = renoFees(d); v.estCosts = true; } // a cash-out refinance always has costs, so a blank box counts our estimate
  return { v, skipped };
}
/* "My payment is $1,800" (David 2026-12-31): typed right in the Today step. Unless they say it's the loan only, it's the full payment:
   what's above the loan's own payment is taken as taxes and insurance, and joins every choice. When that can't be right (less than the
   loan's payment, or far too much left over) nothing is forced: it says so and offers the years left that would fit the payment. */
function renoTI(d, x) {
  const tx = +d.taxes || 0, ins = +d.insurance || 0, typed = (tx + ins) / 12, P = +d.myPay || 0, what = tx > 0 ? (ins > 0 ? "taxes and insurance" : "property taxes") : "insurance";
  const out = { esc: typed, what, P }; if (!P || !(x.curPay > 0)) return out;
  const all = d.myPayAll !== false, loan = P - (all ? typed : 0), gap = loan - x.curPay, U = (v) => usd.format(v), i = x.cur / 1200;
  if (all && !typed && gap > x.curPay * 0.02 && gap <= x.value * 0.04 / 12) return { ...out, esc: gap, what: "taxes and insurance", assumed: true };
  if (all && typed && Math.abs(gap) <= P * 0.05 && typed + gap > 0) return { ...out, esc: typed + gap, close: true };
  if (Math.abs(gap) <= x.curPay * 0.02) return { ...out, same: true };
  // Years that would give this loan payment (allowing for usual taxes and insurance when they're in it and nobody typed them)
  const part = all && !typed ? P - x.value * 0.0135 / 12 : loan, n = part > x.owed * i ? (i ? -Math.log(1 - x.owed * i / part) / Math.log(1 + i) : x.owed / part) / 12 : 0;
  const fit = Math.round(n * 10) / 10, ok = fit >= 1 && fit <= 30 && Math.abs(fit - x.left) >= 0.3;
  return { ...out, off: `${U(P)} doesn't fit this loan, so we haven't used it. ${U(x.owed)} at ${pct(x.cur)} with ${x.left} years left works out to ${U(x.curPay)} before taxes and insurance${gap > 0 ? `, which would leave ${U(P - x.curPay)}${all ? " for them" : " extra"}` : ""}. The balance, rate or years left may be off.`, fit: ok ? fit : 0 };
}
const ABC = (l) => `<b class="abc">${l}</b>`; // the same letter on a choice's rate box and on its answer
const RENO = {
  label: SITE_LABEL.reno, tag: "Renovate: keep or replace", rateKeys: ["helocRate", "coRate"],
  title: () => SITE_LABEL.reno,
  intro: () => "You love the house, and it needs work. See which costs you less: keeping the mortgage you have and borrowing for the project, or rolling it all into one new loan. We'll show your payment before, during and after the work.",
  note: "Renovating, keep or replace: if you keep your loan, it stays as it is. The home equity line (HELOC) is drawn evenly over the project with interest-only payments on what's been used, then paid off by the year you pick. HELOC rates are variable and are shown at one rate the whole time. The fixed-rate second mortgage is borrowed all at once. Set-up costs come out of the money borrowed. Keep or replace counts every payment and what's still owed, with the same money going toward either one each month.",
  blank: () => ({ value: "", owed: "", curRate: "", yrsLeft: "", taxes: "", insurance: "", project: "", build: 6, cushion: 15, helocRate: "", fixRate: "", orig: 1.5, other: 1700, coRate: "", coCosts: RENO_FEES, years: 10 }),
  ask: (d) => askCut(`I'm planning a ${usd.format(+d.project || 0)} renovation. My home is worth about ${usd.format(+d.value || 0)} and I owe ${usd.format(+d.owed || 0)} at ${pct(+d.curRate || 0)}. Should I keep my loan or replace it?`),
  mount(sec, d, changed) {
    ["taxes", "insurance"].forEach((k) => { if (d[k] === undefined) d[k] = ""; }); // files made before these boxes
    if (renoMiss(d).length) calcFold.set(d, false); // something it must have is missing: start with the boxes open
    sec.innerHTML = `
      ${foldBar("Your numbers")}${cardsOn() ? MUST : ""}<div class="calc-head"><h2>Your home and your project</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Home value today", "value", d, { pre: "$", step: 5000, help: "Your best estimate of what it would sell for now, before the work." })}
        ${numIn("Mortgage balance", "owed", d, { pre: "$", step: 1000, help: "What you still owe. Your latest mortgage statement shows it." })}
        ${numIn("Your current mortgage rate", "curRate", d, { suf: "%", step: 0.125, help: "The rate on the loan you have now (it's on your statement). This is your existing loan, not a rate we're offering." })}
        ${numIn("Years left on it", "yrsLeft", d, { suf: "years", step: 1, min: 1, help: "A 30-year loan from 2021 has about 25 years left." })}
        ${numIn("Property taxes / yr", "taxes", d, { pre: "$", step: 100, help: "Optional. Add it to see your full monthly payment. Your mortgage statement or your county's website shows it. It's the same whichever way you borrow, but it can go up after a big renovation." })}
        ${numIn("Homeowners insurance / yr", "insurance", d, { pre: "$", step: 100, help: "Optional. Add it to see your full monthly payment. Your policy or your mortgage statement shows it. It's the same whichever way you borrow. Tell your insurance agent about the work, because the cost can change." })}
        ${numIn("Project cost", "project", d, { pre: "$", step: 5000, help: "Your contractor's bid, or your best estimate for now. We add a cushion for surprises on top." })}
        ${askSeg("How long will the work take?", "build", d, [[3, "3 mo"], [6, "6 mo"], [9, "9 mo"], [12, "12 mo"]], "With a HELOC you use the money as the bills come in. We spread the draws evenly over this time.")}
        ${numIn("Cushion for surprises", "cushion", d, { suf: "% of project", step: 5, help: "Old wiring, a change of heart on the tile. 10% to 20% is common. With a HELOC, you only pay interest on the cushion if you use it. Our numbers assume you do." })}
      </div>
      <div class="calc-head"><h2>Keep your loan: ${ABC("A")} HELOC or ${ABC("B")} fixed-rate second</h2></div>
      <div class="panel fields calc-in">
        ${numIn("HELOC rate", "helocRate", d, { suf: "%", step: 0.125, help: RATE_HELP + " HELOC rates are variable, so the rate and the payment can go up or down." })}
        ${numIn("Second mortgage rate", "fixRate", d, { suf: "%", step: 0.125, help: "Optional. The other way to borrow and keep your loan: a second mortgage with a rate that doesn't change, also called a home equity loan. Type a rate you've been quoted to see it beside the HELOC, or ask us for one in the chat below." })}
        ${numIn("Origination fee", "orig", d, { suf: "%", step: 0.25, help: "The fee to set up the second loan, as a percent of the amount. Roughly 1.5%; it's often 1% to 2% and can be more. It comes out of the money you borrow." })}
        ${numIn("Other set-up costs", "other", d, { pre: "$", step: 100, help: "Appraisal, title, recording and similar: roughly $1,700, and they can be more or less. They come out of the money you borrow." })}
      </div>
      <div class="calc-head"><h2>Or replace your loan: ${ABC("C")} cash-out refinance</h2></div>
      <div class="panel fields calc-in">
        ${numIn("New loan rate", "coRate", d, { suf: "%", step: 0.125, help: "This is the rate on a cash-out refinance: one new 30-year loan that pays off your mortgage and gives you the money for the project. You'd have one loan and one payment, with no second loan." })}
        ${numIn("Refinance closing costs", "coCosts", d, { pre: "$", step: 100, help: (d.coTpl ? "From our refinance fee template: lender fees, appraisal, title and recording." : "Our estimate, roughly $4,600 for lender fees, appraisal, title and recording. Actual costs vary.") + " Setting up escrow for taxes and insurance isn't included. Added to the new loan here." })}
      </div>
      ${cardsOn() ? "" : MUST}
      ${RATE_ASK("which one costs you less, and the payments", true)}
      <div class="results-head"><h2>Keep it or replace it?</h2><div><span class="seg-label">Pay the project off in</span>${segIn("years", d, [5, 10, 15, 20], "yrs")}</div></div>
      <div class="highlights" id="rnHl"></div>
      <details class="good-know rn-more"><summary>See the details</summary>
        <h3>While the work is going on</h3><div class="table-wrap"><table id="rnStage"></table></div>
        <h3>What the project loan costs to pay off</h3><div class="table-wrap"><table id="rnPay"></table></div>
      </details>
      <details class="good-know"><summary>Good to know before you start</summary><ul>
        <li>Many lenders require a first draw when a HELOC opens, so you may start paying interest on some of the money right away.</li>
        <li>Some renovation lines can be based on what your home will be worth after the work, instead of today's value. They aren't available in all states. Ask us if your equity is tight.</li>
        <li>Get at least two or three written bids, and agree on a payment schedule tied to finished work.</li>
        <li>Interest may be tax deductible when the money goes to substantially improve the home that secures the loan. Limits apply, so please ask a tax professional.</li>
      </ul></details>
      ${EX_BOX}`;
    const more = sec.querySelector(".rn-more"); more.addEventListener("toggle", () => window.dispatchEvent(new Event("resize"))); // fit the tables once they can be measured
    let payOpen = false; // the little "what do you pay?" form in the Today step
    const compute = () => {
      const cb = sec.querySelector('input[data-k="coCosts"]'); // on client files the costs follow our template: blank until there's a new loan rate, then filled in, until someone types their own
      if (cb.value === "") d.coCosts = "";
      if (d.coAuto) { d.coCosts = rateIs(d.coRate) ? renoFees(d) : ""; if (cb.value !== String(d.coCosts)) cb.value = d.coCosts; }
      const { v, skipped } = renoRates(d), miss = renoMiss(d), has = rateIs(v.helocRate) && rateIs(v.coRate), q = (s) => sec.querySelector(s), staff = document.body.matches(".app:not(.readonly)");
      rateGate(sec, has && !miss.length); if (miss.length) q("[data-rateask]").hidden = true;
      const x = renoAt(v), show = has && !miss.length, must = q("[data-must]"); more.hidden = !show; const was = cardsOn() && !must.hidden; must.hidden = !miss.length && !was;
      must.style.minHeight = !miss.length && was ? must.offsetHeight + "px" : ""; must.classList.toggle("rn-ready", !miss.length); if (!miss.length && was) must.innerHTML = "<b>That's all it needs. Your results are below.</b>"; // stays put, so the boxes don't jump while someone types
      RENO_MUST.forEach(([k]) => { const b = q(`input[data-k="${k}"]`), f = b && b.closest(".f"); if (f) f.classList.toggle("need-box", cardsOn() && !(+d[k] > 0)); });
      if (miss.length) must.innerHTML = `<b>To see the results, add the ${miss.join(", ").replace(/, ([^,]*)$/, " and $1")}.</b><span>${skipped.length ? "Everything else can be skipped. If you leave a rate blank, we'll use an estimate." : "Then add the rates."}${staff ? " If you share it like this, your client is asked for it too." : ""}</span>`;
      ["helocRate", "coRate"].forEach((k) => { const b = q(`input[data-k="${k}"]`), two = q('input[data-k="fixRate"]'); if (two) two.placeholder = "Optional"; ["taxes", "insurance"].forEach((k) => { const t = q(`input[data-k="${k}"]`); if (t) t.placeholder = "Optional"; }); if (b) b.placeholder = !skipped.includes(k) ? "" : show ? `Est. ${v[k]}` : "Optional"; });
      cb.placeholder = show ? `Est. ${v.coCosts.toLocaleString("en-US")}` : "Optional";
      foldLine(sec, [`<b>${usd.format(x.value)}</b> home`, `<b>${usd.format(x.owed)}</b> owed at ${pct(x.cur)}`, `<b>${usd.format(x.project)}</b> project`, x.hr && `HELOC ${pct(x.hr)}${v.est.helocRate ? " estimated" : ""}`, x.cr && `new loan ${pct(x.cr)}${v.est.coRate ? " estimated" : ""}`]);
      const own = renoTI(d, x), esc = own.esc, tiW = own.what, ti = esc ? ` + ${usd.format(esc)} ${tiW}` : "";
      const tap = cardsOn() ? "tap Change above and type it in" : "type it in above";
      if (!show) { ["#rnHl", "#rnStage", "#rnPay"].forEach((s) => { q(s).innerHTML = ""; }); setExample(sec, ["Type your numbers and the rates to see the payments."]); return; }
      const rate0 = pct(x.cur), ok = x.spare >= 0, U = (v) => usd.format(v), about = (v) => U(Math.round(v / 100) * 100), r = (l, ...c) => `<td>${l}</td>${c.map((v) => `<td>${v}</td>`).join("")}`;
      const coLtv = x.coLoan / x.value * 100, coFits = coLtv <= CO_MAX, close = Math.abs(x.diff) < x.coLoan * 0.01, keep = x.diff >= 0, flip = renoFlip(v), N = x.yrs * 12;
      const costs = close ? `Over ${x.yrs} years the two cost about the same.` : `Over ${x.yrs} years, ${keep ? "keeping" : "replacing"} it costs about ${about(Math.abs(x.diff))} less in interest and costs${x.matched ? (keep ? ", even if you paid the same amount each month on the new loan" : ", if you keep paying the same amount each month") : ""}.`;
      const flips = !flip ? "" : keep ? ` Replacing would start to cost less if your current rate were about ${pct(flip)} or more.` : ` Keeping would cost less if your current rate were under about ${pct(flip)}.`;
      const equity = `You'd borrow about ${about(x.line)}, and today's value supports about ${about(Math.max(0, x.room))} on top of your loan.`;
      const head = !ok ? `About ${about(-x.spare)} short on equity` : close ? "It's close" : keep || !coFits ? `Keep your ${rate0} loan` : "Replace it with a cash-out refinance";
      const say = !ok ? `${equity} ${x.fits >= 1000 ? `A project of about ${about(x.fits)} would fit, or you could pay part in cash.` : "Paying part in cash could help."} Some renovation lines use your home's value after the work instead (not available in all states).`
        : `${!coFits ? `Replacing it probably isn't an option: a new loan would be ${pct(coLtv, 0)} of your home's value, and these refinances usually stop at ${CO_MAX}%.${keep && !close ? ` Even if it were, ${costs.replace(/^Over/, "over")}` : ""}` : costs + flips} <b>You have the equity:</b> ${equity.replace("You'd", "you'd")}`;
      // One row per stage: the mortgage they have (navy) + the project loan (teal)
      const after = x.mort(x.B + 1), split = x.leftM > x.B && x.leftM < N, end = x.mort(N + 1), top = Math.max(...[1, x.B, x.B + 1, N].map((m) => x.mort(m) + x.second(m))) + esc, w = (v) => (v / top * 100).toFixed(2) + "%";
      const step = (t, amt, say, m, n, up = 0, more = "") => `<li><span class="rn-t">${t}</span><b class="rn-a">${amt}</b><span class="rn-bar" aria-hidden="true">${esc ? `<i class="t" style="width:${w(esc)}"></i>` : ""}<i class="m" style="width:${w(m)}"></i><i class="n" style="width:${w(n)}"></i><i class="u" style="width:${w(up)}"></i></span><span class="rn-s">${say}</span>${more}</li>`;
      const yr = (m) => +(m / 12).toFixed(1);
      const btn = (a, t) => `<button type="button" class="rn-b" data-pay="${a}">${t}</button>`;
      const pay = payOpen ? `<div class="rn-form"><b>What ${staff ? "do they" : "do you"} pay each month?</b><div class="affix pre"><span>$</span><input type="number" min="0" step="10" id="rnPayIn" aria-label="Monthly payment today" value="${own.P || ""}"></div>
          <label><input type="checkbox" id="rnPayAll"${d.myPayAll === false ? "" : " checked"}> Taxes and insurance are in it</label><button type="button" class="btn primary" data-pay="save">Use it</button>${btn("close", "Cancel")}</div>`
        : `<span class="rn-s">${own.off ? `<span class="rn-warn">${own.off}</span>` : own.same ? `<span class="rn-warn">That matches the ${U(own.P)} ${staff ? "they" : "you"} pay${d.myPayAll !== false && !esc ? ", so we take it taxes and insurance are paid separately" : ""}.</span>` : ""}<span class="rn-acts">${own.fit ? btn("fit", `Use ${own.fit} years left`) : ""}${own.P ? btn("open", "Change the payment") + btn("undo", "Undo") : btn("open", staff ? "Not what they pay? Type it in" : "Not what you pay? Type it in")}</span></span>`;
      const line = step("Today", `${U(x.curPay + esc)}/mo`, esc ? `${U(x.curPay)} mortgage${ti}${own.assumed ? ` (assumed: it's the rest of the ${U(own.P)}${staff ? "" : " you pay"})` : ""}` : "Your mortgage", x.curPay, 0, 0, pay) +
        step(`While you build, ${x.B} months`, `${U(x.mort(1) + x.io(1) + esc)} to ${U(x.mort(x.B) + x.io(x.B) + esc)}/mo`, `${U(x.mort(1))} mortgage + ${U(x.io(1))} rising to ${U(x.io(x.B))}${ti}. You only pay interest on what you've used.`, x.mort(1), x.io(1), x.io(x.B) - x.io(1)) +
        step(`After the work, to year ${split ? yr(x.leftM) : x.yrs}`, `${U(after + x.h.after + esc)}/mo`, after ? `${U(after)} mortgage + ${U(x.h.after)} to pay the project off${ti}` : `${U(x.h.after)} to pay the project off${ti}. Your mortgage is paid off.`, after, x.h.after) +
        (split ? step(`Years ${yr(x.leftM)} to ${x.yrs}`, `${U(x.h.after + esc)}/mo`, `Your mortgage is paid off. Just the project is left${esc ? `, plus ${tiW}` : ""}.`, 0, x.h.after) : "") +
        step(`After year ${x.yrs}`, `${U(end + esc)}/mo`, end ? `Project paid off. Back to just your mortgage${esc ? `, ${tiW}` : ""}.` : `Both are paid off.${esc ? ` Just ${tiW}.` : ""}`, end, 0);
      const then = end ? `Back to ${U(end + esc)} after year ${x.yrs}.` : esc ? `Just ${tiW} after year ${x.yrs}.` : `Nothing left after year ${x.yrs}.`;
      q("#rnHl").innerHTML =
        hlBox("On your numbers", head, say, ok ? "good" : "", `We count every payment and what you'd still owe after ${x.yrs} years, both ways, with the same money going toward either one each month. Keeping your ${rate0} loan and adding the HELOC works out to a blended rate of ${pct(x.blended, 2)} across both. The new loan would be ${pct(x.cr)} on all of it. Equity: home equity lines can go up to ${HELOC_MAX}% of your home's value, counting both loans: ${U(x.value)} × ${HELOC_MAX}% − ${U(x.owed)} owed = ${U(x.room)}. You'd borrow the ${U(x.project)} project, a ${pct(+d.cushion || 0)} cushion and roughly ${U(x.costs)} in set-up costs. This isn't an approval: what you can borrow depends on your credit, income, the property and the appraisal.`) +
        (skipped.length ? `<p class="rn-fine rn-add">${skipped.length > 1 ? "The HELOC and new loan rates here are" : skipped[0] === "helocRate" ? "The HELOC rate here is" : "The new loan rate here is"} our estimate, not a quote. ${staff ? `You left ${skipped.length > 1 ? "them" : "it"} blank, and your client sees the estimate too. To use your own, ${tap}.` : `Have a rate you've been quoted? To use it, ${tap}.`}</p>` : "") +
        (staff && x.left >= 30 && x.cur + 1 < x.cr ? `<p class="rn-fine rn-add"><b>Check the years left.</b> It says ${x.left}, which would mean they just got their ${rate0} loan. Fewer years left means a higher payment today. Only you see this note.</p>` : "") +
        `<div class="rn-time"><h3>${ABC("A")} Your payment if you keep your loan and use a HELOC</h3><p class="rn-key">${esc ? `<span><i class="t"></i>${tiW[0].toUpperCase() + tiW.slice(1)}</span>` : ""}<span><i class="m"></i>Mortgage you have</span><span><i class="n"></i>Project (HELOC)</span></p><ol>${line}</ol><p class="rn-fine">${esc ? `Principal and interest${ti} a month, the same either way.${own.assumed || (+d.taxes > 0 && +d.insurance > 0) ? "" : ` ${+d.taxes > 0 ? "Insurance is" : "Property taxes are"} extra.`}` : `Principal and interest. Taxes and insurance are extra and stay the same either way. ${cardsOn() ? "Tap Change above to add yours." : "Add yours above to see the full payment."}`} HELOC rates are variable, so its part can change.</p></div>
        <h3 class="rn-h">Your total payment, side by side</h3>` +
        hlBox(`${ABC("A")} Keep your loan + HELOC`, `${U(after + x.h.after + esc)}/mo`, `after the work${esc ? `, with ${tiW}` : ""}. ${then}<br>HELOC ${v.est.helocRate ? "at an estimated " : ""}${pct(x.hr)} variable · APR ${pct(x.hr)}`, "", `${U(x.io(x.B))}/mo interest only is usually the minimum on a HELOC during the draw period (often 10 years). We show ${U(x.h.after)}/mo instead, because paying only the interest doesn't bring the balance down. For a home equity line the APR is the interest rate and doesn't include fees.`) +
        (x.f ? hlBox(`${ABC("B")} Keep your loan + fixed-rate second`, `${U(x.curPay + x.f.pay + esc)}/mo`, `from the first month${esc ? `, with ${tiW}` : ""}. ${then}<br>Fixed ${pct(x.fr)} · APR ${aprTxt(x.fApr)}`, "", `${U(x.curPay)} mortgage + ${U(x.f.pay)} for the project${ti}. The rate doesn't change. You get all ${U(x.line)} on day one and pay interest on all of it from the start, even before the contractor needs it.`) : "") +
        hlBox(`${ABC("C")} Replace it: cash-out refinance`, `${U(x.coPay + esc)}/mo`, `from the first month, for 30 years${esc ? `, with ${tiW}` : ""}. Just one loan.<br>Fixed ${v.est.coRate ? "at an estimated " : ""}${pct(x.cr)} · APR ${aprTxt(x.coApr)} on ${U(x.coLoan)}, including ${v.estCosts || (!d.coTpl && x.coCosts === RENO_FEES) ? `an estimated ${U(x.coCosts)} in closing costs (actual costs vary)` : `about ${U(x.coCosts)} in closing costs`}${coFits ? "" : `<br><b>Probably not available:</b> ${pct(coLtv, 0)} of your home's value`}`, "", `${esc ? `${U(x.coPay)} principal and interest${ti}. ` : ""}A cash-out refinance pays off your ${U(x.owed)} loan and adds the project, the cushion and roughly ${U(x.coCosts)} in closing costs. You have ${x.left} years left now, and a new loan starts over at 30.${coFits ? "" : ` It would be ${pct(coLtv, 0)} of your home's value, and these refinances usually stop at ${CO_MAX}%, so it may not be an option.`}`) +
        (x.f ? "" : `<p class="rn-fine rn-add">${ABC("B")} Want a payment that won't change and still keep your loan? To see it here, add a second mortgage rate: ${tap}.</p>`);
      const months = [...new Set([1, 1 / 3, 2 / 3, 1].map((p, i) => i ? Math.round(x.B * p) : 1))]; // a few steps, so it stays short on a phone
      const fx = (v) => x.f ? v() : null, cells = (...c) => c.filter((v) => v !== null);
      q("#rnStage").innerHTML = `<thead><tr>${cells("", "Used so far", "HELOC payment", fx(() => "Fixed-rate payment")).map((t) => `<th>${t}</th>`).join("")}</tr></thead><tbody>
        ${months.map((m) => `<tr>${r(...cells(`Month ${m}`, usd.format(x.drawn(m)), `${usd.format(x.io(m))}/mo`, fx(() => `${usd.format(x.f.pay)}/mo`)))}</tr>`).join("")}
        <tr class="strong">${r(...cells("After the work", usd.format(x.line), `${usd.format(x.h.after)}/mo`, fx(() => `${usd.format(x.f.pay)}/mo`)))}</tr></tbody>`;
      q("#rnPay").innerHTML = `<thead><tr>${cells("Pay it off in", "HELOC payment after the work", "HELOC interest and costs", fx(() => "Fixed-rate payment"), fx(() => "Fixed-rate interest and costs")).map((t) => `<th>${t}</th>`).join("")}</tr></thead><tbody>
        ${[5, 10, 15, 20].map((y) => { const h = x.heloc(y), f = x.f ? x.fixed(y) : null; return `<tr${y === x.yrs ? ' class="strong"' : ""}>${r(...cells(`${y} years`, `${usd.format(h.after)}/mo`, usd.format(h.paid - x.need), f && `${usd.format(f.pay)}/mo`, f && usd.format(f.paid - x.need)))}</tr>`; }).join("")}</tbody>`;
      setExample(sec, estLines(v, [
        `Your current loan stays as it is: ${usd.format(x.owed)} at the ${rate0} you entered, ${x.left} years left, ${usd2(x.curPay)}/mo principal and interest. ${esc ? `The payments above also include ${usd2(esc)} a month for ${own.assumed ? `${tiW}, assumed from the ${usd2(own.P)} payment you entered` : `the ${tiW} you entered`}, the same with every choice.` : "Taxes and insurance are extra and don't change here."}`,
        `HELOC: ${usd.format(x.line)} at the ${pct(x.hr)} variable rate you entered, drawn evenly over ${x.B} months with interest-only payments, then ${x.yrs * 12 - x.B} payments of ${usd2(x.h.after)}. The rate and payment can change.`,
        x.f ? `Fixed-rate second mortgage: ${usd.format(x.line)} at the fixed ${pct(x.fr)} you entered, ${x.yrs * 12} payments of ${usd2(x.f.pay)}. Estimated APR ${aprTxt(x.fApr)}, counting roughly ${usd.format(x.costs)} in set-up costs. We use the same costs for both.` : "",
        `Set-up costs of roughly ${usd.format(x.costs)} (${pct(+d.orig || 0, 2)} origination + ${usd.format(+d.other || 0)} other; could be more) come out of the money borrowed, leaving ${usd.format(x.need)} for the project and cushion.`,
        x.cr ? `Cash-out refinance: ${usd.format(x.coLoan)}, 30-year fixed at the ${pct(x.cr)} rate you entered. 360 payments of ${usd2(x.coPay)} principal and interest. Estimated APR ${aprTxt(x.coApr)}, counting roughly ${usd.format(x.coCosts)} in closing costs.` : ""
      ]));
    };
    const hl = sec.querySelector("#rnHl"), redo = (to) => { compute(); guardResults(sec); const t = hl.querySelector(to); if (t) t.focus({ preventScroll: true }); };
    const save = () => { const P = +hl.querySelector("#rnPayIn").value || 0; d.myPay = P > 0 && P < 1e5 ? P : ""; d.myPayAll = hl.querySelector("#rnPayAll").checked; payOpen = false; redo("[data-pay]"); changed(); };
    hl.onclick = (e) => {
      const b = e.target.closest("[data-pay]"); if (!b) return; const a = b.dataset.pay; e.preventDefault(); e.stopPropagation();
      if (a === "save") return save();
      if (a === "fit") { const y = sec.querySelector('input[data-k="yrsLeft"]'); y.value = renoTI(d, renoAt(renoRates(d).v)).fit; y.dispatchEvent(new Event("input", { bubbles: true })); return; }
      payOpen = a === "open"; if (a === "undo") { d.myPay = ""; d.myPayAll = true; changed(); }
      redo(payOpen ? "#rnPayIn" : "[data-pay]");
    };
    hl.onkeydown = (e) => { if (e.target.id === "rnPayIn" && e.key === "Enter") { e.preventDefault(); save(); } else if (payOpen && e.key === "Escape") { payOpen = false; redo("[data-pay]"); } };
    sec.querySelector('input[data-k="coCosts"]').addEventListener("input", () => { d.coAuto = false; });
    wireCalc(sec, d, compute, changed);
    wireEstimates(sec, d, EST_KIND.reno);
    sec._reno = compute; if (!RATES) ratesReady.then(() => { if (sec._reno === compute && RATES) { compute(); lineUpBoxes(sec); } }); // estimates arrive a moment later
  }
};
CALCS.reno = RENO;

COMPACT.reno = {
  answer: "#rnHl", main: ["value", "owed", "curRate", "yrsLeft", "taxes", "insurance", "project", "build", "helocRate", "fixRate", "coRate"], empty: ["value", "owed", "curRate", "yrsLeft", "project"], req: ["value", "owed", "curRate", "yrsLeft", "project"],
  ph: { value: "Your best estimate", owed: "From your statement", curRate: "From your statement", yrsLeft: "Like 25", project: "A bid or your best estimate", fixRate: "Optional", taxes: "Optional", insurance: "Optional" },
  groups: { value: "Your home and loan", project: "Your project", helocRate: "Three ways to borrow for it. Skip any rate you don't know." },
  opts: {
    helocRate: ["A", "HELOC", "<b>Keep your loan</b> and add a credit line. Use the money as you need it."],
    fixRate: ["B", "Fixed-rate second mortgage", "<b>Keep your loan</b> and add a second one. All the money up front, same payment."],
    coRate: ["C", "Cash-out refinance", "<b>Replace your loan</b> with one bigger one. No second loan."]
  },
  chips: (d) => [
    ["Should I keep my loan?", RENO.ask(d)],
    ["Can I use the after-remodel value?", "Can I borrow for a renovation based on what my home will be worth after the work is done?"],
    ["HELOC or fixed-rate second?", `For a ${usd.format(+d.project || 0)} renovation, how do I choose between a HELOC and a fixed-rate second mortgage?`]
  ]
};
