# Interactive material strokes

Use `kintsura legacy materials` to list the available calls. For an editable Sylor function, run the following from the repository root.

```sh
kintsura legacy materials brush --example --advanced > demo/grass_stroke.syl
```

The generated function accepts a sample position, two stroke endpoints and elapsed time. All coordinates are in the same local pixel space, with positive y pointing down. Pass seconds since the gesture ended. Use zero while pressing and equal endpoints for a tap.

For a one-line call within a file in `demo/`, import `../zk/presets.syl` as `presets` and `../zk/material.syl` as `mat`. For example, this brushes turf rightward at y = 80.

```syl
let leaf: mat.Surface = presets.brush(x, y, 10.0, 80.0, 160.0, 80.0, seconds);
```

Each call returns a surface for your lighting pass. Cache the undisturbed material and refresh only the segment bounds expanded by the margin below. Draw one final frame at the specified end time to restore the cache.

| Preset | At rest | Default margin | Duration | Editable settings |
| --- | --- | --- | --- | --- |
| `brush` | `turf` | 48 px | 1.25 s | radius, bend, recovery, seed |
| `rake` | `sand` | 40 px | 6 s | radius, depth, settle, seed |
| `pour` | `molasses` | 85 px | 12 s | radius, height, viscosity, seed |

All three use the same argument order. Run `kintsura legacy materials rake --advanced` to see current defaults and units. The JSON catalog includes controls and a command for each editable example. Without `--advanced`, `--example` generates a small static preview with fixed inputs.

## Tuning the stroke

- For grass, a strength of 1 bends tips fully. Each blade springs back at its own rate. The margin equals the brush radius.
- For sand, `settle = 0.0` keeps a groove. A positive value lets the banks spread and fill it over time. The margin is 2.5 times the radius.
- For syrup, higher viscosity slows settling. The margin is 1.7 times the radius and the duration is 12 times viscosity. Layer multiple segments with `syrup.deposit`.
- Keep the same seed for a stroke and its cached background. The preset backgrounds use 1.0.

The functions sample a single segment without allocating or storing input history. For a longer curved track, retain successive pointer segments and sample the closest active segment for each pixel. The web demonstration has a separate persistent simulation with airborne particles.

Run `kintsura legacy check-presets` to compile all generated examples and check native interactions.
