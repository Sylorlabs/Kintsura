# Full-density OpenGL 2.1 rendering

The native desktop and game first request their usual core context. If creating it or initializing its shaders and buffers fails, they retry with a GL 2.1 compatibility context and GLSL 1.20. A compatibility driver may advertise a later version. Check the selected `pipeline` as well as the GL version. `KINTSURA_REQUIRE_GL=1` rejects the simplified SDL software preview. Mesa software GL can still supply a full shader implementation.

Use the [native build instructions](GREENHOUSE_NATIVE.md) or [offline Linux kits](OLD_HARDWARE.md). The operating system, SDL2, font and 64-bit CPU requirements still apply. The compatibility path needs a working GLSL 1.20 compiler, a maximum texture size of at least 1,280, and ARB or EXT framebuffer objects for the cached game layer. It uses ordinary vertex buffers, five vertex attributes, one draw per control and one two-plane state texture per occupied slot when needed. It requires neither instancing nor vertex array objects. GL elapsed queries are disabled on this path. The normal production measurement still waits for GL completion.

| Pipeline | Motion and paint | Coatings such as frost |
| --- | --- | --- |
| `core330` | Shared instanced reference shader | Shared atlas |
| `core330-turf` | Same geometry with just the grass and hair fragment branches on Mesa llvmpipe | Original shader on the same atlas |
| `compat120-vtf` | Vertex texture sampling when supported | 32 × 24 RGBA32F texture |
| `compat120-cpu` | CPU samples the same four neighbors at each root | 32 × 24 RGBA32F texture |
| `compat120-bytes` | Same CPU sampling when floating-point textures are unavailable | 128 × 24 RGBA8 texture with one binary32 value per texel |

[The generator](../tools/sylor/native_shader.syl) derives the compatibility programs from the same vertex and fragment files during the build. [The GL 2.1 host](../host/living/legacy.c) caches the two four-byte random variations per blade and the original triangle sequence. Seven distinct vertices form five triangles per blade when the indexed readback matches. Reference or linear mode streams the same triangles with 15 vertices each. A 100-control active grid still has 56,400 blades and 38,400 independent simulation cells. Position and draw order are separate from the physical slots.

The CPU path caches sampling offsets and weights. It interpolates motion once per blade and checks all four coating channels on every dirty surface. If their converted float values match the previous upload, the paint vertex buffer remains intact. A resize, seed change, height change, density change or change between indexed and linear geometry rebuilds the corresponding mesh. A new owner starts dirty even after slot reuse. The cache is bounded by the 100 slots and released when the GL context closes. The byte texture path decodes the four little-endian bytes of each finite state float in the fragment shader. GPU arithmetic may flush subnormal values to zero.

## Run a hidden check

From the kit directory, use a fresh output name for each run. The kit includes its own Sylor hardware runner. Install OpenSSL for file checksums. It writes the actual driver string, capture files and per-frame CSVs. A GL probe creates the context and compiles the shaders. During rendering the selected optimizations are subject to a separate startup readback check.

```sh
./greenhouse --probe
./greenhouse --probe --legacy
./hardware --environment physical --label laptop-a \
    --paths native compat cpu-roots --out profiles
```

- `native` allows the normal core-to-compatibility retry. `compat` forces the compatibility renderer. `cpu-roots` also disables vertex texture reads. The corresponding process flags are `KINTSURA_LEGACY_GL=1` and `KINTSURA_CPU_ROOTS=1`.
- On a machine with only compatibility GL, `native` and `compat` may choose the same path. On Linux, request `mesa` too if a separate llvmpipe reference is available.
- The core shader specialization runs only on llvmpipe after a matching readback against the general shader. `KINTSURA_ALL_MATERIALS=1` keeps the general shader. Reference and linear runs also retain the general core shader.

