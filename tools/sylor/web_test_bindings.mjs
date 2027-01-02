import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Simulation} from './simulation.mjs';
const {instance:{exports:wasm}}=await WebAssembly.instantiate(readFileSync('app.wasm'));
const sim=new Simulation(wasm);
const r=sim.add('test',{kind:2,backing:3,backing_roughness:.5});
for(const [field,lo,hi] of [['wind',-2,2],['weight',0,1],['adhesion',0,1],
                            ['backing_roughness',0,1],['radius',.01,1],['recovery',.1,3]]) {
  for(const [value,expected] of [[7,hi],[-5,lo]]) {
    assert(sim.applyBinding('test',field,'strength',value));
    assert.equal(r.recipe[field],expected);
    r.awake=r.dirty=false;
    assert.equal(sim.applyBinding('test',field,'strength',value*2),false);
    assert(!r.awake && !r.dirty);
  }
}
for(const [field,name] of [['wind','absent'],['depth','strength'],['unknown','strength']])
  assert.throws(()=>sim.applyBinding('test',field,name,1),/Invalid material binding/);
