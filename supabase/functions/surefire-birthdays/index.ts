// Supabase Edge Function: surefire-birthdays (staff only)
// birthdays.html reads an Arive report CSV in the browser (Primary Borrower Birthday / Co-Borrower Birthday hold the full
// date of birth; Arive's Zapier app only sends month and day). Staff tick the people to update and press Update; the page
// posts them here, and this function passes each one to a Zapier catch hook (Zap "Arive report birthdays to Surefire"),
// whose only action is Surefire "Create Contact" with Email, First Name, Last Name and Birthday and NO product, so it
// updates the contact with that email (Surefire upserts by email) and never makes a deal.
//
// Nothing is stored: no table, no log of birthdays. The hook URL stays in a secret so it isn't in the public page.
// Deploy with Verify JWT OFF (the browser's CORS preflight carries no token); the staff check below does the gatekeeping.
// Secret: ZAPIER_BIRTHDAY_HOOK = the Zap's catch hook URL (https://hooks.zapier.com/hooks/catch/...).
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const ALLOWED_ORIGINS = ["https://compare.thatmortgagecouple.com", "http://localhost:8765"];
const cors = (origin: string | null) => ({
  "Access-Control-Allow-Origin": origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});

// deno-lint-ignore no-explicit-any
type Any = any;
const str = (v: unknown) => (v == null ? "" : String(v).trim());
export const MAX_ROWS = 300;

// "1989-05-26" -> "05/26/1989" (the format the other Zaps already send Surefire). Rejects impossible dates,
// years before 1900, and anyone under 16.
export function usBirthday(iso: string, now = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(iso));
  if (!m) return "";
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return "";
  if (y < 1900 || y > now.getUTCFullYear() - 16) return "";
  return `${m[2]}/${m[3]}/${m[1]}`;
}
export const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

export function cleanRow(r: Any) {
  const email = str(r?.email).toLowerCase();
  const birthday = usBirthday(str(r?.birthday));
  if (!validEmail(email) || !birthday) return null;
  return {
    email, birthday,
    firstName: str(r?.firstName).slice(0, 60), lastName: str(r?.lastName).slice(0, 60),
    ariveLoanId: str(r?.loanId).replace(/[^\w-]/g, "").slice(0, 20),
    role: r?.role === "co" ? "Co-Borrower" : "Borrower",
  };
}

async function staffOnly(req: Request) {
  const auth = req.headers.get("Authorization") || "";
  if (!/^Bearer\s+\S+/.test(auth)) return false;
  const publicKey = Deno.env.get("SUPABASE_ANON_KEY") || "sb_publishable_8lBhstmey8uIbNnJelcbqQ_H8WpOHKT";
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, publicKey, { global: { headers: { Authorization: auth } } });
  const { data, error } = await sb.rpc("is_staff");
  return !error && data === true;
}

export async function handle(req: Request, deps: { isStaff: (r: Request) => Promise<boolean>; hook: string; post: (url: string, body: unknown) => Promise<boolean> }) {
  const origin = req.headers.get("Origin"), headers = { ...cors(origin), "Content-Type": "application/json" };
  const send = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return send({ error: "method" }, 405);
  let body: Any;
  try { body = await req.json(); } catch { return send({ error: "bad_json" }, 400); }
  if (!(await deps.isStaff(req))) return send({ error: "not_staff" }, 403);
  if (!/^https:\/\/hooks\.zapier\.com\/hooks\/catch\//.test(deps.hook)) return send({ error: "not_configured" }, 503);
  const rows = Array.isArray(body?.rows) ? body.rows : [];
  if (!rows.length) return send({ error: "no_rows" }, 400);
  if (rows.length > MAX_ROWS) return send({ error: "too_many", max: MAX_ROWS }, 400);
  const results: { email: string; ok: boolean; reason?: string }[] = [];
  const seen = new Set<string>();
  for (const raw of rows) {
    const r = cleanRow(raw);
    if (!r) { results.push({ email: str(raw?.email), ok: false, reason: "invalid" }); continue; }
    if (seen.has(r.email)) { results.push({ email: r.email, ok: false, reason: "duplicate" }); continue; }
    seen.add(r.email);
    let ok = false;
    try { ok = await deps.post(deps.hook, { ...r, source: "arive-report" }); } catch { ok = false; }
    results.push({ email: r.email, ok, reason: ok ? undefined : "zapier" });
  }
  return send({ sent: results.filter((x) => x.ok).length, results });
}

if (import.meta.main) Deno.serve((req) => handle(req, {
  isStaff: staffOnly,
  hook: Deno.env.get("ZAPIER_BIRTHDAY_HOOK") ?? "",
  post: async (url, body) => { const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); await r.body?.cancel(); return r.ok; },
}));
