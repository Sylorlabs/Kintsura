# Tune lighting on a running surface

Put the [Sylor CLI on PATH](AUTHORING.md#set-up-the-cli). Start with a fresh copy of Lustre so you can safely save changes. Open the printed loopback address in a browser with WebGL 2.

```sh
kintsura new ~/my-lustre --example lustre
cd ~/my-lustre
kintsura inspect .
```

1. Choose **wing** under **Live control**, then **Lighting**. Expand the source line to see the definition of `violet` and where `shade_11` uses it.
2. Press **Replay**. The brush tilts the scales and violet appears under pressure. To repeat your own gesture, choose **Record stroke**, press and drag on the wing, then stop recording.
3. Move **violet** to zero. Wait for **Live lighting preview**, then replay the same stroke. The wing stays blue as it tilts. The feather keeps its own lighting. A lighting change preserves the simulation buffers and clocks. Replay restores the selected control's recorded starting state.
4. Choose **Review change** to inspect the `shade.syl` diff and affected control IDs. **Apply reviewed change** validates the build and saves the reviewed values. **Undo save** restores the previous source and rebuilds. The server remembers up to 20 saves across finish, law and lighting edits.
5. Choose **feather** and try **burnish**. Reducing it brings out more green as the barbs tilt.

Press Ctrl-C to stop the inspector. To see the saved result without the editing controls, run `kintsura serve .` in the same directory. See [Write light in Sylor](OPTICS.md) for a complete formula or use the [layer magnifier](AUTHORING.md#magnify-a-layer) to check highlights up close.

**Revert preview** restores the most recently saved lighting. Changing control IDs discards a lighting preview and clears the recorded stroke. Switching between **Finish**, **Physical law** and **Lighting** discards the outgoing preview. A later preview supersedes an earlier request, even when compilation finishes out of order.

## Expose a number in shade.syl

Put a single-line declaration inside the formula or one of its helpers. Use the name in the calculation.

```syl
    let violet: f64 = 1.0; // @tune 0 1 0.01 "ratio" "Violet shift when pressing the wing"
    hue = fx_mix(hue, 0.61 * red + 0.14 * green + 0.98 * blue, tilt * violet);
```

The three numbers after `@tune` set the minimum, maximum and step. The quoted unit and help text are optional. Choose a name unique among the file's annotated values. Use a literal initializer, a positive step and bounds that reach the saved value and the maximum exactly. The same [declaration rules](CUSTOM_INSPECTOR.md#declare-a-slider) apply to physical laws.

A finish tagged with `ui.tagged(f, 11)` uses `shade_11`. The drawer follows direct calls from that formula to its helpers. Changing a shared helper can affect several tags. Source hints list potential uses. A branch or the current surface state can limit the visible effect.

## Browser console

Open the inspector first and keep the selected surface in view.

```js
const panel = kintsura.inspector;
panel.select("wing");
console.table(panel.describe().light.fields);
await panel.previewLight({violet: 0.3});
await panel.replay();
const review = await panel.reviewLight();
console.log(review.affected, review.patch);
```

Each field reports the file, function, line, expression, uses, tags, affected controls, range, step, unit, help, saved value and current value. Check `panel.describe().light.pending` while a preview compiles. Review opens the confirmation button. Use `panel.revertLight()` to discard the preview.

## Recovery and scope

Use the development server on a trusted local project. The lighting endpoint accepts named numeric changes to existing declarations in a regular project `shade.syl`. Symbolic links are read-only. A `--rule` override leaves lighting tuning available and disables physical law edits. The browser links the candidate shader across active WebGL contexts before replacing the previous programs. If compilation or linking fails, the previous preview remains available.

If you edit a source file, active rule override or project settings elsewhere, use **Rebuild and reload from disk** before reviewing another change. This clears previews and recordings. Static builds include the saved lighting and omit the inspector, tuning metadata and development routes.
