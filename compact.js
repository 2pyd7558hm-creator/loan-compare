/* Compact layout for the new-website calculators (body.newsite): David picked it on Dec 7, 2026 after comparing big lenders' calculators.
   - A few questions up front (the person's own numbers start empty), everything else folded under "Fine-tune".
   - One "See my results" button; results stay hidden until the questions it needs are answered, then update live.
   - The first results box is the answer, drawn large, with tap questions that open our chat with their numbers.
   The staff workspace and the current website calculators (no site=new) are untouched: this only runs when body has "newsite". */

const COMPACT = {
  aff: {
    // David 2026-12-13: no loan type to pick; two yes/no questions and an optional county instead (calcs-site.js)
    main: ["income", "debts", "down", "mil", "pro", "county", "credit"], empty: ["income", "debts", "down"], req: ["income", "down"],
    ph: { income: "Everyone on the loan", debts: "0", down: "Savings you'll use" },
    info: { debts: "Monthly minimum payments on car loans, student loans and credit cards. Don't include rent." },
    chips: (d) => [
      ["What loan fits me best?", AFF.ask(d)],
      ["Is there down payment help?", `I have ${usd.format(+d.down || 0)} saved to buy a home. Is there down payment help I could use?`],
      ["How can I lower the payment?", `I'm looking at homes around ${usd.format(affSolve(d).price)}. How could I lower the monthly payment?`]
    ]
  },
  keep: {
    answer: "#kpHl", main: ["price", "owed", "curRate", "yrsLeft", "rent"], empty: ["price", "owed", "curRate", "yrsLeft", "rent"], req: ["price", "owed", "curRate", "yrsLeft", "rent"],
    ph: { price: "Your best guess", owed: "From your statement", curRate: "From your statement", yrsLeft: "Years", rent: "What it could rent for" },
    chips: (d) => [
      ["Should I keep it or sell?", KEEP.ask(d)],
      ["Can I buy before I sell?", `I own a home worth about ${usd.format(+d.price || 0)} and owe ${usd.format(+d.owed || 0)}. Can I buy my next home before I sell or rent this one?`],
      ["How do lenders count the rent?", `If I rent out my current home for ${usd.format(+d.rent || 0)}/mo, how do lenders count that rent when I buy my next home?`]
    ]
  },
  dscr: {
    answer: "#dsHl", main: ["price", "downPct", "rate", "rent"], empty: ["price", "rent"], req: ["price", "rent"],
    ph: { price: "Purchase price or value", rent: "Lease or market rent" },
    chips: (d) => [
      ["Would this qualify?", DSCR.ask(d)],
      ["What credit score do I need?", "What credit score and reserves do DSCR loans usually need?"],
      ["Can I use less down?", `I'm looking at a ${usd.format(+d.price || 0)} rental. Can I put less than ${pct(+d.downPct || 25, 0)} down with a DSCR loan?`]
    ]
  },
  heloc: {
    answer: "#hcHl", main: ["value", "owed", "curRate", "yrsLeft", "curPI", "cash", "helocRate", "coRate"], empty: ["value", "owed", "curRate", "yrsLeft", "cash"], req: ["value", "owed", "curRate", "yrsLeft", "cash"],
    ph: { value: "Your best guess", owed: "From your statement", curRate: "From your statement", yrsLeft: "Like 25", curPI: "Optional: with taxes and insurance", cash: "How much you need" },
    chips: (d) => [
      ["Which is better for me?", HELOC.ask(d)],
      ["How much could I borrow?", `My home is worth about ${usd.format(+d.value || 0)} and I owe ${usd.format(+d.owed || 0)} at ${pct(+d.curRate || 0)}. How much equity could I borrow?`],
      ["How fast can I get the cash?", "How long does a HELOC take compared with a cash-out refinance?"]
    ]
  },
  cow: {
    main: ["price", "downPct", "rate", "rateLater", "months"], empty: ["price"], req: ["price"],
    ph: { price: "A price you're looking at" },
    chips: (d) => [
      ["Should I buy now or wait?", `I'm looking at a ${usd.format(+d.price || 0)} home and wondering whether to buy now or wait ${+d.months || 12} months. What would you weigh?`],
      ["Could I refinance later?", "If I buy now and rates drop later, how does refinancing work and what does it cost?"],
      ["What could I get approved for?", "What would I need to get pre-approved to buy now?"]
    ]
  },
  rvb: {
    main: ["rent", "rentGrowth", "price", "downPct", "rate"], empty: ["rent", "price"], req: ["rent", "price"],
    ph: { rent: "What you pay now", price: "A price you're looking at" },
    chips: (d) => [
      ["Is buying right for me?", `I pay ${usd.format(+d.rent || 0)}/mo in rent and I'm looking at ${usd.format(+d.price || 0)} homes. Is buying a good move for me?`],
      ["How much do I need to buy?", `How much cash would I need to buy a ${usd.format(+d.price || 0)} home?`],
      ["Are there first-time buyer programs?", "Are there first-time home buyer programs or down payment help I could use?"]
    ]
  },
  debt: {
    blocks: ["#debtIn"], main: ["value", "mBal", "mRate", "mYears", "rate"], empty: ["value", "mBal", "mRate", "mYears"], req: ["value", "mBal", "mRate", "mYears"],
    ph: { value: "Your best guess", mBal: "From your statement", mRate: "From your statement", mYears: "Years" },
    chips: (d) => [
      ["Does consolidating make sense?", `My home is worth about ${usd.format(+d.value || 0)} and I owe ${usd.format(+d.mBal || 0)} at ${pct(+d.mRate || 0)}. Does rolling my debts into a refinance make sense?`],
      ["HELOC instead?", "Would a HELOC be better than a cash-out refinance to pay off my debts?"],
      ["How much could I take out?", `How much cash could I take out of a ${usd.format(+d.value || 0)} home that has a ${usd.format(+d.mBal || 0)} mortgage?`]
    ]
  },
  amort: {
    main: ["loan", "rate", "term", "extra"], empty: ["loan", "extra"], req: ["loan"],
    ph: { loan: "Loan amount", extra: "0" },
    chips: (d) => [
      ["Pay extra or invest?", `On a ${usd.format(+d.loan || 0)} mortgage, should I pay extra each month or invest the money instead?`],
      ["Would a 15-year be better?", `Would a 15-year loan save me more than paying extra on a 30-year ${usd.format(+d.loan || 0)} loan?`],
      ["Does paying extra lower my payment?", "If I pay extra, can my lender recast the loan to lower my monthly payment?"]
    ]
  },
  arm: {
    main: ["loan", "fixedRate", "armRate", "fixedYrs"], empty: ["loan"], req: ["loan"],
    ph: { loan: "Loan amount" },
    chips: (d) => [
      ["Is an ARM right for me?", `I'm comparing a ${d.fixedYrs}-year ARM with a 30-year fixed on a ${usd.format(+d.loan || 0)} loan. Which fits me better?`],
      ["What happens when it adjusts?", "How do ARM rate changes and caps work after the fixed period?"],
      ["Could I refinance before it adjusts?", "Could I refinance an ARM before the rate adjusts, and what would that cost?"]
    ]
  },
  equity: {
    main: ["price", "downPct", "rate", "term"], empty: ["price"], req: ["price"],
    ph: { price: "Price you paid or would pay" },
    chips: (d) => [
      ["How can I use my equity later?", "Once I build equity, what are my options to use it?"],
      ["What should I put down?", `On a ${usd.format(+d.price || 0)} home, how much should I put down?`],
      ["What could I get approved for?", "What would I need to get pre-approved?"]
    ]
  },
  invest: {
    main: ["price", "downPct", "rate", "rent"], empty: ["price", "rent"], req: ["price", "rent"],
    ph: { price: "Purchase price", rent: "Expected rent" },
    chips: (d) => [
      ["Would this qualify?", `I'm looking at a ${usd.format(+d.price || 0)} rental that would rent for ${usd.format(+d.rent || 0)}/mo. What loan options would fit?`],
      ["DSCR or conventional?", "Should I use a DSCR loan or a conventional investment property loan?"],
      ["How much do I need down?", "How much do I need down on an investment property?"]
    ]
  },
  cash: {
    main: ["price", "downPct", "rate", "liquid"], empty: ["price"], req: ["price"],
    ph: { price: "Home price", liquid: "0" },
    chips: (d) => [
      ["Should I pay cash or finance?", `I could pay cash for a ${usd.format(+d.price || 0)} home. Is it better to pay cash or take a mortgage?`],
      ["Can I buy with cash and refinance later?", "If I buy with cash, can I take a mortgage out afterward to get my cash back?"],
      ["What would my payment be?", `What would my payment be on a ${usd.format(+d.price || 0)} home if I finance it?`]
    ]
  },
  offers: {
    answer: "#ofHl", main: ["loan", "rateA", "costA", "rateB", "costB"], empty: ["loan", "costA", "costB"], req: ["loan", "rateA", "rateB"],
    ph: { loan: "Loan amount", rateA: "From quote A", costA: "0", rateB: "From quote B", costB: "0" },
    chips: (d) => [
      ["Which offer should I take?", OFFERS.ask(d)],
      ["Should I pay points?", `On a ${usd.format(+d.loan || 0)} loan, how do I decide whether paying points for a lower rate is worth it?`],
      ["Could you look at my offers?", "I have two loan offers. Could you look at them and tell me what you could do?"]
    ]
  },
  close: {
    // Stephanie 2026-12-09: open with every box showing (the detailed view), not the simple one
    startFull: true,
    answer: "#clHl", main: ["price", "downPct", "program", "sellerCredit"], empty: ["price"], req: ["price"],
    ph: { price: "A price you're looking at" },
    chips: (d) => [
      ["How can I lower my cash to close?", CLOSE.ask(d)],
      ["Can the seller pay my closing costs?", `I'm buying a ${usd.format(+d.price || 0)} home. Can the seller pay some of my closing costs, and how much?`],
      ["Is there down payment help?", "Is there down payment help I could use where I'm buying?"]
    ]
  },
  buydown: {
    main: ["loan", "rate", "kind", "payer"], empty: ["loan"], req: ["loan"],
    ph: { loan: "Your loan amount" },
    chips: (d) => [
      ["Is it worth it for me?", BUYDOWN.ask(d)],
      ["Can the seller pay for it?", "Can the seller or builder pay for a temporary buydown, and how much can they pay?"],
      ["Temporary or permanent?", `On a ${usd.format(+d.loan || 0)} loan, is a temporary buydown or a permanently lower rate better if I keep the loan 7 years?`]
    ]
  }
};

