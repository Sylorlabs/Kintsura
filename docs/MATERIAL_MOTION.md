# Material motion review

Run from the repository root with an Archimedes compiler that supports the
site build, Node, Playwright and a browser with hardware WebGL 2. The test
builds [its own Sylor page](../tests/fixtures/motion/site.syl) on each run.

```sh
export ARCHIMEDES="$PWD/out/toolchain-fast/archimedes"
export PLAYWRIGHT_MODULE="$PWD/out/kintsura-dev/node_modules/playwright"
node tests/site_material_motion.mjs
WEBKIT=1 node tests/site_material_motion.mjs
```

Set `BROWSER_PATH` separately for each command if the browser executable is
outside Playwright's default location. Set `MOTION_MOVIE=1` to save all 145
frames and encode a silent 60 fps MP4 with FFmpeg and libx264. The encoded
movie is for review only. Every numerical image check uses raw RGBA bytes.

## Reading the captures

Open `out/motion/chromium/compare.png` or `out/motion/webkit/compare.png`
for labeled crops from the 2× framebuffer. Each `detail-*.png` is a fresh
4× draw of the entire layer. The captures show the material canvas without
DOM labels. The standalone `site.html` in the same folder accepts live
strokes. `motion.json` records the renderer string, per-tick measurements,
image matches and byte counts. The test rejects Canvas 2D and known software
renderer names. A masked driver string may limit hardware identification.

The replay resets the three controls, pauses the browser clock and advances
the compiled Sylor simulation at 60 Hz. It supplies swept brush segments
directly, with pressure 0.85 and no wind. All recipes keep their own brush
radius and damping.

* Follow the three central lava seams from rest to tick 36, as the brush
  moves right. The brush then travels back to the left through tick 72.
  At tick 84 the crust is still displaced left. Look for local heating,
  recognisable dark grains on both sides and a continuous moving edge.
  Reject a light that slides over fixed stone, obliterated texture or flashes.
* Watch the same downward pull through honey and water from ticks 1–36.
  Water should rebound while the honey still carries a furrow and displaced
  bubbles. Compare the remaining disturbance at ticks 84 and 144. Wild honey
  is the library's viscous example. This is a surface stroke, with no free
  pouring jet or measured molasses viscosity.

## Regression checks

Each browser compares the reference and split texture paths byte for byte
on the same state at every tick at 2×. Seven checkpoints add 1×, 1.25×
and 4×. Two extra pairs suppress only the lava heat field, check that the
image changes, then restore and verify the original pixels. This makes
168 paired frames per browser. Neither draw may change the simulation array.

The tracker searches the rendered image around three fixed points at
(125, 75), (153, 77) and (175, 76) in local CSS pixels. It correlates capped
red intensity for the seams and independently matches blue texture where
red is at most 86 in both images. At ticks 36 and 84, each match must move
more than two CSS pixels in the appropriate direction and stay within two
pixels of its partner. Minimum correlations are 0.6 for seams and 0.7 for
rock. These points belong to the fixture's seed and size.

Outside the swept region every lava byte must stay fixed. Inside, a red
excursion larger than 48 levels that immediately reverses by more than
48 levels must affect less than 0.4% of the region per frame. This test
catches large flashes. Small or persistent artifacts still need review.
For liquids, the test checks center displacement and recovery as well as
the mean absolute RGB change in a central strip. At tick 84 honey must
retain more than three times the visible change of water.
