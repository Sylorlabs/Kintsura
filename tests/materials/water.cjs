// Run with Node and @napi-rs/canvas. Exercises the production renderer.
const {createCanvas}=require('@napi-rs/canvas');
const assert=require('node:assert/strict');
let frame,resize,disconnected=false,reduced=false;
Object.assign(global,{
  window:{devicePixelRatio:2,matchMedia:()=>({get matches(){return reduced}})},
  ResizeObserver:class{constructor(callback){resize=callback}observe(){}disconnect(){disconnected=true}},
  requestAnimationFrame:fn=>{assert.ok(!frame);frame=fn;return 1},
  cancelAnimationFrame:id=>{if(id)frame=null}
});
Object.assign(window,require('../../web/materials/water.mjs'));
const canvas=createCanvas(1,1),events={},abort=new AbortController();
canvas.style={};
canvas.addEventListener=(name,callback)=>events[name]=callback;
canvas.getBoundingClientRect=()=>({width:canvas.clientWidth,height:canvas.clientHeight,left:0,top:0});
canvas.clientWidth=1120;canvas.clientHeight=510;
const pool=window.startWater(canvas,abort.signal);
const capture=()=>canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
function checkImage(){
  const p=capture(),w=canvas.width,h=canvas.height;
  assert.ok(Math.abs(w/h-canvas.clientWidth/canvas.clientHeight)<.015,'distorted waves');
  assert.ok(w>=canvas.clientWidth&&h>=canvas.clientHeight,'undersampled floor');
  let dark=0,bright=0,steep=0,edges=0;
  for(let y=1;y<h;y++)for(let x=1;x<w;x++){
    const i=(x+y*w)*4+1;
    if(p[i]<70)dark++;
    if(p[i]>225)bright++;
    for(const d of [4,4*w]){
      const delta=Math.abs(p[i]-p[i-d]);
      if(delta>18)steep++;
      if(delta>6)edges++;
    }
  }
  // The old nearest-neighbor floor exceeded 6% hard steps. A fully
  // smoothed-out image must also fail, since tile detail is intentional.
  const samples=2*w*h;
  console.log(w,h,'hard edge fraction',steep/samples,'detail',edges/samples);
  assert.ok(steep/samples<.042&&edges/samples>.045);
  assert.ok(bright>.025*w*h&&dark>.12*w*h,'lost glints or depth gradient');
}
checkImage();
canvas.clientWidth=370;canvas.clientHeight=356;resize();checkImage();
assert.ok(canvas.width>=1.5*canvas.clientWidth&&canvas.width*canvas.height<360000);
pool.reset();
const base=capture();
function delta(){
  let sum=0;
  capture().forEach((v,i)=>sum+=Math.abs(base[i]-v));
  return sum/base.length;
}
function tick(now){const run=frame;frame=null;run(now)}
pool.drop();tick(10);tick(52);
assert.ok(delta()>.1);
pool.reset();assert.equal(delta(),0);assert.ok(!frame);
reduced=true;
function press(type,x){events[type]({pointerId:3,type,clientX:x,clientY:160})}
press('pointerdown',50);
const single=delta();
press('pointermove',315);
assert.ok(single>.05&&delta()>single*2,'drag must leave a continuous wake');
assert.ok(!frame);
events.pointerup();pool.reset();
pool.viscosity(100);press('pointerdown',50);
assert.ok(delta()<single,'viscosity must damp ripples');
reduced=false;pool.drop();assert.ok(frame);
abort.abort();assert.ok(disconnected&&!frame);
