"""Reorder opaque triangle batches for vertex and cache locality, without decimation."""
from pathlib import Path
import argparse
import numpy as np


def parse(raw):
    nv, ni = map(int, np.frombuffer(raw, '<u4', 2))
    if not (0 < nv <= 300000 and ni > 0 and ni % 3 == 0):
        raise ValueError('invalid mesh counts')
    stride = 2 if nv < 65536 else 4
    if len(raw) != 8 + 10 * nv + stride * ni:
        raise ValueError('truncated or oversized mesh')
    positions = np.frombuffer(raw, '<i2', nv*3, 8).reshape(-1, 3)
    normals = np.frombuffer(raw, 'i1', nv*4, 8+nv*6).reshape(-1, 4)
    indices = np.frombuffer(raw, f'<u{stride}', ni, 8+nv*10).reshape(-1, 3)
    if indices.max() >= nv:
        raise ValueError('vertex index outside stream')
    return positions, normals, indices


def optimize(raw):
    positions, normals, faces = parse(raw)
    # Morton order visits nearby surfaces together. Preserve winding and
    # keep triangle order stable where keys tie. Do not weld seam vertices.
    centers = positions[faces].sum(axis=1, dtype=np.int32)
    centers -= centers.min(axis=0)
    centers = (centers.astype(np.uint64)*65535 // max(1, int(centers.max())))
    morton = np.zeros(len(faces), dtype=np.uint64)
    for bit in range(16):
        for axis in range(3):
            morton |= ((centers[:, axis] >> bit) & 1) << (3*bit+axis)
    order = np.argsort(morton, kind='stable')
    ordered = faces[order]
    first = np.full(len(positions), faces.size, dtype=np.int64)
    np.minimum.at(first, ordered.ravel(), np.arange(faces.size))
    new_to_old = np.argsort(first, kind='stable')
    old_to_new = np.argsort(new_to_old).astype(faces.dtype)
    output = b''.join((raw[:8], positions[new_to_old].tobytes(),
                      normals[new_to_old].tobytes(), old_to_new[ordered].tobytes()))
    # Verify every oriented triangle, normal and AO byte after serializing.
    p, n, f = parse(output)
    if not (np.array_equal(p[old_to_new], positions) and
            np.array_equal(n[old_to_new], normals) and
            np.array_equal(new_to_old[f], faces[order])):
        raise ValueError('lossless reorder failed')
    return output


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    if args.source.resolve() == args.output.resolve():
        parser.error('supply a separate output directory')
    args.output.mkdir(parents=True, exist_ok=True)
    for asset in sorted(args.source.glob('*.bin')):
        (args.output / asset.name).write_bytes(optimize(asset.read_bytes()))
