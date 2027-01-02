// Run with a Rainfall build (single file or site directory). Chromium's
// actual no-WebGL mode, including first paint, input and pixel readback.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const source=resolve(process.argv[2]||'out/Rainfall.html');
const out=resolve(process.env.BROWSER_OUT||'out/software-rain','chromium');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH||undefined,args:['--disable-webgl']});
try {
  for (const dpr of [1,2]) {
    const page=await browser.newPage({viewport:{width:1340,height:946},deviceScaleFactor:dpr});
    page.setDefaultTimeout(12000);
    const errors=[],images=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if (r.url().endsWith('.png')) images.push(r.url())});
    if (source.endsWith('.html')) await page.goto(pathToFileURL(source).href);
    else {
      await page.route('https://rain.test/**',r=>{
        const name=new URL(r.request().url()).pathname.slice(1);
        return r.fulfill({path:join(source,name),contentType:name.endsWith('.mjs')?'text/javascript':undefined});
      });
      await page.goto('https://rain.test/index.html');
    }
    await page.waitForFunction(()=>window.kintsura?.rainfall('glass')?.tick>6);
    assert.equal(await page.evaluate(()=>kintsura.stats().software),true);
    assert.match(await page.locator('.k-software').innerText(),/Software preview/);
    const shot=name=>page.screenshot({path:join(out,name+'-'+dpr+'.png')});
    await shot('shower');
    const rect=await page.locator('[data-kid=glass]').boundingBox();
    await page.mouse.move(rect.x+.15*rect.width,rect.y+.32*rect.height);
    await page.mouse.down();
    await page.mouse.move(rect.x+.85*rect.width,rect.y+.66*rect.height,{steps:12});
    await page.mouse.up();
    await page.waitForFunction(()=>kintsura.rainfall('glass').wiped>0);
    await page.locator('[data-command=pause]').first().click();
    const idle=()=>page.waitForFunction(()=>kintsura.stats().motionPaused&&!kintsura.stats().scheduled);
    await idle();
    await shot('wiped');
    const held=()=>page.evaluate(()=>[kintsura.rainfall('glass'),kintsura.item('glass').layer.canvas.toDataURL()]);
    const before=await held();
    await page.waitForTimeout(140);
    assert.ok(JSON.stringify(await held())===JSON.stringify(before),'Paused water or pixels changed');
    await page.getByRole('button',{name:'Two drops'}).click();
    await idle();
    await shot('sheltered');
    const results=await page.evaluate(()=>{
      const k=kintsura,s=k.sim,item=k.item('glass'),r=item.record,renderer=item.layer.renderer;
      const target={id:r.id,record:r,x:0,y:0,w:600,h:360,visible:true,slot:0};
      const view={zoom:6,x:.5-.5/6,y:.5-.32/6};
      function draw(camera=view) {
        renderer.draw([target],600,360,devicePixelRatio,{density:1},true,false,null,false,{view:camera});
      }
      const check=(ok,name)=>{if (!ok) throw Error(name)};
      const image=()=>renderer.canvas.toDataURL();
      const x=(v,d,n)=>Math.round((v-n*d)*6*devicePixelRatio);
      const contrast=(u,v,w,h)=>{
        const px=renderer.ctx.getImageData(x(u,view.x,600),x(v,view.y,360),
          Math.round(w*6*devicePixelRatio),Math.round(h*6*devicePixelRatio)).data;
        let lo=255,hi=0;
        for (let j=1;j<px.length;j+=4) {lo=Math.min(lo,px[j]);hi=Math.max(hi,px[j])}
        return hi-lo;
      };
      check(r.beads[1]===2 && r.beads[47] && r.beads[29]===0 && item.layer.view.zoom===6,'Initial shelter');
      draw();
      const lens=renderer.rainPreview,bytes=lens.bytes;
      for (let i=64;i<=80;i+=16)
        check(contrast(r.beads[i]-5,r.beads[i+1]-5,10,10)>80,'Missing optical cap');
      check(contrast(258,171,14,20)<40,'Beads outside the shelter');
      draw();
      const pair=image();
      draw({zoom:1,x:0,y:0});
      check(image()!==pair,'Camera ignored');
      draw();
      check(image()===pair && renderer.rainPreview===lens,'Zoom reset lost state or cache');
      let n=0;
      while (!r.beads[9] && n++<300) s.rainStep(r,1/60);
      check(r.beads[9]===1 && r.beads[74]>0,'Missing lobe geometry');
      draw();
      const joined=image(),state=s.snapshot('glass');
      check(joined!==pair,'Join was invisible');
      for(let i=0;i<30;i++) s.rainStep(r,1/60);
      draw();
      const m=r.beads,extent=Math.min(4.2*m[66],m[71]+.62*m[66]);
      check(m[13]===2 && m[18]===1 && extent>m[66]*1.6,'Missing downhill motion');
      const trail=contrast(m[64]-m[77]-4,m[65]-extent*.82,8,extent*.15);
      check(trail>20,'Runner has no visible tail');
      const slide=image();
      s.restore('glass',state);
      draw();
      check(image()===joined,'Restore changed the bridge');
      s.park(r);
      draw();
      check(image()===joined && !!r.savedRain && !r.beads,'Archived paint expanded water');
      s.resume(r);
      renderer.trim(true);
      check(!renderer.rainPreview && image()===joined && renderer.memory.staging===renderer.entries.byteLength,
        'Eviction retained scratch or lost the image');
      draw();
      check(renderer.rainPreview!==lens && image()===joined,'Recreated cache changed pixels');
      s.reset('glass');
      draw();
      check(r.beads?.[1]>500 && !r.beads[29],'Frozen first paint');
      const start=performance.now(),overview={zoom:1,x:0,y:0};
      for(let i=0;i<60;i++) draw(overview);
      const ms=(performance.now()-start)/60;
      check(!k.stats().rainUploadBytes && !k.stats().memory.maps,'GPU-only assets allocated');
      return {n,ms,bytes,trail,joined,slide};
    });
    for (const name of ['joined','slide']) {
      await writeFile(join(out,name+'-'+dpr+'.png'),Buffer.from(results[name].split(',')[1],'base64'));
      delete results[name];
    }
    assert.deepEqual(errors,[]);
    assert.deepEqual(images,[]);
    console.log('Canvas 2D',dpr,results);
    await page.close();
  }
} finally {await browser.close()}
