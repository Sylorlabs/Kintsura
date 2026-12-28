# Using ZagKit materials

From a file inside `demo/`, import `../zk/presets.zag` as `presets`.
Use `presets.sand(x, y)`, `presets.turf(x, y)`, `presets.lava(x, y, heat)`
or `presets.molasses(x, y)` where the renderer needs a `mat.Surface`.
The coordinates are local pixels. Shade it using the same direct and
indirect lights as any custom surface. [See an example](MATERIAL.md).
For an impact, pass local coordinates and elapsed seconds to
`presets.ripple(x, y, hit_x, hit_y, seconds)`. [See the limits](NATURE.md).

A pane reads the color behind it. Use the returned Glass directly with
the existing glass painter, or change the optics before painting.

```zag
@import("../zk/presets.zag") as presets
@import("../render/glass.zag") as glass
@import("../render/hdr.zag") as hdr

pub fn pane(fb: @borrows_mut *hdr.Fb) void {
    let g: glass.Glass = presets.sea_glass(18.0, 24.0, 180.0, 82.0);
    g.blur = 4.0;
    glass.paint(g, fb);
}
```

For clear glass use `presets.liquid_glass`. The original clear, regular,
frosted, thick and light variants remain in `render/glass.zag`.
Index controls the amplitude of a smooth, bounded lens displacement
calibrated at 45 degrees. This approximates an optical slab. The painter
does not follow multiple bounces. Invalidate a pane when its sampling
region changes, including changes to underlying panes. A separate cache
for independent translucent surfaces cannot reconstruct refraction.

For a new design, write a normal Zag function that returns a Surface or
Glass, or use the HDR framebuffer directly for a custom pass. No compiler
extension is needed. To add a discoverable built-in, put a public function
below a `// preset:` description in `zk/presets.zag`. Provide example values
for any new parameter names in `tools/materials.py`. The Python tool is
only needed at development time. Run `python3 tests/check_presets.py`
to compile and run all generated examples. The catalog is separate from
the widget theme, so an application opts into each effect.

For numerical and image checks run the native fixtures
`tests/w3_math.zag`, `tests/w3_glass.zag`, `tests/nature.zag` and
`./demo/build_material_live.sh --test`. Run
`python3 tests/check_optics_mutations.py` to verify the optics fixture
rejects broken builds that still compile.
