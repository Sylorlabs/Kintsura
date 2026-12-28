// Offline canvas regression. Freeze the background flow to isolate heat,
// directional material transport, then check moving rock in normal motion mode.
const assert=require('node:assert/strict'),{createCanvas}=require('@napi-rs/canvas');
let draw,resize,disconnected,t=0,reduced=true;
Object.assign(global,{
  window:{matchMedia:()=>({matches:reduced})},devicePixelRatio:1,
  ResizeObserver:class{constructor(f){resize=f}observe(){resize()}disconnect(){disconnected=true}},
  requestAnimationFrame:f=>{draw=f;return 1},cancelAnimationFrame:()=>{draw=null}
});
Object.assign(window,require('../../web/materials/lava.mjs'));
const canvas=createCanvas(280,160),ctx=canvas.getContext('2d'),events={};
const box={width:280,height:160,left:12,top:25};
canvas.getBoundingClientRect=()=>box;
canvas.addEventListener=(name,f)=>events[name]=f;
canvas.setPointerCapture=()=>{};
function tick(ms=80){
  const f=draw;draw=null;t+=ms;f(t);
}
const read=(x=0,y=0,w=280,h=160)=>ctx.getImageData(x,y,w,h).data;
function red(data){
  let sum=0;
  for(let i=0;i<data.length;i+=4)sum+=data[i];
  return sum*4/data.length;
}
let abort=new AbortController(),lava=window.startLava(canvas,abort.signal);
tick();
const rest=read();
assert.ok(!draw,'reduced motion should sleep');
lava.heat(0);tick();
const cold=read();
lava.heat(100);tick();
assert.ok(red(cold)+20<red(rest)&&red(rest)+20<red(read()),'heat control should open more fissures');
lava.reset();tick();
function pointer(name,x,y){
  events[name]({button:0,pointerId:1,clientX:x+box.left,clientY:y+box.top});
}
const corner=read(0,120,60,30);
pointer('pointerdown',140,60);
assert.ok(!draw,'stationary finger must not ignite the bed');
pointer('pointermove',160,60);
pointer('pointerup',160,60);
tick();
const dark=read(160,60,1,1);
assert.ok(dark[0]<70&&dark[1]<60,'dark rock should cover the bright seam');
assert.deepEqual(read(0,120,60,30),corner,'distant rock should stay still');
assert.ok(!draw,'reduced motion retains the deformation at rest');
lava.reset();tick();
pointer('pointerdown',160,60);
pointer('pointermove',140,60);
pointer('pointerup',140,60);
tick();
const hot=read(140,60,1,1);
assert.ok(hot[0]>240&&hot[1]>175,'reverse stroke should transport the bright seam');
lava.reset();tick();assert.deepEqual(read(),rest);
lava.heat(0);tick();
lava.erupt();
for(let i=0;i<10;i++)tick();
assert.ok(red(read())>red(cold)+5,'eruption should open the crust');
for(let i=0;i<44&&draw;i++)tick();
assert.deepEqual(read(),cold,'eruption should cool');
lava.reset();tick();assert.deepEqual(read(),rest);
abort.abort();
assert.ok(disconnected&&!draw);
reduced=false;
abort=new AbortController();
lava=window.startLava(canvas,abort.signal);tick();
const initial=read();
for(let i=0;i<10;i++)tick();
assert.ok(draw&&red(read())!==red(initial),'molten layer should move without interaction');
box.width=170;box.height=193;resize();tick();
assert.equal(canvas.width,170);assert.equal(canvas.height,193);
abort.abort();assert.ok(!draw);
console.log('Lava heat, two-way transport, cooling, eruption, reset, motion, resize and cleanup passed');
