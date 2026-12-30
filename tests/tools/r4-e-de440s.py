"""Generate a reference-only Jie table with a local DE440s kernel and Skyfield 1.54."""
import argparse
import csv
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from skyfield.api import load, load_file
from skyfield.framelib import ecliptic_frame

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("kernel", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()

timescale = load.timescale(builtin=True)
with (root / "fixtures/r4-c/jie-reference.csv").open() as source:
    references = [row for row in csv.DictReader(source) if 1900 <= int(row["year"]) <= 2100]

eph = load_file(str(args.kernel))
earth, sun = eph["earth"], eph["sun"]
center = np.array([
    timescale.from_datetime(datetime.fromisoformat(row["astronomyEngineIso"])).tt for row in references
])
target = np.array([(285 + (int(row["month"]) - 1) * 30) % 360 for row in references])
lo, hi = center - 0.02, center + 0.02


def difference(tt):
    t = timescale.tt_jd(tt)
    sun_apparent = earth.at(t).observe(sun).apparent()
    longitude = sun_apparent.frame_latlon(ecliptic_frame)[1].degrees
    return (longitude - target + 180) % 360 - 180


assert (difference(lo) < 0).all() and (difference(hi) > 0).all(), "Every bracket must contain a root"
for _ in range(22):
    mid = (lo + hi) / 2
    positive = difference(mid) >= 0
    hi = np.where(positive, mid, hi)
    lo = np.where(positive, lo, mid)
with args.output.open("w", newline="") as output:
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(["year", "month", "de440sIso", "scale", "modeledUt1Iso"])
    for row, t in zip(references, timescale.tt_jd((lo + hi) / 2), strict=True):
        modeled_ut1 = datetime.fromtimestamp((t.ut1 - 2440587.5) * 86400, timezone.utc)
        if int(row["year"]) < 1972:
            clock = modeled_ut1
            scale = "UT1"
        else:
            clock = t.utc_datetime()
            scale = "UTC"
        writer.writerow([
            row["year"], row["month"], clock.isoformat(timespec="milliseconds").replace("+00:00", "Z"), scale,
            modeled_ut1.isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        ])
