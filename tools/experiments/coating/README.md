# One texture update for 100 painted Meadow controls

[The pair stream](candidate.patch) kept all 70,800 grass blades and all 100 independent simulations at **358,656 bytes, one texture update and one draw** per steady frame on both tested browsers. That saves 61.4% of the default split upload and 11.1% of the existing cropped upload. It removes 100 texture calls from the latter. The implementation only changes how the web renderer sends and reads binary32 values. The current web host uses this path only for **Smaller transfers**. The lab reverses the recorded change in disposable copies to recover the earlier cropped implementation. Wetness scatter remains experimental.

## What traveled over WebGL

| Path | Median bytes per rendered frame | Steady texture updates | Draws | Extra retained payload |
| --- | ---: | ---: | ---: | ---: |
| Original split, speed | 928,000 | 2 | 1 | 0 |
| Original split, transfer | 403,632 | 101 | 1 | 0 |
| Pair stream, transfer | 358,656 | 1 | 1 | 155,800 B |
| [Wetness scatter](scatter.patch), transfer | 346,408 | 1 | 2 | 131,072 B |

All four send 307,200 bytes for XY at 32 × 12 per control plus 6,400 bytes of instance data. Original cropped updates send 5,627 texels of RGBA32F. The pair stream sends the same rectangles as 5,627 RG32F texels plus five texels of row padding, appended to the XY upload. Wetness scatter sends 4,101 points with two unsigned 16-bit coordinates and one float each in a separate buffer update. Texture counts omit buffer calls. Byte totals include buffer payloads. The first frame after the benchmark's preliminary stroke also clears old paint. Scatter uses the original patch calls on that frame.

## Why the pair stream works

A changed rectangle is complete if every nonzero coating cell changed at binary32 precision. When the root and memory lanes are zero throughout, tip and wetness describe the entire coating. Untagged grass and velvet read it in the vertex shader. Negative instance Y selects the packed layout. The other bits store the XY row, rectangle origin, shape and pair offset in exactly representable integers. Each fetch checks the rectangle independently. This preserves the original clamped four-tap interpolation at borders and across packed row boundaries. The extra rows cost 76,800 bytes on each side of the upload plus 2,200 bytes of CPU bookkeeping in Meadow.

Only a complete contiguous dirty strip can replace the stream. The renderer preserves prior offsets for sleeping controls. A wholly unchanged coating set sends no coating data. During a mixed update the packet can carry unchanged neighbours when their inclusion and padding cost no more than the original changed patches. On a return to RGBA the repair rectangle includes the first compact footprint, the previous compact footprint and the new changes. This clears any stale mark and can send more bytes than a single sparse edit. In the sparse memory test 34 scattered edits cost 146,592 bytes with pairs and 107,168 with ordinary cropping. The existing patch counter counts changed owner rectangles. Saved bytes include the costs of padding and retained neighbours.

The layout requires one strip, 32 columns, at most 16 rows and at most 49,152 cells. The first packet must include at least 16 eligible untagged fibres. The extra texture rows occupy up to one quarter of the XY height rounded up. Dense, single-texel, over-budget and ineligible patches still have a regular path. An isolated tip or wetness edit inside a retained pair rectangle can update just eight bytes. After resetting the same owner, an isolated edit to an ordinary RGBA tile still sends 16 bytes. Reference lock and interleaved packing bypass both optimizations. Changing transfer priority can rebuild the textures. The host defines `KINTSURA_PAIRS` only for a separate vertex shader on first useful packet. The standard preprocessed shader is unchanged. Failed links fall back to ordinary uploads, and a successful program stays cached across priority changes. Changing the light invalidates that cached program after the new standard program links.

## When to consider scatter

Scatter uses `EXT_color_buffer_float`, a single-sample framebuffer and a masked point draw into the wetness channel of the existing coating texture. It leaves the main material shader unchanged. It accepts pure wetness changes to zero or normal binary32 values up to one. Small single-texel changes, multi-channel changes, dense tiles, subnormals, unsupported contexts and overflow use ordinary uploads. Its 8,192-point limit reserves up to 64 KiB each in CPU and GPU buffers. Painting across all controls or changing other lanes can still cost 101 texture updates. On tiled GPUs a framebuffer switch may cost more than the extra 12,248 bytes per frame saved over pairs. Prefer testing the extension-free pair path first.

## Historical comparison

The [staging harness](../README.md) checked the built sites against the release renderer and vertex shader, patched separate copies and served them over loopback. Current transfer checks live in [site_transfers.mjs](../../../tests/site_transfers.mjs).

