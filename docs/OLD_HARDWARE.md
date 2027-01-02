# Greenhouse hardware check

Use this test to find out what a particular laptop can run. It keeps all windows hidden, leaves the display mode alone, records the renderer and writes a local trace archive. It never contacts a server. A smoke pass establishes compatibility with the tested scenes. It does not establish sustained frame rate or display delivery.

For a real display, [capture the frame tags](PRESENTATION.md) during a separate visible run. The reader reports missing and repeated IDs, disagreements between scan lines and sample times. Keep the capture with the uninstrumented production measurement.

## Prepare on the development machine

If the target already has a [native build](GREENHOUSE_NATIVE.md), use [the hardware command](NATIVE_TESTS.md) on that host or copy the matching kit’s hardware executable and run `./hardware` with `--binary ./greenhouse`. To build without a Sylor compiler on the target, prepare a link kit.

```sh
export ARCHIMEDES=/absolute/path/to/archimedes
kintsura native --linux-kit x86_64 --out out/old-laptop
tar -C out/old-laptop -czf out/greenhouse-linux-x86_64.tar.gz kit
```

Use `--linux-kit arm64` for a 64-bit ARM installation. A kit contains the native Sylor ELF object, its source, the SDL host, embedded shaders, the runner and a SHA-256 manifest. The source architecture can differ from the target. The link step rejects the wrong CPU or changed inputs. The manifest detects accidental changes. Use a kit from a trusted source.

