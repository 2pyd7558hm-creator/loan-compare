/* That Mortgage Couple calculators: let an embedded calculator frame grow and shrink with its content.
   For websites whose security policy blocks inline scripts. Load it once on the page (or copy this file to the website and load it from there):
     <script src="https://compare.thatmortgagecouple.com/embed.js" defer></script>
   Then embed each calculator with an iframe whose src is on compare.thatmortgagecouple.com, for example:
     <iframe src="https://compare.thatmortgagecouple.com/workspace.html?tool=dscr&embed=1" title="Rent coverage calculator"
       style="width:100%;border:0;height:1900px" loading="lazy" allow="clipboard-write"></iframe>
   The calculator posts {tmcHeight: <px>} whenever its height changes; this sets that frame's height. Nothing else is read or sent. */
(function () {
  var FROM = "https://compare.thatmortgagecouple.com";
  window.addEventListener("message", function (e) {
    if (e.origin !== FROM || !e.data || typeof e.data.tmcHeight !== "number") return;
    var h = Math.max(300, Math.min(20000, Math.round(e.data.tmcHeight)));
    var frames = document.getElementsByTagName("iframe");
    for (var i = 0; i < frames.length; i++) {
      if (frames[i].contentWindow === e.source) { frames[i].style.height = h + "px"; break; }
    }
  });
})();
