// Exercise real shader switches with the optional renderer already in use.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';

const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const engine=process.env.WEBKIT?'webkit':'chromium';
const browser=await pw[engine].launch({executablePath:process.env.BROWSER_PATH||undefined});
const [meadow,lens]=process.argv.slice(2),out=process.env.BROWSER_OUT,errors=[];
try {
  const p=await browser.newPage({viewport:{width:1370,height:920}});
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(meadow);
  await p.waitForFunction(()=>window.kintsura?.stats().visible===100);
  const report=await p.evaluate(async ()=>{
    const k=kintsura,l=k.layers[0],r=l.renderer,g=r.context;
    k.pause();
    const {install}=await import('./light_preview.mjs');
    const {fragment}=await import('./shaders.mjs');
    install(k);
    const check=(ok,msg)=>{if(!ok)throw Error(msg)};
    const trace={links:0,handoffs:[],comparisons:0};
    check(r.program===r.standardProgram && !r.pairProgram && !r.compact,'Default compiled an extra shader');
    const link=g.linkProgram.bind(g),use=r.usePairs.bind(r);
    g.linkProgram=p=>{trace.links++;return link(p)};
    r.usePairs=()=>{
      const fresh=!r.pairProgram,start=performance.now(),ok=use();
      trace.handoffs.push({fresh,elapsed:performance.now()-start});
      return ok;
    };
    const items=l.drawable;
    for (const i of items) {
      k.sim.reset(i.id);
      k.sim.step(i.record,1/60,{u0:.21,u:.33,v0:.45,v:.48,pressure:.87,aspect:i.w/i.h,tool:1},.3);
    }
    const state=items.map(i=>i.record.read.slice()),steps=k.sim.steps;
    let ref;
    function draw(transfer,reference=false) {
      r.draw(items,l.w,l.h,1,{density:1,reference},true,false,null,transfer);
      const data=new Uint8Array(g.drawingBufferWidth*g.drawingBufferHeight*4);
      g.readPixels(0,0,g.drawingBufferWidth,g.drawingBufferHeight,g.RGBA,g.UNSIGNED_BYTE,data);
      check(g.getError()===g.NO_ERROR,'GL error');
      if (!ref) ref=data;
      else {
        check(data.length===ref.length,'Image size');
        for (let n=0;n<data.length;n++) if (data[n]!==ref[n]) throw Error('Pixel mismatch '+n);
        trace.comparisons++;
      }
      const expected=transfer && !reference?r.pairProgram:r.standardProgram;
      check(expected && expected===g.getParameter(g.CURRENT_PROGRAM),'Wrong active program');
    }
    draw(false,true);
    draw(true);
    const pair=r.pairProgram;
    for(let j=0;j<3;j++) {
      draw(false);draw(true);draw(true,true);draw(true);
    }
    check(trace.links===1 && pair===r.pairProgram,'Recompiled on policy changes');
    trace.policyLinks=trace.links;
    let caught=false;
    try { k.previewLight('not a shader'); } catch { caught=true; }
    check(caught && pair===r.program,'Failed preview replaced live program');
    draw(true);
    k.previewLight(fragment+'\n');
    draw(true);
    check(r.program!==pair && !g.isProgram(pair),'Old pair shader survived preview');
    k.previewLight(null);
    draw(true);
    k.preferences.tune({priority:'transfer'});
    const ext=g.getExtension('WEBGL_lose_context');
    if (ext) {
      const event=type=>new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error('Missing '+type)),6000);
        l.canvas.addEventListener(type,()=>{clearTimeout(timer);resolve()},{once:true});
      });
      const previous=r.program;
      const lost=event('webglcontextlost');
      ext.loseContext();await lost;
      await new Promise(done=>setTimeout(done,150));
      const restored=event('webglcontextrestored');
      ext.restoreContext();await restored;
      draw(true);
      check(r.program!==previous && r.program!==pair,'Stale shader after loss');
      trace.restored=true;
    }
    check(k.sim.steps===steps && items.every((i,n)=>state[n].every((v,j)=>Object.is(v,i.record.read[j]))),
      'State changed');
    return trace;
  });
  if(lens) {
    await p.goto(lens);
    await p.waitForFunction(()=>window.kintsura?.stats().photoUploads===2 && !kintsura.stats().pendingPhotos);
    report.lens=await p.evaluate(()=>{
      const k=kintsura,l=k.layers[0],r=l.renderer,g=r.context;
      k.pause();
      const original=l.drawable;
      const fibres=Array.from({length:16},(_,n)=>{
        const read=new Float64Array(k.sim.size);
        for (let j=0;j<10;j++) read[8*(k.sim.cols+j)+5]=.32+n*.01;
        return {slot:n+2,visible:true,x:n*16,y:l.h,w:16,h:12,record:{seed:n+1,read,dirty:true,
          recipe:{kind:0,tint:'#FFFFFF',paint:'#444444',roughness:.2,height:1}}};
      });
      const items=[...original,...fibres];
      r.resizeSlots(items.length);
      const draw=(transfer,reference,list=items)=>{
        r.draw(list,l.w,l.h+12,1,{density:1,reference},true,false,null,transfer);
        const out=new Uint8Array(g.drawingBufferWidth*g.drawingBufferHeight*4);
        g.readPixels(0,0,g.drawingBufferWidth,g.drawingBufferHeight,g.RGBA,g.UNSIGNED_BYTE,out);
        if(g.getError()!==g.NO_ERROR) throw Error('Photo GL state');
        return out;
      };
      const base=draw(false,true);
      for (let j=0;j<2;j++) {
        const mixed=draw(true,false);
        if (!r.pairProgram || r.program!==r.pairProgram || mixed.some((v,i)=>v!==base[i]))
          throw Error('Photo and pair mix');
        draw(false,false);
      }
      // Evict the lenses while the pair program is cached. Reuse the
      // entire canvas for a second layer without any lens draw.
      const paired=r.pairProgram;
      r.photos.clear();
      const replacement=Array.from({length:items.length},(_,slot)=>{
        const i=fibres[slot%fibres.length];
        return {...i,slot,x:slot*16,record:{...i.record,read:i.record.read.slice(),dirty:true}};
      });
      draw(true,false,replacement);
      if (r.program!==paired || g.getUniform(paired,g.getUniformLocation(paired,'uScene'))!==0 ||
          k.stats().photoErrors || r.memory.photos) throw Error('Photo turnover');
      for (const i of replacement) {
        i.record.recipe={...i.record.recipe,kind:4};
        i.record.dirty=true;
      }
      draw(true,false,replacement);
      if (r.compact || r.program!==r.standardProgram) throw Error('Unused fibre cache');
      return {bytes:2*base.length,uploads:k.stats().photoUploads};
    });
  }
  assert.deepEqual(errors,[]);
  console.log(engine,JSON.stringify(report));
  await fs.mkdir(out,{recursive:true});
  await fs.writeFile(path.join(out,'programs.json'),JSON.stringify(report,null,2)+'\n');
} finally {await browser.close()}
