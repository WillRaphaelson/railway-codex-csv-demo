import csv
import json
from pathlib import Path
import sys

if len(sys.argv) != 2:
    sys.exit("Usage: python3 codex/csv-demo/verify.py PATH_TO_CSV")

releases = json.loads(Path(__file__).with_name("releases.json").read_text(encoding="utf-8"))
expected = [["version", "summary"]] + [
    [release["version"], release["summary"]] for release in releases
]
with Path(sys.argv[1]).open(encoding="utf-8", newline="") as download:
    actual = list(csv.reader(download))

if actual != expected:
    print(f"Expected {len(releases)} records with 2 fields each.")
    print(f"Read {len(actual[1:])} records with field counts {[len(row) for row in actual[1:]]}.")
    sys.exit("CSV does not match the source release notes.")

print(f"CSV matches the source: {len(releases)} records with 2 fields each.")
