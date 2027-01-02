import fs from 'node:fs';
import assert from 'node:assert/strict';
const [moduleName,source,reference]=process.argv.slice(2);
const input=fs.readFileSync(source);
const api=new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(moduleName))).exports;
const size=input.length;
assert(size>=7556*8);
const base=api.memory.grow(Math.ceil(3*size/65536))*65536;
Buffer.from(api.memory.buffer,base,size).set(input);
assert.equal(api.check_wind(size/8,base,base+size,base+2*size),size/8);
const native=fs.readFileSync(reference);
assert.equal(native.length,size);
for(const i of [1,2]){
  const actual=Buffer.from(api.memory.buffer,base+i*size,size);
  if(!native.equals(actual)){
    let j=0;
    while(native[j]===actual[j]) j++;
    throw Error('Wasm lane '+i+' differs at phase '+input.readDoubleLE(j&~7));
  }
}
console.log('Exact native and Wasm scalar and folded wind, including signed zero.',size/8,'phases');
