# Native material bench

Run from the ZagKit root with a sibling Zag checkout.

```sh
../zag/zag-poc/znc tests/material.zag --no-zagd -o /tmp/test-material
/tmp/test-material
../zag/zag-poc/znc demo/material_bench.zag --no-zagd -o /tmp/material_bench
/tmp/material_bench off /tmp/off.png
/tmp/material_bench on /tmp/on.png
```

The bench renders a deterministic 1200 × 560 RGB image entirely on the CPU.
The PNG encoder is ZagKit's own writer. The headless executable needs no SDL,
GPU, image assets or window. Both frames use drive 0.67 so power is the only
variable. Check the hot reflection on the left side of the dial, the switch
thumb position and the shape of the dark rock in the off state.

## Add a material

Import `core/math.zag` as `m` and `zk/material.zag` as `mat`. Write any Zag
function that returns a `mat.Surface`. Its arguments can include local
coordinates, time, widget state or a texture sample. For example, this
indicator changes its emission with the caller's level.

```zag
fn indicator(n: m.V3, level: f64) mat.Surface {
    let base: m.V3 = m.v3(0.02, 0.04, 0.06);
    let glow: m.V3 = m.v3_scale(m.v3(0.0, 0.9, 2.1), m.saturate(level));
    return mat.surface(base, n, 0.37, 0.0, glow);
}
```

The constructor takes linear base reflectance in [0,1], a nonzero normal,
perceptual roughness, metal fraction and linear HDR emission. It normalizes
the normal and clamps roughness to [0.045,1] and metal fraction to [0,1].
Orient unit view and light vectors away from the surface in the same space.

1. Call `mat.reflection(surface, view)` for the environment lookup direction.
   Filter the lookup for the requested roughness.
2. Call `mat.indirect(surface, view, ambient, reflected)` once. This combines
   diffuse ambient, approximate filtered specular and the material's emission.
3. Add `mat.direct(surface, view, light, incident)` for each light. Apply
   attenuation and visibility to incident RGB. The evaluator uses Lambert
   diffuse, GGX, Schlick-GGX visibility and Schlick Fresnel.
4. Tone map after summation. The bench uses a per-channel Reinhard curve and
   a square-root display approximation.

The evaluator allocates nothing and has no material registry. In the bench,
`basalt` builds a two-scale, noise-warped cellular field. The vector between
the nearest pair of seeds tilts the surface normal along each crack. A
separate low-frequency field broadens hot areas. The dial and trim use the
same lighting functions with smooth curved normals and metallic reflectance.
The bench projects the emissive crack pattern onto a virtual light card
to approximate the neighboring switch in the mirror. This is an analytic
studio setup with modeled spill and contact shadows. It does not trace
secondary rays or solve general scene visibility.

## Reuse the pixels

All five functions in `demo/material_bench.zag` borrow a writable, tightly
packed RGB8 buffer of at least 2,016,000 bytes, top-left origin. The caller
owns the buffer. Drive is clamped to [0,1] across a 270° sweep.

| Function | Writes |
| --- | --- |
| `render(rgb, power, drive)` | Complete frame |
| `render_base(rgb, power)` | Complete frame without the moving dial indicator |
| `render_track(rgb, power)` | Same as base with the switch thumb and its shadow removed |
| `overlay_drive(rgb, power, drive)` | Indicator only. Restore the base before each redraw |
| `render_drive(rgb, power, drive)` | Repaint columns 720 through 1199 at unchanged power |

For interaction, cache both base states and copy the selected base before
drawing the indicator. A full CPU render takes seconds on the development
host. The switch thumb radius is 122 pixels and its center moves from
(226,280) to (530,280). The dial center is (937,280). The module is a
standalone CPU prototype with no automatic integration into the widget
painter or GPU backend.
