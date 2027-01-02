# Replay one gesture on every host

Use `replay` to find the first tick where a two-button project behaves differently on desktop, in a game or in the browser. You get a local report with pictures and measurements. A small lens example takes 116 simulation ticks and should register exactly two actions.

```sh
out/sylor-bin/kintsura replay demo/undercurrent \
  --sequence demo/undercurrent/strokes.json \
  --browser chromium --browser webkit
```

Open the printed `index.html` after the command succeeds. Select a stage, change the host and open the full-size image. A stage without a capture still has readings. Keep the folder together when moving the report. The reader works offline.

Use the [native build prerequisites](GREENHOUSE_NATIVE.md), a [compatible compiler](WASM_TOOLCHAIN.md), the Sylor CLI and Node.js. Each requested browser also needs Playwright and its engine. Set `PLAYWRIGHT_MODULE` to an absolute path to a local Playwright package if needed. `KINTSURA_CHROMIUM` and `KINTSURA_WEBKIT` can point to specific browser executables. With no `--browser` the command still checks the compiled web model in Node, together with both native layouts. `--software` runs the native scenarios on SDL's dummy driver. This checks input and state with a simplified preview. Add `--wasm2c /path/to/wasm2c` to test the optional accelerated native kernel.

## Record your own sequence

From the toolkit checkout, create a pinned project and edit the two functions in its `site.syl`. Replace the visible button labels, page instructions and heading as well. Keep the button IDs stable.

```sh
KIT="$PWD/out/sylor-bin/kintsura"
"$KIT" new ../journal --pair sky stone
cd ../journal
"$KIT" review . --pair sky stone
"$KIT" replay . --sequence strokes.json --sample 0.5 0.5
```

The supplied `strokes.json` already uses the two IDs you chose. For example, replace it with a press at half force, two seconds of recovery, a paint sweep and a restoring pass.

```json
[
  {"id":"sky", "at":[0.5,0.5], "ticks":24, "pressure":0.5},
  {"rest":120},
  {"id":"stone", "start":[0.15,0.5], "end":[0.85,0.5], "ticks":30, "tool":"paint"},
  {"id":"stone", "start":[0.85,0.5], "end":[0.15,0.5], "ticks":30, "tool":"erase"}
]
```

- One tick is 1/60 second. Use positive integer counts, 1 to 1,024 stages and up to 36,000 ticks total. A rest affects both controls. It has no target or pressure.
- Positions are fractions from the top left. Use `at` for a stationary contact or `start` and `end` together for a straight sweep. Pressure is in [0, 1] and defaults to 1. Zero pressure is still contact. The default tool is `brush`. Each stroke ends in a release.
- `--id sky` sets the default contact target. Without it the first selected button is the default. `--pair stone sky` swaps display order while preserving the actions assigned in source order. `--sample X Y` selects the measurement point on both controls. The default is the center.
- `--sequence -` reads JSON from standard input. By default a new directory under `out` holds each recording. Use `-o` for a specific fresh directory. A failed comparison leaves its evidence in place.

The native importer requires a [supported shared model](GREENHOUSE_NATIVE.md#run-your-own-two-button-model) with exactly two enabled buttons and a readout. For an arbitrary page or one control without native dependencies use [`probe`](AUTHORING.md#test-a-rule).

## What a passing replay establishes

Desktop and game receive synthetic SDL input. Node and the browser compute their own contacts from the original sequence, rounded to seven decimal places and then to pixels in the measured native button rectangle. A straight stroke moving four native pixels can activate on release. At five it becomes a drag. Paint and erase suppress normal actions unless a control opts into tool taps.

Each tick compares both owners' complete eight-channel state fingerprints, update and wake decisions and the model value. Each release compares routing, tool cancellation, motion distance, activation, the previous value, action number, amount, whole-surface coverage and wetness passed to the handler, and the new value. Browser checks use the actual page, step its simulation and issue a DOM click for each eligible activation. They verify **change → activate** and the visible readout. They do not simulate the operating system's pointer, focus or pen driver. Exercise those separately.

`report.json` contains a reading at each endpoint. `at.memory` is a sample at one point. `coverage` is the whole control's memory fraction. They can legitimately differ. Compare the measurements with the image and instructions. Check that the intended button moves and the other one stays independent. The first twelve endpoints and the final endpoint are captured. The layouts can differ in size, lighting scale, font and surrounding controls. Pixel equality, perceptual quality, physical display delivery and input latency need separate tests.

For a regression, keep `input.json`, `sequence.json`, `build/build.json`, the host CSVs and any available images with the compiler identity and exact source. [The regression tests](../tools/sylor/review_test.syl) include invalid input, pressure, the four/five-pixel boundary, a corrupted state and wrong actions. [The reader tests](../tests/site_replay_view.mjs) include a long recording and relocated reports on small screens.
