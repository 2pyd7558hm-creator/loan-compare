/* That Mortgage Couple calculators: let an embedded calculator frame grow and shrink with its content.
   For websites whose security policy blocks inline scripts. Load it once on the page (or copy this file to the website and load it from there):
     <script src="https://compare.thatmortgagecouple.com/embed.js" defer></script>
   Then embed each calculator with an iframe whose src is on compare.thatmortgagecouple.com, for example:
     <iframe src="https://compare.thatmortgagecouple.com/workspace.html?tool=dscr&embed=1" title="Rent coverage calculator"
       style="width:100%;border:0;height:1900px" loading="lazy" allow="clipboard-write"></iframe>
   The calculator posts {tmcHeight: <px>} whenever its height changes; this sets that frame's height and answers {tmcEmbed: 2}.
   It may also post {tmcScroll: <px>} to show a spot inside the calculator ("Change my answers", the chat, the Stephanie form):
   this page then scrolls to that spot, just below any sticky header (David 2026-12-11). The only other thing sent is a campaign
   tag from this page's address (?from=<letters, numbers, dashes>), so a calculator lead says which email it came from (2026-12-23). */
(function () {
  var FROM = "https://compare.thatmortgagecouple.com";
  var fromTag = ((/[?&]from=([^&#]*)/.exec(location.search) || [])[1] || "");
  try { fromTag = decodeURIComponent(fromTag); } catch (er) {}
  fromTag = fromTag.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 30);
  function frameOf(win) {
    var frames = document.getElementsByTagName("iframe");
    for (var i = 0; i < frames.length; i++) if (frames[i].contentWindow === win) return frames[i];
    return null;
  }
  // How much of the top of the screen a fixed or sticky header covers, so a scroll stops just below it
  function headerBottom() {
    var bottom = 0, w = window.innerWidth || document.documentElement.clientWidth, xs = [w * 0.2, w * 0.5, w * 0.8];
    for (var j = 0; j < xs.length; j++) {
      var el = document.elementFromPoint ? document.elementFromPoint(xs[j], 2) : null;
      for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
        var pos = getComputedStyle(el).position;
        if (pos === "fixed" || pos === "sticky") {
          var r = el.getBoundingClientRect();
          if (r.top <= 2 && r.bottom < window.innerHeight / 2) bottom = Math.max(bottom, r.bottom);
          break;
        }
      }
    }
    // A sticky header that hasn't reached the top yet (the page is still scrolled up, a bar sits above it) will cover
    // the top once the page scrolls: count it at its sticky "top" plus its height (David 2026-12-12)
    var all = document.body ? document.body.getElementsByTagName("*") : [];
    for (var k = 0; k < all.length; k++) {
      var cs = getComputedStyle(all[k]);
      if (cs.position !== "sticky" && cs.position !== "fixed") continue;
      var rr = all[k].getBoundingClientRect(), t = parseFloat(cs.top);
      if (isNaN(t) || t > 40 || rr.width < w * 0.5 || rr.height <= 0 || rr.height > window.innerHeight / 3 || cs.visibility === "hidden" || cs.display === "none") continue;
      if (cs.position === "fixed" && rr.top > 40) continue;
      bottom = Math.max(bottom, t + rr.height);
    }
    return bottom;
  }
  window.addEventListener("message", function (e) {
    if (e.origin !== FROM || !e.data) return;
    var f = frameOf(e.source); if (!f) return;
    if (typeof e.data.tmcHeight === "number") {
      var h = Math.max(300, Math.min(20000, Math.round(e.data.tmcHeight)));
      f.style.height = h + "px";
      // Tell the calculator this page can scroll to a spot inside it
      // ...and pass on a campaign tag from this page's address (?from=went-elsewhere-d0), so a lead says which email it came from
      try { e.source.postMessage({ tmcEmbed: 2, from: fromTag }, FROM); } catch (er) {}
    }
    // The calculator asks to show a spot inside it (pixels from the top of the calculator)
    if (typeof e.data.tmcScroll === "number" && isFinite(e.data.tmcScroll)) {
      var top = f.getBoundingClientRect().top + (window.pageYOffset || document.documentElement.scrollTop) + Math.max(0, e.data.tmcScroll) - headerBottom() - 8;
      try { window.scrollTo({ top: Math.max(0, top), behavior: e.data.smooth === false ? "auto" : "smooth" }); }
      catch (er) { window.scrollTo(0, Math.max(0, top)); }
    }
  });
})();
