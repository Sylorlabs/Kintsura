# Grass overdraw and fragment cost

The [follow-up CPU experiments](CPU_SPANS.md) compare 720 complete frames, investigate subpixel coverage changes and measure a four-vCPU software-rendering path.

**Keep the current renderer.** An opaque depth prepass removed 44.5% of the samples passing the color draw, yet slowed both tested drivers. On a four-vCPU ARM64 Debian 12 VM, drawing the same triangles with a constant fragment color in a private framebuffer still took **33.88 ms** at the median. This makes the cost of submitting, setting up and rasterizing many small triangles a higher priority on that stack than another lighting shortcut. No physical 2008 laptop was tested.

The [experiment](../tools/experiments/grass/) modified a disposable copy of the native host. No changes to the game, production shaders, player settings or quality policy are needed. Runs used a hidden 1280 × 800 window with swap interval zero, one Wasm AOT worker, indexed core GL, the moving game and the 100-control input trace. Each measured tick had 100 visible owners, 100 steps, 38,400 cells and 56,400 blades. The two drivers were Apple M5 OpenGL 4.1 Metal 90.5 and Xvfb Mesa 22.3.6 llvmpipe with LLVM 15.0.6 and 128-bit vectors. Mesa used the existing turf specialization. The AOT module SHA-256 was `59e19ce6501c954b6e254d7d3247cb2af3458c2733a5977d50e65cfa151d45be`.

## How much work survives removing fragment lighting?

On each tick, three extra draws replayed the same indexed grid in rotating order into a private RGBA8 framebuffer. The normal draw still produced the game image. Each private draw used the same vertex shader source and instance state. Timings cover the draw through GL completion, including query overhead, after finishing prior work. The two rasterized draws used identical blending and passed exactly the same sample count on every tick. All three generated 282,200 primitives per tick. Discard passed zero samples. No scratch image was displayed or scored.

| Median of 30 draws after 6 warmups, ms | Full | Constant color | Rasterizer discard |
| --- | ---: | ---: | ---: |
| Apple M5 | 1.178 | 0.415 | 0.228 |
| ARM64 VM llvmpipe | 38.320 | 33.881 | 12.466 |

The best constant-color draw on llvmpipe took 31.170 ms. This is a diagnostic for this draw path. A different program can also change which vertex results survive compilation. Subtracting columns cannot isolate the exact time spent in a single stage. The private timings exclude simulation and the rest of the game. Never report the frame times of the instrumented scratch run as normal performance.

The 36 per-tick hashes of the eight double lanes of every cell agreed between the ordinary and instrumented runs on both drivers and across drivers, ending at `db8012362e16f9f0`. The measured tick, bee position, score, contacts and action counts agreed. The final full PNG matched exactly within each driver.

## Why the depth prepass lost

The blade shader computes premultiplied color. A later fragment replaces earlier color only when its alpha is one. The mask discards samples beyond the fully opaque part of the rounded control or outside the central blade region. Those thresholds are `edge <= -0.84` and `abs(line) <= 0.76`. It writes depth with color writes disabled in the original blade order. Depth increases by blade index. A second pass draws the original colors in the original order with a greater-or-equal depth test and depth writes disabled. Equal depth retains all triangles on the same blade, including translucent edges. This experiment assumes separated, fixed-size controls and fewer than 2,048 blades per control. It does not validate arbitrary overlapping surfaces.

The M5 color draw passed 1,358,727 samples on average over the first 16 ticks, down to 753,758 with the prepass. Mesa recorded 1,358,728 and 753,754 with separate ground and blade programs. These are GL samples passing tests, not fragment shader invocations. The counts exclude the extra 282,000 triangles in the mask pass. Whole-frame timings below exclude the sample queries, screenshots and state readback. Each row pools three runs in rotating order. M5 used 30 warmup and 180 measured ticks per run with elapsed queries. The VM used 4 and 12 without elapsed queries.

| Driver | Color program | Median production ms | p99 ms | Late frames |
| --- | --- | ---: | ---: | ---: |
| M5 | Existing | 2.230 | 4.630 | 0 / 540 |
| M5 | Separate ground and blade | 2.120 | 4.373 | 0 / 540 |
| M5 | Depth prepass and original color | 2.678 | 4.751 | 0 / 540 |
| VM | Existing | 56.417 | 98.816 | 36 / 36 |
| VM | Separate ground and blade | 51.343 | 99.592 | 36 / 36 |
| VM | Depth prepass and original color | 76.748 | 143.991 | 36 / 36 |

The digest at tick 16 was `06e3960f034d6332` and at tick 210 was `ce8736aca00f6101`. Game traces and final digests matched within each timed set. The depth variant retaining the original color program matched the complete baseline PNG at tick 16 on both drivers. Separate ground and blade shaders changed one channel by one level on M5 at pixel (374, 284). This persisted when the original ground shader was retained, but disappeared at that tick with the original blade shader. The split matched the VM capture exactly.

A second trial hoisted blade-constant gloss, highlight scale and dew factors, and packed eight interpolated values into two four-component vectors with affine interpolation. Clip-space w is always one. Both packed variants still differed by one channel level in the M5 capture and matched the VM image. In three rotated VM runs of 4 + 15 ticks, production medians were 50.900 ms for existing, 49.583 ms for packed split and 50.418 ms for packed single-program. All 45 measured ticks per variant were late. Differences this small under varying load are inconclusive. Neither the short timing checks nor a matching final screenshot establish universal pixel equality or sustained display delivery.

## Verification and scope

The [study archive](../tools/experiments/README.md) preserves the instrumentation for the matching AOT host and WABT 1.0.42. Each capture and count run checked state hashes per tick, then compared all image channels without a mask. The scratch checker verified sample counts and summarized only private draws after warmup. On the M5 the image check detected the difference described above.

For new measurements use the [native verification tools](NATIVE_TOOLS.md). The original scratch draws were diagnostic additions to the research host.
