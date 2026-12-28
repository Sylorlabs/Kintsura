"""Compile the actual suggested Zag from every catalog entry in a clean directory."""
import json
import os
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
ZNC = os.environ.get('ZNC', ROOT.parent / 'zag/zag-poc/znc')
cli = ROOT / 'tools/materials.py'
items = json.loads(subprocess.check_output([cli, '--json']))
bad = subprocess.run([cli, 'tuf'], capture_output=True, text=True)
assert bad.returncode == 2 and 'turf' in bad.stderr
with TemporaryDirectory() as tmp:
    work = Path(tmp)
    for folder in ['core', 'render', 'zk']:
        shutil.copytree(ROOT / folder, work / folder)
    (work / 'demo').mkdir()
    code = ['@import("../core/math.zag") as m', '@import("../zk/material.zag") as mat',
            '@import("../render/glass.zag") as glass', '@import("../zk/presets.zag") as p',
            '@import("../render/hdr.zag") as hdr']
    for item in items:
        name = item['name']
        example = subprocess.check_output([cli, name, '--example'], text=True)
        (work / f'demo/{name}.zag').write_text(example)
        code.append(f'@import("{name}.zag") as e_{name}')
    code.append('fn main() i32 {')
    for i, item in enumerate(items):
        name = item['name']
        if item['reads_backdrop']:
            code.append(f'let g{i}: glass.Glass = e_{name}.custom(16.0, 8.0, 64.0, 32.0);')
            code.append(f'if (g{i}.x != 16.0 || g{i}.h != 32.0) {{ return {i+1}; }}')
        else:
            code.append(f'let a{i}: mat.Surface = e_{name}.custom(16.0, 8.0);')
            code.append(f'if (m.abs_d(m.v3_len(a{i}.normal) - 1.0) > 0.000001) {{ return {i+1}; }}')
    code.append("""
    let base: mat.Surface = p.molasses(49.0, 0.0);
    let hit: mat.Surface = p.ripple(49.0, 0.0, 0.0, 0.0, 0.5);
    let done: mat.Surface = p.ripple(49.0, 0.0, 0.0, 0.0, 3.0);
    if (m.v3_len(m.v3_sub(base.normal, hit.normal)) < 0.1) { return 20; }
    if (m.v3_len(m.v3_sub(base.normal, done.normal)) != 0.0) { return 21; }
    let sum: f64 = 0.0;
    let i: i32 = 0;
    while (i < 64) {
        let hot: mat.Surface = p.lava(i as f64, 3.0, 1.0);
        let off: mat.Surface = p.lava(i as f64, 3.0, 0.0);
        if (off.emission.x != 0.0) { return 22; }
        sum = sum + hot.emission.x;
        i = i + 1;
    }
    if (sum < 0.01) { return 23; }
    let clear: glass.Glass = p.liquid_glass(8.0, 8.0, 72.0, 40.0);
    let sea: glass.Glass = p.sea_glass(8.0, 8.0, 72.0, 40.0);
    let fb: hdr.Fb = hdr.fb_new(88, 56);
    hdr.fb_clear(&fb, 0.5, 0.5, 0.5);
    glass.paint(clear, &fb);
    let c: m.V3 = hdr.fb_get(&fb, 44, 28);
    hdr.fb_clear(&fb, 0.5, 0.5, 0.5);
    glass.paint(sea, &fb);
    let s: m.V3 = hdr.fb_get(&fb, 44, 28);
    let outside: m.V3 = hdr.fb_get(&fb, 2, 2);
    hdr.fb_free(&fb);
    if (s.y - s.x < 0.1 || m.abs_d(c.y-c.x) > 0.01 || outside.x != 0.5) { return 24; }
    return 0;
}
""")
    (work / 'demo/check.zag').write_text(chr(10).join(code))
    subprocess.run([ZNC, 'demo/check.zag', '--no-zagd', '-o', 'check'], cwd=work, check=True)
    subprocess.run([work / 'check'], cwd=work, check=True)
    print(f'PASS {len(items)} generated examples and native material checks')
