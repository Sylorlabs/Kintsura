# CPU scan conversion for a full stand of grass

This is a test renderer for the moving game at 1280 × 800 with 100 integer-positioned 112 × 56 grass buttons. It changes how Kintsura fills the grass pixels. All controls keep their own motion, contact history, coating and clock.

The [rasterizer](span.inc) stores the soil and 564 root descriptors for each button. At every step it reads four neighbors per root, computes seven deformed vertices, walks the five triangle interiors in order and shades covered pixels. Each worker writes a separate rectangle. GL receives a single 1120 × 560 RGBA8 image and draws it over the game. The main static host arrays on the test Mac took 10,485,376 bytes and the color atlas took 2,508,800 bytes. GL still draws the surrounding scene, composites the result and presents it.

The experiment requires the indexed AOT renderer and the fixed workload. A reference run bypasses the span path. Other layouts, recipes and sizes stay on the existing renderer. Verify that the candidate log contains `Using five-triangle CPU rasterizer`.

## Historical comparison

The [original harness](../README.md) compared two processes in lockstep. Indexed GL and CPU spans produced reference and candidate frames. Comparisons between two span builds required exact RGBA bytes in addition to matching state and workload. Separate [rotated trials](../fast_spans/README.md) avoided timing the readback.

## Observed difference

On the M5 all 720 ticks agreed on game state, interactions, completed steps and surface fingerprints. The streams differed on 42,207,139 of 737,280,000 pixels. Peak absolute channel error was 243. A shared state fingerprint cannot detect a different blade covering a pixel. [Precision](../precision/README.md) and [coverage matching](../coverage_match/README.md) investigate the cause. The [decision record](../../../docs/CPU_SPANS.md) separates the renderers and hardware.