The offline image checker needs Pillow on the analysis machine and a core reference plus at least one compatibility path in the same archive. It assumes the default journal recipe. It compares every logged state, model sample and ordered event, including the single 59-to-60% unlock, before checking game, action and final state digests. The only masked area is the settings panel's diagnostic upload row. The regression limits are a mean absolute error below 0.1 on every 8-bit channel and fewer than 0.1% of channel values differing by 16 or more. These thresholds detect large changes. The checker prints peak and mean errors to expose sparse rasterization differences.

```sh
kintsura test native hardware profiles.zip
kintsura test native legacy profiles.zip
```

For a virtual Mesa capability test, run the following inside the Debian kit directory. The runner removes the overrides in the separate `mesa` subprocesses. Hiding the ARB framebuffer extension exercises the EXT entry points. These settings constrain the advertised features of a recent driver. They do not reproduce the instruction limits, memory bandwidth or compiler of an old GPU.

```sh
xvfb-run -a env MESA_GL_VERSION_OVERRIDE=2.1 MESA_GLSL_VERSION_OVERRIDE=120 \
  ./hardware --environment vm --paths native cpu-roots mesa --out capped
xvfb-run -a env MESA_GL_VERSION_OVERRIDE=2.1 MESA_GLSL_VERSION_OVERRIDE=120 \
  MESA_EXTENSION_OVERRIDE='-GL_ARB_texture_float -GL_ARB_framebuffer_object' \
  ./hardware --environment vm --paths native mesa --out bytes
```

## Validation and measurements

Hidden 1,280 × 800 windows ran with swap interval zero, one Wasm AOT worker and indexed geometry. The hardware checks compared 182 desktop ticks and 217 inventory ticks on an Apple M5, a Debian 12 ARM64 virtual machine and a translated Debian 12 x86-64 process. All three used the same compiled numerical WebAssembly module. The web replay matched the 417 desktop and 467 inventory field updates and the ordered decisions. All 100 owners passed the reverse-order and isolated wind checks. The 4 warmup plus 12 measured grid ticks ended at digest `06e3960f034d6332`. Neither Linux environment represents a physical legacy GPU.

- Apple OpenGL 2.1 over Metal 90.5 used GLSL 1.20. Across the desktop, inventory and grid comparison with core 4.1, the worst per-channel mean absolute error was 0.000056 with vertex texture sampling and 0.027345 with CPU roots. Individual edge samples differed by as much as 51 and 223 levels respectively. These are sparse coverage differences, so the compatibility path does not promise identical pixels. The separate Sun & Shade project matched 13 desktop and 14 inventory actions and the website's simulated fields on both GL 2.1 paths.
- The ARM64 VM used Xvfb and Mesa llvmpipe 22.3.6. With version caps it automatically retried GL 2.1. Compared with its core 4.5 reference, vertex texture sampling had zero channel error on the tested scenes. CPU roots and the forced RGBA8 texture path differed by at most one level. The x86-64 Xvfb smoke run also selected the GL 2.1 vertex texture path. Its translated active grid took 2,371 ms at the median, with all 12 measured frames over budget.
- The build now limits the compatibility coating program to frost and the selected imported materials, using the existing website shader markers. A subsequent replay with revised frost lighting compared the updated shaders within each build. The Apple GL 2.1 and ARM64 packed paths passed. A separate water and honey material import on the Mac produced matching desktop captures apart from the settings upload counter.

A separate negative test hid both framebuffer extensions from SDL. The native probe failed and the runner marked dependent cases blocked. The separately requested SDL preview still ran and remained unscored.

### Short production diagnostics

The moving game and 100-control `input` trace ran three times per pipeline with rotated order. The Mac measured 240 ticks after 30 warmup ticks in each run. The VM measured 12 after 4. Each row pools the three runs and excludes image readback. Times cover input through `glFinish`, excluding swap. These are development snapshots under variable host load. The translated Linux test was active during the Mac runs.

