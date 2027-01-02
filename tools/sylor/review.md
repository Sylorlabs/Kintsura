# Measure a gesture and compare hosts

These commands use the compiled page, its actual Wasm exports and its configured simulation grid. They accept `--page NAME.html`, `--rule FILE` and `--compiler PATH`. Run the examples from the toolkit root with `kintsura` on PATH and Node available.

## Read a page

```sh
kintsura review demo/strata
kintsura review demo/lustre --id wing --json
kintsura review demo/pair --pair lagoon meadow
```

The review places instructions beside their controls in page order. It reads the compiled HTML, skipping scripts, templates, hidden elements, closed details and unselected cards. Stylesheets and page scripts are not evaluated. The default sample includes at most eight controls within the simulation's 65,536-cell budget. Use `--id` for one control.

Compare the memory left by a sweep with the memory after fresh holds at four pressures. After the full-pressure mark, review compares passive recovery with a light second contact from the same snapshot. A material with zero memory can still bend, move or take paint. Use `--json` to preserve exact readings and initial bindings.

Choose `--pair` to check the native importer without launching a window. The model needs two enabled, independent material buttons, one readout and a public update handler. Review simulates a clean, dry activation for each selected button in command order. Its action number still comes from the page. Add a shared instruction with `ui.guide` inside `ui.model`.

## Follow one point through a stroke

```sh
kintsura probe demo/strata --id geode --at .5 .5 --pressure .65 --hold 30 --ticks 120
kintsura probe demo/strata --id geode --sample .5 .5 --sequence - <<'JSON'
[
  {"ticks":30,"at":[0.5,0.5],"pressure":0.65},
  {"rest":90},
  {"ticks":30,"at":[0.5,0.5],"pressure":0.2}
]
JSON
```

Use `at` for a hold or `start` and `end` for a sweep. Coordinates and pressure range from 0 to 1. Tools are `brush`, `paint` and `erase`. One tick is 1/60 second. Supply 1 to 1,024 steps with positive integer durations totaling at most 36,000 ticks. A rest has only the `rest` field. A probe follows the last endpoint by default. Without a sequence it uses a 20-tick brush sweep within 90 total ticks, shortening the hold for shorter runs. Use `--aspect` to change the default width-to-height ratio of 2.

## Replay the same input

```sh
kintsura replay demo/nocturne --pair velvet grass \
  --sequence demo/nocturne/strokes.json -o out/nocturne-recording
```

Choose a fresh destination. Replay also accepts `id` on strokes. The default owner is the first selected button or `--id KEY`. The sample defaults to the center. The native programs read integer coordinates and pressures in units of one ten-millionth. Node independently steps the web simulation and compares the per-tick state of both controls, actions and releases. Use `--software` on a machine without a GL display. Add `--browser chromium --browser webkit` to check the actual website with both Playwright engines. Set `KINTSURA_CHROMIUM` and `KINTSURA_WEBKIT` for nondefault browser executables.

Open the recording's `index.html` directly. Use the arrows to compare stages and the tabs to change host. Stage data shows the exact input, pixel geometry, state and release arguments. Captures cover the first twelve stages and the final stage. Every stage keeps its measured data. The checks compare simulation state and model decisions. Compare layout and rendering visually. Keep the host image directories, `input.json` and `report.json` with the reader when moving it. The full build directory can include local paths. To regenerate the reader from a complete recording, run `kintsura replay-view out/nocturne-recording`.

## Run the regression tests

Compile the Sylor test with the same compiler used to build the CLI. By default it runs software replays. The hardware option requires native GL, and the browsers option requires both engines.

```sh
export KINTSURA_BIN="$PWD/out/sylor-bin/kintsura"
"$ARCHIMEDES" tools/sylor/review_test.syl --no-zagd --no-foreground-cache --analyze-strict -o out/review-test
out/review-test
out/review-test --hardware --browsers --replay-only --keep
node tests/site_replay_view.mjs out/nocturne-recording
```

The test intentionally changes one cell state, one action and the input units in a disposable recording. Each mismatch must be detected. The reader test moves recordings, blocks network requests, checks text escaping, and exercises one and 1,024 stages at desktop and phone widths.
