// Exercise the public Sylor magnifier offline, at fixed simulation time.
// Read actual device pixels before and after panning. Repeated screenshots
// with the same view must match, even after changing the projection.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const engine=process.env.WEBKIT?'webkit':'chromium';
const out=path.resolve(process.env.BROWSER_OUT||'out/zoom-test',engine);
const url=pathToFileURL(path.resolve(process.argv[2]||'out/Loupe.html')).href;
const browser=await pw[engine].launch({executablePath:process.env.BROWSER_PATH||undefined});
const errors=[];
try {
  await fs.mkdir(out,{recursive:true});
  const page=await browser.newPage({viewport:{width:1232,height:820},deviceScaleFactor:+process.env.SCALE||1});
  page.setDefaultTimeout(10000);
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,600))});
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
  await page.goto(url);
  await page.waitForFunction(()=>window.kintsura?.stats().visible);
  await page.locator('[data-command=pause]').first().click();
  const report={engine};
  const ids=await page.locator('fieldset input[id^=pick-]').evaluateAll(list=>list.map(e=>e.id.slice(5)));
  await page.exposeFunction('saveView',async (stem,url)=>fs.writeFile(path.join(out,stem+'.png'),
    Buffer.from(url.split(',')[1],'base64')));
  for(const id of ids){
    if(process.env.MATERIAL && !process.env.MATERIAL.split(',').includes(id))continue;
    await page.locator('#pick-'+id+'+span').click();
    await page.waitForFunction(id=>{
      const k=kintsura,i=k.item(id);
      return i.visible && !i.layer.invalid && !k.stats().pendingMaps;
    },id);
    const trial=await page.evaluate(async id=>{
      const k=kintsura,i=k.item(id),l=i.layer,g=l.renderer.context,w=l.canvas.width,h=l.canvas.height;
      const start=k.stats(),state=i.record.read.slice(),clock=i.record.rainTime;
      const first=new Uint8Array(w*h*4),buf=new Uint8Array(first.length);
      const levels=[];
      for(const z of [1,2,4,8,16,32,64,1]){
        k.magnify('plate',z);
        await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        if(l.canvas.width!==w||l.canvas.height!==h)throw Error('Resized projection');
        g.readPixels(0,0,w,h,g.RGBA,g.UNSIGNED_BYTE,buf);
        if(g.getError())throw Error('GL error '+id);
        if(!levels.length)first.set(buf);
        let diff=0,energy=0,samples=0,plateaus=0,signal=0;
        for(let y=22;y<h-22;y++)for(let x=22;x<w-22;x++){
          const j=4*(x+y*w);
          if(buf[j+3]!==255&&(id!=='fur'||(x>w*.13&&x<w*.87&&y>h*.15&&y<h*.85)))
            throw Error('Hole in '+id+' at '+x+', '+y);
          const d0=buf[j+4]-buf[j],d1=buf[j+5]-buf[j+1],d2=buf[j+6]-buf[j+2];
          const e=d0*d0+d1*d1+d2*d2;
          if(!e)plateaus++;
          energy+=e;
          signal+=buf[j]+buf[j+1]+buf[j+2];
          samples++;
          if(buf[j]!==first[j]||buf[j+1]!==first[j+1]||buf[j+2]!==first[j+2])diff++;
        }
        if(!levels.length||z>1)await window.saveView(id+'-'+z,l.canvas.toDataURL());
        levels.push({z,diff,level:signal/(samples*3),plateaus:plateaus/samples,
          rms:Math.sqrt(energy/(samples*3))});
      }
      const end=k.stats();
      return {w,h,stable:state.every((v,j)=>v===i.record.read[j])&&i.record.rainTime===clock,
        upload:end.mapUploadBytes-start.mapUploadBytes,delta:end.uploadBytes-start.uploadBytes,levels};
    },id);
    report[id]=trial;
    const {levels}=trial;
    assert(trial.stable && !trial.upload,id+' changed state or map allocations');
    assert.equal(levels.at(-1).diff,0,id+' reset');
    assert(levels.slice(1,-1).every(l=>l.diff>4000),id+' missing zoom data');
    console.log(id,levels.map(l=>l.rms.toFixed(1)).join(' '),trial.delta);
  }
  const get=()=>page.evaluate(()=>kintsura.item('magma').layer.view);
  await page.locator('#pick-magma+span').click();
  await page.locator('[data-zoom=in]').click();
  assert.equal((await get()).zoom,2);
  await page.locator('[data-zoom=pan]').click();
  const target=page.locator('[data-kid=magma]');
  const rect=await target.boundingBox();
  await page.mouse.move(rect.x+.5*rect.width,rect.y+.4*rect.height);
  await page.mouse.down();
  await page.mouse.move(rect.x+.75*rect.width,rect.y+.6*rect.height,{steps:8});
  await page.mouse.up();
  const view=await get();
  assert(view.pan && Math.abs(view.x-.125)<.004&&Math.abs(view.y-.15)<.004,JSON.stringify(view));
  await page.locator('[data-zoom=pan]').click();
  await target.focus();
  await target.press('ArrowRight');
  assert(Math.abs((await get()).x-.215)<.004);
  await page.locator('[data-command=pause]').first().click();
  await page.mouse.move(rect.x+.62*rect.width,rect.y+.35*rect.height);
  await page.mouse.down();
  const point=await page.evaluate(()=>({...kintsura.item('magma').hover}));
  assert(Math.abs(point.u-.525)<.005 && Math.abs(point.v-.325)<.005,JSON.stringify(point));
  await page.mouse.up();
  await page.locator('[data-zoom=reset]').click();
  assert.equal((await get()).zoom,1);
  assert.deepEqual(errors,[]);
  await fs.writeFile(path.join(out,'zoom.json'),JSON.stringify(report,null,2));
  console.log(engine,'magnification, reset, panning, picking and storage passed');
} finally {await browser.close()}
