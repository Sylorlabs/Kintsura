"""Validate actual benchmark pixels and timings. Optionally enforce a frame budget."""
import argparse
import math
from pathlib import Path
import statistics
import struct
import zlib

def check_image(png):
    data = png.read_bytes()
    width, height, bits, mode = struct.unpack_from(">IIBB", data, 16)
    assert (width, height, bits, mode) == (720,420,8,2)
    pos = data.index(b'IDAT')
    n, = struct.unpack_from('>I',data,pos-4)
    raw = zlib.decompress(data[pos+4:pos+4+n])
    assert len(raw) == height*(width*3+1)
    tissue = shell = edges = 0
    for y in range(height):
        row = y*(width*3+1)
        assert raw[row] == 0
        for x in range(width):
            i = row+1+3*x
            r,g,b = raw[i:i+3]
            if max(r,g,b) < 12: continue
            if x<3 or x>=width-3 or y<3 or y>=height-3: edges+=1
            if r-g>30 and b+8>g and 65<y<246: tissue+=1
            if abs(r-g)<22 and r>80 and abs(g-b)<30: shell+=1
    assert tissue>4500 and shell>17000 and edges==0, (tissue,shell,edges)
    print(f'Visible tissue {tissue}, bone {shell}, clipped edge pixels {edges}')

def check_times(log, target):
    rows = log.read_text().splitlines()
    assert 'MSAA samples 4' in rows
    times = []
    for line in rows:
        if line.startswith('frame_us '):
            _,elapsed,_,width = line.split()
            assert int(width)==720 and int(elapsed)>0
            times.append(int(elapsed)/1000)
    assert len(times)==60
    p95 = sorted(times)[math.ceil(.95*len(times))-1]
    print(f'{1000/statistics.mean(times):.2f} fps, median {statistics.median(times):.2f} ms, p95 {p95:.2f} ms')
    if target and p95>1000/target:
        raise SystemExit(f'p95 missed {target:g} fps budget')

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--require-fps',type=float)
    opts = parser.parse_args()
    check_image(Path('out/stage.png'))
    check_times(Path('out/stage.log'),opts.require_fps)
