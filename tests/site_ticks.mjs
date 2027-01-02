// Golden states for the browser timing trace, using the native editor's
// integer clock and the public Wasm entry point without the browser scheduler.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const [folder='out/meadow-site',limit='120',clock='fixed']=process.argv.slice(2);
const wind=JSON.parse(readFileSync(new URL('./fixtures/meadow-wind.json',import.meta.url)));
const html=readFileSync(join(folder,'index.html'),'utf8');
const controls=[...html.matchAll(/<button [^>]*data-kid="[^"]+"[^>]*>/g)].map(m=>
  Object.fromEntries([...m[0].matchAll(/data-(\w+)="([^"]+)"/g)].map(a=>[a[1],a[2]])));
const {instance:{exports:wasm}}=await WebAssembly.instantiate(readFileSync(join(folder,'app.wasm')));
const p=4,src=p+17,words=32*12*8,dst=src+words;
const a=new Float64Array(wasm.memory.buffer), step=1/60;
assert.equal(controls.length,100);
assert(['fixed','accumulated'].includes(clock));
assert([120,7200].includes(+limit));
const checks=new Map([[120,createHash('sha256')],[7200,createHash('sha256')]]);
for (const [i,control] of controls.entries()) {
  assert.equal(control.kind,'0');
  assert.equal(control.kid,String(i+1));
  let seed=2166136261;
  for (const ch of control.kid) seed=Math.imul(seed^ch.codePointAt(0),16777619);
  a.fill(0,p,dst+words);
  a[p]=step;
  a[p+2]=(seed>>>0)%65535+1;
  a.set([control.recovery,control.stick,control.gravity,control.transfer],p+13);
  let read=src, write=dst;
  for(let j=-12;j<+limit;j++) {
    if(clock==='fixed')a[p+1]=(j+12)*step;
    const t=j%600, cycle=Math.floor(j/600), n=t<150?t:299-t;
    const row=Math.floor(n/15);
    a[p+12]=j<0?.28+i*.006:(.36+i*.0061)*wind[t];
    function stroke(x,y,u,v,pressure) {
      const aspect=121/65;
      a.set([x,y,u,v,aspect,control.radius,(u-x)*aspect/step,(v-y)/step,pressure],p+3);
    }
    if (j<0) {
      const u=.15+((i*37+j+12)%67)*.01, v=.15+((i*43+j+12)%71)*.01;
      stroke(u-.01,v-.01,u,v,.24+i*.007);
    } else if(t<300 && i===10*row+(row+cycle*3)%10) {
      const u=.05+.06*(n%15),v=.18+.04*(n%15),sign=t<150?1:-1;
      stroke(u-sign*.06,v-sign*.04,u,v,.79);
    } else if(t>=326&&t<356&&i===(cycle*23+71)%100) stroke(.56,.53,.56,.53,1);
    else a.fill(0,p+8,p+12);
    wasm.advance_surface(0,j<-8?1:0,32,12,p*8,read*8,write*8);
    [read,write]=[write,read];
    a[p+1]+=step;
    checks.get(j+1)?.update(a.subarray(read,read+words));
  }
}
const results=clock==='fixed'?
  ['c6915eed27965001d750572f96711ca59fed5fb4689d643ae68066d41213b93e',
   '69a9654cb415d9de93b2b1236d770317aff6c1d5996148908c348437a1afa9dc']:
  ['8522df477831e4163fc0cb719e4540bac5581ec00821830c3d6518cfd4771829',
   'f12ec32a507ff40491549c25e25457ba6b52460b937e352ed023c49a29a7d0ef'];
for(const [ticks,hash] of checks)if(ticks<=+limit) {
  const result=hash.digest('hex');
  assert.equal(result,results[ticks===120?0:1]);
  console.log(clock,ticks,result);
}
