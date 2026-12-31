/* The staff header for every staff page (David 2026-12-17; sorted by kind 2026-12-21, "Rethink the workspace header flow").
   Left: the daily work (Clients, Lender Finder, Pre-Approvals, Quick calculators).
   Right: "Website ▾" (leads first, then the chat pages under "Chat"; David 2026-12-30), with a count of new leads, and the round account button
   (who's signed in, Sign out). The logo goes home to Clients.
   Each page keeps its own sign-in check; this only draws into <nav id="tmcTabs">.
   CRM: no tab of its own. It lives inside Clients as views (follow-ups, leads, applying, closed) and panels (David 2026-12-21). */
(function () {
  const TABS = [
    { href: "workspace.html?clients=1", label: "Clients", title: "Your clients, their loan comparisons and shared client links", match: (p, q) => p === "workspace.html" && !q.has("tool") && !q.has("settings") },
    { href: "lenders.html", label: "Lender Finder", short: "Lenders", title: "Search our lender programs by score, LTV, loan amount and client situation" },
    { href: "preapproval.html", label: "Pre-Approvals", short: "Approvals", title: "Make a pre-approval letter for a client" },
    { href: "workspace.html?tool=all", label: "Quick calculators", short: "Calculators", title: "Every calculator, without a client", match: (p, q) => p === "workspace.html" && q.get("tool") === "all" },
  ];
  const CHAT = [
    { href: "leads.html", label: "Website leads", title: "People who asked Stephanie to reach out from the website chat or a website calculator", leads: true },
    { href: "ask.html", label: "Customer chat preview", title: "Try the borrower-facing website assistant (nothing saved)" },
    { href: "life-events.html", label: "Life-event answers", title: "What the chat says about divorce, 1031 exchanges, inheriting a home and more" },
    { href: "chat-tests.html", label: "Chat quality tests", title: "Real website chats and made-up test visitors, with scores and weak answers" },
  ];
  const AUTH_KEY = "sb-qrtyewmkarwtphcoqlko-auth-token";
  const css = `
.tmc-head { overflow-x: clip !important; overflow-y: visible !important; z-index: 50 }
.tmc-head .in > nav.tmc-tabs, .staff-meta:has(nav.tmc-tabs) { flex: 1 1 auto; min-width: 0 }
.staff-meta:has(nav.tmc-tabs) .sm-in { display: block }
nav.tmc-tabs { display: flex !important; flex-wrap: wrap; align-items: center; gap: 6px 4px; font-family: inherit; text-align: left }
.staff-meta nav.tmc-tabs { width: 100% }
.tmc-tabs .tt-work { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 4px; padding-left: 18px; margin-left: 4px; border-left: 1px solid rgba(255,255,255,.22) }
.tmc-tabs .tt-right { display: flex; align-items: center; gap: 10px; margin-left: auto }
.tmc-tabs .tt-work > a, .tmc-tabs .tt-menu > summary { color: #fff !important; font-weight: 600; font-size: 14.5px; text-decoration: none !important; padding: 6px 12px; border-radius: 999px; border: 1.5px solid transparent; line-height: 1.2; white-space: nowrap; cursor: pointer }
.tmc-tabs .tt-work > a:hover, .tmc-tabs .tt-menu > summary:hover { border-color: rgba(60,192,193,.55) }
.tmc-tabs .tt-work > a[aria-current="page"], .tmc-tabs .tt-chat.on > summary { background: #3CC0C1; color: #1B2A3A !important; border-color: #3CC0C1 }
.tmc-tabs a:focus-visible, .tmc-tabs summary:focus-visible { outline: 2px solid #3CC0C1; outline-offset: 2px }
.tmc-tabs .tt-menu { position: relative; display: inline-block }
.tmc-tabs .tt-menu > summary { list-style: none; user-select: none; display: inline-flex; align-items: center; gap: 6px }
.tmc-tabs .tt-menu > summary::-webkit-details-marker { display: none }
.tmc-tabs .tt-caret { font-size: 11px; display: inline-block; transition: transform .15s }
.tmc-tabs .tt-menu[open] .tt-caret { transform: rotate(180deg) }
.tmc-tabs .tt-badge { background: #E8913A; color: #fff; border-radius: 999px; font-size: 11.5px; font-weight: 700; padding: 1px 7px; line-height: 1.35 }
.tmc-tabs .tt-badge[hidden] { display: none }
.tmc-tabs .tt-me > summary { width: 36px; height: 36px; padding: 0; justify-content: center; border-radius: 50%; background: #2E4256; border: 1.5px solid #3CC0C1; font-size: 13px; letter-spacing: .02em }
.tmc-tabs .tt-me[open] > summary, .tmc-tabs .tt-me > summary:hover { background: #3CC0C1; color: #1B2A3A !important }
.tmc-tabs .tt-drop { position: absolute; right: 0; top: calc(100% + 8px); z-index: 80; min-width: 230px; background: #fff; border: 1px solid #E6DED2; border-top: 3px solid #3CC0C1; border-radius: 12px; box-shadow: 0 10px 28px rgba(27,42,58,.18); padding: 6px; text-align: left }
.tmc-tabs .tt-drop a, .tmc-tabs .tt-drop button { display: flex; justify-content: space-between; align-items: center; gap: 10px; width: 100%; padding: 10px 12px; border-radius: 8px; color: #1B2A3A !important; font: inherit; font-weight: 600; font-size: 14.5px; text-decoration: none; white-space: nowrap; background: none; border: 0; cursor: pointer; text-align: left }
.tmc-tabs .tt-drop a:hover, .tmc-tabs .tt-drop a:focus-visible, .tmc-tabs .tt-drop a[aria-current="page"], .tmc-tabs .tt-drop button:hover, .tmc-tabs .tt-drop button:focus-visible { background: #E8F7F7 }
.tmc-tabs .tt-who { padding: 8px 12px 10px; border-bottom: 1px solid #EEE7DC; margin-bottom: 4px; font-size: 13px; color: #55606A; white-space: nowrap }
.tmc-tabs .tt-who b { display: block; color: #1B2A3A; font-size: 14px }
.tmc-tabs .tt-grp { display: block; padding: 10px 12px 4px; margin-top: 4px; border-top: 1px solid #EEE7DC; font-size: 12px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #1F7F80 }
.tmc-tabs .tt-grp ~ a { padding-left: 24px }
.tt-hide-old { display: none !important }
.tmc-tabs .tt-short, .tmc-tabs .tt-m, .tmc-tabs .tt-dot { display: none }
.tmc-tabs .tt-signin { color: #1B2A3A !important; background: #3CC0C1; font-weight: 700; font-size: 14.5px; text-decoration: none !important; padding: 6px 14px; border-radius: 999px; white-space: nowrap }
/* Phones: one row with all four tabs and the account button; the chat pages sit in the account menu. Menus open full width, never off the screen */
@media (max-width: 760px) {
  nav.tmc-tabs { flex: 1 1 100%; flex-wrap: nowrap; position: relative; gap: 6px; min-width: 0 }
  .tmc-tabs .tt-work { flex: 1 1 auto; min-width: 0; flex-wrap: nowrap; justify-content: space-between; gap: 2px; overflow-x: auto; padding-left: 0; margin-left: 0; border-left: 0; scrollbar-width: none }
  .tmc-tabs .tt-work::-webkit-scrollbar { display: none }
  .tmc-tabs .tt-work > a, .tmc-tabs .tt-menu > summary { padding: 8px clamp(4px, 1.8vw, 10px); font-size: clamp(12.5px, 3.5vw, 15px) }
  .tmc-tabs .tt-chat { display: none } .tmc-tabs .tt-m { display: block; border-bottom: 1px solid #EEE7DC; padding-bottom: 4px; margin-bottom: 4px }
  .tmc-tabs .tt-dot:not([hidden]) { display: block; position: absolute; top: -2px; right: -2px; width: 11px; height: 11px; border-radius: 50%; background: #E8913A; border: 2px solid #1B2A3A }
  .tmc-tabs .tt-me > summary { position: relative }
  .tmc-tabs .tt-right { flex: none; margin-left: 0; gap: 6px }
  .tmc-tabs .tt-long { display: none } .tmc-tabs .tt-short { display: inline }
  .tmc-tabs .tt-menu { position: static }
  .tmc-tabs .tt-drop, .tmc-tabs .tt-chat .tt-drop { left: 0; right: 0; min-width: 0; top: calc(100% + 8px) }
}
@media print { .tmc-tabs { display: none !important } }`;
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  function signedIn() {
    try { const s = JSON.parse(localStorage.getItem(AUTH_KEY) || "null"); return (s && (s.user || (s.currentSession && s.currentSession.user))) || null; } catch (e) { return null; }
  }
  // dcramm@ -> DC, scramm@ -> SC; otherwise the first two letters of the name before the @
  function initials(email) {
    const local = String(email || "").split("@")[0].replace(/[^a-z]/gi, "");
    if (!local) return "Me";
    const m = /^([a-z])(cramm)$/i.exec(local);
    return (m ? m[1] + "C" : local.slice(0, 2)).toUpperCase();
  }
  function client() { try { return typeof sb !== "undefined" ? sb : null; } catch (e) { return null; } }
  // New = not contacted and not archived, the same as the "New" list on leads.html
  let asked = 0;
  async function countLeads(nav) {
    const c = client(); const b = nav.querySelector("[data-leads]"); if (!c || !b) return;
    const mine = ++asked;
    try {
      const { count, error } = await c.from("web_leads").select("id", { count: "exact", head: true }).is("archived_at", null).or("status.is.null,status.neq.contacted");
      // Agents a buyer sent results to (sent_results) are on the same page
      const { count: agents } = await c.from("sent_results").select("id", { count: "exact", head: true }).eq("status", "new");
      if (error || mine !== asked) return; // a later count is on its way
      const n = (count || 0) + (agents || 0);
      b.textContent = n ? n + " new" : ""; b.hidden = !n;
      nav.querySelectorAll("[data-leads-row]").forEach((row) => { row.textContent = n || ""; row.hidden = !n; });
      const dot = nav.querySelector("[data-leads-dot]"); if (dot) { dot.hidden = !n; dot.closest("summary").setAttribute("aria-label", n ? "Your account, " + n + " new website leads" : "Your account"); }
    } catch (e) {}
  }
  function signOut() {
    // Use the page's own Sign out when it has one (it checks for unsaved work first)
    const own = document.getElementById("signOutBtn") || document.getElementById("signOut");
    if (own) return own.click();
    const c = client();
    (c ? c.auth.signOut() : Promise.resolve()).catch(() => {}).then(() => { location.href = "workspace.html"; });
  }
  function homeLogo(page) {
    // Staff: the logo goes home to Clients. On the workspace, "← All clients" already saves and clears, so use it.
    // The workspace logo stays a link to the public website for clients and visitors: decided at click time.
    const ws = document.querySelector(".brandbar .logo-a");
    if (ws && page === "workspace.html") {
      ws.addEventListener("click", (e) => {
        const b = document.body.classList;
        if (!(b.contains("staff") || b.contains("staff-tabs")) || b.contains("readonly") || b.contains("embed")) return;
        e.preventDefault();
        if (new URLSearchParams(location.search).has("settings")) { location.href = "workspace.html"; return; }
        const back = document.getElementById("backBtn");
        if (!new URLSearchParams(location.search).has("tool") && back && (document.getElementById("vStaff") || { dataset: {} }).dataset.pane === "client") back.click(); // the button itself sits inside the closed File panel
        else if (new URLSearchParams(location.search).has("tool")) location.href = "workspace.html";
        else window.scrollTo({ top: 0, behavior: "smooth" });
      });
      return;
    }
    const a = document.querySelector(".tmc-head .in > a[href]");
    if (a) { a.setAttribute("title", "Your clients"); a.setAttribute("aria-label", "Your clients"); return; }
    const img = document.querySelector(".brandbar .logo > img");
    if (img && !img.closest("a")) { const w = document.createElement("a"); w.href = "workspace.html"; w.title = "Your clients"; img.replaceWith(w); w.appendChild(img); }
  }
  function draw() {
    const nav = document.getElementById("tmcTabs");
    if (!nav || nav.dataset.drawn) return;
    nav.dataset.drawn = "1";
    if (!document.getElementById("tmcTabsCss")) { const st = document.createElement("style"); st.id = "tmcTabsCss"; st.textContent = css; document.head.appendChild(st); }
    const page = (location.pathname.split("/").pop() || "workspace.html").toLowerCase();
    const q = new URLSearchParams(location.search);
    const isOn = (t) => (t.match ? t.match(page, q) : page === t.href);
    nav.classList.add("tmc-tabs");
    const chatOn = CHAT.some(isOn);
    const me = signedIn(), email = (me && me.email) || "";
    // Leads come from the calculators too, so they sit above the chat pages, not among them
    const row = (t) => `<a href="${esc(t.href)}" title="${esc(t.title)}"${isOn(t) ? ' aria-current="page"' : ""}><span>${esc(t.label)}</span>${t.leads ? '<span class="tt-badge" data-leads-row hidden></span>' : ""}</a>`;
    const site = CHAT.filter((t) => t.leads).map(row).join("") + `<span class="tt-grp">Chat</span>` + CHAT.filter((t) => !t.leads).map(row).join("");
    nav.innerHTML =
      `<div class="tt-work">` + TABS.filter((t) => !t.hide).map((t) =>
        `<a href="${esc(t.href)}" title="${esc(t.title)}"${isOn(t) ? ' aria-current="page"' : ""}>${t.short ? `<span class="tt-long">${esc(t.label)}</span><span class="tt-short">${esc(t.short)}</span>` : esc(t.label)}</a>`).join("") + `</div>` +
      `<div class="tt-right">` + /* phones: the chat pages move into the account menu, so all four tabs fit */
      `<details class="tt-menu tt-chat${chatOn ? " on" : ""}"><summary title="The website: leads, and the chat's preview, answers and tests">Website <span class="tt-badge" data-leads hidden></span><span class="tt-caret" aria-hidden="true">▾</span></summary><div class="tt-drop">` +
      site + `</div></details>` +
      (!email && page !== "workspace.html" ? `<a class="tt-signin" href="workspace.html?back=${esc(page)}">Sign in</a>` :
      `<details class="tt-menu tt-me"><summary title="${esc(email ? "Signed in as " + email : "Your account")}" aria-label="Your account">${esc(initials(email))}<span class="tt-dot" data-leads-dot hidden></span></summary><div class="tt-drop">` +
      (email ? `<div class="tt-who">Signed in as<b>${esc(email)}</b></div>` : "") +
      `<div class="tt-m">` + site + `</div>` +
      `<a href="workspace.html?settings=1"${page === "workspace.html" && q.has("settings") ? ' aria-current="page"' : ""} title="Fee templates and Quick starts: things you set up once">Settings</a>` +
      `<a href="home-reports.html"${page === "home-reports.html" ? ' aria-current="page"' : ""} title="The monthly home report for past clients (made-up clients for now)">Home reports</a>` +
      `<a href="partners.html"${page === "partners.html" || page === "openhouse.html" ? ' aria-current="page"' : ""} title="Each agent's own page of our tools, and open house sheets">Agent pages</a>` +
      `<button type="button" data-2fa-backup title="Add a second authenticator app, in case your phone is lost">Add a backup code app</button>` +
      `<button type="button" data-signout>Sign out</button></div></details>`) +
      `</div>`;
    // The page's own email + Sign out now live in the account menu
    ["whoAmI", "signOutBtn", "who", "signOut"].forEach((id) => { const el = document.getElementById(id); if (el) el.classList.add("tt-hide-old"); });
    const so = nav.querySelector("[data-signout]"); if (so) so.addEventListener("click", signOut);
    const bk = nav.querySelector("[data-2fa-backup]"); if (bk) bk.addEventListener("click", () => { if (window.tmc2faAddBackup) window.tmc2faAddBackup(); });
    // Two-step sign-in (code from an authenticator app) on every staff page; it checks the session itself
    if (!document.getElementById("tmc2faJs")) { const s2 = document.createElement("script"); s2.id = "tmc2faJs"; s2.src = "staff-2fa.js?v=20261224b"; document.body.appendChild(s2); }
    const menus = [...nav.querySelectorAll(".tt-menu")];
    menus.forEach((m) => m.addEventListener("toggle", () => { if (m.open) menus.forEach((o) => { if (o !== m) o.open = false; }); }));
    document.addEventListener("click", (e) => menus.forEach((m) => { if (m.open && !m.contains(e.target)) m.open = false; }));
    document.addEventListener("keydown", (e) => { if (e.key !== "Escape") return; menus.forEach((m) => { if (m.open) { m.open = false; m.querySelector("summary").focus(); } }); });
    homeLogo(page);
    // On the workspace: save the open client before going anywhere, and Clients opens the client list right here (no reload)
    if (page === "workspace.html") nav.addEventListener("click", (e) => {
      const a = e.target.closest("a[href]");
      if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || typeof window.tmcLeaveTo !== "function") return;
      if (window.tmcLeaveTo(a.getAttribute("href"))) { e.preventDefault(); menus.forEach((m) => { m.open = false; }); }
    });
    // The page's Supabase client may still be starting: count new leads once the page has settled
    if (me) {
      setTimeout(() => countLeads(nav), 1200);
      // Count again when a page changes a lead (window.tmcCountLeads) and when they come back to this browser tab
      window.tmcCountLeads = () => countLeads(nav);
      document.addEventListener("visibilitychange", () => { if (!document.hidden) countLeads(nav); });
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", draw); else draw();
  if (typeof module !== "undefined") module.exports = { TABS, CHAT };
})();
