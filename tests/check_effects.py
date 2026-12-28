"""Run the native offscreen workloads and optionally enforce a p95 budget."""
import argparse
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]


def run(*args):
    result = subprocess.run(args, cwd=ROOT, stdout=subprocess.PIPE, text=True)
    print(result.stdout, end='', flush=True)
    result.check_returncode()
    return result.stdout


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('assets', type=Path, help='full study meshes')
    parser.add_argument('--require-fps', type=int, choices=(30, 60, 90, 120))
    opts = parser.parse_args()
    run('demo/build_effects.sh', '--test')
    run('demo/build_batch.sh', '--test')
    fur = run('demo/build_effects.sh', '--bench')
    batch = run('demo/build_batch.sh', '--bench')
    study = run('demo/build_gpu.sh', '--retained', str(opts.assets.resolve()), '1080p')
    if 'PASS 16 RGBA frames' not in study:
        raise SystemExit('Missing frame comparison')
    missed = []
    for output, prefix, frames in [
        (fur, 'one pressing', 60),
        (batch, '1000 visible moving effects, diameter 36 at 1920x1080', 90),
        (batch, '1000 visible moving effects, diameter 96 at 1920x1080', 90),
        (study, 'retained', 30),
        (study, 'orbit', 30),
    ]:
        row = re.search(rf'^{re.escape(prefix)} frames {frames} mean_us (\d+) p95_us (\d+) max_us (\d+) over_33ms (\d+)$',output,re.M)
        if not row:
            raise SystemExit(f'Missing timing for {prefix}')
        mean, p95, worst, count = map(int,row.groups())
        if not (0 < mean <= worst and 0 < p95 <= worst and count <= frames):
            raise SystemExit(f'Invalid timing for {prefix}')
        if opts.require_fps and p95 * opts.require_fps > 1_000_000:
            missed.append(prefix)
    if missed:
        raise SystemExit(f'Missed {opts.require_fps} fps p95 budget for ' + ', '.join(missed))
    if opts.require_fps:
        print(f'All five warm workloads met the {opts.require_fps} fps p95 budget.')


if __name__ == '__main__':
    main()
