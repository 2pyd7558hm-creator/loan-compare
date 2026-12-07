// Supabase Edge Function: lender-ask (staff only)
// The AI box on the staff Lender finder (lenders.html). Two steps, both for signed-in staff only:
//   mode "parse":  plain words about a client -> the finder's filters (score, value, loan, LTV, occupancy, state, situation tags)
//                  plus whether the question needs a written answer. The page then runs its own matcher on those filters.
//   mode "answer": the question + the keys ("lender|program") of the programs the page matched -> a short answer written
//                  only from those programs' saved details in the private lender_directory row.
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
- End with one short line reminding them to confirm on the lender's current guidelines before quoting a client.`;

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
  return { programs: Array.isArray(data.data?.programs) ? data.data.programs : [], details: data.data?.staff_details || {} };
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
  const question = typeof body?.question === "string" ? body.question.trim().slice(0, 1200) : "";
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
      if (!picked.length) return send({ answer: "No programs match these filters, so there's nothing in our notes to answer from. Try loosening a filter and ask again.", used: 0 });
      const recs = picked.map(({ p, d }) => {
        const r: Any = { lender: p.lender, program: p.program, status: p.status, fit: body.fits && Array.isArray(body.fits) ? body.fits.includes(`${String(p.lender).trim().toLowerCase()}|${String(p.program).trim().toLowerCase()}`) : undefined };
        for (const k of ["min_fico", "max_ltv", "max_cltv", "ltv_at_min_fico", "min_loan", "max_loan", "caps", "occ_caps", "tags", "occupancy", "states", "max_dti", "dti_std", "dti_type"]) if (p[k] != null) r[k] = p[k];
        for (const k of ["docs", "credit_seasoning", "min_dscr", "dti_notes", "notes"]) if (d[k] != null) r[k] = d[k];
        if (d.guideline_summary) r.guideline_summary = String(d.guideline_summary).slice(0, 1500);
        if (r.notes == null && p.notes) r.notes = p.notes;
        return r;
      });
      const scenario = JSON.stringify(cleanFilters(body.current || {}));
      const msg = await client.beta.messages.create({
        model: "claude-opus-5-5", max_tokens: 8000,
        betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
        output_config: { effort: "medium" },
        system: ANSWER_SYSTEM,
        messages: [{ role: "user", content: `CLIENT FILTERS: ${scenario}\n\nPROGRAMS (${recs.length} of ${keys.length} matched):\n${recs.map((r: Any) => JSON.stringify(r)).join("\n")}\n\nQUESTION: ${question}` }],
      });
      if (msg.stop_reason === "refusal" || msg.stop_reason === "max_tokens") return send({ error: "no_answer" }, 502);
      const text = msg.content.map((b: Any) => b.type === "text" ? b.text : "").join("").trim();
      return send({ answer: text.slice(0, 6000), used: recs.length, matched: keys.length, usage: { input: msg.usage.input_tokens, output: msg.usage.output_tokens } });
    }
    return send({ error: "bad_mode" }, 400);
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return send({ error: "busy" }, 429);
    if (e instanceof Anthropic.AuthenticationError) return send({ error: "bad_key" }, 503);
    if (e instanceof Anthropic.APIError) return send({ error: "ai_error", status: e.status, detail: String(e.message || "").slice(0, 300) }, 502);
    return send({ error: "ai_error", detail: String(e).slice(0, 200) }, 502);
  }
});