For optional exact acceleration, add `--wasm2c /path/to/wabt/bin/wasm2c --wasm-compiler "$ARCHIMEDES"` during preparation. This also stages WABT runtime sources and generated C. The renderer keeps the same density and shaders. See [the acceleration checks](GREENHOUSE_NATIVE.md#display-policy-and-optional-native-acceleration). The direct kit is smaller.

### Linux requirements

The target needs a 64-bit Linux installation. The current executable requires SDL2 with geometry support, FreeType, libpng, OpenGL libraries and DejaVu fonts installed at the Debian paths. The probes and archive writer use the included native hardware executable and OpenSSL. To link locally, include a C compiler, pkg-config and development headers. On Debian 12, provision these packages while preparing the OS or from offline installation media.

```text
make gcc libc6-dev pkg-config openssl libsdl2-dev libfreetype6-dev libpng-dev
libgl-dev libgl1-mesa-dri fonts-dejavu-core
```

Optional Noto CJK fonts improve coverage for non-Latin names. Xvfb and xauth are only needed for virtual X11 testing. A 32-bit operating system cannot run the current kits. The x86 kit uses the baseline x86-64 CPU target. Availability of modern drivers, fonts and SDL on a specific old machine must be checked there.

## Run on the target

From the copied archive, run the following in a terminal under the laptop's usual desktop session. A native test needs access to that session's graphics driver. Do not substitute a virtual display for the actual laptop driver.

```sh
tar -xzf greenhouse-linux-x86_64.tar.gz
cd kit
./hardware --link
./hardware --environment physical --label laptop-a \
    --paths native mesa preview --out smoke
```

The first command inside the kit links the executable without downloading anything. The second runs a brief audit and writes `smoke/report.json`, raw logs, CSVs, screenshots and `smoke.zip`. Use a fresh output name for each run. Supply a non-sensitive label and select the actual environment from `physical`, `vm`, `translated` or `unknown`. The runner stores hardware and software details, the label, normalized commands and selected rendering flags. Review logs before sharing the archive.

| Path | What it requests | Meaning of success |
| --- | --- | --- |
| `native` | Linux OpenGL 3.3 core or macOS 4.1 core, with a GL 2.1 compatibility retry | The normal shader path ran. Inspect the reported renderer since a system can already be using a software GL driver. |
| `compat` | Force the full-density OpenGL 2.1 path | See the selected pipeline and context in the report. |
| `cpu-roots` | OpenGL 2.1 with CPU sampling of blade roots | Tests drivers without vertex texture fetches. |
| `mesa` | Linux Mesa llvmpipe with `LIBGL_ALWAYS_SOFTWARE=1` and `GALLIUM_DRIVER=llvmpipe` in test subprocesses | The full-density shader path ran on the CPU. Compare speed separately. |
| `preview` | SDL dummy video and its software renderer | The same state and input model ran with simplified graphics. This preview cannot earn a production-quality pass. |

The native check forbids silent substitution of the SDL preview. The [compatibility renderer](LEGACY_GL.md) uses GLSL 1.20, ordinary vertex buffers and framebuffer objects. It can use CPU root sampling and byte textures on drivers without floating-point texture support. Some blade-edge samples differ from the modern path. A working context alone cannot establish performance or pixel equality. If the native path fails but Mesa passes, try a full-density interactive launch with `LIBGL_ALWAYS_SOFTWARE=1 GALLIUM_DRIVER=llvmpipe KINTSURA_REQUIRE_GL=1 ./greenhouse`. Use `./greenhouse --software` for the simplified preview.

## Progress beyond a smoke check

| Profile | Warmup and measured ticks per main scene | Scope |
| --- | --- | --- |
| `smoke` | 4 + 12 | Desktop, inventory, empty window, 100-button screenshot, UI-only, game, plain buttons and active grass. |
| `sample` | 60 + 240 | Also still, moving, paused, idle and scrolling scenes. |
| `full` | 1,800 + 7,200 repeated three times | Same extra scenes, plus rotated game, plain and grass runs with matching game input. |

```sh
./hardware --environment physical --label laptop-a \
    --paths native --profile sample --out sample
./hardware --environment physical --label laptop-a \
    --paths native --profile full --out full
```

On a slow CPU the full run can take hours. Use `--timeout SECONDS` to adjust the default 3,600 second limit per subprocess. The runner preserves completed logs on failure. A numeric exit status of 1 means a requested path, execution, or consistency test failed. A failed probe marks its dependent scenes blocked and still lets the other paths run. The optional legacy probe is informational. A run with all requested compatibility checks passing returns 0 even if frame deadlines were missed. Inspect `production_budget` on each case. Use `--reference` to force direct simulation in benchmarks, `--linear` to disable index reuse and `--threads N` to change worker count. None of these settings reduce the blade count.

The replay tests report simulation ticks separately from submitted screenshot frames. Benchmarks count measured rows independently of the executable's counter. Warmup and the separate grid readback are outside the score. The active grid requires 100 visible owners, 100 updates and 56,400 blades per tick. The runner checks matched game and action streams, repeated final state and cross-renderer replay equality. The archive can be checked offline from the repository.

```sh
kintsura test native hardware /path/to/smoke.zip
# For a known legacy context failure with working Mesa and preview
kintsura test native hardware /path/to/smoke.zip --blocked native
# Compare the same application and trace across machines
kintsura test native hardware smoke.zip --compare second-machine.zip
# Pool all rotated runs from an uncompressed hardware report folder
kintsura test native stats full --hardware native
```

## Interpreting the numbers

The target budget is 1/60 second. A scored case passes production only when all sampled frames complete through `glFinish` within the budget. Raw CSVs include simulation, drawing, wait, swap, interval, actions, geometry and uploads. GPU waiting is already included in production. `nominal_hz` is the desktop mode reported by SDL. Zero indicates no rate was reported.

The Linux GLX probe checks whether the current server advertises OML sync counters and Intel swap events. Even on a server that supports them a hidden drawable cannot prove that a fresh frame reached a physical display. No display, desktop recording or physical refresh counter is accessed for scoring. Every report records `presentation: unverified` and `displayed_frames: null`. A display claim requires a separate visible test with verified presentation timestamps or synchronized external capture.

## Earlier core-only tests

These runs predate the [new automatic compatibility retry](LEGACY_GL.md#validation-and-measurements). A GL 2.1-only environment can now run the complete 100-control workload with the required extensions.

- An Apple M5 under macOS 26.6.2 passed the hidden sample profile at full density. The separate scroll case included a production overrun. This profile does not re-score the [longer native runs](GREENHOUSE_NATIVE.md#native-measurement-notes).
- A Debian 12 x86-64 executable ran under CPU translation on Apple Silicon. Both desktop and inventory replays passed under SDL dummy and Xvfb with Mesa llvmpipe. The 182 desktop and 217 game ticks matched their Apple Silicon model logs byte for byte. Node replayed the exported sensor samples against the generated WebAssembly module and matched 417 desktop updates and 467 inventory updates. This caught an x86-64 visibility error for negative coordinates. The C caller and native Sylor wrapper now agree on full-width signed coordinates. The 100-owner isolation audit also passed.
- On Debian 12 ARM64 in a virtual machine, a separate test set `MESA_GL_VERSION_OVERRIDE=2.1` for the native probe. The legacy query reported 2.1. The ordinary 3.3 context failed. The Mesa path cleared the override for its subprocesses and ran full-density OpenGL 4.5 with llvmpipe 22.3.6. The software preview ran too. Each path completed the 12 measured input frames. The Mesa path exceeded 16.67 ms on all 12. The archive kept the native failure separate from successful fallback execution. This simulates a capability limit only.
- Neither virtual GLX server exposed OML sync counters or Intel swap events. No physical 2008 Intel laptop was available. Translated and virtual results provide execution evidence only. They cannot predict the performance of an older CPU or its integrated graphics.

### Comparing CPU architectures

One seven-tick stress check initially produced different digests despite matching click counts and bee positions. Building the Mac host with floating-point contraction disabled reproduced the x86-64 digest. The build now disables contraction for the host as well as the generated simulation code, matching the Linux kit. Compare the complete initial state and commands when investigating a mismatch. A different recipe, seed, sample count or compiler policy can change the trace.

The short x86-64 full-shader run submitted one warmup frame and six measured frames under Xvfb with Mesa llvmpipe. All six exceeded budget. Every measured frame had 100 visible owners, 100 updates and 56,400 blades. The x86-64 software preview and Apple Silicon GL run with the same inputs agreed on the actions, game trajectory and final digest `a095f5a63758483f`. The separate four-warmup, twelve-measured smoke runs reached `06e3960f034d6332` on translated x86-64, virtual ARM64 and Apple Silicon. These digests identify the tested default recipes and sample counts only.
