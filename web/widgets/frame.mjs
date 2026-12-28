// Allocate a disposable shadow host. Leave the caller's element and siblings intact.
const base = `
:host { display:block; min-width:0; container-type:inline-size; }
section { all:initial; display:block; color-scheme:dark; color:#f6f6f8;
  font:16px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;
  --muted:#aaa9b1; --line:#2d2c30; --round:22px; }
* { box-sizing:border-box }
[hidden] {display:none!important}
p {margin:0}
button {display:flex;align-items:center}
canvas {display:block;touch-action:none;user-select:none}
input[type=range] {accent-color:#fff;cursor:pointer}
.sr-only {position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
button,input{font:inherit}
button{justify-content:center;gap:8px;cursor:pointer;border:0;background:transparent;color:inherit;min-height:42px;padding:0 15px;font-size:.91rem;border-radius:11px;font-weight:500;white-space:nowrap;transition:background .2s, color .2s;touch-action:manipulation}
button:hover{background:#ffffff0d}
button:focus-visible,canvas:focus-visible,a:focus-visible{outline:3px solid #ffaa7b;outline-offset:3px}
.bar{display:flex;align-items:center;justify-content:space-between;margin-bottom:20px}
.bar button{color:#ddd;background:#222226}

.bar {justify-content:flex-end}
`;

export function frame(parent, id, css, setup) {
  const host = parent.ownerDocument.createElement('div');
  const shadow = host.attachShadow({mode:'open'});
  shadow.innerHTML = `<style>${base}${css}</style><section id="${id}"></section>`;
  let component = setup(shadow.querySelector('section'));
  parent.append(host);
  return {
    reset() { component?.reset(); },
    destroy() {
      component?.destroy();
      component = null;
      shadow.replaceChildren();
      host.remove();
    }
  };
}
