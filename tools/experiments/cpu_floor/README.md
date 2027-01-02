# ARM64 software GL with all 100 controls

This is an isolated experiment on the [native link kit](../../../docs/OLD_HARDWARE.md). The input trace moves the game while all 100 independent controls update on every tick. The renderer still draws 56,400 blades with five triangles each. It samples the full 38,400-cell simulation, with the same seven vertices per blade, coverage, lighting, draw order, and 1280 × 800 output as the [CPU span baseline](../spans/span.inc). This baseline already differs from stock GL. The results below apply only to CPU spans on this fixture.

## Cases

| Name | Change from the previous row |
| --- | --- |
| `base` | Original CPU spans with the original game and labels |
| `covered` | [Coverage flags](../coverage/README.md) `bcflsp` for the moving game and cached label sources |
| `neon` | [Narrow NEON](../fast_spans/README.md) four-fragment shader |
| `packed` | [Explicit NEON widening and saturating narrowing](packed.inc) at each ordered RGBA8 blend |
| `overlap` | [Start the tile workers](overlap.inc) before the main thread submits the game |

GCC 12.2 compiled the original color clamp to scalar lane tests. In this build, disassembling `shade_pending` counted 32 scalar `fcmpe` instructions in `neon`. The `packed` build uses four vector `fcvtzu` and eight `uqxtn` instructions for the four conversions. Truncation toward zero with unsigned saturation, followed by saturation to 16 and then 8 bits, preserves the finite-input clamp and cast. The shader still adds 0.5 before the conversion. It reads, blends and writes **one** destination at a time, since the next fragment can affect that same pixel. Widening and packing operate on the four channels of that single pixel.

The overlap trial retains the four application threads. After the simulation joins, three workers begin the grass tiles while the main thread builds and submits the game. The main thread then claims remaining tiles and waits for all workers before uploading the atlas. Workers read immutable simulation state and write disjoint areas of the atlas and per-owner caches. All GL calls stay on the main thread. This scheduling requires the fixed input scene with spans enabled. Use the generated runner for all trials. Adapting this to a general renderer would require checking the actual render path before launch, joining before fallback or teardown, and invalidating the [coverage caches](../coverage/README.md) when geometry, layers or labels change.

## Study archive

The [experiment index](../README.md) lists the retained source, historical harness and current verification tools. The measurements here apply to the original instrumented build.

Checks force 8-bit alpha and compare every raw RGBA byte in GL readback order. They compare each tick's digest over all eight double lanes of every cell, bee positions, scores, contacts, actions, counts of owners created and freed, visible controls, updates and blades. Separate timings use the default framebuffer, no readback and no extra finishes. They verify the workload and game trace plus the final material digest. Each repetition rotates the first case. Production runs from input dispatch through `glFinish` and excludes the swap. The raw CSVs include swap and interval measurements. Each output directory also keeps stderr and JSON reports.

## Results on the four-vCPU VM

The test image ran Debian 12.15 AArch64 with GCC 12.2, Xvfb, Mesa 22.3.6 llvmpipe, LLVM 15.0.6 (128 bits), core GL 4.5 and swap interval zero. The container had four available CPUs, a quota of 400,000 μs per 100,000 μs period, four application threads and `LP_NUM_THREADS=4`. The hidden window cannot verify display delivery. VM measurements do not establish a hardware minimum, performance on a physical laptop, or sustained 60 Hz.

The five 732-tick checks matched all **2,998,272,000 bytes per case** and the complete sequence of state digests and trace fields, including the label change on tick 433. Final score was 13. The state digest was `e381c343ea0658b0` at tick 720 and `89f201b85e194a04` at 732. All five 32-tick default framebuffer checks also matched, with zero alpha bits and final state `46bcf18a0b8747ef`.

| Input or result | SHA-256 |
| --- | --- |
| Wasm | `59e19ce6501c954b6e254d7d3247cb2af3458c2733a5977d50e65cfa151d45be` |
| Original span input | `adedc92fa9a2bcd24288564ec40ddec30c2e47c840c27acbabefdc335c981194` |
| Narrow span input | `a1c30f411953d9e2c48e68ca22567ec2164ded3070e4fca3c4cac1a28ff6de37` |
| RGBA readback, 732 ticks | `2b9445b3a93e5ac2f452a0610d40ca1840e445d45df07b81e7e767936f88d8cf` |

