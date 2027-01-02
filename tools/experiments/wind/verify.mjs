// Differential checks use the production host and independently compiled modules.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Simulation, STEP} from '../../../web/living/simulation.mjs';
import {meadow,pins} from './trace.mjs';
import {output} from './lab.mjs';

const root=new URL('../../../',import.meta.url);
const read=path=>fs.readFileSync(new URL(path,root));
const load=name=>new WebAssembly.Module(fs.readFileSync(new URL(name+'.wasm',output)));
const wind=JSON.parse(read('tests/fixtures/meadow-wind.json'));
const ticks=Number(process.env.TICKS||600),scalarTicks=Number(process.env.SCALAR_TICKS||120);
assert(Number.isSafeInteger(ticks) && ticks>=120 && Number.isSafeInteger(scalarTicks) && scalarTicks>=120 && scalarTicks<=ticks);
const bytes=view=>Buffer.from(view.buffer,view.byteOffset,view.byteLength);
function compare(x,y,where) {
  if (x.awake!==y.awake || x.version!==y.version || x.seconds!==y.seconds || !bytes(x.read).equals(bytes(y.read))) {
    const i=x.read.findIndex((v,i)=>!Object.is(v,y.read[i]));
    if (i!==-1) assert.equal(x.read[i],y.read[i],where+' index '+i);
    throw Error(where+' state, clock or wake mismatch');
  }
}

let seed=0x51f1712;
function rand() {
  seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
  return (seed>>>0)/4294967296;
}
const edges=[-3,-2,-1.6,-1,-.01,-Number.MIN_VALUE,-0,0,Number.MIN_VALUE,.01,1,1.6,2,3];
let randomCells=0;
// Exercise untouched, stroked, dripping, tagged and coupled fields,
// including odd widths where reciprocal multiplication is inexact.
for (const suffix of ['','-afterglow','-gesture','-contact']) {
  const old=load('original'+suffix),candidate=load('drift'+suffix);
  assert.deepEqual(WebAssembly.Module.exports(old),WebAssembly.Module.exports(candidate));
  for (let k=0;k<512;k++) {
    const n=[1,2,3,7,31,32,33,64][k%8],m=1+Math.floor(rand()*11);
    const kind=k%9===0?(k%14)+256:Math.floor(k/8)%2?0:5;
    const f={kind,gravity:k%11===0 ? .3 : 0,transfer:k%13===0 ? .9 : 0,stick:rand(),
      recovery:[.1,3,.1+rand()*2.9][k%3]};
    const coupled=suffix==='-contact';
    if (coupled) Object.assign(f,{weight:.2,adhesion:.32,exchange:.6});
    const source=Float64Array.from({length:n*m*8},(_,i)=>{
      if (i%8<2) return 2*rand()-1;
      if (i%8<4) return 100*rand()-50;
      if (rand()<.15) return i%8===5?0:-0;
      return i%8===7?3*rand()-1:rand();
    });
    const contact=k%5?null:{u0:rand(),v0:rand(),u:rand(),v:rand(),aspect:1+rand(),pressure:rand(),tool:k%3};
    const breeze=k%4===3?rand()*4-2:edges[Math.floor(k/4)%edges.length];
    const dt=[1/240,1/120,STEP,1/30][Math.floor(k/8)%4];
    function run(module,scalar=false) {
      const sim=new Simulation(new WebAssembly.Instance(module).exports,n,m);
      if (scalar) sim.batched=false;
      const r=sim.add('sample',f,[0,65535,123][k%3]);
      r.seconds=[0,STEP,12345,9e8][k%4];
      r.read.set(source);
      r.write.fill(NaN);
      sim.step(r,dt,contact,breeze);
      assert(r.read.every(Number.isFinite));
      if (!coupled) assert(bytes(r.write).equals(bytes(source)),'Source field was modified');
      return r;
    }
    const a=run(old),b=run(candidate);
    compare(a,b,suffix+' batch case '+k);
    // The optional second pass uses module memory. Its composite results
    // compare with stock, while the three other suites also check scalar.
    if (!coupled) compare(run(old,true),b,suffix+' scalar case '+k);
    randomCells+=n*m;
  }
}
console.log('Random field parity',randomCells,'cells across 2,048 fields');

