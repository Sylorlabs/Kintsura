# Sand, turf and molasses

Import `zk/nature.syl` and pass each result to the [material evaluator](MATERIAL.md).
All arguments are `f64`. Coordinates are pixels, with positive x right, y down
and z toward the viewer. Use a fixed seed for a stable pattern. Each function
returns a linear, nonmetallic `mat.Surface` without allocating memory.

| Function | Appearance |
| --- | --- |
| `sand(x, y, seed)` | Wind ridges, mineral grains and occasional smooth quartz flecks |
| `turf(x, y, seed)` | Overlapping tapered blades with darker roots and contact shadows |
| `molasses(x, y, seed, distance, seconds)` | Glossy amber folds with trapped bubbles. For an origin-centered impact, pass the length of (x, y) as distance |
| `molasses_at(x, y, seed, dx, dy, seconds)` | Same texture with an independently positioned impact |

For a pointer interaction, keep x and y fixed in material space. Save the hit
position and time on press. Recompute only the affected region on each frame.

```syl
let s: mat.Surface = nature.molasses_at(x, y, seed, x - hit_x, y - hit_y, now - hit_time);
```

Pass negative elapsed seconds for the initial calm surface. A damped wave
travels at 114 pixels per second and changes the normals within 220 pixels
of the hit. After three seconds the surface is exactly calm. Redraw once
with the calm state before stopping updates. This models a single impact
analytically. For a second press, restore the previous region first.

Use a bright narrow reflection against a dark environment to make the
liquid's changing normals visible. The headless demo uses two studio
strips and a diffuse fill. It renders the same texture at rest and 0.88
seconds after an impact.

## Reproduce the samples

From the Kintsura root, with the Sylor compiler in a sibling checkout, run

```sh
mkdir -p out
../Sylor/zag-poc/znc tests/nature.syl --no-zagd -o out/test-nature
out/test-nature
../Sylor/zag-poc/znc demo/nature.syl --no-zagd -o out/nature
out/nature
```

The demo writes four 640 × 320 RGB previews in `out/` named `sand.png`,
`turf.png`, `molasses.png` and `molasses-ripple.png`.
