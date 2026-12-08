/* Compact layout for the new-website calculators (body.newsite): David picked it on Dec 7, 2026 after comparing big lenders' calculators.
   - A few questions up front (the person's own numbers start empty), everything else folded under "Fine-tune".
   - One "See my results" button; results stay hidden until the questions it needs are answered, then update live.
   - The first results box is the answer, drawn large, with tap questions that open our chat with their numbers.
   The staff workspace and the current website calculators (no site=new) are untouched: this only runs when body has "newsite". */

const COMPACT = {
  aff: {
    main: ["income", "debts", "down", "program", "rate"], empty: ["income", "debts", "down"], req: ["income", "down"],
    ph: { income: "Everyone on the loan", debts: "0", down: "Savings you'll use" },
    hint: { debts: "Car, student loans, credit card minimums. Not rent." },
    info: { program: "If you're not sure, choose Conventional." },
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
    answer: "#hcHl", main: ["value", "owed", "curRate", "cash", "helocRate", "coRate"], empty: ["value", "owed", "curRate", "cash"], req: ["value", "owed", "curRate", "cash"],
    ph: { value: "Your best guess", owed: "From your statement", curRate: "From your statement", cash: "How much you need" },
    chips: (d) => [
      ["Which is better for me?", HELOC.ask(d)],
      ["How much could I borrow?", `My home is worth about ${usd.format(+d.value || 0)} and I owe ${usd.format(+d.owed || 0)}. How much equity could I borrow?`],
      ["How fast can I get the cash?", "How long does a HELOC take compared with a cash-out refinance?"]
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
const isBlankVal = (v) => v === "" || v === null || v === undefined;

// Where a chat question opens: the website's Ask page when embedded there, otherwise our own chat in a new tab
function chatLink(q) {
  const o = typeof siteOrigin === "function" ? siteOrigin() : "";
  const qs = "?q=" + encodeURIComponent(String(q).slice(0, 200)) + "&send=1";
  return o ? { href: o + "/ask/" + qs, target: "_top" } : { href: "chat.html" + qs, target: "_blank" };
}

function compactCalc(sec, kind, d) {
  const cfg = COMPACT[kind];
  if (!cfg || !document.body.classList.contains("newsite") || sec.querySelector(".c-in")) return;
  sec.classList.add("compact");
  if (sec._cOff) sec._cOff.abort(); // listeners from an earlier draw of this calculator
  const ac = new AbortController(); sec._cOff = ac; const sig = { signal: ac.signal };

  // 1. Everything before the results (headings, notes, input panels) goes into the Fine-tune drawer
  const box = document.createElement("div"); box.className = "c-in";
  box.innerHTML = `<div class="panel fields calc-in c-main"></div>
    <div class="c-go"><button type="button" class="btn primary big c-see">See my results</button><span class="c-miss" role="status"></span></div>
    <details class="c-fine"><summary>Fine-tune: taxes, insurance, fees and more</summary><p class="c-fine-note">These start at typical numbers. Change any you know, and tap <span class="info static">i</span> to see what a box means.</p></details>`;
  const fine = box.querySelector(".c-fine"), main = box.querySelector(".c-main");
  const stop = (el) => el.matches(".results-head, .rate-ask, .highlights, [data-rateask], [data-ex]");
  sec.insertBefore(box, sec.firstChild);
  while (box.nextElementSibling && !stop(box.nextElementSibling)) fine.appendChild(box.nextElementSibling);

  // 2. The main questions move up, in order, with friendlier empty boxes
  cfg.main.forEach((k) => {
    const inp = fine.querySelector(`[data-k="${k}"]`), lab = inp && inp.closest("label.f"); if (!lab) return;
    if (cfg.ph && cfg.ph[k] && inp.tagName === "INPUT") inp.placeholder = cfg.ph[k];
    if (cfg.hint && cfg.hint[k] && !lab.querySelector(".c-hint")) lab.querySelector(".affix, select")?.insertAdjacentHTML("afterend", `<span class="c-hint">${cfg.hint[k]}</span>`);
    if (cfg.info && cfg.info[k] && !lab.querySelector("button.info")) {
      const l = lab.querySelector(".lab"); if (l) l.insertAdjacentHTML("beforeend", infoBtn(l.textContent.trim()));
      lab.insertAdjacentHTML("beforeend", helpBox(cfg.info[k]));
    }
    main.appendChild(lab);
  });
  // Panels left empty (and their headings) are hidden
  fine.querySelectorAll(".calc-in").forEach((p) => {
    if (p.querySelector("label.f, input, select")) return;
    p.hidden = true; const h = p.previousElementSibling; if (h && h.classList.contains("calc-head")) h.hidden = true;
  });

  // 3. The answer box and the chat questions under it
  const ans = (cfg.answer && sec.querySelector(cfg.answer)) || sec.querySelector(".highlights");
  if (ans) {
    ans.classList.add("c-answer");
    ans.insertAdjacentHTML("afterend", `<div class="c-chat"><h3>Keep going in our chat</h3><div class="c-chips"></div><button type="button" class="c-back">Change my answers</button></div>`);
    // Answer first: the rate prompt (if any), the answer's heading, the answer and the chat questions sit right under the questions
    const head = ans.previousElementSibling && ans.previousElementSibling.classList.contains("results-head") ? ans.previousElementSibling : null;
    const ask = sec.querySelector("[data-rateask]");
    let at = box;
    [ask, head, ans, ans.nextElementSibling].filter(Boolean).forEach((el) => { at.after(el); at = el; });
  }

  const missing = () => cfg.req.filter((k) => isBlankVal(d[k]));
  const labelOf = (k) => (main.querySelector(`[data-k="${k}"]`)?.closest("label.f")?.querySelector(".lab")?.firstChild?.textContent || "this box").trim();
  const drawChips = () => {
    const el = sec.querySelector(".c-chips"); if (!el) return;
    let list = []; try { list = cfg.chips(d); } catch (e) { list = []; }
    el.innerHTML = list.map(([t, q], i) => { const l = chatLink(q); return `<a class="c-chip${i ? "" : " solid"}" href="${esc(l.href)}" target="${l.target}"${l.target === "_blank" ? ' rel="noopener"' : ""}>${esc(t)}</a>`; }).join("");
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
      main.querySelector(`[data-k="${miss[0]}"]`)?.focus();
      return;
    }
    msg.textContent = ""; compactShown.add(d); state();
    const target = [...sec.children].find((el) => el !== box && el.offsetParent !== null);
    if (target) setTimeout(() => target.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }), 30);
  };
  box.querySelector(".c-see").addEventListener("click", reveal);
  sec.addEventListener("click", (e) => { if (!e.target.closest(".c-back")) return; e.preventDefault(); box.scrollIntoView({ behavior: "smooth", block: "start" }); main.querySelector("input")?.focus({ preventScroll: true }); }, sig);
  // Enter in a main box works like the button
  main.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("input")) { e.preventDefault(); reveal(); } });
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