// The person's own numbers start empty on the new website (links with their numbers fill them back in)
Object.keys(COMPACT).forEach((k) => {
  const m = CALCS[k]; if (!m) return;
  const blank0 = m.blank;
  m.blank = (b) => { const x = blank0(b); if (isNewSite()) COMPACT[k].empty.forEach((f) => { x[f] = ""; }); return x; };
});

const compactShown = new WeakSet(); // calculator data whose results the person has opened
// Calculators the person switched to the detailed view ("Adjust the details", David Dec 8, 2026): every box we use is shown in its
// usual group so nothing is a hidden assumption. Same link, same numbers; "Back to the simple view" folds it again.
const compactFull = new WeakSet();
const compactStarted = new WeakSet(); // calculators whose first draw has happened (startFull opens them in the detailed view once)
const isBlankVal = (v) => v === "" || v === null || v === undefined;

// Where a chat question opens: the website's Ask page when embedded there, otherwise our own chat in a new tab
function chatLink(q) {
  const o = typeof siteOrigin === "function" ? siteOrigin() : "";
  const qs = "?q=" + encodeURIComponent(String(q).slice(0, 200)) + "&send=1";
  return o ? { href: o + "/ask/" + qs, target: "_top" } : { href: "chat.html" + qs, target: "_blank" };
}

