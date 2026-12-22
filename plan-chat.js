/* "Ask about your plan" (David 2026-12-16): on a client's private link, a question box about the plan on their screen.
 * Computer: a panel at the right side of the page; the page moves over to make room, so it never covers the numbers.
 * Phone and narrow windows: an "Ask about your plan" button that opens the box full screen, with an X to go back.
 * The answer comes from draft-reader "plan" mode, which gets the page's visible text (the client's name taken out),
 * the question and the last few turns. Questions and answers are kept for Stephanie (023_plan_questions.sql).
 * Uses the workspace page's SUPABASE_URL, SUPABASE_KEY, file, activeCalc() and $(). */
(function () {
  const FN = SUPABASE_URL + "/functions/v1/draft-reader";
  const ls = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
  const ss = { get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} } };
  const esc = (x) => String(x ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const fmt = (t) => esc(t).replace(/\*\*([^*\n]{1,120})\*\*/g, "<b>$1</b>").replace(/\(303\) 931-6776/g, '<a href="tel:+13039316776">(303) 931-6776</a>').replace(/\n/g, "<br>");
  const wide = () => matchMedia("(min-width: 1180px)").matches;

  const css = document.createElement("style");
  css.textContent = `.pc { display: none; flex-direction: column; background: #fff; border-left: 1px solid var(--line, #E5E0D6); position: fixed; top: 0; right: 0; bottom: 0; width: 360px; z-index: 40; font-size: 15px }
body.pc-open .pc { display: flex }
@media (min-width: 1180px) { body.pc-open { padding-right: 360px } body.pc-open .pc-btn { display: none } }
@media (max-width: 1179.98px) { .pc { left: 0; width: auto; border-left: 0; z-index: 2147483000 } body.pc-open { overflow: hidden } }
.pc-head { padding: 14px 16px 12px; border-bottom: 1px solid var(--line, #E5E0D6); background: #f4fbfb; position: relative }
.pc-head h3 { margin: 0; font-family: Lora, Georgia, serif; font-size: 19px; font-weight: 600; color: var(--navy, #1B2A3A) }
.pc-head p { margin: 4px 34px 0 0; font-size: 13px; color: var(--muted, #5B6470); line-height: 1.4 }
.pc-x { position: absolute; top: 8px; right: 8px; width: 36px; height: 36px; border: 0; background: none; font-size: 26px; line-height: 1; color: var(--navy, #1B2A3A); cursor: pointer; border-radius: 8px }
.pc-x:hover { background: #e3f3f3 }
.pc-body { flex: 1; overflow: auto; padding: 14px 16px; display: flex; flex-direction: column; gap: 10px }
.pc-chips { display: flex; flex-wrap: wrap; gap: 6px }
.pc-chips button { border: 1px solid var(--teal, #3CC0C1); background: #fff; color: var(--navy, #1B2A3A); border-radius: 999px; padding: 6px 11px; font: inherit; font-size: 13.5px; cursor: pointer; text-align: left }
.pc-chips button:hover { background: #eef9f9 }
.pc-me { align-self: flex-end; background: var(--navy, #1B2A3A); color: #fff; border-radius: 14px 14px 4px 14px; padding: 8px 12px; max-width: 85%; line-height: 1.4; overflow-wrap: anywhere }
.pc-ai { align-self: flex-start; background: #f1f5f7; border-radius: 14px 14px 14px 4px; padding: 10px 12px; max-width: 94%; line-height: 1.45 }
.pc-ai a { color: inherit }
.pc-ai.pc-wait { color: var(--muted, #5B6470); font-style: italic }
.pc-ai.pc-err { background: #fff4ec; color: #7c2d12 }
.pc-foot { border-top: 1px solid var(--line, #E5E0D6); padding: 10px 12px calc(10px + env(safe-area-inset-bottom, 0px)) }
.pc-row { display: flex; gap: 6px; align-items: flex-end }
.pc-row textarea { flex: 1; resize: none; border: 1px solid var(--line, #E5E0D6); border-radius: 14px; padding: 9px 12px; font: inherit; font-size: 16px; line-height: 1.35; max-height: 120px; min-height: 42px }
.pc-row button { border: 0; background: var(--navy, #1B2A3A); color: #fff; border-radius: 999px; padding: 10px 14px; font: inherit; font-weight: 600; cursor: pointer }
.pc-row button:disabled { opacity: .5; cursor: default }
.pc-foot p { margin: 6px 2px 0; font-size: 11.5px; color: var(--muted, #5B6470); line-height: 1.35 }
.pc-btn { position: fixed; right: max(16px, env(safe-area-inset-right, 0px)); bottom: calc(16px + env(safe-area-inset-bottom, 0px)); z-index: 39; border: 0; background: var(--navy, #1B2A3A); color: #fff; border-radius: 999px; padding: 12px 18px; font: inherit; font-size: 15.5px; font-weight: 600; box-shadow: 0 6px 20px rgba(0,0,0,.22); cursor: pointer }
.pc-btn i { color: var(--teal, #3CC0C1); font-style: normal; margin-right: 6px }
body.pc-open .pc-btn { display: none }
/* Hello on arrival (David 2026-12-19, like Redfin's AI button): a teal light runs around the button, a hint pops up
   above it, then on phones the button tucks down to "✦ Ask" so it covers less of the numbers */
@property --pca { syntax: "<angle>"; initial-value: 0deg; inherits: false }
.pc-btn { transition: padding .45s ease, font-size .45s ease }
.pc-btn .pc-l { display: inline-block; max-width: 220px; overflow: hidden; white-space: nowrap; vertical-align: bottom; transition: max-width .45s ease }
.pc-btn.pc-glow::before { content: ""; position: absolute; inset: -3px; border-radius: inherit; padding: 3px; pointer-events: none;
  background: conic-gradient(from var(--pca), rgba(60,192,193,0) 0deg, #3CC0C1 70deg, #E9FBFB 110deg, #3CC0C1 150deg, rgba(60,192,193,0) 220deg, rgba(60,192,193,0) 360deg);
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask-composite: exclude; animation: pcSpin 1.6s linear infinite }
.pc-btn.pc-glow { box-shadow: 0 6px 20px rgba(0,0,0,.22), 0 0 18px rgba(60,192,193,.55) }
@keyframes pcSpin { to { --pca: 360deg } }
@media (max-width: 640px) { .pc-btn.pc-tuck { padding: 12px 16px } .pc-btn.pc-tuck .pc-l { max-width: 0 } }
.pc-hint { position: fixed; right: max(16px, env(safe-area-inset-right, 0px)); bottom: calc(74px + env(safe-area-inset-bottom, 0px)); z-index: 39; max-width: 260px; background: #fff; color: var(--navy, #1B2A3A);
  border-radius: 14px; padding: 11px 34px 11px 14px; font-size: 14.5px; line-height: 1.35; box-shadow: 0 10px 28px rgba(0,0,0,.2); border: 1px solid #d6efef; cursor: pointer;
  opacity: 0; transform: translateY(8px) scale(.97); transform-origin: bottom right; transition: opacity .35s ease, transform .35s ease }
.pc-hint.on { opacity: 1; transform: none }
.pc-hint::after { content: ""; position: absolute; right: 30px; bottom: -7px; width: 14px; height: 14px; background: #fff; border-right: 1px solid #d6efef; border-bottom: 1px solid #d6efef; transform: rotate(45deg) }
.pc-hint b { color: #1f7f80 } .pc-hint button { position: absolute; top: 4px; right: 4px; width: 28px; height: 28px; border: 0; background: none; font-size: 18px; color: #7d909e; cursor: pointer; border-radius: 8px }
@media (max-width: 640px) { .pc-hint span { display: none } }
body.pc-open .pc-hint, body.chm-open .pc-hint { display: none }
@media (prefers-reduced-motion: reduce) { .pc-btn.pc-glow::before { animation: none } .pc-btn, .pc-btn .pc-l, .pc-hint { transition: none } }
@media print { .pc, .pc-btn, .pc-hint { display: none !important } body.pc-open { padding-right: 0 } }`;

  window.tmcPlanChat = function (token) {
    if (!token || $("planChat")) return;
    const staffDev = ls.get("tmc_staff_device") === "1" || new URLSearchParams(location.search).get("notrack") === "1";
    const hKey = "tmc_pc_" + token.slice(0, 8);
    let hist = []; try { hist = JSON.parse(ss.get(hKey) || "[]"); if (!Array.isArray(hist)) hist = []; } catch (e) { hist = []; }
    let busy = false;
    document.head.appendChild(css);

    const box = document.createElement("aside");
    box.id = "planChat"; box.className = "pc"; box.setAttribute("aria-label", "Ask about your plan");
    box.innerHTML = `<div class="pc-head"><h3>Ask about your plan</h3><p>Answers come from the numbers on this page. Stephanie may see your questions so she can help.</p><button class="pc-x" type="button" aria-label="Close">×</button></div>
      <div class="pc-body" id="pcBody" aria-live="polite"></div>
      <form class="pc-foot" id="pcForm"><div class="pc-row"><textarea id="pcIn" rows="1" maxlength="500" placeholder="Type your question…" aria-label="Your question"></textarea><button type="submit" id="pcSend">Ask</button></div>
      <p>AI answers can make mistakes. They aren't a loan offer. Stephanie confirms the details: call or text <a href="tel:+13039316776">(303) 931-6776</a>.</p></form>`;
    document.body.appendChild(box);
    const btn = document.createElement("button");
    btn.className = "pc-btn"; btn.type = "button"; btn.id = "pcOpen"; btn.innerHTML = '<i>✦</i>Ask<span class="pc-l">&nbsp;about your plan</span>'; btn.setAttribute("aria-label", "Ask about your plan");
    document.body.appendChild(btn);
    const body = $("pcBody"), inp = $("pcIn");

    function chips() {
      const kind = document.body.dataset.kind;
      if (kind && kind !== "compare") return ["Explain these numbers in plain words", "What matters most here for me?", "What should I ask Stephanie?"];
      const fr = $("frBox") && $("frBox").offsetParent && $("frBox").textContent.trim();
      return ["Why are the monthly payments different?", "How much cash do I need to close?", fr ? "What is the Future Refinance?" : "Which option costs less over time?"];
    }
    function draw() {
      body.innerHTML = (hist.length ? "" : `<div class="pc-ai">Hi! Ask me anything about the options on this page, like why one payment is lower or what you'd need at closing.</div>`) +
        hist.map((m) => m.who === "u" ? `<div class="pc-me">${esc(m.text)}</div>` : `<div class="pc-ai${m.err ? " pc-err" : ""}">${fmt(m.text)}</div>`).join("") +
        (busy ? `<div class="pc-ai pc-wait">Looking at your plan…</div>` : "") +
        (!busy && hist.length < 2 ? `<div class="pc-chips">${chips().map((c) => `<button type="button">${esc(c)}</button>`).join("")}</div>` : "");
      body.scrollTop = body.scrollHeight;
    }
    function planText() {
      const m = $("calc"); if (!m) return "";
      let t = m.innerText || "";
      const nm = ($("cvName") && $("cvName").textContent || "").trim();
      if (nm) t = t.split(nm).join("you");
      // Whose numbers are on screen (my-version.js)
      if (document.querySelector('#mineBar [data-mv="mine"][aria-pressed="true"]')) t = "(They changed the home price or down payment themselves: these numbers are their own version, not Stephanie's plan.)\n" + t;
      return t.replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").slice(0, 12000);
    }
    async function ask(q) {
      q = String(q || "").replace(/\s+/g, " ").trim().slice(0, 500);
      if (!q || busy) return;
      const prior = hist.filter((m) => !m.err).slice(-8).map((m) => ({ who: m.who, text: m.text }));
      hist.push({ who: "u", text: q }); busy = true; $("pcSend").disabled = true; draw();
      let a = null, err = false;
      try {
        const c = typeof activeCalc === "function" && file ? activeCalc() : null;
        const visitor = ls.get("tmc_v") || null;
        const r = await fetch(FN, { method: "POST", headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: "Bearer " + SUPABASE_KEY },
          body: JSON.stringify({ mode: "plan", token, question: q, plan: planText(), history: prior, tab: c ? String(c.title || "") : "", visitor, staff_device: staffDev }) });
        const j = await r.json().catch(() => ({}));
        if (j.answer) a = j.answer;
        else { err = true; a = j.error === "limit" ? "That's all the questions I can answer here for today. Stephanie is happy to help: call or text her at (303) 931-6776." : j.error === "gone" ? "This plan isn't shared anymore. Please call or text Stephanie at (303) 931-6776." : "Sorry, I couldn't answer that just now. Please try again in a moment, or call or text Stephanie at (303) 931-6776."; }
      } catch (e) { err = true; a = "Sorry, I couldn't reach the server. Please try again in a moment, or call or text Stephanie at (303) 931-6776."; }
      busy = false; $("pcSend").disabled = false;
      hist.push(err ? { who: "a", text: a, err: true } : { who: "a", text: a });
      hist = hist.slice(-30); ss.set(hKey, JSON.stringify(hist)); draw();
    }
    const open = (on, remember) => {
      document.body.classList.toggle("pc-open", on);
      if (remember) ls.set("tmc_pc_closed", on ? "" : "1");
      if (on) { draw(); if (!wide()) setTimeout(() => inp.focus(), 50); }
      else if (!wide()) btn.focus();
    };
    btn.addEventListener("click", () => open(true, true));
    box.querySelector(".pc-x").addEventListener("click", () => open(false, true));
    body.addEventListener("click", (e) => { const b = e.target.closest(".pc-chips button"); if (b) ask(b.textContent); });
    $("pcForm").addEventListener("submit", (e) => { e.preventDefault(); const q = inp.value; inp.value = ""; inp.style.height = ""; ask(q); });
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("pcForm").requestSubmit(); } });
    inp.addEventListener("input", () => { inp.style.height = "auto"; inp.style.height = Math.min(inp.scrollHeight, 120) + "px"; });
    addEventListener("keydown", (e) => { if (e.key === "Escape" && document.body.classList.contains("pc-open") && !wide()) open(false, false); });
    // Big screens (1500px+) open it beside the numbers, unless the client closed it before
    draw();
    if (wide() && matchMedia("(min-width: 1500px)").matches && ls.get("tmc_pc_closed") !== "1") open(true, false);
    hello();
    // Once a visit: glow around the button, a hint above it, then (phones) tuck it down to "✦ Ask"
    function hello() {
      const seen = ss.get("tmc_pc_hello") === "1";
      const tuck = () => btn.classList.add("pc-tuck");
      if (seen || hist.length || document.body.classList.contains("pc-open")) { tuck(); return; }
      ss.set("tmc_pc_hello", "1");
      const hint = document.createElement("div");
      hint.className = "pc-hint"; hint.setAttribute("role", "status");
      hint.innerHTML = '<b>Ask me anything about your plan.</b><span> I\'m happy to explain your numbers.</span><button type="button" aria-label="Close">×</button>';
      document.body.appendChild(hint);
      let done = false;
      const end = () => { if (done) return; done = true; btn.classList.remove("pc-glow"); hint.classList.remove("on"); setTimeout(() => hint.remove(), 400); setTimeout(tuck, 250); };
      hint.addEventListener("click", (e) => { if (!e.target.closest("button")) open(true, true); end(); });
      btn.addEventListener("click", end);
      setTimeout(() => { if (done) return; btn.classList.add("pc-glow"); hint.classList.add("on"); }, 1500);
      setTimeout(end, 9500);
    }
  };
  if (window.tmcClientToken) window.tmcPlanChat(window.tmcClientToken);
})();
