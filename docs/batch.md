# Instanced game overlays

Run `demo/build_batch.sh --test` and `demo/build_batch.sh --bench` from the repository root on Linux x86-64 with EGL and GLES 3. Set `ZNC` to override the compiler path. Both commands default to a surfaceless EGL pbuffer. The tests check animation on a retained list, capacity, clipping and ordered premultiplied alpha using a second fragment shader.

The benchmark in `demo/batch.zag` clears a 1920 × 1080 target, rebuilds 1,000 moving quads, uploads 48,000 bytes, issues one instanced triangle strip draw and waits for completion with `glFinish` every frame. It runs 36 × 36 pixel rings first, then overlapping 96 × 96 rings. Each case has five warmups and 90 timed frames. The shader computes the rotor per vertex and passes it flat to the fragment shader. No frame limiter, resolution scaling or geometric detail reduction is applied.

Read `mean_us`, `p95_us`, `max_us` and `over_33ms` (frames longer than 33,333 µs). A high average frame rate can hide missed frames. The reported times exclude the host game and presentation. Overlap, covered pixels and shader complexity all affect cost.

## Game loop

1. With the game’s ES 3 context current, link `render/batch.vert` and `render/batch.frag`. Pass the program handle and the location of the `frame` uniform to `batch.create(program, frame, capacity)`. The headless example uses `gpu.open` and passes `g.program` and `g.frame`. A zero returned capacity signals failure. Always call `batch.release(&b)` once, including on failure, before deleting the borrowed program or context.
2. Call `batch.begin(&b, width, height)` to reset the list to an empty viewport-sized pass. Push instances in painter’s order with `batch.push(&b, batch.ring(x, y, radius))`. Coordinates are pixels from the top left. Supply finite values. Fully clipped rectangles increment `culled` without consuming capacity. Partial intersections keep the original geometry. Check the boolean result of every operation. A failed push leaves earlier items intact. Increase capacity or draw and begin again if the list fills.
3. Call `batch.draw(&b, elapsedSeconds)` after the game scene. This keeps the existing framebuffer contents and returns without a completion wait. Present through the host. For stationary geometry, repeat draw with a new time to animate the material without uploading again. Rebuild the list for changes in geometry, parameters or viewport size.

## Shader and state contract

The vertex shader generates four corners from `gl_VertexID`. Three per-instance binary32 vec4 attributes carry center and half extents, straight RGBA tint, and phase in radians, speed in radians per second, normalized ring half width and wave amplitude. The default ring uses 0.055 and 0.095 for the last two values. Replace the fragment shader with any ES 3 shader receiving `in vec2 uv` in [−1,1], `flat in vec4 color` and `flat in vec4 effect` containing animated phase, width, amplitude and elapsed seconds. Output premultiplied RGBA. See `tests/batch.frag` for a minimal example.

Use as a final pass or restore host state afterwards. Bind a complete draw framebuffer and enable color writes. Leave rasterizer discard, sample coverage and alpha-to-coverage disabled. Start with no pending GL errors. Creation and uploads unbind the array buffer. Creation and nonempty draws unbind the VAO. Nonempty draws set the full viewport, bind the supplied program, disable depth, culling, scissor and stencil, and enable additive blend equation with ONE and ONE_MINUS_SRC_ALPHA. The pass leaves that state active. It never clears, switches framebuffer, swaps, or changes swap interval.