// Show a spot in the calculator: inside the website, the website page scrolls to it (see tmcScrollTo in workspace.html)
const showSpot = (el) => typeof window.tmcScrollTo === "function" ? window.tmcScrollTo(el) : (el.scrollIntoView({ block: "start" }), false);

// Inside the website, the "not a rate quote" line sits with the numbers instead of at the top of the page (David 2026-12-28).
// It's the last line of the answer card, and is put back each time the calculator redraws the card (before the screen updates).
// Rent vs buy's card is a full phone screen tall, so there it goes right under the headline.
const EST_NOTE = "Estimates · not a rate quote";
function estOnAnswer(ans) {
  const put = () => {
    const card = ans.querySelector(".hl"); ans.closest(".compact").classList.toggle("no-answer", !card); // no card to sit on: the line under the buttons shows instead
    if (!card || card.querySelector(".est-note")) return;
    const p = document.createElement("p"); p.className = "est-note"; p.textContent = EST_NOTE;
    if (card.classList.contains("rvb-hero")) (card.querySelector(":scope > .s") || card.querySelector(":scope > .v")).after(p); else card.appendChild(p);
  };
  if (ans._estMo) ans._estMo.disconnect();
  (ans._estMo = new MutationObserver(put)).observe(ans, { childList: true, subtree: true });
  put();
}