### Production

Each short row pools four rotations of 96 measured frames after 12 warmups per run. The p99 uses nearest rank. The short trace ends before the click. The baseline includes a 1.56-second stall on tick 87, mostly in draw submission. Its cause is unknown. No frames are discarded.

| Case | Median ms | p99 ms | Worst ms | Over 1/60 s |
| --- | ---: | ---: | ---: | ---: |
| Original | 19.878 | 61.208 | 1558.438 | 384 / 384 |
| Covered | 13.799 | 19.716 | 23.860 | 38 / 384 |
| NEON | 11.573 | 20.071 | 86.035 | 13 / 384 |
| Packed | 11.907 | 19.969 | 26.248 | 19 / 384 |
| Overlap | 11.906 | 15.559 | 15.903 | 0 / 384 |

The explicit conversion reduced the instruction count in the blend path but gave no convincing whole-frame speedup. We took the existing NEON shader with coverage and the new overlap variant into the longer comparison against the previous covered baseline. The two longer runs used 12 warmups and 720 measured frames each.

| Case | Median ms | p99 ms | Worst ms | Over 1/60 s | Longest late streak |
| --- | ---: | ---: | ---: | ---: | ---: |
| Covered | 13.761 | 21.087 | 83.446 | 109 / 1,440 | 16 |
| NEON | 11.522 | 17.604 | 44.298 | 22 / 1,440 | 9 |
| Overlap | 10.916 | 16.482 | 54.027 | 14 / 1,440 | 5 |

**Overlap still missed the full production requirement**, despite its p99 falling inside 16.67 ms. Compared with the previous covered case the median improved by 20.7%. The two overlap medians were 10.850 and 11.005 ms, with 1 and 13 late frames respectively. The label change took 11.415 and 11.543 ms. Median simulation time was 0.288 ms, draw submission 7.969 ms, final wait 2.986 ms and swap 0.041 ms. Uploads averaged 3,140,975 bytes per frame for all three cases, including the entire 2,508,800-byte grass atlas. Every run ended at score 13 and the checked state for tick 732. The summary also checked each measured tick against the readback history.

### Where time went

`FLOOR_PROFILE` records six intervals per measured frame. The first covers the frame setup, moving game and copy. The next spans the CPU tile work including worker synchronization. With overlap, only time still needed after submitting the game appears here. Upload covers texture binding and `glTexSubImage2D`. Grass covers preparing and issuing the atlas quads. Labels include remaining submission through the end of the draw. Wait is the final `glFinish`. These are host wall times. Driver work can run concurrently with other stages. The separate `FLOOR_SYNC` diagnostic adds `glFinish` after the game, texture upload and grass submission to force completion inside those intervals. This changes scheduling and cannot be used for production scoring.

Both diagnostics pool two rotations of 12 warmups and 96 measured frames each. Individual stage medians in milliseconds need not add up to the frame median.

| Diagnostic | Game + setup | CPU tiles or remaining join | Upload | Grass GL | Labels | Final wait |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | 9.976 | 5.220 | 0.051 | 0.030 | 0.287 | 4.060 |
| Covered | 5.005 | 6.317 | 0.050 | 0.032 | 0.032 | 1.911 |
| NEON | 5.084 | 4.018 | 0.054 | 0.033 | 0.031 | 1.911 |
| Packed | 5.023 | 3.631 | 0.050 | 0.032 | 0.031 | 1.910 |
| Overlap | 7.599 | <0.001 | 0.058 | 0.034 | 0.032 | 3.005 |
| Covered, extra finishes | 6.127 | 5.195 | 0.049 | 1.056 | 0.038 | 0.809 |
| NEON, extra finishes | 6.104 | 2.932 | 0.050 | 1.074 | 0.037 | 0.813 |
| Packed, extra finishes | 6.232 | 2.558 | 0.056 | 1.089 | 0.041 | 0.823 |

The tiny overlap join reflects work completed while submitting the game. Game submission and final wait both grew under overlap, limiting its benefit. With extra finishes the game and copy occupied about 6.1 ms and the atlas upload call about 0.05 ms. That measurement covers this software driver and shared memory. It says little about transfer costs on a discrete GPU. Future work should examine game rendering and variation in driver completion time. The hidden tests leave physical presentation unverified.
