// Exercise the WebAssembly ABI as the website does, without any host imports.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const module = new WebAssembly.Module(readFileSync(process.argv[2]));
assert.deepEqual(WebAssembly.Module.imports(module), []);
const api = new WebAssembly.Instance(module).exports;
assert.equal(api.main, undefined);
assert.equal(api.twice, undefined);
for (let repeat = 0; repeat < 10; ++repeat) {
    assert.deepEqual([0, 1, 2, 3, 4].map(api.bytes), [0, 3, 6, 3, 21]);
    assert.deepEqual([-1, 0, 1, 1.5, 3.5, 4, 5].map(api.branches), [-1, 0, 0, 1, 1, 0, -1]);
    assert.deepEqual([-3, 0, 3].map(api.scope), [3, 0, 6]);
    assert.deepEqual([100, 4, 5, 0].map(api.iterate), [36, 4, 9, 0]);
    assert.deepEqual([3.125, -0.75, -3.875].map(api.convert), [0.25, -1.5, -1.75]);
    assert.deepEqual([0, 100, 95].map(api.guarded), [1, 3, 2]);
}

assert.equal(api.memory.buffer.byteLength, 65536);
api.memory.grow(1);
const words = new Float64Array(api.memory.buffer);
words.fill(NaN);
const input = 8;
const count = 4600;
const output = 8192; // second 64 KiB page
for (let i = 0; i < count; ++i) words[input+i] = 0.25 - 0.75*i;
assert.equal(api.batch(count, 8*input, 8*output), count);
for (let i = 0; i < count; ++i) {
    assert.equal(words[input+i], 0.25 - 0.75*i);
    assert.equal(words[output+i], 0.5 - 0.5*i);
}
assert.ok(Number.isNaN(words[output-1]) && Number.isNaN(words[output+count]));
assert.throws(() => api.batch(1, words.byteLength, 0), WebAssembly.RuntimeError);
assert.throws(() => api.batch(1, 0, words.byteLength), WebAssembly.RuntimeError);
assert.equal(new WebAssembly.Instance(module).exports.memory.buffer.byteLength, 65536);
