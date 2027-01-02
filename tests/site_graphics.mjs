// Compare actual framebuffer bytes. This is deliberately separate from timing.
// A renderer may reuse a vertex, but it cannot lose a blade or change a stroke.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser=await pw[process.env.WEBKIT?'webkit':'chromium'].launch({
  executablePath:process.env.BROWSER_PATH||undefined});
const folder=process.env.BROWSER_OUT||'out/pixel-proof';
await fs.mkdir(folder,{recursive:true});
try {
  const p=await browser.newPage({viewport:{width:1280,height:800}});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(process.argv[2]||'http://127.0.0.1:8317/');
  await p.waitForFunction(()=>window.kintsura?.stats().visible>0);
  const results=await p.evaluate(async()=>{
    const k=window.kintsura;
    k.pause();
    const layer=k.layers.find(l=>l.renderer?.context);
    if(!layer) throw Error('Expected a WebGL 2 renderer');
    const r=layer.renderer, gl=r.context, items=layer.items, out=[];
    const state=i=>k.sim.snapshot(i.id);
    const original=items.map(state);
    const held=items.map(i=>i.record.recipe);
    function raster(scale,policy,full=true) {
      r.draw(items,layer.w,layer.h,scale,policy,full,false);
      const {drawingBufferWidth:w,drawingBufferHeight:h}=gl;
      const image=new Uint8Array(w*h*4);
      gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,image);
      if(gl.getError()!==gl.NO_ERROR) throw Error('Framebuffer read failed');
      return image;
    }
    const baseline={density:1,reference:true};
    const faithful={density:1};
    const reduced={density:.48};
    const compare=(a,b)=>{
      let changed=0,max=0,nonzero=0;
      if(a.length!==b.length) throw Error('Framebuffer dimensions changed');
      for(let i=0;i<a.length;i++) {
        const d=Math.abs(a[i]-b[i]);
        if(d) {changed++;max=Math.max(max,d)}
        if(a[i]) nonzero++;
      }
      return {bytes:a.length,nonzero,changed,max};
    };
    for (let kind=0;kind<6;kind++) {
      for(const i of items) {
        k.sim.reset(i.id);k.sim.configure(i.id,{kind});
      }
      await r.maps?.prepare(items);
      for(let frame=0;frame<30;frame++) {
        for (const i of items) {
          const v=.34+.12*i.slot;
          const u=frame/15;
          k.sim.step(i.record,1/60,frame>1&&frame<15?{
            u0:u-.06667,v0:v-.1,u,v,aspect:i.w/i.h,pressure:.85,tool:1}:null,frame<10?.89:-1.12);
        }
        if(![0,8,15,29].includes(frame)) continue;
        const scale=[1,1.25,2][frame%3];
        const version=items.map(i=>i.record.version);
        const a=raster(scale,baseline), b=raster(scale,faithful);
        const row={kind,frame,scale,...compare(a,b)};
        if((kind===0||kind===5) && frame===15) row.fewer=compare(a,raster(scale,reduced)).changed;
        if(items.some((i,j)=>i.record.version!==version[j])) throw Error('Drawing mutated simulation');
        out.push(row);
      }
    }
    // A partial refresh should also agree after the graphics cache is rebuilt.
    for(const i of items) k.sim.configure(i.id,held[i.slot]);
    for (const snapshot of original) k.sim.restore(snapshot.id,snapshot);
    await r.maps?.prepare(items);
    raster(1,faithful);
    k.sim.step(items[0].record,1/60);
    const partial=raster(1,faithful,false);
    r.trim();
    await r.maps?.prepare(items);
    const rebuilt=raster(1,faithful);
    if(k.stats().mapErrors)throw Error('Missing material detail');
    return {out,cache:compare(partial,rebuilt),software:k.stats().software};
  });
  await fs.writeFile(path.join(folder,'pixels.json'),JSON.stringify(results,null,2)+'\n');
  assert.equal(results.software,false);
  assert.deepEqual(errors,[]);
  for(const row of results.out) {
    assert(row.nonzero>row.bytes*.1,'Blank surface');
    assert.equal(row.changed,0,'Full-detail path drift '+JSON.stringify(row));
    if(row.fewer!==undefined) assert(row.fewer>100,'Mutation control failed');
  }
  assert.equal(results.cache.changed,0,'Retained pixels are stale');
  console.log(browser.version(),results.out.length,'frames,',
    results.out.reduce((n,r)=>n+r.bytes,0),'identical bytes. Partial redraw and rebuilt texture match.');
} finally {await browser.close()}
