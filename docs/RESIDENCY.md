# Long pages, hidden panels and pause

Open **Display settings → Where resources go** in a site. The counters are also available through `window.kintsura.stats()`. A site can provide a custom settings panel. Its saved priority and cache limit have the same effect as the built-in choices.

## What stays alive

- Each ID owns its seed, material, time, marks and event target. A new offscreen button starts without numerical buffers. Displaying it, giving it a saved mark or explicitly accessing its writable state materializes the needed storage.
- When a visible surface needs an occupied slot, an offscreen owner can lend it both integration buffers. Kintsura saves that owner's current values exactly. A bit map marks each nonzero binary64 value, including negative zero. A dense row uses a plain array when that is smaller. A zero row needs no saved payload. The second integration buffer holds scratch data and can be rebuilt.
- Scrolling restores the saved grid before the first active step or redraw. The control never inherits another user's pigment or time. Never retain a raw `record.read` view across a step, reflow or module replacement. Read `sim.snapshot(id)` for an independent copy.
- By default offscreen time freezes. Set `f.keep_time = 1` for an autonomous clock. Those controls require a working slot even offscreen. A whole hidden tab stops both motion and display. A pause keeps the image visible. A hidden layer can lend its canvas and shader program to a later section when four contexts exist. Simultaneously visible layers each need a canvas. Group neighboring controls under a shared `ui.layer` for the lowest overhead.
- Oversized layers draw into a window around the complete visible controls, rounded out to whole device pixels. This keeps all strands and CSS hit areas. It does not shrink a single oversized control. Each control still needs to fit its device's graphics limits. A screenshot of the entire document can include offscreen controls in their HTML fallback state. Scroll each section into view for visual testing.
- `keepCacheMs` and `maxHiddenBytes` limit disposable hidden rendering data. The player can lower the byte limit. An idle pause wakes only for interaction, an explicit invalidation, a layout event or another active layer. `kintsura.trim()` drops hidden caches and the working textures of a visible paused layer. The paused image remains. `kintsura.destroy()` removes the listeners, controls and canvases. Release application references to let the browser collect the remaining objects.

## Read the measurements

One Kintsura instance keeps at most four directly attached WebGL contexts. If more sections need to appear together, they share one additional renderer. Each section displays its own full-resolution pixels. A changing section can borrow the renderer without advancing or erasing a paused neighbor. A collection of buttons under a single `ui.layer` still has the lowest drawing overhead.

`residency.contexts` counts distinct contexts. `residency.sharedPlanes` counts the sections using the extra renderer. `residency.sharedBytes` is the cost of their display copies, already included in `memory.color`. `sharedCopies` counts those copies since startup. The state texture, staging memory and photo cache of a shared renderer each contribute once to their respective totals. Control identity, clocks, motion, pigment and input remain separate.

For eight or more changing sections with one directly painted control each, the [shared renderer](../web/living/sections.mjs) can finish the GL work before copying to the DOM. Each section draws at its original local origin with the same multisample count. Moving a vertex to a different viewport can change which side of a blade edge a sample hits. Kintsura moves the already resolved colors. A group can mix dimensions when the largest tile would consume at most twice the combined active area across the group. If a single banner would exceed this limit, the renderer tries the largest group of similar dimensions and draws the outliers separately. The temporary texture limit is 2,097,152 pixels. Reference lock, small groups, unsupported devices and excess sizes use sequential draws.

Use `ui.action("pause", "Pause motion")` in Sylor or `kintsura.pauseMotion(true)` in a web host to freeze drawing and strokes while keeping navigation and ordinary control activation. Use `kintsura.pause(true)` to also suspend the game's controls. Pass `false` to resume either mode. The [section tests](../tests/site_sections.mjs) compare the pixels before and after pause, including groups with different sizes, fractional positions and one large banner.

`sectionBatches` counts combined submissions. `residency.sectionBytes` includes the temporary texture array and multisample buffer. Where the browser supports a named canvas, a large animated group at 1:1 can share that image as a CSS background. `sectionImages` counts updates and `residency.imageBytes` measures the shared image. Both byte counts are subsets of `memory.color`. Pause preserves the visible picture in individual canvases. A callback between simulation steps leaves the last image alone.

Buttons in a plain grid share one material canvas. An opaque wrapper, gradient, inset shadow or transformed card can cover that canvas in the browser's stacking order. Kintsura detects those ancestors at layout time and draws the affected rectangle inside the button, beneath its real text. That rectangle updates when redrawn. It releases its backing store as soon as it goes offscreen. No extra WebGL context or simulation is created.

`residency.tileBytes` counts this subset of `memory.color` and `tileCopies` counts the extra copies since startup. Intersecting controls also use local tiles so DOM order and CSS stacking apply on a sparse repaint. Keep wrappers transparent to avoid unnecessary copies. Changes to a wrapper's class or inline style are observed. Call `kintsura.reflow()` after changing CSS rules dynamically. Rotated, skewed or perspective-transformed hit regions are outside the current axis-aligned layout model.

`memory.physics` counts the WebAssembly memory buffer and the payloads of the saved rows. WebAssembly grows in 64 KiB pages and retains its high-water allocation. Removing rows reuses this space. For the scalar path the counter includes its currently resident arrays. `residency.workingBytes` plus `residency.savedBytes` equals the physics total. `resident` counts assigned slots, `highWater` counts slots reached, `archived` counts stored grids and `empty` counts the remainder. `bytesSaved` compares the stored grids with a single unpacked buffer per stored ID.

