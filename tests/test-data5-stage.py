import importlib.util
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("stage", Path("scripts/data5-stage-market.py"))
stage = importlib.util.module_from_spec(spec)
spec.loader.exec_module(stage)


class StageTests(unittest.TestCase):
    def test_incremental_and_corrections(self):
        with tempfile.TemporaryDirectory() as t:
            old, new = Path(t) / "old", Path(t) / "new"
            old.mkdir()
            new.mkdir()
            previous = old / "115S1.zip"
            previous.write_bytes(b"fixture-old")
            lock = {"115S1": stage.digest(previous)}
            with self.assertRaisesRegex(ValueError, "No source changes"):
                stage.source_set(old, new, lock, [])
            (new / "115S1.zip").write_bytes(b"fixture-correction")
            with self.assertRaisesRegex(ValueError, "requires approval"):
                stage.source_set(old, new, lock, [])
            (new / "115S2.zip").write_bytes(b"fixture-new")
            result, changes = stage.source_set(old, new, lock, ["115S1"])
            self.assertEqual(set(result), {"115S1", "115S2"})
            self.assertEqual(len(changes), 2)
            previous.write_bytes(b"tampered")
            with self.assertRaisesRegex(ValueError, "changed reviewed"):
                stage.source_set(old, new, lock, ["115S1"])


if __name__ == "__main__":
    unittest.main()
