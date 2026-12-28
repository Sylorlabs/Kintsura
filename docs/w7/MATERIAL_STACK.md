# Native material stack benchmark

Run `demo/build_material_stack.sh --bench` from the repository root. The script builds the test and benchmark with the native Sylor compiler. Set `ZNC` to use a different compiler binary. Use `--test` for the compositor regression alone.

`demo/material_stack.syl` paints 1, 8, 32, and 64 fully overlapping 80 × 48 layers. Each uses the production `zk/material.syl` direct and indirect lighting functions, with procedural normals, metallic tint, roughness, and fractional coverage. The renderer composites premultiplied linear RGBA from back to front. Each animated layer changes its normal and coverage field once per frame.

The benchmark compares a full redraw against warm cache draws for all stable layers, bottom-only animation, top-only animation, and all layers animated. The single-layer run covers the distinct static and animated cases. The timed section alternates execution order over two batches of four frames per path. The first cache draw is timed separately. Each of the five tested frames, including the initial state, is compared outside the timed section: every linear RGBA channel must agree within 1e-12 and every quantized display RGBA byte must match.

## Using the compositor

`zk/material_stack.syl` builds contiguous runs from a caller-provided set of live flags. Each stable run that fits the caller's plane limit is shaded once into a premultiplied composite. Subsequent draws blend that composite as a single layer. The animated layers shade on every call. Fully animated stacks allocate only scratch storage and use the same shading and blending path as a full redraw. The caller supplies the output plane.

Call `invalidate` with the affected half-open layer range when inputs for a stable layer change. For example, a shared environment light change invalidates the complete range if every material uses it. Only the intersecting cached runs rebuild. The tests cover independent stable runs, a changing layer between them, stable input invalidation, a failed painter followed by retry, and a plane limit that makes an excess stable run shade on every draw.

Each plane costs 32 bytes per pixel. At the witness size a plane is 120 KiB. Changing the layer order, size, or live flags requires creating a new stack. The painter must produce a complete independent layer. Refraction and other effects that sample already-composited pixels require a different contract. This benchmark times CPU shading and compositing at the stated resolution. It excludes uploads, presentation, and the specialized switch and knob renderer. Absolute rates depend on the layer shader, viewport and machine.

## Linux x86-64 sample

Native Sylor on an Intel Xeon Platinum 8573C. Full and cached columns are mean milliseconds per frame over eight timed frames. Cold is a single draw after initialization.

| Layers | Animation | Cold ms | Full ms/frame | Cached ms/frame | Warm shaded layers |
| ---: | --- | ---: | ---: | ---: | ---: |
| 1 | Stable | 11.13 | 7.96 | 0.013 | 0 |
| 1 | All | 4.20 | 8.07 | 10.00 | 1 |
| 8 | Stable | 60.91 | 54.29 | 0.016 | 0 |
| 8 | Bottom | 55.75 | 78.78 | 5.71 | 1 |
| 8 | Top | 133.30 | 51.70 | 5.87 | 1 |
| 8 | All | 46.63 | 54.09 | 53.04 | 8 |
| 32 | Stable | 210.32 | 257.99 | 0.013 | 0 |
| 32 | Bottom | 192.51 | 212.20 | 6.36 | 1 |
| 32 | Top | 210.60 | 228.43 | 6.72 | 1 |
| 32 | All | 242.80 | 408.67 | 342.43 | 32 |
| 64 | Stable | 632.77 | 981.01 | 0.013 | 0 |
| 64 | Bottom | 745.95 | 608.37 | 8.78 | 1 |
| 64 | Top | 539.96 | 544.49 | 8.44 | 1 |
| 64 | All | 776.13 | 536.41 | 567.13 | 64 |

All frame comparisons passed. On the 64-layer stack, changing one edge layer cut warm shading from 245,760 material samples per frame to 3,840. On the all-animated paths both draws shade the same number of samples, and the timing varies with shared-runner load. A dirty stable run pays its full shading cost again.