The original `candidate` directory contains the release, `base` has the pre-stream renderer, vertex shader, preview and original transfer test, and `scatter` applies the experimental patch over that baseline. Both the release and the baseline retain lens support. `sha256.json` records the staged files. Every browser run writes its own log and JSON under the engine name. Timings add `results.json`, the raw traces, wind records and screenshots. All byte counters are host submissions. They exclude driver copies and presentation.

## Verification on Apple M5

[The transfer test](../../../tests/site_transfers.mjs) matched 78 pairs and 191,149,692 RGBA bytes for the release in each engine. All three variants passed the original 54 pairs and 115,645,692 bytes covering strip boundaries, every Atelier finish, scale changes, priorities, erasure, one-texel accounting and eviction. The additional 24 release checks cover the natural strip limit, packed offsets, partial edits, tags, stale repairs, memory accounting, resize, reference, pinned interleaved, program reuse and a simulated optional shader failure.

[Independent framebuffer comparisons](exact.mjs) loaded the original reference renderer and shaders separately from the candidate. They also inspected the WebGL call arguments, checked every simulation lane before and after drawing and verified GL state restoration. Per browser the pair patch matched 196 further image pairs and 523,925,528 bytes. Scatter matched 194 further pairs and 517,633,528 bytes. The extra two pair checks change the material while retaining the same numerical lanes. Both matched all 120 consecutive painted Meadow ticks and the pinned state digest `c6915eed27965001d750572f96711ca59fed5fb4689d643ae68066d41213b93e`.

[The float texture probe](atlas.mjs) additionally matched 49,182,216 visible binary32 values per patch per engine. It read the RG32F and RGBA32F textures into temporary framebuffers and decoded each owner's six sampled lanes, including cells between blades. It covered 1-row and 16-row grids, 128 and 129 owners at 32 × 12, odd dimensions, seven-slot strips, hidden and swapped owners, and overflow. On the last 12 frames of each scatter case it suppressed the extension lookup to exercise ordinary uploads. The probe itself still used the extension to inspect the textures.

[Program checks](programs.mjs) captured the first optional setup, including shader compilation, link status and uniform binding, in 3.9 ms on Chromium and 4 ms on WebKit. These are individual observations, sensitive to driver caches. Three cycles through speed, transfer and reference reused one optional program. All six cached handoffs took less than the browser timer resolution. Seventeen further pixel comparisons per engine covered program switches, rejected and successful light changes, and WebGL context loss and restoration. The mixed lens case matched another 5,197,496 bytes per engine and exercised lens eviction followed by canvas reuse. The release checks are in `out/coating-lab/release-3/`.

## Earlier prototype timings under shared load

The measurements below predate the optional program, link fallback and single-pair update in the release. Use the [Meadow benchmark](../../../tests/site_bench.mjs) for current measurements.

The [original Meadow benchmark](../../../tests/site_bench.mjs) ran on Apple M5 with Chromium 151 and WebKit 26.5 through Playwright. Each case ran twice per browser with a fresh page, 3.15 s warmup and 600 updates per control over ten seconds. The first pass followed the table order and the second reversed it. Readbacks were separate. All 16 runs ended with 100 distinct control histories and the same full-state digest `498e77218a809f5b1da00dfe095c37cdd82b8da308d762b308b1de8ec7783549`.

| Path | Chromium submission mean ms | WebKit submission mean ms | Chromium GPU median / p95 ms |
| --- | ---: | ---: | ---: |
| Original split, speed | 0.335 | 0.356 | 3.93 / 5.35 |
| Original split, transfer | 0.384 | 0.430 | 4.79 / 5.44 |
| Pair stream | 0.355 | 0.513 | 4.66 / 5.34 |
| Wetness scatter | 0.269 | 0.422 | 4.63 / 5.41 |

Submission means pool rendered frames only. Chromium reported 300 GPU samples per case. WebKit had no GPU timer and rounded individual submission intervals to milliseconds. A zero sample there means below timer resolution. The pair stream issued one texture update on every one of its 2,400 rendered frames across the two browsers. Its maximum was 360,960 bytes on the initial cleanup frame. Scatter averaged about 1.17 texture updates and reached 408,032 bytes on cleanup.

**The reproducible gains are in submitted bytes and calls.** Chromium's median simulation time alone varied from 0.5 to 2.3 ms despite identical simulation code. WebKit's mean submission time was higher for pairs than for either original path. These runs establish no reliable speedup, physical presentation rate or result on old hardware. The count reductions depend on the recorded wet field. Dry, dense or frequently repainted fields can behave differently. Raw local results for these runs are in `out/coating-lab/measured/{chromium,webkit}/results.json`.