function compactCalc(sec, kind, d) {
  const cfg = COMPACT[kind];
  if (!cfg || !document.body.classList.contains("newsite") || sec.querySelector(".c-in")) return;
  if (cfg.startFull && !compactStarted.has(d)) compactFull.add(d);
  compactStarted.add(d);
  const full = compactFull.has(d);
  sec.classList.add("compact"); sec.classList.toggle("c-full", full);
  if (sec._cOff) sec._cOff.abort(); // listeners from an earlier draw of this calculator
  const ac = new AbortController(); sec._cOff = ac; const sig = { signal: ac.signal };

  // 1. Everything before the results (headings, notes, input panels) goes into the Fine-tune drawer
  const box = document.createElement("div"); box.className = "c-in";
  const go = `<div class="c-go"><button type="button" class="btn primary big c-see">See my results</button>${full ? '<button type="button" class="btn c-simple">Back to the simple view</button>' : `<button type="button" class="btn c-more" aria-label="${cfg.moreText || "Adjust loan details"}: show every number this calculator uses">${cfg.moreText || "Adjust loan details"}</button>`}<span class="c-miss" role="status"></span>${embedded ? `<p class="est-note est-wait">${EST_NOTE}</p>` : ""}</div>`;
  box.innerHTML = full
    ? `<div class="c-full-bar"><p><strong>All the details.</strong> These are every number the results use. Most start at typical amounts, so change any you know. Tap <span class="info static">i</span> to see what a box means.</p><button type="button" class="c-simple">Back to the simple view</button></div><div class="c-fine c-all"></div>${go}`
    : `<div class="panel fields calc-in c-main"></div>${go}<div class="c-fine" hidden></div>`;
  const fine = box.querySelector(".c-fine"), main = box.querySelector(".c-main") || fine;
  const stop = (el) => el.matches(".results-head, .rate-ask, .highlights, [data-rateask], [data-ex]");
  sec.insertBefore(box, sec.firstChild);
  while (box.nextElementSibling && !stop(box.nextElementSibling)) fine.appendChild(box.nextElementSibling);

  // 2. The main questions move up, in order, with friendlier empty boxes
  if (!full) (cfg.blocks || []).forEach((sel) => {
    const b = fine.querySelector(sel); if (!b) return;
    const h = b.previousElementSibling && b.previousElementSibling.classList.contains("calc-head") ? b.previousElementSibling : null;
    if (h) main.before(h); main.before(b);
  });
  cfg.main.forEach((k) => {
    const inp = fine.querySelector(`.calc-in [data-k="${k}"]:not([data-list])`) || fine.querySelector(`[data-k="${k}"]:not([data-list])`), lab = inp && inp.closest(".f"); if (!lab) return;
    if (cfg.ph && cfg.ph[k] && inp.tagName === "INPUT") inp.placeholder = cfg.ph[k];
    if (cfg.hint && cfg.hint[k] && !lab.querySelector(".c-hint")) lab.querySelector(".affix, select")?.insertAdjacentHTML("afterend", `<span class="c-hint">${cfg.hint[k]}</span>`);
    if (!full && cfg.opts && cfg.opts[k] && !lab.querySelector(".c-opt-h")) { // one of several choices: its letter, name and a line on what it does, above its box
      const [l, name, text] = cfg.opts[k]; lab.classList.add("c-opt");
      lab.insertAdjacentHTML("afterbegin", `<span class="c-opt-h"><b class="abc">${l}</b><strong>${name}</strong><span>${text}</span></span>`);
    }
    if (cfg.info && cfg.info[k] && !lab.querySelector("button.info")) {
      const l = lab.querySelector(".lab"); if (l) l.insertAdjacentHTML("beforeend", infoBtn(l.textContent.trim()));
      lab.insertAdjacentHTML("beforeend", helpBox(cfg.info[k]));
    }
    if (!full && cfg.groups && cfg.groups[k]) main.insertAdjacentHTML("beforeend", `<h3 class="c-group">${cfg.groups[k]}</h3>`); // a small heading over a set of boxes
    if (!full) main.appendChild(lab);
  });
  // Panels left empty (and their headings) are hidden
  if (!full) fine.querySelectorAll(".calc-in").forEach((p) => {
    if (p.querySelector("label.f, input, select")) return;
    p.hidden = true; const h = p.previousElementSibling; if (h && h.classList.contains("calc-head")) h.hidden = true;
  });

  // 3. The answer box and the chat questions under it
  const ans = (cfg.answer && sec.querySelector(cfg.answer)) || sec.querySelector(".highlights");
  if (ans) {
    ans.classList.add("c-answer");
    if (embedded) {
      estOnAnswer(ans);
      // Figures that show even before there's a rate ("Your equity", "What this rent supports") get the line too
      sec.querySelectorAll(".highlights.rate-free").forEach((h) => h.insertAdjacentHTML("afterend", `<p class="est-note est-free">${EST_NOTE}</p>`));
    }
    ans.insertAdjacentHTML("afterend", `<div class="c-chat"><span class="c-chat-ic"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 5h16v11H8l-4 4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></span><div class="c-chat-t"><h3>${cfg.chatTitle || "Keep going in our chat"}</h3><p>Tap a question for a quick answer.</p></div><div class="c-chips"></div></div>`); // "Change my answers" / second "Adjust loan details" links dropped (plan 2026-12-21): the boxes sit right above
    // Answer first: the rate prompt (if any), the answer's heading, the answer and the chat questions sit right under the questions
    const head = ans.previousElementSibling && ans.previousElementSibling.classList.contains("results-head") ? ans.previousElementSibling : null;
    const ask = sec.querySelector("[data-rateask]");
    let at = box;
    [ask, head, ans, ans.nextElementSibling].filter(Boolean).forEach((el) => { at.after(el); at = el; });
  }

  const missing = () => cfg.req.filter((k) => isBlankVal(d[k]));
  const labelOf = (k) => (box.querySelector(`[data-k="${k}"]`)?.closest("label.f")?.querySelector(".lab")?.firstChild?.textContent || "this box").trim();
  const drawChips = () => {
    const el = sec.querySelector(".c-chips"); if (!el) return;
    let list = []; try { list = cfg.chips(d); } catch (e) { list = []; }
    el.innerHTML = list.map(([t, q]) => { const l = chatLink(q); return `<a class="c-chip" href="${esc(l.href)}" data-q="${esc(String(q).slice(0, 200))}" target="${l.target}"${l.target === "_blank" ? ' rel="noopener"' : ""}>${esc(t)}</a>`; }).join("");
  };
  const state = () => {
    const open = compactShown.has(d) && !missing().length;
    sec.classList.toggle("need-main", !open);
    if (!sec.hidden) document.body.classList.toggle("c-waiting", !open);
    if (open) drawChips();
  };
  const reveal = () => {
    const miss = missing(), msg = box.querySelector(".c-miss");
    if (miss.length) {
      msg.textContent = `Fill in ${labelOf(miss[0]).toLowerCase()} to see your results.`;
      box.querySelector(`[data-k="${miss[0]}"]`)?.focus();
      return;
    }
    msg.textContent = ""; compactShown.add(d); state();
    // David 2026-12-12: land with the See my results / Adjust loan details buttons at the top, so the year bubbles
    // and the answer right under them stay in view (scrolling to the results heading went a bit too far)
    const target = sec.querySelector(".c-go") || [...sec.children].find((el) => el !== box && el.offsetParent !== null);
    if (target) setTimeout(() => showSpot(target), 30);
  };
  box.querySelector(".c-see").addEventListener("click", reveal);
  // Switch between the simple and detailed views: draw the same calculator again with the same numbers
  sec.addEventListener("click", (e) => {
    const b = e.target.closest(".c-more, .c-simple"); if (!b) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const toFull = b.classList.contains("c-more");
    if (toFull) compactFull.add(d); else compactFull.delete(d);
    if (typeof showCalc === "function") showCalc();
    const nb = sec.querySelector(toFull ? ".c-full-bar" : ".c-in");
    if (nb) showSpot(nb);
    (sec.querySelector(toFull ? ".c-full-bar .c-simple" : ".c-go .c-more"))?.focus({ preventScroll: true });
  }, sig);
  // Chat questions open our chat inside the calculator ("Let's chat about it" box), not a new tab (David 2026-12-08)
  sec.addEventListener("click", (e) => {
    const a = e.target.closest(".c-chip[data-q]"); if (!a || typeof window.tmcOpenChat !== "function" || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault(); window.tmcOpenChat(a.dataset.q);
  }, sig);
  // Enter in a main box works like the button
  box.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("input")) { e.preventDefault(); reveal(); } });
  // After the calculator's own handlers: keep the gate and chat questions current
  sec.addEventListener("input", (e) => {
    const k = e.target.dataset && e.target.dataset.k;
    if (k && cfg.empty.includes(k) && e.target.value === "") d[k] = ""; // a cleared box counts as not answered
    box.querySelector(".c-miss").textContent = ""; state();
  }, sig);
  sec.addEventListener("click", () => setTimeout(state, 0), sig);

  // Numbers from a copied link: show the results straight away
  if (!missing().length && cfg.empty.some((k) => !isBlankVal(d[k]) && +d[k] !== 0)) compactShown.add(d);
  state();
}

