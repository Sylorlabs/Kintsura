// Run with Node and @napi-rs/canvas. No browser or network required.
// The upper left lens never moves. A lower lens crossing underneath
// must affect even the fully covered center, far away from its shadow.
const {createCanvas}=require('@napi-rs/canvas');
const assert=require('node:assert/strict');
let resize,draw;
Object.assign(global,{
  window:{},devicePixelRatio:1,matchMedia:()=>({matches:true}),
  Image:class{width=100},document:{createElement:()=>createCanvas(1,1)},
  ResizeObserver:class{constructor(f){resize=f}observe(){}disconnect(){}},
  requestAnimationFrame:f=>{draw=f;return 1},cancelAnimationFrame:()=>{draw=null}
});
Object.assign(window,require('../../web/materials/glass.mjs'));
for(const mode of ['Clear','Prism','Sea glass']){
  const canvas=createCanvas(800,450),ctx=canvas.getContext('2d'),events={};
  canvas.getBoundingClientRect=()=>({width:800,height:450});
  canvas.addEventListener=(name,listener)=>{events[name]=listener};
  const abort=new AbortController();
  const lens=window.startGlass(canvas,abort.signal);
  lens.setLayer('Lines');resize();lens.setMode(mode);
  const capture=()=>ctx.getImageData(144,119,24,24).data;
  const initial=capture();
  function move(key,n){
    for(let i=0;i<n;i++)events.keydown({key,preventDefault(){}});
    draw(1);
  }
  move('ArrowLeft',1);
  assert.deepEqual(capture(),initial,mode+' changed while separated');
  move('ArrowLeft',6);
  const over=capture();
  let difference=0;
  for(let i=0;i<over.length;i++)difference+=Math.abs(over[i]-initial[i]);
  const mean=difference/(24*24*3);
  console.log(mode,'mean RGB difference under overlap',mean.toFixed(2));
  assert.ok(mean>3,mode+' hides the lower lens');
  move('ArrowRight',7);
  assert.deepEqual(capture(),initial,mode+' retained a stale lens');
  abort.abort();
}
