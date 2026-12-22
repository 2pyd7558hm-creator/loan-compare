/* View alerts (supabase/011_view_alerts.sql, draft-reader "view" mode).
 * Client side: while a client has their private link on screen, count seconds per part of the loan comparison and per
 * calculator tab, and note printing, copying, tapping the phone number and "keep the loan for" years. Sends running
 * totals every 30 seconds and once more when they leave. Nothing they type and no contact details are sent.
 * Not counted: any browser where a loan officer has signed in to the workspace, and links opened with &notrack=1.
 * Staff side: "Viewed ..." in Saved clients and a "Client views" list in Client file.
 * Uses the workspace page's SUPABASE_URL, SUPABASE_KEY, sb, file, activeCalc() and $(). */
(function () {
  const FN = SUPABASE_URL + "/functions/v1/draft-reader";
  const SECS = ["chartsBox", "frBox", "resultsSec", "optionsSec", "closingSec", "homeSec"];
  const LABEL = { homeSec: "The home", closingSec: "Closing costs", optionsSec: "Loan options", resultsSec: "How they compare", chartsBox: "Charts", frBox: "Future Refinance" };
  const ls = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
  const newId = () => (crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));

  // A browser where staff signed in never reports views (set in staffView)
  window.tmcMarkStaffDevice = () => ls.set("tmc_staff_device", "1");

  let tracking = false;
  window.tmcViewTrack = async function (token) {
    if (!token || tracking) return; tracking = true;
    if (ls.get("tmc_staff_device") === "1" || new URLSearchParams(location.search).get("notrack") === "1") return;
    try { const { data } = await sb.auth.getSession(); if (data && data.session) return; } catch (e) {}
    let visitor = ls.get("tmc_v"); if (!visitor) { visitor = newId(); ls.set("tmc_v", visitor); }
    const key = "tmc_view_" + token.slice(0, 8);
    const fresh = () => ({ id: null, s: 0, live: 0, sec: {}, tabs: {}, act: {}, at: Date.now() });
    let v = null; try { v = JSON.parse(ls.get(key) || "null"); } catch (e) {}
    // Coming back within 30 minutes (a reload, or switching back to the tab) continues the same visit
    if (!v || typeof v.s !== "number" || Date.now() - v.at > 30 * 60e3) v = fresh();
    let lastInput = Date.now(), sentAt = 0, sentS = -1, stopped = false, busy = false;
    ["scroll", "pointerdown", "pointermove", "keydown", "touchstart", "wheel"].forEach((ev) => addEventListener(ev, () => { lastInput = Date.now(); }, { passive: true, capture: true }));
    const save = () => { v.at = Date.now(); ls.set(key, JSON.stringify(v)); };
    const bump = (k) => { v.act[k] = (v.act[k] || 0) + 1; save(); send(false); };

    async function send(end) {
      if (stopped || v.s < 5 || (!end && (busy || Date.now() - sentAt < 3000))) return;
      busy = true; sentAt = Date.now(); sentS = v.s;
      const body = { mode: "view", token, visit: v.id, visitor, seconds: v.s, live_seconds: v.live, sections: v.sec, tabs: v.tabs, actions: v.act, end: !!end };
      try {
        const r = await fetch(FN, { method: "POST", keepalive: !!end, headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: "Bearer " + SUPABASE_KEY }, body: JSON.stringify(body) });
        const j = await r.json().catch(() => ({}));
        if (j.error === "gone" || j.error === "limit" || j.error === "origin") { stopped = true; return; }
        // The last visit was already emailed: this is a new one, so start counting again
        if (j.visit && v.id && j.visit !== v.id) { const id = j.visit; v = fresh(); v.id = id; }
        else if (j.visit) v.id = j.visit;
        save();
      } catch (e) {} finally { busy = false; }
    }

    // One tick a second: count only while the page is on screen and someone touched it in the last 5 minutes
    setInterval(() => {
      if (stopped || document.visibilityState !== "visible" || Date.now() - lastInput > 5 * 60e3) return;
      v.s++;
      if (!$("livePill").hidden) v.live++;
      const c = file && activeCalc && activeCalc();
      if (c) { const t = String(c.title || "Calculator").slice(0, 60); if (v.tabs[t] || Object.keys(v.tabs).length < 12) v.tabs[t] = (v.tabs[t] || 0) + 1; }
      if (document.body.dataset.kind === "compare") {
        const y = innerHeight * 0.45; let hitResults = false;
        for (const id of SECS) {
          const el = $(id); if (!el || !el.offsetParent) continue;
          const r = el.getBoundingClientRect(); if (r.top > y || r.bottom < y) continue;
          if (id === "resultsSec" && hitResults) continue;
          if (id === "chartsBox" || id === "frBox") hitResults = true;
          v.sec[id] = (v.sec[id] || 0) + 1;
        }
        if (!v.act.bottom && innerHeight + scrollY >= document.documentElement.scrollHeight - 4 && scrollY > 200) v.act.bottom = 1;
      }
      if (v.s % 5 === 0) save();
      if (v.s === 5 || (v.s !== sentS && Date.now() - sentAt > 30e3)) send(false);
    }, 1000);

    // Leaving (closing the tab, switching apps or tabs): send the totals now
    const bye = () => { if (v.s !== sentS || !v.id) send(true); };
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") bye(); else lastInput = Date.now(); });
    addEventListener("pagehide", bye);

    // Future Refinance: the years they tried (workspace.html calls this when they tap a year button)
    window.tmcFrYear = (y) => { y = Math.round(+y); if (!(y > 0 && y <= 30)) return; v.act.fryears = [...new Set([...(v.act.fryears || []), y])].slice(0, 10); save(); };
    addEventListener("beforeprint", () => bump("print"));
    document.addEventListener("copy", () => bump("copy"));
    document.addEventListener("click", (e) => {
      const a = e.target.closest && e.target.closest("a[href]");
      if (a) { const h = a.getAttribute("href") || ""; if (/^tel:/i.test(h)) bump("call"); else if (/^sms:/i.test(h)) bump("text"); else if (/^mailto:/i.test(h)) bump("email"); }
      const hb = e.target.closest && e.target.closest("#horizon button");
      if (hb) { const yrs = parseInt(hb.textContent, 10); if (yrs > 0) { v.act.years = [...new Set([...(v.act.years || []), yrs])].slice(0, 8); save(); } }
      if (e.target.closest && e.target.closest("#sumStrip button[data-opt]")) { v.act.chips = (v.act.chips || 0) + 1; save(); }
      if (e.target.closest && e.target.closest('#frTog [data-v="fr"]')) { v.act.frview = (v.act.frview || 0) + 1; save(); }
      if (e.target.closest && e.target.closest("[data-homes]")) { v.act.homes = (v.act.homes || 0) + 1; save(); }
      if (e.target.closest && e.target.closest("[data-together]")) { v.act.together = (v.act.together || 0) + 1; save(); }
    }, true);
  };

  if (window.tmcClientToken) window.tmcViewTrack(window.tmcClientToken);

  /* ---- Staff: when clients last looked ---- */
  let homesBy = {}; // comparison id -> its "Compare homes" list
  let views = null; // comparison id -> visits (newest first), or null when the table isn't set up yet
  let togethers = {}; // comparison id -> what a couple chose to send from "Decide together" (never their separate answers)
  let versions = {}; // comparison id -> their own version of the plan (my-version.js)
  let asks = {}; // comparison id -> questions asked on the client link (newest first)
  const ago = (t) => {
    const s = (Date.now() - Date.parse(t)) / 1000;
    if (s < 120) return "just now";
    if (s < 3600) return Math.round(s / 60) + " min ago";
    if (s < 86400) return Math.round(s / 3600) + " hr ago";
    if (s < 7 * 86400) { const d = Math.round(s / 86400); return d + (d === 1 ? " day ago" : " days ago"); }
    return new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  };
  const dur = (s) => s < 60 ? "under 1 min" : s < 3600 ? Math.round(s / 60) + " min" : Math.floor(s / 3600) + " hr " + Math.round((s % 3600) / 60) + " min";
  const esc = (x) => String(x ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  const counted = (x) => x.seconds >= 10;

  window.tmcLoadViews = async function () {
    const { data, error } = await sb.from("comparison_views").select("id, comparison_id, visitor, device, started_at, last_seen_at, ended, seconds, live_seconds, sections, tabs, actions").order("started_at", { ascending: false }).limit(2000);
    if (error) { views = null; return; }
    views = {};
    for (const x of data) (views[x.comparison_id] = views[x.comparison_id] || []).push(x);
    // "Ask about your plan" questions (plan-chat.js, 023_plan_questions.sql); none until that table is set up
    const qs = await sb.from("plan_questions").select("id, comparison_id, visitor, question, answer, follow_up, created_at").order("created_at", { ascending: false }).limit(1000);
    asks = {};
    if (!qs.error) for (const x of qs.data) (asks[x.comparison_id] = asks[x.comparison_id] || []).push(x);
    // "Compare homes" lists (compare-homes.js, 024_compare_homes.sql); none until that table is set up
    const hs = await sb.from("compare_homes").select("comparison_id, homes, loan, visitor, sent_at, updated_at").limit(1000);
    homesBy = {};
    if (!hs.error) for (const x of hs.data) if (Array.isArray(x.homes) && x.homes.length) homesBy[x.comparison_id] = x;
    // Their own version of the plan (my-version.js, 030_client_versions.sql); none until that table is set up
    const vs = await sb.from("client_versions").select("comparison_id, version, updated_at").limit(1000);
    versions = {};
    if (!vs.error) for (const x of vs.data) if (x.version) versions[x.comparison_id] = x;
    // What they sent from Decide together (decide-together.js, 034_couple_decisions.sql); none until that table is set up
    const tg = await sb.from("couple_decisions").select("comparison_id, sent").limit(1000);
    togethers = {};
    if (!tg.error) for (const x of tg.data) if (x.sent && Object.keys(x.sent).length) togethers[x.comparison_id] = x.sent;
  };
  // Saved clients: "Viewed 2 hr ago" after the date
  window.tmcViewChip = function (id) {
    const list = views && (views[id] || []).filter(counted);
    if (!list || !list.length) return "";
    const now = Date.now() - Date.parse(list[0].last_seen_at) < 90e3 && !list[0].ended;
    return `<span class="chip view-chip${now ? " now" : ""}" title="${list.length} visit${list.length > 1 ? "s" : ""} to the client link. Click to see them.">${now ? "Looking now" : "Viewed " + ago(list[0].last_seen_at)}</span>`;
  };
  // Client file: the last visits, with where they spent their time
  window.tmcShowVisits = function (r) {
    // Lives in the left panel under the client's name (David 2026-12-16: it was hard to find inside Share & present).
    let box = $("viewsBox");
    if (!box) {
      box = document.createElement("details"); box.id = "viewsBox"; box.className = "views-box";
      const at = $("fileDet");
      at ? at.insertAdjacentElement("beforebegin", box) : $("shareBox").insertAdjacentElement("afterend", box);
      box.addEventListener("toggle", () => { box.dataset.open = box.open ? "1" : ""; });
    }
    const list = r && views ? (views[r.id] || []).filter(counted) : [];
    const qs = r ? asks[r.id] || [] : [], qn = qs.filter((x) => x.visitor !== "staff").length;
    const hm = r ? homesBy[r.id] : null, vHtml = r && versions[r.id] && window.tmcMineHtml ? tmcMineHtml(versions[r.id], ago(versions[r.id].updated_at)) : "";
    const tHtml = r && togethers[r.id] ? Object.values(togethers[r.id]).sort((a, b) => String(b.at).localeCompare(String(a.at))).map((t) => `<div class="vb-qs"><p class="vb-qh">Sent from “Decide together” · ${esc(ago(t.at))}</p><ul>${(t.lines || []).map((l) => `<li>${esc(String(l).replace(/^\s*•\s*/, ""))}</li>`).join("")}</ul></div>`).join("") : "";
    box.hidden = !r || (!r.shared && !list.length && !qs.length && !hm && !vHtml && !tHtml) || !views;
    if (box.hidden) return;
    const keepOpen = box.dataset.for === String(r.id) && box.open;
    box.dataset.for = r.id;
    const money = (v) => "$" + Math.round(+v || 0).toLocaleString("en-US");
    const hHtml = hm ? `<div class="vb-qs"><p class="vb-qh">Homes in “Compare homes” (${hm.homes.length})${hm.visitor === "staff" ? " · added by staff" : ""}${Number.isInteger(hm.loan) ? ` · option ${"ABCD"[hm.loan]}` : ""} · ${esc(ago(hm.updated_at))}</p><ul>${hm.homes.map((h) => `<li><b>${esc(h.address || "A home")}</b> · ${money(h.price)}${h.pay ? ` · ${money(h.pay)}/mo` : ""}${h.cash ? ` · ${money(h.cash)} to close` : ""}${h.credit ? ` · seller ${money(h.credit)}` : h.buydown && h.buydown !== "none" ? ` · seller ${esc(h.buydown)} buydown` : ""}</li>`).join("")}</ul>${hm.sent_at ? `<p class="vb-fu">They tapped “Send these to Stephanie” ${esc(ago(hm.sent_at))}.</p>` : ""}</div>` : "";
    const qHtml = tHtml + vHtml + hHtml + (qs.length ? `<div class="vb-qs"><p class="vb-qh">Questions asked in “Ask about your plan” (${qs.length})</p>${qs.slice(0, 15).map((x) => `<details class="vb-q"><summary>${esc(x.question)}<span> · ${esc(ago(x.created_at))}${x.visitor === "staff" ? " · staff test" : ""}</span></summary><div class="vb-a">${esc(x.answer || "")}</div>${x.follow_up ? `<div class="vb-fu">Follow up: ${esc(x.follow_up)}</div>` : ""}</details>`).join("")}</div>` : "");
    if (!list.length) { box.innerHTML = `<summary>Client views <span>${qs.length ? `${qs.length} question${qs.length > 1 ? "s" : ""}` : "not opened yet"}</span></summary><p class="vb-none">Stephanie gets an email after they look at the link.</p>${qHtml}`; box.open = keepOpen; return; }
    const devs = new Set(list.map((x) => x.visitor).filter(Boolean)).size;
    const liveNow = Date.now() - Date.parse(list[0].last_seen_at) < 90e3 && !list[0].ended;
    box.innerHTML = `<summary>Client views <span>${liveNow ? '<b class="vb-now">looking now</b>' : `opened ${list.length} time${list.length > 1 ? "s" : ""}, last ${esc(ago(list[0].last_seen_at))}`}${qn ? `, ${qn} question${qn > 1 ? "s" : ""}` : ""}</span></summary>
      <p class="vb-sum">Opened ${list.length} time${list.length > 1 ? "s" : ""}${devs > 1 ? ` on ${devs} devices` : ""}. Last: ${esc(ago(list[0].last_seen_at))}. Stephanie gets an email after each visit.</p>
      <ul>${list.slice(0, 8).map((x) => {
        const top = Object.entries(x.sections || {}).sort((a, b) => b[1] - a[1]).filter((e) => e[1] >= 5).slice(0, 3).map((e) => LABEL[e[0]] || e[0]);
        const tabs = Object.keys(x.tabs || {}); if (!top.length && tabs.length) top.push(...Object.entries(x.tabs).sort((a, b) => b[1] - a[1]).slice(0, 2).map((e) => e[0]));
        const a = x.actions || {}, did = [a.frview && "opened Future Refinance", a.homes && "opened Compare homes", a.together && "opened Decide together", Array.isArray(a.fryears) && a.fryears.length && "tried refinance year " + a.fryears.join(", "), a.print && "printed or saved a PDF", a.copy && "copied text", a.call && "tapped the phone number", a.text && "tapped text", a.bottom && "scrolled to the bottom", x.live_seconds >= x.seconds * 0.7 && "during Present live"].filter(Boolean);
        const live = Date.now() - Date.parse(x.last_seen_at) < 90e3 && !x.ended;
        return `<li><b>${esc(new Date(x.started_at).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }))}</b> · ${esc(dur(x.seconds))} · ${esc(x.device || "")}${live ? ' · <span class="vb-now">looking now</span>' : ""}${top.length ? `<br><span>Mostly ${esc(top.join(", ").replace(/, ([^,]*)$/, " and $1"))}</span>` : ""}${did.length ? `<span>${top.length ? "; " : "<br>"}${esc(did.join(", "))}</span>` : ""}</li>`;
      }).join("")}</ul>${list.length > 8 ? `<p class="vb-none">Showing the last 8 of ${list.length} visits.</p>` : ""}${qHtml}`;
    box.open = keepOpen || window.tmcOpenViews === true;
    window.tmcOpenViews = false;
  };
  // Clicking "Viewed 16 hr ago" in the client list opens that client with Client views open
  document.addEventListener("pointerdown", (e) => { if (e.target.closest && e.target.closest(".view-chip")) window.tmcOpenViews = true; }, true);

  const css = document.createElement("style");
  css.textContent = `.chip.view-chip { background: #eef7f7; color: var(--navy, #1B2A3A); box-shadow: inset 0 0 0 1px #b9e6e6 }
.chip.view-chip.now { background: #fff3e6; color: #9a3412; box-shadow: inset 0 0 0 1px #fdba74 }
.views-box { margin: 10px 0 4px; padding: 8px 12px; border: 1px solid #b9e6e6; border-radius: 10px; background: #f4fbfb }
.views-box summary { cursor: pointer; font-weight: 600; font-size: 14px; color: var(--navy, #1B2A3A) }
.views-box summary span { font-weight: 400; color: var(--muted, #5b6470); margin-left: 4px }
.views-box[open] summary { margin-bottom: 6px }
.chip.view-chip { cursor: pointer }
.views-box p { margin: 0 0 6px; font-size: 13px; color: var(--muted, #5b6470) }
.views-box ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 6px; font-size: 13px }
.views-box li { line-height: 1.35 } .views-box li span { color: var(--muted, #5b6470) }
.views-box .vb-now { color: #9a3412; font-weight: 600 }
.vb-qs { margin-top: 10px; padding-top: 8px; border-top: 1px solid #b9e6e6 }
.views-box .vb-qh { font-weight: 600; color: var(--navy, #1B2A3A) }
.vb-q { margin: 4px 0; font-size: 13px } .vb-q summary { font-weight: 400; font-size: 13px; color: inherit } .vb-q summary span { color: var(--muted, #5b6470) }
.vb-a { margin: 4px 0 2px 14px; padding: 6px 8px; background: #fff; border-radius: 8px; line-height: 1.4; white-space: pre-wrap }
.vb-fu { margin: 2px 0 0 14px; color: #0f766e; font-weight: 600 }
#list { align-content: start } /* a short list stays at the top instead of spreading out */`;
  document.head.appendChild(css);
})();
