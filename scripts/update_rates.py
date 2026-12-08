"""Updates rates.json with Freddie Mac's latest weekly averages (Primary Mortgage Market Survey).
Source: FRED series MORTGAGE30US and MORTGAGE15US (Freddie Mac's own numbers, republished by the St. Louis Fed).
Only the "pmms" part of rates.json changes; the margins are David's and are never touched here.
Usage: python3 scripts/update_rates.py [--dry-run]"""
import csv, io, json, sys, urllib.request
from datetime import date

def latest(series):
    url = f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={series}"
    req = urllib.request.Request(url, headers={"User-Agent": "rates-updater"})
    with urllib.request.urlopen(req, timeout=30) as r:
        rows = [row for row in csv.reader(io.StringIO(r.read().decode())) if len(row) == 2]
    for d, v in reversed(rows[1:]):
        try:
            return d, round(float(v), 2)
        except ValueError:
            continue
    raise SystemExit(f"No numbers in {series}")

d30, y30 = latest("MORTGAGE30US")
d15, y15 = latest("MORTGAGE15US")
if d30 != d15:
    raise SystemExit(f"30-year ({d30}) and 15-year ({d15}) dates differ; try again later")
if not (2 < y30 < 15 and 2 < y15 < 15):
    raise SystemExit(f"Numbers look wrong: {y30}, {y15}")
if (date.today() - date.fromisoformat(d30)).days > 14:
    print(f"::warning::Latest average is from {d30}")

path = "rates.json"
data = json.load(open(path))
old = data["pmms"]
print(f"Was {old}; Freddie Mac week of {d30}: 30-year {y30}%, 15-year {y15}%")
if old.get("asof", "") > d30:
    raise SystemExit("rates.json already has a newer week")
data["pmms"] = {"asof": d30, "y30": y30, "y15": y15}
if "--dry-run" in sys.argv:
    print("Dry run: rates.json not changed")
else:
    with open(path, "w") as f:
        json.dump(data, f, indent=2)
        f.write("\n")
