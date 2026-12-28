# Native material bench

## Try the live controls

On Linux x86-64, install the SDL2 runtime version 2.0.12 or later
(`libSDL2-2.0.so.0`). By default
the build uses a sibling Sylor checkout. Set `ZNC` to an absolute compiler
path to override it. Run from the Kintsura root.

```sh
./demo/build_material_live.sh --run
./demo/build_material_live.sh --test
./demo/build_material_live.sh --bench
```

Click the power switch or press Space. Drag the dial vertically or use
the arrow keys to adjust drive in five-point steps. Escape closes the
window. This is a visual prototype without audio. Build without arguments
to launch later with `out/material_live` from the repository root.

The first build shades two track images and two switch caps on the CPU.
The script reuses them while the inputs are unchanged. The four RGB files
occupy 4,401,024 bytes together. The live host interpolates these baked
lighting states, slides the cap and uses SDL2 to composite them. Turning
the dial only re-uploads a 256 × 256 section of each track texture.
During power transitions the host mixes both cap colors and fractional
horizontal motion into one 300 × 300 RGBA texture. The shadow and silhouette
share a single alpha mask across lighting states. SDL uses linear filtering
for all three textures when resizing. At extreme zoom the source resolution
still limits detail. While idle the host blocks on events. The demo uses
an explicit bake step and approximate lighting.
It has no automatic material compiler or Tori integration.

`--test` runs the material and [Talkback](TALKBACK_MATERIAL.md) fixtures,
then uses SDL's dummy video driver and software renderer. It exercises the
mouse and keyboard decoder with synthetic events and runs seven semantic
operations on `synth.power` and `synth.drive`. These paths share the same
state update function. The scenario checks the cap rim, shadow opacity and
half-pixel translation, then checks the average red minus blue on
the chrome dial at three stages and saves `out/drive-off.png`,
`out/drive-mid.png` and `out/drive-on.png`. The checks exercise the
composited image independently of the semantic assertions.

`--bench` measures 240 dial updates at 1200 × 560 after 20 warm-up frames
on the same headless software renderer. Divide the elapsed milliseconds by
240 for mean time per update. This includes the semantic edit, texture
uploads, blending and SDL presentation. It excludes the bake, loading,
display synchronization, event latency and PNG readback.

## Render static reference images

Run from the Kintsura root with a sibling Sylor checkout.

```sh
../Sylor/zag-poc/znc tests/material.syl --no-zagd -o /tmp/test-material
/tmp/test-material
../Sylor/zag-poc/znc demo/material_bench.syl --no-zagd -o /tmp/material_bench
/tmp/material_bench off /tmp/off.png
/tmp/material_bench on /tmp/on.png
```

The bench renders a deterministic 1200 × 560 RGB image entirely on the CPU.
The PNG encoder is Kintsura's own writer. The headless executable needs no SDL,
GPU, image assets or window. Both frames use drive 0.67 so power is the only
variable. Check the hot reflection on the left side of the dial, the switch
thumb position and the shape of the dark rock in the off state.

## Add a material

Import `core/math.syl` as `m` and `zk/material.syl` as `mat`. Write any Sylor
function that returns a `mat.Surface`. Its arguments can include local
coordinates, time, widget state or a texture sample. For example, this
indicator changes its emission with the caller's level.

```syl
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

The five frame functions in `demo/material_bench.syl` borrow a writable, tightly
packed RGB8 buffer of at least 2,016,000 bytes, top-left origin. The caller
owns the buffer. Drive is clamped to [0,1] across a 270° sweep.

| Function | Writes |
| --- | --- |
| `render(rgb, power, drive)` | Complete frame |
| `render_base(rgb, power)` | Complete frame without the moving dial indicator |
| `render_track(rgb, power)` | Same as base with the switch thumb and its shadow removed |
| `overlay_drive(rgb, power, drive)` | Indicator only. Restore the base before each redraw |
| `render_drive(rgb, power, drive)` | Repaint columns 720 through 1199 at unchanged power |

The separate `render_cap(rgb, power)` writes a 248 × 248 RGB8 sprite
(184,512 bytes). The dark rim extends into the padding so that filtering
never samples the underlying track. Apply a circular coverage mask centered
at (124,124) with radius 122 when compositing. Both the frame and sprite
bakes average 16 samples at hard trim boundaries before tone mapping.

For interaction, cache both base states and copy the selected base before
drawing the indicator. A full CPU render takes seconds on the development
host. The switch thumb radius is 122 pixels and its center moves from
(226,280) to (530,280). The dial center is (937,280). The module is a
standalone CPU prototype with no automatic integration into the widget
painter or GPU backend.
