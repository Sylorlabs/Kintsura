# Put a photograph behind a living control

[Undercurrent](../demo/undercurrent/site.syl) puts river stones under moving water and ferns behind a fogged pane. Run these commands from the toolkit directory to edit a copy.

```sh
KIT="$PWD/out/sylor-bin/kintsura"
"$KIT" new ../stream --example undercurrent
cd ../stream
"$KIT" inspect .
```

Pick **Stir the stream** in the inspector. Set **Lens depth** to zero, then to 64.5. Replay one stroke. At zero separation you can still see the light change. At a larger separation the same tilt moves the apparent position of the stones farther. Review the source patch before saving it. With the inspector stopped, use `"$KIT" build . --standalone out/Stream.html` to make a single offline file or serve `out/site` as a static website.

## Write the recipe

Import `vendor/kintsura/zk/site.syl` as `ui`. Copy a photograph into your project's `assets` folder. In a project made with `new`, this recipe can replace the starter's `swatch`.

```syl
pub fn swatch() ui.Finish {
    let f: ui.Finish = ui.lens(ui.water(), "assets/riverbed.png", 42.0);
    f.wind = 0.41;
    f.radius = 0.21;
    f.recovery = 0.60;
    return f;
}
```

The path is relative to the project. Use letters A–Z or a–z, digits, dash or underscore. Dots are allowed after the first character of a name. Use a lowercase `.png` extension. Subfolders inside `assets/` are fine. Use an ordinary non-interlaced 8-bit RGB or RGBA PNG, up to 4096 pixels on each side and 72 MiB compressed. The device also needs to support its dimensions. For predictable color use sRGB. Use a single still frame, with alpha in the fourth channel if needed. Transparent parts reveal the material's own background. The view fills the control, cropping from the center without stretching. A phone may crop the same picture differently from a wide desktop button.

Each `ui.lens(cover, path, depth)` takes one surface. Depth is the separation in layout pixels from 0 through 96. Set `f.depth` to override it later. Keep this control's ID the same when tweaking the recipe. The photograph does not receive events or create another physics owner.

| Cover | What to try |
| --- | --- |
| `ui.water()`, kind 4 | Drag and reverse direction. Ripples bend the view and concentrate light on the bed. |
| `ui.frost()`, kind 1 | Clear crystals with a finger. Measure the clearing or use it to unlock an action. |
| `ui.surface(9, "#C57920", "#F2AF36")` | Stir a viscous amber film. A thicker fold absorbs more light. |
| `ui.surface(11, "#A0BEC6", "#1B484E")` | Sweep across condensation. Highlights and the blur disappear where you wipe. |

Use `ui.coat`, [custom physics](CUSTOM_INSPECTOR.md), `ui.tagged` and [Sylor lighting](OPTICS.md) as usual. For a fixed **material** underneath the cover, choose [`ui.reveal`](AUTHORING.md#combine-surfaces) instead. Stacking two backings on the same surface is rejected. Runtime `kit.configure(id,{photo,depth})` accepts only paths already declared when the page was built.

## Where the resources go

In the browser, **Display settings → Where resources go** reports live texture storage including mipmaps, pending loads, cumulative upload bytes and failures. `kit.stats().memory.photos` is the retained RGBA8 texture payload. `photoUploadBytes` counts level zero data submitted for all photo uploads and is included in `uploadBytes`. The driver generates the additional levels. Browser file caches, decoded images in flight, driver bookkeeping and private copies are outside these counters.

The website requests an image the first time a visible control needs it. A layer shares one texture per path across its independent controls. Different WebGL contexts have separate texture storage. A temporarily hidden layer can retain it subject to the hidden-cache budget and timeout. A partial scroll evicts photographs no longer used by any visible control in the layer. A pause keeps the last frame. Call `kit.trim()` to discard its textures while retaining that frame. On resume the renderer recreates them. Context loss also discards the cache without changing the simulation. An offline file carries all the compressed sources once and still uploads on demand.

A build without lenses omits the loading module and photographic lighting branches. As with other site files, everything placed in the public `assets` directory is copied. Keep unrelated and private files outside it. If a URL fails, a message identifies the missing photograph and the underlying control keeps working. Canvas 2D and the native SDL software preview omit lenses. The [native importer](GREENHOUSE_NATIVE.md) embeds only the selected PNGs, once per unique path. It uploads them at graphics startup. The `photos` entries in `build.json` and the Linux kit manifest give the compressed and texture byte counts.

## Evidence and limits

The [shared shader](../render/living.frag) uses refracted rays intersecting a plane, angle-dependent reflection, colored transmission and filtered image samples. Rain uses a droplet profile for local normals. Stream caustics estimate the area change between adjacent transmitted rays. These are appearance models. They assume a fixed parallel backing and an approximate light environment. They do not reconstruct scene depth from a picture.

[Build tests](../tools/sylor/web_test_optics.syl) check local files, PNG integrity and standalone embedding. [Browser tests](../tests/site_photo.mjs) cover two display scales, state restoration, context loss where supported, clearing, mip sizes, texture reuse and editing. For [native builds](NATIVE_TOOLS.md), the [shader packer](../tools/sylor/native_shader.syl) embeds local images. The [six-stage replay](../demo/undercurrent/strokes.json) includes taps, sweeps and recovery. Follow [the replay guide](REPLAY.md) to compare hosts. The exact same state can produce small filtering and rasterization differences on different graphics drivers. See [artwork provenance](ART_ASSETS.md).
