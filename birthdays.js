// Birthdays from Arive (birthdays.html): reads an Arive report CSV in the browser, finds each borrower's and co-borrower's
// full birth date, and sends the ticked people to the surefire-birthdays function, which passes them to a Zap that
// updates the Surefire contact with the same email. The file and the birthdays are never saved anywhere.
(function () {
"use strict";

// ---------- pure helpers (also used by tests/birthdays.test.js) ----------
function parseCsv(text) {
  const rows = []; let row = [], cell = "", q = false;
  text = String(text).replace(/^﻿/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++ } else q = false }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = "" }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = "" }
    else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row) }
  return rows.filter(r => r.some(x => String(x).trim() !== ""));
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
// Returns "YYYY-MM-DD" or "". Accepts 05/26/1989, 5/26/89, 1989-05-26 (with or without a time), May 26, 1989, 26-May-1989.
function parseBirthday(raw, now) {
  now = now || new Date();
  let s = String(raw == null ? "" : raw).trim();
  if (!s) return "";
  s = s.replace(/[T\s]\d{1,2}:\d{2}(:\d{2})?(\.\d+)?\s*(am|pm|z|[+-]\d{2}:?\d{2})?$/i, "").trim();
  let y, m, d, two = false, mm;
  if ((mm = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s))) { y = +mm[1]; m = +mm[2]; d = +mm[3] }
  else if ((mm = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(s))) { m = +mm[1]; d = +mm[2]; y = +mm[3]; two = mm[3].length === 2 }
  else if ((mm = /^([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/i.exec(s))) { m = MONTHS.indexOf(mm[1].slice(0, 3).toLowerCase()) + 1; d = +mm[2]; y = +mm[3] }
  else if ((mm = /^(\d{1,2})[-\s]([a-z]{3,9})[-\s,]+(\d{2}|\d{4})$/i.exec(s))) { d = +mm[1]; m = MONTHS.indexOf(mm[2].slice(0, 3).toLowerCase()) + 1; y = +mm[3]; two = mm[3].length === 2 }
  else return "";
  if (two) y += (y > now.getFullYear() % 100 ? 1900 : 2000);
  if (!(m >= 1 && m <= 12)) return "";
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return "";
  if (y < 1900 || y > now.getFullYear() - 16) return "";
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

// Which column holds each value. Headings are matched loosely because Arive's exact report headings may differ.
const FIELDS = [
  ["loanId", "Loan ID"], ["status", "Loan status"],
  ["bFirst", "Borrower first name"], ["bLast", "Borrower last name"], ["bName", "Borrower full name"], ["bEmail", "Borrower email"], ["bBirth", "Borrower birthday"],
  ["cFirst", "Co-borrower first name"], ["cLast", "Co-borrower last name"], ["cName", "Co-borrower full name"], ["cEmail", "Co-borrower email"], ["cBirth", "Co-borrower birthday"],
];
const normH = h => String(h).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const isCo = h => /\bco ?(borrower|applicant)\b|\bcoborrower\b|\bborrower 2\b|\bsecond borrower\b/.test(h);
const isBorrowerish = h => !isCo(h) && !/\b(agent|realtor|officer|processor|lender|referral|seller|buyer s agent|title|escrow|contact)\b/.test(h);
function guessColumns(headers) {
  const H = headers.map(normH), out = {};
  const pick = (test) => { const i = H.findIndex((h, k) => test(h) && !Object.values(out).includes(k)); return i };
  const set = (k, test) => { const i = pick(test); if (i >= 0) out[k] = i };
  set("bBirth", h => isBorrowerish(h) && /birth|\bdob\b/.test(h));
  set("cBirth", h => isCo(h) && /birth|\bdob\b/.test(h));
  set("bEmail", h => isBorrowerish(h) && /e ?mail/.test(h));
  set("cEmail", h => isCo(h) && /e ?mail/.test(h));
  set("bFirst", h => isBorrowerish(h) && /first name|\bfirst\b/.test(h));
  set("bLast", h => isBorrowerish(h) && /last name|\blast\b|surname/.test(h));
  set("cFirst", h => isCo(h) && /first name|\bfirst\b/.test(h));
  set("cLast", h => isCo(h) && /last name|\blast\b|surname/.test(h));
  if (out.bFirst == null) set("bName", h => isBorrowerish(h) && /\bname\b/.test(h) && !/loan|lender|property/.test(h));
  if (out.cFirst == null) set("cName", h => isCo(h) && /\bname\b/.test(h));
  set("loanId", h => /\bloan (id|number|no|num|#)\b|\bloan\b$|arive (display )?loan|^loan id/.test(h) && !/guid|system/.test(h));
  set("status", h => /status/.test(h));
  return out;
}
function splitName(full) {
  const s = String(full || "").trim();
  if (!s) return ["", ""];
  if (s.includes(",")) { const [l, f] = s.split(",").map(x => x.trim()); return [f || "", l || ""] }
  const p = s.split(/\s+/); return [p.slice(0, -1).join(" ") || p[0], p.length > 1 ? p[p.length - 1] : ""];
}
// One entry per person (borrower and co-borrower), with a reason when they can't be sent.
function buildPeople(rows, cols, now) {
  const get = (r, k) => cols[k] == null ? "" : String(r[cols[k]] ?? "").trim();
  const people = [];
  for (const r of rows) {
    for (const role of ["b", "co"]) {
      const p = role === "b" ? "b" : "c";
      let first = get(r, p + "First"), last = get(r, p + "Last");
      if (!first && !last) [first, last] = splitName(get(r, p + "Name"));
      const email = get(r, p + "Email").toLowerCase(), rawBirth = get(r, p + "Birth");
      if (role === "co" && !first && !last && !email && !rawBirth) continue;
      const birthday = parseBirthday(rawBirth, now);
      let why = "";
      if (!email) why = "No email in the report";
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) why = "Email doesn't look right";
      else if (!rawBirth) why = "No birthday in the report";
      else if (!birthday) why = `Birthday "${rawBirth}" isn't a full date`;
      people.push({ loanId: get(r, "loanId"), status: get(r, "status"), role, firstName: first, lastName: last, email, birthday, why });
    }
  }
  // Same email twice (e.g. the same borrower on two loans): send it once; flag a conflict if the birthdays differ
  const byEmail = {};
  for (const x of people) if (!x.why) {
    const f = byEmail[x.email];
    if (!f) byEmail[x.email] = x;
    else if (f.birthday !== x.birthday) { x.why = "Same email, different birthday on another row"; f.why = f.why || x.why }
    else x.why = "Same person as another row";
  }
  return people;
}

if (typeof module !== "undefined" && module.exports) { module.exports = { parseCsv, parseBirthday, guessColumns, buildPeople, splitName }; return }

// ---------- page ----------
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const nice = iso => { if (!iso) return ""; const [y, m, d] = iso.split("-"); return new Date(Date.UTC(+y, +m - 1, +d)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) };
const SUPABASE_URL = "https://qrtyewmkarwtphcoqlko.supabase.co";
const SUPABASE_KEY = "sb_publishable_8lBhstmey8uIbNnJelcbqQ_H8WpOHKT"; // publishable key: safe in a browser
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let header = [], data = [], cols = {}, people = [], ticked = new Set(), sent = {};

function load(text, name) {
  const all = parseCsv(text);
  // Some reports put a title line above the headings: use the first line that has an email or birthday heading
  const hi = all.findIndex(r => r.some(h => /mail|birth|dob/i.test(h)));
  if (hi < 0) { $("fileMsg").textContent = "Couldn't find the headings in " + name + ". Is it the CSV export of the birthday report?"; $("fileMsg").className = "msg err"; return }
  header = all[hi]; data = all.slice(hi + 1); cols = guessColumns(header); sent = {};
  $("fileMsg").className = "msg"; $("fileMsg").textContent = `${name}: ${data.length} loan${data.length === 1 ? "" : "s"}.`;
  renderMap(); rebuild();
}
function renderMap() {
  $("mapPanel").hidden = false;
  const opts = sel => `<option value="">(none)</option>` + header.map((h, i) => `<option value="${i}"${sel === i ? " selected" : ""}>${esc(h)}</option>`).join("");
  $("map").innerHTML = FIELDS.map(([k, label]) => `<label>${esc(label)}<select data-k="${k}">${opts(cols[k])}</select></label>`).join("");
  $("map").querySelectorAll("select").forEach(s => s.onchange = () => { if (s.value === "") delete cols[s.dataset.k]; else cols[s.dataset.k] = +s.value; rebuild() });
  const missing = ["bEmail", "bBirth"].filter(k => cols[k] == null);
  if (missing.length) { $("fileMsg").className = "msg err"; $("fileMsg").textContent += " Pick the " + missing.map(k => FIELDS.find(f => f[0] === k)[1].toLowerCase()).join(" and ") + " column below." }
}
function rebuild() {
  people = buildPeople(data, cols);
  ticked = new Set(people.map((p, i) => p.why ? -1 : i).filter(i => i >= 0));
  $("all").checked = true; render();
}
function render() {
  $("rowsPanel").hidden = false;
  $("rows").innerHTML = people.map((p, i) => {
    const s = sent[p.email];
    const note = s === true ? '<span class="pill ok">Sent</span>' : s === false ? '<span class="pill bad">Not sent</span>' : p.why ? esc(p.why) : (p.status ? esc(p.status) : "");
    return `<tr${p.why ? ' class="removed"' : ""}><td><input type="checkbox" data-i="${i}" ${ticked.has(i) ? "checked" : ""} ${p.why ? "disabled" : ""} aria-label="Update ${esc(p.firstName + " " + p.lastName)}"></td>
      <td class="num">${esc(p.loanId)}</td><td>${p.role === "co" ? "Co-borrower" : "Borrower"}</td><td>${esc((p.firstName + " " + p.lastName).trim())}</td>
      <td>${esc(p.email)}</td><td class="num">${esc(nice(p.birthday))}</td><td class="why">${note}</td></tr>`;
  }).join("") || '<tr><td colspan="7" class="empty">No borrowers found in this file.</td></tr>';
  $("rows").querySelectorAll("input[data-i]").forEach(c => c.onchange = () => { const i = +c.dataset.i; c.checked ? ticked.add(i) : ticked.delete(i); updateBtn() });
  updateBtn();
}
function updateBtn() {
  const n = ticked.size;
  $("send").disabled = !n;
  $("send").textContent = n ? `Update ${n} ${n === 1 ? "contact" : "contacts"} in Surefire` : "Update Surefire";
}
$("all").onchange = () => { ticked = new Set($("all").checked ? people.map((p, i) => p.why ? -1 : i).filter(i => i >= 0) : []); render() };
$("send").onclick = async () => {
  const list = [...ticked].sort((a, b) => a - b).map(i => people[i]);
  if (!list.length) return;
  if (!confirm(`Put these ${list.length} birthdays into Surefire? Contacts with the same email get the new birthday.`)) return;
  $("send").disabled = true; $("sendMsg").className = "msg"; $("sendMsg").textContent = "Sending…";
  try {
    const { data: s } = await sb.auth.getSession();
    const r = await fetch(SUPABASE_URL + "/functions/v1/surefire-birthdays", { method: "POST",
      headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: "Bearer " + (s.session?.access_token || "") },
      body: JSON.stringify({ rows: list.map(p => ({ email: p.email, firstName: p.firstName, lastName: p.lastName, birthday: p.birthday, loanId: p.loanId, role: p.role })) }) });
    const j = await r.json().catch(() => ({ error: "bad_reply" }));
    if (!r.ok || j.error) throw new Error(j.error === "not_staff" ? "Please sign in again." : j.error === "not_configured" ? "The Surefire connection isn't set up yet (Zapier hook secret)." : j.error === "too_many" ? `Send at most ${j.max} at a time.` : "Couldn't send (" + (j.error || r.status) + ").");
    for (const x of j.results) sent[x.email] = x.ok;
    const bad = j.results.filter(x => !x.ok).length;
    ticked = new Set([...ticked].filter(i => sent[people[i].email] !== true));
    $("sendMsg").textContent = `Sent ${j.sent} to Surefire.` + (bad ? ` ${bad} didn't go through; they're still ticked so you can try again.` : " Surefire updates within a minute or two.");
    if (bad) $("sendMsg").className = "msg err";
    render();
  } catch (e) { $("sendMsg").className = "msg err"; $("sendMsg").textContent = e.message; updateBtn() }
};

const takeFile = f => { if (!f) return; const rd = new FileReader(); rd.onload = () => load(rd.result, f.name); rd.readAsText(f) };
$("file").onchange = () => { takeFile($("file").files[0]); $("file").value = "" };
const drop = $("drop");
["dragenter", "dragover"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add("on") }));
["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove("on") }));
drop.addEventListener("drop", e => takeFile(e.dataTransfer.files[0]));

// ---------- sign-in (same staff logins as the workspace) ----------
function showApp(on) { $("app").hidden = !on; $("vLogin").hidden = on }
async function startSession(session) {
  if (!session) { showApp(false); return }
  const { data: ok } = await sb.rpc("is_staff");
  if (!ok) { showApp(false); $("loginStatus").textContent = "This login isn't set up as staff yet. Ask David to add you."; return }
  $("who").innerHTML = esc(session.user.email) + ' · <a href="preapproval.html" style="color:var(--accent)">Letter Desk</a> · <button class="tbtn" id="signOut">Sign out</button>';
  $("signOut").onclick = async () => { await sb.auth.signOut(); location.reload() };
  showApp(true);
}
$("loginForm").addEventListener("submit", async e => {
  e.preventDefault(); $("loginStatus").textContent = "Signing in…";
  const { data, error } = await sb.auth.signInWithPassword({ email: $("loginEmail").value.trim(), password: $("loginPw").value });
  if (error) { $("loginStatus").textContent = error.message === "Invalid login credentials" ? "That email and password don't match. Use the same login as the loan comparison workspace." : error.message; return }
  startSession(data.session);
});
(async () => { const { data } = await sb.auth.getSession(); startSession(data.session) })();
})();
