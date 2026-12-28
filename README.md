# Kintsura

Kintsura uses [Sylor](https://github.com/Sylorlabs/Sylor) source files (`.syl`) and a `sylor.mod` project manifest. The six baked Kintsura material tables use `.kint`. Their binary format is unchanged.

For native builds on Linux x86-64, first run `./bootstrap.sh` in the Sylor checkout’s `zag-poc` directory. Clone the repositories side by side as `Sylor/` and `kintsura/` for the default compiler and `std` paths. Set `ZNC` to the absolute path of the resulting `znc` binary if you keep the compiler elsewhere. The older bootstrap seed predates the new filenames. Browser exports use the checked-in tables and need no compiler.

## Where to start

- [Web materials and widgets](docs/WEB_MATERIALS.md) · Export all nine interactive scenes, wet paint and instruments with `python3 tools/export_web.py path/to/models out/kit`. Import `mountMaterial` from `kit/materials.mjs`.
- [Many effects at once](docs/EFFECTS.md) · Share one fur skin across 1,000 controls and redraw a single press. For moving game effects, start with the [ES 3 instancing demo](demo/batch.syl) and [shader contract](docs/batch.md).
- [Browser 3D](docs/WEB_SURFACE.md) · Export an interactive, rotatable skull, brain and cutaway with the same shaders and full geometry as the native viewer. Use this for websites. Run `python3 tools/export_surface.py path/to/models out/study` to get a standalone page and an embeddable module.
- [Native 3D](docs/GPU.md) · Load a mesh once, choose a material, rotate and deform it, and test frame times. [Live demo](demo/live_gpu.syl) · [Surface shaders](docs/SURFACE.md).
- [Fur buttons](docs/FUR.md) · The [tiny demo](demo/fur_button.syl) draws a button with `fur.button`. Change the style or advance a press with elapsed seconds. The caller handles input.
- [3D mesh viewer](docs/MESH.md) · Use `study.save` for a framed cutaway or control projection, lighting and clipping with `mesh`. [Rendering example](demo/mesh.syl).
- [Wet paint](zk/wet.syl) · Mix carried pigment, wetness and paint height. [Brush tests](tests/wet.syl).
- [Moving lava](zk/magma.syl) · Transport the crust and molten material together. [Transport tests](tests/magma.syl).

## Interactive materials

**For an interactive UI**, copy [demo/matter_live.syl](demo/matter_live.syl) to a new file under `demo/`. Edit the three recipes passed to `viewer.show`. Kintsura handles the fields, gestures and cleanup. For example, import `@import("../core/math.syl") as m` and replace the body of main with

```syl
    let mint: matter.Recipe = matter.enamel();
    mint.surface.base = m.v3(0.10, 0.84, 0.51);
    mint.motion.viscosity = 1.8;
    return viewer.show(mint, matter.gel(), matter.molasses());
```

Use `demo/build_matter_live.sh --test demo/your_file.syl` to exercise SDL gestures and pixel readback headlessly. Use `--run` instead to open the window. The test expects three visibly distinct finishes. See [the viewer guide](docs/MATTER_LIVE.md).

**For a headless simulation**, start from this program and edit the recipe inside `scene`. Keep `matter.run` in main so early returns are safe. Choose a new filename for each experiment.

```sh
tools/materials.py gel --live > demo/my_finish.syl
mkdir -p out
"${ZNC:-../Sylor/zag-poc/znc}" demo/my_finish.syl --no-zagd --analyze-strict -o out/my_finish
out/my_finish
```

Run `demo/build_matter_live.sh --run` for the [interactive SDL demo](docs/MATTER_LIVE.md). Use `--test` for the headless gesture and pixel checks.

See [the material guide](docs/MATTER.md) for a persistent surface with independent optics and motion. Run `tools/materials.py --live` for choices and `tools/materials.py gel --live` for an editable program. Use `tools/run_matter.sh` to render three finishes. Use [knobs and faders](docs/w7/CONTROLS.md) to change their parameters.

## Material prototypes

Start with `tools/materials.py` to list presets, `tools/materials.py --json`
to inspect the catalog programmatically, or `tools/materials.py sea_glass --example`
for an editable Sylor function with imports relative to `demo/`.

To connect a knob to a material, start with [the working viscosity example](demo/pour_control.syl).
It drives a knob through a press, drag and release, then checks the surface
at two different settling times. Run `tools/materials.py pour --example --advanced`
to customize the radius, height and viscosity.


Run `./tests/run_materials.sh` with Python 3, Node.js and a sibling Sylor checkout,
or set `ZNC` to your compiler path. This builds the headless fixtures,
compares stacked glass against full redraws, compiles the catalog examples
and checks that three deliberately broken renderers fail the optical tests.

- [Presets and custom surfaces](docs/w7/PRESETS.md)
- [Interactive sand, grass and syrup](docs/terrain.md)
- [Knobs and faders](docs/w7/CONTROLS.md)
- [Interactive thermal drive and native tests](docs/w7/MATERIAL.md)
- [Talkback scenarios by ID](docs/w7/TALKBACK_MATERIAL.md)
- [Transparent layers](docs/w7/MATERIAL_STACK.md) and [overlapping glass](docs/w7/GLASS_STACK.md)
