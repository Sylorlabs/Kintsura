# Talkback semantic driver prototype

`zk/talkback.syl` lets an in-process test address a toggle or slider by a
developer-chosen ID such as `synth.power` or `synth.drive`. IDs are exact
byte strings, independent of labels, frame geometry, colors, declaration
order, and pointer events. A snapshot holds up to 64 controls and copies
up to 96 bytes per ID. Registration returns a status for duplicate IDs,
invalid values and capacity exhaustion.

## Integrate a control

1. Create a registry with `tb.init()`. On the UI thread call `tb.begin`
   and register each control in the snapshot. Pass its role, enabled
   and visible flags, and the current model value. Publish the full
   snapshot before running an action.
2. Call `tb.lookup` with the developer ID and use `tb.inspect` to read
   the control. Handles belong to one live registry and one snapshot.
   After a new snapshot, resolve the same ID to obtain a fresh handle.
3. Call `tb.press`, `tb.set_slider`, or `tb.drag_slider`. A successful
   action carries the next model value. Apply it immediately through
   the same application update path used by interactive input, then
   publish the resulting state. Talkback checks role, enabled state,
   visibility, and handle validity before accepting an action.
4. Use `tb.assert_value` with a fresh handle to check the published value
   within an absolute tolerance. Inspect or assert against hidden and
   disabled controls when the test needs to verify their model state.
   Free the registry with `tb.deinit` after the test.

Toggles expose `0.0` and `1.0`. Sliders expose a normalized value between
`0.0` and `1.0`. Set accepts a value in that range. Drag takes a signed
delta between `-1.0` and `1.0` and clamps the result to the slider range.
For controls with application-specific scales or snapping, convert in
the application update path and assert against the resulting snapshot.

`tb.replay_step` takes the recorded ID, operation, value and tolerance.
It resolves the ID anew for every step. Apply each successful mutation
and publish before the next step. The prototype runs synchronously on
the calling thread and requires explicit application wiring for control
registration and model updates.

## Run the synth fixture

From the Kintsura root on Linux with a built sibling Sylor checkout:

```sh
../Sylor/zag-poc/znc tests/talkback_material.syl --no-zagd -o /tmp/kintsura-talkback
/tmp/kintsura-talkback
```

The fixture powers on a synth, sets its drive to 0.60, drags it to 0.77,
checks the published value and powers it off. It runs the sequence in
both registration orders and reverses the order after power-on. It
also checks stale and missing IDs, duplicates, hidden and disabled
controls, the expected role, drag bounds, and assertion failures.
