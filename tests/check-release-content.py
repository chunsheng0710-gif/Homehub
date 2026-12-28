"""Stop release if fictional properties or unverified sample photos are bundled."""
import json
import re
from pathlib import Path


def scan(root: Path, markers: set[str]):
    for folder in ("public", "server"):
        count = 0
        for path in (root / folder).rglob("*"):
            if not path.is_file() or "node_modules" in path.parts:
                continue
            if re.fullmatch(r"p[1-6]\.jpg", path.name, re.I):
                raise ValueError(f"Unverified image at {path}")
            if path.suffix not in {".mjs", ".js", ".json", ".html"}:
                continue
            count += 1
            body = path.read_text(encoding="utf-8")
            body = re.sub(r"\\u([0-9a-fA-F]{4})", lambda m: chr(int(m[1], 16)), body)
            if any(marker in body for marker in markers):
                raise ValueError(f"Fixture content reached {path}")
        if not count:
            raise ValueError(f"Missing {folder} build")


if __name__ == "__main__":
    titles = re.findall(r'title:\s*"([^"]+)"', Path("src/data/listings.ts").read_text())
    agents = re.findall(r'name:\s*"([^"]+)"', Path("src/data/agents.ts").read_text())
    if not titles or not agents:
        raise ValueError("Reconcile fixture catalog before publishing")
    markers = set(titles + agents)
    for asset in Path("src/assets").glob("p[1-6].jpg.asset.json"):
        markers.add(json.loads(asset.read_text())["url"])
    scan(Path(".output"), markers)
    print("PASS: production bundles exclude sample listings, agents and photo references")
