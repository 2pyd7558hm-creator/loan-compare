/* A calculator opened from a partner agent's page (partner.html, David 2026-12-22): workspace.html?tool=<k>&partner=<slug>.
 * Shows a slim "From <agent>'s page" bar with a way back, and adds "Let <first> know too" to the "Talk this over with
 * Stephanie" form. The form's request then names the agent (workspace.html sends partner + partner_tell; draft-reader
 * notes it in Stephanie's email and emails the agent only when the box is ticked). Public calculators only. */
(function () {
  const q = new URLSearchParams(location.search), slug = (q.get("partner") || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40);
  if (!slug || !q.get("tool") || q.get("c")) return;
  const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  window.tmcPartner = { slug, name: "", first: "" };
  const css = document.createElement("style");
  css.textContent = `
  .pt-bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; justify-content: space-between; max-width: 1240px; margin: 10px auto 0; padding: 8px 14px;
    background: #fff; border: 1px solid #E6DED1; border-radius: 14px; font-size: 14px; color: #55606A }
  .pt-bar b { color: #1B2A3A } .pt-bar a { color: #1f7f80; font-weight: 700; text-decoration: none; white-space: nowrap }
  .pt-who { display: flex; align-items: center; gap: 8px; min-width: 0 }
  .pt-av { width: 30px; height: 30px; border-radius: 50%; border: 2px solid #3CC0C1; overflow: hidden; flex: none; background: #C9D3DC; display: grid; place-items: center; font: 600 12px Lora, Georgia, serif; color: #1B2A3A }
  .pt-av img { width: 100%; height: 100%; object-fit: cover }
  #talk .pt-tell { display: flex; gap: 8px; align-items: flex-start; font-size: 14.5px; margin: 10px 0 2px; color: #1B2A3A }
  #talk .pt-tell input { width: 20px; height: 20px; min-height: 0; flex: none; margin: 3px 0 0; padding: 0; accent-color: #1f7f80 }
  #talk .pt-tell small { display: block; color: #55606A; font-size: 13px }
  @media print { .pt-bar { display: none } }`;
  document.head.appendChild(css);
  function paint(a) {
    if (!a || !a.name) return;
    const first = String(a.name).split(/\s+/)[0];
    Object.assign(window.tmcPartner, { name: a.name, first });
    if (!document.querySelector(".pt-bar")) {
      const bar = document.createElement("div"); bar.className = "pt-bar";
      const face = a.photo && /^data:image\/(jpeg|png|webp);base64,/.test(a.photo) ? `<img src="${esc(a.photo)}" alt="">` : esc(first[0] || "?");
      bar.innerHTML = `<span class="pt-who"><span class="pt-av">${face}</span><span>From <b>${esc(a.name)}</b>'s page</span></span><a href="/a/${esc(slug)}">‹ All tools</a>`;
      const at = document.querySelector(".intro") || document.querySelector("main");
      if (at) at.parentNode.insertBefore(bar, at);
    }
    const form = document.getElementById("talk"), consent = form && form.querySelector(".consent");
    if (consent && !document.getElementById("tPartner")) {
      const l = document.createElement("label"); l.className = "pt-tell";
      l.innerHTML = `<input type="checkbox" id="tPartner"><span>Let ${esc(first)} know too<small>${esc(first)} gets your first name and which tool you used, so you're both on the same page. Nothing about your numbers.</small></span>`;
      consent.parentNode.insertBefore(l, consent);
    }
  }
  // Show this visit's saved card at once, then always ask for the latest (photo or details may have changed, or the page
  // may have been turned off). Never counts a visit (the agent's page did that).
  const KEYC = "tmc_partner_card:" + slug;
  let cached = null; try { cached = sessionStorage.getItem(KEYC); } catch (e) { cached = null; }
  const when = (fn) => { document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", fn) : fn(); };
  const clear = () => { document.querySelectorAll(".pt-bar, .pt-tell").forEach((el) => el.remove()); };
  if (cached) { try { const c = JSON.parse(cached); when(() => paint(c)); } catch (e) { cached = null; } }
  fetch("https://qrtyewmkarwtphcoqlko.supabase.co/rest/v1/rpc/partner_page", { method: "POST",
    headers: { "Content-Type": "application/json", apikey: "sb_publishable_8lBhstmey8uIbNnJelcbqQ_H8WpOHKT", Authorization: "Bearer sb_publishable_8lBhstmey8uIbNnJelcbqQ_H8WpOHKT" },
    body: JSON.stringify({ p_slug: slug, p_count: false }) })
    .then((r) => { if (!r.ok) throw new Error("http " + r.status); return r.json(); }).then((a) => {
      if (!a || !a.name) { try { sessionStorage.removeItem(KEYC); } catch (e) {} window.tmcPartner = null; when(clear); return; }
      const fresh = JSON.stringify(a);
      try { sessionStorage.setItem(KEYC, fresh); } catch (e) { /* private mode */ }
      if (fresh === cached) return;
      when(() => { const tick = document.getElementById("tPartner"), was = tick && tick.checked; clear(); paint(a); const t2 = document.getElementById("tPartner"); if (t2 && was) t2.checked = true; });
    }).catch(() => { if (!cached) window.tmcPartner = null; });
})();
