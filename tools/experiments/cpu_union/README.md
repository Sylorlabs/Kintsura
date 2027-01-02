# Full-density CPU grass with shared X11 output

The R4 trial's **light** renderer with both two and four workers matched all **2,998,272,000 RGBA bytes** from stock indexed GL. The 732 ticks include wind reversals, brushing and paint, the click at tick 433, a moving game and label changes. Each tick advances 100 independent 384-cell fields and draws 56,400 blades with all 282,000 ordered triangles. The trial uses the existing 1280 × 800 layout with 112 × 56 buttons. This is an isolated experiment. Production sources are unchanged.

## R4 preliminary timing

The exact light path reduced median production time relative to mesa by **23.2% on two workers** and **11.9% on four**. Total application and Xvfb CPU fell by 25.3% and 14.3%, respectively. The less precise combined path had the fastest pooled medians. The extra precision cost 0.285 ms on two workers and 0.979 ms on four in this sample.

| Workers | Path | Median ms | p99 ms | Worst ms | Over 1/60 s | App CPU ms/frame | Process CPU s | Xvfb CPU s | Peak RSS MiB |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | mesa | 11.739 | 30.772 | 117.012 | 172 | 25.255 | 57.906 | 0.14 | 212.0 |
| 2 | combined | 8.734 | 22.381 | 60.736 | 64 | 19.002 | 43.361 | 0.49 | 195.1 |
| 2 | light | 9.019 | 18.699 | 79.523 | 31 | 18.726 | 42.905 | 0.48 | 198.9 |
| 4 | mesa | 7.256 | 17.581 | 46.089 | 25 | 29.018 | 65.933 | 0.13 | 212.0 |
| 4 | combined | 5.411 | 14.216 | 67.798 | 13 | 22.292 | 50.790 | 0.53 | 200.5 |
| 4 | light | 6.390 | 14.251 | 53.419 | 10 | 24.366 | 56.007 | 0.60 | 193.0 |

Each row pools 2,160 measured ticks in three rotating case orders. Every run used 12 warmups followed by 720 measured ticks, with full streaming readback disabled. The [summary](../check_cpu.syl) checks measured game and workload history against the GL replay and checks the final model digest. Production starts before input dispatch and ends after glFinish, excluding swap. Both shared-memory cases also wait for XSync in that interval. The p99 uses nearest rank. App CPU ms/frame includes swap, summed over application threads for the measured interval. Process and server seconds cover whole runs, including startup, warmup and teardown. Peak RSS is the highest Linux process reading over three runs. It includes GL and application memory but omits server-private allocations.

The two-worker light medians were 8.756, 9.135 and 9.263 ms, with label updates at 11.482, 12.254 and 12.086 ms. Four-worker medians were 6.999, 6.698 and 4.850 ms, with updates at 9.811, 9.158 and 7.507 ms. All rotations count. Guest load varied substantially. In particular, the first two-worker mesa run alone accounted for 137 of its 172 late frames. These pooled differences need an isolated repeat.

**Limits.** This shared ARM64 Linux VM ran Mesa 22.3.6 llvmpipe with LLVM 15.0.6, a hidden Xvfb window, zero swap interval and GCC with `-O3 -ffp-contract=off`. CPU affinity and LP_NUM_THREADS matched the worker count. The experiment depends on ARM NEON, fused interpolation, local X11 MIT-SHM, XRender and this driver's arithmetic. The exact result is specific to the checked layout, input history, seeds and driver. It establishes neither visible 60 Hz delivery nor performance on a 2008 x86 laptop. Older machines need a native implementation and instrumented presentation on physical hardware. Even on this guest, both worker counts exceeded the production budget on some ticks.

## Verify the R4 study

Run `out/study/check-cpu union out/cpu-union/r4/run` after [building the verifier](../README.md). It checks all four renderers and both framebuffer formats before summarizing the three timed CPU variants. R4 clamps lit RGB to the unit range before multiplying by alpha. R3 used different arithmetic. Both kits used Wasm SHA-256 `d3893e28b00f49e772ac0496a1822ea222751d6677a33feacc04c33fbdd9575d`.

## What changes

