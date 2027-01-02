# Full-density CPU rendering with two and four workers

The shared ARM64 Linux VM produced the full scene in **7.893 ms median on two workers**, down from 10.219 ms. Five of 2,160 frames missed 1/60 s. The pixel reference is [scene edges](../scene_edges/README.md), whose CPU grass already differs from stock GL.

The 1280 × 800 input trial keeps the moving game, responsive labels, 100 independent fields, 38,400 cells, 56,400 blades and 282,000 ordered grass triangles each tick. Production code is unchanged.

## Removing work

* `edges` keeps the old renderer. All builds permit zero to three background workers alongside the main thread.
* `cull` [finds a fully opaque run](holes.inc) in each control row and rounds inward to four pixels. Soil alpha starts at 255 and every blade blend keeps that value after rounding. Labels later see the same grass regardless of the background. An 80,000-byte table [clips foreground shading](gaps_all.inc) and skips **553,600 of 1,024,000 camera samples**. Rims retain the original blend. Full-frame replacement also permits skipping the clear and game framebuffer bind.
* `shm` keeps these reductions and replaces the final llvmpipe texture pass. Workers [convert their rows](xframe.inc) in place to top-down BGRA in a shared X image. [XShmPutImage and XSync](xframe.c) complete a 4,096,000-byte copy to a server-owned 32-bit pixmap. Swap uses XRender to copy it to the hidden SDL window. GL still creates the conservatory and refreshed labels.

## Verification

Every tick compares all RGBA bytes, atlas bytes, game words, clicks, eight doubles per cell, tint and paint. For shm, XGetImage reads the **server pixmap** and reverses channel and row order. RGB-only output writes opaque alpha. The eight-bit configuration retains true alpha.

Both variants matched all 2,998,272,000 RGBA and 3,638,092,704 atlas and state bytes per 732-tick cycle. Two workers used eight alpha bits and four used zero. Each also passed a 32-tick check of the opposite mode. The click occurred on tick 433, the final score was 13 and the material digest was `89f201b85e194a04`. All cases passed the owner audit with reversed order and one changed wind.

| Stream over 732 ticks | SHA-256 |
| --- | --- |
| RGBA with eight alpha bits | `2b9445b3a93e5ac2f452a0610d40ca1840e445d45df07b81e7e767936f88d8cf` |
| RGBA with zero alpha bits | `4da6447e7507dcd38cdf90566d35c6de87970e71d5d6b8c00907ebacef91d6e7` |
| Atlas and state, both | `124635191b344eb5a9a4d267207d99647baea8ea54c29ab114cd6681056f214f` |

## Throughput

The VM ran GCC 12.2, Mesa 22.3.6 llvmpipe, LLVM 15 and Xvfb. CPU affinity was 0–1 or 0–3. LP_NUM_THREADS matched the worker count. Each of three rotations had 12 warmups and 720 measured ticks [checked against the trace](../check_cpu.syl). Production covers input through completion including glFinish, excluding swap and verification readback. The p99 uses nearest rank. CPU seconds sum user and system time across all three runs including startup, swap, warmup and teardown.

| Workers | Case | Median ms | p99 ms | Worst ms | Over 1/60 s | Process CPU s | Xvfb CPU s |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | edges | 10.219 | 19.755 | 61.103 | 57 | 50.066 | 0.10 |
| 2 | cull | 10.088 | 19.567 | 42.499 | 60 | 49.255 | 0.12 |
| 2 | shm | **7.893** | 13.580 | 52.798 | 5 | **37.030** | 0.42 |
| 4 | edges | 9.072 | 26.119 | 90.359 | 60 | 79.272 | 0.15 |
| 4 | cull | 8.090 | 15.637 | 70.823 | 16 | 67.439 | 0.13 |
| 4 | shm | **6.099** | 11.454 | 22.321 | 7 | **53.943** | 0.48 |

Relative to edges, shm reduced two-worker median production by **22.8%** and combined application and server CPU by **25.3%**. Four-worker reductions were 32.8% and 31.5%. In all six paired rotations shm had a lower median than edges. Culling alone gave mixed results. Two-worker shm medians ranged from 7.010 to 8.931 ms. Its label change took 10.494, 9.299 and 9.438 ms.

Four workers gave 1.29 times the median throughput of two with shm. Measured application CPU per frame including swap and excluding startup, warmup and teardown rose from 16.198 to 23.269 ms. CPU affinity limits where the work runs. It does not reserve guest CPUs or guarantee comparable host load between runs.

## What still costs time

Separate two-worker diagnostics pooled three 96-frame rotations after 12 warmups. Median composition fell from 1.818 ms in edges to 1.384 ms in cull. With shm, the transfer took 0.164 ms and the final GL wait fell from 2.601 to 0.002 ms. The remaining grass work still took 4.633 ms. In a separate one-worker test of that short prefix, edges and shm took 19.071 and 12.582 ms median. Short trials miss the click and longer stalls.

Across 108 checked ticks, 43% of grass scanlines were empty and later opaque hits hid 35% of fragments. Two prototypes matched all 108 ticks. [Packing eight rows](eight.inc) through a 512 KiB table gave 10.113 ms median against 10.315 for edges in another short two-worker rotation. [Replacing queued hits](reuse.inc) using a last-writer index cost 13.562 ms. The small table gain and the index slowdown left both out of the long trial.

## Limits and verification

These are shared-VM throughput measurements. X11 needs local MIT-SHM, a matching 32-bit visual and XRender. The transfer alone moves 245.76 MB/s at 60 Hz. A visible window could incur compositor, synchronization and physical scanout costs absent here. The opaque interval test is independent of the CPU instruction set, but the renderer uses ARM NEON and fused interpolation. A native x86 implementation and physical laptop tests are still needed. No result certifies 60 Hz delivery.

Run `out/study/check-cpu dual out/dual-core/verified/run` after [building the verifier](../README.md). It checks both framebuffer formats and the three long rotations with two and four workers. The short census, one-worker run and alternative traversal probes are historical diagnostics. The original kit used Wasm SHA-256 `d3893e28b00f49e772ac0496a1822ea222751d6677a33feacc04c33fbdd9575d`.
