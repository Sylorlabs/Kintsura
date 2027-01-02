# Write static pages in Sylor

Use `ui.article` for a home page and `ui.article_at` for a second address. Both emit a complete HTML document. Close each with `ui.end_article()`. You can put a guide, contact form or catalog beside an [interactive page](WEBSITES.md) in the same project.

An article loads `site.css` and the resources you reference. Kintsura adds no scripts, Wasm, canvas, inspector, default styles or scripting notice. The browser handles links, history, forms and disclosure controls. You can style articles separately with `html[data-kintsura-article]`.

## Start with two pages

Put the [Sylor CLI on PATH](AUTHORING.md#set-up-the-cli). An article needs an Archimedes compiler that builds native Sylor programs on your computer. The [portable preview](PORTABLE.md) includes one. For an article-only site you can omit `app.syl` and build without Node.js or Wasm export support.

From the directory where you keep projects, create a folder and add the toolkit. This installs a pinned copy in `vendor/kintsura` without adding any starter pages.

```sh
mkdir field-guide
kintsura enable --project field-guide
cd field-guide
```

Save this as `site.syl`.

```syl
@import("vendor/kintsura/zk/site.syl") as ui

pub fn main() i32 {
    ui.article("Field guide", "Plants along the river.", "en");
    ui.html("<main>");
    ui.heading("Field guide");
    ui.paragraph("Look for new growth near the footbridge.");
    ui.link("ferns.html", "Identify a fern");
    ui.html("</main>");
    ui.end_article();

    ui.article_at("ferns.html", "Ferns", "How to recognize a frond.", "en");
    ui.html("<main>");
    ui.link("index.html", "Field guide");
    ui.heading("Ferns");
    ui.html("<details><summary>What is a fiddlehead?</summary>");
    ui.paragraph("A young frond that is still curled up.");
    ui.html("</details></main>");
    ui.end_article();
    return 0;
}
```

Add your own `site.css` beside it. The builder supplies an empty stylesheet if you omit it.

```css
body { max-width: 36rem; margin: 4rem auto; padding-inline: 1rem; font: 1.2rem/1.6 Georgia, serif; }
a { color: #12503b; }
```

Build the website and an offline copy.

```sh
kintsura build . -o out/site --offline-dir out/book
```

Open `out/book/index.html` from disk. Follow **Identify a fern** and expand **What is a fiddlehead?** Keep all the HTML files together. To check the hosted version, run `kintsura serve --dist out/site` and open the printed address. Press Ctrl-C to stop the server.

To publish, serve the contents of `out/site/` on a static host. The hidden `.kintsura-output.json` tracks generated files locally and can stay behind. Rebuilding after you convert the last interactive page removes unchanged generated runtime files. It preserves locally edited runtime files and unrelated files.

## Links, assets and forms

- Use relative filenames like `ferns.html` in `ui.link`. Give every page a unique filename, ignoring case. The first document uses `index.html`.
- Put images in `assets/`. Use `ui.html("<img src='./assets/fern.jpg' alt='A curled frond'>");` or `url(./assets/fern.jpg)` in CSS. The ordinary build copies the folder. The offline export embeds these references and the stylesheet into each document. Remote URLs stay remote. For a one-page project use `--standalone out/guide.html` instead of `--offline-dir`.
- Use `ui.html` for trusted markup, including native `form`, `input` and `button` elements. Escape variable text with `ui.text`. A form that saves data needs its own endpoint.

## Add a live page

Keep the articles and add a [regular interactive document](WEBSITES.md#write-the-pages) with `ui.page_at` and `ui.end_page()`. Supply `app.syl` and the [Wasm toolchain](WASM_TOOLCHAIN.md). You can also start with `ui.page` and follow it with articles. The builder compiles the shared application once. Only interactive documents load it.

Use `ui.link` on an article to visit the interactive page. Material controls, layers, model views, settings and tools belong on the interactive page. If the builder flags a control in an article, move the control or change that document's opening and closing calls. With `inspect`, follow a link to the interactive page to open the inspector.
