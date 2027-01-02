# Install Kintsura offline

Kintsura is optional. The native Sylor CLI can copy a release into a single application, or keep archives in a local store for future use. These operations leave the compiler, standard library and existing project manifest alone.

Use the [Sylor installer](SYLOR_COMPONENT.md) to add the commands to an Archimedes installation. To work directly from a trusted checkout, set `ARCHIMEDES` to the compiler's absolute path. Run the following from the Kintsura root. Include `--tests` for the regression checks at the end of this guide.

```sh
mkdir -p out
(cd tools/sylor && "$ARCHIMEDES" bootstrap.syl --no-zagd --no-foreground-cache \
  --analyze-strict -o ../../out/setup)
out/setup --compiler "$ARCHIMEDES" --out out/sylor-bin --tests
export PATH="$PWD/out/sylor-bin:$PATH"
```

## Create a release

```sh
kintsura pack out/kintsura.zip
kintsura verify out/kintsura.zip
```

The CLI prints two SHA-256 values. Save both with the release.

| Value | What it covers | Where to use it |
| --- | --- | --- |
| Archive SHA-256 | Every byte of the ZIP | `--sha256` when installing an archive |
| Content pin | The exact bytes of `component.lock.json` | `--pin` when verifying a ZIP or directory, or as a store key |

The lock records the version from `sylor.mod`, the format and the SHA-256 of every shipped file. Packing identical inputs gives identical bytes. Choose a fresh destination for a changed release. The CLI keeps an existing file if its contents differ.

Transfer the ZIP to the offline machine. Get the expected digest from the release author through a trusted channel. The lock alone can detect corruption but cannot establish who produced the files. Use ZIPs from `kintsura pack`. The Sylor reader checks stored members, paths, modes, checksums, directory records and lock contents. Recompressing the archive with another tool changes the format.

## Start a new project

For an editable [Greenhouse](../demo/greenhouse/site.syl) application, create a new or empty directory with the CLI.

```sh
kintsura new herbarium --example greenhouse
kintsura status herbarium
kintsura build herbarium -o herbarium/out/site
kintsura inspect herbarium
```

The project owns its source files and assets. `new` copies the selected example, rewrites its site import and pins the toolkit in `vendor/kintsura`. Try `kintsura new swatches --pair moss river` to create two named controls and a matching stroke recording. Browser builds require [Archimedes with named Wasm exports](WASM_TOOLCHAIN.md). See [site building](../tools/sylor/site.md) and [desktop builds](NATIVE_TOOLS.md) for target requirements.

## Add Kintsura to an existing project

Use `kintsura enable PROJECT` to select the CLI's current toolkit for an existing directory. To select a specific local archive, set `PROJECT` to the existing application and `DIGEST` to the trusted archive SHA-256.

```sh
PROJECT=./existing-app
kintsura enable out/kintsura.zip --sha256 "$DIGEST" --project "$PROJECT"
kintsura status "$PROJECT"
```

An installer can cache the same release for later use. Installing into a store alone leaves projects untouched. Set `PIN` to the 64 lowercase hexadecimal digits printed by `install`.

```sh
kintsura install out/kintsura.zip --store packages --sha256 "$DIGEST"
kintsura enable "$PIN" --store packages --project "$PROJECT"
kintsura verify "$PROJECT/vendor/kintsura" --pin "$PIN"
```

Add `--project "$PROJECT"` to `install` to cache and enable in one step. The store holds `PIN.zip` files. The project works independently after the store is removed.

Keep the entire `vendor/kintsura` tree and its lock in project source control. An application at the project root imports `@import("vendor/kintsura/zk/site.syl") as ui`. A file under `src/` uses `../vendor/kintsura/zk/site.syl`. The traditional UI entry point is `vendor/kintsura/zk.syl`.

| Within the component | Contents |
| --- | --- |
| `zk/`, `core/`, `ui/`, `art/` | Public library, living rules and material primitives |
| `render/`, `host/`, `gfx/fonts/` | Shaders, native host source, fonts and license |
| `web/living/`, `web/materials/assets/` | Browser runtime, inspector, styles, images and six baked tables |
| `tools/sylor/` | CLI and build tool sources |
| `demo/`, `docs/`, `tests/` | Examples, recipes, guides and checks |

Keep edits outside the vendor tree. For example, run `kintsura law "$PROJECT" --example afterglow` to copy an editable rule into a site project. See [public recipes](PRESET_REBUILD.md) and [multi-page sites](WEBSITES.md).

Build only trusted projects. The tools use the project's verified copy when present. A development project may link `vendor/kintsura` directly to the running tools' own SDK. Links to a different SDK are rejected. Package changes require private, regular vendor and history directories.

## Compare, update and roll back

```sh
kintsura diff new.zip --project "$PROJECT" --patch
kintsura update new.zip --project "$PROJECT"
kintsura rollback "$PROJECT"
```

Use a content pin and `--store packages` in place of the archive for either `diff` or `update`. Enabling the same pin again is safe. Use `update` to change releases. If the installed files have edits, preserve those separately and restore the pinned files from source control before switching.

The CLI verifies the staged release, saves the active directory in `vendor/.kintsura-history/` and moves the staged directory into place. A failed activation attempts to restore the old copy. Rollback selects the latest saved copy. A second rollback switches back. The store and history can stay outside your application distribution.

Avoid builds or edits during a switch. If an operation was interrupted, first check that no installer is running. If `vendor/kintsura` is missing, verify the newest history directory with `kintsura verify DIRECTORY --pin "$PIN"` using the expected previous pin before renaming it back. Remove a stale empty `vendor/.kintsura-busy` only after checking the tree.

## Test the offline workflow

From the checkout with the test programs built, run the [Sylor component checks](../tools/sylor/component_test.syl). The default suite uses the CLI, OpenSSL, ordinary filesystem utilities and `unzip` for an independent extraction.

```sh
kintsura test component
kintsura test component --web --native --keep
```

The suite checks reproducible packaging, imports, lock coverage, project isolation, sample copies, rejected inputs, upgrade history and recovery after a failed activation. The optional flags build a vendored Greenhouse site with and without inspector files and compile the native host. Each run uses a private directory under `out/component-verify`. Pass `--out DIR` to choose another parent. Failed runs and runs with `--keep` preserve the printed directory.
