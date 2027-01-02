#!/bin/sh
set -eu
t=tools/experiments/spring
o=out/spring
kernel=${KERNEL:-zk/living}
compiler=${ARCHIMEDES:-"$PWD/out/toolchain-fields/archimedes"}
mkdir -p "$o/test"
cp sylor.mod "$o/test/"
cat "$kernel/physics.syl" zk/living/rule.syl zk/living/dispatch.syl "$kernel/batch.syl" tests/living_physics.syl "$t/water_check.syl" | sed 's/ @cabi_export//g; s/p: [*]f64,/p: @borrows *f64,/; s/src: [*]f64, dst: [*]f64/src: @borrows *f64, dst: @borrows_mut *f64/' > "$o/test/check.syl"
cat "$o/test/check.syl" "$t/water_native.syl" > "$o/test/native.syl"
cd "$o/test"
"$compiler" native.syl --target macos-arm64 --no-zagd --no-foreground-cache -o native
./native
"$compiler" check.syl --target wasm --wasm-exports water_check --no-zagd --no-foreground-cache -o check.wasm
node --input-type=module - <<'JS'
import fs from 'node:fs';
import assert from 'node:assert/strict';
const {instance:{exports:w}}=await WebAssembly.instantiate(fs.readFileSync('check.wasm'));
const native=fs.readFileSync('water.bin');
w.memory.grow(110);
let offset=0;
for(const hz of [30,60,120])for(let mode=0;mode<6;mode++) {
  const length=2313*8*3*hz;
  assert.equal(w.water_check(hz,mode,64,256,18752,37248,65536),0,'mode '+mode+' at '+hz+' Hz');
  const trace=Buffer.from(w.memory.buffer,65536,length);
  assert(trace.equals(native.subarray(offset,offset+length)),'Native/Wasm mismatch, mode '+mode+' at '+hz+' Hz');
  offset+=length;
}
assert.equal(offset,native.length);
console.log('Native/Wasm, forward/reverse traversal, propagation and decay passed.',offset,'trace bytes');
JS
