// A cropped upload must draw the exact reference image over its entire
// lifetime. Test actual GPU readback, not just the staging array on the CPU.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const engine=process.env.WEBKIT?'webkit':'chromium';
const browser=await pw[engine].launch({executablePath:process.env.BROWSER_PATH||undefined});
const output=process.env.BROWSER_OUT||'out/transfers';
const [grid='http://127.0.0.1:8319/',atlas='out/Atelier.html']=process.argv.slice(2);
const errors=[],reports=[];
await fs.mkdir(output,{recursive:true});

try {
  const p=await browser.newPage({viewport:{width:1280,height:800}});
  p.setDefaultTimeout(12000);
  p.on('pageerror',e=>errors.push(e.message));
  for (const meadow of [true,false]) {
    await p.goto(meadow?grid:pathToFileURL(path.resolve(atlas)).href);
    const n=meadow?100:25;
    await p.waitForFunction(n=>window.kintsura?.controls.size===n&&kintsura.stats().frames>0,n);
    const report=await p.evaluate(async meadow=>{
      const k=kintsura,s=k.sim;
      k.pause();
      const all=Array.from(k.controls.values());
      // The synthetic grid shows every finish at once, including the
      // sections currently outside the real page's viewport.
      s.select(new Set(all.map(i=>i.record)));
      const r=k.layers.find(l=>l.renderer?.context).renderer;
      const {cols,rows}=s;
      const make=()=>{
        const renderer=new r.constructor(document.createElement('canvas'),s,all.length,new k.metrics.constructor(),r.light);
        if (!renderer.context) throw Error('Needs WebGL 2');
        if (k.options.materialCache) renderer.maps=new k.options.materialCache(renderer);
        // Force a second strip even with a large MAX_TEXTURE_SIZE.
        renderer.strip=meadow?23:7;
        renderer.width=Math.ceil(all.length/renderer.strip)*cols;
        renderer.height=2*rows*renderer.strip;
        return renderer;
      };
      const raw=make(),across=meadow?10:5;
      let small=make();
      const w=meadow?121:128,h=meadow?65:72;
      const W=across*w,H=all.length/across*h;
      const cells=rows*cols;
      const items=all.map((i,n)=>{
        s.reset(i.id);
        return {id:i.id,x:(n%across)*w,y:Math.floor(n/across)*h,w,h,slot:n,visible:true,record:i.record};
      });
      await Promise.all([raw.maps?.prepare(items),small.maps?.prepare(items)]);
      if (new Set(items.map(i=>i.record.index)).size!==items.length ||
          items.some(i=>i.record.index<0) ||
          new Set(items.map(i=>s.batched?i.record.read.byteOffset:i.record.read.buffer)).size!==items.length)
        throw Error('Expected independent active owner buffers');
      const assert=(value,msg)=>{if(!value)throw Error(msg)};
      const report={case:meadow?'Meadow':'Atelier',bytes:0,comparisons:0,frames:[]};
      const waterBytes=items.filter(i=>i.record.recipe.rain).length*28048*8;
      let prior;
      function draw(label,{scale=1,invalid=false,transfer=true,lock=false,interleaved=false}={}) {
        const {uploadBytes,coatingBytesSaved,coatingPatches,uploads}=small.stats;
        const before=items.map(i=>i.record.read.slice());
        // Reference always refreshes all its textures, including sleeping
        // slots, so a missing dirty flag in the test subject is observable.
        const ref=items.map(i=>({...i,record:{...i.record,read:i.record.read,dirty:true}}));
        raw.draw(ref,W,H,scale,{density:1,reference:true},true,false);
        small.draw(items,W,H,scale,{density:1,reference:lock,interleaved},invalid,false,null,transfer);
        assert(s.waterBytes===waterBytes,'Temporary draw retained a rain simulation');
        assert(!raw.stats.mapErrors && !small.stats.mapErrors,'Missing material detail');
        const read=r=>{
          const g=r.context;
          const data=new Uint8Array(g.drawingBufferWidth*g.drawingBufferHeight*4);
          g.readPixels(0,0,g.drawingBufferWidth,g.drawingBufferHeight,g.RGBA,g.UNSIGNED_BYTE,data);
          assert(g.getParameter(g.UNPACK_ROW_LENGTH)===0,'Leaked texture pitch');
          assert(g.getParameter(g.ACTIVE_TEXTURE)===g.TEXTURE0,'Leaked texture unit');
          assert(!g.isContextLost() && g.getError()===g.NO_ERROR,'GL error on '+label);
          return data;
        };
        const a=read(raw),b=read(small);
        assert(a.length===b.length && a.length>0,'Missing pixels');
        let changed=0;
        for(let j=0;j<a.length;j++) {
          if(a[j]!==b[j])throw Error(label+' channel '+j+' reference '+a[j]+' vs '+b[j]);
          if(prior?.length===a.length && prior[j]!==a[j])changed++;
        }
        assert(items.every((i,n)=>before[n].every((v,j)=>Object.is(v,i.record.read[j]))),'State mutation');
        const bytes=small.stats.uploadBytes-uploadBytes,saved=small.stats.coatingBytesSaved-coatingBytesSaved;
        const patches=small.stats.coatingPatches-coatingPatches;
        assert(!((!transfer||lock||interleaved) && (saved || patches)),'Patches outside transfer preference');
        prior=b;
        report.bytes+=b.length;
        report.comparisons++;
        report.frames.push({label,scale,bytes,saved,patches,uploads:small.stats.uploads-uploads,changed});
        return report.frames.at(-1);
      }
      const tick=(tool,from,to,pressure=1)=>{
        for(const [n,i] of items.entries()){
          const v=.22+(n*17%41)*.012;
          const stroke=tool===null?null:{u0:from,v0:v,u:to,v:v+.05,aspect:w/h,pressure,tool};
          s.step(i.record,1/60,stroke,.38+n/200);
        }
      };
      const mark=(i,j,lane,value)=>{
        i.record.read[j*8+lane]=value;
        i.record.dirty=true;
      };
      draw('clean');
      tick(1,.21,.33);
      const painted=draw('deposit');
      assert(painted.patches>=all.length*.6 && painted.saved>0 && painted.changed>0,'Missing partial deposit');
      tick(null);
      const wind=draw('wind');
      if (meadow)assert(wind.patches===100 && wind.bytes+wind.saved===928000,'Unexpected grass transfer');
      tick(2,.28,.30);
      draw('erase');
      tick(0,.62,.25);
      draw('reverse drag',{scale:1.25});
      tick(null);
      draw('no cropping',{transfer:false,scale:1.25});
      tick(1,.74,.84);
      draw('return to cropping',{scale:1.25});
      tick(null);
      draw('lock reference',{lock:true});
      tick(null);
      draw('resume');
      small.trim(true);
      await small.maps?.prepare(items);
      draw('fresh texture');
      for(const i of items) s.reset(i.id);
      draw('zero all');
      for (const [j,lane] of [[0,4],[cols-1,5],[cells-cols,6],[cells-1,7]]) {
        const i=items.at(-1);
        mark(i,j,lane,.78125);
        const patch=draw('one corner '+j);
        assert(patch.patches===1 && patch.bytes===cells*8+16+64 && patch.saved===(cells-1)*16,
          'Single texel accounting '+JSON.stringify(patch));
        mark(i,j,lane,.78125+1e-12);
        const rounded=draw('rounds to same float '+j);
        assert(!rounded.patches && rounded.uploads===1 && !rounded.changed,'Double noise caused changes');
        mark(i,j,lane,0);
        assert(draw('clear corner '+j).patches===1,'No clearing patch');
      }
      // A full-width/full-height bound must coalesce, including while the
      // next strip and the last partial strip are populated.
      for (const [n,i] of items.entries()) {
        mark(i,0,5,.25+n/300);
        mark(i,cells-1,6,.55);
      }
      const full=draw('dense');
      assert(full.uploads===2*Math.ceil(all.length/small.strip) && full.patches===0,'Dense runs');
      for(const [n,i] of items.entries()){
        i.slot=(n+1)%items.length;
        i.record.dirty=true;
      }
      draw('slot reuse',{invalid:true});
      for(const [n,i] of items.entries()) if(n%3===0) {
        i.visible=false;
        s.reset(i.id);
      }
      draw('hidden',{invalid:true});
      for(const i of items) i.visible=true;
      draw('clear on return',{invalid:true});
      // Return to the natural strip limit. The preceding assertions also
      // cover old devices where the full Meadow cannot fit one strip.
      if (meadow) {
        small.resizeSlots(items.length);
        if (small.strip===items.length) {
          const g=small.context,standard=small.program;
          assert(!small.pairProgram,'Optional shader linked on a split strip');
          for (const [slot,i] of items.entries()) {
            i.slot=slot;
            s.reset(i.id);
          }
          draw('original split',{transfer:false,invalid:true});
          const standardMemory=small.memory;
          const prepare=()=>{
            for(const i of items) s.reset(i.id);
            tick(1,.21,.33);
          };
          const packed=()=>items.reduce((n,i)=>n+Number(!!small.compact?.[2*i.slot+1]),0);
          const seed=items[0];
          mark(seed,0,5,.375);
          const isolated=draw('isolated deposit');
          assert(isolated.bytes===cells*8+16+64,'Isolated edit rebuilt the split atlas');
          assert(!small.pairProgram && small.program===standard,'Linked for isolated edit');
          prepare();
          const first=draw('all fibre patches');
          const paired=small.pairProgram;
          assert(paired && paired!==standard && small.program===paired,'Missing optional program');
          assert(first.uploads===1 && first.patches===100 && first.bytes+first.saved===928000 &&
            first.bytes<403632 && packed()===100,'Expected a complete packet');
          assert(small.memory.atlas===standardMemory.atlas+76800 &&
            small.memory.staging===standardMemory.staging+79000,'Retained pair payload');
          const on=seed.record.read.findIndex((v,j)=>j%8===6 && v!==0);
          assert(on>=0,'Missing wet cell');
          mark(seed,(on-6)/8,6,.58125);
          const point=draw('single in-place wetness');
          assert(point.uploads===2 && point.bytes===cells*8+8+64 &&
            point.saved===cells*16-8 && packed()===100,'In-place accounting');
          mark(seed,(on-6)/8,6,.58125+1e-12);
          const noise=draw('in-place binary32 noise');
          assert(noise.uploads===1 && noise.patches===0 && !noise.changed,'Unnecessary pair update');
          const recipe=seed.record.recipe;
          seed.record.recipe={...recipe,kind:256};
          mark(seed,(on-6)/8,6,.495);
          draw('single texel and tagged owner');
          assert(packed()===99 && !small.compact[1],'Tag inherited a pair offset');
          seed.record.recipe=recipe;
          seed.record.dirty=true;
          draw('untagged owner returns');
          tick(null);
          draw('repack after tag');
          for(const i of items) i.record.dirty=true;
          const unchanged=draw('retained pairs');
          assert(unchanged.uploads===1 && !unchanged.patches && !unchanged.saved,'Unchanged stream transfer');
          tick(null);
          draw('priority off',{transfer:false});
          assert(small.program===standard && !small.compact &&
            small.memory.atlas===standardMemory.atlas,'Original layout not restored');
          tick(null);
          draw('priority on');
          assert(paired===small.program,'Recompiled optional program');
          tick(null);
          draw('pin interleaved',{interleaved:true});
          assert(small.program===standard && !small.compact,'Pair shader for interleaved');
          tick(null);
          draw('resume split');
          draw('lock after pairs',{lock:true});
          assert(small.program===standard && !small.compact,'Pair shader under lock');
          draw('restore after lock');
          assert(paired===small.program,'Program cache after reference');
          small.trim(true);
          assert(!small.memory.atlas && !small.compact && !small.pairQueue && !small.staleBounds,'Pair cache leaked');
          draw('rebuild pair cache');
          assert(paired===small.program && packed()===100,'Pair cache restore');
          // Change a whole footprint more than once before demotion. The
          // regular atlas can still contain the original left-hand mark.
          for (const i of items) s.reset(i.id);
          tick(1,.62,.68);
          draw('move patches right');
          tick(null);
          draw('shrink moved bounds');
          mark(seed,0,7,.791);
          draw('materialize after moves');
          draw('verify idle neighbours',{invalid:true});
          small.resizeSlots(items.length+1);
          draw('unused last slot');
          assert(!packed(),'Packet over an inactive slot');
          small.resizeSlots(items.length);
          prepare();
          draw('all slots used');
          assert(small.program===paired,'Program lost on resize');
          // Simulate failure of the optional variant only. Both the current
          // draw and subsequent changes must continue on the base shader.
          const fallback=make();
          fallback.resizeSlots(items.length);
          const gl=fallback.context,query=gl.getProgramParameter.bind(gl);
          let failed=0;
          gl.getProgramParameter=(p,key)=>{
            if (key===gl.LINK_STATUS && p!==fallback.standardProgram) { failed++;return false; }
            return query(p,key);
          };
          const primary=small;
          small=fallback;
          draw('optional link failure');
          tick(null);
          draw('failed link stays on patches');
          assert(failed===1 && small.program===small.standardProgram && !small.compact,
            'Optional link failure must fall back once');
          small.destroy();
          small=primary;
        }
      }
      small.destroy();raw.destroy();
      return report;
    },meadow);
    console.log(report.case,report.comparisons,'images,',report.bytes,'matching bytes',report.frames[2]);
    reports.push(report);
  }
  assert.deepEqual(errors,[]);
  await fs.writeFile(path.join(output,'transfers.json'),JSON.stringify({engine,reports},null,2)+'\n');
} finally { await browser.close() }
