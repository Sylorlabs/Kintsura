"""Package the WebGL study and full-detail assets for a static host."""
import argparse
import json
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[1]
FILES = ['cranium.bin', 'cortex.bin', 'hind.bin', 'cast.bin', 'base.bin',
         'left.bin', 'right.bin', 'credits.txt']


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('assets', type=Path)
    parser.add_argument('output', type=Path, help='new or empty folder')
    parser.add_argument('--module-only', action='store_true')
    args = parser.parse_args()
    missing = [name for name in FILES if not (args.assets / name).is_file()]
    if missing:
        parser.error('missing study files: ' + ', '.join(missing))
    dest = args.output
    if dest.exists() and (not dest.is_dir() or any(dest.iterdir())):
        parser.error('choose a new or empty output folder')
    shaders = [(ROOT / 'render' / ('surface.' + ext)).read_bytes().decode('utf-8')
               for ext in ('vert', 'frag')]
    module = (ROOT / 'web/surface.mjs').read_text(encoding='utf-8')
    header = "import {loadShaders} from './shaders.mjs';"
    if not module.startswith(header):
        parser.error('unexpected shader import in web/surface.mjs')
    module = 'const loadShaders = () => ' + json.dumps(shaders) + ';' + module[len(header):]
    dest.mkdir(parents=True, exist_ok=True)
    for name in FILES:
        shutil.copyfile(args.assets / name, dest / name)
    if not args.module_only:
        shutil.copyfile(ROOT / 'web/index.html', dest / 'index.html')
    shutil.copyfile(ROOT / 'LICENSE', dest / 'LICENSE')
    (dest / 'surface.mjs').write_text(module, encoding='utf-8')
    print(f'Prepared {dest}/surface.mjs')


if __name__ == '__main__':
    main()
