// Supply the standalone file built from tests/fixtures/stamps. Compare
// actual pixels and both traversal orders at fixed simulation times.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const engine=process.env.WEBKIT?'webkit':'chromium';
const out=path.resolve(process.env.BROWSER_OUT||'out/stamps',engine);
const browser=await pw[engine].launch({executablePath:process.env.BROWSER_PATH||undefined});
try {
  await fs.mkdir(out,{recursive:true});
  const page=await browser.newPage({viewport:{width:640,height:200},deviceScaleFactor:2});
  page.setDefaultTimeout(10000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(path.resolve(process.argv[2]||'out/stamps.html')).href);
  await page.waitForFunction(()=>window.kintsura?.stats().visible===2&&!kintsura.layers[0].invalid&&!kintsura.stats().pendingMaps);
  // Exercise pointer capture and local coordinate conversion before
  // replaying the deterministic path below at a fixed update rate.
  const rect=await page.locator('[data-kid=rake]').boundingBox();
  await page.mouse.move(rect.x+.14*rect.width,rect.y+.5*rect.height);
  await page.mouse.down();
  await page.mouse.move(rect.x+.86*rect.width,rect.y+.5*rect.height,{steps:14});
  await page.mouse.up();
  await page.waitForFunction(()=>kintsura.sim.sample('rake',.5,.335).memory>.02);
  assert.equal(await page.evaluate(()=>kintsura.sim.sample('rake',.5,.5).memory),0);
  const report=await page.evaluate(()=>{
    const k=kintsura,l=k.layers[0],r=l.renderer,g=r.context,sim=k.sim;
    k.pause();
    if (!g||!sim.batched||!sim.wasm.living_brush||k.stats().mapErrors) throw Error('Missing GPU, kernel or brush');
    const draw=reference=>{
      r.draw(l.items,640,160,2,{density:1,reference},true,false);
      const pixels=new Uint8Array(1280*320*4);
      g.readPixels(0,0,1280,320,g.RGBA,g.UNSIGNED_BYTE,pixels);
      if (g.isContextLost()||g.getError()||!pixels.some(x=>x)) throw Error('Invalid GPU readback');
      return pixels;
    };
    for(const i of l.items) k.reset(i.id);
    const rest=draw(false);
    for(let t=0;t<36;t++) for(const i of l.items){
      const record=i.record;
      const stroke={u0:.14+.02*t,u:.16+.02*t,v0:.5,v:.5,aspect:2,pressure:.89,tool:0};
      sim.step(record,1/60,stroke,0);
      const scalar={...record,read:record.write,write:new Float64Array(record.read.length)};
      const awake=sim.scalar(scalar,0);
      if(awake!==record.awake||scalar.write.some((x,j)=>x!==record.read[j])) throw Error('Scalar drift '+i.id+' at '+t);
    }
    const now=draw(true),split=draw(false);
    if(now.some((v,i)=>v!==split[i])) throw Error('Packing changed visible pixels');
    function band(n,v){
      const id=n?'plain':'rake';
      let difference=0,count=0;
      for(let y=Math.round(v*320)-4;y<Math.round(v*320)+4;y++)for(let x=n*640+190;x<n*640+450;x++){
        const j=4*((319-y)*1280+x);
        for(let c=0;c<3;c++){difference+=Math.abs(now[j+c]-rest[j+c]);count++;}
      }
      return {memory:sim.sample(id,.5,v).memory,pixels:difference/count};
    }
    return {a:band(0,.335),gap:band(0,.5),b:band(0,.665),plain:band(1,.5),image:r.canvas.toDataURL()};
  });
  const {image,...rows}=report;
  await fs.writeFile(path.join(out,'strokes.png'),Buffer.from(image.split(',')[1],'base64'));
  assert.deepEqual(errors,[]);
  assert.equal(rows.gap.memory,0);
  for(const band of [rows.a,rows.b,rows.plain]) {
    assert(band.memory>.5);
    assert(band.pixels>rows.gap.pixels+3);
  }
  console.log(engine,rows);
}finally{await browser.close()}
