import csv
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FIELDS = ["鄉鎮市區", "交易標的", "建物型態", "交易年月日", "總價元",
          "建物移轉總面積平方公尺", "車位移轉總面積平方公尺", "車位總價元",
          "交易筆棟數", "備註"]

class ImportTest(unittest.TestCase):
    def test_aggregate_and_exclusions(self):
        row = ["西屯區", "房地(土地+建物)", "住宅大樓(11層含以上有電梯)",
               "1150101", "10000000", "100", "0", "0", "土地1建物1車位0", ""]
        with tempfile.TemporaryDirectory() as tmp:
            source, output = Path(tmp)/"input.csv", Path(tmp)/"out.json"
            with source.open("w", encoding="utf-8-sig", newline="") as f:
                writer = csv.writer(f)
                writer.writerow(FIELDS + ["編號"])
                for price in [10000000, 11000000, 12000000, 13000000, 14000000]:
                    copy = row.copy()
                    copy[4] = str(price)
                    writer.writerow(copy + [str(price)])
                for index, value in [(0, "南屯區"), (3, "1150230"), (9, "特殊,交易"), (4, "nan")]:
                    copy = row.copy()
                    copy[index] = value
                    writer.writerow(copy + ["excluded-" + str(index)])
                copy = row.copy()
                copy[1], copy[4], copy[5], copy[6], copy[7] = "房地(土地+建物)+車位", "14000000", "120", "20", "2000000"
                writer.writerow(copy + ["parking"])
            subprocess.run(["python3", str(ROOT/"scripts/import-market-pilot.py"), str(source),
                            "--updated", "2026-03-01", "--output", str(output)], check=True)
            result = json.loads(output.read_text())["years"][0]
            self.assertEqual(result["sampleCount"], 6)
            self.assertAlmostEqual(result["weightedMeanPerPing"], 120000 * 400 / 121)
            self.assertAlmostEqual(result["medianPerPing"], 120000 * 400 / 121)

    def test_official_identity_and_no_disclosure(self):
        base = ["西屯區", "房地(土地+建物)", "住宅大樓(11層含以上有電梯)",
                "1140101", "10000000", "100", "0", "0", "土地1建物1車位0", ""]
        with tempfile.TemporaryDirectory() as tmp:
            source, output = Path(tmp)/"input.csv", Path(tmp)/"out.json"
            command = ["python3", str(ROOT/"scripts/import-market-pilot.py"), str(source),
                       "--updated", "2025-12-31", "--output", str(output)]
            def run(rows):
                with source.open("w", encoding="utf-8-sig", newline="") as f:
                    writer = csv.writer(f)
                    writer.writerow(FIELDS + ["編號", "土地位置建物門牌"])
                    writer.writerows(rows)
                return subprocess.run(command, capture_output=True)
            unique = [base + [f"fixture-{i}", "private-marker"] for i in range(5)]
            self.assertEqual(run(unique[:4] + [unique[0]]).returncode, 0)
            self.assertEqual(json.loads(output.read_text())["years"], [])
            self.assertEqual(run(unique + [unique[0]]).returncode, 0)
            prior = output.read_text()
            self.assertEqual(json.loads(prior)["years"][0]["sampleCount"], 5)
            self.assertNotIn("fixture", prior)
            self.assertNotIn("private-marker", prior)
            conflict = unique[0].copy()
            conflict[4] = "10200000"
            for bad in [conflict, base + ["", "private-marker"]]:
                result = run(unique + [bad])
                self.assertNotEqual(result.returncode, 0)
                self.assertNotIn(b"private-marker", result.stderr)
                self.assertEqual(output.read_text(), prior)

if __name__ == "__main__":
    unittest.main()
