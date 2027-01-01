// Supabase Edge Function: lender-ask (staff only)
// The AI box on the staff Lender finder (lenders.html). Two steps, both for signed-in staff only:
//   mode "parse":  plain words about a client -> the finder's filters (score, value, loan, LTV, occupancy, state, situation tags)
//                  plus whether the question needs a written answer. The page then runs its own matcher on those filters.
//   mode "answer": the question + the keys ("lender|program") of the programs the page matched -> a short answer written
//                  only from those programs' saved details in the private lender_directory row.
//   mode "aes":    (Ask the AEs, 2026-12-10) the conversation so far + the matched programs -> 3 to 6 lenders worth emailing, best
//                  first, each with a short reason and what backs it (a guideline, a past AE answer, or an educated guess).
//                  Reads past AE answers (table ae_answers) and which lenders have an AE email (ae_contacts).
//   mode "emails": the ticked lenders + the conversation -> ONE scenario write-up (subject, bullet facts, the question) plus a line
//                  per lender. The page builds one separate email per lender from it. Nothing is sent from here. Scenario only:
//                  no client names or personal details (the prompt forbids them, and names passed in "avoid" are scrubbed).
// Lender names are fine here (internal staff tool). The website chat (draft-reader) is separate and keeps its name guard.
// No lender data is in this file or the repo: it's read at runtime with the service key. Deploy with "Verify JWT" OFF
// (the browser's CORS preflight carries no token); the staff check below does the gatekeeping.
import Anthropic from "npm:@anthropic-ai/sdk@1.12.0";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const ALLOWED_ORIGINS = ["https://compare.thatmortgagecouple.com", "http://localhost:8765"];
const cors = (origin: string | null) => ({
  "Access-Control-Allow-Origin": origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});

export const TAGS = ["bank_stmt", "1099", "pnl", "asset", "no_income", "dscr", "str", "itin", "fn", "credit_event", "low_fico", "high_dti", "nonwarr", "multi5",
  "rural", "manufactured", "jumbo", "second", "dpa", "reno", "construction", "bridge", "reverse", "commercial", "cross", "entity", "cannabis", "agency"];
const STATES = ["AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "DC", "FL", "GA", "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO",
  "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY"];

const N = { type: "number" }, S = { type: "string" };
const PARSE_SCHEMA = {
  type: "object", additionalProperties: false,
  properties: {
    score: N, value: N, loan: N, ltv: N, dti: N,
    occupancy: { type: "string", enum: ["", "Primary", "Second", "Investment"] },
    state: { type: "string", enum: ["", ...STATES] },
    tags: { type: "array", items: { type: "string", enum: TAGS } },
    text: S,
    needs_answer: { type: "boolean" },
    note: S,
  },
  required: ["score", "value", "loan", "ltv", "dti", "occupancy", "state", "tags", "text", "needs_answer", "note"],
};

