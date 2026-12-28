# Orthographic meshes

`zk/mesh.syl` draws indexed triangles on the CPU. Run from the repository root with a Sylor compiler and a study mesh supplied separately.

```sh
ZNC=${ZNC:-../Sylor/zag-poc/znc}
mkdir -p out
"$ZNC" tests/mesh.syl --no-zagd --analyze-strict -o out/test-mesh
out/test-mesh
"$ZNC" demo/mesh.syl --no-zagd --analyze-strict -o out/mesh
out/mesh /path/to/cortex.bin out/cortex.png
```

## Save a framed cutaway

Put this example in `demo/cutaway.syl`. The helper reads both files, fits the rotated models together, saves an RGB PNG and releases the mesh and frame buffers.

```syl
@import("../zk/study.syl") as study

fn main() i32 {
    let v: study.View = study.view(480,400);
    v.yaw = -0.67;
    v.pitch = 0.22;
    v.cut = 0.47;
    v.inner = 0xDB8674;
    v.outer = 0xF9E3C8;
    v.background = 0x141218;
    return study.save(v,"cortex.bin","cranium.bin","out/cutaway.png");
}
```

```sh
mkdir -p out
../Sylor/zag-poc/znc demo/cutaway.syl --no-zagd --analyze-strict -o out/cutaway
out/cutaway
```

Supply the two study files in the working directory or change the paths. For a single model, use `study.save(v,"cortex.bin","","out/cortex.png")`. Give the PNG its own path in an existing directory.

- Yaw and pitch are radians. The larger projected extent relative to the viewport fills 90% of that dimension. Both models retain their shared origin and scale. Changing the cut keeps the framing fixed.
- With two meshes, the outer mesh occupies the left interval and the inner mesh occupies the right. They meet at `cut × width`, rounded to the nearest pixel. A single mesh always uses the full frame. Set `cut` to 0 to hide the shell, 0.5 for half or 1 for the full shell. Colors use `0xRRGGBB`.
- Return codes are 0 for success, 1 for invalid settings, 2 for missing, malformed or unframeable input, 3 for a render failure and −1 for a PNG write failure. Keep images at or below 8,388,608 pixels.

## Layering

Call `mesh.init(w,h)` once. A zero width signals failure. Always call `mesh.destroy(&f)`, including after failure. Clear once per frame, draw all layers, then resolve into the frame's packed RGB8 buffer. The caller retains the byte slices. For automatic framing, set the angles on the inner layer and call `mesh.fit(&inner,f.w,f.h,cortex,shell)` before copying it to the outer layer. Check the returned boolean before drawing. See [the demo](../demo/mesh.syl) for file loading and PNG export.

```syl
mesh.clear(&f,20,18,24);
let inner: mesh.Layer = mesh.layer(f.w,f.h,3.0);
inner.yaw = 0.35;
let outer: mesh.Layer = inner;
outer.right = f.w / 2;
inner.left = outer.right;
outer.red = 240.0;
outer.green = 219.0;
outer.blue = 188.0;
let ok: bool = mesh.draw(&f,cortex,inner) && mesh.draw(&f,shell,outer);
if (ok) { mesh.resolve(&f); }
```

- Each layer accepts a half-open interval in output pixels, `[left,right)`. Equal bounds hide it. Invalid bounds or bytes cause that draw to return false before writing any samples. The cut is a screen-space reveal, with no generated cap geometry.
- Use finite parameters. Yaw then pitch rotate about the origin in radians. Positive model Y points up. Scale is pixels per model unit, and `cx,cy` locate the origin in pixels from the top left. Larger rotated Z plus `dz` wins, with the first draw winning exact ties.
- Clockwise screen triangles face the camera. Normals rotate with positions. The fixed key and fill lights shade vertices with ambient occlusion. Set RGB and gloss in byte units and ambient in 0–1. The renderer interpolates RGB and depth at four sample centers per pixel. Resolution never averages across a pixel boundary.
- Budget 47 bytes per output pixel up to 8,388,608 pixels, plus 48 temporary bytes per vertex per draw. Each draw validates and projects the stream again. This path handles opaque surfaces and omits anatomy-specific effects and deformation.

## Study mesh bytes

All multibyte fields are little endian, packed without padding. `mesh.valid(bytes)` checks counts, exact length and every index.

| Offset | Contents |
|---|---|
| 0 | u32 vertex count N, 1 to 300,000 |
| 4 | u32 index count K, positive multiple of three |
| 8 | N signed i16 triples XYZ divided by 200 |
| 8 + 6N | N signed i8 quadruples, normal XYZ divided by −127 and occlusion factor divided by 127 |
| 8 + 10N | K zero-based indices below N, u16 if N < 65,536 and u32 otherwise |

The regression fixture checks truncated, oversized and malformed streams, unaligned wide indices, fractional coverage, intersecting depth gradients and leakage on both sides of a one-pixel cut.
