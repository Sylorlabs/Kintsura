# Virtual lists for agent history

A run history should cost work proportional to the window height. The app
provides a count and looks up just the requested indexes. Kintsura handles row
geometry, scrolling, pointer capture, selection paint and keyboard movement.

```syl
let rows: zk.VirtualList = zk.virtual_list(ui, count, selected);
let j: i32 = rows.first;
while (j < rows.end) {
    // In this append-only example the index is also a stable item ID.
    zk.virtual_row(ui, &rows, j, j, zk.Icon.clock, "Run", "Worker", "Ready");
    j = j + 1;
}
zk.end_list(ui, rows);
selected = rows.selected;
```

- Declare each requested index exactly once, in order. The end is exclusive.
  The list owns the viewport and its spacers. Give it a bounded parent.
- The fourth argument to virtual_row identifies the underlying item. Use a
  stable, unique i32 across refreshes and filtering. A slot rebound between
  press and release cancels the click. The app owns selection by index and
  should remap it by ID when sorting. Use zk.key before virtual_list to keep
  independent scroll positions for a small fixed set of filters.
- Click a row to focus, select and activate it. Up, Down, Home, End, Page Up
  and Page Down move selection and reveal it. Enter activates. Escape drops
  focus. Read rows.activated after the loop, where -1 means no action.
  An empty list also returns -1 for selection.
- Rows reserve two lines even with an empty subtitle. Height is 56 points on
  desktop and 64 on touch. The last measured viewport sets the scroll limits.
  Coverage extends to the window height plus overscan for resizing. Variable
  height transcripts need a different layout strategy.

## Try it

On Apple Silicon with ZNC pointing to the macOS Sylor compiler, run
`./demo/build_zk_live.sh runs` then `out/zk_runs_live`. For an offline frame
use `out/zk_runs out/runs.png dark 2 verbose desktop`. The demo has 100,000
synthetic runs and independent All, Running and Review views. The detail card
shows the last activated run. No agent service is contacted.

The portable tests are virtual_window (bounds and reveal), virtual_slots
(reuse and input cancellation) and virtual_layout (real stack geometry).
Build each with `znc tests/virtual_window.syl -o /tmp/window` or the equivalent
path and run the binary. The full virtual_list interaction test links the
Metal renderer through zk.syl and runs headless in tests/run_w2.sh.
