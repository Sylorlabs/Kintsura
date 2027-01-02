// Replay a deterministic contact against the same compiled Sylor as the page.
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
const [directory]=process.argv.slice(2);
const {id,recipe,material,bindings=[],stages,start,end,sample:point=end,aspect,cols,rows,
  drops,overrides,summary}=JSON.parse(fs.readFileSync(0,'utf-8'));
const {Simulation,STEP}=await import(pathToFileURL(path.resolve(directory,'simulation.mjs')));
const {instance}=await WebAssembly.instantiate(fs.readFileSync(path.join(directory,'app.wasm')),{});
const sim=new Simulation(instance.exports,cols,rows);
const r=sim.add(id,recipe);
for (const b of bindings) sim.applyBinding(id,b.field,b.handler,b.initial);
if(overrides)sim.configure(id,overrides);
if(drops)sim.placeDrops(id,drops);
else if(r.recipe.rain)sim.rainStep(r,0);
const isGlass=(r.recipe.kind&255)===11;
const events={firstMerge:null,firstRelease:null,firstStop:null,firstRunoff:null,firstSatellite:null};
let waterError=0;
const first=(key,value,tick)=>{
  if(events[key]===null && value>0)events[key]={tick,seconds:tick*STEP};
};
function observe(tick) {
  const m=r.beads;
  if(!m)return;
  first('firstMerge',m[9],tick);first('firstRelease',m[10],tick);
  first('firstStop',m[11],tick);first('firstRunoff',m[6],tick);first('firstSatellite',m[12],tick);
  waterError=Math.max(waterError,Math.abs(m[5]-m[6]-m[7]-m[8]-m[16]-m[19])/Math.max(1,m[5]));
}
const mix=(a,b,t)=>a+(b-a)*t;
function sample(t) {
  return {tick:t,seconds:isGlass?t*STEP:r.seconds,awake:!!(r.awake||r.runningRain),coverage:sim.fraction(id),
    ...(isGlass?{water:sim.rainfall(id)}:{}),
    wetness:sim.fraction(id,6),tips:sim.fraction(id,5),end:sim.sample(id,...end),
    sample:sim.sample(id,...point)};
}
const trace=[{stage:0,...sample(0)}];
let t=0;
for (const [index,stage] of stages.entries()) {
  const {ticks,start:a,end:b,pressure,tool}=stage;
  for (let i=1;i<=ticks;i++) {
    const stroke=stage.rest?null:{u0:mix(a[0],b[0],(i-1)/ticks),v0:mix(a[1],b[1],(i-1)/ticks),
      u:mix(a[0],b[0],i/ticks),v:mix(a[1],b[1],i/ticks),aspect,pressure,tool};
    if (r.awake || stroke || 'keep-time' in recipe) sim.step(r,STEP,stroke);
    else if (r.runningRain || (r.recipe.rain && !r.beads?.[47])) sim.rainStep(r,STEP);
    t++;
    if(isGlass)observe(t);
    if (!summary && (i===1 || i===ticks || t%15===0)) trace.push({stage:index+1,...sample(t)});
  }
}
const water=isGlass?{events,maximumRelativeWaterError:waterError}:{};
const output=summary?
  {id,material,ticks:t,seconds:t*STEP,...water,...(isGlass?{water:sim.rainfall(id)}:{final:sample(t)})}:
  {id,material,recipe:r.recipe,start,end,point,stages,trace,...water};
console.log(JSON.stringify(output,null,2));
