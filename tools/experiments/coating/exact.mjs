// Compare actual WebGL bytes against the original, independently loaded renderer.
// Keep readbacks and full snapshots out of all timing runs.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';

const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const engine=process.env.WEBKIT ? 'webkit' : 'chromium';
const [root,variant='candidate']=process.argv.slice(2);
const wind=JSON.parse(await fs.readFile(new URL('../../../tests/fixtures/meadow-wind.json',import.meta.url)));
const out=process.env.BROWSER_OUT;
const reports=[],errors=[];
const browser=await pw[engine].launch({executablePath:process.env.BROWSER_PATH||undefined});
try {
  const p=await browser.newPage({viewport:{width:1280,height:800}});
  p.on('pageerror',e=>errors.push(e.message));
  for (const meadow of [true,false]) {
    const site=meadow?'meadow-site':'atelier-site';
    await p.goto(new URL(variant+'/'+site+'/',root).href);
    await p.waitForFunction(n=>window.kintsura?.controls.size===n && kintsura.stats().frames>0,meadow?100:24);
    const report=await p.evaluate(async ({root,site,meadow,variant,wind})=>{
      const k=window.kintsura,s=k.sim,items=Array.from(k.controls.values());
      k.pause();
      const {Renderer:Base}=await import(new URL('base/'+site+'/renderer.mjs',root));
      const {Renderer:Current}=await import('./renderer.mjs');
      const make=Type=>new Type(document.createElement('canvas'),s,items.length,new k.metrics.constructor());
      const raw=make(Base),r=make(Current),g=r.context;
      const check=(ok,message)=>{if (!ok) throw Error(message)};
      check(raw.context && g,'Needs WebGL 2');
      const width=meadow?121:128,height=meadow?65:72,across=meadow?10:6;
      const W=width*across,H=height*items.length/across,cols=s.cols,rows=s.rows,cells=cols*rows;
      s.select(new Set(items.map(i=>i.record)));
      const controls=items.map(({id,record},slot)=>{
        s.reset(id);
        return {id,record,x:slot%across*width,y:Math.floor(slot/across)*height,w:width,h:height,slot,visible:true};
      });
      const unique=new Set(controls.map(i=>s.batched?i.record.read.byteOffset:i.record.read.buffer));
      check(unique.size===items.length,'Aliased owner storage');
      const before=new Float64Array(controls.length*s.size),frames=[];
      const report={site,frames,bytes:0,owners:items.length};
      const read=gl=>{
        const {drawingBufferWidth:w,drawingBufferHeight:h}=gl;
        const image=new Uint8Array(w*h*4);
        gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,image);
        check(!gl.isContextLost() && gl.getError()===gl.NO_ERROR,'Readback error');
        check(gl.getParameter(gl.UNPACK_ROW_LENGTH)===0 &&
          gl.getParameter(gl.ACTIVE_TEXTURE)===gl.TEXTURE0 &&
          gl.getParameter(gl.FRAMEBUFFER_BINDING)===null &&
          gl.getParameter(gl.VERTEX_ARRAY_BINDING)===null &&
          gl.getParameter(gl.COLOR_WRITEMASK).every(Boolean) && gl.isEnabled(gl.BLEND),'Leaked GL state');
        return image;
      };
      let textureCount=0,textureBytes=0,bufferBytes=0;
      // Cross-check the reported transfer totals against the WebGL call arguments.
      const tex=g.texSubImage2D.bind(g),sub=g.bufferSubData.bind(g),data=g.bufferData.bind(g);
      g.texSubImage2D=(...a)=>{
        textureBytes+=a[4]*a[5]*(a[6]===g.RG?8:16);
        textureCount++;
        return tex(...a);
      };
      g.bufferSubData=(...a)=>{
        bufferBytes+=(a[4]??a[2].length)*a[2].BYTES_PER_ELEMENT;
        return sub(...a);
      };
      g.bufferData=(...a)=>{
        bufferBytes+=a[1].byteLength??0;
        return data(...a);
      };
      function draw(label,{scale=1,transfer=true,lock=false,invalid=false}={}) {
        const stats=r.stats,{uploadBytes,uploads,coatingPatches,coatingBytesSaved,drawCalls}=stats;
        for (let n=0;n<controls.length;n++) before.set(controls[n].record.read,s.size*n);
        const ref=controls.map(i=>({...i,record:{...i.record,dirty:true}}));
        raw.draw(ref,W,H,scale,{reference:true,density:1},true,false);
        textureCount=textureBytes=bufferBytes=0;
        r.draw(controls,W,H,scale,{reference:lock,density:1},invalid,false,null,transfer);
        const a=read(raw.context),b=read(g);
        check(a.length===b.length && b.length>0,label+' size');
        for (let j=0;j<a.length;j++) if (a[j]!==b[j])
          throw Error(label+' channel '+j+' expected '+a[j]+' got '+b[j]);
        for (let n=0;n<controls.length;n++) {
          const v=controls[n].record.read;
          for (let j=0;j<v.length;j++) if (!Object.is(v[j],before[n*s.size+j])) throw Error(label+' mutated state');
        }
        report.bytes+=b.length;
        const compact=r.compact?.reduce((n,v,i)=>n+Number(i%2 && v>0),0)??0;
        const bytes=stats.uploadBytes-uploadBytes,calls=stats.uploads-uploads;
        check(bytes===textureBytes+bufferBytes && calls===textureCount,label+' transfer mismatch');
        const patches=stats.coatingPatches-coatingPatches,saved=stats.coatingBytesSaved-coatingBytesSaved;
        check((transfer && !lock) || !(compact||patches||saved),label+' bypass');
        const frame={label,bytes,calls,patches,saved,compact,draws:stats.drawCalls-drawCalls};
        frames.push(frame);
        return frame;
      }
      const all=callback=>controls.forEach(({id,record:r},n)=>{
        callback(r,n,id);
        r.dirty=true;
      });
      const reset=()=>all((r,n,id)=>s.reset(id));
      const contact=(u,v,pressure,tool)=>({u,v,u0:u-.01,v0:v-.01,pressure,aspect:width/height,tool});
      draw('clean');
      // Seed 100 independent histories and run the actual benchmark input
      // through the first 120 ticks. Run all 24 finishes separately.
      all((r,n)=>{
        for (let j=0;j<12;j++) {
          const u=.15+((n*37+j)%67)*.01,v=.15+((n*43+j)%71)*.01;
          s.step(r,1/60,contact(u,v,.24+n*.007,j<4?1:0),.28+n*.006);
        }
      });
      for (let t=0;t<(meadow?120:12);t++) {
        const row=Math.floor(t/15),u=.05+.06*(t%15),v=.18+.04*(t%15);
        const stroke={u0:u-.06,v0:v-.04,u,v,pressure:.79,aspect:width/height,tool:0};
        all((r,n)=>s.step(r,1/60,n===row*11?stroke:null,(.36+n*.0061)*wind[t]));
        const f=draw('tick '+(t+1));
        if (meadow && variant==='candidate')
          check(f.compact===100 && f.calls===1 && f.draws===1 && f.bytes===358656,'Missing pair stream '+JSON.stringify(f));
        if (meadow && variant==='scatter' && t>0)
          check(f.draws===2 && f.calls===1 && f.bytes===346408,'Missing scatter '+JSON.stringify(f));
        if (meadow) check(f.bytes+f.saved===928000,'Wrong accounting');
      }
      if (meadow) {
        const hash=await crypto.subtle.digest('SHA-256',before);
        report.digest=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
        check(report.digest==='c6915eed27965001d750572f96711ca59fed5fb4689d643ae68066d41213b93e','Benchmark digest');
      }
      all(()=>{});
      const same=draw('no changes',{invalid:true});
      check(same.calls===1 && !same.patches && !same.saved,'Unchanged coating was resent');
      all((r,n)=>{if(n!==controls.length-1) s.step(r,1/60,null,.78)});
      draw('last owner unchanged');
      all((r,n)=>s.step(r,1/60,null,.19+n/200));
      draw('restart');
      for (let n=0;n<controls.length;n+=3) {
        const r=controls[n].record;
        r.read[(n*71%cells)*8+7]=.7;
        r.dirty=true;
      }
      draw('sparse memory writes');
      draw('full redraw without uploads',{invalid:true});
      all((r,n)=>s.step(r,1/60,contact(.36,.17+n*.003,.67,2),.27));
      draw('erase',{scale:1.25});
      all((r,n)=>s.step(r,1/60,contact(.59,.24+n*.004,.63,1),.43));
      draw('repaint',{scale:1.25});
      all(r=>s.step(r,1/60,null,.9));
      draw('switch to whole',{transfer:false});
      all(r=>s.step(r,1/60,null,.4));
      draw('switch to patches');
      draw('reference',{lock:true});
      draw('resume');
      r.trim(true);
      check(!r.memory.atlas && !r.compact && !r.points,'Trim leaked a transfer cache');
      draw('after trim');
      reset();
      draw('clear');
      // Patches cross both XY texture row boundaries and material edges.
      // Distinct values per owner expose any cross-owner reads.
      function edges(phase) {
        all((r,n)=>{
          const x=n%2?0:cols-7,y=n%3?0:rows-5;
          for (let j=y;j<y+5;j++) for (let i=x;i<x+7;i++) {
            const b=(j*cols+i)*8;
            r.read[b+5]=.1+((n*17+i+j)%37)*.021;
            r.read[b+6]=.1+((n*7+i+j+phase)%53)*.016;
          }
        });
      }
      edges(0);draw('four edge patches');
      edges(1);draw('edge wetness');
      if (meadow && variant==='candidate') {
        const i=controls.at(-1),old=i.record.recipe;
        i.record.recipe={...old,kind:1};i.record.dirty=true;
        draw('same lanes different material');
        i.record.recipe=old;i.record.dirty=true;
        draw('return to fibre');
      }
      all((r,n)=>{controls[n].slot=(n+17)%controls.length});
      draw('cycle owners',{invalid:true});
      all((r,n)=>{controls[n].slot=n});
      draw('restore owners',{invalid:true});
      edges(2);draw('resume after cycle');
      for (let n=0;n<controls.length;n+=5) {
        controls[n].visible=false;
        s.reset(controls[n].id);
      }
      draw('hide subset',{invalid:true});
      all((r,n)=>{controls[n].visible=true});
      draw('reuse with zeros',{invalid:true});
      reset();draw('erase all');
      for (const phase of [0,1,2]) {
        all((r,n)=>{
          for (let j=0;j<7;j++) for (let i=2;i<29;i++) {
            const b=8*(j*cols+i);
            r.read[b+5]=.63;
            r.read[b+6]=.21+((phase+i+n+j)%27)*.025;
          }
        });
        draw('capacity overflow '+phase);
      }
      reset();draw('erase after overflow');
      edges(3);draw('restart after overflow');
      all(r=>{for(let j=6;j<r.read.length;j+=8) if (r.read[j]) r.read[j]=1e-39});
      draw('subnormal wetness');
      all(r=>{for(let j=6;j<r.read.length;j+=8) r.read[j]=0});
      draw('clear wetness');
      r.resizeSlots(controls.length+7);draw('grow');
      r.resizeSlots(controls.length);draw('shrink');
      r.destroy();raw.destroy();
      return report;
    },{root,site,meadow,variant,wind});
    reports.push(report);
    console.log(engine,variant,site,report.frames.length,'pairs',report.bytes,'bytes',report.digest??'');
  }
  assert.deepEqual(errors,[]);
  await fs.mkdir(out,{recursive:true});
  await fs.writeFile(path.join(out,'exact.json'),JSON.stringify({engine,variant,reports},null,2)+'\n');
} finally {await browser.close()}
