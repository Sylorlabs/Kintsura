# Tune a physical law on a running control

Put the [Sylor CLI on PATH](AUTHORING.md#set-up-the-cli). Create a fresh starter or run just the last command inside an existing starter project without a `rule.syl`.

```sh
kintsura new ~/brush
cd ~/brush
kintsura law .
```

In `site.syl`, end the `swatch()` recipe with `return ui.tagged(f, 1);`. The nonzero tag opts that finish into `living_effect`. Untagged controls keep their built-in response.

The new `rule.syl` includes two sliders. Keep the generated function signature. To change the initial rate or the available range, edit the numbers and the `@tune` annotations. For example, replace the function body with these five lines.

```syl
    let rate: f64 = 2.0; // @tune 0.1 8 0.1 "1/s" "How quickly the mark fades"
    let gain: f64 = 18.0; // @tune 1 30 1 "1/s" "How quickly a brush stroke builds up"
    let add: f64 = 0.0;
    if (tool == 0 && press > 0.0) { add = gain * touch * press; }
    return living_deposit(memory, dt, add, rate);
```

Run `kintsura inspect .` and open the printed loopback address.

1. Choose **sample** under **Live control**, then **Physical law**. Expand a source line to see how the function uses that value.
2. Press **Replay** once. The example stroke brushes across the surface and then lets it recover. For your own gesture, choose **Record stroke**, brush the control, stop recording, then replay. Recording captures up to 600 fixed steps.
3. Move **rate** to 8. After **Live Wasm preview** appears, press **Replay** again. More of the mark should have faded. Compare the final memory percentage and physics time per step. For small timings, repeat before drawing conclusions.
4. Choose **Review change** and check the diff. **Apply reviewed change** rebuilds the project, checks for conflicting edits and saves the reviewed literals to `rule.syl`. **Undo save** rebuilds the previous source. The server remembers the last 20 saves across law, finish and [lighting](LIGHT_INSPECTOR.md) edits for this session.
5. Press Ctrl-C to stop inspecting. Run `kintsura serve .` to try the saved changes or [probe the law](AUTHORING.md#test-a-rule) with `--id sample`.

**Revert preview** restores the saved law and keeps the live state. Switching between **Finish** and **Physical law** discards the unsaved preview in the other view. Switching the selected control keeps the same law and clears the recorded gesture. Law constants are shared across controls that run the function. The drawer lists eligible IDs. Branches in your code can narrow the effect further. A legacy `living_rule` runs on all controls.

## Declare a slider

Add `// @tune minimum maximum step "unit" "help"` after an ordinary, single-line `let name: f64 = 2.0;` in a function. The initial value comes from the file. The two quoted strings are optional. Use `""` as the unit to provide only help. Choose a unique name, a positive step and endpoints that let the slider reach both the saved value and the maximum exactly. Use decimal notation with at most seven digits before and eight after the point. For a negative initializer use `0.0 - 0.5` and write its lower bound as `-0.5`.

Keep formulas separate. For instance, annotate the literal `gain` and use it inside `gain * touch * press`. The inspector replaces only the numeric initializer. Source hints show lines mentioning a name in its function. They cannot establish which branches a gesture takes.

## Inspect from an agent or browser console

Run this after the inspector opens. Change `sample` to your control ID. Use a visible control with motion enabled.

```js
const panel = kintsura.inspector;
panel.select("sample");
const law = panel.describe().law;
console.table(law.fields);
await panel.previewLaw({rate: 2, gain: 18});
const baseline = await panel.replay();
await panel.previewLaw({rate: 8});
const faster = await panel.replay();
console.table([baseline, faster]);
const review = await panel.reviewLaw();
console.log(review.patch);
```

Each field reports its file, function, declaration line, initial expression, use sites, minimum, maximum, step, unit, help, saved default and active value. Check `law.applies`, `law.affected` and `law.pending` for scope and compilation status. The preview accepts numeric patches by name. A later preview supersedes an older request. `reviewLaw()` shows the approval button without writing the source. Use `panel.revertLaw()` to discard the preview.

`replay()` returns a promise for the frame count, average CPU milliseconds per physics step, tracked buffer bytes and mean final memory from zero to one. A cancelled replay resolves to `null`. `lastReplay()` returns the most recent completed result. Replay restores the selected control's starting state and input segments. Other controls keep running, so linked neighbors can influence a comparison. Inspector backup memory appears separately in the drawer.

## Build and recovery

The inspector compiles the project with the candidate values, validates the Wasm exports and rebinds both simulation buffers for every control. App callbacks, model values, control records and simulation time survive the swap. A raw typed array captured before a swap can be stale. Read the current record again through `kintsura.sim.get(id)`.

A failed compile keeps the prior build. If you edit `site.syl`, `rule.syl`, `app.syl` or `kintsura.json` in another editor, use **Rebuild and reload from disk**. This reloads the page and clears unsaved previews and recordings. Correct invalid annotations at the reported source line. The inspector only edits a regular project `rule.syl`. A symbolic link or a command-line `--rule` override disables law editing.

Use the development server for trusted local projects. The API accepts numeric changes to declarations already on disk. It accepts no project path or Sylor code. Static builds omit the inspector. The annotations are comments, and website, desktop and game builds compile the same saved constants without a parameter table.
