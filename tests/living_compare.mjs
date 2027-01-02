// Rotating paired comparison. Run separately from graphics and builds.
// node tests/living_compare.mjs baseline.wasm candidate.wasm
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {Simulation,STEP} from '../web/living/simulation.mjs';
const paths=process.argv.slice(2);
assert.equal(paths.length,2,'Pass two matching compiled applications');
const bytes=paths.map(p=>fs.readFileSync(p));
const modules=bytes.map(b=>new WebAssembly.Module(b));
const groups=modules.map(mod=>{
  const sim=new Simulation(new WebAssembly.Instance(mod).exports);
  sim.reserve(100);
  const controls=Array.from({length:100},(_,i)=>sim.add('patch-'+i,{wind:.28+i*.0077}));
  return {sim,controls};
});
const frames=Number(process.env.SAMPLES||240), repeats=Number(process.env.REPEATS||6);
const quant=times=>{
  const sorted=Array.from(times).sort((a,b)=>a-b);
  const q=value=>+sorted[Math.ceil(sorted.length*value)-1].toFixed(5);
  return {p50:q(.5),p95:q(.95),p99:q(.99),worst:q(1)};
};
const traces=Array.from({length:frames},(_,i)=>{
  const u=(i%60)/60;
  return {u0:u-1/60,u,v0:.35,v:.38,aspect:1.9,pressure:.9,tool:(i/60|0)%3};
});
function run({sim,controls},pass){
  const times=new Float64Array(frames);
  for(let frame=0;frame<frames;frame++){
    const sign=(frame%120<55?1:-1);
    const begin=performance.now();
    for(let j=0;j<100;j++){
      const r=controls[j],seen=(j+frame)%13===0 && frame%120<86;
      sim.step(r,STEP,seen?traces[frame]:null,r.recipe.wind*sign);
    }
    times[frame]=performance.now()-begin;
  }
  return times;
}
const results=[], pool=[[],[]];
for(let pass=-1;pass<repeats;pass++){
  const order=pass%2?[0,1]:[1,0];
  const row=[];
  for(const k of order){
    const times=run(groups[k],pass);
    row[k]=quant(times);
    if(pass>=0) pool[k].push(...times);
  }
  for(let i=0;i<100;i++) {
    const a=groups[0].controls[i], b=groups[1].controls[i];
    assert.equal(a.awake,b.awake);
    assert.deepEqual(a.read,b.read,'Different state in '+i+' after pass '+pass);
  }
  if(pass>=0) results.push({order,baseline:row[0],candidate:row[1]});
}
console.log(JSON.stringify({node:process.version,sha256:bytes.map(b=>createHash('sha256').update(b).digest('hex')),
  controls:100,cells:384,samples:frames*repeats,results,pooled:pool.map(quant)},null,2));
