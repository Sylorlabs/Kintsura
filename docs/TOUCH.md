# Brush gestures on phones

For an upward stroke, use **Display settings → Brush on buttons → Draw vertically**. If a rule needs a particular force, set **Mouse or touch pressure** separately. Try **50%** for a rule that responds between 40% and 70%. Start the next stroke on a material button. Swipe beside the button to scroll the page.

## Choose the site default

Add `"brushTouch": "auto"` to `kintsura.json` or omit it. Rebuild after changing the setting or the Sylor rule.

| Setting | Menu choice | One finger in Brush |
| --- | --- | --- |
| `auto` | Automatic | Draw in any direction on tagged buttons when the rule uses drag. Otherwise swipe vertically to scroll and horizontally to brush. |
| `draw` | Draw vertically | Draw in any direction on every material button. |
| `scroll` | Scroll vertically | Swipe vertically to scroll, horizontally to brush. |

The build checks whether `pub fn living_effect` reads either of its last two parameters, usually named `drag_x` and `drag_y`. Passing either value to a helper counts. Comments, strings and the signature alone have no effect. The same rule serves all `ui.tagged` buttons. Automatic treats them alike even if only one tag matches a branch in the rule. Untagged buttons use the ordinary horizontal brush. Links, panels and text controls keep vertical scrolling in Brush. Paint and Erase take strokes in any direction on material buttons and material links.

Kintsura leaves pinch zoom available. Keep a clear margin or a strip of text beside large buttons so visitors can scroll without changing settings. Taps in Brush, mouse clicks and keyboard activation still work. Moving five CSS pixels cancels an ordinary button press. A canceled stroke never activates the button.

## Give individual surfaces different behavior

Automatic respects `touch-action` and `--k-brush-touch` in `site.css`. For a site with a freehand drawing surface and a second button that should allow scrolling, use

```css
[data-kid="seal"] { --k-brush-touch: pinch-zoom; }
[data-kid="dial"] { --k-brush-touch: pan-y pinch-zoom; }
```

A direct `touch-action: pan-y` declaration lets the browser take a vertical swipe and cancel the pointer before release. It can also disable pinch zoom. Remove that declaration to use Automatic or choose **Draw vertically** to override it on material buttons. Avoid restricting gestures on ancestor elements. Browsers combine restrictions along the path from the touch target to its scrolling container before the first move.

## Save or reset a choice

The visitor's choice takes precedence over the site default. **Default** returns only this setting to the site's choice. **Restore developer defaults** clears all display preferences, including pressure. Settings persist per application where browser storage is available.

Custom menus can read `kintsura.preferences.brushTouch` and call `kintsura.preferences.tune({brushTouch: "draw"})`. Pass `"auto"` or `"scroll"` for the other modes, or `null` to clear only the touch override. Pressure stays fixed for the duration of a stroke. Pen pressure and mouse hover are independent of this setting.

## Check the result

Run `node tests/site_touch.mjs` with the [local compiler](WASM_TOOLCHAIN.md) and Playwright available. Set `WEBKIT=1` to check taps, keyboard actions, CSS and preferences in WebKit. Chromium also tests touch swipes through browser gesture recognition. On a phone, check that the mark reaches the end of the stroke, the page stays still over the drawing area and the counter only changes on activation.
