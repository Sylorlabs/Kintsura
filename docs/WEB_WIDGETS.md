# Browser widgets

Copy `web/widgets/` intact into your static files and serve it over HTTP with JavaScript MIME types for `.mjs`. Import just the mounts you need. The host page supplies the layout, background and headings. Each call appends its own child with an open shadow root and leaves existing content alone. Widgets size themselves to the available width using CSS container queries. Give the parent a width when using a flex row or a shrink-to-fit layout.

```js
import { mountTouch, mountPaint, mountControls } from './widgets/index.mjs';

const fur = mountTouch(document.querySelector('#sample'), {
  material: 'fur', sticky: false, controls: false
});
const clay = mountTouch(document.querySelector('#model'), { material: 'clay' });
const paint = mountPaint(document.querySelector('#paper'), { initial: 'blank' });
const controls = mountControls(document.querySelector('#instrument'));

document.querySelector('#restore').onclick = () => clay.reset();

function unmount() {
  for (const widget of [fur, clay, paint, controls]) widget.destroy();
}
```

Each mount returns synchronously. Call `destroy()` before discarding a host. It stops scheduled work and removes only that instance. Repeated calls are safe. Idle panels have no continuous render loop. The modules use the browser's Canvas 2D API and local WebP images. They require no framework, global registration or external service.

## Touch

`mountTouch(parent, { material: 'fur', sticky: true, controls: true })` accepts `'fur'` or `'clay'`. The initial surface shows a sample mark. Drag to comb the strands or hold to deepen an impression. Pen pressure adjusts the gesture. Keyboard activation applies a sample gesture. Keep marks switches between persistent and spring-back behavior. Set `controls: false` to hide both buttons. `reset()` removes marks while preserving the switch setting.

## Wet paint

`mountPaint(parent)` plays a short brush study when visible. Use `{ initial: 'blank' }` to start with bare linen. Replay is available in both modes. Reduced motion displays the completed study immediately. `reset()` restores the chosen initial state, default tools and empty history. Clear canvas is undoable.

Select a brush, then drag to transfer pigment. Stroke length limits each load in canvas pixels. Lift to reload. The eraser removes pigment, moisture and relief and uses only the size control. On the focused canvas, arrow keys move the cursor, Shift increases the step and Space starts or ends a stroke.

## Controls

`mountControls(parent)` loads four image layers relative to the module. Keep the `assets/` folder beside `controls.mjs`. Drag the power switch horizontally. Drag a dial up or right to increase it and hold Shift for finer adjustment. The Rate, Fold, Bias and Mix controls redraw a visual waveform. The widget produces no audio.

Run test exercises seven power and drive steps, ending with power on and drive at 75%. `reset()` interrupts a running test and restores all six controls. The defaults are power on, drive 82%, rate 28%, fold 41%, bias 49% and mix 73%.

## Verification

Run `node tests/web_widgets.mjs` from the repository root to exercise the touch and paint renderers and validate the packaged images. For browser checks, mount two instances together, run the drive test in one and verify the other stays unchanged. Change Rate to check the scope. Destroy a panel during replay or a test and confirm its siblings still respond.
