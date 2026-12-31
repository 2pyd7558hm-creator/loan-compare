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
for (const f of ["compare-homes.js", "lender-match.js", "supabase/functions/lender-ask/index.ts"]) ok(web === block(f), `same filter: ${f}`);
const noSsn = new Function(web + "; return noSsn;")();
for (const t of ["123-45-6789", "123 45 6789", "123456789", "123.45.6789", "123/45/6789", "123–45–6789", "123 - 45 - 6789", "123-456789", "912 70 1234",
  "my social is 123456789.", "SSN:123 45 6789, credit 700", "ssn123456789", "(123456789)", "#123-45-6789"]) {
  const r = noSsn(t, "[removed]"); ok(r.includes("[removed]") && !/6789|1234/.test(r), `removed: ${t} -> ${r}`);
}
for (const t of ["$450,000", "450000", "$1,250,000.00", "$123456789", "$ 123456789", "123,456,789", "I make 8500 a month and owe 350000", "303-555-0123", "(303) 555-0123", "303 555 0123",
  "3035550123", "13035550123", "+1 303 555 0123", "80124-1234", "80124 1234", "80124", "700 450000", "price 500000 down 25000", "12/31/2026", "credit 740 12/2026", "6.875% for 30 years", "0.123456789", "620 to 679", "700\n20\n5000"])
  ok(noSsn(t, "[removed]") === t, `kept: ${JSON.stringify(t)}`);
// Compare homes: listing, MLS and parcel numbers and web addresses stay; a Social Security number next to them doesn't
const homes = (f) => { const x = read(f), a = x.indexOf("const HOME_IDS = "), b = x.indexOf('join("");', a) + 9; return x.slice(a, b).replace("export ", "").replace(/: (unknown|string)\b/g, ""); };
ok(homes("compare-homes.js") === homes("supabase/functions/draft-reader/index.ts"), "Compare homes page and server: same listing rule");
const noSsnHome = new Function(web + homes("compare-homes.js") + "; return noSsnHome;")();
for (const t of ["MLS #123456789", "MLS# 202512345", "MLS®: 202512345", "Source: IRES MLS #: 1023456", "Listing ID: 123456789", "MLS Number\n202512345", "Parcel number: 123456789", "Parcel number 123-45-6789", "APN: 123456789",
  "https://www.zillow.com/homedetails/1190-Willow-Ln/123456789_zpid/", "www.redfin.com/CO/Erie/home/123456789", "1190 Willow Ln, Erie, CO 80516", "1190 Willow Ln, Erie, CO 80516-1234", "8375 Willow St Suite 300, Lone Tree, CO 80124",
  "$510,000 4 bd 3 ba 2,450 sqft", "4 3 2450", "Taxes $3,480 (2025)", "HOA $45/mo", "Built in 2024, lot 6,534 sqft", "Call 303-555-0123", "3035550123", "10/12/2026 Listed $510,000"])
  ok(noSsnHome(t, "[removed]") === t, `listing kept: ${JSON.stringify(t)}`);
for (const t of ["my social is 123-45-6789", "Love the listing. My SSN is 123 45 6789", "MLS 1023456, ssn 123456789", "property is great 123456789"])
  ok(!/6789/.test(noSsnHome(t, "[removed]")), `listing removed: ${t} -> ${noSsnHome(t, "[removed]")}`);
ok(!/\\b\\d\{3\}-\\d\{2\}-\\d\{4\}\\b/.test(read("chat.html") + read("ask.html") + read("supabase/functions/draft-reader/index.ts")), "no leftover dashes-only filter");
console.log(fail ? `${fail} FAILED` : "All passed"); process.exit(fail ? 1 : 0);
