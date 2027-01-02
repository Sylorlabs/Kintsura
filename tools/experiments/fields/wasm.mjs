// Wasm host for the fixtures in archimedes-fields.patch.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const load = name => new WebAssembly.Module(readFileSync(name + '.wasm'));
const print = () => assert.fail('Unexpected print');
for (const name of ['shadow', 'flat', 'fields', 'wide']) {
  const instance = new WebAssembly.Instance(load(name), {
    env: {print_i32:print, print_u64:print, print_i64:print},
  });
  assert.equal(instance.exports.main(), 0, name);
}
const library = load('library');
assert.deepEqual(WebAssembly.Module.imports(library), []);
const {reading} = new WebAssembly.Instance(library).exports;
for (const i of [0,1,2,16,100,5,0,1]) assert.equal(reading(i), 2*i);
