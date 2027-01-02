// Browser integration for live glass. Exercise the real GPU and the
// per-control clock without relying on wall time for image comparisons.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const engine=process.env.WEBKIT?'webkit':'chromium';
const root=path.resolve(process.argv[2]||'out/Loupe.html');
const out=path.resolve(process.env.BROWSER_OUT||'out/sky',engine);
await fs.mkdir(out,{recursive:true});
const browser=await pw[engine].launch({executablePath:process.env.BROWSER_PATH||undefined});
try{
 const page=await browser.newPage({viewport:{width:1270,height:863},deviceScaleFactor:2});
 page.setDefaultTimeout(6500);
 const errors=[];
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,550))});
 page.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,530))});
 if(root.endsWith('.html'))await page.goto(pathToFileURL(root).href);
 else {
   await page.route('https://glass.test/**',r=>{
     const name=new URL(r.request().url()).pathname.substring(1);
     return r.fulfill({path:path.join(root,name),contentType:name.endsWith('mjs')?'application/javascript':undefined});
   });
   await page.goto('https://glass.test/index.html');
 }
 await page.waitForFunction(()=>window.kintsura?.stats().visible);
 await page.locator('#pick-glass+span').click();
 await page.waitForFunction(()=>window.kintsura.item('glass').visible&&!window.kintsura.stats().pendingMaps&&
       !window.kintsura.item('glass').layer.invalid);
 const sample=()=>page.evaluate(()=>{
    const k=window.kintsura,r=k.sim.get('glass'),s=k.stats();
    return {water:k.sim.rainfall("glass"),rainBytes:s.rainUploadBytes,seconds:r.seconds,rain:r.recipe.rain,rainTime:r.rainTime,awake:r.awake,uploads:s.mapUploads,
      bytes:s.uploadBytes,steps:k.sim.steps,errors:s.mapErrors,frames:s.frames,transfers:s.mapUploadBytes};
 });
 await page.waitForFunction(()=>window.kintsura.sim.get('glass').rainTime>.11);
 const start=await sample();
 await page.waitForTimeout(320);
 const moving=await sample();
 console.log({start,moving});
 assert(moving.rainTime>start.rainTime);
 assert(moving.rainBytes>start.rainBytes);
 assert(moving.water.tick>start.water.tick && moving.water.arrivals>start.water.arrivals);
 assert.equal(moving.transfers,start.transfers);
 assert.equal(moving.steps,start.steps,'Still glass repeated a physics solve');
 await page.evaluate(()=>window.kintsura.pause(true));
 await page.waitForTimeout(60);
 const held=await sample();
 await page.waitForTimeout(160);
 assert.equal((await sample()).rainTime,held.rainTime);
 await page.exposeFunction('save',async (stem,url)=>fs.writeFile(path.join(out,stem+'.png'),
     Buffer.from(url.split(',')[1],'base64')));
 const report=await page.evaluate(async movie=>{
   const k=window.kintsura,i=k.item('glass'),sim=k.sim,r=i.layer.renderer,g=r.context;
   const item={id:i.id,record:i.record,x:0,y:0,w:560,h:340,visible:true,slot:0};
   sim.select(new Set([item.record]));
   await r.maps.prepare([item]);
   sim.reset(i.id);
   const f=i.record.recipe;
   function draw(age,reference=false) {
     const target=Math.round(age*60);
     if(i.record.recipe.rain) {
       if(target<(i.record.beads?.[29]||0))sim.reset(i.id);
       while((i.record.beads?.[29]||0)<target) sim.rainStep(i.record,1/60);
     }
     i.record.redraw=true;
     r.draw([item],560,340,2,{reference,density:1},true,false);
     if(g.getError()||g.isContextLost())throw Error('Bad rain frame');
     const pixels=new Uint8Array(g.drawingBufferWidth*g.drawingBufferHeight*4);
     g.readPixels(0,0,1120,680,g.RGBA,g.UNSIGNED_BYTE,pixels);
     return pixels;
   }
   const save=tag=>window.save(tag,r.canvas.toDataURL());
   const diff=(x,y)=>{
     let n=0,big=0,sum=0;
     for(let j=0;j<x.length;j+=4){
       const d=Math.max(Math.abs(x[j]-y[j]),Math.abs(x[j+1]-y[j+1]),Math.abs(x[j+2]-y[j+2]));
       if(d>1)n++;
       if(d>48)big++;
       sum+=d;
     }
     return [n,big,sum];
   };
   // Use the same geometry and clock, remove just the physical caps and
   // damp tracks, then restore the untouched ledger. A screen-space
   // animation of the world would move the dry view too.
   const background=age=>{
     const record=i.record,m=record.beads,saved=m.slice();
     try {
       m[1]=0;m.fill(0,22048);m[43]=1;
       record.rainRevision++;
       return draw(age);
     } finally {m.set(saved);record.rainRevision++;}
   };
   const a=draw(0);await save('start');
   const view0=background(0);
   const b=draw(1.8);await save('fall');
   const view1=background(1.8);
   const dryWorld=diff(view0,view1);
   const c=draw(2.8);await save('trail');
   const state=sim.snapshot('glass');
   const same=diff(c,draw(2.8,true));
   const seam=diff(c,draw(2.8+1/60));
   sim.rainStep(i.record,1/60);sim.restore('glass',state);
   const restored=diff(c,draw(i.record.rainTime));
   const ledger=sim.rainfall(i.id);
   i.record.recipe={...f,rain:0};
   for(let n=0;n<120;n++)sim.rainStep(i.record,1/60);
   const stopped=sim.rainfall(i.id);
   if(stopped.arrivals!==ledger.arrivals || stopped.retained>=ledger.retained ||
       stopped.evaporated<=ledger.evaporated || stopped.runoff<=ledger.runoff)
     throw Error('Closing the rain supply should leave existing drops free to move and dry');
   sim.reset(i.id);
   await r.maps.prepare([item]);
   const clean=draw(0);await save('dry');
   const still=diff(clean,draw(3));
   i.record.recipe=f;
   sim.reset(i.id);
   const reopened=diff(a,draw(0));
   if(reopened[0] || sim.rainfall(i.id).tick) throw Error('Switched pane did not restore its original lens');
   if(movie)for(let t=0;t<360;t++){
     if(t)sim.rainStep(i.record,1/60);
     i.record.redraw=true;
     r.draw([item],560,340,2,{reference:false,density:1},true,false);
     await save('frame-'+String(t).padStart(3,'0'));
   }
   return {ledger,stopped,dryWorld,changed:diff(a,b),changes:diff(c,b),same,seam,restored,still,reopened,weather:diff(a,clean)};
 },process.env.RAIN_MOVIE==='1');
 console.log(report);
 for(const name of ['same','restored','still'])assert.equal(report[name][0],0,name);
 assert(report.changed[0]>400&&report.changes[0]>400,'No moving drops');
 assert.deepEqual(report.dryWorld,[0,0,0],'Background moved with the water clock');
 assert(report.seam[0]<report.changed[0],'Weather jumped at the cycle boundary');
 const w=report.ledger;
 assert(w.merged>0&&w.released>0&&w.satellites>0&&w.moving>0);
 assert(Math.abs(w.received-w.runoff-w.evaporated-w.wiped-w.rejected-w.retained)<1e-7);
 assert.deepEqual(errors,[]);
 await fs.writeFile(path.join(out,'report.json'),JSON.stringify({start,moving,held,report},null,2));
}finally{await browser.close()}
