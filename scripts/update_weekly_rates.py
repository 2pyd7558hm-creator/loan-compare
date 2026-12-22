"""Updates rates-weekly.json: the last 30 weeks of Freddie Mac's average 30-year and 15-year rates (Primary Mortgage Market Survey).
Used only on Stephanie's page (loan-checks.html), so she can see the average the week a Loan Estimate was written and how it has moved since.
Freddie Mac allows use "with proper attribution"; the page names it. No secrets, no client data.
Usage: python3 scripts/update_weekly_rates.py [--dry-run]   (--dry-run prints the file instead of saving it)"""
import csv, io, json, sys, time, urllib.request
from datetime import date

URL = "https://www.freddiemac.com/pmms/docs/PMMS_history.csv"
UA = {"User-Agent": "Mozilla/5.0 (compatible; tmc-rates-updater/1.0)", "Accept": "text/csv,*/*"}

def get():
    for attempt in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(URL, headers=UA), timeout=60) as r:
                return r.read().decode("utf-8-sig", "replace")
        except Exception as e:
            print(f"attempt {attempt + 1}: {e!r}", file=sys.stderr)
            if attempt == 2: raise SystemExit("Could not get Freddie Mac's file; keeping the old one")
            time.sleep(20)

def iso(d):
    if "/" not in d: return d
    m, day, y = d.split("/")
    return f"{int(y):04d}-{int(m):02d}-{int(day):02d}"

weeks = {}
for row in csv.DictReader(io.StringIO(get())):
    row = {k.strip().lower(): (v or "").strip() for k, v in row.items() if k}
    try:
        y30, y15 = float(row["pmms30"]), float(row["pmms15"])
        if 2 < y30 < 15 and 2 < y15 < 15: weeks[iso(row["date"])] = [round(y30, 2), round(y15, 2)]
    except (KeyError, ValueError):
        continue  # the oldest years have no 15-year average
keep = sorted(weeks)[-30:]
if len(keep) < 30: raise SystemExit("Too few weeks; keeping the old file")
if (date.today() - date.fromisoformat(keep[-1])).days > 14: print("::warning::The newest week is over two weeks old", file=sys.stderr)
text = json.dumps({"note": "Average weekly rates [30-year, 15-year]. Source: Freddie Mac, Primary Mortgage Market Survey. Updated by scripts/update_weekly_rates.py.",
                   "weeks": {d: weeks[d] for d in keep}}, separators=(",", ":")).replace('],"', '],\n"')
print(f"{len(keep)} weeks, newest {keep[-1]}", file=sys.stderr)
if "--dry-run" in sys.argv: print(text)
else: open("rates-weekly.json", "w").write(text + "\n")
