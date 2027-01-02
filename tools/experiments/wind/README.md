# Exact wind for 100 independent Meadow controls

The [Sylor kernel](../../../zk/living/batch.syl) now includes both changes. The [Sylor lab builder](build.syl) reverses the [recorded change](candidate.patch) in a disposable copy to recover the previous baseline.

- **Wave only** multiplies the folded phase by an exact +1 or −1 from a comparison. This avoids branching on a frequently changing sign. The final half-turn correction retains the scalar sign of zero. Keep strict binary64 arithmetic and the original signed 32-bit phase range.
- **Drift** includes that change plus a separate loop for untagged grass and velvet with nonzero wind, positive step, no brush and zero pigment flow. Every root gets all four waves, its own spring update and all eight output lanes. A power-of-two width permits exact multiplication by its reciprocal. All other widths retain division.
- The loop still calls `living_apply` on **every** root. A legacy custom rule can change untagged memory. Replacing that call with a copy was faster but incorrect. An optional second contact pass still runs in the host. Other materials, tags, active strokes, flow, pause and still air use the ordinary traversal.

## Reproduce

Start at the Kintsura root. [Build the study tools](../README.md) with a patched Archimedes, then use Node 26 and `patch`. Keep each run in a fresh directory. Run the native and Wasm comparisons before timing.

```sh
set -e
export ARCHIMEDES="$PWD/out/toolchain-fields/archimedes"
export WIND_LAB="$PWD/out/study/wind-$(date +%s)"
lab=tools/experiments/wind
out/study/wind-builder
TICKS=7200 SCALAR_TICKS=600 node "$lab/verify.mjs"
node tests/living_runtime.mjs "$WIND_LAB/greenhouse.wasm"
node tests/living_compare.mjs "$WIND_LAB/original.wasm" "$WIND_LAB/drift.wasm"
# Use the installed test tools for native and Wasm parity.
kintsura test physics quick
export REPEATS=6 TICKS=720 GROUP=10
node "$lab/bench.mjs" node
export PLAYWRIGHT_MODULE="$PWD/out/kintsura-dev/node_modules/playwright"
BROWSER_PATH="$HOME/Library/Caches/ms-playwright/chromium-1234/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing" node "$lab/bench.mjs" chromium
BROWSER_PATH="$HOME/Library/Caches/ms-playwright/webkit-2336/pw_run.sh" node "$lab/bench.mjs" webkit
# Optional single-worker wasm2c replay with the native host's copy pattern
WABT="$PWD/out/native/wabt/wabt-1.0.42" node "$lab/aot.mjs"
```

[Verification](verify.mjs) matched the original and both variants byte for byte at every tick through 7,200, including the 120, 720 and 7,200 tick [fixed-clock Meadow digests](../../../tests/site_bench.mjs). The first 600 also matched the original scalar traversal. Additional checks cover 2,048 random fields, odd and maximum grid sizes, custom rules, subnormal wind, reversals, clipping and both zero signs. In the original study, native checks matched 1,007,566 wave samples and 252,000 cell updates. The app kernel compiled to x86-64 and arm64 ELF objects. Linux execution remains unverified. The separate scalar test fixture hit unsupported compiler data sections when cross-compiling those objects.

Two existing scalar/batch distinctions are pinned separately. With zero wind, +0 position and −0 velocity, the scalar early exit returns +0 velocity. For an untouched −0 pigment tip the scalar adds +0. The original and candidate batches preserve −0 in both cases.

## Historical measurements on an Apple M5

These timings used the earlier accumulated clock. Current verification uses the [fixed clock](../../../tests/site_ticks.mjs) and current production physics. New runs store samples under `$WIND_LAB`.

Each [trial](trace.mjs) advances all 38,400 roots at 1/60 s. A fresh field starts from zero, then another gets 12 independent paint and brush steps before the full Meadow trace. The wind recording, contacts, pressure, geometry and IDs match the site benchmark. Variant order rotates every 10 ticks and every pass. The table shows median milliseconds per tick from groups of 10. First 120 covers the first fresh run, steady covers ticks 121–720 of the painted field across six passes. Module setup, digest checks and drawing are outside the timer. Raw samples and hashes are in `out/wind-lab/timing-*.json`.

| Engine | First 120 original → drift | Steady original | Wave only | Drift | Steady p95 original → drift |
| --- | ---: | ---: | ---: | ---: | ---: |
| Node 26.8.1 thread CPU | 1.551 → 0.839 | 1.340 | 1.081 | 0.737 | 1.739 → 1.220 |
| Node wall | 1.902 → 0.989 | 1.429 | 1.139 | 0.794 | 1.926 → 1.266 |
| Chromium 151 wall | 1.09 → 0.53 | 0.98 | 0.72 | 0.52 | 1.03 → 0.55 |
| WebKit 26.5 wall | 0.9 → 0.5 | 0.9 | 0.7 | 0.5 | 1.3 → 0.7 |

The candidate increases Meadow Wasm from 7,288 to 8,546 bytes. WABT 1.0.42 with strict FP and one worker matched all bytes across four 600-tick replays. Its median after tick 120 fell from 0.670 to 0.592 ms. Keep the duplicate spring and wind expressions synchronized with the general traversal. Use `kintsura test physics --change drift` to compare the two traversals with the same wave calculation. The `axes`, `phase` and `both` choices keep both runs on the general traversal. The `all` choice compares the full set of changes.

This shared machine had scheduling stalls. In a separate `GROUP=1` Node run, the candidate's worst steady wall tick was 24.477 ms versus 9.401 ms originally, while the respective thread CPU maxima were 1.855 and 2.416 ms. Group averages hide individual stalls. These simulation measurements cannot establish display delivery, sustained 60 Hz or a hardware minimum.
