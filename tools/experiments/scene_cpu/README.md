# Full-density CPU composition on ARM64

A disposable benchmark based on [CPU floor](../cpu_floor/README.md), using the fixed 1280 × 800 input trace with 100 independent controls. All cases update 38,400 cells and shade 56,400 blades from 282,000 ordered triangles per tick. The original span renderer is the pixel reference. Its grass already differs from stock GL.

## Cases

- `base` and `overlap` are the existing CPU floor controls.
- `mix` keeps the GL game. It reads that layer into CPU memory and blends grass and labels with [NEON](scene.inc). The premultiplied grass source and two straight-alpha label sources remain separate. The two integer multiplies in each straight-alpha blend round separately. Rounding the intermediate shift too caused one-byte errors on translucent rims.
- `raster` keeps the GL camera. It bins the original live foreground triangles into [eight-row bands](raster.inc), clips to the viewport and interpolates normalized colors. Each worker owns complete rows and preserves primitive order. The coverage filter excludes only triangles wholly inside opaque controls.
- `scene` also [resamples the camera](camera.inc) on the CPU. Four neighboring outputs share four or five source texels in each of two rows. Each axis truncates the interpolation after using eight fractional bits. The original conservatory is rendered once by GL and copied once. The main thread bins moving geometry while three workers start the grass, then joins them. All four workers share the bands. A single RGBA8 upload feeds a nearest framebuffer blit.
- `fetch` uses a fullscreen triangle and integer texel fetch for the final transfer. `patch` and `direct` add single-label invalidation to `scene` and `fetch`, respectively. All CPU variants still use GL for generating the two label sources when dirty. The full update reads 8,192,000 bytes into host memory. Updating just the changed text reads 25,088 bytes.

Validation streams raw bytes in GL order. It fails on **any** RGBA difference with exit status 3 and records channel histograms. Independent state, workload or readback failures are fatal. Every checked frame compares the full pre-composite grass atlas, nine game words, 100 click counters, all eight double lanes of each cell, tint and paint. These streams supplement the existing per-tick material digest and CSV trace. Timings skip verification readback. They retain the renderer's own transfers, include the final GL finish and exclude swap.

## Study archive

The [experiment index](../README.md) lists the retained source, historical harness and current verification tools. The measurements here apply to the original instrumented build.

## Evidence

The four-vCPU ARM64 Linux VM used Xvfb, Mesa 22.3.6 llvmpipe, LLVM 15.0.6 and four application threads. Wasm SHA-256 was `d3893e28b00f49e772ac0496a1822ea222751d6677a33feacc04c33fbdd9575d`. Across 732 ticks each case matched all 3,638,092,704 atlas and state bytes, SHA-256 `124635191b344eb5a9a4d267207d99647baea8ea54c29ab114cd6681056f214f`. Final score was 13 and material digest `89f201b85e194a04`. The renderer retained 7,273,620 of 12,636,678 moving game triangles before viewport clipping. It rebuilt label sources twice, including the click at tick 433.

| Eight-bit alpha check against original spans | Different pixels of 749,568,000 | Changed channel bytes | Peak absolute error |
| --- | ---: | ---: | ---: |
| Overlap, mix | 0 | 0 | 0 |
| Raster | 16,408 | 22,291 | 238 |
| Scene, fetch, patch, direct | 294,559 | 390,679 | 238 |

All four full CPU variants had identical final images to one another on every tick. They failed strict equality against the baseline every tick. Of their differing channels 389,208 differed by one level. A few isolated game edges showed much larger errors, consistent with different subpixel coverage. No difference occurred in the 100 × 44 central region of any control. With the default zero-alpha framebuffer, the 32-frame check again matched overlap and mix exactly, while raster and the full CPU cases changed 773 and 12,874 channel bytes respectively.

## Production time

Each row pools two rotated runs of 720 measured frames after 12 warmups. The p99 uses nearest rank. Each measured tick matched its verification trace and all runs reached the checked final digest.

| Case | Median ms | p99 ms | Worst ms | Over 1/60 s | Mean upload bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Overlap | 12.255 | 17.599 | 37.719 | 29 | 3,140,975 |
| Mix | 9.338 | 14.384 | 24.491 | 5 | 4,692,175 |
| Patch | 6.110 | 9.998 | 41.148 | 3 | 4,096,001 |
| Direct | 5.939 | 9.761 | 45.349 | 1 | 4,096,001 |

The direct outlier was tick 55, with 34.696 ms in draw and 10.301 ms in the final wait. Its cause is unknown. The click took 11.931 and 8.722 ms. The second direct run peaked at 12.466 ms. No stalls were discarded.

A second two-case comparison repeated the same protocol. Mix measured 8.687 ms median, 14.347 ms p99 and 53.191 ms worst with six late frames. Direct measured 5.505 ms median, 8.681 ms p99 and 37.536 ms worst with two late frames. **Neither path met the worst-frame requirement.**

Two separate instrumented rotations of 96 frames each found median setup and geometry of 0.397 ms for direct, 2.219 ms remaining for grass, 0.782 ms for scene rasterization and compositing, 0.125 ms for transfer submission and 1.416 ms in final wait. Mix spent 3.850 ms in the interval containing GL game readback. Host intervals overlap driver activity. The higher uploads and extra host buffers are tradeoffs. Neither transfer method showed a consistent advantage.

These results apply only to the fixed grid, tested font, camera and layer order. A wider implementation needs cache invalidation and fallback for resizing, reordering, paused reuse and arbitrary text. The hidden VM provides no evidence of display delivery or physical old-laptop performance.
