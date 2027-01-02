// Synchronous cost of one moving card in its real layout. Keep the other
// materials resident and stationary. A pixel read forces the GPU to finish.
// This is a drawing diagnostic, not an estimate of presentation cadence.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';

const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const engine=process.env.WEBKIT?'webkit':'chromium';
const [atelier,loupe,folder]=process.argv.slice(2);
if (!folder) throw Error('Supply Atelier.html Loupe.html and an output directory');
const warmup=Number(process.env.WARMUP||12), frames=Number(process.env.FRAMES||60);
const repeats=Number(process.env.REPEATS||2);
for (const value of [warmup,frames,repeats]) assert(Number.isInteger(value) && value>0);
await fs.mkdir(folder,{recursive:true});
const browser=await pw[engine].launch({executablePath:process.env.BROWSER_PATH||undefined});
const report={engine,version:browser.version(),warmup,frames,repeats,cases:[]};
try {
  for (const [site,id] of [[atelier,'grass'],[loupe,'turf']]) for (const dpr of [1,2]) {
    const p=await browser.newPage({viewport:{width:1400,height:960},deviceScaleFactor:dpr});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.setDefaultTimeout(20000);
    await p.addInitScript(()=>addEventListener('kintsura:ready',()=>kintsura.pause()));
    await p.goto(pathToFileURL(path.resolve(site)).href);
    if (id==='turf') await p.locator('label:has(#pick-turf) span').click();
    await p.waitForFunction(id=>{
      const k=window.kintsura,s=k?.stats();
      return s?.turfTiles && k.item(id).visible && !s.scheduled && !s.pendingMaps;
    },id);
    const base=path.join(folder,id+'-'+dpr);
    const results={id,dpr,runs:[]};
    let expected;
    for(let j=0;j<repeats;j++) for(const detailed of j%2?[true,false]:[false,true]){
      const result=await p.evaluate(async ({id,detailed,frames,warmup})=>{
        const k=kintsura,i=k.item(id),l=i.layer,r=l.renderer,g=r.context;
        k.preferences.tune({turf:detailed});
        k.sim.reset(id);
        l.invalid=true;
        l.draw(false);
        const pixel=new Uint8Array(4),samples=[];
        const x=Math.floor((i.x+i.w/2)*g.drawingBufferWidth/l.w);
        const y=Math.floor((l.h-i.y-i.h/2)*g.drawingBufferHeight/l.h);
        const sync=()=>g.readPixels(x,y,1,1,g.RGBA,g.UNSIGNED_BYTE,pixel);
        const before=k.stats();
        const tick=()=>{k.sim.step(i.record,1/60,null);l.draw(false);sync()};
        for(let t=0;t<warmup;t++)tick();
        for(let t=0;t<frames;t++){
          const start=performance.now();tick();samples.push(performance.now()-start);
        }
        const after=k.stats(),n=frames+warmup,perTick=key=>(after[key]-before[key])/n;
        const glError=g.getError(),debug=g.getExtension('WEBGL_debug_renderer_info');
        const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',i.record.read)),
          v=>v.toString(16).padStart(2,'0')).join('');
        return {detailed,samples,state:digest,glError,alpha:pixel[3],errors:after.turfErrors,
          gpu:debug&&g.getParameter(debug.UNMASKED_RENDERER_WEBGL),size:[i.w,i.h],
          blades:perTick('blades'),tiles:perTick('turfTiles'),calls:perTick('drawCalls'),bytes:r.turf?.bytes||0};
      },{id,detailed,warmup,frames});
      assert.equal(result.state,expected??=result.state);
      assert(result.glError===0 && result.errors===0 && result.alpha===255 && result.blades>0);
      assert.equal(result.tiles>0,detailed);
      results.runs.push(result);
      if (!j) await p.locator('[data-kid="'+id+'"]').screenshot({path:base+(detailed?'-detailed.png':'-standard.png')});
    }
    for(const detailed of [false,true]) {
      const runs=results.runs.filter(run=>run.detailed===detailed);
      const samples=runs.flatMap(run=>run.samples).sort((a,b)=>a-b);
      const percentile=f=>Number(samples[Math.ceil(f*samples.length)-1].toFixed(3));
      const {size,blades,tiles,bytes,calls}=runs[0];
      const summary={size,blades,tiles,bytes,calls,p50:percentile(.5),p95:percentile(.95),p99:percentile(.99)};
      results[detailed?'detailed':'standard']=summary;
      console.log(id,dpr,detailed?'detailed':'standard',JSON.stringify(summary));
    }
    assert.deepEqual(errors,[]);
    report.cases.push(results);
    if (id==='turf' && dpr===2) {
      await p.evaluate(()=>kintsura.preferences.restore());
      await p.screenshot({path:base+'-page.png'});
    }
    await p.close();
  }
  await fs.writeFile(path.join(folder,'timing.json'),JSON.stringify(report,null,2)+'\n');
} finally {await browser.close()}
