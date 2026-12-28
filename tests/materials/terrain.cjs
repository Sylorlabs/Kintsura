// Run with Node and @napi-rs/canvas. Simulate time and sparse pen events.
const {createCanvas}=require('@napi-rs/canvas');
const assert=require('node:assert/strict');
let clock=0,raf;
Object.assign(global,{window:{},performance:{now:()=>clock},
  requestAnimationFrame:f=>{raf=f;return 1},cancelAnimationFrame:()=>raf=null});
Object.assign(window,require('../../web/materials/terrain.mjs'));
const c=createCanvas(1,1),events={},abort=new AbortController();
c.style={};
let width=400,height=520;
c.getBoundingClientRect=()=>({left:0,top:0,width,height});
c.addEventListener=(name,f)=>events[name]=f;
c.setPointerCapture=()=>{};
const api=window.startTerrain(c,abort.signal);
function tick(ms=16){
  clock+=ms;
  assert.ok(raf);
  const f=raf;raf=null;f();
}
function capture(x=.5,y=.5) {
  return Buffer.from(c.getContext('2d').getImageData(c.width*x-24,c.height*y-24,48,48).data);
}
function swipe(){
  const pen={pointerId:3,button:0,clientX:width*.19,clientY:height*.5};
  events.pointerdown(pen);
  events.pointermove({...pen,clientX:width*.81});
  events.pointerup(pen);
}
tick();
const bed=capture(),edge=capture(.5,.1);
swipe();tick();tick(450);
assert.ok(!raf);
assert.ok(!bed.equals(capture()),'groove must cover gaps in input');
assert.ok(edge.equals(capture(.5,.1)),'unaffected dunes');
const cut=capture();api.trigger();tick(800);
assert.ok(!cut.equals(capture()),'gust visibly disturbs a groove');tick(1200);
assert.ok(bed.equals(capture()),'wind smooths the bed');
width=960;height=480;
api.material('turf');tick();
const field=capture(),corner=capture(.08,.07);
swipe();tick(48);
assert.ok(!field.equals(capture()),'blades must bend');
assert.ok(corner.equals(capture(.08,.07)),'distant blades are rooted');
const bent=capture();tick(78);
assert.ok(!bent.equals(capture()),'follow through');
for(let i=0;i<50&&raf;i++) tick(80);
assert.ok(!raf&&field.equals(capture()),'recover at rest and stop drawing');
api.trigger();tick(785);
assert.ok(!field.equals(capture()),'gust crosses the field');
api.reset();tick();
assert.ok(field.equals(capture()),'reset is deterministic');
api.trigger();abort.abort();
assert.ok(!raf);
console.log('PASS portrait sand, landscape grass, gestures, gusts, recovery, reset and teardown');
