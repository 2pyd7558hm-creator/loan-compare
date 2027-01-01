/* That Mortgage Couple: the chat button in the lower right corner of every website page (David 2027-01-01).
   "Not sure which calculator to use? Tell me what you're trying to do and I'll pull it up."
   For the website (thatmortgagecouple.com). One line in the shared footer, once per page:
     <script src="https://compare.thatmortgagecouple.com/site-chat.js" defer></script>
   - The chat itself is chat.html?find=1 in a frame from compare.thatmortgagecouple.com. It loads only when someone opens it.
   - Calculators open in the main window. Only the page's path is passed to the chat, never what follows the "?".
   - Wording follows the page: the calculator list, a single calculator, or any other page. No button on /ask/ (it is the full chat).
   - Steps aside for the footer (NMLS, Equal Housing and legal links), for a calculator's own chat, and in print.
   - Closed button z-index 50: above the site header (20), below its "Call or text" menu (60). Motion is off for reduced motion.
   To leave it off a page: put data-no-site-chat on <body>. */
(function () {
  var FROM = "https://compare.thatmortgagecouple.com", me = document.currentScript;
  if (window.tmcSiteChat || window.top !== window.self) return;
  window.tmcSiteChat = true;
  var path = location.pathname.replace(/\/index\.html$/, "/"), m = /^\/calculators\/(?:([a-z0-9-]+)\/?)?$/.exec(path);
  var at = (me && me.getAttribute("data-at")) || (m ? (m[1] ? "calc" : "list") : "site"), on = m && m[1] || "";
  var base = me && me.getAttribute("data-base") || FROM; // data-base: tests only
  if (/^\/ask(\/|$)/.test(path)) return;
  var LABEL = at === "list" ? "Which calculator?" : "Ask us";
  var HINT = "<b>Have a question?</b> I can answer it or pull up the right calculator.";
  var calm = false; try { calm = matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) {}
  var ss = { get: function (k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, set: function (k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} } };
  var small = function () { return window.innerWidth < 600 || window.innerHeight < 480; };

  var CSS = ".tmcsc,.tmcsc *{box-sizing:border-box}" +
    ".tmcsc-btn{position:fixed;right:max(16px,env(safe-area-inset-right,0px));bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:50;display:flex;align-items:center;min-height:48px;margin:0;border:1.5px solid #3CC0C1;background:#1B2A3A;color:#fff;border-radius:999px;padding:11px 19px;font:600 16px/1.3 'Source Sans 3',-apple-system,'Segoe UI',sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.28);cursor:pointer;transition:opacity .25s,transform .25s}" +
    ".tmcsc-btn:hover{background:#24384d}.tmcsc-btn:focus-visible{outline:3px solid #3CC0C1;outline-offset:3px}" +
    ".tmcsc-btn i{color:#3CC0C1;font-style:normal;margin-right:7px}" +
    ".tmcsc-btn .s{display:none}" +
    ".tmcsc-btn.away{opacity:0;transform:translateY(12px);pointer-events:none;visibility:hidden;transition:opacity .25s,transform .25s,visibility 0s .25s}" +
    ".tmcsc-btn.glow{box-shadow:0 6px 20px rgba(0,0,0,.28),0 0 0 4px rgba(60,192,193,.4),0 0 22px rgba(60,192,193,.6);animation:tmcscGlow 1.6s ease-in-out 3}" +
    "@keyframes tmcscGlow{50%{box-shadow:0 6px 20px rgba(0,0,0,.28),0 0 0 8px rgba(60,192,193,.16),0 0 30px rgba(60,192,193,.35)}}" +
    "@media (max-width:599px){.tmcsc-btn.tuck{padding:11px 16px}.tmcsc-btn.tuck .l{display:none}.tmcsc-btn.tuck .s{display:inline}}" +
    ".tmcsc-hint{position:fixed;right:max(16px,env(safe-area-inset-right,0px));bottom:calc(78px + env(safe-area-inset-bottom,0px));z-index:50;width:272px;max-width:calc(100vw - 32px);background:#fff;color:#1B2A3A;border:1px solid #bfe7e7;border-radius:14px;box-shadow:0 10px 28px rgba(0,0,0,.22);font:400 15.5px/1.4 'Source Sans 3',-apple-system,'Segoe UI',sans-serif;opacity:0;transform:translateY(8px);transition:opacity .35s,transform .35s}" +
    ".tmcsc-hint.on{opacity:1;transform:none}" +
    ".tmcsc-hint .t{display:block;width:100%;text-align:left;background:none;border:0;margin:0;padding:12px 38px 12px 15px;font:inherit;color:inherit;cursor:pointer;border-radius:14px}" +
    ".tmcsc-hint .x{position:absolute;top:3px;right:3px;width:34px;height:34px;border:0;background:none;font-size:20px;line-height:1;color:#55606A;cursor:pointer;border-radius:10px;padding:0}" +
    ".tmcsc-hint.peek{width:330px;padding:14px 14px 14px;border:1.5px solid #3CC0C1;border-radius:18px;box-shadow:0 14px 40px rgba(0,0,0,.3)}" +
    ".tmcsc-hint.peek p{margin:0 30px 11px 2px;font-size:16px}" +
    ".tmcsc-hint .c{display:flex;flex-wrap:wrap;gap:7px;margin-bottom:11px}" +
    ".tmcsc-hint .c button{margin:0;min-height:38px;padding:6px 13px;border:1px solid #1f7f80;border-radius:999px;background:#fff;color:#1f7f80;font-family:inherit;font-size:15px;font-weight:600;line-height:1.3;cursor:pointer}.tmcsc-hint .c button:hover{background:#1f7f80;color:#fff}" +
    ".tmcsc-hint .w{display:block;width:100%;margin:0;min-height:44px;text-align:left;padding:9px 14px;border:2px solid #3CC0C1;border-radius:14px;background:#fff;color:#55606A;font:inherit;cursor:text}" +
    ".tmcsc-hint button:focus-visible{outline:3px solid #3CC0C1;outline-offset:-3px}" +
    ".tmcsc-hint::after{content:'';position:absolute;right:34px;bottom:-7px;width:13px;height:13px;background:#fff;border-right:1px solid #bfe7e7;border-bottom:1px solid #bfe7e7;transform:rotate(45deg)}" +
    ".tmcsc-box{position:fixed;right:20px;bottom:20px;width:400px;height:min(660px,calc(100vh - 40px));z-index:70;background:#f5f5f7;border:1.5px solid #3CC0C1;border-radius:18px;overflow:hidden;box-shadow:0 18px 50px rgba(0,0,0,.35);transform-origin:bottom right}" +
    ".tmcsc-box[hidden]{display:none}.tmcsc-box.in{animation:tmcscIn .28s cubic-bezier(.2,.8,.2,1)}" +
    "@keyframes tmcscIn{from{opacity:0;transform:translateY(16px) scale(.95)}to{opacity:1;transform:none}}" +
    ".tmcsc-box iframe{display:block;width:100%;height:100%;border:0;background:#f5f5f7}" +
    ".tmcsc-load{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:#f5f5f7;color:#1B2A3A;font:600 16px/1.4 'Source Sans 3',-apple-system,'Segoe UI',sans-serif;text-align:center;padding:24px}" +
    ".tmcsc-load[hidden]{display:none}.tmcsc-load a{color:#1f7f80}" +
    ".tmcsc-load button{position:absolute;top:8px;right:12px;width:38px;height:38px;border-radius:50%;border:0;background:#3CC0C1;color:#1B2A3A;font-size:17px;font-weight:700;cursor:pointer}" +
    ".tmcsc-box.full{inset:0 0 auto 0;right:0;bottom:auto;width:100%;height:100%;border:0;border-radius:0;z-index:2147483000}" +
    "@media (prefers-reduced-motion:reduce){.tmcsc-btn,.tmcsc-hint{transition:none}.tmcsc-btn.glow,.tmcsc-box.in{animation:none}}" +
    "@media print{.tmcsc{display:none!important}}";

  var btn, box, frame, load, hint, isOpen = false, ready = false, slow = 0, footSeen = false, calcChat = false, askSeen = false, scrollY0 = 0, bodyStyle = "", isFull = false, waiting = false, picked = "";

  function el(tag, cls, html) { var e = document.createElement(tag); e.className = cls; if (html) e.innerHTML = html; return e; }
  function away() {
    var hide = isOpen || footSeen || calcChat || askSeen || document.documentElement.classList.contains("tmc-chat-full");
    btn.classList.toggle("away", hide); if (hide) endHint(); else if (waiting) { waiting = false; setTimeout(hello, 600); }
  }

  // Phones: the chat covers the screen and follows the keyboard; the page behind it holds still and comes back to the same spot
  function fit() {
    if (!isOpen || !isFull) return;
    var v = window.visualViewport;
    box.style.top = (v ? v.offsetTop : 0) + "px"; box.style.height = (v ? v.height : window.innerHeight) + "px";
  }
  function pin(yes) {
    var b = document.body;
    if (yes && !isFull) {
      isFull = true; scrollY0 = window.pageYOffset || 0; bodyStyle = b.getAttribute("style") || "";
      b.style.position = "fixed"; b.style.top = -scrollY0 + "px"; b.style.left = "0"; b.style.right = "0"; b.style.width = "100%"; b.style.overflow = "hidden";
      box.classList.add("full"); box.setAttribute("aria-modal", "true");
    } else if (!yes && isFull) {
      isFull = false; if (bodyStyle) b.setAttribute("style", bodyStyle); else b.removeAttribute("style");
      box.classList.remove("full"); box.removeAttribute("aria-modal"); box.style.top = box.style.height = "";
      var h = document.documentElement, sb = h.style.scrollBehavior; h.style.scrollBehavior = "auto"; window.scrollTo(0, scrollY0); h.style.scrollBehavior = sb;
    }
  }
  function open() {
    if (isOpen) return;
    if (!box) {
      box = el("div", "tmcsc tmcsc-box"); box.hidden = true; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Chat with That Mortgage Couple\u2019s AI assistant");
      frame = document.createElement("iframe"); frame.title = "Chat with That Mortgage Couple"; frame.setAttribute("allow", "clipboard-write");
      frame.src = base + "/chat.html?embed=1&find=1&at=" + at + (on ? "&on=" + on : "") + "&pg=" + encodeURIComponent(path);
      load = el("div", "tmcsc-load", '<button type="button" aria-label="Close chat">\u2715</button><span role="status">Opening the chat\u2026</span>');
      load.querySelector("button").addEventListener("click", close);
      box.appendChild(frame); box.appendChild(load); document.body.appendChild(box);
      slow = setTimeout(function () { if (!ready) load.querySelector("span").innerHTML = 'The chat is taking a while. You can also call or text Stephanie at <a href="tel:+13039316776">(303) 931-6776</a>.'; }, 9000);
    }
    isOpen = true; box.hidden = false; btn.setAttribute("aria-expanded", "true");
    if (small()) { pin(true); fit(); }
    if (!calm) { box.classList.add("in"); setTimeout(function () { box.classList.remove("in"); }, 400); }
    away(); focusIn();
  }
  function focusIn() { if (!isOpen) return; try { if (ready) { if (picked) { frame.contentWindow.postMessage({ tmcFind: "pick", text: picked }, base); picked = ""; } frame.focus(); frame.contentWindow.postMessage({ tmcFind: "focus" }, base); } else load.querySelector("button").focus({ preventScroll: true }); } catch (e) {} }
  function close() {
    if (!isOpen) return;
    isOpen = false; box.hidden = true; pin(false); btn.setAttribute("aria-expanded", "false"); btn.classList.add("tuck"); away();
    try { btn.focus({ preventScroll: true }); } catch (e) {}
  }
  function endHint() { if (!hint) return; var h = hint; hint = null; btn.classList.remove("glow"); btn.classList.add("tuck"); h.classList.remove("on"); setTimeout(function () { h.remove(); }, calm ? 0 : 400); }
  /* The calculator list, the first time someone comes (David 2027-01-01: "open a little bit if they're on the Calculator page
     at least the first time"): a small piece of the chat opens by itself, with the first choices to tap. It closes back
     down to the button by itself after 10 seconds (David, same day), or when they close it or scroll well past it. The clock
     waits while the mouse or keyboard is on it or the tab is in the background. Tapping it opens the chat, which stays. It covers only the corner, never takes the cursor, and comes once per visitor. */
  function peek() {
    hint = el("div", "tmcsc tmcsc-hint peek", '<button type="button" class="x" aria-label="Close">\u00d7</button><p><b>Not sure which calculator to use?</b><br>Tell me what you\u2019re trying to do and I\u2019ll pull it up.</p>' +
      '<div class="c">' + ["I'm buying", "I own a home", "I'm investing", "I have a question"].map(function (t) { return '<button type="button">' + t + "</button>"; }).join("") + '</div><button type="button" class="w">Type what you\u2019re trying to do\u2026</button>');
    hint.setAttribute("role", "region"); hint.setAttribute("aria-label", "Help choosing a calculator");
    hint.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      if (!b.classList.contains("x")) { picked = b.parentNode.className === "c" ? b.textContent : ""; open(); }
      endHint();
    });
    var from = window.pageYOffset, h = hint;
    window.addEventListener("scroll", function gone() { if (hint !== h) return window.removeEventListener("scroll", gone); if (Math.abs(window.pageYOffset - from) > window.innerHeight * 0.8) endHint(); }, { passive: true });
    document.body.appendChild(hint); void hint.offsetWidth; hint.classList.add("on");
    var over = false;
    h.addEventListener("pointerenter", function (e) { over = e.pointerType === "mouse"; }); h.addEventListener("pointerleave", function () { over = false; });
    var left = 10000, tick = setInterval(function () {
      if (hint !== h) { clearInterval(tick); return; }
      if (document.hidden) return;
      if (h.matches(":focus-within") || over) { left = Math.max(left, 3000); return; }
      if ((left -= 250) <= 0) endHint();
    }, 250);
  }
  // On other pages: a short hello once a visit; never on a single calculator
  function hello() {
    var key = "tmcScHello";
    if (askSeen) { waiting = true; return; } // the home page: say hello once the Ask box is out of view
    if (at === "list" && !isOpen && !btn.classList.contains("away")) {
      var seen = null; try { seen = localStorage.getItem("tmcScPeek"); localStorage.setItem("tmcScPeek", "1"); } catch (e) { seen = ss.get("tmcScPeek"); ss.set("tmcScPeek", "1"); }
      if (!seen || (me && me.hasAttribute("data-always-peek"))) { peek(); return; } // data-always-peek: the preview page
      btn.classList.add("tuck"); return;
    }
    if (at === "calc" || ss.get(key) || isOpen || btn.classList.contains("away")) { btn.classList.add("tuck"); return; }
    ss.set(key, "1");
    hint = el("div", "tmcsc tmcsc-hint", '<button type="button" class="t">' + HINT + '</button><button type="button" class="x" aria-label="Dismiss">\u00d7</button>');
    hint.querySelector(".t").addEventListener("click", function () { endHint(); open(); });
    hint.querySelector(".x").addEventListener("click", endHint);
    document.body.appendChild(hint); void hint.offsetWidth; hint.classList.add("on"); btn.classList.add("glow");
    setTimeout(endHint, 10000);
  }

  function start() {
    if (document.body.hasAttribute("data-no-site-chat")) return;
    var css = document.createElement("style"); css.textContent = CSS; document.head.appendChild(css);
    btn = el("button", "tmcsc tmcsc-btn", '<i aria-hidden="true">\u2726</i><span class="l">' + LABEL + '</span><span class="s">Ask</span>');
    btn.type = "button"; btn.setAttribute("aria-label", at === "list" ? "Help me find the right calculator" : "Ask us a question or find a calculator"); btn.setAttribute("aria-haspopup", "dialog"); btn.setAttribute("aria-expanded", "false");
    btn.addEventListener("click", open); document.body.appendChild(btn);
    // The footer holds the license and Equal Housing lines: the button steps aside once the footer reaches it
    var foot = document.querySelector("footer.site-footer") || document.querySelector("body > footer") || document.querySelector("footer");
    if (foot && "IntersectionObserver" in window) new IntersectionObserver(function (es) { footSeen = es[es.length - 1].isIntersecting; away(); }, { rootMargin: "0px 0px -72px 0px" }).observe(foot);
    // The home page has its own Ask box: the button waits until they've scrolled past it
    var ask = document.getElementById("askbox");
    if (ask && "IntersectionObserver" in window) {
      askSeen = true; btn.classList.add("away");
      new IntersectionObserver(function (es) { var r = es[es.length - 1]; askSeen = r.isIntersecting || r.boundingClientRect.top > 0; away(); }).observe(ask);
    }
    setTimeout(hello, 1800);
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
  if (window.visualViewport) { visualViewport.addEventListener("resize", fit); visualViewport.addEventListener("scroll", fit); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
