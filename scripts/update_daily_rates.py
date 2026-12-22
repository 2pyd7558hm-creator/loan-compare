"""Updates rates-daily.json: the average rate people locked each business day, by loan type, credit score and down payment.
Source: Optimal Blue Mortgage Market Indices (OBMMI), from FRED (St. Louis Fed). Copyrighted: the page that shows them names the source.
Used by loan-check.html to compare a Loan Estimate with the day it was written, not with today. No secrets, no client data.
Usage: python3 scripts/update_daily_rates.py [--dry-run]   (--dry-run prints the file instead of saving it)"""
import csv, io, json, sys, time, urllib.request
from datetime import date, timedelta

KEEP_DAYS = 150
SERIES = {
    "c30": "OBMMIC30YF", "c15": "OBMMIC15YF", "fha30": "OBMMIFHA30YF", "va30": "OBMMIVA30YF",
    # 30-year conforming: le80 = 20% down or more, gt80 = less; then the credit score range
    "le80_740": "OBMMIC30YFLVLE80FGE740", "le80_720": "OBMMIC30YFLVLE80FB720A739", "le80_700": "OBMMIC30YFLVLE80FB700A719",
    "le80_680": "OBMMIC30YFLVLE80FB680A699", "le80_620": "OBMMIC30YFLVLE80FLT680",
    "gt80_740": "OBMMIC30YFLVGT80FGE740", "gt80_720": "OBMMIC30YFLVGT80FB720A739", "gt80_700": "OBMMIC30YFLVGT80FB700A719",
    "gt80_680": "OBMMIC30YFLVGT80FB680A699", "gt80_620": "OBMMIC30YFLVGT80FLT680",
}
UA = {"User-Agent": "Mozilla/5.0 (compatible; tmc-rates-updater/1.0)", "Accept": "text/csv,*/*"}
start = (date.today() - timedelta(days=KEEP_DAYS)).isoformat()

def series(sid):
    url = f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={sid}&cosd={start}"
    for attempt in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                rows = list(csv.reader(io.StringIO(r.read().decode("utf-8-sig", "replace"))))
            break
        except Exception as e:
            print(f"{sid} attempt {attempt + 1}: {e!r}", file=sys.stderr)
            if attempt == 2: return {}
            time.sleep(5)
    out = {}
    for row in rows[1:]:
        try:
            if row[0] >= start and 2 < float(row[1]) < 15: out[row[0]] = round(float(row[1]), 3)
        except (ValueError, IndexError):
            continue  # holidays are blank
    return out

got = {k: series(s) for k, s in SERIES.items()}
empty = [k for k, v in got.items() if not v]
if empty: print("::warning::No numbers for " + ", ".join(empty), file=sys.stderr)
if len(empty) > 4 or not got["le80_740"]: raise SystemExit("Too many series missing; keeping the old file")
days = sorted({d for v in got.values() for d in v})
keys = list(SERIES)
text = json.dumps({"note": "Average locked rates by day. Source: Optimal Blue Mortgage Market Indices via FRED. Updated by scripts/update_daily_rates.py.",
                   "asof": days[-1], "keys": keys, "days": {d: [got[k].get(d) for k in keys] for d in days}}, separators=(",", ":")).replace('],"', '],\n"')
print(f"{len(days)} days, newest {days[-1]}", file=sys.stderr)
if (date.today() - date.fromisoformat(days[-1])).days > 7: print("::warning::The newest day is over a week old", file=sys.stderr)
if "--dry-run" in sys.argv: print(text)
else: open("rates-daily.json", "w").write(text + "\n")
