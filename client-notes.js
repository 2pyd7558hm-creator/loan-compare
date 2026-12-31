/* Staff notes on a client (David 2026-12-31): the "Notes" drop-down in the client's file, beside Client views.
   Dated, with who wrote each one, newest first; they save by themselves. Staff only: kept in their own table
   (supabase/043_client_notes.sql), never in the file a client link loads, and never sent to the AI. */
(function () {
  const $ = (id) => document.getElementById(id), box = $("notesBox");
  if (!box) return;
  const COLS = "id, comparison_id, body, author, created_at, edited_by, edited_at";
  const esc = (x) => String(x ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  const who = (e) => { const n = String(e || "").split("@")[0].toLowerCase(); return { dcramm: "David", scramm: "Stephanie" }[n] || n.replace(/^[a-z]/, (c) => c.toUpperCase()) || "Staff"; };
  const when = (t) => { const d = new Date(t); return d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) }) + ", " + d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }); };
  // One note being written or changed. `saved` is what the database has; `text` is what's in the box.
  const blank = () => ({ row: null, cid, text: "", saved: "", chain: Promise.resolve(true), timer: 0 });
  let cid = null, list = [], failed = false, loaded = false, draft = blank(), edit = null, asking = null;

  const dirty = (n) => !!n && !!n.text.trim() && n.text.trim() !== n.saved;
  function status(t, bad) { const s = $("cnStatus"); s.textContent = t || ""; s.classList.toggle("err", !!bad); }

  // Saves of one note run one after another, so a slow first save can't turn into two notes
  function push(n) {
    clearTimeout(n.timer);
    n.chain = n.chain.then(async () => {
      if (!dirty(n)) return true;
      const body = n.text.trim(), mine = () => n.cid === cid;
      if (mine()) status("Saving…");
      let r;
      try {
        r = n.row ? await sb.from("client_notes").update({ body }).eq("id", n.row.id).select(COLS).single()
          : await sb.from("client_notes").insert({ comparison_id: n.cid, body }).select(COLS).single();
      } catch (e) { r = { error: e }; }
      if (r.error) { if (mine()) status("Not saved: " + (r.error.message || "check your connection"), true); return false; }
      n.row = r.data; n.saved = body;
      if (mine()) { const i = list.findIndex((x) => x.id === r.data.id); if (i >= 0) list[i] = r.data; else list.unshift(r.data); status("Saved"); heads(); }
      return true;
    });
    return n.chain;
  }
  function typed(n, el) { n.text = el.value; fit(el); clearTimeout(n.timer); if (dirty(n)) { status(""); n.timer = setTimeout(() => push(n), 1200); } $("cnAdd").disabled = !draft.text.trim(); }
  function fit(el) { el.style.height = "auto"; el.style.height = Math.min(320, el.scrollHeight + 4) + "px"; }

  function heads() {
    const k = list.length;
    $("cnCount").textContent = failed ? "couldn't load" : !cid ? "" : k ? `${k} note${k > 1 ? "s" : ""}, last ${when(list[0].created_at)}` : "none yet";
    $("waNoteN").textContent = k ? ` (${k})` : "";
  }
  function draw() {
    heads();
    $("cnNew").disabled = !cid || failed; $("cnAdd").disabled = !draft.text.trim();
    $("cnNew").placeholder = cid ? "Add a note, e.g. called back, wants to look again in March" : "Add the client's name above first";
    const ul = $("cnList"); ul.innerHTML = failed ? '<li class="cn-none">The notes couldn\'t load. <button type="button" class="btn link" data-cn="retry">Try again</button></li>' : "";
    // The note still being typed stays in its box on top until "Add note"
    for (const n of list) {
      if (draft.row && draft.row.id === n.id) continue;
      const li = document.createElement("li"); li.dataset.id = n.id;
      const by = `<b>${esc(who(n.author))}</b> · ${esc(when(n.created_at))}` + (n.edited_at && Date.parse(n.edited_at) - Date.parse(n.created_at) > 6e5 ? ` · edited ${esc(when(n.edited_at))}${n.edited_by !== n.author ? " by " + esc(who(n.edited_by)) : ""}` : "");
      if (edit && edit.row.id === n.id) li.innerHTML = `<div class="cn-by">${by}</div><textarea maxlength="5000" aria-label="Edit this note"></textarea><div class="cn-acts"><button type="button" class="btn" data-cn="done">Done</button></div>`;
      else li.innerHTML = `<div class="cn-by">${by}</div><div class="cn-txt">${esc(n.body)}</div><div class="cn-acts">${asking === n.id ? '<span>Remove this note for good?</span> <button type="button" class="btn link cn-del" data-cn="yes">Yes, remove</button><button type="button" class="btn link" data-cn="no">Keep it</button>' : '<button type="button" class="btn link" data-cn="edit">Edit</button><button type="button" class="btn link" data-cn="ask">Remove</button>'}</div>`;
      ul.appendChild(li);
      const t = li.querySelector("textarea"); if (t) { t.value = edit.text; t.addEventListener("input", () => typed(edit, t)); fit(t); }
    }
  }
  async function load() {
    const id = cid; if (!id) return;
    let r; try { r = await sb.from("client_notes").select(COLS).eq("comparison_id", id).order("created_at", { ascending: false }).limit(300); } catch (e) { r = { error: e }; }
    if (id !== cid) return;
    if (r.error) { if (!loaded) { failed = true; draw(); } return; }
    // Someone may be typing by now: leave their boxes alone
    failed = false; loaded = true; list = r.data || []; if (edit || asking) heads(); else draw();
  }

  // workspace.html calls this whenever it fills in a client's file (also after a save, when nothing here should move)
  window.tmcNotesFill = function (r) {
    const id = r ? r.id : null;
    if (id === cid && id) return;
    push(draft); if (edit) push(edit);
    cid = id; list = []; failed = loaded = false; edit = asking = null; draft = blank();
    $("cnNew").value = ""; $("cnNew").style.height = ""; box.open = false; status(""); draw(); load();
  };
  // Before switching clients or leaving: true when everything typed is saved
  window.tmcNotesFlush = async function () { const a = await push(draft), b = edit ? await push(edit) : true; return a && b; };
  window.tmcNotesOpen = function () { box.open = true; const el = $("cnNew"); if (!el.disabled) el.focus({ preventScroll: true }); box.scrollIntoView({ block: "nearest" }); };

  $("cnNew").addEventListener("input", () => typed(draft, $("cnNew")));
  $("cnAdd").addEventListener("click", async () => {
    const n = draft; $("cnAdd").disabled = true;
    if (!(await push(n))) { $("cnAdd").disabled = false; return; }
    if (n !== draft || dirty(n)) { draw(); return; }
    draft = blank(); $("cnNew").value = ""; $("cnNew").style.height = ""; draw(); $("cnNew").focus({ preventScroll: true });
  });
  $("cnList").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-cn]"); if (!b) return;
    const act = b.dataset.cn, li = b.closest("[data-id]"), n = li && list.find((x) => x.id === li.dataset.id);
    if (act === "retry") { failed = false; draw(); load(); return; }
    if (!n) return;
    if (act === "edit") {
      if (edit && !(await push(edit))) return;
      asking = null; edit = { ...blank(), row: n, text: n.body, saved: n.body }; draw();
      const t = $("cnList").querySelector("textarea"); if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); }
    } else if (act === "done") { if (edit && await push(edit)) { edit = null; draw(); } }
    else if (act === "ask" || act === "no") { asking = act === "ask" ? n.id : null; draw(); }
    else if (act === "yes") {
      const r = await sb.from("client_notes").delete().eq("id", n.id); asking = null;
      if (r.error) { draw(); status("Not removed: " + r.error.message, true); return; }
      list = list.filter((x) => x.id !== n.id); draw(); status("Removed");
    }
  });
  addEventListener("focus", () => { if (cid && !edit && !asking && document.body.classList.contains("staff")) load(); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") { push(draft); if (edit) push(edit); } });
  addEventListener("beforeunload", (e) => { if (dirty(draft) || dirty(edit)) { push(draft); if (edit) push(edit); e.preventDefault(); } });
  draw();
})();
