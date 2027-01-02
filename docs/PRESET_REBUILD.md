# Rebuild the 25 living presets

[This editable Sylor file](../demo/finishes/copies.syl) contains an independent
implementation of every entry in `kintsura catalog`. In a [new starter
project](AUTHORING.md#start-an-app), run the following command next to
`site.syl` to write a copy with project-local imports.

```sh
kintsura catalog --copies > copies.syl
```

Add `@import("copies.syl") as local` below the existing import in `site.syl`.
Replace the starter's entire `swatch` function with this one.

```sylor
pub fn swatch() ui.Finish {
    return local.honey();
}
```

Run `kintsura serve .` and drag across the button. To slow the downward
flow, change the gravity argument in `honey()` inside `copies.syl` from
`0.46` to `0.1`, then restart the server. Keep your edits in the project.
Running the copy command again overwrites `copies.syl`.

To reproduce the detailed leaves shown in [Atelier](../demo/atelier/site.syl),
return `ui.turf(local.grass())` or `ui.turf(local.dune_grass())`. The gallery
adds `ui.turf` when placing the button, so the recipe itself stays reusable.

## Check the Sylor examples

With the [test tools](../tools/sylor/site.md#integration-checks) installed
and a compiler that supports WebAssembly, run this from the checkout.

```sh
kintsura test web presets --keep
```

The [example check](../tools/sylor/web_test_examples.syl) builds Atelier
and matches each button ID, displayed call and **View recipe** source to
`kintsura catalog --json`. It compiles each snippet in its own module,
alongside the actual `catalog --copies` output. This temporary project has
only the public UI module with its named presets removed. The check compares
every finish field to the independent copy and each button's material
attributes to Atelier. Open `examples/` under the printed test directory
to inspect the generated Sylor files.

The [other preset checks](../tools/sylor/web_test_presets.syl) compare and
edit 25 single-file copies, 25 split copies and 18 native recipes. They
sample each CPU surface 40 times and rebuild six finish tables byte for byte.

## Run the browser check

From the repository root, use an Archimedes compiler with site and Wasm
support, the compiled Sylor CLI, Node, Playwright and a WebGL 2 browser. Adjust the paths
below for your installation. Set `BROWSER_PATH` separately for each engine
if its executable is outside Playwright's usual location.

```sh
export ARCHIMEDES="$PWD/out/toolchain-fields/archimedes"
export KINTSURA_BIN="$PWD/out/sylor-bin/kintsura"
export PLAYWRIGHT_MODULE="$PWD/out/kintsura-dev/node_modules/playwright"
node tests/site_rebuild.mjs
WEBKIT=1 node tests/site_rebuild.mjs
```

[The test](../tests/site_rebuild.mjs) creates a temporary project and builds
three standalone pages with the installed tools. They use the named presets,
the independent copies and the copies with one Sylor field increased by
0.02 per control. All three keep the same IDs, seeds and tile geometry.
The catalogue names must match both the fixture and the edits.

## What a pass establishes

The test pauses the page clock and supplies one diagonal paint stroke at
0.72 pressure over 12 steps, followed by 30 steps without contact. The
simulation runs at 60 Hz with each recipe's wind. A separate untouched run
at the same ticks distinguishes brush response from ambient motion.

* Per browser, the original and rebuilt pages must match all 1,075 SHA-256
  digests of the eight simulation channels across every cell, including
  tick zero. Each tile must also match at ticks 0, 1, 6, 12, 18 and 42.
  Those 150 pixel comparisons hash raw RGBA readbacks from individual
  180 × 120 tiles at 1× with reference rendering.
* The stroke must deposit pigment and visibly change each tile. After
  release the pixels must change again. The test tracks displacement on
  moving surfaces and fading marks on fixed ones.
* Each edited tile must produce different pixels at tick 12. Roughness
  edits on reflective surfaces must preserve the entire simulation.
  Other edits must preserve the initial pixels and change the expected
  response under the brush. The test checks displacement for wind,
  recovery and coating weight, root pigment for stickiness, tip pigment
  for gravity and transfer, and affected area for brush radius.

Find the traces in `out/rebuild-checks/chromium.json` and
`out/rebuild-checks/webkit.json`. Set `BROWSER_OUT` to choose another
directory. Each run compares pages within the same browser.

This check covers the 25 living website finishes using the shipped
simulation and lighting. It tests the recipes with controlled input to
the simulation. Browser pointer routing, other gestures, native rendering
and independent implementations of the material physics are outside its
scope. [Atelier](../tests/site_atelier.mjs) exercises the gallery and mixed
gestures.
