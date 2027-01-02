import assert from 'node:assert/strict'; import {readFileSync} from 'node:fs';
const bytes=readFileSync(process.argv[2]);
const lib=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
assert.equal(lib.probe(-1.25),1.25);
assert.equal(lib.probe(1.25),.25);
assert.equal(lib.texture(0,0),0);
assert.equal(lib.texture(.25,-.5),lib.texture(251.25,250.5));
assert(lib.texture(.25,-.5)>=1 && lib.texture(.25,-.5)<=2);
assert(!Object.keys(lib).some(name=>name.startsWith('fx_')));
