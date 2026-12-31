/* "Send to my agent" / "Send to my child" on the public calculators (David 2026-12-31: "take their personal information off ... then send out
   what they want ... to somebody to see"). Each calculator leaves its results as numbers in sec._out; sent-lines.js says which lines can go and
   which start off. Only the lines left on are saved (draft-reader, mode "sent"); the link goes out from the person's own texts or email.
   Uses workspace.html's activeCalc, talkSession, talkVerified and tmcTurnstile, so one "I'm human" check covers this and the Talk form. */
(function () {
  if (!publicTool || publicTool === "homes" || typeof TmcSent === "undefined") return;
  const { SENT, rowsOf, pageHtml } = TmcSent, KEEP = "tmcSent", btn = $("sendBtn"), other = $("sendOther"), box = $("sendBox");
  const esc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  let aud = "", picks = {}, kindNow = "", ts = "", widget = null, made = null, sig = "", busy = false;
  const who = { me: "", name: "", reach: "" };
  const kind = () => activeCalc().kind, sec = () => $(kind() + "Sec"), usable = () => document.body.classList.contains("newsite") && !!SENT[kind()];
  const out = () => { const s = sec(); return s && !s.classList.contains("need-main") && !s.querySelector(".guard-bad") ? s._out || null : null; };
  const mine = () => { try { return JSON.parse(localStorage.getItem(KEEP) || "[]").filter((x) => x && x.until > Date.now()); } catch (e) { return []; } };
  const keep = (l) => { try { localStorage.setItem(KEEP, JSON.stringify(l.slice(-20))); } catch (e) {} };
  const link = (t) => "https://compare.thatmortgagecouple.com/sent.html?s=" + t;

  window.tmcSendKind = () => { // the calculator on screen changed
    const ok = usable(); btn.hidden = other.hidden = !ok; if (ok) btn.querySelector(".bt").textContent = SENT[kind()].button;
    if (!box.hidden && kind() !== kindNow) box.hidden = true;
  };
  const rows = () => { const L = out(); if (!L) return []; const l = rowsOf(kind(), L, true).map((r) => ({ ...r, on: r.k in picks ? picks[r.k] : r.on }));
    l.forEach((r) => { if (r.needs) { const n = l.find((x) => x.k === r.needs); if (n && !n.on) { r.on = false; r.held = true; } } }); return l; }; // a line that would give away one that's off
  const chosen = () => { const L = out() || {}; return Object.fromEntries(rows().filter((r) => r.on).map((r) => [r.k, L[r.k]])); };
  const phoneOf = (t) => { const d = t.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, ""); return !/@/.test(t) && d.length === 10 ? d : ""; }, mailOf = (t) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(t.trim()) ? t.trim() : "";

  function open(a) {
    aud = a; if (kind() !== kindNow) picks = {}; kindNow = kind(); made = null;
    if (a === "agent" && !who.name && window.tmcPartner && window.tmcPartner.name) who.name = window.tmcPartner.name;
    box.hidden = false; draw(); [btn, other].forEach((b) => b.setAttribute("aria-expanded", "true"));
    if (!talkVerified) tmcTurnstile(() => { if (widget === null && !talkVerified) widget = window.turnstile.render("#sTs", { sitekey: TS_KEY, appearance: "interaction-only", action: "calculator", callback: (t) => { ts = t; }, "expired-callback": () => { ts = ""; }, "error-callback": () => { ts = ""; } }); });
    setTimeout(() => { tmcScrollTo(box); box.querySelector("h3").focus({ preventScroll: true }); }, 30);
  }
  // The parts that stay put (the boxes people type in and the human check) are drawn once; lines, warning, preview and buttons are redrawn
  function draw() {
    const m = SENT[kindNow], agent = aud === "agent";
    if (!box.querySelector("#sLines")) box.innerHTML = `<h3 tabindex="-1" id="sHead"></h3><p id="sLead"></p><div id="sLines"></div>
      <div class="fields" id="sWho"><label class="f">Your first name<input type="text" id="sMe" autocomplete="given-name" maxlength="24"></label>
        <label class="f" data-agent>Your agent's name<input type="text" id="sName" autocomplete="off" maxlength="60"></label>
        <label class="f" data-agent>Their mobile or email<input type="text" id="sReach" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="120"></label></div>
      <p id="sNote"></p><div id="sTs"></div><div id="sGo"></div><div class="status" id="sStatus" role="status"></div><div id="sPast"></div><button type="button" class="btn link" id="sClose">Close</button>`;
    $("sHead").textContent = agent || aud === "child" ? m.button : "Send to someone else";
    $("sLead").textContent = agent ? "Your agent gets a page they can read but not change." : aud === "child" ? "Your child gets a page they can read but not change." : "They get a page they can read but not change.";
    box.querySelectorAll("[data-agent]").forEach((e) => { e.hidden = !agent; });
    [["sMe", "me"], ["sName", "name"], ["sReach", "reach"]].forEach(([id, k]) => { if (document.activeElement !== $(id)) $(id).value = who[k]; });
    $("sNote").textContent = agent ? "Stephanie gets a note that you sent this, with your agent's name and contact, so she can say hello and work with you both. We won't add your agent to a mailing list."
      : aud === "child" ? "We don't ask for your child's name or contact. You send the link yourself." : "We don't ask who it's for. You send the link yourself.";
    lines(); past();
  }
  function lines() {
    const m = SENT[kindNow], l = rows(), on = l.filter((r) => m.lines[r.k].on), off = l.filter((r) => !m.lines[r.k].on), L = chosen(), any = Object.keys(L).length > 0, seen = box.querySelector("#sLines details");
    const line = (r) => `<label class="s-line"><input type="checkbox" data-line="${r.k}"${r.on ? " checked" : ""}${r.held ? " disabled" : ""}><span>${esc(r.label)}</span><b>${esc(r.value)}</b></label>`;
    const now = JSON.stringify([kindNow, aud, L, who]); if (made && now !== sig) made = null; // what was made no longer matches what's on screen
    $("sWho").hidden = $("sNote").hidden = $("sTs").hidden = !l.length;
    if (!l.length) { $("sLines").innerHTML = `<p class="s-warn">${kindNow === "vadebt" && out() === null && sec() && !sec().classList.contains("need-main") ? "You can send this once the offer fits within the 4% limit and the appraisal, with at least one debt switched on." : "Fill in the calculator first. Your results show up here, and you pick what to send."}</p>`; $("sGo").innerHTML = ""; return; }
    const warn = m.warn(L), held = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.line : "";
    $("sLines").innerHTML = `${on.length ? `<div class="s-card"><p class="s-k">They'll see these</p>${on.map(line).join("")}</div>` : ""}
      ${off.length ? `<div class="s-card s-off"><p class="s-k">Private. Off unless you turn it on</p>${off.map(line).join("")}${m.never ? `<p class="s-never">${m.never}</p>` : ""}</div>` : ""}
      ${warn && aud !== "child" ? `<p class="s-warn"><b>Good to know:</b> ${warn}</p>` : ""}
      ${any ? `<details class="s-see"${seen && seen.open ? " open" : ""}><summary>See the page they'll get</summary><div class="sp" inert>${pageHtml({ kind: kindNow, lines: L, from: who.me.trim() || "You", at: Date.now(), aud })}</div></details>` : `<p class="s-warn">Nothing is turned on. Pick at least one line to send.</p>`}`;
    if (held) { const e = box.querySelector(`[data-line="${held}"]`); if (e) e.focus({ preventScroll: true }); }
    go(any);
  }
  function go(any) {
    if (!made) { $("sGo").innerHTML = `<div class="ns-btns"><button type="button" class="btn primary big" id="sMake"${any && !busy ? "" : " disabled"}>${busy ? "Making your link…" : "Make the link"}</button></div>`; return; }
    const m = SENT[kindNow], url = link(made.t), hi = aud === "agent" ? `Hi ${who.name.trim().split(/\s+/)[0]}, it's ${who.me.trim()}. ` : "", text = `${hi}Here's ${m.msg}: ${url}`, ph = aud === "agent" ? phoneOf(who.reach) : "", em = aud === "agent" ? mailOf(who.reach) : "";
    const t = `<a class="btn ${em ? "outline" : "primary"} big" target="_top" href="sms:${ph ? "+1" + ph : ""}?&body=${encodeURIComponent(text)}">Text it</a>`, e = `<a class="btn ${em ? "primary" : "outline"} big" target="_top" href="mailto:${encodeURIComponent(em).replace("%40", "@")}?subject=${encodeURIComponent(m.title)}&body=${encodeURIComponent(text)}">Email it</a>`;
    $("sGo").innerHTML = `<div class="s-made" role="status"><p><b>Your link is ready. Now send it.</b> It goes from your own texts or email. It works for 60 days, or until you turn it off.</p><div class="ns-btns">${em ? e + t : t + e}<button type="button" class="btn outline big" id="sCopy">Copy link</button></div><input type="text" id="sUrl" readonly hidden aria-label="Link to send" value="${esc(url)}"><p><a href="${esc(url)}" target="_blank" rel="noopener">Open the page yourself</a></p></div>`;
  }
  function past() {
    const l = mine(), day = (t) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" });
    $("sPast").innerHTML = l.length ? `<div class="s-card"><p class="s-k">Pages you've made</p>${l.map((x) => `<div class="s-line"><span>${esc(SENT[x.kind] ? SENT[x.kind].title : "Results")}${x.to ? `, for ${esc(x.to)}` : ""}<small>${day(x.at)}. Works until ${day(x.until)}.</small></span><button type="button" class="btn" data-stop="${esc(x.t)}">Stop sharing</button></div>`).join("")}</div>` : "";
  }
  const say = (t, bad) => { $("sStatus").textContent = t; $("sStatus").className = "status " + (bad ? "err" : "ok"); };
  const call = (b) => fetch(LEAD_FN, { method: "POST", headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: "Bearer " + SUPABASE_KEY }, body: JSON.stringify({ mode: "sent", ...b }) }).then((r) => r.json().catch(() => ({ error: "bad" }))).catch(() => ({ error: "network" }));
  const need = (id, t) => { say(t, true); $(id).focus(); };
  async function make() {
    const L = chosen(), me = who.me.trim(), reach = who.reach.trim(), ph = phoneOf(reach), em = mailOf(reach); if (busy || !Object.keys(L).length) return;
    if (!/\p{L}/u.test(me)) return need("sMe", "Add your first name, so they know who it's from.");
    if (aud === "agent" && (who.name.match(/\p{L}/gu) || []).length < 2) return need("sName", "Add your agent's name.");
    if (aud === "agent" && !ph && !em) return need("sReach", "Add your agent's mobile (10 digits) or email.");
    if (!talkVerified && !ts) return say("One moment: we're running a quick \"I'm human\" check. Try again in a few seconds.", true);
    busy = true; say(""); go(true); const k = kindNow, a = aud, now = JSON.stringify([k, a, L, who]);
    const r = await call({ action: "create", session: talkSession, turnstile: talkVerified ? "" : ts, kind: k, audience: a, lines: L, first_name: me, ...(a === "agent" ? { agent_name: who.name.trim(), agent_phone: ph, agent_email: em } : {}) });
    busy = false;
    if (r.ok) { talkVerified = true; $("sTs").hidden = true; sig = now; made = { t: r.token }; keep([...mine(), { t: r.token, stop: r.stop, kind: k, to: a === "agent" ? who.name.trim() : "", at: Date.now(), until: Date.parse(r.until) || Date.now() + 5184e6 }]); lines(); past(); return; }
    go(true);
    if (r.error === "human_check") { ts = ""; if (window.turnstile && widget !== null) window.turnstile.reset(widget); return say("Please finish the quick \"I'm human\" check above, then try again.", true); }
    if (r.error === "limit") return say("You've made a lot of links today. Please try again tomorrow, or call or text Stephanie at (303) 931-6776.", true);
    if (r.error === "bad_email" || r.error === "bad_phone" || r.error === "contact") return need("sReach", "Please check your agent's mobile or email.");
    say("That didn't go through, and nothing was saved. Please try again in a minute.", true);
  }
  btn.addEventListener("click", () => open(SENT[kind()].aud)); other.addEventListener("click", () => open("other"));
  box.addEventListener("change", (e) => { const k = e.target.dataset.line; if (!k) return; picks[k] = e.target.checked; say(""); lines(); });
  box.addEventListener("input", (e) => { const k = { sMe: "me", sName: "name", sReach: "reach" }[e.target.id]; if (!k) return; who[k] = e.target.value; say(""); lines(); });
  box.addEventListener("click", async (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.id === "sMake") return make();
    if (b.id === "sClose") { box.hidden = true; [btn, other].forEach((x) => x.setAttribute("aria-expanded", "false")); btn.focus({ preventScroll: true }); return; }
    if (b.id === "sCopy") { const u = $("sUrl"); let ok = true; try { await navigator.clipboard.writeText(u.value); } catch (er) { u.hidden = false; u.focus(); u.select(); try { ok = document.execCommand("copy"); } catch (e2) { ok = false; } } return say(ok ? "Link copied. Paste it into a text or email." : "Press and hold the link to copy it.", !ok); }
    if (b.dataset.stop) { const x = mine().find((y) => y.t === b.dataset.stop); if (!x) return past(); b.disabled = true; const r = await call({ action: "stop", token: x.t, stop: x.stop });
      if (!r.ok) { b.disabled = false; return say("That didn't go through. Please try again.", true); }
      keep(mine().filter((y) => y.t !== x.t)); if (made && made.t === x.t) { made = null; lines(); } past(); say("Turned off. The link no longer works, and the numbers are erased."); }
  });
  // Numbers changed in the calculator while the box is open: show the new ones
  let t = 0; const later = (e) => { if (box.hidden || e.target.closest("#sendBox")) return; clearTimeout(t); t = setTimeout(() => { if (!box.hidden) lines(); }, 250); };
  ["input", "change", "click"].forEach((n) => document.addEventListener(n, later));
  // The results print; this box doesn't
  tmcSendKind();
})();
