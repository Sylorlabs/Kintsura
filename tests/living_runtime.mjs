// Exercise the actual compiled module. No mocks and no drawing in these timings.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Simulation,STEP,finish} from '../web/living/simulation.mjs';

const module=new WebAssembly.Module(fs.readFileSync(process.argv[2]||'out/greenhouse-site/app.wasm'));
const create=(n=32,m=12)=>new Simulation(new WebAssembly.Instance(module).exports,n,m);
const trace=(i,k)=>({
  aspect:2.25,tool:i%29<20?1:2,pressure:i%11/10,
  u0:.1+(i%12)/15,v0:.1+(k%4)/10,u:.1+((i+1)%12)/15,v:.2+(k%4)/10
});
const sim=create(), single=create(), wasm=sim.wasm;
// Exact boundaries matter to Sylor rules. Only a completed local tick
// advances the clock, even after eviction or a snapshot round trip.
{
  const x=create(5,5),y=create(5,5);
  const a=x.add('clock'),b=y.add('clock');
  for (let j=0;j<7200;j++) {
    if ([6,119,708,2345,3999].includes(j)) y.restore(b.id,x.snapshot(a.id));
    if (j===2197) {x.select(new Set());x.select(new Set([a]));}
    x.step(a,STEP);y.step(b,STEP);
    assert.equal(a.seconds,(j+1)*STEP);
    assert.equal(a.p[1],j*STEP);
    assert.equal(a.seconds,b.seconds);
    if(j%60===59)assert.deepEqual(a.read,b.read);
  }
  assert.equal(a.seconds,120);
  x.reset(a.id);
  for(let i=0;i<2;i++)x.step(a,STEP/2);
  y.restore(b.id,x.snapshot(a.id));
  let elapsed=STEP;
  for(let i=0;i<39;i++) {
    elapsed+=STEP;
    x.step(a,STEP);y.step(b,STEP);
    assert.equal(a.seconds,elapsed);
    assert.equal(a.seconds,b.seconds);
    assert.deepEqual(a.read,b.read);
  }
  const legacy=x.snapshot(a.id);
  delete legacy.variableClock;
  legacy.seconds=119.99999999999447;
  x.restore(a.id,legacy);
  x.step(a,STEP);
  assert.equal(a.p[1],legacy.seconds);
  assert.equal(a.seconds,legacy.seconds+STEP);
}
assert.equal(sim.batched,true);
assert.equal(wasm.plant_visible(-1,0,1,1,20,20),0);
assert.equal(wasm.plant_visible(-.99,0,1,1,20,20),1);
assert.equal(wasm.plant_ready(59,0),1);
assert.equal(wasm.plant_ready(59,1),0);
assert.equal(wasm.plant_ready(60,1),1);
assert.equal(wasm.plant_event(8,1,1,59,1),8);
assert.equal(wasm.plant_event(8,1,1,60,1),9);
assert.equal(wasm.plant_event(8,1,0,60,1),8);
assert.equal(wasm.plant_event(8,0,1,60,1),8);
assert.equal(wasm.plant_press(2,2,4.999,0),1);
assert.equal(wasm.plant_press(2,2,5,0),0);
assert.equal(wasm.plant_press(2,1,0,0),0);
assert.equal(wasm.plant_press(2,2,0,1),0);
assert.equal(wasm.plant_water(1,1),0);
assert.throws(()=>finish({radius:-1}));
assert.throws(()=>finish({kind:2.2}));
assert.throws(()=>finish({roughness:NaN}));
const entries=[];
const timings=[];
const ids=Array.from({length:100},(_,i)=>'grass-'+i);
for (const id of ids) entries.push(sim.add(id));
assert.throws(()=>sim.add(ids[0]),/unique/);
const copies=ids.map(id=>single.add(id));
const ticks=Number(process.env.KINTSURA_TICKS||180);
assert(ticks>=60);
for(let i=0;i<ticks;i++){
  const events=entries.map((r,k)=>i%12===k%12?trace(i,k):null);
  const start=performance.now();
  for(let k=0;k<100;k++) sim.step(entries[k],STEP,events[k]);
  if(i>=30) timings.push(performance.now()-start);
  // Different traversal, with a deliberate perturbation to just one control.
  for(let k=99;k>=0;k--) single.step(copies[k],STEP,k===7?null:events[k]);
}
for(let k=0;k<100;k++){
  assert.equal(entries[k].version,ticks);
  assert(entries[k].read.every(Number.isFinite));
  assert(entries[k].read.some((v,i)=>i%8===2 && v!==0));
  if(k===7) assert.notDeepEqual(entries[k].read,copies[k].read);
  else assert.deepEqual(entries[k].read,copies[k].read);
}
assert.equal(new Set(entries.map(r=>r.read[0])).size,100);
const colors=sim.snapshot(ids[0]);
const bytes=sim.bytes;
sim.remove(ids[0]);
const other=sim.add('new-id');
assert(other.read.every(v=>v===0));
assert.equal(sim.bytes,bytes);
assert.throws(()=>sim.restore('new-id',colors));
sim.remove('new-id');sim.add(ids[0]);sim.restore(ids[0],colors);
assert.deepEqual(sim.snapshot(ids[0]),colors);
assert.throws(()=>sim.step(other,0));

for (let shape=0;shape<=13;shape++) {
  const kind=shape+256*(shape%3);
  const reference=create(11,7), batch=create(11,7);
  reference.batched=false;
  const f={kind,wind:kind===1?0:-.813,gravity:.27,transfer:.42,stick:.12};
  const a=reference.add('r',f), b=batch.add('r',f);
  for (let j=0;j<125;j++) {
    const contact=j%7<5?trace(j,kind):null;
    reference.step(a,STEP,contact);
    batch.step(b,STEP,contact);
    assert.deepEqual(a.read,b.read,'Different material state, kind '+kind+' at tick '+j);
    assert.equal(a.awake,b.awake);
  }
}
timings.sort((a,b)=>a-b);
const pct=q=>timings[Math.ceil(q*timings.length)-1];
console.log(JSON.stringify({scope:'Wasm physics only, 100 independently moving controls',
  node:process.version,ticks,samples:timings.length,grid:[sim.cols,sim.rows],stateBytes:sim.bytes,
  p50_ms:pct(.5),p95_ms:pct(.95),p99_ms:pct(.99),worst_ms:pct(1),
  independence:'100 controls, 99 unchanged after one perturbation',scalarParity:'14 materials including law tags, exact'},null,2));
