"""Stage a reviewed incremental official source set; never writes src/data or downloads.
Retain raw ZIPs privately; publish only aggregate data after independent review.
Usage: python3 scripts/data5-stage-market.py OLD_ZIPS NEW_ZIPS STAGE --retrieved DATE --cutoff DATE
"""
import argparse
import datetime as dt
import hashlib
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def source_set(old, new, previous, allow_replace):
    sources, changes = {}, []
    for season, expected in previous.items():
        if not re.fullmatch(r"1\d\dS[1-4]", season):
            raise ValueError("Invalid reviewed season")
        path = old / (season + ".zip")
        if not path.is_file() or digest(path) != expected:
            raise ValueError("Missing or changed reviewed archive " + season)
        sources[season] = path
    replaced = set()
    for path in sorted(new.glob("*.zip")):
        season = path.stem
        if not re.fullmatch(r"1\d\dS[1-4]", season) or path.stat().st_size > 100_000_000:
            raise ValueError("Invalid incoming archive")
        current = digest(path)
        before = previous.get(season)
        if current == before:
            continue
        if before:
            if season not in allow_replace:
                raise ValueError("Source correction requires approval: " + season)
            replaced.add(season)
        sources[season] = path
        changes.append({"season": season, "previous": before, "current": current})
    if replaced != set(allow_replace):
        raise ValueError("Replacement authorization does not match incoming changes")
    if not changes:
        raise ValueError("No source changes; do not create duplicate version")
    return sources, changes


def main():
    p = argparse.ArgumentParser()
    p.add_argument("old", type=Path)
    p.add_argument("new", type=Path)
    p.add_argument("stage", type=Path)
    p.add_argument("--previous-lock", type=Path, default=ROOT / "src/data/history-lock.json")
    p.add_argument("--retrieved", type=dt.date.fromisoformat, required=True)
    p.add_argument("--cutoff", type=dt.date.fromisoformat, required=True)
    p.add_argument("--allow-replace", action="append", default=[])
    args = p.parse_args()
    prior = json.loads(args.previous_lock.read_text())
    if not dt.date.fromisoformat(prior["cutoff"]) <= args.cutoff <= args.retrieved:
        raise ValueError("Cutoff regressed or was later than retrieval")
    if args.retrieved < dt.date.fromisoformat(prior["retrieved"]):
        raise ValueError("Retrieval date regressed")
    dest = args.stage.resolve()
    if dest.is_relative_to(ROOT) or dest.exists():
        raise ValueError("Use an absent private staging location outside the repository")
    sources, changes = source_set(args.old, args.new, prior["archives"], args.allow_replace)
    dest.parent.mkdir(parents=True, exist_ok=True)
    # Private, atomic staging. No partial dataset on failure. Safe to retry after correcting inputs.
    with tempfile.TemporaryDirectory(dir=dest.parent, prefix=".data5-stage-") as temp:
        tmp = Path(temp)
        archives = tmp / "archives"
        archives.mkdir()
        for season, source in sources.items():
            shutil.copyfile(source, archives / (season + ".zip"))
        output = tmp / "aggregate"
        subprocess.run([sys.executable, str(ROOT / "scripts/aggregate-national-sales.py"),
                        str(archives), str(output), "--review", "--cutoff", args.cutoff.isoformat(),
                        "--retrieved", args.retrieved.isoformat()], cwd=ROOT, check=True)
        lock = json.loads((output / "history-lock.json").read_text())
        if set(lock["archives"]) != set(sources):
            raise ValueError("Importer changed source set")
        expected_hashes = dict(prior["archives"])
        expected_hashes.update({change["season"]: change["current"] for change in changes})
        if lock["archives"] != expected_hashes:
            raise ValueError("Archive changed during staging")
        for city, checksum in lock["files"].items():
            code = next(k for k, v in lock["cities"].items() if v == city)
            if digest(output / (code + ".json")) != checksum:
                raise ValueError("Output checksum mismatch")
        (output / "data5-review.json").write_text(json.dumps({
            "status": "pending-manual-review",
            "previousLockSha256": digest(args.previous_lock),
            "changedArchives": changes,
            "newLockSha256": digest(output / "history-lock.json"),
            "cutoff": args.cutoff.isoformat(), "retrieved": args.retrieved.isoformat(),
        }, indent=2) + "\n")
        output.rename(dest)
    print("Staged verified candidate (not published):", dest)


if __name__ == "__main__":
    main()
