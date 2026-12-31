/* DRAFT calculators, group 4: commute, college, cobuy. Loaded only by name (see calcs-draft-base.js). */

/* ---------- Is the cheaper home worth the longer drive? ---------- */
const COMMUTE_WEEKS = 48; // weeks of commuting a year
function commuteAt(d) {
  const days = +d.days || 0, drivers = +d.drivers || 1, down = +d.downPct || 0, rate = +d.rate || 0, ti = +d.ti || 0;
  const trips = days * 2 * COMMUTE_WEEKS * drivers / 12; // one-way trips a month
  // A percent down is the same share of each price; dollars down are the same dollars on each
  const usdDown = d._usd && d._usd.downPct, downOn = (p) => usdDown != null ? Math.min(p, usdDown) : p * down / 100;
  const downA = downOn(+d.priceA || 0), downB = downOn(+d.priceB || 0), loanA = Math.max(0, (+d.priceA || 0) - downA), loanB = Math.max(0, (+d.priceB || 0) - downB);
  const moA = pmtC(loanA, rate, 30) + (+d.priceA || 0) * ti / 1200 + (+d.hoaA || 0);
  const moB = pmtC(loanB, rate, 30) + (+d.priceB || 0) * ti / 1200 + (+d.hoaB || 0);
  const driveA = (+d.milesA || 0) * trips * (+d.perMile || 0), driveB = (+d.milesB || 0) * trips * (+d.perMile || 0) + (+d.tolls || 0);
  const minsA = +d.minsA > 0 ? +d.minsA : (+d.milesA || 0) * 2, minsB = +d.minsB > 0 ? +d.minsB : (+d.milesB || 0) * 2; // blank: 30 mph
  const hoursA = minsA / 60 * days * 2 * COMMUTE_WEEKS * drivers, hoursB = minsB / 60 * days * 2 * COMMUTE_WEEKS * drivers;
  const timeA = (+d.hourly || 0) * hoursA / 12, timeB = (+d.hourly || 0) * hoursB / 12;
  const daily = (+d.daily || 0) * days * COMMUTE_WEEKS * drivers / 12; // coffee, a bought lunch: only what the farther home adds
  const totalA = moA + driveA + timeA, totalB = moB + driveB + daily + timeB;
  const saveHome = moA - moB, moreDrive = driveB - driveA + daily + (timeB - timeA), net = saveHome - moreDrive;
  const perTripMile = trips * (+d.perMile || 0);
  let evenMiles = perTripMile > 0 ? (+d.milesB || 0) + net / perTripMile : null; // minutes held as they are
  if (evenMiles !== null && evenMiles < 0) evenMiles = null;
  return { trips, loanA, loanB, moA, moB, driveA, driveB, minsA, minsB, hoursA, hoursB, timeA, timeB, totalA, totalB, saveHome, moreDrive, net,
    downA, downB, daily, cashDiff: downA - downB, hoursMore: hoursB - hoursA, evenMiles };
}
const commuteMiles = (v) => (Math.round(v * 10) / 10).toLocaleString("en-US") + (Math.round(v * 10) / 10 === 1 ? " mile" : " miles");
const commuteCount = (v) => Math.round(v).toLocaleString("en-US");
const commutePay = (loan, rate) => loan > 0 ? `${pct(rate)}${loan > LEND_FEES ? `, APR ${aprTxt(aprFixed(loan, rate, 30, LEND_FEES))}` : ""}` : "no loan needed";

