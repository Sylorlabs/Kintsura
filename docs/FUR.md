# Draw a fur button

Run from the Kintsura repository root with the Sylor compiler in the adjacent checkout. Sylor resolves imports relative to the source file. Keep new examples in `demo/` or adjust the relative paths if you move them.

```sh
mkdir -p out
../Sylor/zag-poc/znc demo/fur_button.syl --no-zagd -o out/fur_button
./out/fur_button
```

Open `out/fur_button.png`. The example renders a raspberry heart button at 2× scale. The renderer uses the CPU framebuffer and needs no external textures, fonts, window system or GPU.

In a demo that already has an HDR framebuffer named `fb`, import `../zk/fur.syl` as `fur`. One call draws the default button.

```syl
fur.button(&fb, 64.0, 46.0, 232.0, 108.0, fur.defaults());
```

To give it a short blue coat, add `@import("../core/math.syl") as m` and replace that call with the following.

```syl
let style: fur.Fur = fur.defaults();
style.color = m.v3(0.035, 0.25, 0.92);
style.length = 9.0;
style.direction = 2.25;
style.radius = 28.0;
fur.button(&fb, 64.0, 46.0, 232.0, 108.0, style);
```

Use logical points for the frame, radius and strand length. Direction runs clockwise in radians from right. Color and icon ink use linear RGB. Length is clamped to 0–64. Leave about twice the length around the frame for stray hairs. Set `style.icon = 0` to draw your own label afterwards, or choose a glyph ID from `zk/glyph.syl`.

## Respond to presses

Keep the style between frames. On pointer down, use `fur.hit(x, y, w, h, px, py, style)` to test the resting shape. Let your control handle capture, cancellation, activation and keyboard input. Pass the resulting held state and elapsed seconds to the skin on each redraw.

```syl
style.press = fur.animate(style.press, down, dt);
fur.button(&fb, x, y, w, h, style);
```

Clear or restore the backdrop before each draw. The skin compresses the coat and moves the icon. Press ranges from 0 at rest to 1 when fully depressed. For reduced motion assign the endpoint directly. The skin draws directly into CPU pixels and does not emit GPU commands. Cache still states for large buttons or lists.

For a directional sweep, keep the resting angle in a separate value and compute the angle from the current press each frame. Insert this between the update and draw calls above.

```syl
style.direction = 1.10 + 1.25 * style.press;
```

Drive `press` and `direction` from your own time curve for a rebound. The built-in easing approaches the target without overshooting.

## Check the renderer

```sh
../Sylor/zag-poc/znc tests/fur.syl --no-zagd -o out/fur_test
./out/fur_test
```
