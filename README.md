# Zagkit

## Material prototypes

Start with `tools/materials.py` to list presets, `tools/materials.py --json`
to inspect the catalog programmatically, or `tools/materials.py sea_glass --example`
for an editable Zag function with imports relative to `demo/`.

Run `./tests/run_materials.sh` with Python 3 and a sibling Zag checkout,
or set `ZNC` to your compiler path. This builds the headless fixtures,
compares stacked glass against full redraws, compiles the catalog examples
and checks that three deliberately broken renderers fail the optical tests.

- [Presets and custom surfaces](docs/w7/PRESETS.md)
- [Interactive thermal drive and native tests](docs/w7/MATERIAL.md)
- [Talkback scenarios by ID](docs/w7/TALKBACK_MATERIAL.md)
- [Transparent layers](docs/w7/MATERIAL_STACK.md) and [overlapping glass](docs/w7/GLASS_STACK.md)
