# Grass span precision on Apple M5

Research only. The `neon` build reduced the number of pixels off by more than one channel level by **99.67%** against indexed GL. It still missed 18 pixels by more than 100 levels. The largest error was 204 at tick 220, screen pixel (494, 275) measured from the top left. This is insufficient for exact GL parity.

## What changed

* Root arithmetic was the largest source of large errors. In an exploratory tick-one transform feedback dump, the old horizontal formula shifted two of 56,400 blades across the fractional wrap. The original projection pass folds the constant offset into the first multiply-add, then adds scaled hash bytes. It also follows the observed mix, reciprocal and clump ordering. For 564 blades the measured reciprocal was one binary32 step above the correctly rounded value. Reordering the soil hash separately removes occasional noise discontinuities. Depth testing is disabled and the index order already agreed.
* [viewport.inc](viewport.inc) converts tile coordinates through clip space and models the M5 viewport multiply by rounding the significand before normalizing a carry. [probe.inc](probe.inc) swept independent triangle edges across a subpixel tie in every screen column and row. Ordinary float multiplication missed 4,724 of 256,000 horizontal probes and 2,696 of 160,000 vertical probes. The model missed zero. This is an empirical fit to this device, viewport and driver.
* Coverage and interpolation use the same vertices snapped to 1/256 pixel, with half ties upward. Integer edge intersections preserve center ties. Two spare lanes interpolate local-coordinate corrections for rounded corners. In the remaining outliers I inspected at ticks 32 and 55, a single binary32 step in a vertex coordinate still changed which blade covered a sample.
* [edges.inc](edges.inc) preserves float premultiplied colors through each tile's partially covered edges. The `packed` and `neon` versions keep eight fractional bits per channel for the final blend. The low bytes occupy four otherwise constant opaque alpha bytes per edge pixel. A dedicated GL quad shader restores interior opacity and decodes the edges. Saturated alpha takes the ordinary rounded RGBA8 path. GL still composites the tile over the moving scene once, so this cannot reproduce every intermediate framebuffer rounding.
* `neon` reuses the [four-fragment queue](../fast_spans/) with separate local-coordinate residuals. Each real fragment blends in submission order. The 1120 × 560 atlas remains 2,508,800 bytes. The main static arrays occupy 11,335,360 host bytes, plus 8,192 edge scratch bytes per worker and 10,576 queue bytes per worker for NEON.

## Evidence

The input replay drew the game and 100 independent 112 × 56 controls at 1280 × 800, with four workers, 38,400 simulated cells, 56,400 blades and 282,000 grass triangles per frame. All 720 per-tick state hashes, game and action fields matched GL, ending at score 13 and state `e381c343ea0658b0`. Each renderer made five draw calls per frame. All non-timing CPU counters matched across the three CPU builds. The CPU paths uploaded 1,285,600 more bytes per frame than indexed GL, as in the original span trial. A separate three-tick NEON reference smoke with spans enabled and disabled selected unindexed Sylor direct both times and returned identical final PNGs and state `b47d3cdb7a698d22`.

Each count uses the largest absolute difference across the four returned GL channel bytes at each pixel. The threshold is strict. The test streamed 737,280,000 pixels per build with zero warmups. The two precision runs produced identical reports and RGBA SHA-256 hashes.

| CPU path vs GL | Any | >1 | >5 | >20 | >50 | >100 | Peak | Mean maximum |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original spans | 42,207,139 | 433,597 | 247,025 | 148,120 | 55,363 | 20,934 | 243 | 0.070249 |
| Packed scalar and NEON | 2,179,598 | 1,428 | 114 | 82 | 46 | 18 | 204 | 0.002966 |

The first 20 frames separate the independent root and soil trials from the combined changes. `screen` includes both trials, viewport conversion, snapped interpolation and integer edges. `rgba8` adds float edge accumulation. `packed` also changes the final atlas encoding.

| Version | Any | >1 | >5 | >100 |
| --- | ---: | ---: | ---: | ---: |
| Original | 1,183,190 | 12,095 | 6,780 | 616 |
| roots | 1,056,310 | 2,449 | 1,004 | 72 |
| soil | 1,074,433 | 11,676 | 6,407 | 616 |
| screen | 428,752 | 1,036 | 2 | 0 |
| rgba8 | 425,134 | 118 | 2 | 0 |
| packed | 62,594 | 35 | 2 | 0 |

**Timing under shared load.** Apple M5, macOS 26.6.2, Apple Clang 21, GL 4.1 Metal 90.5, hidden window, swap interval zero. Three rotations used 12 warmups and 120 measured ticks per run without readback. All nine runs finished at `45c2b66f76907820`. Production spans input dispatch through GL completion, excluding swap. Process CPU sums child user and system time including startup, warmups and shutdown.

| CPU path | Median draw ms | Median production ms | p99 production ms | Worst ms | CPU s |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original | 6.598 | 7.956 | 15.280 | 22.950 | 9.726 |
| Packed scalar | 7.154 | 8.571 | 15.666 | 24.095 | 10.718 |
| Packed NEON | 5.488 | 6.812 | 9.772 | 10.278 | 8.250 |

Median production rose 7.7% for scalar and fell 14.4% for NEON versus original spans. Background activity included translated x86 testing. The original median ranged from 6.96 to 9.04 ms across rotations. Treat these as screening results. An earlier version truncated RGB when alpha saturated. Separate alternating 720-frame trials of that version showed +10.7% for scalar and −12.7% for NEON. Fixing the rounding removed 30,118 differences overall and added one pixel above one level in the 720-frame capture.

**Longer run with the other experiments stopped.** The same builds ran for three rotations with 12 warmups and 720 timed ticks each. All nine ended at `89f201b85e194a04`. These are offscreen production measurements with GL composition.

| CPU path | Median draw ms | Median production ms | p99 production ms | Worst ms | Above 16⅔ ms | CPU s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | 5.409 | 6.739 | 9.023 | 18.529 | 2 of 2,160 | 46.740 |
| Packed scalar | 6.312 | 7.555 | 11.516 | 29.081 | 3 of 2,160 | 53.307 |
| Packed NEON | 4.786 | 6.597 | 9.049 | 58.243 | 8 of 2,160 | 40.826 |

The NEON median advantage shrank to 2.1%. It used 12.7% less CPU overall, but missed more frame budgets. The large isolated pixel errors in motion also rule out automatic substitution. [Calibration and ordered edges](../coverage_match/README.md) address those errors on this device.

## Study archive

The [experiment index](../README.md) lists the retained source, historical harness and current verification tools. The measurements here apply to the original instrumented build.

The verified Wasm SHA-256 was `d3893e28b00f49e772ac0496a1822ea222751d6677a33feacc04c33fbdd9575d`. GL returned `062b3dd8c78c6d36652b59ae7b9220272769a378bfda6237d1314cea8842cf74` and both precision paths returned `14e8bd4c6cec575eea72f30899d459cc122e014cb9b2103da85de568a70bb864`.
