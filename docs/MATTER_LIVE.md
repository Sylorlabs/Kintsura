# Matter live

Run from the Kintsura root on Linux x86-64 with SDL2 2.0.12 or newer
(`libSDL2-2.0.so.0`). The script looks for the compiler at
`../Sylor/zag-poc/znc`. Set `ZNC` to override it.

```sh
demo/build_matter_live.sh --run
```

A spiral of molasses starts settling as the window opens. Drag across it
with the left button to stir. Hold the right button or Space and move the
pointer to pour. Switch finishes on the same field with **1** for molasses,
**2** for gel or **3** for enamel. The new recipe changes both the lighting
response and how the material moves. Press **R** to clear the field or
**Esc** to quit.

The demo bakes three lighting tables at startup. It shades a 96 × 64
height field into a 288 × 192 RGB texture with a uniform warm backdrop.
SDL scales that texture to the window, initially 864 × 576. Optical
thickness saturates at 16 cells. The field keeps the full deposited volume.
When the largest depth change falls below 0.0003 cells per frame, the
demo waits for input. This can pause slow motion before exact equilibrium.

## Headless checks

```sh
demo/build_matter_live.sh --test
demo/build_matter_live.sh --bench
```

Both use SDL's dummy video driver and software renderer. The test queues
mouse and keyboard events through SDL, checks the amount poured and the
drop in center height after stirring, and compares sampled RGB bytes read
back from the renderer. It freezes motion while switching recipes so that
returning to molasses must reproduce the stirred image. Clearing must
restore the original empty frame.

The benchmark times 60 moving pours over the spiral after 10 warm-up
frames, advancing 1/30 simulated second per frame. It includes simulation,
shading, upload, scaling and presentation. It excludes startup, table
baking, pixel readback and display synchronization. The first three runs before extracting the reusable viewer
took 2638, 2632 and 2662 ms. Four runs of the final viewer during the
regression suite took 3295, 2561, 3663 and 3556 ms for 60 frames each.
That is roughly 16–23 fps in this container. These timings include other
workloads on the same machine. They do not measure hardware GPU performance
or the browser renderer.

## Build a custom viewer

Copy [the seven-line app](../demo/matter_live.syl). Pass three recipes to
`viewer.show`. A finish can be a preset, a function that changes one or more
fields, or a composition of custom surface, medium and dynamics. The viewer
owns all SDL and field resources. See the [Emerald, Coral and Graphite
recipes](../demo/studio_finishes.syl) or [three custom recipes](../demo/matter_custom.syl).

```sh
demo/build_matter_live.sh --run demo/matter_studio.syl
demo/build_matter_live.sh --test demo/matter_custom.syl
tests/viewers.sh
```

The scripted check requires visually distinct finishes. It detects missing
responses, lost material and broken switching. It does not judge art direction.

## Browser export

Run `tools/run_matter.sh --web` with Node.js to export six .kint tables and
`out/flow-web.js`. The latter translates the supported numeric subset of
[flow.syl](../zk/flow.syl) to JavaScript. The solver parity test checks 400
values against native output, including two edge cases. This is a narrow
translator, so run that test after editing flow or math. The test doesn't
establish pixel identity between the SDL and web scenes.

Each table contains a 256 × 256 RGB reflection map, a 192 × 64 depth and
angle map with two RGB coefficients per sample, 64 refraction offsets,
three motion controls and a format marker. Lighting assumes an isotropic
finish, a fixed studio and a camera facing the surface. Depth is limited
to 16 cells for shading. The solver doesn't clip mass to that range.
For arbitrary light sources, normals or viewing angles use the native
ray and light API directly.

The website uses the same generated motion code and these lookup tables.
Its macro scene uses a slower simulation clock, pauses after five seconds
without input or pouring, and draws a procedural falling strand over the
field. It adds volume along the strand's contact path. The free-falling
part is a visual approximation. The native viewer uses direct deposits.
