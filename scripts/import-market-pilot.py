"""Offline pilot: official Taichung completed-sale CSV (UTF-8 BOM), no network."""
import argparse
import csv
import datetime
import json
import hashlib
import tempfile
import math
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("csv", type=Path)
parser.add_argument("--updated", required=True)
parser.add_argument("--output", type=Path, required=True)
args = parser.parse_args()
updated = datetime.date.fromisoformat(args.updated).isoformat()
rows = []
seen = {}
with args.csv.open(encoding="utf-8-sig", newline="") as source:
    reader = csv.DictReader(source)
    required = {"鄉鎮市區", "交易標的", "建物型態", "交易年月日", "總價元",
                "建物移轉總面積平方公尺", "車位移轉總面積平方公尺", "車位總價元",
                "交易筆棟數", "備註", "編號"}
    if not required.issubset(reader.fieldnames or []):
        raise ValueError("Unexpected official CSV schema")
    if len(reader.fieldnames) != len(set(reader.fieldnames)):
        raise ValueError("Duplicate header")
    for row in reader:
        if row["鄉鎮市區"] != "西屯區" or row["交易標的"] not in (
            "房地(土地+建物)", "房地(土地+建物)+車位"
        ):
            continue
        if None in row or any(value is None for value in row.values()):
            raise ValueError("Incomplete official row")
        # Never identify sales by price, date or address. Keep comparison data in memory only.
        reference = row["編號"].strip()
        if not reference:
            raise ValueError("Missing official transaction reference")
        fingerprint = hashlib.sha256(json.dumps(row, sort_keys=True).encode()).digest()
        if reference in seen:
            if fingerprint != seen[reference]:
                raise ValueError("Conflicting versions require source review")
            continue
        seen[reference] = fingerprint
        if len(seen) > 50000:
            raise ValueError("Too many references")
        if row["備註"].strip():
            continue
        try:
            raw = row["交易年月日"]
            if len(raw) != 7 or not raw.isdigit():
                continue
            date = datetime.date(int(raw[:3]) + 1911, int(raw[3:5]), int(raw[5:])).isoformat()
            price = float(row["總價元"])
            area = float(row["建物移轉總面積平方公尺"])
            parking = "車位" in row["交易標的"]
            if parking:
                p = float(row["車位總價元"])
                a = float(row["車位移轉總面積平方公尺"])
                if not math.isfinite(p) or not math.isfinite(a) or p <= 0 or a <= 0:
                    continue
                price -= p
                area -= a
            elif not row["交易筆棟數"].endswith("車位0"):
                continue
            if not math.isfinite(price) or not math.isfinite(area) or price <= 0 or area < 1:
                continue
            if date > updated or row["建物型態"] != "住宅大樓(11層含以上有電梯)":
                continue
        except (ValueError, TypeError):
            continue
        rows.append({"county": "臺中市", "district": "西屯區", "buildingType": "住宅大樓",
                     "date": date, "price": price, "areaM2": area,
                     "parking": "none", "special": False})
        if len(rows) > 10000:
            raise ValueError("Pilot limit exceeded")
# Only publish aggregate statistics; never publish individual transaction rows.
groups = {}
for row in rows:
    groups.setdefault(row["date"][:4], []).append(row)
import statistics
result = []
for year, group in sorted(groups.items()):
    if len(group) < 5:
        continue
    result.append({"year": year, "sampleCount": len(group),
                   "weightedMeanPerPing": sum(r["price"] for r in group) / sum(r["areaM2"] for r in group) * 400 / 121,
                   "medianPerPing": statistics.median(r["price"] / r["areaM2"] * 400 / 121 for r in group)})
content = json.dumps({"updatedAt": updated, "years": result}, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
f = tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=args.output.parent, delete=False)
staging = Path(f.name)
try:
    with f:
        f.write(content)
    staging.replace(args.output)
finally:
    staging.unlink(missing_ok=True)
