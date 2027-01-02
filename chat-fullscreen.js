/* That Mortgage Couple: full-screen chat on phones (David 2026-12-09).
   For the website (thatmortgagecouple.com). Load it once on any page with our chat or calculators in a frame:
     <script src="https://compare.thatmortgagecouple.com/chat-fullscreen.js" defer></script>
   What it does: on a phone, the first tap in our chat asks this page to stretch the chat's frame over the whole screen,
   so only the chat scrolls and the page behind it holds still. The chat's X asks to put it back, and the page returns
   to exactly where the visitor was. Computers and tablets never ask, so nothing changes there.
   Without this file the chat still works on phones: it opens as its own full-screen page and its X comes back here.
   Messages it listens to (only from frames on compare.thatmortgagecouple.com): {tmcFull: "open"} and {tmcFull: "close"}.
   It answers {tmcFull: "ok"} so the chat knows this page can do it. Nothing else is read or sent.
   While the chat is full screen, the page's <html> has the class "tmc-chat-full" (handy for hiding a sticky header or a chat bubble). */
(function () {
  var FROM = "https://compare.thatmortgagecouple.com";
  var open = null, cover = null, frameStyle = "", bodyStyle = "", htmlStyle = "", y = 0;
  function ours(f) { try { return new URL(f.src, location.href).origin === FROM; } catch (e) { return false; } }
  function frameOf(win) {
    var fs = document.getElementsByTagName("iframe");
    for (var i = 0; i < fs.length; i++) if (fs[i].contentWindow === win) return fs[i];
    return null;
  }
  function sayOk(win) { try { win.postMessage({ tmcFull: "ok" }, FROM); } catch (e) {} }
  function hello() {
    var fs = document.getElementsByTagName("iframe");
    for (var i = 0; i < fs.length; i++) if (ours(fs[i]) && fs[i].contentWindow) sayOk(fs[i].contentWindow);
  }
  function set(el, k, v) { el.style.setProperty(k, v, "important"); }
  // Follow the visible part of the screen, so the phone's keyboard never covers the typing box
  function fit() {
    if (!open) return;
    var v = window.visualViewport;
    set(open, "top", (v ? v.offsetTop : 0) + "px");
    set(open, "height", (v ? v.height : window.innerHeight) + "px");
  }
  // Phones only: a computer or tablet never stretches the chat over the page
  // iPhones report the final size a moment after the keyboard has finished moving, so measure again then
  var later = []; function refit() { fit(); later.forEach(clearTimeout); later = [150, 400, 800].map(function (t) { return setTimeout(fit, t); }); }
  function phone() { try { return (window.matchMedia("(pointer: coarse)").matches || "ontouchstart" in window) && Math.min(screen.width || 9999, screen.height || 9999) < 600; } catch (e) { return false; } }
  function openFull(f, look) {
    var SHELL = look === "site" ? "#1B2A3A" : ""; // the navy chat (the Ask page): navy behind it too, so no white strips show on iPhones
    if (open || !phone()) return;
    open = f; frameStyle = f.getAttribute("style") || ""; bodyStyle = document.body.getAttribute("style") || ""; y = window.pageYOffset || 0;
    var props = { position: "fixed", left: "0", right: "auto", bottom: "auto", width: "100%", "max-width": "none", "max-height": "none", "min-height": "0",
      margin: "0", border: "0", "border-radius": "0", transform: "none", "z-index": "2147483647", background: SHELL || "#f5f5f7" };
    for (var k in props) set(f, k, props[k]);
    // Hold the page still behind the chat (the iPhone way: pin the page where it is)
    var b = document.body;
    set(b, "position", "fixed"); set(b, "top", -y + "px"); set(b, "left", "0"); set(b, "right", "0"); set(b, "width", "100%"); set(b, "overflow", "hidden");
    // iPhones can leave a strip above and below the chat where only the page's own color shows: make it ours while open
    htmlStyle = document.documentElement.getAttribute("style") || ""; set(document.documentElement, "background", SHELL || "#fff"); set(b, "background", SHELL || "#fff");
    document.documentElement.classList.add("tmc-chat-full");
    // Behind the chat: the page never shows through around the keyboard (David 2027-01-01, iPhone)
    cover = document.createElement("div"); cover.setAttribute("aria-hidden", "true");
    cover.style.cssText = "position:fixed;left:0;right:0;top:-60vh;height:220vh;margin:0;background:" + (SHELL || "#fff") + ";z-index:2147483646";
    b.appendChild(cover);
    fit();
  }
  function closeFull() {
    if (!open) return;
    var f = open; open = null; if (cover) { cover.remove(); cover = null; }
    if (frameStyle) f.setAttribute("style", frameStyle); else f.removeAttribute("style");
    if (bodyStyle) document.body.setAttribute("style", bodyStyle); else document.body.removeAttribute("style");
    if (htmlStyle) document.documentElement.setAttribute("style", htmlStyle); else document.documentElement.removeAttribute("style");
    document.documentElement.classList.remove("tmc-chat-full");
    window.scrollTo(0, y);
  }
  window.addEventListener("message", function (e) {
    if (e.origin !== FROM || !e.data || typeof e.data !== "object") return;
    if (e.data.tmcEmbedReady) { sayOk(e.source); return; }
    if (e.data.tmcFull === "open") { var f = frameOf(e.source); if (f) openFull(f, e.data.look); }
    else if (e.data.tmcFull === "close") closeFull();
  });
  if (window.visualViewport) { window.visualViewport.addEventListener("resize", refit); window.visualViewport.addEventListener("scroll", fit); }
  window.addEventListener("resize", fit);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", hello); else hello();
  window.addEventListener("load", hello);
})();
