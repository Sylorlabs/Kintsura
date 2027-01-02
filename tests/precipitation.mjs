// The native Sylor test owns inputs and physics assertions. Replay directly
// on the site's Wasm exports without reloading state between operations.
import {readFileSync,readSync} from 'node:fs';
import assert from 'node:assert/strict';

const {instance:{exports:api}}=await WebAssembly.instantiate(readFileSync(process.argv[2]));
const base=api.memory.grow(20)*65536;
const p=new Float64Array(api.memory.buffer,base+8,17);
const state=new Float64Array(api.memory.buffer,base+160,28048);
const packet=new Float64Array(api.memory.buffer,state.byteOffset+state.byteLength+16,131072);
const guards=[p,state,packet].flatMap(a=>[a.byteOffset-8,a.byteOffset+a.byteLength]);
const bytes=Buffer.from(api.memory.buffer);
for (const off of guards) bytes.writeDoubleLE(-947,off);
const native=Buffer.alloc(state.byteLength);
const header=Buffer.alloc(21*8), encoded=Buffer.alloc(packet.length);
let ops=0,ticks=0,peakRows=0,peakTile=0,records=0,largest=0,worst=0,relative=0,overflow=0;
let capAbovePane=false,goingLeft=false,mostPooled=0;
let label='start';
function take(target,n=target.length) {
    let offset=0;
    while (offset<n) {
        const got=readSync(0,target,offset,n-offset,null);
        if (!got) throw Error('Truncated native precipitation trace after '+label);
        offset+=got;
    }
}
function sameState(stage) {
    const live=bytes.subarray(state.byteOffset,state.byteOffset+state.byteLength);
    if(!native.equals(live)){
        let i=0;
        while(native[i]===live[i]) i++;
        const lane=Math.floor(i/8);
        throw Error(`${label} ${stage} lane ${lane}, native ${native.readDoubleLE(8*lane)}, Wasm ${state[lane]}`);
    }
}
for(;;) {
    take(header);
    const [mode,value,rows,n]=new Float64Array(header.buffer,header.byteOffset,4);
    if (mode===-1) break;
    ops++;
    if(mode===1) ticks++;
    label=`operation ${ops}, mode ${mode}, tick ${ticks}`;
    const inputs=header.subarray(32);
    bytes.set(inputs,p.byteOffset);
    assert.equal(api.living_precipitate(mode,p.byteOffset,state.byteOffset),value,label+' result');
    assert.ok(inputs.equals(bytes.subarray(p.byteOffset,p.byteOffset+p.byteLength)),label+' wrote parameters');
    take(native);
    sameState('after physics');
    assert.ok(state[44]>=0 && state[16]>=0,`${label} negative water, pooled ${state[44]}, total ${state[16]}`);
    assert.equal(api.living_beads(state.byteOffset,packet.byteOffset),rows,label+' packet height');
    sameState('after packing');
    for (const off of guards) assert.equal(bytes.readDoubleLE(off),-947,label+' overrun at '+off);
    if (!rows) {
        assert.equal(n,0);
        overflow++;
        continue;
    }
    assert.ok(rows>0 && rows<=128 && n>=12000 && Math.ceil(n/1024)===rows,label+' bad packet');
    take(encoded,n);
    for(let i=0;i<n;i++) if(packet[i]!==encoded[i])
        throw Error(`${label} atlas byte ${i}, native ${encoded[i]}, Wasm ${packet[i]}`);
    let size=3000;
    const starts=new Set();
    for(let i=64;i<64+16*state[1];i+=16) {
        const words=state[i+10]>=.008?3:state[i+5]>0||state[i+7]>0||state[i+9]>0?2:0;
        if(words) starts.add(size);
        size+=words;
    }
    for (let j=0;j<6000;j+=4) {
        const count=packet[j+2];
        if(packet[j]+256*packet[j+1]!==size || count>255)
            throw Error(`${label} invalid tile ${j/4}`);
        for(let j=0;j<count;j++) {
            const base=size*4+8*j;
            if(packet[base+6] && !starts.has(256*packet[base+6]+packet[base+7]))
                throw Error(label+' bad secondary shape pointer');
        }
        size+=2*count;
        if(mode===1) peakTile=Math.max(peakTile,count);
    }
    assert.equal(size*4,n,label+' tile references outside packet');
    if(mode===1) peakRows=Math.max(peakRows,rows);
    largest=Math.max(largest,state[1]);
    records+=state[1];
    const delta=Math.abs(state[5]-state[16]-state[6]-state[7]-state[8]-state[19]);
    worst=Math.max(worst,delta);
    relative=Math.max(relative,delta/Math.max(1,state[5]));
    mostPooled=Math.max(mostPooled,state[44]);
    for(let i=64;i<64+16*state[1];i+=16){
        if(state[i+1]<0) capAbovePane=true;
        if(state[i+4]<0) goingLeft=true;
    }
}
assert.equal(readSync(0,header,0,1,null),0,'Unexpected bytes after final marker');
assert.ok(ticks>0 && overflow===2,'Missing physics or packing rejection');
assert.ok(capAbovePane && goingLeft,'Missing signed off-screen arrival or leftward motion');
console.log(`Moisture parity · ${ops} operations, ${ticks} ticks, ${records} drops checked, exact binary64 state and atlas bytes`);
console.log(`Weather peaks · ${largest} drops, ${peakRows}/128 texture rows, ${peakTile}/255 references per tile, ${mostPooled.toFixed(2)} pooled`);
console.log(`Largest water residual · ${worst.toExponential(3)} absolute, ${relative.toExponential(3)} relative`);
