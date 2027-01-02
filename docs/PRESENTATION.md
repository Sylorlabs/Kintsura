# Did the display receive successive Greenhouse frames?

The [native benchmark](GREENHOUSE_NATIVE.md) measures production through GPU completion. To check delivery separately, use `--frame-tag` and an independent recorder synchronized to the target output. The reader compares the captured IDs with the benchmark's measured frame range. **Physical presentation stays unverified in all automatic reports.** Only the operator can establish what was sampled and whether the recorder preserved every refresh.

## Collect one run

1. Use a fixed refresh mode and confirm its exact frequency independently. Record one progressive sample per refresh, including the transitions into and out of the measured interval. Keep original hardware timestamps and check the recorder's own drop and repeat counters. Disable interpolation, variable refresh, blending, automatic rate conversion and scaling. A signal tap measures the signal at that tap. A claim about the panel needs evidence from the panel itself.
2. Keep the whole 1280 × 800 client area visible at a known position. Capture just that rectangle or losslessly crop the recording to it without changing timestamps. Both strips must be aligned. Exclude window chrome, black bars and cursor overlays. The reader does not rectify perspective, follow a moving window or align unsynchronized camera exposures.
3. Start the independent recorder before launching this **visible** command. Use a fresh run number from 1 through 65535 and save the JSON and CSV only from a successful run. Keep recording until the end marker appears. The command requests vertical synchronization. Check that the system actually honors it.

```sh
D=out/presentation/run-31247
mkdir -p "$D"
KINTSURA_REQUIRE_GL=1 out/greenhouse-native/greenhouse --bench input \
    --display --controls 100 --warmup 1800 --frames 7200 --frame-tag 31247 \
    --csv "$D/production.csv" > "$D/run.json"
```

The two strips share the game and UI framebuffer. Drawing them adds work inside the measured interval. Keep the usual untagged production measurements separate. The extra end marker is submitted after the measured frames and held for 200 ms. Avoid `--capture` here because screenshot readback delays the final swap.

## Read the recording offline

Build [the native test tools](NATIVE_TESTS.md) and use `ffmpeg` and `ffprobe` supporting `-fps_mode passthrough`. The reader opens local files only. Use the actual refresh rate for `--hz`. For a fractional 59.94 Hz mode, use `60000/1001` instead of `60`. Even perfect delivery at that rate falls below 60 frames per second. SDL's rounded nominal rate cannot distinguish these modes.

```sh
kintsura capture "$D/run.json" "$D/capture.mkv" \
    --hz 60 --trace "$D/samples.csv" > "$D/sequence.json"
```

Alternatively supply a directory of contiguous lossless PNGs named `00000000.png`, `00000001.png` and so on. Supply one original capture timestamp in milliseconds per line in sample order. Generating timestamps from a nominal frame rate can hide recorder losses.

```sh
kintsura capture "$D/run.json" "$D/png" \
    --times-ms "$D/timestamps.txt" --hz 60000/1001 --trace "$D/png-samples.csv"
```

The trace includes the final warmup and first end samples when available. Join its `frame` column to `production.csv` by the zero-based measured frame ID. Capture and process clocks can have different origins. The tool cannot measure absolute display latency.

| Result | Interpretation |
| --- | --- |
| `complete` (exit 0) | Both markers enclose every expected ID exactly once in order. Sample timing fits the declared rate within the tolerances below. This describes only the supplied sequence. |
| `unbounded` (exit 1) | IDs and cadence look complete but at least one boundary marker is absent. |
| `anomalies` or `inconclusive` (exit 1) | Inspect the trace. Missing IDs are absent from matching pairs. A recorder loss, poor alignment or bad decode can look like a missed display update. |
| Input error (exit 2) | Check the recording dimensions, timestamp stream, run JSON, tool installation and filename. The trace path must be new. |

- A duplicate is any previously seen ID. `longest_repeat_after_first` counts extra consecutive observations. A backwards ID falls below the highest accepted ID. Missing IDs include absent leading and trailing frames.
- A torn candidate has different valid IDs at the top and bottom. Rolling shutter and mixed recorder samples can produce the same signature. Matching strips cannot exclude a tear elsewhere. Unreadable strips, wrong runs and out-of-range IDs never supply a frame match.
- A sample interval above 1.5 periods or below half a period is flagged. The sample clock must also stay within half a period of its expected phase throughout the window. A short trace may fit both 59.94 and 60 Hz. `mean_sample_hz` measures the recording clock.
- An ID is late or early when its timestamp differs by more than half a period from its position in an ideal one-ID-per-refresh sequence starting one period after the last warmup sample. Without that marker the first sample anchors ID zero. One repeat can shift many subsequent IDs. Delay counts describe affected samples, not separate stalls.

A desktop recording, internal screenshot, unsynchronized camera or retimed video cannot settle physical delivery. Preserve the raw recording, display mode, synchronization method, recorder diagnostics, build manifest and matching run files for review.

## Check the implementation without a display capture

```sh
kintsura test native capture --binary out/greenhouse-native/greenhouse
kintsura test native capture --binary out/greenhouse-native/greenhouse --software
```

The first test runs hidden OpenGL. The second uses SDL dummy. Each captures the last framebuffer of four short benchmark prefixes, compares state and pixels outside the strips against an untagged run, and exercises PNG and lossless FFV1 decoding. Timestamps, boundary fixtures and deliberate faults are synthetic. Neither test samples a physical display.

The 512 × 16 strips start at x = 384 and y = 8 and 776. Each bit uses two vertically adjacent 8 × 8 cells with complementary brightness. White above black encodes one. The reader samples the central 4 × 4 pixels per cell. From left to right the bits encode an 8-bit side marker (`a6` top, `59` bottom), 16-bit run number, 24-bit frame ID and CRC-16 over the preceding six bytes (polynomial `1021`, initial value `ffff`, most significant bit first). Warmup uses ID `ffffff` and the end marker uses `fffffe`. Checksums help detect accidental errors. They cannot authenticate footage or prevent a reused run number from matching.
