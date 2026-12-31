// Run: node tests/chat-ssn.test.js   (free: no AI, no network)
// Social Security numbers never leave the website chat, however they're typed, and ordinary numbers stay.
// Every number here is made up. Also checks that the page, the staff preview and the server use the same filter.
const fs = require("fs"), path = require("path");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
let fail = 0; const ok = (c, m) => { if (!c) fail++; console.log(c ? "ok  " : "FAIL", m); };
const block = (f) => {
  const s = read(f), a = s.indexOf("const SSN = "), b = s.indexOf("\n});", a);
  return s.slice(a, b + 4).replace("export ", "").replace(/: (unknown|string|number)\b/g, "");
};
const web = block("chat.html");
ok(web.length > 100 && web === block("ask.html"), "chat page and staff preview: same filter");
ok(web === block("supabase/functions/draft-reader/index.ts"), "chat page and server: same filter");
const noSsn = new Function(web + "; return noSsn;")();
for (const t of ["123-45-6789", "123 45 6789", "123456789", "123.45.6789", "123/45/6789", "123–45–6789", "123 - 45 - 6789", "123-456789", "912 70 1234",
  "my social is 123456789.", "SSN:123 45 6789, credit 700", "ssn123456789", "(123456789)", "#123-45-6789"]) {
  const r = noSsn(t, "[removed]"); ok(r.includes("[removed]") && !/6789|1234/.test(r), `removed: ${t} -> ${r}`);
}
for (const t of ["$450,000", "450000", "$1,250,000.00", "$123456789", "$ 123456789", "123,456,789", "I make 8500 a month and owe 350000", "303-555-0123", "(303) 555-0123", "303 555 0123",
  "3035550123", "13035550123", "+1 303 555 0123", "80124-1234", "80124 1234", "80124", "700 450000", "price 500000 down 25000", "12/31/2026", "credit 740 12/2026", "6.875% for 30 years", "0.123456789", "620 to 679", "700\n20\n5000"])
  ok(noSsn(t, "[removed]") === t, `kept: ${JSON.stringify(t)}`);
ok(!/\\b\\d\{3\}-\\d\{2\}-\\d\{4\}\\b/.test(read("chat.html") + read("ask.html") + read("supabase/functions/draft-reader/index.ts")), "no leftover dashes-only filter");
console.log(fail ? `${fail} FAILED` : "All passed"); process.exit(fail ? 1 : 0);
