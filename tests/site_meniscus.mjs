// Replay a held tool against Atelier's public finishes. Grid-aligned jumps
// are easiest to see after holding still, when a liquid's projected light
// depends on the second derivative of the field around the tool.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const engine=process.env.WEBKIT?'webkit':'chromium';
const browser=await pw[engine].launch({executablePath:process.env.BROWSER_PATH||undefined});
try {
  const page=await browser.newPage({viewport:{width:1232,height:820}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(pathToFileURL(path.resolve(process.argv[2]||'out/Atelier.html')).href);
  await page.waitForFunction(()=>window.kintsura?.stats().visible);
  await page.evaluate(()=>kintsura.pause());
  for (const id of ['stoneware','honey','resin']) {
    await page.locator('[data-kid='+id+']').scrollIntoViewIfNeeded();
    await page.waitForFunction(id=>{
      const item=kintsura.item(id);
      return item.visible&&!item.layer.invalid&&!kintsura.stats().pendingMaps;
    },id);
    const result=await page.evaluate(id=>{
      const k=kintsura,item=k.item(id),r=item.layer.renderer,g=r.context;
      if (!g||k.stats().software||k.stats().mapErrors) throw Error('Expected hardware rendering');
      // Isolate one swatch. Sampling a multiple of the simulation grid
      // puts the boundary at the same place for either texture packing.
      const w=k.sim.cols*16,h=k.sim.rows*24;
      const sample={...item,x:0,y:0,w,h};
      const draw=(scale,reference)=>{
        const state=item.record.read.slice();
        r.draw([sample],w,h,scale,{reference,density:1},true,false);
        const pixels=new Uint8Array(w*h*scale*scale*4);
        g.readPixels(0,0,w*scale,h*scale,g.RGBA,g.UNSIGNED_BYTE,pixels);
        if(g.isContextLost()||g.getError()||!pixels.some(v=>v)) throw Error('GL readback failed');
        if(!state.every((v,j)=>v===item.record.read[j])) throw Error('Renderer modified the simulation');
        return pixels;
      };
      k.reset(id);
      const rest=draw(1,false);
      const touch={u:.5,v:.5,u0:.5,v0:.5,pressure:.96,aspect:w/h,tool:0};
      for(let n=0;n<25;n++)k.sim.step(item.record,1/60,touch,0);
      const held=draw(1,false);
      const high=draw(3,true),split=draw(3,false);
      if(!high.every((v,j)=>v===split[j])) throw Error('Packing changes the reflection');
      function change(a,b){
        let total=0,count=0;
        for(let y=h/3;y<2*h/3;y++)for(let x=w*3/8;x<w*5/8;x++){
          const j=(y*w+x)*4;
          for(let c=0;c<3;c++){total+=Math.abs(a[j+c]-b[j+c]);count++;}
        }
        return total/count;
      }
      // Measure across each grid line, then repeat two pixels to either
      // side of it. The references include the same grains and bubbles.
      let border=0,adjacent=0;
      function line(j,step){
        for(let c=0;c<3;c++) {
          const jump=d=>Math.abs(high[j+c+d*step]-high[j+c+(d-1)*step]);
          border+=jump(0);
          adjacent+=.5*(jump(-2)+jump(2));
        }
      }
      const cellWidth=3*w/k.sim.cols,cellHeight=3*h/k.sim.rows;
      for(let y=h;y<2*h;y++)for(let x=w;x<2*w;x++){
        const j=4*(x+y*3*w);
        if(x%cellWidth===0)line(j,4);
        if(y%cellHeight===0)line(j,4*3*w);
      }
      const memory=k.sim.sample(id,.5,.5).memory;
      for(let n=0;n<120;n++)k.sim.step(item.record,1/60,null,0);
      const relaxed=draw(1,false);
      k.reset(id);
      return {press:change(held,rest),relax:change(relaxed,held),memory,
        gridRatio:border/adjacent,reset:change(draw(1,false),rest)};
    },id);
    console.log(engine,id,result);
    assert(result.memory>.35&&result.press>3&&result.relax>1,id+' does not respond to the held tool');
    assert(result.gridRatio<1.5,id+' shows a discontinuity at cell boundaries');
    assert.equal(result.reset,0,id+' failed to reset');
  }
  assert.deepEqual(errors,[]);
} finally {await browser.close()}
