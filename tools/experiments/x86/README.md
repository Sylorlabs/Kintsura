# SSE2 grass spans on Linux x86-64

This is an isolated port of the [four-fragment shader](../fast_spans/README.md) for the moving 1280 × 800 game and 100 independent grass controls. All 38,400 simulated cells, 56,400 blades and 282,000 grass triangles remain live. The reference is the [CPU span rasterizer](../spans/span.inc), which already differs from stock GL.

[The shader](fragments.inc) transposes four fragments with SSE and preserves the original operation order and division. It blends **one destination at a time** because two fragments can hit the same pixel. [SSE2 conversions](packed.inc) keep a pixel's four channels together. A float clamp and truncation preserve RGBA8 rounding after the original 0.5 bias. The existing [narrow scanline loop](../fast_spans/record.inc) fills the queue.

## Study archive

The [experiment index](../README.md) lists the retained source, historical harness and current verification tools. The measurements here apply to the original instrumented build.

`base` and `sse2` use the original game and labels. `covered` and `covered-sse2` add the [fixed-grid coverage flags](../coverage/README.md) `bcflsp` to each. `overlap` also [starts the tile workers before game submission](../cpu_floor/README.md). Use the generated runner with this fixed scene. The optional `--rest` pauses the comparison every 96 ticks to share the test machine. `--skip` advances the game and physics without drawing the prefix, so the first rendered tick starts with cold caches.

## Evidence and limitations

The host was an Apple M5. Docker ran Debian 12.15 amd64 through QEMU with a four-CPU quota. GCC 12.2 compiled with `-march=x86-64 -msse2 -mfpmath=sse -ffp-contract=off`. CPUID and Mesa reported SSE2 enabled, SSE3, SSSE3, SSE4 and AVX disabled. Disassembly of `shade_pending` showed four `divps`, four `cvttps2dq`, four `packssdw` and four `packuswb`. This is a 64-bit Linux check. It cannot establish support for a given laptop's OS, GL driver or screen.

* [Synthetic queues](order.c) matched the original fragment loop for lengths 0 through 239 with repeated destinations. The independent-owner audit passed all 16 ticks with reversed order and a change to just one owner's wind.
* The CPU check ran two processes in lockstep for 732 ticks. It streamed and compared **1,836,441,600 atlas bytes** and **1,798,963,200 physics bytes** per case, plus all game words and click counts. No differences. The atlas CRC32 was `bca9f68e`, the final score 13 and the material digest `89f201b85e194a04`. This check runs the game update and the four-thread tile pass without GL or label rendering.
* The integrated checks used hidden Xvfb, Mesa 22.3.6 llvmpipe, LLVM 15.0.6 with 128-bit vectors, core GL 4.5 and swap interval zero. Each eight-tick window compared 32,768,000 bytes of GL RGBA readback per case plus the underlying atlas, physics, game and click data. All matched, including the label change at tick 433. Only the windows below checked the complete framebuffer.

| Ticks | Alpha bits | Cases | RGBA SHA-256 prefix |
| --- | ---: | --- | --- |
| 1–8 | 8 | All five | `4d06acd4af29` |
| 429–436 | 8 | Base and overlap | `65537549c6e2` |
| 725–732 | 8 | Base, SSE2 and overlap | `bf6b8400c408` |
| 1–8 | 0 | All five | `cf1d98b0b40b` |

The short no-readback run used two warmups and six measured frames per case. All 30 frames exceeded 1/60 s from input through GL completion. SSE2 showed no speedup in this run. **QEMU translation and hidden software GL cannot measure a laptop's speed or physical presentation.**

| Median production ms | Original game | Covered game | Covered game with overlap |
| --- | ---: | ---: | ---: |
| Baseline spans | 663.8 | 464.7 | Untested |
| SSE2 spans | 670.2 | 498.1 | 542.9 |

The tested Wasm SHA-256 was `59e19ce6501c954b6e254d7d3247cb2af3458c2733a5977d50e65cfa151d45be`. Baseline and SSE2 span sources hashed to `adedc92fa9a2bcd24288564ec40ddec30c2e47c840c27acbabefdc335c981194` and `aba614e5cf61ad6a7208436671111d16eb9f03bb23fc88d142f0231ed251f3f1`. Each run saves CSV and JSON summaries. Raw images and tile buffers stay in memory.