const COMMUTE = {
  label: "Cheaper home, longer drive?",
  title: () => "Is the cheaper home worth the longer drive?",
  intro: () => "A home farther out can cost less to buy and more to get to. Put both side by side: the house payment, the cost of driving and the hours on the road.",
  note: `Longer drive: each house payment is a 30-year fixed loan plus estimated property taxes, homeowners insurance and any HOA. Driving counts trips to and from work ${COMMUTE_WEEKS} weeks a year at a cost per mile, plus any other commute expenses you add for the farther home. Mortgage insurance, income taxes and parking are not included. ${NOT_ADVISOR}`,
  blank: () => ({ priceA: "", priceB: "", milesA: "", milesB: "", downPct: 10, rate: "", days: 4, drivers: 1, minsA: "", minsB: "", perMile: 0.765, daily: "", tolls: 0, hourly: "", ti: TI_PCT, hoaA: 0, hoaB: 0 }),
  ask: (d) => askCut(`I'm comparing a ${usd.format(+d.priceA || 0)} home ${+d.milesA || 0} miles from work with a ${usd.format(+d.priceB || 0)} home ${+d.milesB || 0} miles out. What should I weigh?`),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>The two homes</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Closer home price", "priceA", d, { pre: "$", step: 5000, help: "The price of the home with the shorter drive." })}
        ${numIn("Farther home price", "priceB", d, { pre: "$", step: 5000, help: "The price of the home with the longer drive." })}
        ${numIn("Closer home to work", "milesA", d, { suf: "miles", step: 1, help: "One way, from the closer home to work. A map app will tell you." })}
        ${numIn("Farther home to work", "milesB", d, { suf: "miles", step: 1, help: "One way, from the farther home to work." })}
        ${amtIn("Down payment", "downPct", d, { step: 1, help: "The share of the price you'd pay up front. Type a percent and we use the same share for both homes, or type dollars and we use the same amount." })}
        ${numIn("Interest rate", "rate", d, { suf: "%", step: 0.125, help: "The rate on a new 30-year loan. Type one you've been quoted, or tap Estimate." })}
      </div>
      <div class="calc-head"><h2>The drive</h2></div>
      <div class="panel fields calc-in">
        ${askSeg("Days a week you commute", "days", d, [[1, "1"], [2, "2"], [3, "3"], [4, "4"], [5, "5"], [6, "6"], [7, "7"]], `We count ${COMMUTE_WEEKS} weeks a year, to leave room for time off and holidays.`)}
        ${askSeg("How many people commute?", "drivers", d, [[1, "1"], [2, "2"]], "Pick 2 if two of you each drive about this far, in separate cars.")}
        ${numIn("Minutes from the closer home", "minsA", d, { suf: "min", step: 1, opt: true, help: "One way. Leave it blank and we assume 30 miles an hour, or 2 minutes a mile." })}
        ${numIn("Minutes from the farther home", "minsB", d, { suf: "min", step: 1, opt: true, help: "One way. Leave it blank and we assume 30 miles an hour, or 2 minutes a mile." })}
        ${numIn("Cost of driving a mile", "perMile", d, { pre: "$", step: 0.01, help: "We start at 76.5 cents, the IRS business mileage rate for 2027. It's an average for gas, wear, insurance and loss of value, and the IRS uses the same rate for electric cars. If yours costs less or more to run, type your own number." })}
        ${numIn("Other commute expenses / day (e.g. coffee)", "daily", d, { pre: "$", step: 1, opt: true, help: "Optional, for each person on each commute day. Count only what the longer drive adds: a coffee because you leave earlier, or lunch out because the farther home is too far to go back to. Leave out anything you'd buy from either home." })}
        ${numIn("Tolls from the farther home / mo", "tolls", d, { pre: "$", step: 10, help: "Any extra tolls or fees each month that only the farther home would bring." })}
        ${numIn("What an hour is worth to you", "hourly", d, { pre: "$", step: 5, opt: true, help: "Optional. Put a dollar figure on an hour of your time and we count the extra hours as a cost." })}
      </div>
      <div class="calc-head"><h2>Other home costs</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Taxes and insurance", "ti", d, { suf: "% of price a year", step: 0.05, help: "Property taxes plus homeowners insurance, as a share of the price each year. It's an estimate, and each home can differ." })}
        ${numIn("Closer home HOA / mo", "hoaA", d, { pre: "$", step: 10, help: "Monthly homeowners association dues. Use 0 if there are none." })}
        ${numIn("Farther home HOA / mo", "hoaB", d, { pre: "$", step: 10, help: "Monthly homeowners association dues. Use 0 if there are none." })}
      </div>
      ${RATE_ASK("how the two homes compare")}
      <div class="results-head"><h2>Home and drive together</h2></div>
      <div class="highlights" id="cmHl"></div>
      <div class="table-wrap"><table id="cmTable"></table></div>
      <details class="good-know"><summary>Good to know</summary><ul>
        <li>The IRS cents-a-mile figure covers gas, wear, insurance and loss of value. Your car may cost less or more.</li>
        <li>Working from home more or less changes the answer a lot. Try a different number of days.</li>
        <li>Try each drive at rush hour before you decide. A map at noon can look very different.</li>
      </ul></details>
      ${EX_BOX}`;
    const raw = d, compute = (d = amtsOf("commute", raw, sec)) => {
      const hl = sec.querySelector("#cmHl"), tb = sec.querySelector("#cmTable"), has = rateIs(d.rate); rateGate(sec, has);
      if (!has || !(+d.priceA > 0) || !(+d.priceB > 0) || [d.milesA, d.milesB].some((v) => v === "")) { hl.innerHTML = ""; tb.innerHTML = ""; setExample(sec, []); return; }
      const x = commuteAt(d), rate = +d.rate, valued = +d.hourly > 0, guessA = !(+d.minsA > 0), guessB = !(+d.minsB > 0);
      const close = Math.abs(x.net) < 50, timeGap = x.timeB - x.timeA, gas = x.driveB - x.driveA;
      let head, big, sub;
      const houseTxt = Math.abs(x.saveHome) < 0.5 ? "The two house payments are the same" : x.saveHome > 0 ? `The farther home's payment is ${monthly(x.saveHome)} lower` : `The farther home's payment is ${monthly(-x.saveHome)} higher`;
      const driveTxt = `${Math.abs(x.moreDrive) < 0.5 ? "the drive costs the same" : x.moreDrive > 0 ? `its drive costs ${monthly(x.moreDrive)} more` : `its drive costs ${monthly(-x.moreDrive)} less`}${valued ? ", counting your time" : ""}`;
      if (close) { head = "Home and drive together"; big = "It's close"; sub = `${houseTxt} and ${driveTxt}.`; }
      else if (x.net > 0) { head = x.saveHome > 0 ? "The farther home still saves about" : "The farther home comes out ahead by about"; big = monthly(x.net); sub = `a month. ${houseTxt} and ${driveTxt}.`; }
      else if (x.saveHome > 0) { head = "The drive eats up the savings"; big = `${monthly(-x.net)} more`; sub = `Living farther out costs more each month. ${houseTxt}, but ${driveTxt}.`; }
      else { head = "The farther home costs more"; big = `${monthly(-x.net)} more`; sub = `a month. ${houseTxt} and ${driveTxt}.`; }
      const days = x.hoursMore / 24, dayTxt = (h) => { const n = Math.round(h / 24); return n >= 1 ? `about ${n} full day${n === 1 ? "" : "s"}` : "less than a full day"; };
      hl.innerHTML =
        hlBox(head, big, sub, "good",
          `We add each home's monthly house payment to its monthly driving cost${x.daily > 0 ? ", other commute expenses" : ""}${valued ? " and the value of your time" : ""}, then compare. Under $50 a month apart, we call it close.${x.evenMiles !== null ? ` With everything else the same, the two come out even when the farther home is about ${commuteMiles(x.evenMiles)} from work, one way.` : ""}`) +
        hlBox("Farther home, house payment", `${usd.format(x.moB)}/mo`, `The closer home is ${usd.format(x.moA)}/mo.<br>Closer: ${commutePay(x.loanA, rate)}<br>Farther: ${commutePay(x.loanB, rate)}`, "",
          `Loan payment, estimated property taxes, homeowners insurance and any HOA.${+d.downPct < 20 ? " With less than 20% down there is usually mortgage insurance too, which isn't counted here." : ""} ${x.cashDiff >= 0 ? `The farther home also takes about ${usd.format(x.cashDiff)} less down payment.` : `The farther home also takes about ${usd.format(-x.cashDiff)} more down payment.`}`) +
        hlBox("Farther home, cost of driving", `${usd.format(x.driveB)}/mo`, `The closer home is ${usd.format(x.driveA)}/mo. That's ${gas >= 0 ? `${usd.format(gas)} more` : `${usd.format(-gas)} less`} from the farther home.${x.daily > 0 ? ` Other commute expenses add ${usd.format(x.daily)} a month.` : ""}${valued ? ` Your time adds another ${sgn(timeGap)} a month to the difference.` : ""}`, "",
          `Miles each way, times ${commuteCount(x.trips)} one-way trips a month, times $${(+d.perMile || 0).toFixed(3).replace(/0$/, "")} a mile${+d.tolls > 0 ? ", plus tolls for the farther home" : ""}.`) +
        hlBox("Farther home, time on the road", `${commuteCount(x.hoursB)} hours a year`, `The closer home is ${commuteCount(x.hoursA)}. ${Math.abs(x.hoursMore) < 0.5 ? "About the same time." : `That's ${commuteCount(Math.abs(x.hoursMore))} ${x.hoursMore > 0 ? "more" : "fewer"} hours, ${dayTxt(Math.abs(x.hoursMore))}.`}`, "",
          `A full day here means 24 hours.${guessA || guessB ? ` Where you left minutes blank, we assumed 30 miles an hour (${guessA && guessB ? "both homes" : guessA ? "the closer home" : "the farther home"}).` : ""}${days > 0 && x.drivers > 1 ? " Hours are added up for both drivers." : ""}`);
      const row = (name, a, b) => `<tr><td>${name}</td><td>${a}</td><td>${b}</td></tr>`;
      tb.innerHTML = `<thead><tr><th>Each month</th><th>Closer</th><th>Farther</th></tr></thead><tbody>
        ${row("House payment", usd.format(x.moA), usd.format(x.moB))}
        ${row("Driving", usd.format(x.driveA), usd.format(x.driveB))}
        ${x.daily > 0 ? row("Other commute expenses", "$0", usd.format(x.daily)) : ""}
        ${valued ? row("Your time", usd.format(x.timeA), usd.format(x.timeB)) : ""}
        <tr class="strong"><td>Total</td><td>${usd.format(x.totalA)}</td><td>${usd.format(x.totalB)}</td></tr>
        ${row("Hours a year", commuteCount(x.hoursA), commuteCount(x.hoursB))}
        ${row("Down payment", usd.format(x.downA), usd.format(x.downB))}</tbody>`;
      const loanLine = (name, loan) => loan > 0 ? `${name}: ${usd.format(loan)} loan, 30-year fixed at the ${pct(rate)} rate you entered, ${usd2(pmtC(loan, rate, 30))}/mo principal and interest, APR ${aprTxt(aprFixed(loan, rate, 30, LEND_FEES))} counting ${usd.format(LEND_FEES)} in lender fees.` : `${name}: paid in cash, so no loan.`;
      setExample(sec, estLines(d, [
        loanLine("Closer home", x.loanA), loanLine("Farther home", x.loanB),
        `${d._usd && d._usd.downPct != null ? usd.format(d._usd.downPct) : pct(+d.downPct || 0, 1)} down on each home. Taxes and insurance estimated at ${pct(+d.ti || 0, 2)} of the price a year, plus HOA as entered.`,
        `Driving: ${+d.days} day${+d.days === 1 ? "" : "s"} a week, ${COMMUTE_WEEKS} weeks a year, ${+d.drivers === 2 ? "two drivers" : "one driver"}, $${(+d.perMile || 0).toFixed(3).replace(/0$/, "")} a mile${x.daily > 0 ? `, plus ${usd2(+d.daily)} a day each in other commute expenses from the farther home` : ""}.${guessA || guessB ? " Blank minutes assume 30 miles an hour." : ""}`,
        "Left out: mortgage insurance, parking, income taxes, closing costs, price changes and any change in gas prices."
      ]));
    };
    wireCalc(sec, d, compute, changed);
    wireEstimates(sec, d, EST_KIND.commute);
  }
};

