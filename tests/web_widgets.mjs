// Run from the repository root with node tests/web_widgets.mjs.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { mountTouch, mountPaint, mountControls } from '../web/widgets/index.mjs';
import { surface, compose } from '../web/widgets/paint.mjs';

for (const fn of [mountTouch, mountPaint, mountControls]) assert.equal(typeof fn, 'function');
assert.throws(() => mountTouch(null, {material:'wax'}), RangeError);
assert.throws(() => mountPaint(null, {initial:'wax'}), RangeError);

for (const layer of ['track-hot','track-cold','cap-hot','cap-cold']) {
  const file = await readFile(new URL('../web/widgets/assets/'+layer+'.webp', import.meta.url));
  assert.equal(file.toString('ascii',8,12), 'WEBP');
  assert.equal(file.readUInt32LE(4), file.length - 8);
}

// Retain the actual renderer's image buffer in place of a browser bitmap.
function bitmap() {
  let bytes, width;
  const ctx = {
    createImageData(w,h) { return {width:w, data:new Uint8ClampedArray(w*h*4)}; },
    putImageData(image) { width=image.width; bytes=image.data; }
  };
  return {
    getContext: () => ctx,
    pixels: () => bytes.slice(),
    pixel(x,y) { const at = (y*width+x)*4; return bytes.slice(at,at+4); }
  };
}
const board=bitmap(), paint=surface(board);
paint.clear();
paint.flush();
const blank=board.pixels(), near=board.pixel(145,120), far=board.pixel(460,120);
const brush={type:'Round',size:40,color:'#5458CD',opacity:100,body:70,wet:90,length:100};
function stroke(opts) {
  paint.save();
  paint.begin(opts,120,120);
  paint.line(560,120);
  paint.flush();
}
stroke(brush);
assert.notDeepEqual(board.pixel(145,120),near);
assert.deepEqual(board.pixel(460,120),far);
stroke({...brush,length:700});
assert.notDeepEqual(board.pixel(460,120),far);
const painted=board.pixels();
stroke({type:'Eraser',size:55});
assert.deepEqual(board.pixels(),blank);
paint.undo();
assert.deepEqual(board.pixels(),painted);
paint.undo();
paint.undo();
assert.deepEqual(board.pixels(),blank);
assert.equal(paint.canUndo,false);
compose(paint);
assert.notDeepEqual(board.pixels(),blank);

// Exercise both touch engines and their redraw lifecycle without a DOM library.
const frames=new Map();
let next=0;
globalThis.requestAnimationFrame=fn=>{frames.set(++next,fn);return next};
globalThis.cancelAnimationFrame=id=>frames.delete(id);
globalThis.matchMedia=()=>({matches:false});
function mountMaterial(material) {
  const canvas=bitmap(), events={};
  const button={
    querySelector:()=>canvas,
    addEventListener:(name,handler)=>{events[name]=handler}
  };
  const section={querySelector:s=>s==='.piece'?button:{}};
  const shadow={querySelector:()=>section,replaceChildren(){}};
  const host={attachShadow:()=>shadow,remove(){this.removed=true}};
  const parent={ownerDocument:{createElement:()=>host},append(){}};
  const api=mountTouch(parent,{material});
  return {api,host,canvas,click:()=>events.click({detail:0})};
}
const fur=mountMaterial('fur'), clay=mountMaterial('clay');
for (const {api,canvas,click,host} of [fur,clay]) {
  api.reset();
  const clean=canvas.pixels();
  assert.ok(canvas.pixel(480,220)[3]);
  click();
  assert.equal(frames.size,1);
  for(const [id,fn] of frames){frames.delete(id);fn(performance.now())}
  assert.notDeepEqual(canvas.pixels(),clean);
  api.reset();
  assert.deepEqual(canvas.pixels(),clean);
  click();
  api.destroy();
  assert.equal(frames.size,0);
  assert.ok(host.removed);
  api.destroy();
  api.reset();
}
console.log('Web widgets passed');
