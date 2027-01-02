# Build a website in Sylor

[**Lapidary**](../demo/lapidary/site.syl) is a small catalog. The cover links to three specimen pages. A visitor can move the light on the cover, follow a stone to its page and compare two cuts. A tap on a plate selects a note. A stroke can reveal the mineral without changing the note.

[**Pigment**](BINDINGS.md) shows how to reuse a pair of surfaces across pages. The study uses two buttons, the mixer adds a slider, and the field notes use plain HTML. Both interactive pages share the same Sylor functions for wind, brush width and paint behavior.

## Try the site

Put the [Sylor CLI on PATH](AUTHORING.md#set-up-the-cli). Create the catalog in a fresh directory and run the remaining commands inside that project.

```sh
kintsura new ~/collection --example lapidary
cd ~/collection
kintsura build . -o out/site --offline-dir out/book
kintsura inspect .
```

Open the printed URL, follow a stone to its page and try a stroke on each plate. Press Ctrl-C to stop the inspector. To preview the release files, run `kintsura serve --dist out/site --port 8090` and open [the local catalog](http://127.0.0.1:8090/). Or open `out/book/index.html` directly and follow the links. Copy the whole `book` folder to take it offline.

**To publish, serve the contents of `out/site` on a static host.** Use relative URLs for your own pages so the site also works in a subdirectory. Serve `.mjs` as JavaScript and `.wasm` as `application/wasm`. Include your assets. Keep the project, compiler, toolkit, scripts and inspector outside the public directory. The hidden file `.kintsura-output.json` is a local build manifest. It can stay behind when you copy the site.

## Write the pages

For text, images, ordinary forms and links alone, choose [static articles](STATIC_PAGES.md). They can share a site and stylesheet with living materials. Each article skips the interactive runtime entirely.

The builder runs `site.syl` once. Start with `ui.page` for `index.html`. Finish each document with `ui.end_page()`. Additional pages use `ui.page_at` with a filename, title, search description and language. The filenames are peers, for example `works.html` or `cut-03.html`. Keep them unique even when ignoring case. Use letters, digits, underscores and hyphens, starting with a letter, digit or underscore.

To keep the original catalog for the checks below, create a separate starter with `kintsura new ~/stones` and `cd ~/stones`. Replace its `site.syl` with this complete two-page example. Keep the starter's `app.syl`. Each material lives inside a named layer.

```syl
@import("vendor/kintsura/zk/site.syl") as ui

pub fn mineral() ui.Finish {
    let f: ui.Finish = ui.surface(12, "#004548", "#A7F0DC");
    f.roughness = 0.12;
    return f;
}

pub fn main() i32 {
    ui.page("Stone workshop", "Explore a cut of banded agate.", "en");
    ui.html("<main>");
    ui.heading("Stone workshop");
    ui.paragraph("Brush the stone to move the light. Open it to see the bands.");
    ui.layer("catalog");
    ui.material_link("stone", "Explore agate", "agate.html", "mineral", mineral());
    ui.end_layer();
    ui.settings();
    ui.html("</main>");
    ui.end_page();

    ui.page_at("agate.html", "Agate", "A close look at two colors of agate.", "en");
    ui.html("<main>");
    ui.link("index.html", "All stones");
    ui.heading("Agate");
    ui.layer("study");
    ui.button("cut", "Polished agate", "mineral", mineral());
    ui.end_layer();
    ui.action("pause", "Pause motion");
    ui.settings();
    ui.html("</main>");
    ui.end_page();
    return 0;
}
```

Replace the starter's `site.css` with a few rules for the new layout.

```css
body { font: 1.1rem/1.5 system-ui; background: #f7f1e9; color: #112c2b; }
main { width: min(32rem, 90%); margin: 10vh auto; }
[data-kid] { display: grid; place-items: center; width: 100%; min-height: 14rem; }
[data-layer] { margin-block: 1.5rem; }
```

Run `kintsura serve .` and open the printed URL. Brush **Explore agate**, then tap to follow the link. To see the cut at larger scales, add `ui.magnifier("study");` after the second `ui.end_layer();` and restart the server. See [magnifying a layer](AUTHORING.md#magnify-a-layer) and [Rainfall](RAINFALL.md) for more examples.

Use `ui.link(href, label)` for navigation and `ui.material_link(id, label, href, recipe, finish)` for a surface you can also brush. Both make an actual HTML anchor. A click or Enter follows the address. Modifier clicks, browser history and copying the address still work. Dragging five CSS pixels cancels ordinary navigation. Paint and Erase use the surface for drawing. A keyboard user can still follow its link. See [touch controls](TOUCH.md) for vertical scrolling and zoom.

Each page has its own document, control IDs, model values and physical state. Reloading starts a new page. Browser history can restore the previous document. A project uses one compiled application, one set of styles, and shaders for the families the whole site needs. Controls on another page do not run in the active page. The regular build reuses module and asset URLs. The offline build embeds its own modules in each HTML file and only embeds the material photographs that page uses. Use `--standalone file.html` for a single page.

## Show related content

The original [specimen pages](../demo/lapidary/site.syl) put two material buttons inside `ui.model("comparison", "examine", 1)`. Their [Sylor update](../demo/lapidary/app.syl) selects a plate.

```syl
pub fn examine(value: i32, action: i32, amount: i32, coverage: i32, wetness: i32) i32 {
    if (action == 1 || action == 2) { return action; }
    return value;
}
```

The first registered control is action 1. The second is action 2. The model keeps an integer and publishes it to `ui.readout`. Place any number of `ui.view(1)` … `ui.end_view()` and `ui.view(2)` … `ui.end_view()` groups inside that model. The content matching its current value stays visible. Choose a sensible initial value and make sure hidden content can also be read when scripting is disabled. Do not override the HTML `hidden` attribute with a broad `display` rule.

`ui.action("pause", "Pause motion")` holds the image and prevents further strokes. A normal tap or keyboard action still changes the selected note. A game can separately lock all control interaction while paused. See [resource ownership and pause](RESIDENCY.md).

Press Ctrl-C to stop any preview. In the original Lapidary project, test the agate comparison directly. Review needs Node.js. [Replay](REPLAY.md) also needs the native build dependencies.

```sh
cd ~/collection
kintsura review . --page agate.html --pair cabochon channel
kintsura replay . --page agate.html --sequence strokes.json
```

Use `--page` with `review`, `probe`, `native` and `replay` when the control is on a secondary page. The [native model](AUTHORING.md#start-with-a-pair-of-buttons) imports the two selected controls, their application decision and the readout. Browser navigation, article layout and conditional paragraphs stay on the website. Use the [native API](NATIVE_LIVING.md) to author a separate desktop layout.

## Check before release

- Open a secondary page by address, then use back, forward and refresh. Try a tap and a drag on the same link. Navigate with Tab and Enter, and inspect the visible focus ring.
- Check the title, headings and URLs without scripting. Give images alternative text and each control a useful label. Keep the unpainted label readable while the renderer loads. Reserve `ui.html` for markup you trust and pass text through `ui.text`.
- Check each page at phone width, with zoom and with high contrast. Leave room beside drawing surfaces for scrolling. Use [the inspector](CUSTOM_INSPECTOR.md) on the actual page you are editing.
- Check the regular output and the offline folder independently. External links, embeds and remote fonts still need a connection. The [automated checks](../tests/site_pages.mjs) exercise real navigation and inspector refreshes in Chromium and WebKit.