* **gl** uses the original indexed GL renderer and shaders. All cases use the same benchmark input and Wasm AOT simulation.
* **mesa** uses [mesa_precision](../mesa_precision/) with the worker-count restriction relaxed. It uploads a full scene texture to llvmpipe for the last draw.
* **combined** keeps that CPU image. For every scanline [gaps.inc](gaps.inc) finds the intersection of the ten buttons' opaque soil intervals and rounds inward to groups of four pixels. Once a soil pixel has alpha 255, subsequent premultiplied blends keep it opaque. This saves 553,600 camera samples out of 1,024,000. The open intervals still receive camera and game draws. The compositor replays translucent rim hits after the game and before labels. [dual_core](../dual_core/) supplies the band workers, clipping code, top-down BGRA conversion and X11 transport.
* **light** also changes arithmetic and storage. [lighting.inc](lighting.inc) uses even and odd fused polynomial chains for the edge exponential and the 21st power of a highlight. The coefficients were fitted to a separate FP32 shader probe. [gloss.inc](gloss.inc) reproduces the driver's multiplication order for highlights, ambient occlusion, dew and side opacity. Exposed soil uses the same edge function with its own projected coordinates. A soil-only comparison isolated the order of additions and the cubic used to interpolate noise. Each root holds one cell offset and two sample strides. The unused fourth color lane holds warmth until projection replaces it with local y. Every blade still samples the live field. There are no recorded frames, per-pixel corrections or event-specific shortcuts.

### Memory and transfer

The new roots use 64 bytes each, down from 96, saving **1,804,800 bytes** over 56,400 blades. The static stands including soil occupy 6,121,600 bytes. Other arrays include 80,000 bytes for the scanline intervals, 2,508,800 for the grass atlas and 1,251,600 for ordered rim hits. The largest queue held 149 hits per button. The guard aborts at 1,536. The fixed grid and stable owner slots enable reuse of static roots and soil. The renderer still evaluates all motion and coverage each tick.

GNU `size` reported R4 zero-initialized static storage of 47,840,024 bytes for mesa, 43,824,120 for combined and 42,019,320 for light. This includes diagnostic arrays. The latter two replace the static scene image with a 4,096,000-byte shared image and also need an X server pixmap. Both call XShmPutImage and wait for completion with XSync. XRender copies that pixmap to the hidden window during swap. At 60 Hz the shared image alone represents 245.76 MB/s of traffic. Static storage, server allocations and process peak RSS measure different things.

## Validation

The checks compare each server pixmap via XGetImage with the equivalent GL framebuffer readback. They reverse row and channel order and use opaque alpha for the RGB-only visual. The runner requires that combined equal mesa byte for byte on every tick, that neither exceeds one RGBA level versus stock GL, and that light match GL exactly. Four workers check all 732 ticks with eight alpha bits. Two workers check all 732 ticks with zero alpha bits. Both also check 32 ticks in the opposite mode. The owner audit reverses the order and perturbs one wind over 16 ticks.

Each complete replay compares 1,815,119,904 model bytes. They cover game state, click counts, owner identity and metadata, motion and contact parameters, all eight double lanes of every cell, tint and paint. The verifier also checks per-tick digests, actions and workload. The full model SHA-256 is `c35085e841cac51aa9ff6fd387bc895df28acfbfd44a107aec438273dce284f6`. Final state is `89f201b85e194a04`, score 13.

### Stream results

These 732-tick comparisons count each pixel once at its largest absolute channel difference. All nonzero differences were one level. The two short checks in the opposite R4 visuals were also exact for light. The R3 run used two guest CPUs on cores 2–3 and compared the same four paths with alpha enabled.

| Kit | Workers | Alpha bits | mesa vs GL | combined vs mesa | light vs GL |
| --- | ---: | ---: | ---: | ---: | ---: |
| R3 | 2 | 8 | 1,049 | 0 | 0 |
| R4 | 4 | 8 | 1,048 | 0 | 0 |
| R4 | 2 | 0 | 1,048 | 0 | 0 |

| GL and light RGBA stream | SHA-256 |
| --- | --- |
| R3, alpha 8 | `4fbc98a41f93d5fde7093025b3b64bdbfadb2556436d836c011af98a18db06d3` |
| R4, alpha 8 | `26da16448c61915e18b043a06d0889ad1b1671248e792f63558d434e2dcf032b` |
| R4, alpha 0 | `0e260edb16fa9e0bffbee0a2576393b9238352fc7963a3e62036bd1409772e22` |

## Independent lighting check

[probe.c](probe.c) draws one 1024 × 1024 RGBA32F image. At 1,048,576 uniformly spaced values of x in [0, 1), all four lanes matched for `exp2(x)`, `exp(-4*x)`, `pow((1+x)/2,21)` and x. This exercises the fitted approximations on the reference software driver. Neither renderer links the probe.

```sh
P=tools/experiments/cpu_union
Q=out/cpu-union/calibration
mkdir -p "$Q"
cp "$P/probe.c" "$P/lighting.inc" "$Q/"
docker run --rm --init --network none --pull=never --platform linux/arm64 \
    -v "$PWD/$Q:/study" -w /study kintsura-local-span-a64:latest sh -ec \
    'cc -O3 -ffp-contract=off probe.c $(pkg-config --cflags --libs sdl2) -lGL -o probe
     xvfb-run -a ./probe'
```
