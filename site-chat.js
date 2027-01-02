/* That Mortgage Couple: the chat button in the lower right corner of every website page (David 2027-01-01).
   "Not sure which calculator to use? Tell me what you're trying to do and I'll pull it up."
   For the website (thatmortgagecouple.com). One line in the shared footer, once per page:
     <script src="https://compare.thatmortgagecouple.com/site-chat.js" defer></script>
   - The chat itself is chat.html?find=1 in a frame from compare.thatmortgagecouple.com. It loads only when someone opens it.
   - Calculators open in the main window. Only the page's path is passed to the chat, never what follows the "?".
   - The greeting and choices follow the page: see chat-openings.js (edit the wording there). No button on /ask/ (it is the full chat).
   - Steps aside for the footer (NMLS, Equal Housing and legal links), for a calculator's own chat, and in print.
   - Closed button z-index 50: above the site header (20), below its "Call or text" menu (60). Motion is off for reduced motion.
   To leave it off a page: put data-no-site-chat on <body>. */
(function () {
  var FROM = "https://compare.thatmortgagecouple.com", me = document.currentScript;
  if (window.tmcSiteChat || window.top !== window.self) return;
  window.tmcSiteChat = true;
  var path = location.pathname.replace(/\/index\.html$/, "/");
  // Preview copies of website pages live at another address: go by the page they copy
  if (location.origin === FROM) try { path = new URL(document.querySelector("link[rel=canonical]").href).pathname; } catch (e) {}
  var m = /^\/calculators\/(?:([a-z0-9-]+)\/?)?$/.exec(path);
  var at = (me && me.getAttribute("data-at")) || (m ? (m[1] ? "calc" : "list") : "site"), on = m && m[1] || "";
  var base = me && me.getAttribute("data-base") || FROM; // data-base: tests only
  if (/^\/ask(\/|$)/.test(path)) return;
  var LOOK = !(me && me.getAttribute("data-look") === "old"), SHELL = LOOK ? "#1B2A3A" : "#fff"; // the open chat in the website's style, for everyone since David's yes (2027-01-01); data-look="old" shows the first version
  var LABEL = at === "list" ? "Which calculator?" : "Ask us";
  // Our one-line house (as in the logo) inside a chat bubble, so it reads as "talk to us" and not "home page"
  var SYM = '<svg class="sy" viewBox="0 0 44 44" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M22 3C10.800 3 2.500 10.200 2.500 19.500c0 5.300 2.700 9.800 7 12.800L8 41l9.300-5.400c1.500.300 3.100.400 4.700.400 11.200 0 19.500-7.200 19.500-16.500S33.200 3 22 3Z" stroke="#fff" stroke-width="2.300"/><path d="M11.500 19.500 22 10l3.800 3.400V10.500h3.400v6l3.300 3M14.700 17v11.200h14.600V17" stroke="#3CC0C1" stroke-width="2.300"/><rect x="19.500" y="18.800" width="5" height="5" rx=".6" fill="#3CC0C1"/></svg>';
  var calm = false; try { calm = matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) {}
  var small = function () { return window.innerWidth < 600 || window.innerHeight < 480; };

  var CSS = ".tmcsc,.tmcsc *{box-sizing:border-box}" +
    ".tmcsc-btn{position:fixed;right:max(16px,env(safe-area-inset-right,0px));bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:50;display:flex;align-items:center;min-height:48px;margin:0;border:1.5px solid #3CC0C1;background:#1B2A3A;color:#fff;border-radius:999px;padding:11px 19px;font:600 16px/1.3 'Source Sans 3',-apple-system,'Segoe UI',sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.28);cursor:pointer;transition:opacity .25s,transform .25s}" +
    ".tmcsc-btn:hover{background:#24384d}.tmcsc-btn:focus-visible{outline:3px solid #3CC0C1;outline-offset:3px}" +
    ".tmcsc-btn i{color:#3CC0C1;font-style:normal;margin-right:7px}" +
    ".tmcsc-btn .s{display:none}.tmcsc .sy{display:block;width:40px;height:40px;flex:none}.tmcsc .sy+.l,.tmcsc-peek .lab .sy+span{margin-left:9px}" +
    ".tmcsc-btn.sym{width:60px;height:60px;padding:0;justify-content:center}.tmcsc-btn.sym .l{display:none}.tmcsc-btn.list:not(.tuck) .sy,.tmcsc-peek .lab.w .sy{width:32px;height:32px}.tmcsc-btn.list{padding:6px 19px 6px 13px}.tmcsc-peek{border-radius:30px}.tmcsc-peek .in .t{display:flex;align-items:center;gap:10px}.tmcsc-peek .t .sy{width:34px;height:34px}" +
    ".tmcsc-btn.away{opacity:0;transform:translateY(12px);pointer-events:none;visibility:hidden;transition:opacity .25s,transform .25s,visibility 0s .25s}" +
    "@media (max-width:599px){.tmcsc-btn.tuck{width:60px;height:60px;padding:0;justify-content:center}.tmcsc-btn.tuck .l{display:none}}" +
    ".tmcsc-btn.pre{opacity:0;transform:translateY(90px);visibility:hidden}.tmcsc-btn.slide{transition:opacity .4s,transform .6s cubic-bezier(.22,1,.36,1)}.tmcsc-btn.under{opacity:0;transition:none;pointer-events:none}" +
    // The opened card is the button itself, grown: same corner, same navy, same teal edge, no second box or pointer
    ".tmcsc-peek{position:fixed;right:max(16px,env(safe-area-inset-right,0px));bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:51;overflow:hidden;background:#1B2A3A;color:#fff;border:1.5px solid #3CC0C1;border-radius:25px;box-shadow:0 6px 20px rgba(0,0,0,.28);font:400 16px/1.35 'Source Sans 3',-apple-system,'Segoe UI',sans-serif;transition:width .55s cubic-bezier(.22,1,.36,1),height .55s cubic-bezier(.22,1,.36,1),border-radius .55s,box-shadow .55s}" +
    ".tmcsc-peek.on{border-radius:20px;box-shadow:0 14px 40px rgba(0,0,0,.38)}" +
    ".tmcsc-peek .in{position:absolute;right:0;bottom:0;padding:15px 15px 16px}" +
    ".tmcsc-peek .in>*{opacity:0;transform:translateY(10px);transition:opacity .18s,transform .18s}" +
    ".tmcsc-peek.on .in>*{opacity:1;transform:none;transition:opacity .35s .2s,transform .45s .2s cubic-bezier(.22,1,.36,1)}.tmcsc-peek.on .in>.c{transition-delay:.3s}" +
    ".tmcsc-peek .lab{position:absolute;right:0;bottom:0;display:flex;align-items:center;justify-content:center;white-space:nowrap;font-weight:600;line-height:1.3;transition:opacity .25s .25s}.tmcsc-peek.on .lab{opacity:0;transition:opacity .12s}" +
    ".tmcsc-peek i{color:#3CC0C1;font-style:normal;margin-right:7px}" +
    ".tmcsc-peek .t{display:block;width:100%;margin:0;padding:3px 40px 3px 3px;border:0;background:none;color:#fff;text-align:left;font:inherit;font-size:17px;font-weight:600;cursor:pointer;border-radius:8px}" +
    ".tmcsc-peek .in>.x{position:absolute;top:7px;right:8px;width:38px;height:38px;border:0;background:none;color:#C9D3DC;font-size:22px;line-height:1;padding:0;cursor:pointer;border-radius:50%}.tmcsc-peek .x:hover{color:#fff}" +
    ".tmcsc-peek .c{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px}" +
    ".tmcsc-peek .c button{min-height:44px;margin:0;padding:6px 8px;border:1.5px solid rgba(60,192,193,.75);border-radius:999px;background:rgba(60,192,193,.1);color:#fff;font:inherit;font-size:15.5px;font-weight:600;cursor:pointer}.tmcsc-peek .c button:hover{background:#3CC0C1;color:#1B2A3A}" +
    ".tmcsc-peek button:focus-visible{outline:3px solid #3CC0C1;outline-offset:2px}" +
    ".tmcsc-box{position:fixed;right:20px;bottom:20px;width:400px;height:min(660px,calc(100vh - 40px));z-index:70;background:#f5f5f7;border:1.5px solid #3CC0C1;border-radius:18px;overflow:hidden;box-shadow:0 18px 50px rgba(0,0,0,.35);transform-origin:bottom right}" +
    ".tmcsc-box[hidden]{display:none}.tmcsc-box.in{animation:tmcscIn .28s cubic-bezier(.2,.8,.2,1)}" +
    "@keyframes tmcscIn{from{opacity:0;transform:translateY(16px) scale(.95)}to{opacity:1;transform:none}}" +
    ".tmcsc-box iframe{display:block;width:100%;height:100%;border:0;background:#f5f5f7}" +
    ".tmcsc-load{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:#f5f5f7;color:#1B2A3A;font:600 16px/1.4 'Source Sans 3',-apple-system,'Segoe UI',sans-serif;text-align:center;padding:24px}" +
    ".tmcsc-load[hidden]{display:none}.tmcsc-load a{color:#1f7f80}" +
    ".tmcsc-load button{position:absolute;top:8px;right:12px;width:38px;height:38px;border-radius:50%;border:0;background:#3CC0C1;color:#1B2A3A;font-size:17px;font-weight:700;cursor:pointer}" +
    // Behind the full-screen chat on phones: the page never shows through around the keyboard (David 2027-01-01, iPhone)
    ".tmcsc-cover{position:fixed;left:0;right:0;top:-60vh;height:220vh;background:#fff;z-index:2147482999}" +
    ".tmcsc-box.full{inset:0 0 auto 0;right:0;bottom:auto;width:100%;height:100%;border:0;border-radius:0;box-shadow:none;z-index:2147483000}" +
    "@media (prefers-reduced-motion:reduce){.tmcsc-btn,.tmcsc-btn.slide,.tmcsc-peek,.tmcsc-peek *{transition:none!important}.tmcsc-box.in{animation:none}}" +
    "@media print{.tmcsc{display:none!important}}";

  var btn, box, cover, frame, load, hint, isOpen = false, ready = false, slow = 0, footSeen = false, calcChat = false, askSeen = false, scrollY0 = 0, bodyStyle = "", htmlStyle = "", isFull = false, waiting = false, opener = null, picked = "", asked = "";

  function el(tag, cls, html) { var e = document.createElement(tag); e.className = cls; if (html) e.innerHTML = html; return e; }
  function away() {
    var hide = isOpen || footSeen || calcChat || askSeen || document.documentElement.classList.contains("tmc-chat-full");
    btn.classList.toggle("away", hide); if (hide) endHint(true); else if (waiting) { waiting = false; setTimeout(hello, 600); }
  }

  // Phones: the chat covers the screen and follows the keyboard; the page behind it holds still and comes back to the same spot
  function fit() {
    if (!isOpen || !isFull) return;
    var v = window.visualViewport;
    box.style.top = (v ? v.offsetTop : 0) + "px"; box.style.height = (v ? v.height : window.innerHeight) + "px";
  }
  // iPhones report the final size a moment after the keyboard has finished moving, so measure again then
  var refitT = []; function refit() { fit(); refitT.forEach(clearTimeout); refitT = [150, 400, 800].map(function (t) { return setTimeout(fit, t); }); }
  function pin(yes) {
    var b = document.body;
    if (yes && !isFull) {
      if (!cover) { cover = el("div", "tmcsc tmcsc-cover"); cover.setAttribute("aria-hidden", "true"); cover.style.background = SHELL; }
      b.appendChild(cover); isFull = true; scrollY0 = window.pageYOffset || 0; bodyStyle = b.getAttribute("style") || "";
      b.style.position = "fixed"; b.style.top = -scrollY0 + "px"; b.style.left = "0"; b.style.right = "0"; b.style.width = "100%"; b.style.overflow = "hidden";
      // iPhones can leave a strip above and below anything we place, where only the page's own color shows (David's screenshot, 2027-01-01): make that color ours while the chat is open
      htmlStyle = document.documentElement.getAttribute("style") || ""; [document.documentElement, b].forEach(function (e) { e.style.setProperty("background", SHELL, "important"); });
      box.classList.add("full"); box.setAttribute("aria-modal", "true");
    } else if (!yes && isFull) {
      isFull = false; cover.remove(); var de = document.documentElement; if (htmlStyle) de.setAttribute("style", htmlStyle); else de.removeAttribute("style"); if (bodyStyle) b.setAttribute("style", bodyStyle); else b.removeAttribute("style");
      box.classList.remove("full"); box.removeAttribute("aria-modal"); box.style.top = box.style.height = "";
      var h = document.documentElement, sb = h.style.scrollBehavior; h.style.scrollBehavior = "auto"; window.scrollTo(0, scrollY0); h.style.scrollBehavior = sb;
    }
  }
  function open() {
    if (isOpen) return;
    opener = LOOK && document.activeElement !== document.body ? document.activeElement : null; // a link on the page (the header's "Ask us") may have opened it
    if (!box) {
      box = el("div", "tmcsc tmcsc-box"); box.hidden = true; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Chat with That Mortgage Couple\u2019s AI mortgage assistant");
      frame = document.createElement("iframe"); frame.title = "Chat with That Mortgage Couple"; frame.setAttribute("allow", "clipboard-write");
      frame.src = base + "/chat.html?embed=1&find=1" + (LOOK ? "&look=site" : "") + "&open=page" + "&at=" + at + (on ? "&on=" + on : "") + "&pg=" + encodeURIComponent(path);
      load = el("div", "tmcsc-load", '<button type="button" aria-label="Close chat">\u2715</button><span role="status">Opening the chat\u2026</span>');
      load.querySelector("button").addEventListener("click", close);
      box.appendChild(frame); box.appendChild(load); document.body.appendChild(box); if (LOOK) { box.style.background = frame.style.background = load.style.background = SHELL; load.style.color = "#fff"; }
      slow = setTimeout(function () { if (!ready) load.querySelector("span").innerHTML = 'The chat is taking a while. You can also call or text Stephanie at <a href="tel:+13039316776">(303) 931-6776</a>.'; }, 9000);
    }
    isOpen = true; box.hidden = false; btn.setAttribute("aria-expanded", "true");
    if (small()) { pin(true); fit(); }
    if (!calm) { box.classList.add("in"); setTimeout(function () { box.classList.remove("in"); }, 400); }
    away(); focusIn();
  }
  function focusIn() { if (!isOpen) return; try { if (ready) { if (picked) { frame.contentWindow.postMessage({ tmcFind: "pick", text: picked }, base); picked = ""; } if (asked) { frame.contentWindow.postMessage({ tmcFind: "ask", text: asked }, base); asked = ""; } frame.focus(); frame.contentWindow.postMessage({ tmcFind: "focus" }, base); } else load.querySelector("button").focus({ preventScroll: true }); } catch (e) {} }
  function close() {
    if (!isOpen) return;
    isOpen = false; box.hidden = true; pin(false); btn.setAttribute("aria-expanded", "false"); btn.classList.add("tuck"); away();
    try { (opener && opener.isConnected && !opener.closest(".tmcsc") ? opener : btn).focus({ preventScroll: true }); } catch (e) {}
  }
  /* The hello (David 2027-01-01: "reveal the button, open the options and then hide it", one clean motion). The button slides in,
     grows into a small card, and after about 6 seconds fully open folds back into the button. The clock waits while the mouse or keyboard is on it
     or the tab is in the background. Tapping it opens the chat, which stays. It never takes the cursor.
     Calculator list: the first time someone comes, with four things to tap. Other pages: one line, once a visit. Never on a single calculator. */
  function size(w, h) { hint.style.width = w + "px"; hint.style.height = h + "px"; }
  function endHint(now) {
    if (!hint) return;
    var h = hint, held = h.contains(document.activeElement); btn.classList.add("tuck");
    // The real button comes back underneath first, so nothing blinks
    var done = function () { btn.classList.remove("under"); setTimeout(function () { h.remove(); }, now || calm ? 0 : 300); if (held && !isOpen) btn.focus({ preventScroll: true }); };
    if (now || calm) { hint = null; done(); return; }
    // Fold into the button at the size it has now (on phones just the symbol)
    var r = btn.getBoundingClientRect(), lab = h.querySelector(".lab");
    lab.innerHTML = btn.innerHTML.replace(/<span class="(l|s)">(.*?)<\/span>/g, function (m0, k, t) { return (getComputedStyle(btn.querySelector("." + k)).display === "none") ? "" : "<span>" + t + "</span>"; });
    lab.classList.toggle("w", r.width > 70); lab.style.width = r.width - 3 + "px"; lab.style.height = r.height - 3 + "px";
    size(r.width, r.height); h.classList.remove("on"); hint = null; setTimeout(done, 560);
  }
  function grow(list) {
    var r = btn.getBoundingClientRect(), W = Math.min(list ? 384 : 310, window.innerWidth - 32);
    if (window.innerWidth < 600 && list) W = window.innerWidth - 32; // phones: edge to edge, so it never leaves half-covered words beside it
    hint = el("div", "tmcsc tmcsc-peek", '<div class="lab' + (list ? ' w' : '') + '" aria-hidden="true">' + SYM + (list ? "<span>" + LABEL + "</span>" : "") + '</div><div class="in"><button type="button" class="t">' + SYM + "<span>" +
      (list ? "What are you trying to do?" : "Have a question? Tap here and ask us.") + "</span></button>" +
      (list ? '<div class="c">' + ["See what I can afford", "Rent or buy?", "Use my equity", "Something else"].map(function (t) { return '<button type="button">' + t + "</button>"; }).join("") + "</div>" : "") +
      '<button type="button" class="x" aria-label="Close">\u00d7</button></div>');
    hint.setAttribute("role", "region"); hint.setAttribute("aria-label", "Help choosing a calculator");
    var h = hint, inner = h.querySelector(".in"), lab = h.querySelector(".lab");
    inner.style.width = W - 3 + "px"; lab.style.width = r.width - 3 + "px"; lab.style.height = r.height - 3 + "px"; size(r.width, r.height);
    h.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      if (b.classList.contains("x")) { endHint(); return; }
      picked = b.parentNode.className === "c" ? b.textContent : ""; endHint(true); open();
    });
    document.body.appendChild(h); btn.classList.add("under"); void h.offsetWidth;
    h.classList.add("on"); size(W, inner.offsetHeight + 3);
    var over = false, left = 6500, from = window.pageYOffset;
    h.addEventListener("pointerenter", function (e) { over = e.pointerType === "mouse"; }); h.addEventListener("pointerleave", function () { over = false; });
    window.addEventListener("scroll", function gone() { if (hint !== h) return window.removeEventListener("scroll", gone); if (Math.abs(window.pageYOffset - from) > window.innerHeight * 0.8) endHint(); }, { passive: true });
    var tick = setInterval(function () {
      if (hint !== h) { clearInterval(tick); return; }
      if (document.hidden) return;
      if (h.matches(":focus-within") || over) { left = Math.max(left, 3000); return; }
      if ((left -= 250) <= 0) endHint();
    }, 250);
  }
  function hello() {
    if (askSeen) { waiting = true; return; } // the home page: say hello once the Ask box is out of view
    var list = at === "list", key = list ? "tmcScPeek" : "tmcScHello", seen = null;
    if (at === "calc" || isOpen || btn.classList.contains("away")) { btn.classList.add("tuck"); return; }
    try { var st = list ? localStorage : sessionStorage; seen = st.getItem(key); st.setItem(key, "1"); } catch (e) {}
    if (seen && !(me && me.hasAttribute("data-always-peek"))) { btn.classList.add("tuck"); return; } // data-always-peek: the preview page
    grow(list);
  }

  function start() {
    if (document.body.hasAttribute("data-no-site-chat")) return;
    var css = document.createElement("style"); css.textContent = CSS; document.head.appendChild(css);
    btn = el("button", "tmcsc tmcsc-btn " + (at === "list" ? "list" : "sym"), SYM + '<span class="l">' + LABEL + "</span>");
    btn.type = "button"; btn.setAttribute("aria-label", at === "list" ? "Help me find the right calculator" : "Ask us a question"); btn.setAttribute("aria-haspopup", "dialog"); btn.setAttribute("aria-expanded", "false");
    btn.addEventListener("click", open);
    // The website's own Ask buttons, chips and Ask box: open here, with their question (if any) already sent
    window.tmcSiteChatAsk = function (q) { asked = String(q || "").trim().slice(0, 200); if (isOpen) focusIn(); else open(); };
    // Seen the hello already, or a single calculator: the small button from the start
    var seen = at === "calc"; try { seen = seen || (at === "list" ? localStorage.getItem("tmcScPeek") : sessionStorage.getItem("tmcScHello")); } catch (e) {}
    if (seen && !(me && me.hasAttribute("data-always-peek"))) btn.classList.add("tuck");
    if (!calm) btn.classList.add("pre", "slide");
    document.body.appendChild(btn);
    setTimeout(function () { btn.classList.remove("pre"); setTimeout(function () { btn.classList.remove("slide"); }, 700); }, 700);
    // The footer holds the license and Equal Housing lines: the button steps aside once the footer reaches it
    var foot = document.querySelector("footer.site-footer") || document.querySelector("body > footer") || document.querySelector("footer");
    if (foot && "IntersectionObserver" in window) new IntersectionObserver(function (es) { footSeen = es[es.length - 1].isIntersecting; away(); }, { rootMargin: "0px 0px -72px 0px" }).observe(foot);
    // The home page has its own Ask box: the button waits until they've scrolled past it
    var ask = document.getElementById("askbox");
    if (ask && "IntersectionObserver" in window) {
      askSeen = true; btn.classList.add("away");
      new IntersectionObserver(function (es) { var r = es[es.length - 1]; askSeen = r.isIntersecting || r.boundingClientRect.top > 0; away(); }).observe(ask);
    }
    setTimeout(hello, 1900);
  }
  window.addEventListener("message", function (e) {
    var d = e.data; if (e.origin !== new URL(base, location.href).origin || !d || typeof d !== "object") return;
    if (frame && e.source === frame.contentWindow) {
      if (d.tmcEmbedReady && !ready) { ready = true; clearTimeout(slow); load.hidden = true; focusIn(); }
      if (d.tmcFind === "close") close();
    } else if (d.tmcCalcChat) { calcChat = d.tmcCalcChat === "open"; away(); } // a calculator's own chat opened or closed
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") { if (isOpen) close(); else endHint(); } });
  window.addEventListener("resize", function () { if (isOpen) { pin(small()); fit(); } });
  // Back button: the page may come back from memory with the chat still open over it
  window.addEventListener("pageshow", function (e) { if (e.persisted && isOpen) close(); });
  if (window.visualViewport) { visualViewport.addEventListener("resize", refit); visualViewport.addEventListener("scroll", fit); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
