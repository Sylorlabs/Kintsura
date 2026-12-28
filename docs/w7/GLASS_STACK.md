# CPU benchmark for overlapping refractive glass

Run the benchmark from the Kintsura root with a sibling Sylor checkout.

```sh
mkdir -p out
../Sylor/zag-poc/znc demo/glass_stack.syl --no-zagd -o out/glass_stack
out/glass_stack
```

The program prints elapsed milliseconds **summed** over the stated frame
counts. It exits with an error if any RGB channel in the linear HDR output
differs from a full redraw. The comparison includes two initial warm-up
frames at each depth, both chart updates, and the frames after each update.

## Workload

A 320 × 160 dashboard holds a luminous moving trace under 0, 3 or 7
overlapping clear panels (148 × 80 each) and one moving 112 × 56 regular
glass panel. Every panel calls `glass.paint_shadowed` in back-to-front order.
Each refracts a snapshot of the preceding composite. Both paths start with
the same prepared chart. The full path copies it and draws every panel.

The cached path keeps one image of the chart and all fixed panels in
linear RGB64F (320 × 160 × 3 × 8 = 1,228,800 bytes). Hits restore the
entire image and draw the moving panel. Changes to the chart on measured
frames 4 and 8 trigger a complete rebuild, including a copy into the cache
before drawing the moving panel. Depth is constant within a run. An app
must also invalidate the cache when any lower panel, order, scale, geometry
or lighting changes.

The monotonic clock measures CPU compositing, including copies, shadows,
snapshots, blur and shading. Allocation, chart generation, validation,
tone mapping and display are outside the timing interval. This demo runs
independently of the live widget painter.

## Results

Mean milliseconds per frame across two runs on a Linux x86-64 host
reporting Intel Xeon Platinum 8573C. Each depth has 24 timed full redraws,
20 cache hits and 4 rebuilds. The mixed column includes hits and rebuilds
at the measured frequency. All 84 frame comparisons passed.

| Layers | Full redraw | Cache hit | Rebuild | Mixed |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 103.8 | 111.2 | 96.5 | 108.8 |
| 4 | 514.2 | 91.8 | 526.5 | 164.3 |
| 8 | 1130.6 | 95.7 | 1095.3 | 262.3 |

At eight layers caching cut average compositing time by a factor of 11.8
on hits and 4.3 across the mixed workload. A single layer has no underlying
glass to reuse. Skip the cache in that case. Timing varied between runs
(eight-layer hits averaged 108.4 and 83.0 ms), so small differences
between similarly expensive paths are inconclusive. Even the cached CPU
path exceeded a 16.7 ms frame budget at this size.
