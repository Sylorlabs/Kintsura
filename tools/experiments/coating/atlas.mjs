// Independently read back every sampled binary32 lane, including texels
// outside the footprint of a blade. No inspection is enabled for timing.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';

const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const engine=process.env.WEBKIT?'webkit':'chromium';
const browser=await pw[engine].launch({executablePath:process.env.BROWSER_PATH||undefined});
const root=process.argv[2],out=process.env.BROWSER_OUT,results=[],errors=[];
try {
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(new URL('base/meadow-site/',root).href);
  await page.waitForFunction(()=>window.kintsura?.stats().visible===100);
  for (const variant of ['candidate','scatter']) {
    const report=await page.evaluate(async ({root,variant})=>{
      const k=window.kintsura;
      k.pause();
      const {Renderer}=await import(new URL(variant+'/meadow-site/renderer.mjs',root));
      const check=(ok,msg)=>{if(!ok)throw Error(msg)};
      const reports=[];
      for (const [cols,rows,count,strip=count] of [
        [32,1,16],[32,16,96],[32,12,128],[32,12,129],[21,13,32],[32,12,41,7]
      ]) {
        const stats=new k.metrics.constructor(),cells=cols*rows;
        const sim={cols,rows};
        const r=new Renderer(document.createElement('canvas'),sim,count,stats),g=r.context;
        check(g.getExtension('EXT_color_buffer_float'),'Float texture probe needs EXT_color_buffer_float');
        const fb=g.createFramebuffer();
        r.strip=strip;r.width=Math.ceil(count/strip)*cols;r.height=2*rows*strip;
        const rgb=k.item('1').record.recipe;
        const items=Array.from({length:count},(_,slot)=>({
          slot,x:(slot%16)*18,y:Math.floor(slot/16)*10,w:18,h:10,visible:true,
          record:{recipe:{...rgb,kind:slot%2?0:5},seed:slot+1,dirty:true,read:new Float64Array(8*cells)}
        }));
        const probe=(texture,h)=>{
          const f=new Float32Array(4*h*r.width);
          g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,texture,0);
          check(g.checkFramebufferStatus(g.FRAMEBUFFER)===g.FRAMEBUFFER_COMPLETE,'Probe framebuffer');
          g.readPixels(0,0,r.width,h,g.RGBA,g.FLOAT,f);
          const error=g.getError();
          check(error===g.NO_ERROR,'Float readback '+error);
          return f;
        };
        let values=0,compact=0,scatter=0;
        for(let t=0;t<48;t++) {
          const phase=t%12;
          if (phase===0 && t>0) r.trim(true);
          if (variant==='scatter' && t===36) {
            // Exercise the fallback decision on a capable device. The
            // readback probe itself still needs its extension.
            const get=g.getExtension.bind(g);
            g.getExtension=name=>name==='EXT_color_buffer_float'?null:get(name);
          }
          for (const [n,i] of items.entries()) {
            const v=i.record.read;
            i.visible=phase!==8 || n%7!==3;
            i.slot=phase===10?(n+3)%count:n;
            i.record.dirty=phase!==7 || n%3===0;
            if (!i.record.dirty) continue;
            if (phase===3 && n%9===0) continue;
            if (phase===4 && n%9!==0) continue;
            if (phase===0 || phase===5 || phase===9 || phase===11) v.fill(0);
            const h=Math.min(rows,phase===5?7:3),w=Math.min(cols,phase===5?21:5);
            const left=(n*17+Math.floor(t/12)+phase*Number(phase===5))%(cols-w+1);
            const top=(n*7)%(rows-h+1);
            if (phase===11) continue;
            for (let j=top;j<top+h;j++) for (let x=left;x<left+w;x++) {
              const b=(j*cols+x)*8;
              v[b]=.136+n*.00037+j*.00024;
              v[b+1]=-.025-n*.00036-x*.00026;
              v[b+5]=.43+x*.00613;
              v[b+6]=.539-((n*7+j+t)%109)*.0028;
            }
            if (phase===7 || phase===8) {
              v[(n*37%cells)*8+4]=.47+n*.0002;
              v[(n*21%cells)*8+7]=.26+n*.0001;
            }
          }
          const draws=stats.drawCalls;
          r.draw(items,288,10*Math.ceil(count/16),1,{density:1},true,false,null,true);
          if (stats.drawCalls-draws===2) scatter++;
          if (variant==='scatter' && t>=36) check(!r.scatter,'Fallback failed');
          g.bindFramebuffer(g.FRAMEBUFFER,fb);
          const xy=probe(r.texture,r.height/2+(r.extra||0)),coat=probe(r.coat,r.height/2);
          g.bindFramebuffer(g.FRAMEBUFFER,null);
          for (const {slot,visible,record:{read:v}} of items) {
            if (!visible) continue;
            const a=r.compact?.[2*slot],b=r.compact?.[2*slot+1]-1;
            const ox=Math.floor(slot/strip)*cols,oy=slot%strip*rows;
            const pair=b>=0;
            if (pair) compact++;
            for (let y=0;y<rows;y++) for(let x=0;x<cols;x++) {
              const gpu=((oy+y)*r.width+ox+x)*4,i=(y*cols+x)*8;
              const px=x-(a&31),py=y-(b&15),stride=((a>>5)&31)+1;
              const index=4*((b>>8)+py*stride+px);
              const hit=pair && px>=0 && px<stride && py>=0 && py<=((b>>4)&15);
              for (const lane of [0,1,4,5,6,7]) {
                const actual=lane<2?xy[gpu+lane]:pair?
                  (hit && (lane===5 || lane===6)?xy[index+lane-5]:0):coat[gpu+lane-4];
                if (actual!==Math.fround(v[i+lane])) throw Error(JSON.stringify({
                  t,cols,rows,count,slot,x,y,lane,pair,actual,expected:Math.fround(v[i+lane])
                }));
                values++;
              }
            }
          }
        }
        const fit=strip===count && cols===32 && cells*count<=49152;
        if (variant==='candidate') check(fit?compact>0:compact===0,'Unexpected stream selection');
        else check(scatter>0,'Expected scatter pass');
        g.deleteFramebuffer(fb);r.destroy();
        reports.push({cols,rows,count,strip,values,compact,scatter});
      }
      return reports;
    },{root,variant});
    console.log(engine,variant,report.reduce((sum,r)=>sum+r.values,0),'float values');
    results.push({variant,report});
  }
  assert.deepEqual(errors,[]);
  await fs.mkdir(out,{recursive:true});
  await fs.writeFile(path.join(out,'atlas.json'),JSON.stringify(results,null,2)+'\n');
} finally {await browser.close()}
