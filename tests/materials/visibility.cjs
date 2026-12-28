const assert = require('node:assert/strict');
const {frames} = require('../../web/materials/frames.mjs');
let pending=new Map(), seq=0, observers=new Map(), draws=0;
global.document = new EventTarget();
global.requestAnimationFrame = fn=>{pending.set(++seq,fn);return seq};
global.cancelAnimationFrame = id=>pending.delete(id);
global.IntersectionObserver = class {
  constructor(cb){this.cb=cb}
  observe(canvas){this.canvas=canvas;observers.set(canvas,this.cb)}
  disconnect(){observers.delete(this.canvas)}
};
function visibility(value) {
  document.hidden=!value;
  document.dispatchEvent(new Event('visibilitychange'));
}
function flush(){
  const batch=pending;
  pending=new Map();
  for (const fn of batch.values()) fn(100);
}
const surface={}, owner=new AbortController();
const view=frames(surface,owner.signal);
const toggle=isIntersecting=>observers.get(surface)([{isIntersecting}]);
const draw=()=>draws++;
view.next(draw);
toggle(false);
flush();
assert.equal(draws,0);
visibility(false);
toggle(true);
assert.equal(pending.size,0);
visibility(true);
toggle(true);
assert.equal(pending.size,1);
flush();
assert.equal(draws,1);
toggle(false);
view.next(draw);
view.stop();
toggle(true);
assert.equal(pending.size,0);
view.next(draw);
owner.abort();
assert.equal(observers.size,0);
assert.equal(pending.size,0);
visibility(false);
visibility(true);
flush();
assert.equal(draws,1);
console.log('PASS offscreen suspend, tab visibility, cancellation, resume and abort');
