# Orthographic surface shaders

Compile [surface.vert](../render/surface.vert) and [surface.frag](../render/surface.frag) as a pair on OpenGL ES 3.0 or WebGL 2. Keep the version line first. The shaders use no textures. They draw opaque indexed triangles into an ordinary RGBA8 target with depth. Output is already sRGB encoded, so leave automatic framebuffer encoding off.

Use clockwise front faces, backface culling, depth writes and a LESS depth test. Clear depth to 1 once before all layers. For a reveal, scissor each layer to its own half-open horizontal pixel interval. Set the full viewport and restore the full scissor before clearing the next frame. An opening cap rotates about a hinge independently of the reveal. Geometry beyond ±280 view units in depth clips.

## Vertex streams

Use floating-point attribute pointers in both modes. Set the fourth component of `part` on every draw.

| Location | Name | Packed study, part.w = 1 | Decoded, part.w = 0 |
|---|---|---|---|
| 0 | pos | 3 SHORT, unnormalized | 3 FLOAT in model units |
| 1 | normal | 4 BYTE, normalized | 4 FLOAT, outward XYZ and accessibility |
| 2 | grain | Disable the array | 1 FLOAT in −1 to 1, or constant 0 |

The packed mode reads [study mesh](MESH.md#study-mesh-bytes) vertex blocks directly. For a whole-file vertex buffer, position starts at byte 8 with stride 6 and normal at byte 8 + 6N with stride 4. Upload the index block separately at offset 0 to keep wide indices aligned. Validate the file before upload. The vertex shader divides positions by 200, reverses stored normal XYZ, calculates grain and applies an additional orbital and nasal mask for bone. In decoded mode the caller supplies those values. An interleaved decoded buffer has stride 32 and byte offsets 0, 12, 28. Accessibility of 1 means unoccluded.

## Per-draw uniforms

Every uniform below is a vec4. Supply finite inputs. Positive view Y points up and positive Z points toward the viewer. With a viewport of W by H pixels, S pixels per model unit, and origin (cx,cy) measured from the upper left, set the following values.

| Name | x | y | z | w |
|---|---|---|---|---|
| spin | cos(yaw) | sin(yaw) | cos(pitch) | sin(pitch) |
| frame | 2S/W | 2S/H | 2cx/W − 1 | 1 − 2cy/H |
| part | material ID | hinge opening 0–1 | side −1, 0 or 1 | stream mode |
| wave | center X | center Y | energy | phase in radians |
| poke | center X | center Y | force | enable deformation for other materials, 0 or 1 |
| albedo | linear red | linear green | linear blue | perceptual roughness |
| finish | metallic | dielectric F0 | diffuse wrap | reserved, 0 |

Hinge opening precedes yaw and pitch. Side 0 leaves the mesh fixed. Tissue responds to poke and then wave, both in rotated model units before projection. To place either effect at pixel (x,y), use ((x−cx)/S, (cy−y)/S). Zero the energy and force to disable both effects.

Material 0 is ivory bone with a smoother tooth region. Material 1 is rose tissue with darker creases and a moving wet highlight. Material 2 is a cool matte cast. These three presets ignore `albedo` and `finish`. Use material 3 for a generic surface without anatomical masks. Enable deformation independently with `poke.w`. Its controls use the range 0–1. For example, to draw a satin blue dielectric on a decoded mesh in WebGL 2, with cached uniform locations in `u`, set

```js
gl.uniform4f(u.part, 3, 0, 0, 0);
gl.uniform4f(u.albedo, 0.065, 0.25, 0.58, 0.44);
gl.uniform4f(u.finish, 0, 0.04, 0, 0);
```

## Lighting and limits

The fixed studio rig has a key, a cool fill and two edge lights. The fragment shader evaluates GGX with height-correlated Smith visibility and Schlick Fresnel. Diffuse is attenuated by the reflected fraction and vanishes at full metallic. A normalized wrap term softens the transition into shadow. Roughness broadens with light size and screen-space normal variation to limit sparkling during motion. Indirect light uses a constant environment approximation and supplied vertex occlusion. Wrapped diffuse approximates shallow scattering. There are no shadow maps, environment textures, transmission or volumetric scattering. The final highlight curve compresses bright values before sRGB conversion and sub-byte dithering.
