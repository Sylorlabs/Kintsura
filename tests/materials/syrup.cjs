// Exercise the exact solver and optical tables served by the playground.
const assert=require('node:assert/strict'),fs=require('node:fs');
global.window={matchMedia:()=>({matches:true})};

const {readFinish,createPool,setup,draw}=Object.assign(window,require('../../web/materials/syrup.mjs'));
const bytes=name=>fs.readFileSync(__dirname+'/../../web/materials/assets/'+name+'.kint');
const [syrup,gel,enamel]=['molasses','gel','enamel'].map(n=>readFinish(bytes(n)));
assert.throws(()=>readFinish(bytes('gel').subarray(3)),/Incompatible/);
const close=(a,b)=>assert(Math.abs(a-b)<1e-6,a+' != '+b);
function run(p,n,dt,style=syrup.motion){for(let i=0;i<n;i++)p.advance(dt,style)}
const a=createPool(),b=createPool();
const start=a.field.volume();
a.drop();b.drop();
run(a,32,1/60);run(b,16,1/30);
assert.deepEqual(a.field.depth,b.field.depth);
assert(a.field.volume()>start+200);
run(a,45,.1);const full=a.field.volume();
assert(!a.active);assert(full>start+2400);
run(a,40,.25);close(a.field.volume(),full);
const cam=setup(280,162),render=(pool,style)=>{
 const p=new Uint8ClampedArray(cam.w*cam.h*4);draw(pool,cam,style,p);
 for(let i=3;i<p.length;i+=4)assert.equal(p[i],255);
 return p
};
const pixels=render(a,syrup),same=a.field.depth.slice();
function delta(x,y){
 let diff=0;
 for(let i=0;i<x.length;i++)diff+=Math.abs(x[i]-y[i]);
 return diff/(x.length*.75)
}
assert(delta(pixels,render(a,gel))>40);
assert(delta(pixels,render(a,enamel))>20);
// Validate Luna-authored finishes independently of the material names.
const extra=['emerald','coral','graphite'].map(n=>readFinish(bytes(n)));
const colors=extra.map(style=>{
 const data=render(a,style);
 return [0,1,2].map(c=>data.reduce((sum,v,i)=>sum+(i%4===c?v:0),0)/(data.length/4))
});
const [[er,eg,eb],[cr,cg,cb],metal]=colors;
assert(eg>Math.max(er,eb)+30);
assert(cr>Math.max(cg,cb)+55);
assert(Math.max(...metal)<85&&Math.max(...metal)-Math.min(...metal)<12);
assert(extra[1].motion.viscosity>8*extra[0].motion.viscosity);
assert.deepEqual(a.field.depth,same);
assert.deepEqual(render(a,syrup),pixels);
// A swipe completed between animation frames must still displace the surface.
a.stir(36,50);a.move(160,52);a.release();
assert(!a.active);close(a.field.volume(),full);
assert(delta(pixels,render(a,syrup))>1);
a.stir(60,50);a.release();run(a,8,.2);
assert(a.field.volume()>full+450);assert(!a.active);
a.seed();close(a.field.volume(),start);
function mound(viscosity){
 const p=createPool();p.field.depth.fill(0);p.field.add(96,55,5,90);
 run(p,36,1/60,{...syrup.motion,viscosity});close(p.field.volume(),90);
 return p.field.sample(96,55)
}
assert(mound(5)>1.6*mound(.12));
async function lifecycle(){
 let tick,closed=false;
 const {createCanvas}=require('@napi-rs/canvas');
 const canvas=createCanvas(240,130);
 const context=canvas.getContext.bind(canvas);
 canvas.getContext=(kind,...options)=>kind==="webgl2"?null:context(kind,...options);
 const events={},abort=new AbortController();
 const delayed={};
 Object.assign(global,{
  devicePixelRatio:1,document:{createElement:()=>({remove(){}})},
  requestAnimationFrame:f=>{tick=f;return 1},cancelAnimationFrame:()=>{tick=null},
  ResizeObserver:class{constructor(fn){this.fn=fn}observe(){this.fn()}disconnect(){closed=true}},
  fetch:url=>new Promise(resolve=>{
   const name=url.match(/assets\/(\w+)\.kint/)[1];
   delayed[name]=()=>resolve({ok:true,arrayBuffer:()=>Uint8Array.from(bytes(name)).buffer})
  })
 });
 canvas.getBoundingClientRect=()=>({width:240,height:130,left:0,top:0});
 canvas.addEventListener=(k,f)=>events[k]=f;canvas.setPointerCapture=()=>{};canvas.after=()=>{};
 const app=window.startSyrup(canvas,abort.signal);
 const old=app.material('gel'),latest=app.material('enamel');
 delayed.enamel();assert.equal(await latest,3.5);delayed.gel();assert.equal(await old,undefined);
 const capture=()=>canvas.getContext('2d').getImageData(0,0,240,130).data;
 tick(0);const baseline=capture();
 events.pointerdown({pointerId:1,button:0,clientX:40,clientY:65});
 events.pointerup({pointerId:1,clientX:185,clientY:65});tick(17);
 assert(delta(baseline,capture())>1);
 abort.abort();assert(closed);assert.equal(tick,null)
}
lifecycle().then(()=>console.log('PASS flow, conservation, rheology, optical pixels, input, load race & teardown'),e=>{console.error(e);process.exitCode=1});
