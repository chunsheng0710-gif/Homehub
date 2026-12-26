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
    archive.write_bytes(payload)
    with zipfile.ZipFile(archive) as z:
        entries = [i for i in z.infolist() if Path(i.filename).name.lower() == "b_lvr_land_a.csv"]
        if len(entries) != 1 or entries[0].file_size > 50_000_000:
            raise ValueError("Unexpected Taichung sale CSV")
        source = folder / "sale.csv"
        source.write_bytes(z.read(entries[0]))
    output = Path("src/data/market-pilot.json")
    subprocess.run(["python3", "scripts/import-market-pilot.py", str(source),
                    "--updated", "2025-12-31", "--output", str(output)], check=True)
    result = json.loads(output.read_text())
    assert result["years"], "No eligible official samples"
    print("OFFICIAL archive SHA256:", hashlib.sha256(payload).hexdigest())
    print("OFFICIAL aggregate:", json.dumps(result, ensure_ascii=False))
