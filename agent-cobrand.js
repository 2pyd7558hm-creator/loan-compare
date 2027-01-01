/* The buyer's agent on a client file (David 2026-12-21, plan https://claude.ai/artifact/NoyUCPQKDeTNNiVCWt7Xzx).
 * Staff: File details > "Buyer's agent" (name, brokerage, email, mobile, license, small photo, show on link). Saved in the
 *   client file itself (file.agent, so it's part of comparisons.data and auto-saves like everything else). Offers the agent
 *   Arive sent, and agents already used on other clients. Shows whether the buyer turned homes updates on, and what was sent.
 * Client links: "Your home team" in the navy header: Stephanie and the agent, each with Call / Text.
 * The buyer's own switch ("Keep <agent> in the loop?") lives in compare-homes.js; the emails in draft-reader (agentFlush).
 * Uses the workspace page's globals: $, sb, file, current, escH. */
(function () {
  const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const initials = (n) => String(n || "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";
  const digits = (p) => String(p || "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  const FACE = "img/stephanie-headshot.jpg"; // same headshot as the website's About section
  const photoOk = (a) => !!(a && a.photo && /^data:image\/(jpeg|png|webp);base64,/.test(a.photo));
  const fileOk = () => typeof file !== "undefined" && file;
  // The agent the client link may show (staff can hide them with "Show on the client link")
  window.tmcAgent = function () {
    const a = fileOk() && file.agent;
    return a && a.name && a.show !== false ? a : null;
  };

  const css = document.createElement("style");
  css.textContent = `
  .ag-box { border: 1px solid var(--line, #E6DED1); border-radius: 14px; padding: 12px 14px; background: #fff; display: grid; gap: 10px }
  .ag-h { display: grid; gap: 2px; font-size: 15px; font-weight: 700; color: var(--navy, #1B2A3A) }
  .ag-h span { font-size: 12.5px; font-weight: 500; color: var(--muted, #55606A) }
  .ag-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px }
  .ag-grid label { display: grid; gap: 4px; font-size: 12.5px; font-weight: 600; color: var(--muted, #55606A) }
  .ag-top { display: flex; gap: 12px; align-items: center }
  .ag-av { width: 56px; height: 56px; border-radius: 50%; flex: none; display: grid; place-items: center; background: #C9D3DC; color: #1B2A3A; font: 600 19px var(--font-display, Lora, Georgia, serif);
    border: 2px solid #3CC0C1; overflow: hidden; cursor: pointer; padding: 0 }
  .ag-av img { width: 100%; height: 100%; object-fit: cover }
  .ag-top p { margin: 0; font-size: 13px; color: var(--muted, #55606A); line-height: 1.35 }
  .ag-top .btn { font-size: 13px; padding: 4px 10px }
  .ag-sug { font-size: 13.5px; background: #E6F7F7; border-radius: 10px; padding: 8px 10px; display: flex; gap: 8px; align-items: center; justify-content: space-between; flex-wrap: wrap }
  .ag-show { display: flex !important; grid-auto-flow: column; align-items: center; gap: 8px; font-size: 13.5px !important; color: var(--navy, #1B2A3A) !important }
  .ag-show input { width: auto }
  .ag-upd { font-size: 13px; color: var(--muted, #55606A); border-top: 1px solid var(--line, #E6DED1); padding-top: 8px; display: grid; gap: 3px }
  .ag-upd b { color: var(--navy, #1B2A3A) } .ag-upd .on { color: #1f7f80 }
  .ag-upd div { display: flex; justify-content: space-between; gap: 10px } .ag-upd div span:last-child { white-space: nowrap }
  /* Client links: Your home team, in the navy header */
  .intro-team { display: flow-root; position: relative; z-index: 1; margin: 14px 0 0; max-width: 560px; border: 1px solid rgba(60,192,193,.4); border-radius: 16px; padding: 12px 14px; background: rgba(255,255,255,.05) }
  .intro-team .it-k { font-size: 11px; letter-spacing: .12em; font-weight: 700; color: #3CC0C1; margin-bottom: 8px }
  .intro-team .it-pp { display: grid; grid-template-columns: 1fr 1fr; gap: 12px } .intro-team.solo .it-pp { grid-template-columns: 1fr }
  .it-p { display: grid; grid-template-columns: 46px 1fr; grid-template-areas: "av who" "av ct"; column-gap: 10px; row-gap: 6px; align-items: center; min-width: 0 }
  .it-av { grid-area: av; width: 46px; height: 46px; border-radius: 50%; display: grid; place-items: center; font: 600 16px var(--font-display, Lora, Georgia, serif); border: 2px solid #3CC0C1; overflow: hidden; align-self: start }
  .it-av.s { background: #E6F7F7; color: #1f7f80 } .it-av.a { background: #C9D3DC; color: #1B2A3A } .it-av img { width: 100%; height: 100%; object-fit: cover }
  .it-who { grid-area: who; min-width: 0; line-height: 1.25 } .it-who b { display: block; font-size: 15px; color: #fff } .it-who small { display: block; font-size: 12.5px; color: #C9D3DC }
  .it-who i { display: block; font-style: normal; font-size: 11px; color: #9fb0bf }
  .it-ct { grid-area: ct; display: flex; gap: 6px }
  .it-ct a { border: 1.5px solid rgba(255,255,255,.35); color: #fff; border-radius: 99px; padding: 3px 11px; font-size: 13px; font-weight: 600; text-decoration: none }
  .it-ct a:hover { border-color: #3CC0C1 }
  .it-who .it-n { color: #fff; font-weight: 600; font-size: 14px }
  @media (max-width: 640px) { .intro-team .it-pp { grid-template-columns: 1fr } }
  @media print { .intro-team { border-color: #ccc } .intro-team .it-who b { color: #1d1d1f } .it-ct { display: none } }
  `;
  document.head.appendChild(css);

  /* ---------- Client links: Your home team ---------- */
  window.tmcAgentIntro = function () {
    const old = document.getElementById("introTeam"); if (old) old.remove();
    const a = window.tmcAgent(); // no agent on the file: Stephanie on her own
    const intro = document.querySelector(".intro"); if (!intro) return;
    const ap = a ? digits(a.phone) : "";
    const div = document.createElement("div");
    div.className = "intro-team" + (a ? "" : " solo"); div.id = "introTeam";
    div.innerHTML = `<div class="it-k">${a ? "YOUR HOME TEAM" : "HERE WHEN YOU NEED US"}</div><div class="it-pp">
      <div class="it-p"><span class="it-av s" aria-hidden="true"><img src="${FACE}" alt="" width="46" height="46"></span><span class="it-who"><b>Stephanie Cramm</b><small>Your Mortgage Broker</small><small class="it-n">(303) 931-6776</small><i>NMLS #243972</i></span>
        <span class="it-ct"><a href="tel:+13039316776" aria-label="Call Stephanie">Call</a><a href="sms:+13039316776" aria-label="Text Stephanie">Text</a></span></div>${!a ? "" : `
      <div class="it-p"><span class="it-av a" aria-hidden="true">${photoOk(a) ? `<img src="${a.photo}" alt="">` : esc(initials(a.name))}</span>
        <span class="it-who"><b>${esc(a.name)}</b><small>Your agent${a.broker ? " · " + esc(a.broker) : ""}</small>${a.license ? `<i>License #${esc(a.license)}</i>` : ""}</span>
        ${ap.length === 10 ? `<span class="it-ct"><a href="tel:+1${ap}" aria-label="Call ${esc(a.name)}">Call</a><a href="sms:+1${ap}" aria-label="Text ${esc(a.name)}">Text</a></span>` : ""}</div>`}</div>`;
    document.body.classList.add("has-team");
    // Phones: the faces up top as one line that goes to the team card (Stephanie's photo: David 2026-12-21)
    const was = intro.querySelector(".intro-with"); if (was) was.remove();
    {
      const w = document.createElement("button"); w.type = "button"; w.className = "intro-with";
      w.innerHTML = `<span class="iw-f"><img src="${FACE}" alt="">${photoOk(a) ? `<img src="${a.photo}" alt="">` : ""}</span><span>With <b>Stephanie Cramm</b>${a ? ` and <b>${esc(a.name)}</b>` : ""}</span>`;
      w.addEventListener("click", () => div.scrollIntoView({ behavior: "smooth", block: "center" }));
      intro.appendChild(w);
    }
    placeTeam(div);
  };
  // Computers: beside the client's name. Phones: just above Next steps, so the answer comes first (David 2026-12-22)
  const phone = matchMedia("(max-width: 760px)");
  function placeTeam(div) {
    const meta = document.getElementById("introMeta"), next = document.getElementById("nextSteps"); if (!div) return;
    if (phone.matches && next && document.body.classList.contains("readonly")) {
      next.before(div);
    } else if (meta) meta.after(div); else document.querySelector(".intro").appendChild(div);
  }
  phone.addEventListener("change", () => placeTeam(document.getElementById("introTeam")));

  // The client link may have drawn before this file arrived
  if (document.body.classList.contains("readonly") && fileOk()) window.tmcAgentIntro();

  /* ---------- Staff: File details > Buyer's agent ---------- */
  const pane = document.querySelector("#clientPane .client-fields");
  if (!pane) return;
  const box = document.createElement("div");
  box.className = "f wide ag-box"; box.id = "agentBox";
  box.innerHTML = `<div class="ag-h">Buyer's agent <span>shown on the client link next to Stephanie · <a href="partners.html" target="_blank" rel="noopener">Give an agent their own page ›</a></span></div>
    <div class="ag-sug" id="agSug" hidden></div>
    <div class="ag-top"><button type="button" class="ag-av" id="agAv" aria-label="Add the agent's photo">?</button>
      <p><b>Photo</b> (optional): a headshot the agent sends you. <button type="button" class="btn link" id="agPhotoRm" hidden>Remove photo</button></p>
      <input type="file" id="agPhoto" accept="image/*" hidden></div>
    <div class="ag-grid">
      <label>Name<input id="agName" type="text" list="agList" autocomplete="off" placeholder="e.g. Jenna Ruiz"></label>
      <label>Brokerage<input id="agBroker" type="text" autocomplete="off" placeholder="e.g. Front Range Realty"></label>
      <label>Email<input id="agEmail" type="email" autocomplete="off" placeholder="for homes updates"></label>
      <label>Mobile<input id="agPhone" type="tel" autocomplete="off" placeholder="303-555-0142"></label>
      <label>License #<input id="agLic" type="text" autocomplete="off" placeholder="e.g. FA.100012345"></label>
    </div>
    <datalist id="agList"></datalist>
    <label class="ag-show"><input type="checkbox" id="agShow" checked> Show on the client link</label>
    <div class="ag-upd" id="agUpd"></div>`;
  const notes = document.getElementById("cNotes");
  const after = notes && notes.closest("label");
  if (after && after.parentNode === pane) after.after(box); else pane.appendChild(box);
  const F = { name: "agName", broker: "agBroker", email: "agEmail", phone: "agPhone", license: "agLic" };
  const el = (id) => document.getElementById(id);
  let photo = "", known = null;

  function paintAv() {
    const n = el("agName").value.trim();
    el("agAv").innerHTML = photo ? `<img src="${photo}" alt="">` : esc(initials(n));
    el("agPhotoRm").hidden = !photo;
  }
  // Typing writes straight into the client file; the page's auto-save keeps it
  function write() {
    if (!fileOk()) return;
    const a = {}; for (const [k, id] of Object.entries(F)) { const v = el(id).value.trim(); if (v) a[k] = v.slice(0, 120); }
    if (photo) a.photo = photo;
    if (!el("agShow").checked) a.show = false;
    if (a.name || a.email || a.broker) file.agent = a; else delete file.agent;
    paintAv(); sugPaint();
  }
  function fill() {
    const a = (fileOk() && file.agent) || {};
    for (const [k, id] of Object.entries(F)) el(id).value = a[k] || "";
    photo = a.photo || ""; el("agShow").checked = a.show !== false;
    paintAv();
  }
  // Arive's buyer's agent, offered when the file has none yet
  let ariveAg = null;
  function sugPaint() {
    const s = el("agSug"), has = fileOk() && file.agent && file.agent.name;
    if (!ariveAg || has) { s.hidden = true; return; }
    s.hidden = false;
    s.innerHTML = `<span>From Arive: <b>${esc(ariveAg.name)}</b>${ariveAg.company ? " · " + esc(ariveAg.company) : ""}</span><button type="button" class="btn" id="agUseArive">Use</button>`;
  }
  async function updates(r) {
    const u = el("agUpd"); u.innerHTML = "";
    if (!r || !r.id || typeof sb === "undefined") return;
    const id = r.id;
    const { data, error } = await sb.from("compare_homes").select("agent_on, agent_on_at, agent_log").eq("comparison_id", id).maybeSingle();
    if (error || typeof current === "undefined" || !current || current.id !== id) return;
    const first = (el("agName").value.trim().split(" ")[0]) || "the agent";
    const when = (t) => new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    const lines = [`<b>Homes updates to ${esc(first)}:</b> ${data && data.agent_on ? `<span class="on">on</span> (the buyer turned them on ${data.agent_on_at ? when(data.agent_on_at) : ""})` : "off. Only the buyer can turn them on, in Compare homes on their link."}`];
    ((data && data.agent_log) || []).slice(0, 5).forEach((x) => lines.push(`<div><span>${esc(x.what)}</span><span>${when(x.at)}</span></div>`));
    u.innerHTML = lines.join("");
  }
  // Agents already on other clients: pick one and the rest fills in
  async function loadKnown() {
    if (known || typeof sb === "undefined") return;
    known = [];
    try {
      const { data } = await sb.from("comparisons").select("agent:data->agent").not("data->agent", "is", null).order("updated_at", { ascending: false }).limit(300);
      const seen = new Set();
      (data || []).forEach((r) => { const a = r.agent; if (a && a.name && !seen.has(a.name.toLowerCase())) { seen.add(a.name.toLowerCase()); known.push(a); } });
      el("agList").innerHTML = known.map((a) => `<option value="${esc(a.name)}">${esc(a.broker || "")}</option>`).join("");
    } catch (e) { /* the list is a nicety */ }
  }
  window.tmcAgentFill = function (r) {
    fill();
    const A = r && r.arive && r.arive.buyersAgent;
    ariveAg = A && A.name ? A : null;
    sugPaint(); updates(r);
  };

  box.addEventListener("input", (e) => {
    if (e.target.id === "agName" && known) {
      const k = known.find((a) => a.name.toLowerCase() === e.target.value.trim().toLowerCase());
      if (k && !el("agEmail").value && !el("agPhone").value) { for (const [f, id] of Object.entries(F)) if (f !== "name" && k[f]) el(id).value = f === "phone" ? dashPhone(k[f]) : k[f]; if (k.photo) photo = k.photo; }
    }
    write();
  });
  box.addEventListener("change", (e) => { if (e.target.id === "agShow") write(); });
  el("agName").addEventListener("focus", loadKnown);
  box.addEventListener("click", (e) => {
    if (e.target.closest("#agAv")) { el("agPhoto").click(); return; }
    if (e.target.id === "agPhotoRm") { photo = ""; write(); return; }
    if (e.target.id === "agUseArive" && ariveAg) {
      el("agName").value = ariveAg.name || ""; el("agBroker").value = ariveAg.company || ""; el("agEmail").value = ariveAg.email || ""; el("agPhone").value = dashPhone(ariveAg.phone);
      write();
    }
  });
  // A small square photo (160 px), kept inside the client file
  el("agPhoto").addEventListener("change", (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = "";
    if (!f || !/^image\//.test(f.type)) return;
    const url = URL.createObjectURL(f), im = new Image();
    im.onload = () => {
      const s = Math.min(im.naturalWidth, im.naturalHeight), c = document.createElement("canvas"); c.width = c.height = 160;
      c.getContext("2d").drawImage(im, (im.naturalWidth - s) / 2, (im.naturalHeight - s) / 4, s, s, 0, 0, 160, 160);
      photo = c.toDataURL("image/jpeg", 0.82); URL.revokeObjectURL(url); write();
    };
    im.src = url;
  });
  if (fileOk()) fill();
})();
