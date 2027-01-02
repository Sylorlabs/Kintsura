# Drawing full-density grass on the CPU

**Decision.** Keep the current GPU renderer as the default. Use the existing [compatibility renderer](LEGACY_GL.md) for older GL drivers. The CPU experiments here run separately. They provide two useful measurements for old laptops. The first is how much of the work can move off the GPU while preserving every simulated blade. The second is how close a separate rasterizer can come to the reference pixels.

The test is the 1280 × 800 game and 100 independently simulated 112 × 56 controls. It advances 38,400 cells, places 56,400 blades and draws 282,000 grass triangles every frame. Each control keeps its seed, wind and touch history. A timing candidate must also keep the moving scene and readable labels. Even a small aggregate image error can hide an obvious flicker.

## What preserves the image

On the Apple M5 the indexed AOT and unindexed direct Sylor GL references matched for the 720-tick trace. The variants below use the same 737,280,000-pixel comparison. A differing pixel is counted once at its largest absolute channel error. All per-tick simulation hashes, actions and game values matched the reference.

| Path | Pixels changed | Change above one level | Worst channel change |
| --- | ---: | ---: | ---: |
| [Original CPU spans](../tools/experiments/spans/README.md) | 42,207,139 | 433,597 | 243 |
| [Device-specific projection and ordered NEON shading](../tools/experiments/precision/README.md) | 2,179,598 | 1,428 | 204 |
| [Calibrated roots and viewport](../tools/experiments/coverage_match/README.md) | 2,175,367 | 1,275 | 7 |
| Same plus ordered edge blending in GL | 439,967 | 0 | 1 |

A one-step change in a vertex can cross a fixed-point coverage boundary. Then one pixel sees a different blade. We captured the driver's root sampling and reciprocal-square-root behavior, then let GL blend the few partially covered edge hits against the moving background in their original order. This last path uses six draws and 18,890,064 bytes of static host arrays. Startup readback, additional uploads and a dependency on a particular driver, grid and seed layout make it a research result. A long cross-device motion test would be needed before offering it as a quality choice.

## Where time goes

The original [overdraw study](GRASS_RESEARCH.md) found a large software GL cost even after removing fragment lighting. The [four-fragment queue](../tools/experiments/fast_spans/README.md) preserved the original span output on all 720 frames and reduced combined process CPU seconds by 30.2% on an Apple M5. The queue computes independent lighting in parallel, then commits fragments in order when several hit the same pixel.

On the four-vCPU ARM64 Linux guest, [removing hidden work](../tools/experiments/coverage/README.md) cut median production from 27.574 to 19.440 ms in one 1,440-frame comparison. Every frame still exceeded the 60 Hz budget. The [second series](../tools/experiments/cpu_floor/README.md) also used vectorized lighting, packed conversions and overlapped game submission with CPU grass work. A short trial met the budget on all 384 ticks. Extending it to 1,440 ticks exposed 14 misses, with a median of 10.916 ms, p99 of 16.482 ms and a worst frame of 54.027 ms. The VM ran Mesa llvmpipe. It was neither a discrete GPU nor an old mobile CPU.

A [whole-scene CPU renderer](../tools/experiments/scene_cpu/README.md) removed the game readback. In its first version even a 0.0393% final pixel difference included channel errors up to 238. Matching the driver's [clipping, subpixel rounding and camera interpolation](../tools/experiments/scene_edges/README.md) recovered **every RGBA byte** in 732 frames on this Mesa build. This comparison uses the CPU grass span baseline. The Mac GL image comparison above measures a different question.

Across three rotated runs with four vCPUs, the exact CPU scene took 6.875 ms median and 12.969 ms p99, down from 10.862 and 15.404 ms for the same span renderer with a GL game and CPU blending. The worst frame took 75.897 ms. Seven of 2,160 exceeded 16.67 ms. The additional fixed buffers use 24.66 MiB and presenting the finished image takes a 4,096,000-byte upload. The renderer remains an experiment.

The [SSE2 build](../tools/experiments/x86/README.md) was checked under translation. Short windows covering a cold start and later interactions matched the original span bytes. Translation dominated its timing. A physical x86 host would be needed to decide which variant to keep there.

Run comparisons within one table on the same device, driver, build and trace. The experiments ran under different background loads. The times cover production through GL completion where used, excluding swap. Inspect [presentation evidence](PRESENTATION.md) separately. No result here qualifies a 2008 laptop or certifies delivery at every refresh.