// New agency changes aren't a yes yet (David's rule, by way of the Investor Directory, 2027-01-01). Their notes mark one with "NEW CHANGE, NOT A YES YET
// (no lender confirmed): ..." ending in a 'Say: "... do it for you."' line; the standing rule is the text around it. The marked part is
// taken out of the notes and sent to the AI on its own, so it can't be read as what the program allows. When a lender confirms, the
// Investor Directory removes the label and the text counts as a normal note again.
const NOT_YET = /NEW CHANGE,? NOT A YES YET[\s\S]*?(?:do it for you\.?["”]?|(?=NEW CHANGE,? NOT A YES YET)|$)/gi;
export function splitNotYet(v: unknown): { text: string; notYet: string[] } {
  const t = String(v ?? "");
  const notYet = (t.match(NOT_YET) || []).map((x) => x.trim()).filter(Boolean);
  return { text: notYet.length ? t.replace(NOT_YET, " ").replace(/\s{2,}/g, " ").trim() : t, notYet };
}
// Takes the marked parts out of every text field of a record (in place) and lists them once under new_change_not_a_yes_yet
function markNotYet(r: Any) {
  const all = new Set<string>();
  for (const k of ["docs", "credit_seasoning", "dti_notes", "notes", "guideline_summary"]) {
    if (r[k] == null) continue;
    const s = splitNotYet(Array.isArray(r[k]) ? r[k].join(", ") : typeof r[k] === "object" ? JSON.stringify(r[k]) : r[k]);
    if (s.notYet.length) { r[k] = s.text; s.notYet.forEach((x) => all.add(x)); }
  }
  if (all.size) r.new_change_not_a_yes_yet = [...all].map((x) => x.slice(0, 700));
  return r;
}
const NOT_YET_RULE = `NEW CHANGES: new_change_not_a_yes_yet on a record is a newly announced agency change that no lender is confirmed to take. Never say it can be done, never count it as the reason a program fits, and never list a lender as allowing it. If the question turns on it, say it's a recent or coming change with the date given, that no lender is confirmed yet, and that Stephanie should check which lender can do it; base the rest of the answer on the other fields (the standing rule). The same goes for any recent agency change you know of that the records don't show as confirmed.`;

const PARSE_SYSTEM = `You turn a loan officer's plain-words description of a client (or a follow-up) into filters for an internal lender program finder.
Return every field. Use 0 or "" for anything not stated or implied. CURRENT holds the filters already set: keep them unless the new message changes or clears them ("start over" or a different client clears everything).
- score: middle credit score (a range like "around 700" -> 700; "mid 600s" -> 650).
- value: purchase price or home value in dollars. loan: loan amount. If they give a down payment percent or amount, set value and loan accordingly. ltv: only when they state an LTV/CLTV percent and no dollar amounts.
- dti: the client's back-end debt-to-income ratio as a percent when they state one ("DTI 48", "47% back end"); 0 if not stated. Don't work it out from income and debts.
- occupancy: Primary (owner occupied, primary residence), Second (second/vacation home), Investment (rental, investor, non-owner occupied).
- state: two-letter code of the PROPERTY's state.
- tags (situation; pick only what's clearly true): bank_stmt (bank statement income), 1099, pnl (P&L only), asset (asset depletion/asset utilization), no_income (no income docs, investor), dscr (qualifying on rent/DSCR), str (short-term rental/Airbnb), itin, fn (foreign national), credit_event (recent bankruptcy, foreclosure, short sale, deed in lieu), low_fico (score under 620), high_dti (DTI over 50%), nonwarr (non-warrantable condo or condotel), multi5 (5+ units or mixed use), rural (rural/acreage), manufactured, jumbo (over the conforming limit), second (HELOC, home equity loan or 2nd lien), dpa (down payment assistance), reno (renovation/rehab loan), construction (construction or lot), bridge (bridge or fix-and-flip), reverse (reverse/HECM), commercial, cross (blanket/cross-collateral), entity (LLC/corporate vesting), cannabis (cannabis-industry income), agency (Fannie/Freddie/FHA/VA/USDA only).
- text: one lender or program name word only when they ask about a specific lender or program by name; else "".
- needs_answer: true when they ask a question the filters alone can't answer (seasoning, documents, reserves, gift funds, specific guideline, "who allows...", "which is best", comparisons); false when they only describe a client to search.
- note: one short sentence to the loan officer saying what you set, in plain words (no tag codes). If something important is missing for this search, say what would help, briefly.`;

const ANSWER_SYSTEM = `You help That Mortgage Couple's loan officers (internal staff) find lender programs. Answer from the PROGRAMS records only: they come from the team's own lender directory. Name the lender and program for each point (staff may see lender names).
Rules:
- Use only what the records say. When a record doesn't cover the question, say "not in our notes" for it; never fill in a guideline from memory, and never guess rates or pricing.
- Lead with the direct answer in one or two sentences, then up to 6 short bullets, best options first ("- Lender: Program: why"). Plain text only: no tables, no headings, no bold.
- Programs marked fit=false are "worth a call": some limits aren't on file.
- DTI: max_dti is the highest DTI under any tier and dti_std the standard limit (above it needs the conditions in dti_notes). dti_type "not used" means the program doesn't use DTI (DSCR, asset-only, no-ratio); "no set max" means AUS and residual income decide (dti_std is the usual benchmark). No dti_type means DTI isn't in our notes for that program.
- When few or no programs match and RULED OUT BY ONE LIMIT is given, say plainly what rules the closest ones out (for example "ITIN programs top out at 80-85% LTV, so this needs about 15-20% down") and name them.
- ${NOT_YET_RULE}
- End with one short line reminding them to confirm on the lender's current guidelines before quoting a client.`;

const AES_SCHEMA = {
  type: "object", additionalProperties: false,
  properties: {
    intro: S,
    picks: { type: "array", items: { type: "object", additionalProperties: false, properties: {
      lender: S, reason: S, basis: { type: "string", enum: ["guideline", "past_answer", "educated_guess"] } }, required: ["lender", "reason", "basis"] } },
  },
  required: ["intro", "picks"],
};
const AES_SYSTEM = `You help That Mortgage Couple's loan officers (internal staff) decide which wholesale lenders' account executives (AEs) to email when the guidelines on file don't settle a client scenario (for example varied hours, an unusual property, a judgment call).
Pick 3 to 6 lenders from LENDERS, best first. Use only lender names exactly as written in LENDERS. Prefer lenders whose programs fit, whose notes come closest to the issue, and lenders whose AEs said yes to something similar before (PAST AE ANSWERS). Skip a lender whose AE already said no to the same issue unless nothing else fits. Prefer lenders with an AE email on file when it's otherwise close.
For each pick give one short reason (under 20 words, plain words, naming the program when it helps) and basis: "guideline" when a program record supports it, "past_answer" when a past AE answer supports it, "educated_guess" when the notes are silent and it's a judgment call. Be honest: when the notes are silent, it's an educated guess.
${NOT_YET_RULE} Asking AEs whether they take it yet is exactly right: give those picks the reason "may take the new change, needs confirming" in your own words and basis "educated_guess", unless a past AE answer says yes.
intro: one short sentence (under 25 words) on what you're asking the AEs about. Never mention rates or pricing.`;
const EMAIL_SCHEMA = {
  type: "object", additionalProperties: false,
  properties: {
    subject: S, scenario: S, question: S,
    per_lender: { type: "array", items: { type: "object", additionalProperties: false, properties: { lender: S, line: S }, required: ["lender", "line"] } },
  },
  required: ["subject", "scenario", "question", "per_lender"],
};
const EMAIL_SYSTEM = `You write short emails from a loan officer at That Mortgage Couple (Xpert Home Lending) to wholesale lender account executives (AEs), asking whether they can do a loan scenario. You get the loan officer's conversation with the team's lender-finder AI about one client, the client's filters, and the lenders to email with why we picked them.
STRICT PRIVACY: describe the scenario only. Never include the client's name or initials, street address, employer or business name, phone, email, date of birth, SSN/ITIN or account numbers, or any other personal identifier, even if the conversation contains them. State (and county) only when it matters for eligibility.
- subject: names the scenario, under 60 characters, no client details.
- scenario: 3 to 7 lines, each starting with "- ", with the key facts that are known: purpose and occupancy, property type, loan amount, LTV/CLTV, credit score, DTI, income or doc type, and the specific issue. Leave out anything not known; never invent facts.
- question: 1 to 3 sentences stating exactly what we need them to answer.
- per_lender: one entry per lender given (name exactly as given): one friendly sentence naming their program we think could fit, or why we thought of them.
When the question is about a newly announced agency change, ask whether they're accepting it yet and from what date; never write as if they already do.
Plain, friendly and professional. No rates, no promises, no jargon beyond normal mortgage terms.`;

// deno-lint-ignore no-explicit-any
type Any = any;
const reply = (headers: Record<string, string>) => (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });

export function cleanFilters(f: Any) {
  const n = (v: unknown, lo: number, hi: number) => { const x = Number(v); return isFinite(x) && x >= lo && x <= hi ? x : 0; };
  return {
    score: n(f?.score, 300, 850), value: n(f?.value, 1000, 1e9), loan: n(f?.loan, 1000, 1e9), ltv: n(f?.ltv, 1, 150), dti: n(f?.dti, 1, 100),
    occupancy: ["Primary", "Second", "Investment"].includes(f?.occupancy) ? f.occupancy : "",
    state: STATES.includes(String(f?.state || "").toUpperCase()) ? String(f.state).toUpperCase() : "",
    tags: Array.isArray(f?.tags) ? [...new Set(f.tags.filter((t: string) => TAGS.includes(t)))] : [],
    text: String(f?.text || "").slice(0, 60),
  };
}

// Pick the programs to send: keep the page's order (fits first), but move the ones whose details share words with the question up
export function pickPrograms(keys: string[], programs: Any[], details: Record<string, Any>, question: string, max = 25) {
  const byKey = new Map(programs.map((p) => [`${String(p.lender).trim().toLowerCase()}|${String(p.program).trim().toLowerCase()}`, p]));
  const words = [...new Set(question.toLowerCase().match(/[a-z0-9]{4,}/g) || [])].filter((w) => !["what", "which", "with", "have", "does", "that", "they", "this", "client", "lender", "lenders", "program", "programs", "allow", "allows", "about", "there", "their", "would", "could", "need"].includes(w));
  const rows = keys.slice(0, 120).map((k, i) => {
    const p = byKey.get(k); if (!p) return null;
    const d = details[k] || {};
    const hay = JSON.stringify(d).toLowerCase() + " " + String(p.program).toLowerCase();
    const hits = words.filter((w) => hay.includes(w)).length;
    return { k, i, p, d, hits };
  }).filter(Boolean) as { k: string; i: number; p: Any; d: Any; hits: number }[];
  rows.sort((a, b) => (b.hits > 0 ? 1 : 0) - (a.hits > 0 ? 1 : 0) || b.hits - a.hits || a.i - b.i);
  return rows.slice(0, max);
}

// Social Security numbers out of typed text: same filter as the website chat (tests/chat-ssn.test.js keeps every copy the same)
const SSN = /\d{3}-\d{2}-\d{4}|\d{3}(?:[ \t\u00A0._\u2010-\u2015\u2212-]{1,3}\d{2}[ \t\u00A0._\u2010-\u2015\u2212-]{1,3}|\/\d{2}\/|-\d{2})\d{4}|\d{9}/g;
export const noSsn = (t: unknown, put: string): string => String(t).replace(SSN, (m: string, i: number, s: string) => {
  const before = s.slice(0, i), after = s.slice(i + m.length);
  return /\d$/.test(before) || /^\d/.test(after) || (!/^\d{3}-\d{2}-/.test(m) && (/\$\s*$|\d[.,]$/.test(before) || /^[.,]\d/.test(after))) ? m : put;
});
// Scenario-only check for an AE email: what looks like personal details (same checks the Investor Directory's finder uses)
export function privacyFlags(t: string) {
  const f: string[] = [];
  if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(t)) f.push("an email address");
  if (/\(?\b\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/.test(t)) f.push("a phone number");
  if (noSsn(t, "") !== String(t) || /\b\d{9,}\b/.test(t)) f.push("an ID or account number");
  if (/\b\d{2,6}\s+(?:[NSEW]\.?\s+)?[A-Z][a-z]+(?:\s[A-Z][a-z]+)?\s(?:St|Street|Ave|Avenue|Rd|Road|Dr|Drive|Ln|Lane|Ct|Court|Blvd|Way|Pl|Place|Cir|Circle|Pkwy|Trl|Trail)\b/.test(t)) f.push("a street address");
  return f;
}
// Take the client's name (and anything else passed in "avoid") out of AI text: each word of 3+ letters, whole words only
export function scrub(t: string, avoid: string[]) {
  let out = String(t || "");
  const words = [...new Set(avoid.flatMap((a) => String(a || "").split(/[\s,]+/)).map((w) => w.replace(/[^\p{L}\p{N}'-]/gu, "")).filter((w) => w.length >= 3))];
  for (const w of words) out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "giu"), "the client");
  return out.replace(/the client(?:\s+the client)+/gi, "the client");
}
// Lenders the AI may pick from: the matched programs' lenders (grouped, fits first), each with its programs' key facts
export function lenderCards(keys: string[], fits: string[], programs: Any[], details: Record<string, Any>, max = 30) {
  const byKey = new Map(programs.map((p) => [`${String(p.lender).trim().toLowerCase()}|${String(p.program).trim().toLowerCase()}`, p]));
  const groups = new Map<string, Any[]>();
  for (const k of keys.slice(0, 200)) {
    const p = byKey.get(k); if (!p || p.lender === "Agency guidelines") continue;
    const g = groups.get(p.lender) || []; if (g.length < 4) { const d = details[k] || {};
      const r: Any = { program: p.program, fit: fits.includes(k) };
      for (const f of ["min_fico", "max_ltv", "min_loan", "max_loan", "max_dti", "dti_type", "occupancy", "tags"]) if (p[f] != null) r[f] = p[f];
      const m = markNotYet({ docs: d.docs, credit_seasoning: d.credit_seasoning, notes: d.notes, dti_notes: d.dti_notes });
      for (const f of ["docs", "credit_seasoning", "notes", "dti_notes"]) if (m[f]) r[f] = String(Array.isArray(m[f]) ? m[f].join(", ") : m[f]).slice(0, 400);
      if (m.new_change_not_a_yes_yet) r.new_change_not_a_yes_yet = m.new_change_not_a_yes_yet.map((x: string) => x.slice(0, 250));
      g.push(r); }
    groups.set(p.lender, g);
  }
  return [...groups.entries()].slice(0, max).map(([lender, progs]) => ({ lender, programs: progs }));
}
const convoText = (c: unknown) => (Array.isArray(c) ? c.slice(-6) : []).map((m: Any) => `Loan officer: ${noSsn(m?.q || "", "[removed]").slice(0, 1200)}${m?.a ? `\nFinder AI: ${String(m.a).slice(0, 2500)}` : ""}`).join("\n\n");

async function staffOnly(req: Request) {
  const auth = req.headers.get("Authorization") || "";
  if (!/^Bearer\s+\S+/.test(auth)) return false;
  const publicKey = Deno.env.get("SUPABASE_ANON_KEY") || "sb_publishable_8lBhstmey8uIbNnJelcbqQ_H8WpOHKT";
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, publicKey, { global: { headers: { Authorization: auth } } });
  const { data, error } = await sb.rpc("is_staff");
  return !error && data === true;
}

async function loadRow() {
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data, error } = await admin.from("lender_directory").select("data").eq("id", "programs").maybeSingle();
  if (error || !data) throw new Error("directory unavailable");
  return { programs: Array.isArray(data.data?.programs) ? data.data.programs : [], details: data.data?.staff_details || {}, admin };
}

if (import.meta.main) Deno.serve(async (req) => {
  const origin = req.headers.get("Origin"), headers = { ...cors(origin), "Content-Type": "application/json" };
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  const send = reply(headers);
  if (req.method !== "POST") return send({ error: "method" }, 405);
  let body: Any;
  try { body = await req.json(); } catch { return send({ error: "bad_json" }, 400); }
  if (!(await staffOnly(req))) return send({ error: "not_staff" }, 403);
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) return send({ error: "not_configured" }, 503);
  const question = typeof body?.question === "string" ? noSsn(body.question, "[removed]").trim().slice(0, 1200) : "";
  if (!question) return send({ error: "no_question" }, 400);
  const client = new Anthropic({ apiKey: key });
  try {
    if (body.mode === "parse") {
      const current = JSON.stringify(cleanFilters(body.current || {}));
      const msg = await client.beta.messages.create({
        model: "claude-opus-5-5", max_tokens: 4000,
        betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
        output_config: { effort: "low", format: { type: "json_schema", schema: PARSE_SCHEMA } },
        system: PARSE_SYSTEM,
        messages: [{ role: "user", content: `CURRENT: ${current}\n\nMESSAGE: ${question}` }],
      });
      if (msg.stop_reason === "refusal" || msg.stop_reason === "max_tokens") return send({ error: "no_answer" }, 502);
      const out = JSON.parse(msg.content.map((b: Any) => b.type === "text" ? b.text : "").join(""));
      return send({ filters: cleanFilters(out), needs_answer: out.needs_answer === true, note: String(out.note || "").slice(0, 400), usage: { input: msg.usage.input_tokens, output: msg.usage.output_tokens } });
    }
    if (body.mode === "answer") {
      const keys = Array.isArray(body.keys) ? body.keys.map((k: unknown) => String(k).toLowerCase()).slice(0, 120) : [];
      const { programs, details } = await loadRow();
      const picked = pickPrograms(keys, programs, details, question);
      // Programs ruled out by one limit only (from the page), e.g. "Angel Oak: ITIN: max LTV 80% (client 90%)"
      const near = (Array.isArray(body.near) ? body.near : []).slice(0, 10).map((x: unknown) => String(x).slice(0, 200));
      if (!picked.length && !near.length) return send({ answer: "No programs match these filters, so there's nothing in our notes to answer from. Try loosening a filter and ask again.", used: 0 });
      const recs = picked.map(({ p, d }) => {
        const r: Any = { lender: p.lender, program: p.program, status: p.status, fit: body.fits && Array.isArray(body.fits) ? body.fits.includes(`${String(p.lender).trim().toLowerCase()}|${String(p.program).trim().toLowerCase()}`) : undefined };
        for (const k of ["min_fico", "max_ltv", "max_cltv", "ltv_at_min_fico", "min_loan", "max_loan", "caps", "occ_caps", "tags", "occupancy", "states", "max_dti", "dti_std", "dti_type"]) if (p[k] != null) r[k] = p[k];
        for (const k of ["docs", "credit_seasoning", "min_dscr", "dti_notes", "notes"]) if (d[k] != null) r[k] = d[k];
        if (d.guideline_summary) r.guideline_summary = d.guideline_summary;
        if (r.notes == null && p.notes) r.notes = p.notes;
        markNotYet(r);
        if (r.guideline_summary) r.guideline_summary = String(r.guideline_summary).slice(0, 1500);
        return r;
      });
      const scenario = JSON.stringify(cleanFilters(body.current || {}));
      const msg = await client.beta.messages.create({
        model: "claude-opus-5-5", max_tokens: 8000,
        betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
        output_config: { effort: "medium" },
        system: ANSWER_SYSTEM,
        messages: [{ role: "user", content: `CLIENT FILTERS: ${scenario}\n\nPROGRAMS (${recs.length} of ${keys.length} matched):\n${recs.map((r: Any) => JSON.stringify(r)).join("\n") || "(none)"}${near.length ? `\n\nRULED OUT BY ONE LIMIT (closest programs for this situation):\n${near.join("\n")}` : ""}\n\nQUESTION: ${question}` }],
      });
      if (msg.stop_reason === "refusal" || msg.stop_reason === "max_tokens") return send({ error: "no_answer" }, 502);
      const text = msg.content.map((b: Any) => b.type === "text" ? b.text : "").join("").trim();
      return send({ answer: text.slice(0, 6000), used: recs.length, matched: keys.length, usage: { input: msg.usage.input_tokens, output: msg.usage.output_tokens } });
    }
    if (body.mode === "aes") {
      const keys = Array.isArray(body.keys) ? body.keys.map((k: unknown) => String(k).toLowerCase()).slice(0, 200) : [];
      const fits = Array.isArray(body.fits) ? body.fits.map((k: unknown) => String(k).toLowerCase()) : [];
      const { programs, details, admin } = await loadRow();
      const cards = lenderCards(keys, fits, programs, details);
      const [{ data: answers }, { data: contacts }] = await Promise.all([
        admin.from("ae_answers").select("lender, verdict, topic, summary, answered_on").order("answered_on", { ascending: false }).limit(150),
        admin.from("ae_contacts").select("lender, email, email_staff"),
      ]);
      const hasEmail = new Set((contacts || []).filter((c: Any) => c.email_staff || c.email).map((c: Any) => c.lender));
      // Lenders with a past AE answer can be picked too, even when the filters didn't match one of their programs
      const known = new Set(cards.map((c) => c.lender));
      const allLenders = new Set(programs.map((p: Any) => p.lender));
      for (const a of answers || []) if (!known.has(a.lender) && allLenders.has(a.lender) && cards.length < 40) { cards.push({ lender: a.lender, programs: [] }); known.add(a.lender); }
      if (!cards.length) return send({ intro: "No lenders match these filters yet. Loosen a filter, or add a lender by hand below.", picks: [] });
      const lenderLines = cards.map((c) => JSON.stringify({ ...c, ae_email_on_file: hasEmail.has(c.lender) })).join("\n");
      const ansLines = (answers || []).filter((a: Any) => known.has(a.lender)).slice(0, 60).map((a: Any) => `- ${a.lender} (${a.answered_on}): ${a.verdict}${a.topic ? `, ${a.topic}` : ""}: ${String(a.summary).slice(0, 300)}`).join("\n");
      const msg = await client.beta.messages.create({
        model: "claude-opus-5-5", max_tokens: 6000,
        betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
        output_config: { effort: "medium", format: { type: "json_schema", schema: AES_SCHEMA } },
        system: AES_SYSTEM,
        messages: [{ role: "user", content: `CLIENT FILTERS: ${JSON.stringify(cleanFilters(body.current || {}))}\n\nCONVERSATION:\n${convoText(body.conversation) || "(none)"}\n\nQUESTION: ${question}\n\nLENDERS (${cards.length}):\n${lenderLines}\n\nPAST AE ANSWERS:\n${ansLines || "(none yet)"}` }],
      });
      if (msg.stop_reason === "refusal" || msg.stop_reason === "max_tokens") return send({ error: "no_answer" }, 502);
      const out = JSON.parse(msg.content.map((b: Any) => b.type === "text" ? b.text : "").join(""));
      const seen = new Set<string>();
      const picks = (Array.isArray(out.picks) ? out.picks : []).map((p: Any) => {
        const want = String(p.lender || "").trim().toLowerCase();
        const lender = [...known].find((l) => l.toLowerCase() === want) || [...known].find((l) => l.toLowerCase().split(" (")[0] === want.split(" (")[0]);
        return lender && !seen.has(lender) ? (seen.add(lender), { lender, reason: String(p.reason || "").slice(0, 200), basis: ["guideline", "past_answer", "educated_guess"].includes(p.basis) ? p.basis : "educated_guess" }) : null;
      }).filter(Boolean).slice(0, 6);
      return send({ intro: String(out.intro || "").slice(0, 300), picks, usage: { input: msg.usage.input_tokens, output: msg.usage.output_tokens } });
    }
    if (body.mode === "emails") {
      const lenders = (Array.isArray(body.lenders) ? body.lenders : []).slice(0, 12).map((l: Any) => ({ lender: String(l?.lender || "").slice(0, 200), why: String(l?.why || "").slice(0, 200) })).filter((l: Any) => l.lender);
      if (!lenders.length) return send({ error: "no_lenders" }, 400);
      const avoid = (Array.isArray(body.avoid) ? body.avoid : []).map((a: unknown) => String(a || "").slice(0, 120)).slice(0, 6);
      const msg = await client.beta.messages.create({
        model: "claude-opus-5-5", max_tokens: 6000,
        betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
        output_config: { effort: "low", format: { type: "json_schema", schema: EMAIL_SCHEMA } },
        system: EMAIL_SYSTEM,
        messages: [{ role: "user", content: `CLIENT FILTERS: ${JSON.stringify(cleanFilters(body.current || {}))}\n\nCONVERSATION:\n${scrub(convoText(body.conversation), avoid) || "(none)"}\n\nQUESTION: ${scrub(question, avoid)}\n\nLENDERS TO EMAIL: ${lenders.map((l: Any) => l.lender + (l.why ? ` (${l.why})` : "")).join("; ")}` }],
      });
      if (msg.stop_reason === "refusal" || msg.stop_reason === "max_tokens") return send({ error: "no_answer" }, 502);
      const out = JSON.parse(msg.content.map((b: Any) => b.type === "text" ? b.text : "").join(""));
      const clean = (t: unknown, n: number) => scrub(String(t || ""), avoid).slice(0, n);
      const per: Record<string, string> = {};
      for (const x of Array.isArray(out.per_lender) ? out.per_lender : []) {
        const l = lenders.find((y: Any) => y.lender.toLowerCase() === String(x?.lender || "").trim().toLowerCase());
        if (l) per[l.lender] = clean(x.line, 400);
      }
      const r = { subject: clean(out.subject, 120), scenario: clean(out.scenario, 2000), question: clean(out.question, 800), per_lender: per };
      return send({ ...r, flags: privacyFlags(`${r.subject}\n${r.scenario}\n${r.question}\n${Object.values(per).join("\n")}`), usage: { input: msg.usage.input_tokens, output: msg.usage.output_tokens } });
    }
    return send({ error: "bad_mode" }, 400);
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return send({ error: "busy" }, 429);
    if (e instanceof Anthropic.AuthenticationError) return send({ error: "bad_key" }, 503);
    if (e instanceof Anthropic.APIError) return send({ error: "ai_error", status: e.status, detail: String(e.message || "").slice(0, 300) }, 502);
    return send({ error: "ai_error", detail: String(e).slice(0, 200) }, 502);
  }
});
