/* What each calculator can send with "Send to my agent" / "Send to my child" (David 2026-12-31, plan https://claude.ai/artifact/F37ccvDytFGdKpsBs78L2H).
   One list used in three places: the send box (send-results.js), the page the other person reads (sent.html) and Website leads (leads.html).
   A line travels as plain numbers only, never words: { offer: [521100, 500000] }. The words around them live here, so nobody can use the page
   to publish their own text. The server (draft-reader, SENT_KEYS) accepts only these calculators, these lines and this many numbers each:
   when you add a line here, add it there too (tests/sent-results-server.test.ts compares the two).
   Rules: on = on to start; private lines start off. Never offer a credit score, ages, names or military service (the VA offer is the exception).
   A line with a payment always brings its rate, APR, term, loan and down payment with it (fine). warn() is told to the sender only. */
(function (root) {
  const nf = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  const U = (v) => nf.format(+v || 0), P = (v, d = 3) => (+v || 0).toFixed(d).replace(/\.?0+$/, "") + "%", mo = (v) => U(v) + "/mo";
  const LOAN = ["", "Conventional", "FHA", "Jumbo", "DSCR (rental)"]; // VA and professional loans are left as 0: they give away military service or a job
  const at = (r, apr, est) => `${est ? "Estimated " : ""}${P(r)}, APR ${P(apr)}`;
  const PROMISE = "This is a starting point, not a pre-approval.";
  const SENT = {
    vadebt: {
      aud: "agent", button: "Send to my agent", title: "An offer that helps pay off debts", msg: "an offer idea that uses my VA loan",
      never: "The names of your debts are never sent.",
      warn: (L) => L.credit ? `The seller credit shows you have at least ${U(L.credit[0])} in debts. If the link is passed to the seller, they'd see it too.` : "",
      point: "The price and every credit have to be written into the purchase contract. VA limits what the seller can pay toward debts and extras to 4% of the appraised value. Normal closing costs don't count toward that.",
      help: "She can check the offer and the loan before it's written.", fine: "Not affiliated with or endorsed by the Department of Veterans Affairs.",
      lines: {
        offer: { l: "Offer price", n: 2, on: 1, v: (a) => U(a[0]), s: (a) => a[0] !== a[1] ? `Instead of the ${U(a[1])} asking price` : "The same as the asking price" },
        credit: { l: "Seller pays toward the buyer's debts", n: 1, on: 1, v: (a) => U(a[0]), s: () => "As a credit at closing" },
        cc: { l: "Seller pays toward closing costs", n: 1, on: 1, v: (a) => U(a[0]) },
        fee: { l: "Seller pays the VA funding fee", n: 1, on: 1, v: (a) => "About " + U(a[0]) },
        appr: { l: "Home needs to appraise for", n: 1, on: 1, v: (a) => U(a[0]), s: () => "At least this much" },
        net: { l: "Seller keeps about", n: 4, on: 1, needs: "credit", v: (a) => U(a[0]), s: (a) => `After ${P(a[1], 2)} selling costs. A plain ${U(a[2])} offer would leave ${U(a[3])}.` },
        loan: { l: "Loan type", n: 1, on: 1, v: () => "VA", s: () => "30-year fixed" },
        debts: { l: "Total debts", n: 1, v: (a) => U(a[0]) },
        dpay: { l: "Monthly debt payments", n: 1, v: (a) => mo(a[0]) },
        income: { l: "Income", n: 1, v: (a) => U(a[0]), s: () => "A year, before taxes" },
        pay: { l: "House payment", n: 7, v: (a) => mo(a[0]), s: (a) => `With taxes, insurance and any HOA. ${at(a[2], a[3], a[6])}`,
          fine: (a) => `VA 30-year fixed, ${a[5] > 0 ? P(a[5], 1) + " down" : "no money down"}, ${U(a[4])} loan at ${a[6] ? "an estimated " : ""}${P(a[2])}, APR ${P(a[3])}, 360 payments of ${U(a[1])} principal and interest. The house payment adds estimated taxes, insurance and any HOA.` }
      }
    },
    giftkids: {
      aud: "child", button: "Send to my child", title: "What a gift could do for your home", msg: "what a gift could do for your home",
      never: "Ages, names and how long your savings last are never sent.", warn: () => "",
      point: "The lender will ask for a gift letter. That's a signed note saying no repayment is expected.", help: "She can explain how a gift works with your loan.",
      lines: {
        gift: { l: "The gift", n: 1, on: 1, v: (a) => U(a[0]), s: () => "Toward buying a home" },
        price: { l: "Home price", n: 1, on: 1, v: (a) => U(a[0]) },
        with: { l: "Payment with the gift", n: 6, on: 1, v: (a) => mo(a[0]), s: (a) => `Principal and interest. ${at(a[1], a[2], a[5])}`,
          fine: (a) => `With the gift: 30-year fixed at ${P(a[1])}, APR ${P(a[2])}, ${U(a[3])} loan, ${P(a[4], 1)} down, 360 payments of ${U(a[0])} principal and interest. Taxes, insurance and any mortgage insurance are extra.` },
        without: { l: "Payment without it", n: 6, on: 1, v: (a) => mo(a[0]), s: (a) => `Principal and interest. ${at(a[1], a[2], a[5])}`,
          fine: (a) => `Without the gift: 30-year fixed at ${P(a[1])}, APR ${P(a[2])}, ${U(a[3])} loan, ${P(a[4], 1)} down, 360 payments of ${U(a[0])} principal and interest. Taxes, insurance and any mortgage insurance are extra.` },
        savings: { l: "Our savings", n: 1, v: (a) => U(a[0]), s: () => "Before the gift" },
        home: { l: "Our home's value", n: 1, v: (a) => U(a[0]) },
        ends: { l: "What each child could end up with", n: 4, v: (a) => a[3] > 1 ? `${U(a[0])} and ${U(a[1])}` : U(a[0]),
          s: (a) => a[3] > 1 ? `The child helped now is first, then ${a[3] > 2 ? "each other child" : "the other child"}. Counts the gift, ${Math.round(a[2])} years from now. An estimate, not a promise.` : `Counts the gift, ${Math.round(a[2])} years from now. An estimate, not a promise.` }
      }
    },
    aff: {
      aud: "agent", button: "Send to my agent", title: "The price range to shop in", msg: "the price range I'm looking in",
      never: "Credit score, military service and your job are never sent.",
      warn: (L) => L.price ? `${U(L.price[0])} is the most you may qualify for. If you'd rather keep that to yourself, turn it off and just tell them the price you're comfortable with.` : "",
      point: PROMISE + " A pre-approval from Stephanie comes before an offer.", help: "She can turn this into a pre-approval.",
      lines: {
        price: { l: "Homes up to", n: 1, on: 1, v: (a) => U(a[0]), s: () => "The most they may qualify for" },
        loan: { l: "Loan type", n: 2, on: 1, v: (a) => LOAN[a[0]] || "To be decided", s: (a) => `${Math.round(a[1])}-year fixed` },
        pay: { l: "Estimated monthly payment", mine: "Monthly payment (also shows your down payment)", n: 9, v: (a) => mo(a[0]), s: (a) => `With taxes, insurance and any mortgage insurance. ${at(a[2], a[3], a[8])}`,
          fine: (a) => `${LOAN[a[7]] ? LOAN[a[7]] + " " : ""}${Math.round(a[6])}-year fixed, ${U(a[5])} down, ${U(a[4])} loan at ${a[8] ? "an estimated " : ""}${P(a[2])}, APR ${P(a[3])}, ${Math.round(a[6] * 12)} payments of ${U(a[1])} principal and interest. The monthly payment adds estimated taxes, insurance and any mortgage insurance or HOA.` },
        income: { l: "Income", n: 1, v: (a) => U(a[0]), s: () => "A year, before taxes" },
        debts: { l: "Monthly debt payments", n: 1, v: (a) => mo(a[0]) },
        down: { l: "Down payment", n: 1, v: (a) => U(a[0]) },
        cash: { l: "Cash to close", mine: "Cash to close (includes your down payment)", n: 1, v: (a) => U(a[0]), s: () => "Down payment, closing costs and prepaids" }
      }
    },
    close: {
      aud: "agent", button: "Send to my agent", title: "Estimated closing costs", msg: "the closing costs I'm planning for",
      never: "", warn: () => "", point: "These are estimates. The Loan Estimate from the lender has the real numbers.", help: "She can go over the costs and what a seller could cover.",
      lines: {
        price: { l: "Home price", n: 1, on: 1, v: (a) => U(a[0]) },
        costs: { l: "Closing costs", n: 1, on: 1, v: (a) => U(a[0]), s: () => "Lender, appraisal, title and recording" },
        escrow: { l: "Insurance and escrow account", n: 1, on: 1, v: (a) => U(a[0]), s: () => "The first year of insurance, plus money held for taxes and insurance" },
        credit: { l: "Seller credit", n: 1, on: 1, v: (a) => U(a[0]), s: () => "Paid by the seller at closing" },
        loan: { l: "Loan type", n: 1, on: 1, v: (a) => LOAN[a[0]] || "To be decided" },
        down: { l: "Down payment", n: 2, v: (a) => U(a[0]), s: (a) => `${P(a[1], 1)} of the price` },
        cash: { l: "Total cash to close", mine: "Total cash to close (includes your down payment)", n: 1, v: (a) => U(a[0]), s: () => "Down payment, closing costs and escrows, less any seller credit" }
      }
    },
    buydown: {
      aud: "agent", button: "Send to my agent", title: "A lower payment for the first years", msg: "a rate buydown idea for the offer",
      never: "", warn: () => "", point: "The credit has to be written into the purchase contract. How much a seller or builder can pay depends on the loan type and the down payment.", help: "She can check how much the seller can pay on this loan.",
      lines: {
        cost: { l: "What it costs", n: 2, on: 1, v: (a) => U(a[0]), s: (a) => a[1] === 1 ? "The credit to ask the seller or builder for" : "Paid by the buyer at closing" },
        kind: { l: "Type of buydown", n: 1, on: 1, v: (a) => ["", "1\u20110", "2\u20111", "3\u20112\u20111"][a[0]] || "", s: (a) => ["", "The rate is 1 point lower in year 1", "The rate is 2 points lower in year 1 and 1 point lower in year 2", "The rate is 3, 2 and 1 points lower in the first three years"][a[0]] || "" },
        pays: { l: "Payment in year 1", mine: "Payment each year (also shows your rate)", n: 9, on: 1, v: (a) => mo(a[0]), s: (a) => `${a[1] ? `Year 2: ${mo(a[1])}. ` : ""}${a[2] ? `Year 3: ${mo(a[2])}. ` : ""}After that, ${mo(a[3])}. Principal and interest.`,
          fine: (a) => `${Math.round(a[7])}-year fixed, ${U(a[6])} loan at ${a[8] ? "an estimated " : ""}${P(a[4])}, APR ${P(a[5])}, ${Math.round(a[7] * 12)} payments. The payment is lower at first because of the buydown, then ${U(a[3])} a month for the rest of the loan. Principal and interest only; taxes and insurance are extra.` },
        loan: { l: "Loan amount", n: 1, v: (a) => U(a[0]) }
      }
    }
  };
  const esc = (t) => String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const good = (kind, k, a) => { const x = SENT[kind] && SENT[kind].lines[k]; return !!x && Array.isArray(a) && a.length === x.n && a.every((v) => typeof v === "number" && isFinite(v)); };
  // [{ k, label, value, say, on }] in the calculator's order, for the numbers that are there
  function rowsOf(kind, L, mine) {
    const m = SENT[kind]; if (!m || !L) return [];
    return Object.entries(m.lines).filter(([k]) => good(kind, k, L[k])).map(([k, x]) => ({ k, on: !!x.on, needs: x.needs || "", label: mine && x.mine || x.l, value: x.v(L[k]), say: x.s ? x.s(L[k]) : "" }));
  }
  const day = (t) => new Date(t).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  // The page itself. Also drawn inside the send box as the preview, so the sender sees exactly what goes. o: { kind, lines, from, at, aud, asked }
  function pageHtml(o) {
    const m = SENT[o.kind], rows = rowsOf(o.kind, o.lines), big = rows[0], rest = rows.slice(1); if (!m || !big) return "";
    const fine = Object.entries(m.lines).filter(([k, x]) => x.fine && good(o.kind, k, o.lines[k])).map(([k, x]) => x.fine(o.lines[k])).concat(m.fine || []).join(" ");
    return `<div class="sp-top"><img src="https://thatmortgagecouple.pages.dev/assets/logo/logo-white.png" width="1580" height="297" alt="That Mortgage Couple with Xpert Home Lending, NMLS #2179191"><p>${esc(o.from || "Someone")} sent you this · ${day(o.at)}</p><h1>${m.title}</h1></div>
    <div class="sp-body"><section class="sp-card"><p class="sp-k">${esc(big.label)}</p><p class="sp-big">${esc(big.value)}</p>${big.say ? `<p class="sp-s">${esc(big.say)}</p>` : ""}</section>
    ${rest.length ? `<section class="sp-card sp-rows">${rest.map((r) => `<div><span>${esc(r.label)}${r.say ? `<small>${esc(r.say)}</small>` : ""}</span><b>${esc(r.value)}</b></div>`).join("")}</section>` : ""}
    <p class="sp-point">${m.point}</p>
    <section class="sp-card sp-help"><h2>Questions? Ask Stephanie</h2><p>${m.help}</p><div><a href="tel:+13039316776">Call</a><a href="sms:+13039316776">Text</a></div></section>
    ${o.aud === "agent" ? `<section class="sp-card sp-own"><h2>Want these calculators for your own buyers?</h2><p>Stephanie can set up a free page with your name and photo.</p>${o.asked ? `<p role="status"><b>Thanks! Stephanie will be in touch.</b></p>` : `<button type="button" data-ask>Ask for my page</button><p class="sp-s">She'll reach you at the number or email ${esc(o.from || "your buyer")} gave us.</p>`}</section>` : ""}
    <p class="sp-fine">${esc(fine)} Estimates based on numbers the sender entered. Not a pre-approval, a loan offer or a commitment to lend. That Mortgage Couple, powered by Xpert Home Lending, Inc. · Company NMLS #2179191 · David Cramm NMLS #565968 · Stephanie Cramm NMLS #243972 · Equal Housing Lender.</p></div>`;
  }
  const api = { SENT, rowsOf, pageHtml, good };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.TmcSent = api;
})(typeof window !== "undefined" ? window : globalThis);
