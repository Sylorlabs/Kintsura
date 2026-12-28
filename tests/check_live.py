"""All documented recipes must produce independently compilable programs."""
from pathlib import Path
import json
import os
import subprocess as sp
import tempfile

root = Path(__file__).resolve().parents[1]
compiler = os.environ.get('ZNC',root.parent/'Sylor/zag-poc/znc')
cli = root / 'tools/materials.py'
recipes = json.loads(sp.check_output([cli, '--live', '--json']))
if not {'clear', 'gel', 'molasses', 'enamel'}.issubset({r['name'] for r in recipes}):
    raise RuntimeError('Missing live recipe')
with tempfile.TemporaryDirectory(dir=root) as tmp:
    for entry in recipes:
        name = entry['name']
        code = sp.check_output([cli, name, '--live'])
        src = Path(tmp)/(name+'.syl')
        src.write_bytes(code)
        exe = Path(tmp)/name
        sp.run([compiler, src.relative_to(root), '--no-zagd', '--analyze-strict', '-o', exe], cwd=root,check=True)
        sp.run([exe], cwd=root, check=True)
        print('PASS', name, flush=True)
