# Choosing a path for effects

Use the [native ES 3 batch](batch.md) for thousands of animated game effects that share a shader. The [retained overlay](../zk/effects.syl) is for independent, expensive-to-paint UI images, including custom surfaces. For a mesh with changing soft tissue, use the [depth-aware cutaway](GPU.md#fixed-camera-cutaway). For a surface that refracts what is behind it, use [glass composition](w7/GLASS_STACK.md). A cached image alone cannot react to a changing backdrop.

## Native UI

Start with [the fur example](../demo/effects.syl). Give each reusable appearance a skin ID and each placement its own slot. Slots are stable and ordered from back to front. Both IDs range from zero through capacity minus one. A button can change to a private skin while pressed and return to the shared skin when released.

1. Allocate with `fx.init(width,height,capacity,cache_pixels)`. Check for zero capacity. Always call `fx.destroy(&scene)` once, including on error.
2. Call `fx.define(&scene,id,w,h,version)` and `fx.place(&scene,slot,id,x,y)`. Both return a boolean. Include padding for flyaways, shadows and glow in the skin. Use physical pixel dimensions. Change the version when any visual input changes. Moving a slot alone keeps the cached image. Use `fx.remove(&scene,slot)` when it disappears.
3. After edits, call `fx.begin(&scene)`. Zero means success. −1 means invalid scene. −2 means visible images exceed the cache budget. The previous output remains intact. Remove instances or increase the budget and retry.
4. Call `fx.next(&scene)` until it returns −1. For each returned ID, fill all `w*h` pixels of `scene.skins[id].data` in row-major order. Use linear premultiplied RGBA. `fx.rgba(r,g,b,a)` multiplies straight color by alpha. Use finite values with alpha from 0 to 1. To abort painting, restart at begin without advancing. Treat the data pointer as valid only while filling that skin. The scene owns all storage.
5. Check `fx.finish(&scene)`. On success, read `scene.output` and the first `scene.count` rectangles of `scene.damage`, with exclusive right and bottom edges. Present only these regions before editing again. With no changes, skip the upload and wait for input. A game can keep using the previous overlay texture over its world.

## Costs and limits

- A visible skin is painted once per version, even across overlapping instances. The next begin releases images with no visible placements. Hidden skins have no paint work. Application simulation state remains under the caller's control.
- Each pixel costs 32 bytes for four linear f64 channels. The persistent 1080p CPU target costs about 63.3 MiB. Cached images are additional and bounded by the supplied pixel budget. The example allows 4,128 cached pixels, about 129 KiB. GPU game batches bypass this CPU target.
- When a frame changes, visibility checks scan the slot array. The compositor merges touching dirty rectangles, restores the correct painter order, and skips lower layers when a single opaque sprite covers the damage. More than 64 simultaneous disjoint regions trigger a full composition. Animation across the whole screen belongs in the GPU batch.
- If a skin has time-varying simulation or a world-space light, supply the corresponding version changes. Independent simulations generally need separate skins. A thousand instances of one style cost much less than a thousand unique simulations.

## Verification

Run from the Kintsura root on Linux x86-64 with the Sylor compiler at `../Sylor/zag-poc/znc` or set `ZNC`.

```sh
demo/build_effects.sh --test
demo/build_effects.sh --bench
demo/build_batch.sh --test
demo/build_batch.sh --bench
demo/build_gpu.sh --retained "$ASSETS" 1080p
```

For one repeatable check, run `python3 tests/check_effects.py "$ASSETS" --require-fps 30`. It exits unsuccessfully if a correctness check fails or any warm workload exceeds the p95 budget. It reports presses, small moving rings, overlapping rings, fixed-camera deformation and orbit separately. Choose 30, 60, 90 or 120, or omit the flag to measure without enforcing a speed. The first frame is reported separately for the CPU demo.

The CPU tests check every channel against a separate pixel-first reference, including overlapping translucent images, opaque clipping, removal, resizing, budget failure and interrupted paint. The 1080p CPU demo measures the first composition separately, then 60 idle frames and 60 updates of one fur button among 1,000. It also moves all instances offscreen and checks for zero resident skin pixels.

Read the renderer name before comparing machines. For 30, 60 and 120 Hz the respective frame budgets are 33.33, 16.67 and 8.33 ms. Use the 95th percentile and count of over-budget frames alongside the mean. Allow time for the game, input, resolve and presentation. These benchmarks time only their own rendering paths. A software renderer does not establish a physical iGPU minimum.

## Reference run on a software renderer

For the 1080p command above with `--require-fps 60`, llvmpipe (LLVM 19.1.7, 256 bits) produced these warm frame times on the shared Linux runner. The gate failed. These figures are a record of one run under concurrent compiler load, not a hardware minimum or a portable FPS prediction.

| Workload | Mean ms | p95 ms | Frames over 33.33 ms |
| --- | ---: | ---: | ---: |
| Press one of 1,000 shared fur buttons | 1.90 | 2.95 | 0 / 60 |
| 1,000 moving rings, 36 px | 10.51 | 15.92 | 0 / 90 |
| 1,000 overlapping rings, 96 px | 34.50 | 44.45 | 39 / 90 |
| Fixed camera, tissue deformation | 96.61 | 143.63 | 30 / 30 |
| Orbit, all four meshes | 161.48 | 179.13 | 30 / 30 |

The 3D rows use 4× MSAA and prepared vertices. The alternating packed-vertex comparison measured p95 of 204.80 ms for deformation and 189.89 ms for orbit. Other runs saw reversals, so benchmark both before choosing the extra memory. All 16 comparison frames matched the reference exactly. The ring cases use the same shader and instance count but cover 1.30 and 9.22 million quad pixels respectively before clipping. The second case requires shading and blending many more overlapping fragments. Changing the upload strategy alone cannot remove that work.

For a game, measure the entire game frame on the intended GPU with the overlay enabled and disabled. On a machine with an integrated GPU, check the reported renderer before recording a hardware result. Retain the two timing rows per mesh workload and record the output resolution, samples and number of overshoots. A single pass on a shared runner is insufficient to certify the 16.67 ms target.
