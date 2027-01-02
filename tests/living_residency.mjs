// Exercise exact cold-state storage against a permanently resident control
// and a 1000-row replay. The input file is the built Glasshouse application.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Simulation, STEP} from '../web/living/simulation.mjs';
const mod=new WebAssembly.Module(fs.readFileSync(process.argv[2]||'out/greenhouse-site/app.wasm'));
const create=(x,y)=>new Simulation(new WebAssembly.Instance(mod).exports,x,y);
function same(a,b) {
  assert.equal(a.seconds,b.seconds);
  assert.deepEqual(new Uint8Array(a.values.buffer),new Uint8Array(b.values.buffer));
}
const samples=[-0,1,-.4,Number.MAX_VALUE,Number.MIN_VALUE,-Number.MIN_VALUE,-7e43];
for (const [cols,rows] of [[1,1],[4,2],[3,3],[17,13],[32,12]]) {
  const sim=create(cols,rows);
  const a=sim.add('a'),b=sim.add('b',{},undefined,true);
  for (let n=0;n<=sim.size;n+=n<70?1:37) {
    for(let j=0;j<sim.size;j++) a.read[j]=(j*31)%sim.size<n ? samples[j%samples.length] : 0;
    a.read[sim.size-1]=-0;
    const state=sim.snapshot('a');
    sim.select(new Set([b]));
    assert.equal(sim.highWater,1);
    assert.equal(sim.savedCount,1);
    assert(sim.savedBytes<=sim.size*8);
    const bytes=sim.bytes;
    same(sim.snapshot('a'),state);
    assert(Object.is(sim.sample('a',1,1).memory,-0));
    assert.equal(bytes,sim.bytes);
    sim.reset('a');assert.equal(sim.savedCount,0);
    sim.restore('a',state);
    assert.equal(sim.bytes,bytes);
    assert.equal(sim.savedCount,1);
    sim.select(new Set([a]));
    same(sim.snapshot('a'),state);
    assert.equal(sim.savedBytes,0);
  }
  a.read.fill(.51);
  sim.park(a);
  assert.equal(sim.savedBytes,sim.size*8);
  sim.get('a').read[0]=.9;
  sim.resume(a);
  assert.equal(a.read[0],.9);
  sim.remove('a');sim.remove('b');
  assert.equal(sim.bytes,sim.wasm.memory.buffer.byteLength);
  assert.equal(sim.savedCount,0);
  assert.throws(()=>sim.resume(a));
}
const s=create(),ref=create();
const cold=[],warm=[],times=[];
const total=1000,width=8;
for(let i=0;i<total;i++){
  const key='leaf-'+i,recipe={wind:(i%23-11)/7,stick:.21};
  cold.push(s.add(key,recipe,undefined,true));
  warm.push(ref.add(key,recipe));
}
const switchPage=i=>{
  const needed=new Set(cold.slice(i,i+width));
  const start=performance.now();s.select(needed);
  times.push(performance.now()-start);
};
for(let i=0;i<total;i+=width){
  switchPage(i);
  for(let j=i;j<i+width;j++){
    for(let t=0;t<13;t++){
      const stroke=(t%5===0 && j%3===0) ?
        {aspect:3.24,u0:.13,u:.19+j%11*.053,v0:.12,v:.31+t*.01,pressure:.71,tool:1}:null;
      s.step(cold[j],STEP,stroke);
      ref.step(warm[j],STEP,stroke);
    }
  }
}
const saved=s.savedBytes;
const uncompressed=s.savedCount*s.size*8;
assert.equal(s.highWater,width);
assert(s.savedCount>900);
assert(saved<.6*uncompressed);
for(let j=0;j<total;j++){
  same(s.snapshot(cold[j].id),ref.snapshot(warm[j].id));
  assert.equal(s.fraction(cold[j].id,5),ref.fraction(warm[j].id,5));
}
assert.equal(saved,s.savedBytes);
for(let i=total-width;i>=0;i-=width) {
  switchPage(i);
  for(let j=i;j<i+width;j++) {
    const wind=-cold[j].recipe.wind;
    s.step(cold[j],STEP,null,wind);ref.step(warm[j],STEP,null,wind);
    same(s.snapshot(cold[j].id),ref.snapshot(warm[j].id));
  }
}
const high=s.highWater;
const bytes=s.bytes;
for (const r of cold) s.remove(r.id);
assert.equal(s.savedCount,0);assert.equal(s.savedBytes,0);
assert.equal(s.resident.size,0);assert.equal(s.free.length,width);
times.sort((a,b)=>a-b);
const pct=q=>times[Math.ceil(q*times.length)-1];
console.log(JSON.stringify({scope:'Wasm and JS simulation payloads, 1000 visited controls, 8 visible',
  node:process.version,high,archivedAfterForward:saved,uncompressedAfterForward:uncompressed,
  eagerBytes:ref.bytes,workingBytes:s.bytes,totalAfterReverse:bytes,slotSwitchMs:{p50:pct(.5),p99:pct(.99),max:pct(1)},
  parity:'every lane, every ID after first traversal and again after wind reversal'},null,2));
