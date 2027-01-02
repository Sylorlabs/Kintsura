# Use the study in a browser

Run these commands from Kintsura with the supplied study folder. Choose a new or empty output directory. See [developer setup](LEGACY_TOOLS.md) for the Sylor CLI.

```sh
kintsura legacy export-surface ../luna-input out/study
kintsura serve --dist out/study --port 8000
```

Visit [127.0.0.1:8000](http://127.0.0.1:8000/). Drag to rotate or focus the canvas and press the arrow keys. Choose **Cutaway** for a sliding reveal or **Open skull** for hinged caps. The page requires HTTP(S), a JavaScript MIME type for `.mjs`, and WebGL 2 with depth.

## Embed

Copy the exported folder to `study/` next to your page. Give the canvas both CSS dimensions. Keep the credits and license available with the assets.

```html
<canvas id="head" style="width:100%;height:60vh" aria-label="Drag to rotate the skull"></canvas>
<a href="./study/credits.txt">Study credits and licenses</a>
<script type="module">
  import {mountStudy} from './study/surface.mjs';
  const view = await mountStudy(document.querySelector('#head'), {
    layer: 'skull', layers: ['skull', 'brain', 'cutaway']
  });
  // Call from a control: view.set({layer:'cutaway', cut:0.45});
  // Call when removing the component: view.destroy();
</script>
```

The [module](../web/surface.mjs) loads each selected mesh once, validates the [packed format](MESH.md#study-mesh-bytes) and passes the original vertex and index blocks to the GPU. The [exporter](../tools/sylor/legacy_export.syl) inlines both [surface shaders](SURFACE.md) verbatim. Regenerate the export after shader changes. For direct use inside the repo, import `web/surface.mjs` and pass `assets: './models/'` relative to the page. Serve `render/` alongside `web/`.

| Layer | Required full-detail files |
| --- | --- |
| skull | cranium.bin |
| brain | cortex.bin, hind.bin |
| cast | cast.bin |
| open | base.bin, left.bin, right.bin, cortex.bin, hind.bin |
| cutaway | cranium.bin, cortex.bin, hind.bin |

## Control and cost

- The exporter expects all seven files and `credits.txt`. By default the viewer preloads all layers. Pass `layers:['skull']` for a single file at runtime. It starts on the first enabled layer unless you specify `layer`.
- Use `view.set({yaw:0.4, pitch:0.2, zoom:1})` for absolute angles in radians or `view.rotate(0.1,0)` for increments. Use `drag:false` at mount to own pointer input. Set `opening` or `cut` from 0 to 1. Optional `wave` and `poke` arrays follow the [uniform table](SURFACE.md#per-draw-uniforms).
- Reuse one dedicated canvas as effects or layers change. Calls to `set` within one frame coalesce. The viewer skips hidden or offscreen frames and has no idle loop. It caps pixel ratio at `maxDpr` (default 2) and the backing store at about 4 megapixels. Reduce `maxDpr` for slower devices. Every draw uses the entire original index stream.
- A shared depth buffer is cleared once for each frame. Cutaway intervals meet on a single pixel boundary. Cross-device antialiasing and GPU precision can vary.
- The viewer retains packed bytes for context restoration. Pass an AbortSignal via `signal` to cancel loading or dispose on abort. Catch mount errors and supply `onError` for restoration failures. Call `view.destroy()` before removing a canvas to release listeners, observers and GPU objects.

Run `node tests/web_surface.mjs ../luna-input` with Node 20+ to check export identity, validation and recorded WebGL calls. For a visual check, rotate through a side and rear view, then drag the cut across the whole canvas. Check that the nearest bone covers the far side, both endpoints show complete layers, and switching back to Skull leaves no stale cut.