| Driver and pipeline | Measured ticks | Median ms | p99 ms | Worst ms | Over 16.67 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| M5 core | 720 | 3.920 | 6.485 | 9.213 | 0 |
| M5 GL 2.1 vertex textures | 720 | 4.669 | 5.972 | 7.204 | 0 |
| M5 GL 2.1 CPU roots | 720 | 4.785 | 6.145 | 7.786 | 0 |
| ARM64 llvmpipe general core | 36 | 305.425 | 421.314 | 421.314 | 36 |
| ARM64 llvmpipe turf core | 36 | 66.841 | 81.298 | 81.298 | 36 |
| ARM64 llvmpipe GL 2.1 vertex textures | 36 | 67.300 | 78.290 | 78.290 | 36 |
| ARM64 llvmpipe GL 2.1 CPU roots | 36 | 66.744 | 77.859 | 77.859 | 36 |

Earlier alternating pairs compared the full and turf core programs. Three pairs produced identical final grid PNGs and state on each driver. On the updated build the general and specialized core images also matched byte for byte with 1, 25 and 100 controls under llvmpipe. The specialization repeatedly helped llvmpipe. The M5 timing pairs were mixed, so its default core program remains unchanged. A separate CPU-root experiment reduced mean uploads from 10,838,867 to 5,694,977 bytes per frame over the 240-tick trace by separating unchanged paint data. The final PNG matched. The first implementation used a variable-length copy for each vertex and slowed the draw phase. The retained version uses fixed-width copies. A preliminary 240-frame check of that version had one overrun at 33.85 ms. None of these results establishes sustained display delivery or 60 FPS on a 2008 laptop.

## Optional GL 2.1 grass atlas

On a stock Greenhouse build, try the atlas with the same trace twice and look for `legacy atlas` in the second driver string.

```sh
KINTSURA_LEGACY_GL=1 ./greenhouse --bench input --csv individual.csv
KINTSURA_LEGACY_GL=1 KINTSURA_LEGACY_ATLAS=1 ./greenhouse --bench input --csv grouped.csv
```

Startup requires indexed vertex texture fetches and equal RGBA bytes for 12 test cards, including a repeated overlay. Allocation, shader, upload or readback failure retains or restores the original texture path. The driver suffix records startup eligibility. The option is absent from custom project builds. Custom rules, CPU roots, reference and linear rendering and `KINTSURA_FULL_ATLAS` retain the ordinary path.

Batches of at least ten untagged grass controls with at least half their fields changed share one upload. A 320 × 240 RGBA32F texture and its CPU mirror each cost 1,228,800 bytes. Each owner still runs its own simulation. Displacement and pigment occupy one tile per control. Only tiles with nonzero wetness or memory need a second tile. The shader reads the original four nearest samples per plane and preserves their interpolation order. Untouched controls may return to the individual texture path on the next draw. The first overlay after a grouped draw reuses its buffer only when every vertex byte matches. At most 20,480 vertices are retained.

The [comparison fixture](../tests/native-fixtures/atlas/compare.c) replaces `bench.c` in the build's final C link command. Add the directory containing `bench.c` to the include path. Run the resulting test binary with both environment flags above and `--bench input --warmup 12 --frames 720`, then with `--bench scroll --warmup 12 --frames 190`. Each tick compares raw GL RGBA against a second, ordinary indexed draw of the same state. On Apple M5 GL 2.1 Metal 90.5 all 732 input frames matched with one click and final state `89f201b85e194a04`. All 202 scrolling frames matched while reversing order, replacing owners and alternating wet and dry tiles.

Across three hidden 1280 × 800 AOT pairs with 30 warmups and 240 measured ticks per run, mean full-scene uploads fell from 2,578,067 to 1,795,795 bytes. Per-run medians through GL completion excluding swap were 2.449, 3.098 and 2.898 ms with individual textures and 2.174, 2.158 and 2.701 ms with the atlas. Each path missed one deadline in 720 measured frames. The worst frames took 43.63 and 47.47 ms respectively, both with over 40 ms before simulation. Host load varied. Other drivers may spend more time on shader addressing and texture uploads. The startup comparison checks a small sample. It cannot establish general pixel equality, physical presentation or 2008 performance.
