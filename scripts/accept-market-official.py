"""Download one official historical quarter in isolated CI; publish aggregates only."""
import hashlib
import json
import subprocess
import tempfile
import urllib.request
import zipfile
from pathlib import Path

URL = "https://plvr.land.moi.gov.tw/DownloadSeason?season=114S3&type=zip&fileName=lvr_landcsv.zip"
with tempfile.TemporaryDirectory() as tmp:
    folder = Path(tmp)
    archive = folder / "official.zip"
    with urllib.request.urlopen(URL, timeout=60) as response:
        if not response.geturl().startswith("https://plvr.land.moi.gov.tw/"):
            raise ValueError("Unexpected redirect")
        payload = response.read(100_000_001)
    if len(payload) > 100_000_000:
        raise ValueError("Archive too large")
    if hashlib.sha256(payload).hexdigest() != "a3b3b51c7cdc9b9790a51a78f232fb3875ca5e1ff2f12a32644109dd4ba962bc":
        raise ValueError("Official archive changed; review before publishing")
    archive.write_bytes(payload)
    with zipfile.ZipFile(archive) as z:
        entries = [i for i in z.infolist() if Path(i.filename).name.lower() == "b_lvr_land_a.csv"]
        if len(entries) != 1 or entries[0].file_size > 50_000_000:
            raise ValueError("Unexpected Taichung sale CSV")
        source = folder / "sale.csv"
        source.write_bytes(z.read(entries[0]))
    output = folder / "candidate.json"
    subprocess.run(["python3", "scripts/import-market-pilot.py", str(source),
                    "--updated", "2025-12-31", "--output", str(output)], check=True)
    result = json.loads(output.read_text())
    assert result["years"], "No eligible official samples"
    # Independent SQL aggregation of the original CSV, using exact decimal inputs.
    import csv
    import datetime
    import sqlite3
    from decimal import Decimal, InvalidOperation
    db = sqlite3.connect(":memory:")
    db.execute("CREATE TABLE sales (year TEXT, price REAL, area REAL)")
    with source.open(encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            if (row["鄉鎮市區"], row["建物型態"], row["備註"].strip()) != (
                "西屯區", "住宅大樓(11層含以上有電梯)", ""
            ):
                continue
            try:
                raw = row["交易年月日"]
                if len(raw) != 7 or not raw.isdigit():
                    continue
                date = datetime.date(int(raw[:3])+1911, int(raw[3:5]), int(raw[5:]))
                if date > datetime.date(2025, 12, 31):
                    continue
                price, area = Decimal(row["總價元"]), Decimal(row["建物移轉總面積平方公尺"])
                target = row["交易標的"]
                if target == "房地(土地+建物)+車位":
                    p, q = Decimal(row["車位總價元"]), Decimal(row["車位移轉總面積平方公尺"])
                    if not p.is_finite() or not q.is_finite() or p <= 0 or q <= 0:
                        continue
                    price, area = price-p, area-q
                elif target != "房地(土地+建物)" or not row["交易筆棟數"].endswith("車位0"):
                    continue
                if not price.is_finite() or not area.is_finite() or price <= 0 or area < 1:
                    continue
            except (ValueError, InvalidOperation):
                continue
            db.execute("INSERT INTO sales VALUES (?, ?, ?)", (str(date.year), float(price), float(area)))
    expected = db.execute("""
        WITH ranked AS (
          SELECT year, price, area, price/area*400/121 AS unit,
            ROW_NUMBER() OVER (PARTITION BY year ORDER BY price/area) AS rn,
            COUNT(*) OVER (PARTITION BY year) AS n
          FROM sales
        )
        SELECT year, COUNT(*), SUM(price)/SUM(area)*400/121,
          AVG(CASE WHEN rn IN ((n+1)/2,(n+2)/2) THEN unit END)
        FROM ranked GROUP BY year HAVING COUNT(*) >= 5 ORDER BY year
    """).fetchall()
    assert len(expected) == len(result["years"])
    import math
    for (year, count, mean, median), actual in zip(expected, result["years"]):
        assert (year, count) == (actual["year"], actual["sampleCount"])
        assert math.isclose(mean, actual["weightedMeanPerPing"], rel_tol=1e-10)
        assert math.isclose(median, actual["medianPerPing"], rel_tol=1e-10)
    print("PASS: independent SQLite aggregate cross-check", expected)
    if output.read_bytes() != Path("src/data/market-pilot.json").read_bytes():
        raise ValueError("Committed market snapshot differs from verified official aggregates")
    print("OFFICIAL archive SHA256:", hashlib.sha256(payload).hexdigest())
    print("OFFICIAL aggregate:", json.dumps(result, ensure_ascii=False))
