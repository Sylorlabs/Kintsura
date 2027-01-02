# Four-fragment shading for CPU grass spans

The ARM64 experiment reduced combined process CPU time by **30.2%** on the test Mac. It matched the [CPU span baseline](../spans/span.inc) for all 720 frames of the input trace. This leaves the production renderer unchanged. The span baseline itself differs from stock GL. A separate 720-frame baseline comparison against GL on this Mac found 42,207,139 differing pixels with peak channel error 243.

## Work and limits

The fixture keeps the moving game, 100 independent owners, 38,400 simulated cells, 56,400 blades and 282,000 grass triangles per frame. It still samples the animated state at every root, builds all seven vertices, walks the same clipped scanlines and interpolates in the original floating-point order. The experiment targets 100 integer-positioned 112 × 56 grass controls at 1280 × 800. It uses the existing indexed AOT gate. The reference flag still bypasses spans.

- [record.inc](record.inc) collects unshaded fragments in draw order. Many short scanlines cover zero or one pixel. The default `narrow` variant speculatively fills a slot for the first pixel, committing it only if the interval is nonempty. Empty rows never index a shading grid or touch the atlas. The `batch` variant checks emptiness before interpolation.
- [fragments.inc](fragments.inc) transposes the attributes and colors of four consecutive fragments with ARM NEON. Spare lanes carry gloss strength and dew. The shader preserves division, the exponentiation order and the original mix and rounding steps with `-ffp-contract=off`. It computes lighting in parallel, then blends each RGBA8 result in order. Two lanes can land on the same pixel. Reading destinations together before blending would lose that dependency.
- Each worker uses one pending buffer of 8,656 bytes on this build's stack. A flush before each row with at least 128 queued fragments bounds the maximum at 127 + 112 = 239. The 240-slot buffer also covers rounding up to the next multiple of four. The last valid fragment fills any unused lanes and only real lanes write back. The existing static memory and upload sizes are unchanged.

## Evidence

The machine used an Apple M5 with Apple Clang 21, core GL 4.1 Metal 90.5 and four workers. The window was hidden with swap interval zero. These measurements cover this machine and trace only. They establish neither physical display delivery nor performance on older processors.

The raw readback test compared 737,280,000 pixels or 2,949,120,000 bytes per build in GL order without a tolerance. Peak absolute channel error was zero. The two streams hashed to `64aedad342456984c1f9aba42214ce3816aad7a035846f74645d319dd87188db` with SHA-256. Per-tick state hashes and the game, action and workload traces agreed, ending at `e381c343ea0658b0`. The default GL framebuffer was used, so this checks the RGBA returned by GL without requiring separate alpha storage. A separate three-frame reference smoke with and without the span flag selected Sylor direct, disabled indexing and produced the same final PNG and state `b47d3cdb7a698d22`.

The timing runs used no readback. Order was baseline, narrow, narrow, baseline. Each run had 12 warmups and 720 measured frames, ending at tick 732 with score 13 and state `89f201b85e194a04`. Draw covers all draw submission. Production spans input dispatch through GL completion, excluding swap. Process CPU is cumulative child user and system time across all threads in both runs, including startup, warmup and shutdown. Median and nearest-rank p99 pool the 1,440 measured frames of each case.

| Case | Median draw ms | Median production ms | p99 production ms | Worst ms | Over 16.67 ms | CPU s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| CPU span baseline | 4.158 | 5.352 | 7.069 | 32.888 | 1 | 24.760 |
| Narrow | 2.924 | 4.108 | 5.160 | 6.656 | 0 | 17.282 |

The production median fell 23.2%. Both runs improved separately, from 5.245 to 4.095 ms and 5.403 to 4.116 ms. Background load varied, so a single slow frame cannot establish a difference in reliability.

In an earlier three-way rotation of six warmups and 36 frames per run, median draw times were 4.841 ms for baseline, 4.512 for batch and 3.372 for narrow. Both variants passed a three-frame pixel smoke. An additional prototype packed the tile and atlas indices into two halves of one 32-bit integer, avoiding division during blending. It also cached the destination and queue count locally. That combination passed the same smoke but measured 3.271 ms median draw versus 3.053 for narrow in four alternating short runs. It was dropped. Only narrow went through the full validation and long timing above.

## Study archive

The [experiment index](../README.md) lists the retained source, historical harness and current verification tools. The measurements here apply to the original instrumented build.

The tested Wasm SHA-256 was `59e19ce6501c954b6e254d7d3247cb2af3458c2733a5977d50e65cfa151d45be`. Baseline and narrow staged span sources hashed to `adedc92fa9a2bcd24288564ec40ddec30c2e47c840c27acbabefdc335c981194` and `a1c30f411953d9e2c48e68ca22567ec2164ded3070e4fca3c4cac1a28ff6de37`.
