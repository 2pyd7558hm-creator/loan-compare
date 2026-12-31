/* Commas in dollar boxes (David 2026-12-30: "600000 would be 600,000, it's easier to see if you did it right").
   Every $ number box, and every box marked data-money, shows commas while someone types.
   A browser's number box can't show a comma, so a $ number box becomes a text box on screen. The rest of the code doesn't need
   to know: box.value still reads and takes a plain number (600000) and box.type still says "number".
   Boxes that take dollars OR a percent ("3%", "$8,000", "60k") stay as typed; only a plain dollar amount gets commas. */
(function moneyBoxes() {
  if (typeof HTMLInputElement === "undefined" || typeof MutationObserver === "undefined") return;
  const V = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value"), done = new WeakSet(), nums = new WeakSet();
  const shown = (t) => V.get.call(t), put = (t, v) => V.set.call(t, v);
  const plain = (s) => String(s).replace(/(\d),(?=\d|$|\.)/g, "$1");
  const commas = (s) => { const m = /^(\s*-?\$?\s*)(\d+)(\.\d*)?(\s*)$/.exec(s = plain(s)); return m ? m[1] + m[2].replace(/\B(?=(\d{3})+$)/g, ",") + (m[3] || "") + m[4] : s; };
  // What a number box would hold: digits and one decimal point
  const digits = (s) => { const [a, ...b] = s.replace(/[^\d.]/g, "").split("."); return b.length ? a + "." + b.join("") : a; };
  const isMoney = (t) => {
    if (t.hasAttribute("data-money")) return true;
    if (t.getAttribute("type") !== "number") return false;
    const af = t.closest(".affix.pre"), sp = af && af.querySelector("span"); return !!sp && sp.textContent.trim() === "$";
  };
  function setUp(t) {
    if (done.has(t) || !isMoney(t)) return; done.add(t);
    const was = shown(t), here = document.activeElement === t;
    if (t.getAttribute("type") === "number") {
      nums.add(t); t.setAttribute("type", "text"); t.setAttribute("inputmode", "decimal"); t.setAttribute("autocomplete", "off");
      Object.defineProperty(t, "type", { configurable: true, get: () => "number" });
    }
    t.classList.add("money");
    Object.defineProperty(t, "value", { configurable: true,
      get() { const s = plain(shown(t)); return nums.has(t) ? (/\d/.test(s) ? s.replace(/\.$/, "") : "") : s; },
      set(v) { put(t, commas(v == null ? "" : v)); } });
    put(t, commas(was)); if (here) t.select();
  }
  const scan = (n) => { if (n.nodeType !== 1) return; if (n.tagName === "INPUT") setUp(n); else n.querySelectorAll("input").forEach(setUp); };
  new MutationObserver((recs) => recs.forEach((r) => r.addedNodes.forEach(scan))).observe(document.documentElement, { childList: true, subtree: true });
  scan(document.documentElement);

  // While typing: put the commas in and keep the cursor after the same digit
  const typed = new WeakSet();
  addEventListener("input", (e) => {
    const t = e.target; if (!done.has(t)) return; if (e.isTrusted) typed.add(t);
    if (e.isComposing) return;
    const s = shown(t), out = commas(nums.has(t) ? digits(s) : s); if (out === s) return;
    const at = t.selectionStart, keep = (x) => x.replace(nums.has(t) ? /[^\d.]/g : /,/g, "").length; let left = at == null ? 0 : keep(s.slice(0, at)), i = 0;
    while (i < out.length && left > 0) { if (keep(out[i])) left--; i++; }
    put(t, out); if (document.activeElement === t && at != null) t.setSelectionRange(i, i);
  }, true);
  // Backspace or Delete right at a comma takes the digit beyond it
  addEventListener("keydown", (e) => {
    const t = e.target; if (!done.has(t)) return;
    const at = t.selectionStart, s = shown(t);
    if (at === t.selectionEnd && e.key === "Backspace" && s[at - 1] === ",") t.setSelectionRange(at - 1, at - 1);
    else if (at === t.selectionEnd && e.key === "Delete" && s[at] === ",") t.setSelectionRange(at + 1, at + 1);
    else if (e.key === "Enter") settle(t);
    else if (nums.has(t) && !t.readOnly && !t.disabled && (e.key === "ArrowUp" || e.key === "ArrowDown") && !e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
      e.preventDefault(); const by = +t.getAttribute("step") || 1, lo = t.getAttribute("min"), v = (+t.value || 0) + (e.key === "ArrowUp" ? by : -by);
      t.value = Math.max(lo === null || lo === "" ? -Infinity : +lo, +v.toFixed(2)); typed.add(t); t.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }, true);
  // Some browsers skip the "change" event once a script has touched the box, so send it when they leave the box
  const settle = (t) => { if (typed.has(t)) { typed.delete(t); t.dispatchEvent(new Event("change", { bubbles: true })); } };
  addEventListener("change", (e) => { if (e.target instanceof Object) typed.delete(e.target); }, true);
  addEventListener("blur", (e) => { if (done.has(e.target)) settle(e.target); }, true);
})();
