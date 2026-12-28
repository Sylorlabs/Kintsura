# Build a material

Start with `tools/materials.py gel --live > demo/my_finish.syl`. Edit the recipe in `scene` and keep `matter.run` in main. The starter handles cleanup on early returns. See [matter.syl](../demo/matter.syl) for a larger rendering example. Run `tools/run_matter.sh` from the repository root to draw three finishes on the same geometry into `out/matter.png`. Python is optional. You can substitute `clear`, `molasses` or `enamel`. Use `tools/materials.py --live --json` for discovery. Compile files in demo/ with `../Sylor/zag-poc/znc demo/name.syl --no-zagd --analyze-strict -o out/name`.

| To change | Use |
|---|---|
| Color of a transparent material | Choose `matter.clear()`. Set `r.medium.absorption = m.v3(0.2, 0.8, 1.5)` for amber. Larger values remove more light per cell. |
| Opaque coat | Start with `matter.enamel()`. Set `r.surface.base` to a linear RGB value. |
| Opaque metal | Set `r.surface.metal = 1.0`. Base colors the reflection. |
| Glow | Set `r.surface.emission` in linear HDR. |
| Faster leveling | Reduce `r.motion.viscosity` (minimum 0.05). Set `r.motion.yield_stress = 0.0` to eliminate pinning. |
| Paste that holds a ridge | Raise `yield_stress` (try 0.22). `tension` controls curvature smoothing from 0 to 1. |
| Drag material already on screen | `flow.push(&f, x, y, dx, dy, radius)`. Does not add volume. |
| Bind an input | See [controls](w7/CONTROLS.md). Assign `r.motion.viscosity = knob.value` before stepping. |

## Safe starting point

Use `tools/materials.py gel --live` to start a single-field program. Edit the body of `scene(f: @borrows_mut *flow.Field) i32`. Pass `f` directly to flow functions. The enclosing `matter.run(width, height, scene)` releases the field even when the scene returns early. It returns the scene status, or -1 on allocation failure. For a multi-field program put checks in a separate function taking borrowed fields and release all owned fields before returning from main.

For optical tests compare actual shader output over a white backdrop with the output over black at the same thickness. That difference isolates transmission. Use 0 and 5 cells to measure attenuation from the surface. Comparing only two thick samples can miss absorption that already occurred near the surface. For a complete example see [violet ink](../demo/luna_ink.syl).

## One field per moving surface

The starter passes a borrowed field as `f`. In the following manual examples, replace `&f` with `f` when using the starter. For manual ownership only, allocate with `flow.init(w, h)`, check `f.w` for failure, and always call `flow.destroy(&f)` at the end. Keep the same field between frames. Add once per tap, or multiply a continuous pour rate by elapsed seconds. Call `flow.step(&f, r.motion, dt)` on a fixed interval, e.g. 1/60 second. One step caps elapsed time at 0.25 s. Supply finite inputs. Integer coordinates are cell centers with +Y down. Depth and radius are in cells, volume in cubic cells. `flow.sample` bilinearly interpolates depth. A new finish does not reset geometry. Check `flow.volume(&f)` before and after dragging and waiting.

Use `studio.sample(r, &f, x, y, behind)` for a lit preview over a constant color. The result is linear RGB. Convert each component with `studio.channel` before writing RGB bytes. `studio.response(r, depth, behind)` shades any static sample with the specified depth, independent of a field. To compare transparency at two depths use the same normal and the same nonblack background.

## Custom geometry, backdrop and lighting

Supply your own `mat.Surface`, `optics.Medium` and `flow.Dynamics` to `matter.custom` or edit any recipe. For a varying backdrop compute `local = matter.on_field(r, &f, x, y)`, then `path = matter.ray(local, view, depth)`. Sample the backdrop at `(x + path.offset.x, y + path.offset.y)` and the environment along `mat.reflection(local.surface, view)`, filtering for roughness. Combine via `matter.light(local, path, behind, reflected, ambient)`. Use the unit view from the point toward the camera. For exiting rays the normal faces away from the viewer. A single interface and axial backdrop approximate transmission. You can supply a custom geometry normal and depth directly. Only the optional flow solver assumes a closed horizontal height field. It cannot represent an overhang or airborne drops.

## Verification

`tests/run_materials.sh` runs the headless numerical and compilation checks.
On Linux with SDL2, run `tests/viewers.sh` for input and pixel tests.
See [the viewer and export guide](MATTER_LIVE.md) for scene assumptions.

In development trials, eight GPT-6 Luna tasks exercised headless recipes.
All eventually ran. Six encountered strict resource diagnostics when
managing fields manually, including a second field in one comparison.
The ink check was subsequently strengthened to measure actual transmitted
light. Three additional Luna tasks used the viewer to create nine custom
finishes. All three passed their first build and SDL checks. One saw an
earlier unrelated material example. The other two produced the studio and
custom demos without reading earlier Luna implementations. These are small
authoring trials, not a general success-rate estimate. The checks verify
signals and behavior, not whether a rendered finish is photorealistic.