draftCalc("commute", COMMUTE, {
  answer: "#cmHl",
  main: ["priceA", "priceB", "milesA", "milesB", "downPct", "rate", "days", "drivers", "minsA", "minsB", "perMile", "daily"],
  empty: ["priceA", "priceB", "milesA", "milesB", "minsA", "minsB", "daily", "hourly"],
  req: ["priceA", "priceB", "milesA", "milesB"],
  ph: { priceA: "Shorter drive", priceB: "Longer drive", milesA: "One way", milesB: "One way", minsA: "Optional", minsB: "Optional", daily: "Optional", hourly: "Optional" },
  groups: { priceA: "The two homes", days: "The drive" },
  chips: (d) => [
    ["What should I weigh?", COMMUTE.ask(d)],
    ["What could I afford closer in?", `I'm looking at a ${usd.format(+d.priceA || 0)} home close to work. How do I find out what price I could be approved for?`],
    ["Can I put less down?", `I'm looking at homes around ${usd.format(+d.priceB || 0)}. What are my down payment choices?`]
  ]
}, () => "conv30");

/* ---------- Buy a place while they're in college, or pay rent? ---------- */
function collegeAt(d, years = +d.years || 4) {
  const price = +d.newPrice || 0, rate = +d.rate || 0, m = years * 12;
  const down = price * (+d.downPct || 0) / 100, loan = Math.max(0, price - down), pay = pmtC(loan, rate, 30);
  const mo = pay + price * ((+d.ti || 0) + (+d.upkeep || 0)) / 1200 + (+d.hoa || 0);
  const mateIn = (+d.mates || 0) * (+d.mateRent || 0) * (12 - (+d.vacMos || 0)) / 12, out = mo - mateIn;
  const cashIn = down + (+d.closing || 0), owed = owedAt(loan, rate, 30, m), rentCost = (+d.rentMo || 0) * (+d.rentMos || 0) * years;
  const at = (appr) => { const value = price * growBy(appr, years), back = value * (1 - (+d.sellPct || 0) / 100) - owed; return { value, back, ownCost: cashIn + out * m - back }; };
  const now = at(+d.appr || 0), gap = (g) => rentCost - at(g).ownCost;
  let evenAppr = null;
  if (gap(-20) <= 0 && gap(20) >= 0) { let lo = -20, hi = 20; for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (gap(mid) < 0) lo = mid; else hi = mid; } evenAppr = (lo + hi) / 2; }
  return { years, m, down, loan, pay, mo, mateIn, out, cashIn, owed, value: now.value, back: now.back, ownCost: now.ownCost, rentCost, diff: rentCost - now.ownCost, evenAppr };
}

