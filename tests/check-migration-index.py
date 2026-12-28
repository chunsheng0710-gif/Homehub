# Repository inventory consistency only; Supabase history is the deployment authority.
import json
from pathlib import Path

directory = Path(__file__).resolve().parents[1] / "drizzle" / "migrations"
journal = json.loads((directory / "meta" / "_journal.json").read_text())
entries = journal["entries"]
tags = [entry["tag"] for entry in entries]
files = sorted(path.stem for path in directory.glob("*.sql"))
assert tags == files, "Migration index and SQL inventory differ"
assert [entry["idx"] for entry in entries] == list(range(len(entries)))
assert all(tag.startswith(f"{i:04d}_") for i, tag in enumerate(tags))
assert all(a["when"] < b["when"] for a, b in zip(entries, entries[1:]))
print(f"PASS: {len(tags)} numbered SQL migrations match repository index; no production connection")

# Candidate behavior and numbered production SQL must remain byte-equivalent apart from headers.
sources = [
    "drizzle/candidates/phase53-viewing-appointments.sql",
    "tests/database/viewing-workflow.sql",
    "tests/database/listing-rights-candidate.sql",
]
root = directory.parents[1]
expected = "\n".join((root / src).read_text().split("\n", 2)[2].rstrip() + "\n" for src in sources)
assert (directory / "0028_viewing_rights.sql").read_text().split("\n", 3)[3] == expected, "0028 differs from tested candidate DDL"
print("PASS: 0028 matches reviewed candidate DDL")
