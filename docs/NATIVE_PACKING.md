# Reducing native grass uploads

Set `KINTSURA_PLANAR=1` to try smaller uploads with the [native greenhouse](GREENHOUSE_NATIVE.md). The default stays unchanged. On the Apple M5 this reduced transfer volume substantially. Frame times varied, so compare on the intended device before enabling it.

```sh
KINTSURA_PLANAR=1 out/native-packing/build/greenhouse --grid
KINTSURA_PLANAR=1 out/native-packing/build/greenhouse --game
```

Check for `planar atlas` in the benchmark driver string. A startup readback compares grass, hair and an overlay with the original linear image. A failure leaves the original atlas in use. The option requires core GL and verified index reuse. The GL 2.1 renderer and SDL preview keep their own paths. Leave the flag unset or set `KINTSURA_FULL_ATLAS=1` to use the original uploads. The reference lock also bypasses the new transfers. The settings panel can change that lock during a gesture. Even a sleeping surface refreshes its tile when its layout changes.

## What changes

The original shader reads two vertically adjacent 32 × 12 RGBA32F planes per control. In the optional texture all 100 tile pairs sit side by side. During wind, the first 12 rows for consecutive dirty slots can travel together. These contain displacement and root and tip pigment. The second 12 rows contain wetness and material memory. Velocity remains in the double-precision simulation. Its two unused texture lanes are zero. The renderer compares each second-plane row after float conversion and uploads complete tiles only where bytes changed. A reused slot clears its predecessor's coating the same way. Draw order remains independent of slot order. Flat finishes, including the frost catch, still use the original atlas.

One extra vertex buffer holds the first group of ordinary triangles after a grass or hair batch. Matching the vertex count and every byte of positions, colors and texture coordinates skips the repeat upload. Every draw still runs, with the current glyph texture. A label, layout or style change replaces the data. Groups above 20,480 vertices stream normally.

This trades memory for fewer transfers. The extra 3,200 × 24 texture and CPU mirror each hold 1,228,800 bytes. The overlay cache adds up to 409,600 bytes on each side with 20-byte SDL vertices. The CPU arrays use static storage. The optional GL allocations happen only on a requested trial. Frame upload counts exclude initialization and measure data submitted by the host, independent of physical bus traffic.

## Reproduce

Build locally with the optional [Wasm AOT toolchain](GREENHOUSE_NATIVE.md#display-policy-and-optional-native-acceleration). The comparison uses [the native test tools](NATIVE_TESTS.md), Node and the build's local C link command for a second fixture without the stock dry pigment dot. Use a trusted local build in its original location.

```sh
kintsura native --out out/native-packing/build \
    --compiler "$ARCHIMEDES" \
    --wasm2c out/native/wabt/wabt-1.0.42/bin/wasm2c \
    --wasm-compiler "$ARCHIMEDES"
kintsura test native packing --build out/native-packing/build --out out/native-packing/comparison --measure
```

Omit `--measure` for correctness alone. The runner repeats the 100-owner isolation audit, desktop and inventory replays, ordered Wasm decision and field checks, and 59% to 60% frost unlock on both layouts. It compares the CSV traces and five screenshots per replay byte for byte. Separate grid captures cover 1, 25 and 100 controls, changed click text, scrolling with slot reuse, paint, dry pigment and pristine coating. All numerical work, input order and blade counts stay fixed. The runner compares final field digests and per-frame game and action streams before pooling results in `out/native-packing/comparison/pooled.json`.

## Measurements

The Apple M5 ran OpenGL 4.1 over Metal 90.5 in hidden 1280 × 800 windows at swap interval zero. Each cell pools three runs of 480 measured ticks after 40 warmup ticks per run. Scene order rotates and the two layouts alternate first position. Every tick retained 100 live controls, 38,400 simulation cells and 56,400 blades with one Wasm AOT worker. Production includes the wait through `glFinish` and excludes swap, readback and PNG encoding. Upload counts include the game where present. All paired values list original first and planar second.

| Scene | Mean bytes per frame | Reduction | Median ms | p99 ms | Worst ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Pristine grass in wind | 1,547,277 / 621,570 | 59.8% | 3.705 / 3.767 | 5.509 / 5.704 | 21.324 / 6.921 |
| Dry dots in wind | 1,547,277 / 621,570 | 59.8% | 3.710 / 3.811 | 5.321 / 5.582 | 6.386 / 7.337 |
| Paint and contact | 1,547,277 / 761,423 | 50.8% | 3.829 / 3.761 | 5.837 / 5.423 | 6.594 / 6.616 |
| Paint and contact over moving game | 2,583,778 / 1,797,924 | 30.4% | 4.070 / 4.190 | 6.119 / 6.567 | 7.936 / 7.847 |

The original pristine case had one production interval over 16.67 ms. No other measured tick exceeded that budget. The planar layout had a lower median in the painted UI and a higher median in the other three cases. Its mean draw phase in the active game grew from 0.364 to 0.414 ms. The extra comparisons and upload calls cost CPU time. This option helps when transfer volume matters. The tests establish neither display delivery nor performance on a physical 2008 laptop.

The two desktop runs matched all 417 Wasm updates and the two inventory runs matched all 467. All eight grid capture pairs matched byte for byte. In separate 4-warmup, 12-measured-tick smoke tests with the option requested, the original linear and direct locks reproduced the ordinary core PNG. Both GL 2.1 paths retained their pipelines. All five runs ended at digest `06e3960f034d6332`. These checks used Apple GL. Mesa needs an independent run on the target.

### Experiments left out

- A separately compiled split shader with RG32F motion and RGBA32F coating passed the two-surface startup test. In larger 100-control frames it changed 5 to 10 channel samples by one level. The retained option keeps the original shader.
- Three rotated 360-tick runs after 60 warmup ticks compared whole auxiliary tiles with trimming their changed row ranges. The latter saved just 350 additional bytes per game frame on average, from 2,107,994 to 2,107,644 before overlay reuse. The retained path uses whole tiles.
