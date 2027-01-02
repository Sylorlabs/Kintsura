# Build a website and edit its materials

Work from the Kintsura checkout or use the installed `kintsura` command. The CLI chooses the project's locked source tree when present. Start with a hosted build and one offline document.

```sh
kintsura build demo/loupe -o out/loupe --standalone out/Loupe.html
kintsura serve demo/loupe --port 0
```

Open the printed loopback URL. The preview builds into its own temporary directory. Open `out/Loupe.html` directly to test without a server. For a site with multiple documents, use `--offline-dir out/pages` instead of `--standalone` to preserve relative navigation.

## What the builder checks

The native Sylor program runs the project's compiled `site.syl` to get the actual declarations, including loops, helpers and conditionals. Build only trusted projects. Static articles can stand alone. Interactive pages need `app.syl` and a compiler accepting `--target wasm --wasm-exports`. If needed, pass the compiler path with `--compiler` or set `ARCHIMEDES`.

The builder checks model and control IDs, bindings, rules, lenses, material fields, named Wasm exports and local assets. It compiles the application with physics and the selected law. A local `rule.syl` takes precedence over the supplied default. Pass `--rule FILE` to test another law. A project `shade.syl` adds optical functions for matching tags.

A normal build selects shader blocks marked `// @only` for the declared families and their backing materials. The inspector includes every family so you can switch a surface live. This can take longer on a software GPU. Use `--profile` to request GPU timings where available.

Use separate output directories for the hosted and offline sites. The publisher stages the output, checks file paths, then replaces generated files. On the next build it removes obsolete output only when the existing file matches the previous digest in `.kintsura-output.json`. Keep your source files outside the output folders.

## Preview, save and undo

```sh
kintsura inspect demo/greenhouse --port 0
```

Use a working copy for experimentation. Select a surface, adjust its finish and replay a recorded stroke. Review the proposed source change before saving. A shared recipe can affect multiple controls. The inspector can also audition exposed `@tune` values in the project's rule and lighting functions. Saved edits update real Sylor files. The session keeps an undo history and checks revisions again after compilation. Refresh when a change on disk conflicts with the preview.

The HTTP server listens on IPv4 loopback. Save requests require the same origin and host as the printed URL. `serve` allows static requests only. Neither mode is a production deployment server.

## Integration checks

The front end invokes sibling executables `kintsura-site` and `kintsura-inspect` compiled from `site.syl` and `inspect.syl`. Set `KINTSURA_ROOT` to the toolkit source root if invoking either directly from a development build. The setup tool's `--tests` option builds the [regression runner](web_test.syl) alongside the CLI. Run it from the repository root with Node available for Wasm checks.

```sh
export KINTSURA_BIN="$PWD/out/sylor-bin/kintsura"
mkdir -p out
(cd tools/sylor && "$ARCHIMEDES" bootstrap.syl --no-zagd --no-foreground-cache \
  --analyze-strict -o ../../out/setup)
out/setup --compiler "$ARCHIMEDES" --out out/sylor-bin --tests
out/sylor-bin/kintsura-web_test --quick
out/sylor-bin/kintsura-web_test
```

Use a suite name to run a smaller check. Add `--keep` to preserve a successful run or `--out DIR` to change the default `out/web-tests`. A failure leaves the working files and diagnostics in the printed directory.

| Suite | Exercises |
| --- | --- |
| `quick` | Page names, safe cleanup, local photo paths, lighting and shader selection |
| `catalog`, `presets` | Source locations, browser field ranges, independent recipes, mutations and baked finish tables |
| `pair`, `bindings` | Reordered controls, model actions, diagnostics, callbacks and clamping |
| `static`, `pages` | Articles, offline links, stale output and per-page resources |
| `photo`, `optics`, `templates` | PNG validation, unused lighting removal, working documentation and author templates |
| `tuning`, `live`, `formulas` | Editable source, preview approval, concurrent edits, undo, staged builds and release output |

Browser tests use an existing Playwright module and matching browser. Supply `PLAYWRIGHT_MODULE` and `BROWSER_PATH` if they are outside the default search paths.

```sh
"$KINTSURA_BIN" build demo/lapidary -o out/lapidary --offline-dir out/lapidary-offline
node tests/site_pages.mjs out/lapidary out/lapidary-offline
node tests/site_static.mjs
node tests/site_law.mjs
node tests/site_light_inspector.mjs
```

For the local and shared recipe tests, inspect a disposable Greenhouse project, then run `node tests/site_inspector.mjs URL PROJECT/site.syl`. Repeat with Pigment and `tests/site_inspector_bindings.mjs`. Set `WEBKIT=1` and point `BROWSER_PATH` to WebKit for a second engine. See [measurements and replay](review.md) for the deterministic checks.
