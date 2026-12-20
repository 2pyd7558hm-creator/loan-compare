/* One tab row for every staff page (David 2026-12-17, via the Surefire CRM note): the workspace is the one home for
   Clients & Compare, the CRM, Lender Finder, Pre-Approval Letters and Calculators, plus the website chat pages.
   Each page keeps its own sign-in check; this only draws the tabs into <nav id="tmcTabs">.
   CRM: hidden until the Surefire project's crm.html exists; then set CRM_ON = true. */
(function () {
  const CRM_ON = false;
  const TABS = [
    { href: "workspace.html", label: "Clients & Compare", title: "Your clients, loan comparisons and shared client links", match: (p, q) => p === "workspace.html" && !q.has("tool") },
    { href: "crm.html", label: "CRM", title: "Contacts, follow-ups and campaigns", hide: !CRM_ON },
    { href: "lenders.html", label: "Lender Finder", title: "Search our lender programs by score, LTV, loan amount and client situation" },
    { href: "preapproval.html", label: "Pre-Approval Letters", title: "Make a pre-approval letter for a client" },
    { href: "workspace.html?tool=all", label: "Calculators", title: "Every calculator, without a client", match: (p, q) => p === "workspace.html" && q.get("tool") === "all" },
  ];
  const CHAT = [
    { href: "ask.html", label: "Customer chat preview", title: "Try the borrower-facing website assistant (nothing saved)" },
    { href: "leads.html", label: "Website leads", title: "People who asked Stephanie to reach out from the website chat" },
    { href: "life-events.html", label: "Life-event answers", title: "What the chat says about divorce, 1031 exchanges, inheriting a home and more" },
    { href: "chat-tests.html", label: "Chat quality tests", title: "Made-up visitors test the website chat; scores and weak answers" },
  ];
  const css = `
.tmc-head { overflow-x: clip !important; overflow-y: visible !important; z-index: 50 }
nav.tmc-tabs { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 4px; font-family: inherit }
.tmc-tabs > a, .tmc-tabs .tt-chat > summary { color: #fff !important; font-weight: 600; font-size: 14.5px; text-decoration: none !important; padding: 6px 12px; border-radius: 999px; border: 1.5px solid transparent; line-height: 1.2; white-space: nowrap; cursor: pointer }
.tmc-tabs > a:hover, .tmc-tabs .tt-chat > summary:hover { border-color: rgba(60,192,193,.55) }
.tmc-tabs > a[aria-current="page"], .tmc-tabs .tt-chat.on > summary { background: #3CC0C1; color: #1B2A3A !important; border-color: #3CC0C1 }
.tmc-tabs a:focus-visible, .tmc-tabs summary:focus-visible { outline: 2px solid #3CC0C1; outline-offset: 2px }
.tmc-tabs .tt-chat { position: relative; display: inline-block }
.tmc-tabs .tt-chat > summary { list-style: none; user-select: none }
.tmc-tabs .tt-chat > summary::-webkit-details-marker { display: none }
.tmc-tabs .tt-caret { font-size: 11px; margin-left: 3px; display: inline-block; transition: transform .15s }
.tmc-tabs .tt-chat[open] .tt-caret { transform: rotate(180deg) }
.tmc-tabs .tt-drop { position: absolute; right: 0; top: calc(100% + 8px); z-index: 80; min-width: 220px; background: #fff; border: 1px solid #E6DED2; border-top: 3px solid #3CC0C1; border-radius: 12px; box-shadow: 0 10px 28px rgba(27,42,58,.18); padding: 6px; text-align: left }
.tmc-tabs .tt-drop a { display: block; padding: 10px 12px; border-radius: 8px; color: #1B2A3A !important; font-weight: 600; font-size: 14.5px; text-decoration: none; white-space: nowrap }
.tmc-tabs .tt-drop a:hover, .tmc-tabs .tt-drop a:focus-visible, .tmc-tabs .tt-drop a[aria-current="page"] { background: #E8F7F7 }
@media (max-width: 760px) { .tmc-tabs .tt-drop { right: auto; left: 0 } }
@media print { .tmc-tabs { display: none !important } }`;
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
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
    nav.innerHTML = TABS.filter((t) => !t.hide).map((t) =>
      `<a href="${esc(t.href)}" title="${esc(t.title)}"${isOn(t) ? ' aria-current="page"' : ""}>${esc(t.label)}</a>`).join("") +
      `<details class="tt-chat${chatOn ? " on" : ""}"><summary title="The website chat: preview, leads, answers and tests">Website chat<span class="tt-caret" aria-hidden="true">▾</span></summary><div class="tt-drop">` +
      CHAT.map((t) => `<a href="${esc(t.href)}" title="${esc(t.title)}"${isOn(t) ? ' aria-current="page"' : ""}>${esc(t.label)}</a>`).join("") + `</div></details>`;
    const dd = nav.querySelector(".tt-chat");
    document.addEventListener("click", (e) => { if (dd.open && !dd.contains(e.target)) dd.open = false; });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && dd.open) { dd.open = false; dd.querySelector("summary").focus(); } });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", draw); else draw();
  if (typeof module !== "undefined") module.exports = { TABS, CHAT };
})();
