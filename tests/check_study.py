"""Build the documented helper with overlapping test meshes, then inspect the PNG."""
import os
from pathlib import Path
import shutil
import struct
import subprocess
import tempfile
import zlib

root = Path(__file__).resolve().parents[1]
compiler = os.environ.get("ZNC", root.parent / "Sylor/zag-poc/znc")
example = (root / "docs/MESH.md").read_text().split("```syl\n", 1)[1].split("```")[0]
# Use an axis-aligned case with an independently predictable screen footprint.
example = (example.replace("480,400", "100,80").replace("-0.67", "0.0")
           .replace("0.22", "0.0").replace("0.47", "0.5")
           .replace("0xDB8674", "0xFF0000").replace("0xF9E3C8", "0x00FF00"))

def square(z):
    # The inner layer is deliberately *closer*, so depth alone would leak red.
    return (struct.pack("<II", 4, 6)
            + b"".join(struct.pack("<hhh", x, y, z)
                       for x,y in [(600,400),(1000,400),(1000,0),(600,0)])
            + struct.pack("<bbbb", 0,0,-127,127)*4
            + struct.pack("<6H", 0,1,2,0,2,3))

with tempfile.TemporaryDirectory() as tmp:
    work = Path(tmp)
    for folder in ["core", "render", "zk"]:
        shutil.copytree(root / folder, work / folder)
    (work / "out").mkdir()
    src = work / "out/study.syl"
    src.write_text(example)
    exe = work / "study"
    subprocess.run([compiler, src, "--no-zagd", "--analyze-strict", "-o", exe], cwd=work, check=True)
    png = work / "out/cutaway.png"
    (work / "cortex.bin").write_bytes(square(200))
    for damaged in [None, square(0)[:-1]]:
        if damaged:
            (work / "cranium.bin").write_bytes(damaged)
        assert subprocess.run([exe], cwd=work).returncode == 2
        assert not png.exists()
    (work / "cranium.bin").write_bytes(square(0))
    subprocess.run([exe], cwd=work, check=True)
    data = png.read_bytes()
    assert struct.unpack_from(">IIBB", data, 16) == (100,80,8,2)
    pos = data.index(b"IDAT")
    size, = struct.unpack_from(">I", data, pos-4)
    raw = zlib.decompress(data[pos+4:pos+4+size])
    assert len(raw) == 301*80
    for y in range(80):
        assert raw[301*y] == 0
        for x in range(100):
            i = 301*y+1+3*x
            r,g,b = raw[i:i+3]
            if 14 <= x < 86 and 4 <= y < 76:
                assert (g>r+50 if x<50 else r>g+50), (x,y,r,g,b)
            else:
                assert (r,g,b) == (20,18,24), (x,y,r,g,b)
    print("PASS study framing, foreground occlusion, missing and truncated files")
