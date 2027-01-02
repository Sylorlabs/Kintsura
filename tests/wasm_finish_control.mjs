// Read an explicitly compiled portable model; no host imports, UI or server.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const bytes = readFileSync(process.argv[2]);
assert(bytes.length <= 1024 * 1024, 'unexpectedly large finish module');
const module = new WebAssembly.Module(bytes);
assert.deepEqual(WebAssembly.Module.imports(module), []);
assert.deepEqual(WebAssembly.Module.exports(module).map(({name, kind}) => name + ':' + kind).sort(),
    ['finish_reduce:function', 'finish_roughness:function']);

// The host export descriptors contain names/kinds, not complete types or
// unexported memory. Independently inspect the bounded core-module sections.
function reader(data) {
    let offset = 0;
    const remaining = () => data.length - offset;
    function byte() {
        assert(remaining() > 0, 'truncated section');
        return data[offset++];
    }
    function u32() {
        let value = 0;
        for (let i = 0; i < 5; ++i) {
            const b = byte();
            assert(i < 4 || b <= 15, 'invalid u32');
            value += (b & 127) * 2 ** (7*i);
            if (!(b & 128)) return value;
        }
        assert.fail('unterminated u32');
    }
    function take(count) {
        assert(Number.isSafeInteger(count) && count >= 0 && count <= remaining(),
            'invalid payload length');
        const part = data.subarray(offset, offset+count);
        offset += count;
        return part;
    }
    function vector(item) {
        const count = u32();
        assert(count <= remaining(), 'invalid vector count');
        const values = [];
        for (let i = 0; i < count; ++i) values.push(item());
        return values;
    }
    const done = () => assert.equal(remaining(), 0, 'unexpected section tail');
    return {byte, u32, take, vector, done, remaining};
}
assert.deepEqual([...bytes.subarray(0, 8)], [0, 97, 115, 109, 1, 0, 0, 0]);
const stream = reader(bytes.subarray(8));
const sections = new Map();
while (stream.remaining()) {
    const id = stream.byte();
    const payload = stream.take(stream.u32());
    if ([1,3,5,7].includes(id)) {
        assert(!sections.has(id), 'duplicate section');
        sections.set(id, payload);
    }
}
for (const id of [1,3,7]) assert(sections.has(id), 'missing function metadata');
if (sections.has(5)) {
    const memory = reader(sections.get(5));
    assert.equal(memory.u32(), 0, 'unexpected defined linear memory');
    memory.done();
}
const typesReader = reader(sections.get(1));
const types = typesReader.vector(() => {
    assert.equal(typesReader.byte(), 0x60, 'unexpected non-function type');
    return [typesReader.vector(typesReader.byte), typesReader.vector(typesReader.byte)];
});
typesReader.done();
const functionsReader = reader(sections.get(3));
const functionTypes = functionsReader.vector(functionsReader.u32);
functionsReader.done();
const exportsReader = reader(sections.get(7));
const descriptors = exportsReader.vector(() => ({
    name: exportsReader.take(exportsReader.u32()).toString('utf8'),
    kind: exportsReader.byte(),
    index: exportsReader.u32(),
}));
exportsReader.done();
assert.equal(descriptors.length, 2);
const signatures = {
    finish_reduce: [[0x7f,0x7f,0x7f], [0x7f]],
    finish_roughness: [[0x7f], [0x7c]],
};
for (const {name, kind, index} of descriptors) {
    assert(Object.hasOwn(signatures, name));
    assert.equal(kind, 0);
    // No imported functions, hence the index refers directly to section 3.
    assert(index < functionTypes.length);
    assert.deepEqual(types[functionTypes[index]], signatures[name]);
}

const api = new WebAssembly.Instance(module).exports;
const cap = n => Math.max(0, Math.min(100, n));
function expected(value, action, amount) {
    const v = cap(value);
    return [v, cap(amount), cap(v+1), cap(v-1), 0, 100, 50][action] ?? v;
}
const values = [-2147483648, -20, -1, 0, 1, 50, 99, 100, 101, 200, 2147483647];
for (const value of values) {
    assert.equal(api.finish_roughness(value), (16+cap(value))/128);
    for (const action of [-1, 0, 1, 2, 3, 4, 5, 6, 7]) {
        for (const amount of values) {
            assert.equal(api.finish_reduce(value, action, amount), expected(value, action, amount));
        }
    }
}
console.log('Exact portable finish model exports and boundary semantics');
