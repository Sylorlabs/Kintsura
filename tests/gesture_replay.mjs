import fs from 'node:fs';
import assert from 'node:assert/strict';
const {instance:{exports:w}}=await WebAssembly.instantiate(fs.readFileSync(process.argv[2]));
const native=fs.readFileSync(process.argv[3]);
w.memory.grow(30);
let offset=0;
const rates=process.argv[4]==="quick"?[60]:[30,60,120];
for(const hz of rates) for(const code of [...Array(14).keys(),65536+5,131072+3,256+3,512+5]) {
  const length=937*8*2*hz;
  assert.equal(w.gesture_replay(hz,code,64,256,7744,15232,65536),0,'kind '+code+' at '+hz+' Hz');
  const trace=Buffer.from(w.memory.buffer,65536,length);
  assert(trace.equals(native.subarray(offset,offset+length)),'Native/Wasm mismatch for '+code+' at '+hz+' Hz');
  offset+=length;
}
assert.equal(offset,native.length);
console.log('Exact native, Wasm, scalar, batch, awake and state parity.',offset,'bytes');
