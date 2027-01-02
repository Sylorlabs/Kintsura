# Matching full-density grass to llvmpipe

The new CPU path stayed **within one RGBA level on every pixel in 732 ticks** of the moving input benchmark. The reference is the stock indexed Wasm AOT kit on Debian ARM64 with Mesa 22.3.6 llvmpipe. The GL renderer and shaders are unchanged. The harness requests framebuffer alpha and reads the raw result after completion. The previous [scene_edges](../scene_edges/) result measured agreement with the original CPU spans.

## Image and state

Every tick renders a 1280 × 800 game with 100 separate 112 × 56 controls. Each advances its own 384 cells and supplies 564 blades of five triangles each. These checks include wind reversals, contacts, paint, the click at tick 433, moving game geometry, labels and time without contact. Each of 749,568,000 pixels counts once at its largest absolute RGBA channel error, with eight framebuffer alpha bits.

| Compared with stock GL | Changed pixels | Above one | Peak | Most changed in any frame |
| --- | ---: | ---: | ---: | ---: |
| Previous CPU scene | 39,442,978 | 487,155 | 243 | 57,452 |
| New CPU scene | 1,049 | 0 | 1 | 6 |

The new result differs in 1,052 bytes across 551 ticks. A separate 32-tick check with the default framebuffer and zero alpha bits changed 51 pixels with peak one. Both comparisons stream frames directly through pipes.

On every tick the verifier checks the game words, 100 click counters and each owner's identity, slot, kind, tool, tick, awake flag, motion parameters, contact values, eight double lanes of every cell, tint and paint. The two candidates matched all 1,815,119,904 model bytes apiece plus the material digests and game and workload histories. The trace ended at score 13 with digest `89f201b85e194a04`.

## What closed the gap

* [Roots](roots.inc) follow the shader's constant folding and order of operations. A reduced-angle sine polynomial reproduces clumping on this fixture. Transform feedback helped isolate the arithmetic during development. The benchmark computes its own roots without feedback or correction tables.
* [Grass](grass.inc) samples the live state at each root. [Scan conversion](scan.inc) projects paired vertices, applying the default framebuffer's y orientation before snapping to 1/256 pixel. Reusing the game texture's y convention caused isolated high-contrast misses. Color, shape and local coordinates come from unsnapped attribute planes.
* [Soil](soil.inc) uses its own projected plane. The [edge mask](lighting.inc) uses the interpolated local coordinates of each blade fragment. Evaluating everything at a shared pixel center can shift a rounded edge alpha by one and compound across hits. The exponential and gloss approximations leave a possible source of small color differences.
* [Blending](blend.inc) rounds premultiplied sources to RGBA8 before scaling and saturating the destination. Opaque soil can receive its hits immediately. Translucent pixels replay their hits over the live game in submission order, before labels. The peak was 149 queued hits per control per tick. The guard aborts at 1,536. The queues use 1,251,600 static bytes, a net increase of 1,201,424 after removing two lookup arrays.

The input loop and event order are unchanged. The CPU paths reuse static sources and regenerate every moving frame. As in scene_edges, GL still supplies the static conservatory, rasterized labels on changes and the final transfer of 4,096,000 bytes per frame. This experiment assumes the fixed layout, owner order, seed range, compiler arithmetic and driver above.

## Production time

Three rotations used a hidden Xvfb window, four application threads, four llvmpipe workers and a four-vCPU Docker quota on the shared ARM64 guest. GCC 12.2 used `-O3 -ffp-contract=off`. Each run used 12 warmup ticks and 720 measured ticks at swap interval zero with default framebuffer alpha. The verifier disabled frame streaming during timing and matched each run's workload and game history to the checked GL trace. Production starts before input dispatch and ends after GL completion, excluding swap. The p99 uses nearest rank.

| Path | Median ms | p99 ms | Worst ms | Over 1/60 s | Mean uploaded bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Stock GL | 80.132 | 156.175 | 225.886 | 2,160 / 2,160 | 2,583,285 |
| Previous CPU scene | 8.104 | 16.783 | 37.918 | 22 / 2,160 | 4,096,001 |
| New CPU scene | 9.355 | 21.871 | 47.926 | 162 / 2,160 | 4,096,001 |

The precision changes added 1.251 ms to the pooled CPU median. The new renderer's three run medians were 8.300, 8.442 and 14.236 ms. Of 162 frames over 1/60 s, 160 occurred in the third run. The other paths also slowed in the third rotation. All three rotations count. These exploratory VM measurements cannot establish visible delivery, a sustained frame rate or the performance of an older physical CPU. A next test should vary layouts and seeds, recheck against stock GL on another driver, and measure presentation on a physical target. Keep the production renderer unchanged in the meantime.

## Study archive

The [experiment index](../README.md) lists the retained source, historical harness and current verification tools. The measurements here apply to the original instrumented build.

| Input or 732-tick stream | SHA-256 |
| --- | --- |
| Wasm | `d3893e28b00f49e772ac0496a1822ea222751d6677a33feacc04c33fbdd9575d` |
| Model | `c35085e841cac51aa9ff6fd387bc895df28acfbfd44a107aec438273dce284f6` |
| Stock GL RGBA | `4fbc98a41f93d5fde7093025b3b64bdbfadb2556436d836c011af98a18db06d3` |
| Previous CPU RGBA | `2b9445b3a93e5ac2f452a0610d40ca1840e445d45df07b81e7e767936f88d8cf` |
| New CPU RGBA | `8fa66fdc4558d5edd3f024df992e63e3282e66f2289404cb6cb1b52b8a313c0c` |
