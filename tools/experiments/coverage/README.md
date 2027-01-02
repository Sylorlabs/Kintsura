# Removing hidden game and label work

This experiment modifies a disposable copy of the [native AOT link kit](../../../docs/OLD_HARDWARE.md). It targets Mesa llvmpipe in a hidden 1280 × 800 window. The benchmark advances the moving game and 100 controls independently. No application option or player preference changes.

## Historical comparison

The [CPU span renderer](../spans/span.inc) and indexed GL renderer each ran against their own baseline. Before timing, the [original harness](../README.md) compared all four bytes of every pixel before swap, each material digest, the bee position, score, contacts, actions, owner activity and blade counts. Timed runs rotated case order, skipped readback and checked the workload and final material digest. Production time covers input dispatch through GL completion and excludes swap.

## Variants

Combine the letters in one argument, or use `base` for the original passes.

- `b` keeps the RGBA8 game layer and copies it with `glBlitFramebuffer` and `GL_NEAREST`. The static conservatory still moves under the camera with linear filtering.
- `c` removes a game triangle only when all three vertices are in one convex opaque interior. For absolute distances from the control center the limits are x ≤ 54, y ≤ 26, x + y ≤ 72. The closest corner of that octagon to the rounded rim has about 1.49 px of margin at radius 13.44. The opaque edge threshold is 0.84 px. Triangles crossing the gaps or translucent rim remain in order. The fixed grid check enforces geometry and material assumptions.
- `f` uses interpolated vertex color for game shapes. These primitives normally sample the same constant white atlas texel. Layer copies and glyphs retain their texture fetches.
- `l` caches the rounded label backgrounds and glyph sources in separate full-size RGBA8 layers. Two sets of small quads replay the original straight-alpha blends over the live grass. Storing an already-blended label would change rounding. A first attempt with plain source overwrite lost one glyph sample per label because a neighboring glyph rectangle could contain zero-alpha padding. Maximum coverage preserves that sample for the tested DejaVu glyphs. Combining truly overlapping glyph ink this way would be incorrect.
- `s` adds a persistent stencil to the game layer with `b`. An inward margin of six pixels on each edge of each control leaves 440,000 fully hidden samples. It can reject game shading even for primitives crossing control boundaries.
- `p` restricts an `l` cache update to one label when one click count changes. The background stays unchanged. More than one changed count falls back to rebuilding both layers.

Three further variants test drawing the moving scene directly on the backbuffer (`d`, incompatible with `b`), an extra `glFlush` before the CPU tiles (`q`), and more rejection of empty or offscreen primitives (`x`, requires `c`).

This is a fixed benchmark with no scrolling, exposed game-layer reads, arbitrary text, resizing, toggling overlays or paused reuse. The two label textures, packed depth-stencil storage and label staging arrays require roughly 12.3 MiB of additional storage before driver overhead. Using this in an application would need invalidation when the grid, covered regions, text, fonts, render target or scale change. Pausing or revealing the game would require a complete underlying image.

## Measured checks

The test system was a four-vCPU ARM64 virtual machine with a Debian 12 userland, Xvfb, Mesa 22.3.6 llvmpipe, LLVM 15.0.6 with 128-bit vectors, core GL 4.5 and swap interval zero. The AOT module SHA-256 was `59e19ce6501c954b6e254d7d3247cb2af3458c2733a5977d50e65cfa151d45be` and the CPU span source SHA-256 was `5afec486058402e32a386fe291b0d70de33f2d169dc475e45e394f1149bbb52e`.

For `base` versus `bcflsp` the entire 720-tick span check matched, including the label change on tick 433. Across the run the filter retained 7,153,480 of 12,428,142 foreground game triangles. Each frame still had 100 updates, 38,400 cells and 56,400 blades. The score ended at 13, the material digest at `e381c343ea0658b0`, and the SHA-256 of the 2,949,120,000 raw RGBA bytes in GL readback order was `0fef1d4b6199260f357941cf971aaab7cdd06a72c2ab50014881717c95352fe2`. Two 32-tick checks also matched their respective baselines, one with stock GL grass and eight-bit alpha, the other with CPU spans and the default framebuffer without alpha bits. Both ended at digest `46bcf18a0b8747ef`.

Direct drawing with `d` changed 9,360 channel bytes across the first two ticks with CPU spans and eight-bit alpha. At (1248, 795), counting from the upper left, green was 48 instead of 49 on the first tick. The material digest still matched. Retaining the original game render target with a nearest blit avoided this difference.

### Production measurements

Both 720-frame timed spans runs used 12 warmups. The two cases exchanged order between runs. Both ended at score 13 and material digest `89f201b85e194a04` at tick 732. With `bcflsp`, median simulation was 0.449 ms, draw submission 16.179 ms and final wait 2.746 ms. These separate medians do not add up to the median frame. Average GL payload fell from 3,868,885 to 3,140,975 bytes per frame. The frame with the label change took 47.505 and 21.012 ms in the candidate runs versus 27.431 and 24.173 ms in the original runs. The isolated label update saves upload work but did not reliably lower click latency.

| Span game + grass, 1,440 measured frames each | Median ms | p99 ms | Worst ms | Over 16.67 ms |
| --- | ---: | ---: | ---: | ---: |
| Original passes | 27.574 | 48.223 | 103.525 | 1,440 |
| `bcflsp` | 19.440 | 38.797 | 62.434 | 1,440 |

The combined changes cut median time by 29.5% in this comparison. Every measured frame still missed the target. Shorter runs varied substantially under load. These are hidden software GL measurements without presentation evidence. They do not establish physical refresh delivery, sustained 60 FPS or speed on an older computer.

The separate staged runs help locate the remaining cost. Each row pools four rotations of 12 warmups plus 96 measured frames with the CPU span renderer. No click happened during these shorter runs, so `p` had no update to restrict. The largest change came from the game copy, triangle filter and color-only shader together. The small gap attributed to the labels is sensitive to load. One rotation took longer with cached labels.

| Variant | Median ms | p99 ms | Over 16.67 ms |
| --- | ---: | ---: | ---: |
| `base` | 27.529 | 43.315 | 384 / 384 |
| `bcf` | 20.429 | 34.156 | 384 / 384 |
| `bcfl` | 19.872 | 31.777 | 384 / 384 |
| `bcflsp` | 18.301 | 29.756 | 369 / 384 |

With stock indexed GL grass, the two rotations of 6 warmups plus 32 frames took 66.985 ms median for the original passes and 61.437 ms with `bcflsp`. All 64 frames per case exceeded budget. The [grass overdraw study](../../../docs/GRASS_RESEARCH.md) discusses the cost of the blade triangles on this driver.

Two earlier diagnostics did not justify adding more work. An extra flush before grass submission changed the median from 14.377 to 14.765 ms for `bcfl` in two 6 + 36 runs. Additional empty-primitive filtering with `x` reduced submitted triangles from 670,373 to 446,536 over 68 ticks. Three 8 + 60 runs measured 15.362 ms median with `bcfls` and 18.123 ms with `bcflsx`. These small tests used separate builds during development and are inconclusive about exact cost.
