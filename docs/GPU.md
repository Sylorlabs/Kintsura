# Retained meshes on Linux

[zk/gpu.syl](../zk/gpu.syl) draws packed study meshes through EGL and OpenGL ES 3. The [turntable](../demo/gpu.syl) and [cutaway](../demo/stage.syl) run headlessly. They need Linux x86-64, libEGL.so.1, libGLESv2.so.2 and an ES 3 driver. The build script defaults to Mesa's surfaceless platform. Set `ZNC` to override the sibling Sylor compiler. No C build tools or graphics headers are required.

Run these commands from the repository root. The test builds its own triangle. The demos take a directory containing [study mesh files](MESH.md#study-mesh-bytes). Supply an absolute path if running from a different directory.

```sh
demo/build_gpu.sh --test
demo/build_gpu.sh --test msaa
demo/build_gpu.sh --run "$ASSETS"
demo/build_gpu.sh --bench "$ASSETS"
demo/build_gpu.sh --stage "$ASSETS"
demo/build_gpu.sh --stage "$ASSETS" adaptive
demo/build_gpu.sh --retained "$ASSETS"
```

* `--run` reads cranium.bin and writes out/gpu.png.
* `--bench` also rotates the same full-resolution mesh for 5 warmup and 90 measured frames at 512 × 512. Each frame waits for completion. Loading, shader compilation, PNG encoding and pixel readback are outside the measured interval.
* `--stage` reads base.bin, cortex.bin, left.bin and right.bin. It writes out/stage.png and reports individual completed frame times. It requires 4× MSAA. Adaptive mode adjusts extra sampling above the base viewport.

The renderer name identifies the active driver. On machines where Mesa prints llvmpipe the CPU executes the shader and rasterizer. The timings measure offscreen rendering, excluding window presentation and the final image resolve. A 60 Hz frame budget is 16.67 ms. Measure on the intended hardware.

## Live SDL2 window

Install the SDL2 runtime and use the same four full-detail meshes as the cutaway. The [live demo](../demo/live_gpu.syl) keeps the meshes on the device. It resolves a 4× MSAA render target into the window on the GPU before swapping. If setup fails it tries direct rendering with 4× window MSAA, then direct rendering without MSAA. It sleeps on the SDL event queue once motion settles.

```sh
demo/build_gpu.sh --live "$ASSETS"
demo/build_gpu.sh --live-test "$ASSETS"
demo/build_gpu.sh --live "$ASSETS" 1080p
demo/build_gpu.sh --live-test "$ASSETS" 1080p
```

The default window is 720 × 420. The optional `1080p` argument requests 1920 × 1080 with the same vertical framing and requires four samples. It exits if both 4× paths fail. The event test checks that the press lands at the same model coordinates in both sizes.

Drag to orbit. Hold the right button over the exposed tissue to indent it and send a wave. Press Space to open or close the skull, M to toggle copper shading on the soft surface and Escape to exit. The test uses SDL's offscreen video driver and sends events through the same handler before four swaps.

For your own window, create a fresh current ES 3 context with a depth buffer. Use `gpu.attach(w,h,vert,frag)` in place of `gpu.open`. Present each frame through the window system. Release all models and call `gpu.close` while that context is still current. The application retains ownership of the window and context. The renderer changes GL state, including culling, depth testing and scissor testing.

## Preparing the study vertices

The live demo calls `gpu.study(w,h,4,false)` with an existing SDL context. Use `true` for an EGL pbuffer. This selects the stock shaders and enables ES 3 transform feedback. After loading a model, call `gpu.prepare(&g,&model,true)` for bone or `gpu.prepare(&g,&model,false)` for tissue, cast and custom materials. Do this before drawing. A failed preparation leaves the packed stream available. The generic `open` and `attach` families still use only the packed stream.

Preparation runs the vertex shader once per vertex with identity pose and deformation disabled. A second VAO reads the captured position, normal, accessibility and grain at full shader precision. The original index buffer and triangle order are unchanged, including depth ties. Each draw still applies the hinge, camera, pressure, wave, lighting and material. A bone/non-bone mismatch or `model.packed_only=true` selects the original stream. Call `gpu.release` as usual to free both. The extra storage is 36 bytes per vertex, about 6.2 MiB for the four study models. The extra bandwidth can outweigh the arithmetic saved, so compare both paths on the intended device.

## Fixed-camera cutaway

The [cutaway renderer](../zk/cutaway.syl) saves the three rigid layers before drawing the soft surface. It copies both RGBA8 and 24-bit depth, including all MSAA samples. On a hit it restores that region and redraws the whole soft mesh with the original shaders. The wave can displace vertices anywhere on that mesh. The rectangle therefore covers its full projected bounding sphere plus a deformation and sampling margin. Upload measures radii around the origin and the center of the vertex bounding box. The renderer rotates the center of the smaller sphere with the camera. The rest of the image stays in the offscreen framebuffer across swaps. The extra pair of renderbuffers is allocated on first use, sized to the patch rounded up to blocks of 32 pixels and bounded by the viewport capacity. At 1080p the supplied study used a 640×640 patch in the benchmark pose, about 12.5 MiB for four samples with four bytes per depth sample. Call `cutaway.unload(&cache)` to free storage while preserving support for lazy reallocation. The SDL demo does this when hidden or minimized. A resting viewer also skips drawing and presenting on plain mouse movement. Window exposure, active gestures and material changes wake it. It requests display synchronization and adds no fixed frame delay.

Use the stock surface shaders and one immutable set of four models per cache. Call `cutaway.init(&g)` after `gpu.open_aa` or `gpu.attach_aa`. For a window, use a single-sample RGBA8 back buffer. Pass the soft layer's view to `cutaway.draw(&cache,&g,&base,&left,&right,&brain,v,moving)`. It draws the rigid layers at full viewport width and applies the view's horizontal clip to the soft layer. Set `moving` during orbit to avoid saving a background that will change immediately. Call `gpu.present(&g)` before swapping. Set `cache.ready=false` if other draws overwrite the framebuffer. Release with `cutaway.release(&cache)` before closing the context or changing models.

The live and retained test binaries require a GLES library exporting `glCopyImageSubData`. Contexts below ES 3.2, direct window rendering, unsupported cache storage or copies, and pressure or wave strength outside the conservative range use full draws. Changes in viewport, framing, rotation or hinge position invalidate the background. Use `cutaway.empty()` instead of `init` to force full draws.

Run `demo/build_gpu.sh --retained "$ASSETS"` to compare every RGBA byte of 16 frames against independent full redraws. The sequence includes camera motion, hinge changes, pressure, waves, soft metal, clipping and viewport changes. Check the reported hit count to distinguish reuse from fallback. The test then measures full redraws, fixed-camera reuse and moving-camera redraws at 720×420 with 4× MSAA. Each pose is drawn with both the packed and prepared streams in alternating order. The `packed` rows are baselines for the following prepared rows. Both retained rows use the tighter patch. Append `1080p` for 1920×1080 with the same vertical framing. Each mean covers 30 frames after five warmups with a completion wait per frame. These timings exclude readback, resolve and window presentation. The orbit pass bypasses reuse and varies yaw while pressure and waves remain active. See [the performance check](EFFECTS.md#verification) to run these passes with a frame-time threshold.

## Lifetime

Use one current context on one thread. Keep each context and model in a single owning variable. Release all models before closing that context. Both functions clear their handles. The host owns its EGL display for this lifetime.

1. Open `gpu.open(w,h,"render/surface.vert","render/surface.frag")`, or use `gpu.open_aa(w,h,vert,frag,4)` for multisampling. A zero `program` indicates failure. Read `samples` for the driver's actual sample count. The capacity limit is 8,388,608 pixels. The shader arguments are paths.
2. Call `gpu.load(path)` or `gpu.upload(bytes)` once per mesh. A zero `count` indicates invalid geometry or upload failure. The count is the number of indices. You can free the source bytes immediately. Positions, packed normals with accessibility and indices remain resident between frames.
3. Optionally call `gpu.viewport(&g,w,h)` within the allocated capacity. Build `v` with `gpu.view(g.w,g.h)`. Configure the view, call `gpu.begin(&g)` once, then `gpu.draw(&g,&model,v)` once per visible layer. Check each draw's boolean result. Depth is shared across draws. Empty scissor intervals skip work.
4. Use `gpu.finish()` for a blocking completion check. For captures, `gpu.read(&g,ptr,byte_capacity)` writes bottom-up RGBA8 into at least 4 × width × height bytes. `gpu.save(&g,path)` writes an upright RGB PNG and returns zero on success. Both calls resolve multisampling and read back the active viewport.
5. Use `gpu.release(&model)` and `gpu.close(&g)` on all exit paths.

## Applying a material

For a polished copper finish, set the linear red, green and blue reflectance and the roughness before drawing.

```syl
let v: gpu.View = gpu.view(g.w,g.h);
gpu.metal(&v,0.95,0.64,0.54,0.24);
gpu.begin(&g);
let ok: bool = gpu.draw(&g,&model,v);
```

Use `gpu.material(&v,0.065,0.25,0.58,0.44,0.0)` for a satin blue dielectric. The final parameter controls metallicity. Both helpers select the custom shader, restore dielectric reflectance to 0.04 and reset diffuse wrap to zero. They preserve framing, rotation and clipping.

## Uniforms

The [shader reference](SURFACE.md) documents units and lighting. Angles are in radians. The view center is measured in pixels from the top left, scale in pixels per model unit. The horizontal interval runs from `left` inclusive to `right` exclusive.

```syl
let v: gpu.View = gpu.view(g.w,g.h);
v.kind = 1;
v.yaw = 0.35;
v.py = 57.0;
v.force = 0.6;
v.wy = v.py;
v.energy = 0.45;
v.phase = seconds * 9.5;
gpu.begin(&g);
let ok: bool = gpu.draw(&g,&brain,v);
```

Use kind 0 for bone, 1 for tissue, 2 for the cast or 3 for custom shading. Set linear `red`, `green`, `blue`, `roughness`, `metallic`, `f0` and `wrap` in the range 0–1 for a custom surface. The built-in uniforms are cached. For an additional vec4 in a modified shader, cache `gpu.location(&g,"accent")` at startup and call `gpu.uniform(loc,r,g,b,a)` before drawing. Use finite values. Uniform packing flushes binary32 subnormals to zero.

## Soft custom materials

Set `v.soft = true` on any material for local pressure and surface waves. Set `px` and `py` in projected model coordinates. Drive `force` from 0 to 1, or call `cadence.advance(&press,goal,elapsed_seconds)` and assign `v.force = press.depth`. Initialize press once using `cadence.rest()`. The shader applies a local, reversible displacement. No remeshing is required. The tissue preset enables this response by default.

## Frame budget

Keep a `cadence.target(60.0)` budget per viewport and feed `cadence.sample(&budget, elapsed_ms, false)` after completed frames. Use true when measuring display intervals. Skip loads and idle gaps. Multiply the base viewport dimensions by `cadence.scale(&budget, moving)`. Reserve 1.5× capacity per dimension. The scale moves between 1, 1.25 and 1.5, with extra sampling restored at rest. This leaves the MSAA sample count, lighting model and all triangles intact. The stage benchmark defaults to a fixed resolution for comparable results.

The optional command `python3 tools/mesh_locality.py "$ASSETS" out/ordered` groups nearby opaque triangles and reindexes their vertices. It checks oriented triangle identity and vertex attributes on every file. Only use for opaque models without order-dependent depth ties. Compare frame times on the target device before adopting the new order.

## Reproduce the full-detail run

Set `ASSETS` to the playground's `dist/assets` directory. For a separate checkout, the five input files are [cranium.bin](https://zagkit-playground.aridosprey4096.chatgpt.site/assets/cranium.bin), [base.bin](https://zagkit-playground.aridosprey4096.chatgpt.site/assets/base.bin), [left.bin](https://zagkit-playground.aridosprey4096.chatgpt.site/assets/left.bin), [right.bin](https://zagkit-playground.aridosprey4096.chatgpt.site/assets/right.bin) and [cortex.bin](https://zagkit-playground.aridosprey4096.chatgpt.site/assets/cortex.bin). Keep the [model credits and license terms](https://zagkit-playground.aridosprey4096.chatgpt.site/credits.txt) with the data.

```sh
tests/run_surface.sh "$ASSETS"
python3 tests/check_stage.py --require-fps 60
```

The first command checks the controller, the GPU renderer with and without MSAA, the SDL event path and the output pixels. The stage test runs 8 warmup and 60 measured frames on the four full-resolution meshes at 720×420 with 4× MSAA, orbiting the camera and varying pressure and wave phase. The second command fails if 95% of the measured frames cannot fit within 16.67 ms each. Passing correctness checks alone says nothing about meeting this budget. The browser's Test FPS reports animation frame cadence including browser scheduling at the displayed canvas size, which is a different workload.
