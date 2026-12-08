"""Updates rates.json with Freddie Mac's latest weekly averages (Primary Mortgage Market Survey).
Source: Freddie Mac's PMMS history file, or else FRED series MORTGAGE30US and MORTGAGE15US (the same numbers, republished by the St. Louis Fed).
Only the "pmms" part of rates.json changes; the margins are David's and are never touched here.
Usage: python3 scripts/update_rates.py [--dry-run]"""
import csv, io, json, sys, urllib.request
from datetime import date

UA = {"User-Agent": "Mozilla/5.0 (compatible; tmc-rates-updater/1.0)", "Accept": "text/csv,*/*"}

def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return r.read().decode("utf-8-sig", "replace")

def iso(d):
    d = d.strip()
    if "/" in d:
        m, day, y = d.split("/")
        return f"{int(y):04d}-{int(m):02d}-{int(day):02d}"
    return d

def from_freddie():
    # Freddie Mac's own history file: columns include date, pmms30, pmms15
    rows = list(csv.DictReader(io.StringIO(get("https://www.freddiemac.com/pmms/docs/PMMS_history.csv"))))
    for row in reversed(rows):
        row = {k.strip().lower(): (v or "").strip() for k, v in row.items() if k}
        try:
            return iso(row["date"]), round(float(row["pmms30"]), 2), round(float(row["pmms15"]), 2)
        except (KeyError, ValueError):
            continue
    raise ValueError("no numbers in Freddie Mac's file")

def from_fred():
    out = []
    for series in ("MORTGAGE30US", "MORTGAGE15US"):
        rows = [r for r in csv.reader(io.StringIO(get(f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={series}"))) if len(r) == 2]
        for d, v in reversed(rows[1:]):
            try:
                out.append((d, round(float(v), 2))); break
            except ValueError:
                continue
    (d30, y30), (d15, y15) = out
    if d30 != d15:
        raise ValueError(f"30-year ({d30}) and 15-year ({d15}) dates differ")
    return d30, y30, y15

for name, fn in (("Freddie Mac", from_freddie), ("FRED", from_fred)):
    try:
        d30, y30, y15 = fn()
        print(f"Source: {name}")
        break
    except Exception as e:
        print(f"{name} failed: {e!r}")
else:
    raise SystemExit("Both sources failed")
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
