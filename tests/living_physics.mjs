// Native snapshots come from physics_checks.syl. Check every output lane,
// the wake bit and the read-only input region in unshared WebAssembly memory.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const [modulePath] = process.argv.slice(2);
const {instance: {exports: api}} = await WebAssembly.instantiate(readFileSync(modulePath));
const {memory, advance_surface} = api;
const data = new Float64Array(memory.buffer);
const bytes=readFileSync(process.argv[3]);
const trace=new Float64Array(bytes.buffer,bytes.byteOffset,bytes.length/8);
let pos=0;
function take(count) {
    assert(pos+count<=trace.length, 'Truncated native trace');
    pos+=count;
    return [...trace.subarray(pos-count,pos)];
}
for (let step=0;step<378;step++) {
    const [kind,tool,n,m,awake]=take(5);
    const params=take(17),src=take(8*n*m),dst=take(8*n*m);
    const p = 4, input = p + params.length, output = input + src.length;
    data.fill(NaN);
    data.set(params, p);
    data.set(src, input);
    const result = advance_surface(kind, tool, n, m, p * 8, input * 8, output * 8);
    assert.equal(awake, result);
    assert.deepEqual([...data.slice(p, input)], params);
    assert.deepEqual([...data.slice(input, output)], src);
    for (let i = 0; i < dst.length; ++i) {
        const actual = data[output+i];
        assert.ok(Object.is(actual, dst[i]),
            `kind ${kind} tool ${tool} value ${i}: expected ${dst[i]}, got ${actual}`);
    }
    assert.ok(Number.isNaN(data[output+dst.length]));
}
assert.equal(pos,trace.length);
console.log('Matched 378 native and Wasm updates including paused grids and read-only inputs');
