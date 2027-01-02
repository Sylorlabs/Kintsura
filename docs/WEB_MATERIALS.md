# Web materials

Run `kintsura legacy export-web path/to/models path/to/empty/kit` from the toolkit root. The first argument is the directory with cranium.bin, cortex.bin, hind.bin, cast.bin, base.bin, left.bin, right.bin and credits.txt. Publish the entire output directory unchanged. Serve over HTTP with JavaScript MIME for .mjs. Link kit/credits.txt for mesh attribution. The prebuilt CLI uses the checked-in material assets. See [the developer commands](LEGACY_TOOLS.md) to rebake them.

```js
import {materials, mountMaterial, mountPaint, mountControls} from './kit/materials.mjs';

const host = document.querySelector('#sample');
const scene = mountMaterial(host, 'glass');
await scene.ready;
```

- Each entry in `materials` has `id`, `label`, `hint` and a resolved `thumbnail` URL. IDs are glass, water, lava, fur, clay, sand, turf, molasses and head.
- Call `mountMaterial(host, id)` again to replace a scene and release the previous one. Use a persistent host. Calls return a handle immediately with `reset()`, `destroy()` and `ready`. Await ready to catch loading errors or access the specific renderer API. An interrupted mount resolves to undefined.
- The viewer fills the available width and includes its own interaction controls. CSS properties on the host include --zk-height for the stage only, --zk-radius, --zk-accent and --zk-touch-width. Allow space below the stage for wrapping controls. Options include `{reset:false}` to omit the main toolbar reset, `{controls:false}` for a bare surface or `{sticky:false}` for springy fur and clay.
- `mountPaint(element)` and `mountControls(element)` each return a separate widget with reset and destroy. See [widget details](WEB_WIDGETS.md) for paint, tactile controls and standalone touch buttons.
- For a custom 3D interaction use [mountStudy](WEB_SURFACE.md). Requires WebGL 2. The head test counts submitted animation frames during an orbit at the displayed backing-buffer resolution. It does not measure GPU completion.
- The six pour finishes and the flow solver come from native Sylor. Add `--bake` to update the checked-in files using ZNC and Node. The anatomy shader pair is embedded from render/ on each export. Other web effects use dedicated Canvas or WebGL implementations. These are interactive visual studies, not medical or engineering models.

## Verification

Use Node 24 with @napi-rs/canvas for `node --test tests/materials/*.cjs` and `node tests/web_widgets.mjs`. Run `node tests/web_export.mjs path/to/models` for the full static package and `node tests/web_surface.mjs path/to/models` for shader and geometry checks. For browser integration, export to an empty folder named kit next to a copy of tests/web_gallery.html and serve that parent directory as static files. The page exercises the mounts and teardown. It should end with PASS teardown and no FAIL lines.
