// Replay synthetic clocks and optional saved rAF traces through the real
// scheduler, without a GPU. The mock material stays awake on every tick.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const root=path.resolve(process.argv[2]||'out/meadow-site');
const get=name=>import(pathToFileURL(path.join(root,name+'.mjs')));
const {Kintsura}=await get('kit');
const {Metrics}=await get('metrics');
const {STEP}=await get('simulation');

function play(times) {
  let updates=0, last=0, max=0, multiple=0, rerenders=0;
  const stats=new Metrics();
  const layer={
    update(dt) {
      assert.equal(dt,1/60);
      ++kit.sim.steps;
      return true;
    },
    draw(){
      const count=kit.sim.steps-last;
      if(count) {
        ++stats.drawn;
        max=Math.max(count,max);
        multiple+=+(count>1);
        last+=count;
      } else rerenders++;
    }, activeItems:[{record:{awake:true}}]
  };
  const kit={signal:{aborted:false},sim:{steps:0},previous:null,metrics:stats,
    activeLayers:[layer],connections:[],remainder:0,wake(){},
    options:{beforeStep(){updates++}}};
  for (const t of times) {
    Kintsura.prototype.tick.call(kit,t);
    // No frame-rate conversion, rounding or stall can throw away time.
    const elapsed=(t-times[0])*.001+STEP;
    assert(Math.abs(kit.remainder+updates*STEP-elapsed)<1e-9);
    assert(kit.remainder>=-.431*STEP);
  }
  assert.equal(last,updates);
  assert.equal(stats.drawn+rerenders,times.length);
  return {callbacks:times.length,updates,draws:stats.drawn,max,multiple,
    remainder:Math.round(kit.remainder*1e6)*.001};
}
for(const rate of [30,60,72,75,90,120,144,165,240]) {
  const times=Array.from({length:rate*120+1},(_,n)=>n*1000/rate);
  const raw=play(times);
  const quantized=play(times.map(Math.round));
  for(const r of [raw,quantized]) {
    assert.equal(r.updates,7201);
    if(rate>=60) assert.equal(r.draws,7201);
    assert(r.max<=Math.ceil(60/rate));
  }
  console.log(rate,'Hz',quantized);
}
// A genuinely late callback can do several steps, with a bounded amount
// of work in that callback and the full remaining debt on later callbacks.
const delayed=play([0,300,...Array.from({length:12},(_,n)=>300+(n+1)*1000/60)]);
assert.equal(delayed.max,6);
assert.equal(delayed.updates,31);
assert(Math.abs(delayed.remainder)<1e-6);
for(const file of process.argv.slice(3)) {
  const {trace,summary}=JSON.parse(await fs.readFile(file,'utf8'));
  const replay=play(trace.frames.map(f=>f[0]));
  console.log(file,{original:summary.rendered,replay});
}
