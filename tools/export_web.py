"""Export the full Kintsura web toolkit without a page or application shell."""
import argparse
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / 'web'
FINISHES = ('molasses', 'gel', 'coral', 'emerald', 'enamel', 'graphite')


def bake():
    subprocess.run(['tools/run_matter.sh', '--web'], cwd=ROOT, check=True)
    source = (ROOT / 'out/flow-web.js').read_text()
    prefix, start, rest = source.partition('(() => {')
    body, end, tail = rest.partition('window.Flow = {Field, defaults};')
    if not start or not end or tail.strip() != '})();':
        raise ValueError('unexpected flow-web.js wrapper')
    target = WEB / 'materials'
    (target / 'flow.mjs').write_text(prefix + body.lstrip() + 'export {Field, defaults};\n')
    for name in FINISHES:
        shutil.copy(ROOT / 'out' / (name + '.kint'), target / 'assets')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('assets', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--bake', action='store_true', help='refresh checked-in native fluid data first')
    args = parser.parse_args()
    if args.bake:
        bake()
    subprocess.run([sys.executable, ROOT / 'tools/export_surface.py', args.assets,
                    args.output, '--module-only'], check=True)
    for name in ('widgets', 'materials'):
        shutil.copytree(WEB / name, args.output / name)
    shutil.copy(WEB / 'materials.mjs', args.output)
    print(f'Prepared {args.output}/materials.mjs')


if __name__ == '__main__':
    main()
