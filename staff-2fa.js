/* Two-step sign-in for staff pages (David 2026-12-23, CRM safeguards plan): after the password, a 6-digit code from an
   authenticator app (Supabase MFA, TOTP). staff-nav.js loads this on every staff page when someone is signed in.
   REQUIRED = false: people without an app set up can tap "Remind me later" (until both David and Stephanie have one).
   REQUIRED = true: nobody gets past the password without a code. Turn it on together with supabase/041_require_two_step.sql,
   which makes the database itself refuse staff data without the code (aal2).
   Lost phone: David removes that person's app in Supabase (Authentication > Users > the person > remove the MFA factor),
   then they sign in with the password and set up the new phone. A second app (backup) can be added from the account menu. */
(function () {
  const REQUIRED = true; // required since 2026-12-24: both staff sign-ins have a verified app (David)
  const LATER_KEY = "tmc2faLater";
  const client = () => { try { return typeof sb !== "undefined" ? sb : null; } catch (e) { return null; } };
  const css = `
.tfa-back { position: fixed; inset: 0; z-index: 10000; background: rgba(27,42,58,.72); display: flex; align-items: center; justify-content: center; padding: 16px; font-family: "Source Sans 3", system-ui, sans-serif }
.tfa-box { background: #fff; color: #1B2A3A; border-radius: 16px; border-top: 4px solid #3CC0C1; max-width: 420px; width: 100%; padding: 24px 22px 20px; box-shadow: 0 18px 48px rgba(0,0,0,.3); max-height: calc(100vh - 32px); overflow: auto }
.tfa-box h2 { font-family: Lora, Georgia, serif; font-weight: 500; font-size: 24px; margin: 0 0 8px }
.tfa-box p { margin: 0 0 12px; font-size: 15.5px; line-height: 1.45; color: #3c4a58 }
.tfa-box ol { margin: 0 0 12px; padding-left: 20px; font-size: 15px; line-height: 1.45; color: #3c4a58 }
.tfa-qr { display: block; width: 190px; height: 190px; margin: 6px auto 8px; background: #fff }
.tfa-secret { font-family: ui-monospace, Menlo, monospace; font-size: 13.5px; word-break: break-all; background: #F5F0E8; border-radius: 8px; padding: 8px 10px; margin: 0 0 12px; text-align: center }
.tfa-code { width: 100%; box-sizing: border-box; font-size: 26px; letter-spacing: 8px; text-align: center; padding: 10px; border: 2px solid #C9D3DC; border-radius: 10px; font-family: ui-monospace, Menlo, monospace }
.tfa-code:focus { outline: none; border-color: #3CC0C1 }
.tfa-row { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; margin-top: 14px }
.tfa-go { background: #1B2A3A; color: #fff; border: 0; border-radius: 999px; padding: 11px 22px; font: inherit; font-weight: 700; font-size: 15.5px; cursor: pointer }
.tfa-go[disabled] { opacity: .55; cursor: default }
.tfa-link { background: none; border: 0; color: #1B2A3A; text-decoration: underline; font: inherit; font-size: 14.5px; cursor: pointer; padding: 6px 2px }
.tfa-msg { min-height: 20px; font-size: 14.5px; margin-top: 10px; color: #3c4a58 } .tfa-msg.err { color: #B3261E }
.tfa-help { font-size: 13.5px !important; color: #5b6875 !important; margin-top: 12px !important }`;

  function box(html) {
    if (!document.getElementById("tfaCss")) { const s = document.createElement("style"); s.id = "tfaCss"; s.textContent = css; document.head.appendChild(s); }
    let back = document.getElementById("tfaBack");
    if (!back) { back = document.createElement("div"); back.id = "tfaBack"; back.className = "tfa-back"; back.setAttribute("role", "dialog"); back.setAttribute("aria-modal", "true"); back.setAttribute("aria-labelledby", "tfaTitle"); document.body.appendChild(back); }
    back.innerHTML = `<div class="tfa-box">${html}</div>`;
    return back;
  }
  const close = () => { const b = document.getElementById("tfaBack"); if (b) b.remove(); };
  const say = (t, err) => { const m = document.getElementById("tfaMsg"); if (m) { m.textContent = t; m.classList.toggle("err", !!err); } };
  const digits = (v) => String(v || "").replace(/\D/g, "").slice(0, 6);
  async function signOut(c) { try { await c.auth.signOut(); } catch (e) {} location.href = "workspace.html"; }

  function wireCode(c, factorId, onDone) {
    const inp = document.getElementById("tfaCode"), go = document.getElementById("tfaGo");
    inp.focus();
    const run = async () => {
      const code = digits(inp.value);
      if (code.length !== 6) { say("Enter the 6 numbers from your app.", true); return; }
      go.disabled = true; say("Checking…");
      const { error } = await c.auth.mfa.challengeAndVerify({ factorId, code });
      if (error) { go.disabled = false; inp.select(); say("That code didn't work. Codes change every 30 seconds, so try the newest one.", true); return; }
      say("Done."); sessionStorage.removeItem(LATER_KEY); onDone();
    };
    inp.addEventListener("input", () => { inp.value = digits(inp.value); if (inp.value.length === 6) run(); });
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") run(); });
    go.addEventListener("click", run);
  }

  // Someone with an app set up: ask for today's code
  function askCode(c, factorId) {
    box(`<h2 id="tfaTitle">Enter your code</h2>
      <p>Open your authenticator app and type the 6-digit code for That Mortgage Couple.</p>
      <input class="tfa-code" id="tfaCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" aria-label="6-digit code">
      <div class="tfa-row"><button class="tfa-go" id="tfaGo" type="button">Continue</button><button class="tfa-link" id="tfaOut" type="button">Sign out</button></div>
      <div class="tfa-msg" id="tfaMsg" aria-live="polite"></div>
      <p class="tfa-help">Lost your phone? Ask David to remove your app in Supabase, then sign in and set up the new one.</p>`);
    document.getElementById("tfaOut").addEventListener("click", () => signOut(c));
    wireCode(c, factorId, () => location.reload());
  }

  // No app yet: set one up (QR code, or the key typed in by hand)
  async function setUp(c, opts) {
    opts = opts || {};
    box(`<h2 id="tfaTitle">${opts.extra ? "Add a backup app" : "Set up two-step sign-in"}</h2><div class="tfa-msg" id="tfaMsg">Getting your code ready…</div>`);
    try { // clear half-finished setups from earlier tries
      const { data: lf } = await c.auth.mfa.listFactors();
      for (const f of ((lf && lf.all) || []).filter((f) => f.factor_type === "totp" && f.status !== "verified")) await c.auth.mfa.unenroll({ factorId: f.id });
    } catch (e) {}
    const name = (opts.extra ? "Backup " : "Phone ") + new Date().toISOString().slice(0, 16).replace("T", " ");
    const { data, error } = await c.auth.mfa.enroll({ factorType: "totp", friendlyName: name, issuer: "That Mortgage Couple" });
    if (error || !data) { say("Couldn't start the setup (" + ((error && error.message) || "no answer") + "). Please try again later.", true); addLater(c, opts); return; }
    box(`<h2 id="tfaTitle">${opts.extra ? "Add a backup app" : "Set up two-step sign-in"}</h2>
      <p>${opts.extra ? "A second app (another phone, or a password manager) gets you in if your phone is lost." : "After your password, you'll type a 6-digit code from an app on your phone. It keeps client information safe even if a password leaks."}</p>
      <ol><li>On your phone, open an authenticator app (Google Authenticator, Microsoft Authenticator, or your password manager).</li>
      <li>Add an account and scan this code:</li></ol>
      <img class="tfa-qr" id="tfaQr" alt="QR code to scan with your authenticator app">
      <p style="text-align:center;font-size:14px">Can't scan? Type this key instead:</p>
      <div class="tfa-secret">${String(data.totp.secret).replace(/[^A-Z2-7=]/gi, "")}</div>
      <p>3. Type the 6-digit code the app shows:</p>
      <input class="tfa-code" id="tfaCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" aria-label="6-digit code">
      <div class="tfa-row"><button class="tfa-go" id="tfaGo" type="button">Turn it on</button><span id="tfaLaterSlot"></span></div>
      <div class="tfa-msg" id="tfaMsg" aria-live="polite"></div>`);
    document.getElementById("tfaQr").src = data.totp.qr_code; // an SVG data address with quotes in it: set it, never paste it into HTML
    addLater(c, opts);
    wireCode(c, data.id, () => { box(`<h2 id="tfaTitle">You're all set</h2><p>${opts.extra ? "Your backup app works too." : "From now on, after your password you'll type the code from your app."}</p><div class="tfa-row"><button class="tfa-go" id="tfaOk" type="button">Continue</button></div>`); document.getElementById("tfaOk").addEventListener("click", () => location.reload()); document.getElementById("tfaOk").focus(); });
  }
  function addLater(c, opts) {
    const slot = document.getElementById("tfaLaterSlot") || document.querySelector(".tfa-box");
    if (!slot) return;
    const b = document.createElement("button"); b.type = "button"; b.className = "tfa-link";
    if (opts.extra) { b.textContent = "Cancel"; b.addEventListener("click", close); }
    else if (!REQUIRED) { b.textContent = "Remind me later"; b.addEventListener("click", () => { sessionStorage.setItem(LATER_KEY, "1"); close(); }); }
    else { b.textContent = "Sign out"; b.addEventListener("click", () => signOut(c)); }
    slot.appendChild(b);
  }

  async function check() {
    const q = new URLSearchParams(location.search);
    if (q.has("c") || q.has("tool") || q.get("embed") === "1") return; // client links, calculators, website frames: nothing private
    const c = client(); if (!c || !c.auth || !c.auth.mfa) return;
    const { data: s } = await c.auth.getSession(); if (!s || !s.session) return;
    if (document.body.classList.contains("public") && !document.body.classList.contains("staff")) return; // calculators view: nothing private
    const { data, error } = await c.auth.mfa.getAuthenticatorAssuranceLevel();
    if (error || !data || data.currentLevel === "aal2") return;
    if (data.nextLevel === "aal2") {
      const { data: lf } = await c.auth.mfa.listFactors();
      const f = ((lf && lf.totp) || []).find((x) => x.status === "verified");
      if (f) return askCode(c, f.id);
    }
    if (!REQUIRED && sessionStorage.getItem(LATER_KEY)) return;
    setUp(c);
  }
  window.tmc2faAddBackup = () => { const c = client(); if (c) setUp(c, { extra: true }); };
  window.tmc2faCheck = () => check().catch(() => {});
  // The page signs in on its own schedule: check now, and again whenever its session changes
  setTimeout(window.tmc2faCheck, 600);
  try { const c = client(); if (c) c.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_IN") setTimeout(window.tmc2faCheck, 300); }); } catch (e) {}
})();
