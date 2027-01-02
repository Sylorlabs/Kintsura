# ARM64 game edges and camera sampling

A follow-up to [CPU composition](../scene_cpu/README.md) for the same fixed 1280 × 800 moving input scene. Every frame retains the 100 controls, 38,400 simulated cells and 56,400 blades with five triangles each. The pixel reference is the original **CPU span** path. Its grass already differs from stock GL.

## What changed

The previous `direct` case changed 294,559 pixels across 732 ticks, with peak channel error 238. The largest errors were isolated game edges. I replayed the original triangles intersecting differing pixels over their unmodified camera samples. Separately, I compared interpolated UVs in a floating-point GL target. The fixes use the live vertices and original texture on every tick, with no captured frames or correction tables.

- [Triangle setup](raster.inc) clips in normalized coordinates while w is one. It processes right, left, top and bottom in order, starting each intersection from the endpoint nearer the plane. Original vertices use fused viewport math. Generated vertices use separate multiply and add. Sample positions snap to 1/256 pixel in GL coordinates before flipping y. Double precision intersections keep long edges on the correct side of a pixel center.
- The shader keeps the clipped fan's last vertex fixed while normalizing winding. It computes attribute gradients independently of the y sort for coverage, scales the coordinate differences by inverse area first, and evaluates each plane with explicit fused x and y steps. Small differences here can change which way a color rounds to RGBA8.
- [Camera sampling](camera.inc) uses the same clipped triangles and interpolation for both UV components. The cross-axis gradients can be tiny but still change a bilinear weight. The NEON loop shares a five-by-two source footprint for four adjacent pixels. A scalar fallback covers row crossings and tails. Both use the original eight-bit filtering order.

`geometry` keeps the GL camera and draws the moving shapes on the CPU. `edges` also samples the camera on the CPU and transfers the composed frame with a fullscreen triangle. Both inherit the same CPU grass, label blending and single-label refresh. GL still generates the static conservatory and changed label sources.

## Study archive

The [experiment index](../README.md) lists the retained source, historical harness and current verification tools. The measurements here apply to the original instrumented build.

## Verification

The ARM64 AOT kit used Wasm SHA-256 `d3893e28b00f49e772ac0496a1822ea222751d6677a33feacc04c33fbdd9575d`. On this image, both variants matched every one of the **2,998,272,000 RGBA bytes** in 732 ticks with eight framebuffer alpha bits. Peak channel error was zero. The raw GL stream hashed to `2b9445b3a93e5ac2f452a0610d40ca1840e445d45df07b81e7e767936f88d8cf`. Both also matched all 131,072,000 bytes in a separate 32-tick default framebuffer check with zero alpha bits.

The unchanged scene verifier compared 3,638,092,704 bytes per variant directly. These cover the pre-composite grass atlas, nine game words, 100 click counters, eight double lanes of every cell, tint and paint on every tick. Their SHA-256 was `124635191b344eb5a9a4d267207d99647baea8ea54c29ab114cd6681056f214f`. The complete workload and material histories agreed, including the label change at tick 433. Score ended at 13 with material digest `89f201b85e194a04`.

## Timing

The original timing used 12 warmups and 720 measured ticks per rotation.

Each run used four application threads and `LP_NUM_THREADS=4`. The verification runs shared one CPU quota. Timings used a four-vCPU quota and launched one case at a time. Three rotations give 2,160 measured frames per case. Production covers input through GL completion, excludes swap and omits verification readback. The `mix` renderer still reads the game layer. The older `direct` path is included to measure the cost of fixing its image differences. The summary joins every timed tick to the checked input history and confirms the final material digest.

| Case | Median ms | Nearest-rank p99 ms | Worst ms | Over 1/60 s |
| --- | ---: | ---: | ---: | ---: |
| Mix, exact GL game | 10.862 | 15.404 | 53.492 | 11 |
| Direct, earlier image differences | 6.172 | 11.252 | 108.938 | 6 |
| Edges, exact CPU game | 6.875 | 12.969 | 75.897 | 7 |

The exact CPU game reduced median time by 36.7% versus mix. The first two edges runs peaked at 8.443 and 10.461 ms. All seven late frames occurred in the third. The label change took 8.176, 10.428 and 9.540 ms. **The worst-frame requirement remains unmet.** No stalls were discarded.

## Cost and scope

The ARM64 build reserves 3,072,000 bytes for 32,000 facets, 6,400,000 for band indices, 400 for band counts and 16,384,000 for four RGBA buffers. These arrays total 24.66 MiB. The smaller facets and removal of the camera column cache save 2,063,360 bytes versus `direct`. This excludes shared grass and label staging, GL textures, transient stack storage and driver memory. A full transfer uploads 4,096,000 bytes per tick before occasional label updates.

These rounding choices model the tested Mesa 22.3.6 llvmpipe path on ARM64. Retain `-ffp-contract=off` and the explicit fused operations. A new driver, compiler, camera range, viewport, font or control layout needs revalidation. The hidden Xvfb benchmark does not measure display delivery or physical laptop performance.