`memory.atlas` counts state textures. `memory.staging` counts typed upload arrays, draw entries and index payload. `memory.color` counts a single four-byte color buffer per backing image. `hiddenCache` is a disposable subset of these figures. The counters exclude DOM, JS object overhead, driver copies, compositor surfaces and program code. They cannot predict process memory or video memory on their own. The old-hardware runner also records peak process memory.

## Choose smaller transfers

Select **Display settings → Priority → Smaller transfers**, or set `"priority": "transfer"` as your project default. In the split layout Kintsura compares root and tip pigment, wetness and material memory at the binary32 precision of the GPU. A regular coating update sends the rectangle enclosing the changed texels. This includes zeros from erasing marks or reusing a slot. A draw with no coating changes sends only the dirty position tiles and draw data.

A full strip of moving grass or velvet can send many rectangles in one texture update. When root pigment and material memory are zero and every nonempty cell changed, tip pigment and wetness describe the whole coating. Kintsura appends those pairs to the position upload. Each eligible control keeps its own rectangle and sampling coordinates. Other controls can use ordinary coating tiles in the same draw. A packet can include unchanged neighbours and row padding when the total still fits the original cropped byte budget. A single edit inside a packed rectangle can update one pair. Switching back to regular tiles can require a larger rectangle to repair older values.

This path needs WebGL 2, a 32-column grid of at most 16 rows, at most 49,152 cells per layer, and one contiguous strip. It starts with at least 16 eligible untagged fibre patches. An optional shader links on first use and stays available across priority changes. If linking fails, the renderer continues with ordinary uploads. The default speed and smooth priorities, reference lock and pinned interleaved packing keep the original shader. Interleaved and reference draws use whole rows. Switching layouts may rebuild the textures.

In [Meadow readbacks](../tools/experiments/coating/README.md) on Apple M5, Chromium 151 and WebKit 26.5 each drew 100 independently painted controls for 120 consecutive ticks. The pair stream sent **358,656 bytes in one texture update and one draw** per tick, including the instance buffer in the byte count. The same inputs required 403,632 bytes and 101 texture updates with ordinary cropping, or 928,000 bytes and two updates with whole split tiles. The pair path retained 76,800 extra texture bytes and 79,000 extra staging bytes. First use has a shader setup cost. CPU and GPU timings vary by device and workload.

`coatingPatches` counts changed owner rectangles, including those sent together. `coatingBytesSaved` compares actual coating bytes with whole tiles for those owners. `uploads` counts texture updates. `uploadBytes` also includes instance and index data. These are host submissions. Driver copies and display timing require separate measurements.

The [transfer test](../tests/site_transfers.mjs) matched 78 image pairs and 192,207,228 RGBA bytes per browser across Meadow and Atelier in Chromium and WebKit. Meadow accounted for 51 pairs and 165,768,828 bytes. The 25 finishes in Atelier accounted for 27 pairs and 26,438,400 bytes. The test covers multiple strips, single-strip packing, 1× and 1.25× scaling, single-texel edits, clearing to zero, idle slots, resizing, tagged owners, texture eviction, priority changes, reference switching and optional shader failure.

Use a Kintsura checkout with the [Sylor CLI on PATH](AUTHORING.md#set-up-the-cli), Node.js and Playwright. From the checkout root, build the two sites and serve the profiled Meadow build.

```sh
kintsura build demo/atelier -o out/atelier-site --standalone out/Atelier.html
kintsura build demo/meadow --profile -o out/meadow-site
kintsura serve --dist out/meadow-site --port 8319
```

In another terminal at the checkout root, run the comparison and two timing passes. Stop the server with Ctrl-C when finished.

```sh
node tests/site_transfers.mjs http://127.0.0.1:8319/ out/Atelier.html
KINTSURA_PRIORITY=transfer BROWSER_OUT=out/less DURATION=10000 node tests/site_bench.mjs
KINTSURA_PRIORITY=speed BROWSER_OUT=out/speed DURATION=10000 node tests/site_bench.mjs
```

## Reproduce

Run these checks from the checkout root with the same tools. Use `PLAYWRIGHT_MODULE` for a Playwright package outside Node's search path. Set `BROWSER_PATH` for each engine if needed.

```sh
kintsura build demo/starter -o out/starter-site --standalone out/Start.html
kintsura build demo/greenhouse -o out/greenhouse-site
node tests/living_residency.mjs out/greenhouse-site/app.wasm
node tests/site_window.mjs out/Start.html
WEBKIT=1 node tests/site_window.mjs out/Start.html
kintsura build demo/meadow -o out/meadow-site --standalone out/Meadow.html
node tests/site_stacking.mjs out/Start.html out/Meadow.html
WEBKIT=1 node tests/site_stacking.mjs out/Start.html out/Meadow.html
```

Use a local Playwright installation and set `BROWSER_PATH` separately for each engine when needed. In the December 30 run on Apple M5, Chromium 151 and WebKit 26.5 both used seven slots for a 95,990 CSS pixel page of 1,000 buttons. The 2× canvas occupied 840 × 1,324 pixels. Physics used 393,216 bytes before painting, then 14,128 additional bytes to preserve one displaced and painted surface after scrolling. The same ID returned to exactly the same pixels and state. No further draws occurred in the paused interval. A second page reused four contexts across 40 sections.

In a separate Node 26 replay, groups of eight took turns moving across all 1,000 controls. One third received individual strokes. The forward pass stored 12,690,016 bytes of cold state in place of 23,666,688 bytes of full snapshots. After the reverse pass with wind reversed, 13,150,736 bytes of physics storage sufficed. Keeping all 1,000 working buffers resident took 49,348,608 bytes. Every lane of every control matched the permanently resident simulation after both passes. This is a memory and correctness check. It does not time 1,000 simultaneously visible controls.