const COLLEGE = {
  label: "Buy a place while they're in college",
  title: () => "Buy a place for your college kid, or pay rent?",
  intro: () => "Rent for a few school years is money you don't get back. Owning has costs too, and you have to sell or keep the place afterward. See both side by side.",
  note: `College place: compares rent for the school months with buying on a 30-year fixed loan, counting the down payment, closing costs, every monthly cost, roommate rent and what you'd get back from a sale at the end. Home value growth is an estimate, not a promise. Income taxes, mortgage insurance and what your cash could have earned elsewhere are not included. ${NOT_ADVISOR}`,
  blank: () => ({ newPrice: "", rentMo: "", downPct: 20, rate: "", mates: 1, mateRent: "", rentMos: 10, years: 4, appr: 3, sellPct: 6, closing: 4800, ti: TI_PCT, hoa: 0, upkeep: 1, vacMos: 2 }),
  ask: (d) => askCut(`We're thinking about buying a ${usd.format(+d.newPrice || 0)} place for our student instead of paying ${usd.format(+d.rentMo || 0)}/mo in rent. How would the loan work?`),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>Rent or buy</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Price of the place", "newPrice", d, { pre: "$", step: 5000, help: "A condo, townhome or house near the school that you'd think about buying." })}
        ${numIn("Dorm or rent / mo", "rentMo", d, { pre: "$", step: 50, help: "What your student would pay each month for a dorm or a rental instead." })}
        ${amtIn("Down payment", "downPct", d, { step: 1, help: "The share of the price you'd pay up front. The least allowed depends on how the home will be used and on the loan." })}
        ${numIn("Interest rate", "rate", d, { suf: "%", step: 0.125, help: "The rate on a new 30-year loan. The estimate is for a home you live in, so your rate may differ for this one." })}
      </div>
      <div class="calc-head"><h2>Roommates and time</h2></div>
      <div class="panel fields calc-in">
        ${askSeg("Roommates who'd pay rent", "mates", d, [[0, "None"], [1, "1"], [2, "2"], [3, "3"]], "Not counting your own student.")}
        ${numIn("Rent from each roommate / mo", "mateRent", d, { pre: "$", step: 25, opt: true, help: "What a room near the school rents for. Leave it blank if there are no roommates." })}
        ${askSeg("Months a year with no roommate rent", "vacMos", d, [[0, "0"], [2, "2"], [3, "3"]], "Summers and gaps between roommates.")}
        ${askSeg("Months a year your student would pay rent", "rentMos", d, [[9, "9"], [10, "10"], [12, "12"]], "If you rent, how many months each year you'd pay for.")}
        ${askSeg("Years until you'd sell", "years", d, [[2, "2"], [3, "3"], [4, "4"], [5, "5"], [6, "6"]], "How long you'd own the place.")}
      </div>
      <div class="calc-head"><h2>Costs of owning</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Home value growth / yr", "appr", d, { suf: "%", step: 0.5, min: -10, help: "An estimate, not a promise. Prices can fall, especially over a few years. Try 0 or a negative number too." })}
        ${amtIn("Commissions and selling costs", "sellPct", d, { step: 0.5, help: "Agent commissions, title and other selling costs. Commissions are negotiable." })}
        ${amtIn("Closing costs to buy", "closing", d, { step: 100, help: "Lender fees, appraisal, title and recording. This is a rough estimate." })}
        ${amtIn("Taxes and insurance", "ti", d, { step: 0.05, help: "Property taxes plus homeowners insurance, as a share of the price each year. It's an estimate." })}
        ${amtIn("Upkeep", "upkeep", d, { step: 0.25, help: "Money for repairs and wear. About 1% a year is a common set-aside." })}
        ${numIn("HOA / mo", "hoa", d, { pre: "$", step: 10, help: "Monthly homeowners association dues. Use 0 if there are none." })}
      </div>
      ${RATE_ASK("how owning and renting compare")}
      <div class="results-head"><h2>Own or rent</h2></div>
      <div class="highlights" id="clHl"></div>
      <div class="table-wrap"><table id="clTable"></table></div>
      <details class="good-know"><summary>Good to know</summary><ul>
        <li>How you or your student will use the home changes the loan. A home for a student usually isn't treated as the parents' own home, so the down payment and terms may differ. Ask us.</li>
        <li>Your student may be able to be on the loan and live there. It depends on their credit, income and the property.</li>
        <li>Someone has to handle repairs and roommates. A property manager costs extra, and that isn't counted here.</li>
        <li>Roommate rent is income. Ask a tax professional how to report it.</li>
        <li>The market can drop during a short stay, and you might sell for less than you paid.</li>
        <li>Financial aid can count property you own. Ask the school's aid office.</li>
      </ul></details>
      ${EX_BOX}`;
    const raw = d, compute = (d = amtsOf("college", raw, sec)) => {
      const hl = sec.querySelector("#clHl"), tb = sec.querySelector("#clTable"), has = rateIs(d.rate); rateGate(sec, has);
      if (!has || !(+d.newPrice > 0) || d.rentMo === "") { hl.innerHTML = ""; tb.innerHTML = ""; setExample(sec, []); return; }
      const x = collegeAt(d), rate = +d.rate, yrs = `${x.years} years`, close = Math.abs(x.diff) < 3000;
      const apr = x.loan > 0 ? aprTxt(aprFixed(x.loan, rate, 30, LEND_FEES)) : null;
      const costWords = (v) => v >= 0 ? `costs about ${about(v)}` : `leaves you about ${about(-v)} ahead`;
      const g = x.evenAppr, gTxt = g === null ? "" : `${pct(Math.abs(Math.round(g * 10) / 10), 1)} a year`;
      hl.innerHTML =
        hlBox(close ? `Over ${yrs}` : x.diff > 0 ? `Owning costs less over ${yrs}` : `Renting costs less over ${yrs}`, close ? "It's close" : `About ${about(Math.abs(x.diff))} less`,
          `Owning ${costWords(x.ownCost)}. Renting costs about ${about(x.rentCost)}. This assumes the home's value changes ${pct(+d.appr || 0, 1)} a year, which is an estimate.`, "good",
          `Owning: the cash to buy, plus ${x.m} months of costs after roommate rent, minus what you'd get back from a sale. Renting: ${usd.format(+d.rentMo || 0)} times ${+d.rentMos} months times ${x.years} years. Under $3,000 apart, we call it close.`) +
        hlBox(x.out >= 0 ? "Your cost each month" : "Left over each month", monthly(Math.abs(x.out)),
          `${x.out >= 0 ? "That's after roommate rent" : "Roommate rent covers the costs"}. Rent would be ${monthly(+d.rentMo || 0)} for ${+d.rentMos} months a year.<br>${x.loan > 0 ? `Loan payment ${usd.format(x.pay)} at ${pct(rate)}, APR ${apr}` : "No loan needed"}`, "",
          `Owning costs ${monthly(x.mo)}: loan payment, taxes, insurance, upkeep and any HOA. Roommate rent averages ${monthly(x.mateIn)} over the year.${+d.mates > 0 && !(+d.mateRent > 0) ? " Add the rent each roommate would pay to count it." : ""}${+d.downPct < 20 && x.loan > 0 ? " With less than 20% down there is usually mortgage insurance too, which isn't counted." : ""}`) +
        hlBox("Cash to buy", usd.format(x.cashIn), `That's ${usd.format(x.down)} down and ${usd.format(+d.closing || 0)} in closing costs.`) +
        hlBox(x.back >= 0 ? `You'd walk away with, after ${yrs}` : `You'd need to bring, after ${yrs}`, about(Math.abs(x.back)),
          `That's a sale price of about ${about(x.value)}, less selling costs and ${about(x.owed)} still owed.`) +
        hlBox("Growth needed to break even", g === null ? "Outside our range" : Math.abs(g) < 0.05 ? "No change" : g > 0 ? `Up ${gTxt}` : `Down ${gTxt}`,
          g === null ? (x.diff > 0 ? "Owning comes out ahead even if the value fell 20% a year." : "Renting comes out ahead even if the value rose 20% a year.") : g < -0.05 ? "Owning and renting come out even if the value falls this much." : "Owning and renting come out even at this change in value.");
      const ys = [2, 3, 4, 5, 6];
      tb.innerHTML = `<thead><tr><th>Years</th><th>Owning costs</th><th>Renting costs</th><th>Difference</th></tr></thead><tbody>
        ${ys.map((y) => { const r = collegeAt(d, y); return `<tr${y === x.years ? ' class="strong"' : ""}><td>${y}</td><td>${r.ownCost >= 0 ? usd.format(r.ownCost) : `${usd.format(-r.ownCost)} ahead`}</td><td>${usd.format(r.rentCost)}</td><td>${Math.abs(r.diff) < 3000 ? "close" : `${usd.format(Math.abs(r.diff))} less to ${r.diff > 0 ? "own" : "rent"}`}</td></tr>`; }).join("")}</tbody>`;
      setExample(sec, estLines(d, [
        x.loan > 0 ? `${usd.format(x.loan)} loan on a ${usd.format(+d.newPrice)} place (${pct(+d.downPct || 0, 1)} down), 30-year fixed at the ${pct(rate)} rate you entered, ${usd2(x.pay)}/mo principal and interest. APR ${apr}, counting ${usd.format(LEND_FEES)} in lender fees.` : `The ${usd.format(+d.newPrice)} place is paid in cash, so there is no loan.`,
        `Owning: ${usd.format(x.cashIn)} to buy, taxes and insurance ${pct(+d.ti || 0, 2)} and upkeep ${pct(+d.upkeep || 0, 2)} of the price a year, HOA ${monthly(+d.hoa || 0)}. These are held flat.`,
        `Roommates: ${+d.mates} at ${monthly(+d.mateRent || 0)} each, with ${+d.vacMos} months a year empty. Rent for your student: ${monthly(+d.rentMo || 0)} for ${+d.rentMos} months a year, held flat.`,
        `Sold after ${yrs}, with value changing ${pct(+d.appr || 0, 1)} a year (an estimate, not a promise) and ${pct(+d.sellPct || 0, 1)} selling costs.`,
        "Left out: mortgage insurance, property management, income taxes and what your cash could have earned elsewhere."
      ]));
    };
    wireCalc(sec, d, compute, changed);
    wireEstimates(sec, d, EST_KIND.college);
  }
};

