# Switching display policies during a frost unlock

Run this check before comparing frame times. It builds [Glasshouse](../demo/greenhouse/site.syl) with the [Wasm toolchain](WASM_TOOLCHAIN.md) and opens the standalone page in two isolated browser contexts. It needs the Kintsura CLI, Node and Playwright with Chromium or WebKit. Set `PLAYWRIGHT_MODULE` if Playwright is installed elsewhere, and `BROWSER_PATH` if using a separate browser executable.

```sh
node tests/site_frost_switch.mjs
WEBKIT=1 node tests/site_frost_switch.mjs
```

The test uses Playwright's clock to submit frames every 50 ms until the settings panel warns about slow draws. Both runs start with the developer's full detail default. The player selects smaller transfers and locks reference rendering through the settings panel. Reference must take precedence over the transfer preference even when the warning appears.

The slider sets 59% once. At a 1050 × 800 viewport and a brush radius of 0.52, holding the mouse still at the center of the window clears the next two percentage points. Each 17 ms clock advance must produce exactly one 1/60 s physics step. The control run keeps reference rendering throughout. The second run uses the public preferences API while the pointer remains captured.

| Before the tick | Choice in the second run | After the tick |
| --- | --- | --- |
| 59% and locked | Economy, zero hidden cache, 25% pressure for the next press | 60%, one unlock, no activation |
| 60% and ready | Reference | 61%, no new event |
| 61% and ready | Clear the quality override and use the developer default | 61%, no new event |

The [test](../tests/site_frost_switch.mjs) checks the selected packing layout, gesture identity, queued input, pressure and event order. It compares the full frost field byte for byte against the reference run after every step. The hidden bed must have cached data before eviction and retain its simulation state when the cache is cleared. Releasing the original press must leave the window closed. A fresh press must open it exactly once.

The slow clock and cache budget exercise policy behavior. They do not measure hardware speed or reproduce an operating system memory warning. Compare fields within each browser because pointer coordinates can round differently across engines.

## Native editor and game

With the [native build dependencies](GREENHOUSE_NATIVE.md) installed, run the existing two-host replay against the same project's freshly compiled Wasm.

```sh
kintsura build demo/greenhouse -o out/frost-switch/site
kintsura native --out out/frost-switch/bin
kintsura test native bench --software --verify-only \
  --binary out/frost-switch/bin/greenhouse --wasm out/frost-switch/site/app.wasm \
  --out out/frost-switch/native
```

The native replay uses its own moving stroke. It checks a held press across 59% and 60%, a single unlock and the subsequent plant action. It also checks all three policy choices against a frozen field. Node replays the recorded inputs through Wasm and compares the field hashes and ordered decisions at each tick. The native and browser scenarios use different input paths.
