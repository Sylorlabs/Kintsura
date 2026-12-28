"""Run with python3 tests/check_optics_mutations.py. Set ZNC to override the compiler."""

import os
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory


ROOT = Path(__file__).resolve().parents[1]
ZNC = Path(os.environ.get("ZNC", ROOT.parent / "Sylor/zag-poc/znc")).resolve()
FIXTURE = "tests/w3_glass.syl"
GLASS = "render/glass.syl"
SDF = "render/sdf.syl"
SOURCES = ("sylor.mod", FIXTURE, GLASS, SDF, "render/hdr.syl", "core/math.syl", "core/alloc.syl")


def check(sources, name, expected=(), edits=()):
    # A fresh directory for every build keeps compiler caches and binaries
    # separate. All controls start with the same unmodified snapshot.
    with TemporaryDirectory(prefix="zag-optics-") as tmp:
        work = Path(tmp)
        files = sources.copy()
        for path, before, after in edits:
            if files[path].count(before) != 1:
                raise RuntimeError(f"{name}: expected one match in {path} for {before!r}")
            files[path] = files[path].replace(before, after)
        for path, text in files.items():
            (work / path).parent.mkdir(exist_ok=True)
            (work / path).write_text(text, encoding="utf-8")

        print(f"Building {name}", flush=True)
        exe = work / "glass"
        subprocess.run([ZNC, FIXTURE, "--no-zagd", "-o", exe], cwd=work, check=True)
        result = subprocess.run([exe], cwd=work, capture_output=True, text=True, timeout=60)
        failures = re.findall(r"^  FAIL ([0-9]+)$", result.stdout, re.MULTILINE)
        codes = set(map(int, failures))
        verdict = "FAIL" if expected else "PASS"
        summary = [f"W3-5 GLASS failures={len(failures)}", f"W3-5 GLASS: {verdict}"]
        if (result.returncode != int(bool(expected))
                or [line for line in result.stdout.splitlines() if line.strip()][-2:] != summary
                or not set(expected).issubset(codes)
                or (not expected and failures)):
            raise RuntimeError(
                f"{name}: expected {verdict} with assertions {list(expected)}, "
                f"got exit {result.returncode} and assertions {sorted(codes)}\n"
                f"{result.stdout[-1200:]}{result.stderr[-1200:]}"
            )
        print(f"PASS {name} · {len(failures)} failures, assertions {sorted(codes)}", flush=True)


def main():
    sources = {path: (ROOT / path).read_text(encoding="utf-8") for path in SOURCES}
    check(sources, "baseline")
    check(sources, "constant lens strength", (145,), (
        (GLASS, "thick * g.refr * lens_strength(g.ior)", "thick * g.refr * 0.42"),
    ))
    check(sources, "negative partial-coverage depth", (173,), (
        (GLASS, "m.max_d(0.0 - s.d, 0.5 * c)", "0.0 - s.d"),
    ))
    check(sources, "missing squircle root derivative", (210, 220), (
        (SDF, "m.pow_d(ax / f, n - 1.0)", "n * m.pow_d(ax, n - 1.0)"),
        (SDF, "m.pow_d(ay / f, n - 1.0)", "n * m.pow_d(ay, n - 1.0)"),
    ))


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, subprocess.SubprocessError) as error:
        sys.exit(f"Optics control failed: {error}")