draftCalc("college", COLLEGE, {
  answer: "#clHl",
  main: ["newPrice", "rentMo", "downPct", "rate", "mates", "mateRent", "years"],
  empty: ["newPrice", "rentMo", "mateRent"],
  req: ["newPrice", "rentMo"],
  ph: { newPrice: "A place near school", rentMo: "Per month", mateRent: "Optional" },
  groups: { newPrice: "Rent or buy", mates: "Roommates and time" },
  chips: (d) => [
    ["How would the loan work?", COLLEGE.ask(d)],
    ["Can our student be on it?", "Can my college student be on the loan for a home they would live in? What would a lender look at?"],
    ["How much down?", `How much down would we need to buy a ${usd.format(+d.newPrice || 0)} place for our student to live in?`]
  ]
}, () => "conv30");

/* ---------- Buying together: who puts in what? ---------- */
function cobuyAt(d) {
  const price = +d.newPrice || 0, rate = +d.rate || 0, downA = +d.downA || 0, downB = +d.downB || 0, share = (+d.payA || 0) / 100, closing = +d.closing || 0;
  const down = downA + downB, loan = Math.max(0, price - down), pay = pmtC(loan, rate, 30);
  const mo = pay + price * (+d.ti || 0) / 1200 + (+d.hoa || 0), moA = mo * share, moB = mo - moA;
  const years = +d.years || 5, m = years * 12, value = price * growBy(d.appr, years), owed = owedAt(loan, rate, 30, m);
  const net = value * (1 - (+d.sellPct || 0) / 100) - owed;
  const upA = downA + closing * share, upB = downB + closing * (1 - share), inA = upA + moA * m, inB = upB + moB * m;
  const half = { A: net / 2, B: net / 2 };
  const byDown = down > 0 ? downA / down : share;
  const downBack = net >= down ? { A: downA + (net - down) * share, B: downB + (net - down) * (1 - share) } : { A: net * byDown, B: net * (1 - byDown) };
  const inShare = inA + inB > 0 ? inA / (inA + inB) : 0.5, byAll = { A: net * inShare, B: net * (1 - inShare) };
  return { down, loan, pay, mo, moA, moB, years, m, value, owed, net, upA, upB, inA, inB, half, downBack, byAll };
}

