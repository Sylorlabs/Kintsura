import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const {instance: {exports: api}} = await WebAssembly.instantiate(readFileSync(process.argv[2]));
const {memory, living_contact, living_bridge} = api;
memory.grow(1);
const work = new Float64Array(memory.buffer);
const bytes=readFileSync(process.argv[3]);
const trace=new Float64Array(bytes.buffer,bytes.byteOffset,bytes.length/8);
let pos=0;
function take(count){
    assert(pos+count<=trace.length,'Truncated contact trace');
    pos+=count;
    return [...trace.subarray(pos-count,pos)];
}
for (let trial=0;trial<20;trial++) {
    const [n,m]=take(2),p=take(4),[contact,bridge]=take(2);
    const size=n*m*8;
    const a=take(size),b=take(size),local=take(size),left=take(size),right=take(size);
    const src = 8, dst = src + a.length + 1, peer = dst + a.length + 1;
    work.fill(NaN);
    work.set(p, 1);
    work.set(a, src);
    work.set(b, peer);
    assert.equal(living_contact(n, m, 8, src*8, dst*8), contact);
    assert.deepEqual([...work.slice(dst, dst+a.length)], local);
    assert.equal(living_bridge(n, m, p[0], p[1], dst*8, peer*8), bridge);
    assert.deepEqual([...work.slice(dst, dst+a.length)], left);
    assert.deepEqual([...work.slice(peer, peer+b.length)], right);
    assert.deepEqual([...work.slice(src, src+a.length)], a);
    assert.deepEqual([...work.slice(1, 1+p.length)], p);
    for (const index of [0, src-1, dst-1, peer-1, peer+b.length]) assert.ok(Number.isNaN(work[index]));
}
assert.equal(pos,trace.length);
console.log('Matched native and Wasm contact and bridge outputs for 20 cases');
