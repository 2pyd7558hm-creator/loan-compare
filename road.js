/* Road to keys (David 2026-12-22, mockup https://claude.ai/artifact/NXGoqfU7m8CfcgyP5wRSK4).
 * Client links: once a loan is under contract, the link opens on how it's going: what's done, what's now, what we need from
 *   them. Their plan and tools wait behind one line. When the loan funds, the same link becomes the closing day page.
 * Staff: File details > "Road to keys": closing date, the home's address, what's still needed, and a text to copy. Saved in the
 *   client file itself (file.road, auto-saves like everything else).
 * The steps come from Arive's loan status only (get_client_road, supabase/035_client_road.sql). Arive doesn't send us the
 *   appraisal or the closing date, so there's no appraisal step and staff type the date.
 * Uses the workspace page's globals: $, sb, file, current, firstNames, clientWho. */
(function () {
  const HOME_REPORT_ON = false; // true once real clients get home reports: the closing day page then says one is coming
  const SAMPLE_REPORT = "home-report.html#example"; // view only, saves nothing
  const REVIEW = "https://g.page/r/CddKteOl_p4LEBM/review";
  const PORTAL = "https://2179191.my1003app.com/243972";
  const QUIET_DAYS = 10; // staff get a nudge when Arive hasn't changed for this long
  const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const el = (id) => document.getElementById(id);
  const fileOk = () => typeof file !== "undefined" && file;

  /* ---------- Where the loan is ---------- */
  const RESET = /^(APPLICATION|QUALIF|PRE_?APP|ADVERSE|WITHDRAW|DENIED|DECLIN|CANCEL|INCOMPLETE|REJECT|RESCIND)/;
  // The first match wins; the number is the line of the road they're on now. Under contract and Clear to close are things you
  // reach, so they're checked off the day Arive says so and the next line is up (David 2026-12-22). Loan papers and Lender
  // review are work, so they stay "Now" until they're done.
  const STAGES = [
    [/^LOAN_SETUP/, "setup", 1], [/^DISCLOS/, "papers", 1], [/^(UNDERWRIT|SUBMITTED)/, "review", 2],
    [/^(APPROVED_WITH|CONDITIONAL|RESUBMI)/, "approved", 2], [/^CLEAR_TO_CLOSE/, "clear", 4],
    [/^DOCS_SIGNED/, "signed", 4], [/^DOCS/, "docs", 4],
    [/^(LOAN_FUNDED|FUNDED|BROKER_CHECK|LOAN_FINALI|FINALI|COMMISSION)/, "funded", 5]];
  const stageOf = (s) => { const m = STAGES.find(([re]) => re.test(s || "")); return m ? { key: m[1], at: m[2] } : null; };
  // Staff read Arive's record directly; the client link gets the same thing from the database, already trimmed
  function fromArive(a) {
    if (!a) return null;
    const h = Array.isArray(a.history) ? a.history : a.status ? [{ s: a.status, at: a.receivedAt }] : [];
    let from = 0; h.forEach((x, i) => { if (RESET.test(x.s || "")) from = i + 1; });
    const steps = h.slice(from).filter((x) => stageOf(x.s));
    const P = a.property || {};
    return steps.length ? { steps, refi: !!(a.loan && a.loan.refinance), use: P.use, city: P.city, state: P.state } : null;
  }
  // { key, at (the line it's on), since, done: [date or null for each finished line], refi, use, city, state }
  function roadOf(r) {
    const s = r && Array.isArray(r.steps) ? r.steps.map((x) => ({ s: x.s, when: x.at, ...stageOf(x.s) })).filter((x) => x.key) : [];
    if (!s.length) return null;
    const now = s[s.length - 1], done = [];
    for (let line = 0; line < now.at; line++) {
      let d = null; // the day it moved past this line, if we saw it happen
      for (let i = 1; i < s.length; i++) if (s[i].at > line && s[i - 1].at <= line) d = s[i].when;
      done.push(d);
    }
    // The two you reach carry the day Arive said so
    [["setup", 0], ["clear", 3]].forEach(([k, line]) => { const x = s.filter((y) => y.key === k).pop(); if (x && done.length > line) done[line] = x.when; });
    return { ...r, key: now.key, at: now.at, since: now.when, done };
  }

  /* ---------- Dates ---------- */
  const day = (iso) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(iso || ""); return m ? new Date(+m[1], m[2] - 1, +m[3]) : null; };
  const short = (d) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const shortAt = (t) => { const d = new Date(t || NaN); return isNaN(d) ? "" : short(d); };
  const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  const STATES = { AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "Washington, DC", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming" };
  const cityName = (c) => { const t = String(c || "").trim(); return t && t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s'-])[a-z]/g, (m) => m.toUpperCase()) : t; };
  const place = (r) => [cityName(r.city), STATES[r.state] || r.state].filter(Boolean).join(", ");

  /* ---------- The words ---------- */
  const LINES = ["Under contract", "Loan papers", "Lender review", "Clear to close", "Keys"];
  const LINES_REFI = ["Application", "Loan papers", "Lender review", "Clear to close", "Done"];
  const CREDIT = "<b>Until you have your keys:</b> hold off on new credit, a car loan or big purchases.";
  const CREDIT_REFI = "<b>Until your loan closes:</b> hold off on new credit, a car loan or big purchases.";
  const WIRE = "<b>Before you wire money:</b> call your title company at a number you already know. Never trust instructions that only came by email.";
  const W = {
    setup: { lit: 1, tag: "Next", h: "You're under contract.", p: "Congratulations! We're setting up your loan.", m: "Congratulations, you're under contract! Your link now shows every step from here to your keys.",
      refi: { h: "Your refinance is underway.", p: "We're setting up your loan.", m: "Your refinance is underway! Your link now shows every step from here to done." } },
    papers: { lit: 2, h: "Your loan papers are ready.", p: "Sign them and we can send your loan to the lender.", m: "Your loan papers are ready to sign. Your link shows where things stand." },
    review: { lit: 3, h: "The lender has your loan.", p: "This is the quiet part. No news is normal.", m: "Your loan is with the lender for review. This is the quiet part, so no news is normal." },
    approved: { lit: 4, h: "You're approved, with a few last items.", p: "Once those are in, we'll ask for the final OK.", tag: "Last items", m: "Good news: the lender approved your loan, with a few last items to finish." },
    clear: { lit: 5, tag: "Next", wire: 1, h: "You're clear to close.", p: "The lender signed off. Your keys are next.", m: "You're clear to close! Please read the wire safety note on your link before you send any money.",
      refi: { p: "The lender signed off. Signing is next." } },
    docs: { lit: 5, tag: "Next", wire: 1, h: "Your closing papers are ready.", p: "They're with the title company, ready for you to sign.", m: "Your closing papers are with the title company. Please read the wire safety note on your link before you send any money." },
    signed: { lit: 5, tag: "Next", h: "You signed. Almost there.", p: "The loan funds next, and then the keys are yours.", m: "You signed! The loan funds next, and then the keys are yours.",
      refi: { h: "You signed. Almost done.", p: "Your loan funds next. On the home you live in, there's usually a three-business-day wait first.", m: "You signed! Your loan funds next." } },
    funded: { lit: 6, m: "The keys are yours. Congratulations! We put a little something on your link.", refi: { m: "Your refinance is done. Congratulations! We put a little something on your link." } },
  };
  const words = (r) => ({ ...W[r.key], ...(r.refi && W[r.key].refi || {}) });

  /* ---------- Our house: a window lights up at each step, the door and the chimney on closing day ---------- */
  const house = (lit) => `<svg class="road-art" viewBox="0 146 450 158" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false"><g transform="translate(60 0)">
    <path d="M-20000,302 H58 C56,286 72,280 80,290 C84,278 102,280 102,298 L110,302 V250 L98,258 L170,196 L196,218 V198 H210 V230 L242,258 L230,250 V302 L236,298 C234,282 254,278 262,290 C268,280 286,286 284,302 H20000"/>
    ${lit > 5 ? '<path d="M203,192 C195,184 211,178 203,170 C197,164 207,158 203,150"/>' : ""}
    ${[[158, 218], [172, 218], [158, 231], [172, 231]].map(([x, y], i) => `<rect class="${lit > i ? "on" : ""}" x="${x}" y="${y}" width="11" height="10"/>`).join("")}
    <rect class="${lit > 4 ? "on" : ""}" x="178" y="264" width="32" height="20"/><rect class="${lit > 5 ? "on" : ""}" x="130" y="266" width="18" height="34"/>
    <path d="M156,216 H184 V242 H156 Z M170,216 V242 M156,229 H184 M128,302 V264 H150 V302 M176,262 H212 V286 H176 Z M194,262 V286"/></g></svg>`;
  const TICK = '<svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.4 3.4L13 5" fill="none" stroke="#1B2A3A" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  const css = document.createElement("style");
  css.textContent = `
  .road { display: grid; gap: 16px; margin: 0 0 22px; grid-template-columns: minmax(0, 1fr) } .road > * { min-width: 0 }
  .road-c { background: #fff; border-radius: 18px; padding: 20px; box-shadow: 0 1px 4px rgba(27,42,58,.08) } .road-c.tip { background: #E3F5F5; box-shadow: none }
  .road-col { display: grid; gap: 16px; align-content: start }
  .road h2 { font: 500 21px/1.2 var(--font-display, Lora, Georgia, serif); margin: 0 0 8px; color: var(--navy, #1B2A3A) }
  .road p { margin: 0 0 10px; font-size: 16.5px; line-height: 1.5 } .road p:last-child { margin-bottom: 0 } .road .q { color: #55606A; font-size: 15px }
  .road ol { list-style: none; margin: 0; padding: 0; font-size: 17px }
  .road li { display: grid; grid-template-columns: 30px minmax(0, 1fr) auto; gap: 0 12px; align-items: center; min-height: 50px; position: relative }
  .road li:not(:last-child)::after { content: ""; position: absolute; left: 14px; top: 39px; bottom: -11px; width: 2px; background: #E6DED1 } .road li.dn:not(:last-child)::after { background: #3CC0C1 }
  .road li i { width: 28px; height: 28px; border-radius: 50%; border: 2px solid #CFC8BC; display: grid; place-items: center; background: #fff }
  .road li.dn i { background: #3CC0C1; border-color: #3CC0C1 } .road li.nw i { border: 3px solid #1f7f80; box-shadow: 0 0 0 5px #E3F5F5 }
  .road li span { font-weight: 600 } .road li.td span { color: #55606A; font-weight: 400 } .road li em { font-style: normal; color: #55606A; font-size: 15px } .road li.nw em { color: #1f7f80; font-weight: 700 }
  .road ul { list-style: none; margin: 0 0 12px; padding: 0; font-size: 16.5px } .road ul li { display: flex; gap: 10px; min-height: 38px } .road ul li::after { display: none !important } .road ul li > b { flex: none; width: 9px; height: 9px; border-radius: 50%; background: #3CC0C1 } .road ul li.ok { color: #55606A } .road ul li.ok > b { background: none; width: auto; height: auto; margin-left: -3px; color: #1f7f80 }
  .road ul li span { font-weight: 400; overflow-wrap: anywhere }
  .road-b { display: block; width: 100%; box-sizing: border-box; min-height: 48px; border: 1.5px solid #3CC0C1; border-radius: 99px; background: #3CC0C1; color: #1B2A3A !important; font-family: inherit; font-weight: 700; font-size: 16.5px; line-height: 1.3; text-align: center; text-decoration: none; padding: 12px 16px; cursor: pointer }
  .road-b.o { background: #fff; border-color: #1B2A3A } .road-b:focus-visible, .road-more:focus-visible { outline: 3px solid #1f7f80; outline-offset: 2px }
  .road-more { display: flex; justify-content: space-between; align-items: center; gap: 10px; width: 100%; border: 0; font: inherit; font-size: 16.5px; font-weight: 600; color: var(--navy, #1B2A3A); text-align: left; cursor: pointer; min-height: 58px } .road-more span:last-child { color: #1f7f80; flex: none }
  .road-note { display: flex; gap: 14px; align-items: flex-start } .road-note img { flex: none; width: 60px; height: 60px; border-radius: 50% }
  .road-pay { display: flex; justify-content: space-between; gap: 12px; font-size: 16.5px; margin-bottom: 8px }
  .road-art { display: none }
  @media screen {
    body.road-on:not(.road-open) #mainCol > *:not(.intro):not(#roadSec):not(.disclosure):not(.intro-team) { display: none !important }
    /* Ask knows the plan, not where the loan is, and its button covers the cards: it comes back with the plan */
    body.road-on:not(.road-open) .pc-btn, body.road-on:not(.road-open) .pc-hint { display: none !important }
    body.app.readonly.road-on:not(.embed) .intro { --art-h: 112px !important; padding-bottom: calc(var(--art-h) + 14px) !important }
    body.app.readonly.road-on:not(.embed) .intro .house-art, body.road-on .intro .intro-i, body.road-on .intro .intro-with, body.road-on .intro .intro-meta, body.road-on .intro .sample { display: none !important }
    body.app.readonly.road-on .intro .road-art { display: block; position: absolute; left: 0; bottom: 0; width: 100%; height: var(--art-h); overflow: visible; pointer-events: none }
    .road-art path { fill: none; stroke: #F5F0E8; stroke-width: 3.5; stroke-linecap: round; stroke-linejoin: round } .road-art rect { fill: #1B2A3A } .road-art rect.on { fill: #FFD98A }
    body.road-on .intro .intro-for b { font-family: inherit; font-weight: 400; font-size: 16px; line-height: 1.4; letter-spacing: 0; color: #C9D3DC }
    body.app.readonly.road-on:not(.embed) .intro h1 { font-size: clamp(30px, 4vw, 44px); line-height: 1.14; text-wrap: balance }
    body.app.readonly.road-on:not(.embed) .intro:not(.say) > p { display: block !important; margin: 8px 0 0; font-size: 17px; color: #DCE3E9 }
  }
  @media screen and (min-width: 900px) { .road { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) } .road-more { grid-column: 1 / -1 } }
  @media print { .road-b, .road-more { display: none } }
  .road-staff { border: 1px solid var(--line, #E6DED1); border-radius: 14px; padding: 12px 14px; background: #fff; display: grid; gap: 10px; font-size: 14px }
  .road-staff .rs-h { font-size: 15px; font-weight: 700; color: var(--navy, #1B2A3A) } .road-staff .rs-h span { display: block; font-size: 12.5px; font-weight: 500; color: var(--muted, #55606A) }
  .road-staff .rs-g { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px } .road-staff .rs-g label { display: grid; gap: 4px; font-size: 12.5px; font-weight: 600; color: var(--muted, #55606A) }
  .road-staff .rs-w { background: #FFF4DC; border-radius: 10px; padding: 8px 10px } .road-staff .rs-k { font-weight: 600; color: var(--navy, #1B2A3A) }
  .road-staff .rs-n { display: flex; align-items: center; gap: 10px; min-height: 36px } .road-staff .rs-n label { display: flex; gap: 10px; align-items: center; flex: 1; min-width: 0; overflow-wrap: anywhere } .road-staff input[type=checkbox] { width: 20px; height: 20px; flex: none; margin: 0; accent-color: #1f7f80 }
  .road-staff .rs-n button { border: 0; background: none; color: var(--muted, #55606A); font-size: 18px; min-width: 36px; min-height: 36px; cursor: pointer }
  .road-staff .rs-a { display: flex; gap: 8px } .road-staff .rs-a input { flex: 1; min-width: 0 } .road-staff .rs-s { display: flex; flex-wrap: wrap; gap: 6px } .road-staff .rs-s button { font-size: 13px; padding: 4px 10px }
  .road-staff blockquote { margin: 0; background: #F5F0E8; border-radius: 12px; padding: 10px 12px; overflow-wrap: anywhere } .road-staff .rs-show { display: flex; gap: 8px; align-items: center }
  `;
  document.head.appendChild(css);

  /* ---------- Client links ---------- */
  let road = null;
  const info = () => (fileOk() && file.road) || {};
  // The navy header while the road is showing. The page's own drawHello calls this first and stops if it answers true.
  window.tmcRoadHello = function () {
    if (!road) return false;
    const q = (s) => document.querySelector(".intro " + s), w = words(road), R = info(), who = firstNames(clientWho), and = who.replace(" & ", " and ");
    document.body.classList.remove("home-first");
    const where = R.addr || "";
    if (road.key === "funded") {
      const lives = !road.use || /primary|second/i.test(road.use);
      q("h1").textContent = road.refi ? `Your refinance is done${and ? ", " + and : ""}.` : lives ? `Welcome home${and ? ", " + and : ""}.` : `Congratulations${and ? ", " + and : ""}.`;
      q("p:not(.ai-line)").textContent = road.refi ? "Thank you for trusting us with it." : where ? `${where} is yours.` : "The keys are yours.";
      const d = day(R.close); el("ifName").textContent = d ? d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : clientWho;
    } else {
      q("h1").textContent = w.h; q("p:not(.ai-line)").textContent = w.p;
      el("ifName").textContent = [who || clientWho, where].filter(Boolean).join(" · ");
    }
    q(".sample").textContent = "Prepared for " + clientWho;
    const old = q(".road-art"); if (!old || old.dataset.lit !== String(w.lit)) { if (old) old.remove(); q("h1").parentNode.insertAdjacentHTML("beforeend", house(w.lit)); q(".road-art").dataset.lit = w.lit; }
    return true;
  };
  function roadCards() {
    const w = words(road), R = info(), names = road.refi ? LINES_REFI : LINES, close = day(R.close);
    const need = (R.need || []).filter((x) => x && x.t), left = need.filter((x) => !x.done);
    const lines = names.map((n, i) => {
      const c = i < road.at ? "dn" : i === road.at ? "nw" : "td";
      // a closing date that has come and gone says nothing useful, so it isn't shown
      const keys = i === 4 && close && close >= today() ? close.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) : "";
      const em = c === "dn" ? shortAt(road.done[i]) || "Done" : keys || (c === "nw" ? w.tag || "Now" : "");
      return `<li class="${c}"${c === "nw" ? ' aria-current="step"' : ""}><i aria-hidden="true">${c === "dn" ? TICK : ""}</i><span>${n}</span><em>${esc(em)}</em></li>`;
    }).join("");
    // Only what staff asked for: an empty list stays off the page instead of claiming nothing is needed
    const needs = !need.length ? "" : `<div class="road-c"><h2>What we need from you</h2><ul>${need.map((x) => `<li class="${x.done ? "ok" : ""}"><b aria-hidden="true">${x.done ? "✓" : ""}</b><span>${esc(x.t)}</span></li>`).join("")}</ul>
      ${left.length ? `<a class="road-b" href="${PORTAL}" target="_blank" rel="noopener">Open my loan portal</a>` : "<p>That's everything we've asked for. Thank you!</p>"}</div>`;
    return `<div class="road-c"><ol aria-label="Your loan, step by step">${lines}</ol>${road.since ? `<p class="q" style="margin-top:10px">Updated ${esc(shortAt(road.since))}. Dates can change.</p>` : ""}</div>
      <div class="road-col">${needs}<div class="road-c tip"><p>${w.wire ? WIRE : road.refi ? CREDIT_REFI : CREDIT}</p></div></div>`;
  }
  function closingCards() {
    const R = info(), who = place(road), d = day(R.close) || (road.since ? new Date(road.since) : null);
    const first = d && new Date(d.getFullYear(), d.getMonth() + 2, 1);
    // Google's rules: ask everyone, offer nothing, and don't ask for particular words. So we show them their own facts and
    // leave the review to them; never suggest what to write, the rating, or name what to include (checked 2026-12-22).
    const fact = road.refi ? `You refinanced your home${who ? " in " + who : ""}.` : `You closed on your ${/invest/i.test(road.use || "") ? "place" : "home"}${who ? " in " + who : ""}.`;
    return `<div class="road-col"><div class="road-c road-note"><img src="img/stephanie-headshot.jpg" alt="Stephanie Cramm" width="60" height="60"><div><p>“Thank you for letting us be part of this.${road.refi ? "" : " Go enjoy your new home."} If anything about your loan ever puzzles you, text me.”</p><b>Stephanie &amp; David</b></div></div>
      <div class="road-c"><h2>${esc(fact)}</h2><p>What was it like? Tell the story your way, good or bad. It helps the next family.</p><a class="road-b" id="roadReview" href="${REVIEW}" target="_blank" rel="noopener">Write a Google review</a></div></div>
      <div class="road-col"><div class="road-c"><h2>Good to know</h2>${first ? `<div class="road-pay"><span>First payment</span><b>Usually ${first.toLocaleDateString("en-US", { month: "long", day: "numeric" })}</b></div>` : ""}<p class="q">Your closing papers have the exact date. If your loan moves to a new company, both companies will write to you.</p></div>
      ${HOME_REPORT_ON ? `<div class="road-c"><p>Your first home report comes in about a month.</p><a class="road-b o" href="${SAMPLE_REPORT}" target="_blank" rel="noopener">See an example</a></div>` : ""}</div>`;
  }
  function openPlan(go) {
    document.body.classList.add("road-open");
    const b = el("roadMore"); if (b) { b.setAttribute("aria-expanded", "true"); b.lastElementChild.textContent = "Hide"; }
    dispatchEvent(new Event("resize")); // charts and sticky bars measured themselves while hidden
    if (go && el("hubSec")) el("hubSec").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function closePlan() { document.body.classList.remove("road-open"); const b = el("roadMore"); b.setAttribute("aria-expanded", "false"); b.lastElementChild.textContent = "Open"; }
  function paint() {
    let s = el("roadSec"); const intro = document.querySelector(".intro");
    if (!s) { s = document.createElement("section"); s.id = "roadSec"; s.className = "road"; intro.after(s); }
    s.setAttribute("aria-label", road.key === "funded" ? "Closing day" : "Your road to keys");
    s.innerHTML = (road.key === "funded" ? closingCards() : roadCards()) + '<button type="button" class="road-c road-more" id="roadMore" aria-expanded="false"><span>Your loan plan and tools</span><span>Open</span></button>';
    el("roadMore").addEventListener("click", () => document.body.classList.contains("road-open") ? closePlan() : openPlan(true));
    document.body.classList.add("road-on");
    tmcRoadHello();
  }
  window.tmcRoadStart = async function (token) {
    if (!token || info().show === false) return;
    let r = null; try { const x = await sb.rpc("get_client_road", { token }); if (!x.error) r = x.data; } catch (e) { /* the plan still shows */ }
    if (Array.isArray(r)) r = r[0];
    road = roadOf(r); if (!road) return;
    paint();
    // A link to one tab, or Stephanie presenting live, goes straight to the plan
    if (new URLSearchParams(location.search).get("t")) openPlan(false);
    const live = el("livePill"), sync = () => { if (live && !live.hidden && !document.body.classList.contains("road-open")) openPlan(false); };
    if (live) { new MutationObserver(sync).observe(live, { attributes: true, attributeFilter: ["hidden"] }); sync(); }
  };
  if (window.tmcClientToken) window.tmcRoadStart(window.tmcClientToken);

  /* ---------- Staff: File details > Road to keys ---------- */
  const ab = el("ariveBox"); if (!ab) return;
  const box = document.createElement("div"); box.className = "f wide road-staff"; box.id = "roadBox"; box.hidden = true; ab.after(box);
  const IDEAS = { setup: ["Earnest money receipt", "Home insurance quote"], papers: ["Sign your loan papers"], review: ["Home insurance quote"], approved: ["Newest bank statement", "Newest pay stub", "Proof of home insurance"], clear: ["Read your Closing Disclosure", "Bring your photo ID to closing"], docs: ["Bring your photo ID to closing"] };
  const IDEAS_REFI = { ...IDEAS, setup: ["Newest mortgage statement", "Home insurance policy"] };
  let who = null, st = null;
  const R = () => { if (!file.road) file.road = {}; return file.road; };
  function text() {
    let t = words(st).m; const d = day(info().close);
    if (/clear|docs/.test(st.key) && d && d >= today()) t = t.replace(/^([^.!]*[.!])/, `$1 Closing is ${d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}.`);
    if (st.key !== "funded" && (info().need || []).some((x) => !x.done)) t += " What we need from you is there too.";
    return t + (who.shared && who.share_token ? " " + location.origin + location.pathname + "?c=" + who.share_token : "");
  }
  function nudge() {
    if (st.key === "funded") return "";
    const d = day(info().close), quiet = Math.floor((Date.now() - new Date(st.since || Date.now())) / 864e5);
    if (d && d < today()) return "The closing date has passed, so it's off their link. Is there a new one?";
    return quiet >= QUIET_DAYS ? `No change in Arive for ${quiet} days. Is this still where the loan is?` : "";
  }
  function lists() {
    const need = info().need || [], ideas = ((st.refi ? IDEAS_REFI : IDEAS)[st.key] || []).filter((t) => !need.some((x) => x.t === t));
    el("rsNeed").innerHTML = need.map((x, i) => `<div class="rs-n"><label><input type="checkbox" data-n="${i}" ${x.done ? "checked" : ""}>${esc(x.t)}</label><button type="button" data-rm="${i}" aria-label="Remove ${esc(x.t)}">×</button></div>`).join("");
    el("rsIdeas").innerHTML = ideas.map((t) => `<button type="button" class="btn" data-add="${esc(t)}">+ ${esc(t)}</button>`).join("");
    el("rsText").textContent = text(); const w = el("rsWarn"), n = nudge(); w.textContent = n; w.hidden = !n;
  }
  window.tmcRoadFill = function (r) {
    who = r; st = r ? roadOf(fromArive(r.arive)) : null;
    if (!st || !fileOk()) { box.hidden = true; box.innerHTML = ""; return; }
    const I = info(), fun = st.key === "funded";
    box.innerHTML = `<div class="rs-h">${st.refi ? "Road to done" : "Road to keys"}<span>${fun ? "Their link is now the closing day page." : `Their link says “${esc(words(st).h)}”`} Arive moves the steps.</span></div>
      <div class="rs-w" id="rsWarn" hidden></div>
      <div class="rs-g"><label>Closing date<input type="date" id="rsClose" value="${esc(I.close || "")}"></label><label>Home (they see this)<input type="text" id="rsAddr" autocomplete="off" maxlength="80" placeholder="e.g. 123 Main St" value="${esc(I.addr || "")}"></label></div>
      <div ${fun ? "hidden" : ""} style="display:${fun ? "none" : "grid"};gap:6px"><div class="rs-k">What we need from them</div><div id="rsNeed"></div><div class="rs-s" id="rsIdeas"></div>
        <div class="rs-a"><input type="text" id="rsNew" autocomplete="off" maxlength="90" placeholder="Something else" aria-label="Something else we need"><button type="button" class="btn" id="rsAdd">Add</button></div></div>
      <div class="rs-k">Tell them</div><blockquote id="rsText"></blockquote><button type="button" class="btn" id="rsCopy">Copy the text</button>
      <label class="rs-show"><input type="checkbox" id="rsShow" ${I.show === false ? "" : "checked"}> Show this on their link</label>`;
    box.hidden = false; lists();
  };
  const add = (t) => { t = String(t || "").trim().slice(0, 90); if (!t) return; const r = R(); r.need = [...(r.need || []), { t, done: false }].slice(0, 12); lists(); };
  box.addEventListener("input", (e) => {
    if (e.target.id === "rsClose") { if (e.target.value) R().close = e.target.value; else delete R().close; lists(); }
    if (e.target.id === "rsAddr") { const v = e.target.value.trim(); if (v) R().addr = v; else delete R().addr; }
  });
  box.addEventListener("change", (e) => {
    if (e.target.id === "rsShow") { if (e.target.checked) delete R().show; else R().show = false; }
    if (e.target.dataset.n) { R().need[+e.target.dataset.n].done = e.target.checked; el("rsText").textContent = text(); }
  });
  box.addEventListener("keydown", (e) => { if (e.target.id === "rsNew" && e.key === "Enter") { e.preventDefault(); add(e.target.value); e.target.value = ""; } });
  box.addEventListener("click", async (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.add) add(b.dataset.add);
    if (b.dataset.rm) { R().need.splice(+b.dataset.rm, 1); lists(); }
    if (b.id === "rsAdd") { add(el("rsNew").value); el("rsNew").value = ""; el("rsNew").focus(); }
    if (b.id === "rsCopy") { try { await navigator.clipboard.writeText(text()); b.textContent = "Copied"; } catch (x) { b.textContent = "Press and hold the text to copy"; } setTimeout(() => { b.textContent = "Copy the text"; }, 2500); }
  });
  if (typeof current !== "undefined" && current) window.tmcRoadFill(current);
})();
