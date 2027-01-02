# Matching grass coverage on the Apple M5

The `paired` experiment stayed within **one channel level** for the 720-tick input replay. The explicit unindexed Sylor direct reference and indexed Wasm AOT GL reference returned the same raw RGBA stream. The CPU grass candidate uses GL for startup calibration, scene rendering and edge blending.

The fixture renders the moving game and 100 independent 112 × 56 controls at 1280 × 800. Each tick advances 38,400 cells and shades 56,400 blades with five triangles each. Per-tick state hashes, action counts, game and owner fields matched, ending at score 13 and state `e381c343ea0658b0`. Each column counts pixels using the largest absolute returned RGBA channel difference, with 737,280,000 pixels checked.

| Variant | Any | >1 | >5 | >100 | Peak |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Packed NEON](../precision/) | 2,179,598 | 1,428 | 114 | 18 | 204 |
| arithmetic | 2,179,140 | 1,377 | 105 | 18 | 204 |
| roots | 2,175,367 | 1,275 | 5 | 0 | 7 |
| points and paired | 439,967 | 0 | 0 | 0 | 1 |

## What transferred

* `arithmetic` changes only CPU code. It folds the grid multiplier into X sampling, reorders spring and horizontal normal multiplication, and clamps partial edge color after each blend. Those edits helped a little but left all 18 large errors. This comparison still uses the existing GL compositor.
* [Calibration](calibrate.inc) samples an affine XY texture through the shader's root expression at startup. Transform feedback returns grid coordinates, length and lean for each blade. A separate sweep captures two low bits of inverse square root for every binary32 significand and exponent parity. The CPU assumes positive normal values, scaling by powers of four and at most one step of error relative to the rounded double result. This removes rare movement across 1/256-pixel coverage ties. It assumes a fixed grid, owner order, seeds and tints. Other drivers and dynamic changes need independent validation and cache invalidation.
* [Ordered edges](points.inc) leave partially covered soil in the packed atlas and replay blade hits there as premultiplied GL points before labels. This preserves intermediate saturation and rounding over the moving background. Each owner has a 1,024-hit guard that aborts on overflow. A CPU compositor with the background in memory could blend hits directly in order. No GL-free path was tested. An offline calibration could only target the matching shader, device model and fixed root inputs.
* [Paired viewport conversion](paired.inc) snaps both sides in four NEON lanes, preserving the [expression order](pairedbody.inc). Its entire replay matched `points` byte for byte. This optimization is independent of calibration, subject to the existing M5 viewport model.

The final path used 18,890,064 static host bytes plus 18,772 bytes per worker, a 2,508,800-byte atlas and six draws per frame. Compared with packed NEON, it added one draw and 112,182 upload bytes on average across 720 ticks. These counters exclude two startup feedback passes, 12,544 bytes of startup input and 5,096,704 bytes of startup readback. Calibration alone took about 9–11 ms in one set of warmed driver runs. A separate readback process took 169 ms for calibration. First-frame cost matters.

## Timing

Apple M5, macOS 26.6.2, Apple Clang 21.0.0, GL 4.1 Metal 90.5, hidden window, swap interval zero and four workers under shared load. Three rotations of 12 warmups and 180 measured ticks per case used no frame readback. Production covers input dispatch through GL completion, excluding swap. CPU seconds sum process user and system time including startup and warmup.

| Path | Draw median ms | Production median ms | p99 ms | Worst ms | Over 1/60 s | CPU s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Original spans | 7.250 | 8.645 | 15.418 | 20.500 | 1/540 | 13.726 |
| Packed NEON | 6.087 | 7.437 | 18.906 | 21.084 | 8/540 | 11.572 |
| Paired | 6.914 | 8.378 | 17.677 | 36.801 | 6/540 | 12.806 |

Paired used 6.7% less CPU than original spans and 10.7% more than packed NEON. An earlier three-way rotation comparing packed NEON, points and paired gave median production of 7.181, 8.309 and 7.909 ms. The variation and missed deadlines limit conclusions. Neither physical display delivery nor sustained 60 FPS on old laptops was established.

## Study archive

The [experiment index](../README.md) lists the retained source, historical harness and current verification tools. The measurements here apply to the original instrumented build.

The tested Wasm SHA-256 was `d3893e28b00f49e772ac0496a1822ea222751d6677a33feacc04c33fbdd9575d`. Raw RGBA hashes were `062b3dd8c78c6d36652b59ae7b9220272769a378bfda6237d1314cea8842cf74` for both GL references and `21ad43de965ec935d02b984e5db9b0507340c08216ca41db97fc63b93b30f34e` for both ordered-edge variants.