/* Result tables on phones (Stephanie 2026-12-12: "a lot of the pictures are cut off"): the tables were wider than the phone,
   so the right-hand columns sat off screen with no sign you could swipe. Every new-site calculator table now fits the width;
   one that still doesn't fit (or has 4+ columns on a narrow screen) turns into cards, one per row, each number labeled with
   its column (CSS: table.stack). Runs whenever a calculator redraws a table or the frame changes width. */
function fitTables() {
  if (!document.body.classList.contains("newsite")) return;
  document.querySelectorAll(".calc-pane .table-wrap > table").forEach((t) => {
    const wrap = t.parentElement; if (!wrap.offsetParent) return;
    const head = t.tHead && t.tHead.rows[0];
    const labels = head ? [...head.cells].map((c) => c.textContent.replace(/\s+/g, " ").trim()) : [];
    [...t.tBodies].forEach((tb) => [...tb.rows].forEach((r) => { let col = 0; [...r.cells].forEach((c) => { const l = labels[col] || ""; if (c.getAttribute("data-label") !== l) c.setAttribute("data-label", l); col += c.colSpan || 1; }); }));
    t.classList.remove("stack");
    const cols = labels.length || (t.rows[0] ? t.rows[0].cells.length : 0);
    if (wrap.scrollWidth > wrap.clientWidth + 1 || (cols >= 4 && wrap.clientWidth / cols < 95)) t.classList.add("stack");
  });
}
(function () {
  let queued = false;
  const queue = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; fitTables(); }); };
  const start = () => {
    if (!document.body.classList.contains("newsite")) return;
    // Redraws add rows; "See my results" and the view switches only change classes or hidden. A table's own labels and class are ours: skip them.
    new MutationObserver((recs) => { if (recs.some((r) => r.type === "childList" || !/^(TABLE|TD|TH)$/.test(r.target.tagName))) queue(); })
      .observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "hidden"] });
    window.addEventListener("resize", queue);
    queue();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
