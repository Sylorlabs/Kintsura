import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const load=path=>new WebAssembly.Instance(new WebAssembly.Module(readFileSync(path))).exports;
const api=load(process.argv[2]);
assert.equal(api.memory,undefined);
for(let i=0;i<129;i++) assert.equal(api['item'+i](),i);
for(const n of [28,129]) assert.equal(api['many'+n](...Array.from({length:n},(_,i)=>i)),n*(n-1)/2);
assert.equal(load(process.argv[3]).scale(-3.5),-12.5);
console.log('Matched mixed signatures, large function indices and local imports');
