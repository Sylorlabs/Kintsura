# Knobs and faders

Keep one `Control` per widget across frames. Read `.value` for the parameter
and `position(&control)` for the normalized dial angle or track fill.
The host draws the control and hit-tests the initial contact.

Save this as `demo/check_controls.syl` to try a complete gesture.

```syl
@import("../zk/controls.syl") as ctl

fn main() i32 {
    let gain: ctl.Control = ctl.knob(0.25);
    if (!ctl.down(&gain, 7, 0.0, 200.0, false)) { return 1; }
    if (!ctl.drag(&gain, 7, 100.0, false)) { return 2; }
    if (!ctl.up(&gain, 7) || gain.value != 0.75) { return 3; }

    let hz: ctl.Control = ctl.fader(0.0);
    if (!ctl.configure(&hz, 20.0, 2000.0, 20.0, 0.0, true)) { return 4; }
    if (!ctl.down(&hz, 8, 50.0, 100.0, false)) { return 5; }
    if (hz.value < 199.99 || hz.value > 200.01) { return 6; }
    if (!ctl.cancel(&hz, 8) || hz.value != 20.0) { return 7; }
    return 0;
}
```

- Both constructors take a starting value in 0–1. To change the scale, call
  `configure(&control, low, high, home, step, logarithmic)` once. A zero
  step is continuous. Log ranges require a positive minimum.
- Call `down(&control, pointer_id, axis, travel, fine)` on a hit. Use
  `bottom - y` for vertical controls or `x - left` for horizontal ones.
  Travel is the track length or the drag distance for a full knob turn.
  A fader seeks on contact. A knob starts from its current value.
- Route `drag` with the same axis convention even outside the widget.
  Fine mode reduces movement to 10% and suppresses the initial seek.
  Send the last coordinate through `drag` before `up`. On lost capture
  or touch cancellation, use `cancel` to restore the starting value.
- Use `nudge(&control, 1)` or `nudge(&control, -1)` for keys and wheel,
  `set_value` for parameter changes, and `reset` for a double tap.
- For [Talkback](TALKBACK_MATERIAL.md), call
  `ctl.publish(&tree, "eq.cutoff", &hz, true, true)` after `tb.begin`.
  Pass slider mutations to `ctl.apply(&hz, action)` and republish after
  success. Both functions return Talkback status codes. Snapshots use
  normalized travel. See [the gesture tests](../../tests/controls.syl).