const COBUY = {
  label: "Buying together: who puts in what?",
  title: () => "Buying together: who puts in what?",
  intro: () => "Two people, different down payments, maybe different shares of the monthly cost. See what each of you puts in, and three ways you could split the money when you sell.",
  note: `Buying together: a 30-year fixed loan plus estimated property taxes, homeowners insurance and any HOA, then a sale after the years you pick. Home value growth is an estimate, not a promise. Mortgage insurance, upkeep and income taxes are not included. This is not a legal agreement. ${NOT_ADVISOR}`,
  blank: () => ({ newPrice: "", downA: "", downB: "", rate: "", payA: 50, closing: 4800, ti: TI_PCT, hoa: 0, appr: 3, sellPct: 6, years: 5 }),
  ask: (d) => askCut(`Two of us want to buy a ${usd.format(+d.newPrice || 0)} home with ${usd.format(+d.downA || 0)} and ${usd.format(+d.downB || 0)} down. How does buying together work?`),
  mount(sec, d, changed) {
    sec.innerHTML = `
      <div class="calc-head"><h2>The home and what you each bring</h2></div>
      <div class="panel fields calc-in">
        ${numIn("Home price", "newPrice", d, { pre: "$", step: 5000, help: "The price of the home you'd buy together." })}
        ${amtIn("Person 1 down payment", "downA", d, { step: 1000, help: "Cash the first person puts toward the down payment. It can be 0." })}
        ${amtIn("Person 2 down payment", "downB", d, { step: 1000, help: "Cash the second person puts toward the down payment. It can be 0." })}
        ${numIn("Person 1 pays monthly", "payA", d, { suf: "%", step: 5, help: "Person 1's share of the monthly cost. Person 2 pays the rest. We split closing costs the same way." })}
        ${numIn("Interest rate", "rate", d, { suf: "%", step: 0.125, help: "The rate on a new 30-year loan. Type one you've been quoted, or tap Estimate." })}
      </div>
      <div class="calc-head"><h2>Costs and the sale</h2></div>
      <div class="panel fields calc-in">
        ${amtIn("Closing costs to buy", "closing", d, { step: 100, help: "Lender fees, appraisal, title and recording. This is a rough estimate." })}
        ${amtIn("Taxes and insurance", "ti", d, { step: 0.05, help: "Property taxes plus homeowners insurance, as a share of the price each year. It's an estimate." })}
        ${numIn("HOA / mo", "hoa", d, { pre: "$", step: 10, help: "Monthly homeowners association dues. Use 0 if there are none." })}
        ${numIn("Home value growth / yr", "appr", d, { suf: "%", step: 0.5, min: -10, help: "An estimate, not a promise. Try 0 or a negative number too." })}
        ${amtIn("Commissions and selling costs", "sellPct", d, { step: 0.5, help: "Agent commissions, title and other selling costs. Commissions are negotiable." })}
      </div>
      ${RATE_ASK("what each of you would pay")}
      <div class="results-head"><h2>If you sell later</h2><div><span class="seg-label">Sell after</span>${segIn("years", d, [3, 5, 7, 10], "yrs")}</div></div>
      <div class="highlights" id="cbHl"></div>
      <div class="table-wrap"><table id="cbTable"></table></div>
      <details class="good-know"><summary>Good to know</summary><ul>
        <li>Everyone on the loan is responsible for the whole payment, whatever you agree between yourselves.</li>
        <li>How you hold title matters. It can decide who owns what share.</li>
        <li>Put your agreement in writing: what happens if someone wants out, stops paying or dies. A real estate attorney can write it.</li>
        <li>If one of you buys the other out later, that usually means a refinance.</li>
        <li>With less than 20% down there is usually mortgage insurance, which isn't counted here.</li>
        <li>Most lenders look at everyone's income, debts and credit.</li>
      </ul></details>
      ${EX_BOX}`;
    const raw = d, compute = (d = amtsOf("cobuy", raw, sec)) => {
      const hl = sec.querySelector("#cbHl"), tb = sec.querySelector("#cbTable"), has = rateIs(d.rate); rateGate(sec, has);
      if (!has || !(+d.newPrice > 0) || d.downA === "" || d.downB === "") { hl.innerHTML = ""; tb.innerHTML = ""; setExample(sec, []); return; }
      const x = cobuyAt(d), rate = +d.rate, price = +d.newPrice, pA = +d.payA || 0, yrs = `${x.years} years`;
      if (x.down > price) {
        hl.innerHTML = hlBox("Check the down payments", "More than the price", `Together they come to ${usd.format(x.down)} on a ${usd.format(price)} home. Lower one of them to see the results.`, "good");
        tb.innerHTML = ""; setExample(sec, []); return;
      }
      const ways = [["Split it in half", x.half], ["Down payments back first, then split the rest", x.downBack], ["By everything each put in", x.byAll]];
      const as = ways.map((w) => w[1].A), lo = Math.min(...as), hi = Math.max(...as);
      const range = Math.round(lo) === Math.round(hi) ? `All three ways give Person 1 about ${x.net >= 0 ? about(lo) : about(-lo)}${x.net >= 0 ? "" : " to bring"}.`
        : x.net >= 0 ? `Depending on how you split it, Person 1 gets between ${about(lo)} and ${about(hi)}.` : `Depending on how you split it, Person 1 would bring between ${about(-hi)} and ${about(-lo)}.`;
      const apr = x.loan > 0 ? aprTxt(aprFixed(x.loan, rate, 30, LEND_FEES)) : null;
      const loanTxt = x.loan > 0 ? `Whole loan payment ${usd.format(x.pay)} at ${pct(rate)}, APR ${apr}` : "No loan needed";
      hl.innerHTML =
        hlBox(x.net >= 0 ? `If you sell after ${yrs}` : `If you sell after ${yrs}, you'd be short`, x.net >= 0 ? `About ${about(x.net)} to split` : `About ${about(-x.net)}`,
          `${x.net >= 0 ? "" : "That's money you'd have to bring to closing. "}${range}`, "good",
          `That's a sale price of about ${about(x.value)} if the value changes ${pct(+d.appr || 0, 1)} a year (an estimate, not a promise), less ${pct(+d.sellPct || 0, 1)} selling costs and ${about(x.owed)} still owed on the loan.`) +
        hlBox("Person 1 each month", monthly(x.moA), `That's ${pct(pA, 1)} of ${monthly(x.mo)}, plus ${usd.format(x.upA)} up front.<br>${loanTxt}`, "",
          `Up front is the down payment plus this person's share of closing costs. The monthly cost is the loan payment, estimated taxes and insurance, and any HOA.`) +
        hlBox("Person 2 each month", monthly(x.moB), `That's ${pct(100 - pA, 1)} of ${monthly(x.mo)}, plus ${usd.format(x.upB)} up front.<br>${loanTxt}`, "",
          `Over ${yrs}, Person 1 puts in about ${about(x.inA)} in all and Person 2 about ${about(x.inB)}.`);
      const cell = (v) => x.net >= 0 ? sgn(v) : v < 0 ? `bring ${usd.format(-v)}` : usd.format(v);
      tb.innerHTML = `<thead><tr><th>Ways to split</th><th>Person 1</th><th>Person 2</th></tr></thead><tbody>
        ${ways.map(([name, w]) => `<tr><td>${name}</td><td>${cell(w.A)}</td><td>${cell(w.B)}</td></tr>`).join("")}
        <tr><td>Each put in over ${yrs}</td><td>${usd.format(x.inA)}</td><td>${usd.format(x.inB)}</td></tr></tbody>`;
      const note = sec.querySelector("#cbNote") || (tb.closest(".table-wrap").insertAdjacentHTML("afterend", `<p class="est-note" id="cbNote"></p>`), sec.querySelector("#cbNote"));
      note.textContent = `None of these is the right one. Agree on one before you buy.${x.net < x.down && x.down > 0 ? " The sale wouldn't return all of the down payments, so the second way shares what there is by down payment." : ""}`;
      setExample(sec, estLines(d, [
        x.loan > 0 ? `${usd.format(x.loan)} loan on a ${usd.format(price)} home with ${usd.format(x.down)} down, 30-year fixed at the ${pct(rate)} rate you entered, ${usd2(x.pay)}/mo principal and interest. APR ${apr}, counting ${usd.format(LEND_FEES)} in lender fees.` : `The ${usd.format(price)} home is paid in cash, so there is no loan.`,
        `Taxes and insurance ${pct(+d.ti || 0, 2)} of the price a year and HOA ${monthly(+d.hoa || 0)}, held flat. Closing costs ${usd.format(+d.closing || 0)}, split like the monthly cost.`,
        `Sold after ${yrs}, with value changing ${pct(+d.appr || 0, 1)} a year (an estimate, not a promise) and ${pct(+d.sellPct || 0, 1)} selling costs.`,
        "Left out: mortgage insurance, upkeep, repairs, income taxes and any legal costs."
      ]));
    };
    const clearNote = () => { const n = sec.querySelector("#cbNote"); if (n && !sec.querySelector("#cbTable").innerHTML) n.textContent = ""; };
    wireCalc(sec, d, () => { compute(); clearNote(); }, changed);
    wireEstimates(sec, d, EST_KIND.cobuy);
  }
};

draftCalc("cobuy", COBUY, {
  answer: "#cbHl",
  main: ["newPrice", "downA", "downB", "payA", "rate"],
  empty: ["newPrice", "downA", "downB"],
  req: ["newPrice", "downA", "downB"],
  ph: { newPrice: "A price you're looking at", downA: "Cash they'd put in", downB: "Cash they'd put in" },
  chips: (d) => [
    ["How does buying together work?", COBUY.ask(d)],
    ["How much could we borrow?", "Two of us want to buy a home together. How do lenders look at both of our incomes, debts and credit?"],
    ["What if one wants out later?", "If two of us buy a home together and one later wants to leave the loan, what are the choices?"]
  ]
}, () => "conv30");

// Each calculator needs its own section on the page. Made here only if the page (or the draft base) hasn't already.
["commute", "college", "cobuy"].forEach((k) => {
  if (document.getElementById(k + "Sec")) return;
  const s = document.createElement("section"); s.id = k + "Sec"; s.className = "calc-pane"; s.hidden = true;
  const at = document.getElementById("whatIf"); if (at) at.before(s);
});
