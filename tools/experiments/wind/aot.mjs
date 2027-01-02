// Optional single-threaded wasm2c comparison using the native host's copy protocol.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {meadow,sha256} from './trace.mjs';
import {output} from './lab.mjs';

const wabt=path.resolve(process.env.WABT||'out/native/wabt/wabt-1.0.42');
const rt=wabt+'/share/wabt/wasm2c';
const test=fileURLToPath(new URL('./aot.c',import.meta.url));
const wind=JSON.parse(fs.readFileSync(new URL('../../../tests/fixtures/meadow-wind.json',import.meta.url)));
process.chdir(fileURLToPath(output));
process.env.TMPDIR=process.cwd();
const field=meadow(new WebAssembly.Module(fs.readFileSync('original.wasm')),wind);
field.history();
const log=fs.openSync('trace.bin','w');
for (const r of field.controls) fs.writeSync(log,r.read);
for (let t=0;t<600;t++) {
  field.tick(t); // All contacts after the history use tool zero.
  for (const r of field.controls) fs.writeSync(log,r.p);
}
fs.closeSync(log);
for (const [name,symbol] of [['original','old'],['drift','new']]) {
  execFileSync(wabt+'/bin/wasm2c',[name+'.wasm','-o',symbol+'.c','-n',symbol]);
}
execFileSync(process.env.CC||'cc',['-O3','-ffp-contract=off','-std=gnu11','-DWASM_RT_USE_MMAP=0',
  '-DWASM_RT_MEMCHECK_BOUNDS_CHECK=1','-DWASM_RT_STACK_DEPTH_COUNT=1','-I'+wabt+'/include','-I'+rt,
  'old.c','new.c',test,rt+'/wasm-rt-impl.c',rt+'/wasm-rt-mem-impl.c','-I.','-o','check-aot']);
const results=execFileSync('./check-aot',{encoding:'utf8'});
fs.writeFileSync('aot.dat',results);
const digest=await field.fingerprint(612);
assert.equal(await sha256(fs.readFileSync('result.bin')),digest);
const rows=results.trim().split('\n').map(line=>line.split(' ').map(Number));
assert.equal(rows.length,2400);
console.log('WABT',execFileSync(wabt+'/bin/wasm2c',['--version'],{encoding:'utf8'}).trim(),digest);
for (const first of [true,false]) for (const [column,name] of [[2,'original'],[3,'drift']]) {
  const ms=rows.filter(r=>(r[1]<120)===first).map(r=>r[column]).sort((a,b)=>a-b);
  const q=p=>ms[Math.ceil(ms.length*p)-1];
  console.log(name,first?'painted120':'steady',{count:ms.length,p50:q(.5),p95:q(.95),p99:q(.99),max:q(1)});
}
