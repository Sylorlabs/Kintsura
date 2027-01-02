# Greenhouse apps for Apple Silicon

Copy any complete app to a local folder and double-click it in Finder. Each app carries its own native executable, shaders and six shared libraries. Runtime needs macOS, its system fonts and a compatible Mac. It requires no terminal, Homebrew, compiler or Node.

| App | What opens |
| --- | --- |
| Greenhouse.app | The desktop journal or the imported model |
| Greenhouse Game.app | The running game with its inventory open |
| Greenhouse Grid.app | The optional interactive grid of 100 controls |

See [Greenhouse controls and display settings](GREENHOUSE_NATIVE.md). Interactive apps share the existing Greenhouse quality preference. Each bundle has its own identifier. The packaged builds tested here require **macOS 26.0 or newer on Apple Silicon**. The helper derives the minimum version from the Mach-O files.

These are private, ad hoc signed builds. No Developer ID signing or notarization was performed. macOS may block a quarantined copy. A successful local signature check does not establish Gatekeeper acceptance on another Mac.

## Build and check

Start with a trusted [native build](GREENHOUSE_NATIVE.md) on an Apple Silicon Mac. The [native tools](NATIVE_TESTS.md) need Xcode command line tools and the matching Homebrew libraries on the build machine. Supply a fresh output directory for each command. Omit `--grid` to build only the desktop and game.

```sh
kintsura bundle --build out/greenhouse-native --out out/mac-bundle/apps --grid
kintsura test native bundle --apps out/mac-bundle/apps --out out/mac-bundle/check
```

The [packager](../tools/sylor/native_bundle.syl) checks the executable digest against `build.json`. It supports the Homebrew layout for sdl2-compat, sdl3, freetype, libpng and brotli. Use `--prefix` for a Homebrew location other than `/opt/homebrew`. The dependency list is explicit so an unknown linked library fails packaging. Recheck the list and license notices after upgrading these packages.

The packager stages copies, removes build-time runpaths, rewrites install names and signs each library and host before signing and verifying the outer app. SDL2-compat loads SDL3 dynamically, so the two libraries sit together under `Contents/Frameworks`. The [native launcher](../tools/packaging/launch.c) executes its sibling host with literal arguments. It supplies `--game` or `--grid` for the corresponding app. All variants use system Arial, Arial Bold, Georgia and Menlo, with optional Hiragino Sans GB fallback. Apple fonts and frameworks stay on the system.

Each app includes credits and license texts in `Contents/Resources/Licenses`. This software is based in part on the work of the FreeType Team. Portions are copyright © 2026 The FreeType Project (www.freetype.org). All rights reserved. The packaging sources include the FreeType License and a HarfBuzz notice for the auto-hinter. Accelerated builds include the WABT runtime credit.

## What was verified

The [hidden test](../tools/sylor/native_test_bundle.syl) relocates each bundle to a path with spaces and special characters, verifies signatures and dependencies and checks its default argument with a separate launcher copy. It uses an isolated home, temporary working directory and system-only PATH. It requires OpenGL and inspects dyld output for every loaded library. The desktop and game launch through the executable named in Info.plist and write replay images, event logs and per-tick state under the test output directory. Replays use a disposable quality file. The grid's interactive loop has no hidden mode, so the test exercises its bundled host with a three-frame, 100-control hidden input run.

On an Apple M5 with macOS 26.6.2 and OpenGL 4.1 over Metal 90.5, the stock journal passed 182 desktop ticks and 217 game ticks. Each unlocked once as frost clearing moved from 59% to 60%. The accelerated Strata model passed 237 desktop ticks and 253 game ticks. All copies loaded the six libraries from their own bundle and only Apple system dependencies elsewhere. The stock grid passed the hidden render check.

Homebrew remained installed on the test machine. The checks did not open visible windows, exercise Finder itself, measure display performance or test a second Mac.