// Two inherited distinctions. The scalar still-air shortcut returns +0
// for motion at rest. The scalar coat adds +0 even to an untouched -0 tip.
// The batch retains -0 in these cases. Check each original behaviour.
for (const breeze of edges) for (const tip of [0,-0]) {
  function signed(name,scalar) {
    const sim=new Simulation(new WebAssembly.Instance(load(name)).exports,1,1);
    sim.batched=!scalar;
    const r=sim.add('zeros');
    r.read.set([0,0,-0,-0,-0,tip,-0,-0]);
    sim.step(r,STEP,null,breeze);
    return r;
  }
  const a=signed('original',false),b=signed('drift',false);
  const x=signed('original',true),y=signed('drift',true);
  compare(a,b,'signed zero batch');
  compare(x,y,'signed zero scalar');
  assert.equal(b.awake,y.awake);
  for (let i=0;i<8;i++) {
    if ((breeze===0 && (i===2 || i===3)) || (i===5 && Object.is(tip,-0))) {
      assert.equal(b.read[i],-0);
      assert.equal(y.read[i],0);
    } else assert.equal(b.read[i],y.read[i]);
  }
}
for (const name of ['original','drift']) {
  const api=new WebAssembly.Instance(load(name)).exports;
  const data=new Float64Array(api.memory.buffer);
  const values=Float64Array.of(-0,1,2,3,-0,0,-0,.5);
  data.set(values,32);
  data[8+12]=2;
  for (const dt of [-1,-0,0]) {
    data[8]=dt;
    data.fill(NaN,40,48);
    assert.equal(api.advance_surface(0,0,1,1,64,256,320),1);
    assert(bytes(values).equals(bytes(data.subarray(40,48))));
  }
}
console.log('Signed zero, extreme wind and nonpositive dt checks passed');

for (const [cols,rows] of [[1,65536],[65536,1],[65535,1],[256,256]]) {
  function large(name,scalar=false) {
    const sim=new Simulation(new WebAssembly.Instance(load(name)).exports,cols,rows);
    sim.batched=!scalar;
    const r=sim.add('large',{kind:5});
    r.write.fill(NaN);
    sim.step(r,STEP,null,-2);
    assert(r.read.every(Number.isFinite));
    return r;
  }
  const fast=large('drift');
  compare(large('original'),fast,'large batch');
  compare(large('original',true),fast,'large scalar');
}
console.log('Maximum-size and odd-width fields passed');

const original=meadow(load('original'),wind);
const folded=meadow(load('folded'),wind);
const drift=meadow(load('drift'),wind);
const scalar=meadow(load('original'),wind,true);
for (const field of [original,folded,drift,scalar]) field.history();
for (let t=0;t<=ticks;t++) {
  const group=t<=scalarTicks?[original,folded,drift,scalar]:[original,folded,drift];
  for (const field of group) if (t) field.tick(t-1);
  for (let i=0;i<100;i++) {
    const label=' tick '+t+' control '+(i+1);
    compare(original.controls[i],drift.controls[i],'drift'+label);
    compare(original.controls[i],folded.controls[i],'folded'+label);
    if (t<=scalarTicks) compare(scalar.controls[i],drift.controls[i],'scalar'+label);
  }
  if (pins[t] || t===ticks) {
    const digest=await drift.fingerprint(t+12);
    if (pins[t]) assert.equal(digest,pins[t]);
    console.log('Meadow tick',t,digest);
  }
}
console.log('100 controls × 384 roots × 8 lanes, every tick', {ticks,scalarTicks});
