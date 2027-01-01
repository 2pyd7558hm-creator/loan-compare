// Phone boxes show dashes as you type: 303-555-0199 (David, 2027-01-01).
// Works on every phone box on the page, now or added later. Leaves extensions and other countries' numbers as typed.
(() => {
  const BOX = "input[type=tel],input[data-f=phone]";
  const dash = (v) => {
    const s = String(v == null ? "" : v);
    if (/[^\d\s().+\-\u2010-\u2015]/.test(s) || /^\s*\+\s*([^1\s]|$)/.test(s)) return s;
    let d = s.replace(/\D/g, ""), one = "";
    if (d[0] === "1") { one = "1"; d = d.slice(1); }
    if (d.length > 10) return s;
    if (d.length === 10) one = ""; // +1 (303) 555-0199, as phones fill it in
    return [one, d.slice(0, 3), d.slice(3, 6), d.slice(6)].filter(Boolean).join("-");
  };
  const tidy = (e) => {
    const el = e.target;
    if (!el || !el.matches || !el.matches(BOX) || e.isComposing) return;
    const was = el.value, now = dash(was);
    if (now === was) return;
    const at = el.selectionStart, end = at == null || at >= was.length;
    let left = end ? 0 : was.slice(0, at).replace(/\D/g, "").length, p = 0;
    if (left && /^\D*1/.test(was) && now[0] !== "1") left--;
    el.value = now;
    if (document.activeElement !== el) return;
    if (end) p = now.length;
    else {
      while (p < now.length && left > 0) if (/\d/.test(now[p++])) left--;
      if (e.inputType === "deleteContentForward" && now[p] === "-") p++; // so Delete can step past a dash
    }
    el.setSelectionRange(p, p);
  };
  // capture: runs before the page's own handlers, so they see the tidy number
  document.addEventListener("input", tidy, true);
  document.addEventListener("change", tidy, true);
  window.dashPhone = dash;
})();
