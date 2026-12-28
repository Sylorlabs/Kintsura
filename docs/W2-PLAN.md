# W2 plan — Kintsura core (pure Sylor, no Zig)

Wave W2 of *Koryphaios on Sylor*. Repo: `/Users/Shared/micah/Documents/kintsura`.
Compiler: `/Users/Shared/micah/Documents/zag/zag-poc/znc-macos-arm64` (verified
byte-identical stage-3 fixpoint).

## Hard constraints

- **Sylor only.** No Zig source is linked, vendored, or compiled. The `zenith-daw`
  toolkit is **13,844 lines of Zig** (verified: zero `.syl` files) and is
  *reference material to translate*, never a dependency. If you find yourself
  writing `zig build`, stop.
- **No third-party libraries.** OS frameworks only (libSystem, libobjc, Metal,
  QuartzCore, X11 via `@cabi`).
- **No async/await, no destructors, no GC, no general mutex.** See
  `zag-poc/docs/ios-recon/W0-12-language-gaps.md` for the prescribed patterns:
  one poll state machine, arena + explicit release, single-threaded UI.
- **Geometry crosses the ABI as decomposed scalars** (decision D-4). Never pass
  `CGRect`/`CGPoint`/`CGSize` by pointer to a by-value method.
- **Selectors are audited.** `sel_registerName` is confined to audited modules
  (`std/uikit.syl`, `std/metal_loader.syl`) by the compiler's selector audit.
  Kintsura must go through `std/uikit.syl` / `std/metal_loader.syl`, not register
  its own selectors.
- **Edition 2027** for anything with `@cabi`. `std2027/` in the zag repo is the
  2027-clean std tree (map/os_macos GO; http1 near; json needs reshape).

## Module layout (fixed — do not invent another)

```
kintsura/
  sylor.mod                     edition 2027
  core/
    geom.syl                  Point/Size/Rect/Insets, scalar-only (D-4)
    color.syl                 RGBA, premultiply, gamma-correct blend LUT
    tokens.syl                design tokens (from koryphaios design-tokens.css)
    layout.syl                flex measure/arrange, two-pass
    widget.syl                widget protocol + retained tree
    event.syl                 Event union + input state
    loop.syl                  the single poll loop (no async)
    anim.syl                  tween/easing, frame clock
    focus.syl                 focus order + a11y tree
    hit.syl                   hit-testing + gesture recognition
    text.syl                  shaping + glyph atlas contract
    diff.syl                  retained-tree diffing (dirty regions)
  render/
    iface.syl                 the one renderer interface
    x11_cpu.syl               X11 + CPU rasterizer backend
    metal.syl                 Metal backend (via std:metal_loader)
  host/
    macos.syl                 AppKit window/input/lifecycle
    ios.syl                   UIKit window/input/lifecycle (via std:uikit)
    x11.syl                   X11 window/input
  widgets/
    ...                       the Koryphaios control vocabulary
  demo/
    main.syl                  the W2 gate: a running demo window
```

## The host seam (already converged — reuse it)

Zenith's `window_x11.zig:122` and `window_glx.zig:128` declare an **identical**
`Event` union, `poll()`, and `present([]const u8 rgba)`. That is the host
interface. Kintsura's `core/event.syl` + `render/iface.syl` must express exactly
that shape so a backend is swappable without touching widgets.

## Ownership (concurrent edits)

Each item owns its files. Do not edit another item's files. If you need a
change in a shared file (`core/geom.syl`, `core/event.syl`, `render/iface.syl`),
leave a `TODO-OWNED(<item>)` comment and stop — the orchestrator integrates.

## Items

| # | Item | Owns | Gate |
|---|---|---|---|
| 1 | Geometry + color + tokens | `core/geom.syl`, `core/color.syl`, `core/tokens.syl` | unit fixtures: rect math, blend LUT, token values match `design-tokens.css` |
| 2 | Layout | `core/layout.syl` | flex measure/arrange fixtures: fix/grow/pct/fit, nesting, padding/margin |
| 3 | Widget protocol + retained tree | `core/widget.syl` | tree build/patch fixture |
| 4 | Event + loop | `core/event.syl`, `core/loop.syl` | a headless loop that pumps N frames and exits |
| 5 | Animation + focus/a11y | `core/anim.syl`, `core/focus.syl` | tween curve fixtures; focus order + a11y node tree |
| 6 | Hit-testing + gestures | `core/hit.syl` | tap/drag/long-press recognition fixtures |
| 7 | Text shaping + atlas | `core/text.syl` | CoreText via `@cabi` renders glyphs into an atlas (W0-08 route) |
| 8 | Renderer interface + diffing | `render/iface.syl`, `core/diff.syl` | interface compiles against a null backend; dirty-region fixture |
| 9 | X11 CPU backend | `render/x11_cpu.syl`, `host/x11.syl` | a real X11 window on this Mac (XQuartz) or a documented skip |
| 10 | Metal backend | `render/metal.syl` | offscreen render to a texture, readback matches a CPU reference |
| 11 | macOS host | `host/macos.syl` | AppKit window + event pump |
| 12 | Demo + gate | `demo/main.syl`, `tests/run_kintsura_demo.sh` | demo window runs on macOS |

## Gate

`tests/run_kintsura_demo.sh` green: a Kintsura demo window runs on macOS (Metal or
CPU backend) and on X11 if XQuartz is present. Every item also ships its own
fixture. No item may claim support beyond what its fixture executes.

## Report

One file per item at `docs/w2/W2-<n>-<slug>.md`: what was built (file:line), the
fixture command and verbatim output, and a closing
`VERDICT: GO|NO-GO|PARTIAL — reason`.
