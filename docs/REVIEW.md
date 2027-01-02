# Check the copy after changing a material

Use the [Sylor CLI on PATH](AUTHORING.md#set-up-the-cli) and Node.js. Run this from your app before taking screenshots or sending someone a build.

```sh
kintsura review .
```

For the [starter](AUTHORING.md#start-an-app), run `kintsura review . --id sample --json`. For the [two-button project](AUTHORING.md#start-with-a-pair-of-buttons), use `kintsura review . --pair left right`. Replace the IDs when working on another app.

From the toolkit checkout root, try `kintsura review demo/strata`. Review builds in a temporary directory with the same compiler as `build`. Pass `--compiler PATH` for a specific compiler. Review runs your Sylor page generator and the compiled Wasm simulation. It never loads the page in a browser or executes page scripts.

## Check a shared model

Check the **Shared gesture guide** line after a revision. If it says the native panels have generic hints, write one `ui.guide("…")` inside `ui.model`. Include the exact pressure window, material and result when relevant. Verify that it still describes the new behavior. The [native caption guide](NATIVE_CAPTIONS.md) covers limited screen space.

`--pair` takes two button IDs and uses the native importer's checks on the generated HTML and application handler. For example, run `kintsura review demo/pair --pair lagoon meadow`. The expected clean actions are `lagoon · action 2 · 0 → 1` and `meadow · action 1 · 1 → 2`. The requested order can differ from the source order. Check the value changes against the behavior your own app promises.

The tool executes the Wasm handler with the initial value, amount one and zero coverage and wetness, carrying the first return value into the second call. A different handler can legitimately return the same number twice. The check rejects incompatible model structure, mismatched IDs, unsupported recipe data and a missing handler. Real pointer routing, native compilation and UI rendering still need separate tests. Without `--pair` you may review any page. Look for buttons marked `outside model` when an expected action is missing.

Use [`replay`](REPLAY.md) for a timed sequence of strokes, tool changes and rests. It checks the desktop and game and runs the web simulation independently. With `--browser` it also checks the visible readout and order of DOM events.

## Read down the page

The report inserts each control and its measurements between nearby headings and instructions in HTML order. Read the lines immediately above and below the control. Then check any shared instructions.

- **Names.** Compare the visible label with the button’s native recipe caption. The third argument of `ui.button` supplies that caption. An empty recipe falls back to the ID. Check that both still describe the right sample after switching roles.
- **Materials.** Read the top material, any backing, the numerical law tag and any matching `shade_N` function. They come from the compiled attributes and the shader bindings. A nickname can stay the same when the backing changes. To tie a family caption to a finish, pass the same value to `ui.material_caption(f)` and the control.
- **Gestures.** Compare controls under the same pressure. If only one gains memory, check which control the instructions tell the reader to press. If a hold gives zero, check the sweep too. A rule can depend on motion.

A successful run means the report was generated. You decide whether the copy describes the result. Check layout, contrast, dynamic text and native rendering separately. The report skips scripts, styles, hidden markup and the closed contents of details. It cannot resolve stylesheets or predict the effect of browser layout and host events.

## Read the measurements

Each fresh Brush hold lasts 24 ticks at 60 Hz. The four pressures are 10%, 50%, 75% and 100%. A separate 12-tick sweep at 100% ends at the same point. The two follow-ups start from a snapshot of the 100% hold. One rests for 24 ticks and the other applies 10% pressure for 24 ticks. Compare them to distinguish light contact from natural recovery.

Each number is the memory channel at a single central cell on the project grid, using a 2:1 surface. Zero memory can coexist with moving fibres or visible paint. These samples isolate individual controls. They cannot establish an exact threshold, a permanent mark, interaction across a bridge or a rendered color. Use `probe` to test the precise pressure, motion, tool and timing you describe. Run these commands at the toolkit checkout root to repeat the 75% hold on one Strata sample with the standard 32 × 12 grid.

```sh
kintsura review demo/strata --id geode --json
kintsura probe demo/strata --id geode \
  --at 0.515625 0.5416666666666666 --pressure 0.75 --hold 24 --ticks 24
```

Compare `controls[0].memory.hold["75"]` in the review with `sample.memory` at tick 24 in the probe. Both should be about 0.827 for the supplied sample. Set both durations explicitly. The default contact lasts 20 ticks, and the remaining ticks are at rest.

## Review a large page or process the report

For a second page, pass `--page agate.html` or the corresponding filename. The report includes material link labels. For a layered material check both roughness values and the backing accent. A custom light has `lighting_inputs` in JSON. If `replaces_lighting` is true, the formula omits `lit` and supplies all of the lighting itself. Use [an overlay](OPTICS.md#make-your-own-surface) to retain the material's existing texture and add a pattern.

The default report samples the first eight controls at most, with a combined limit of 65,536 cells. Use `--id KEY` to review any one control with its surrounding copy. An ellipsis marks omitted sections. Terminal output shortens long individual strings to 480 characters.

Use `--json` for the full strings in the selected excerpts and unrounded readings. The `total` field counts all controls. `reading_order` contains text, control ID references and omission markers. Match each ID to a record in `controls`. The record includes `label`, `native_recipe`, `material`, `backing`, `tag`, `optics` and `memory`. Look under `memory.hold` for pressure keys such as `"75"` and alongside it for `sweep`, `after_rest` and `after_light`. The `test` object gives the grid, coordinates and timing needed to replay a measurement.
