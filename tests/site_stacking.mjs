// Test the browser's final image, including the author's CSS and text.
// A nonempty GL framebuffer alone cannot detect an opaque card covering it.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';

const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const engine=process.env.WEBKIT?'webkit':'chromium';
const browser=await pw[engine].launch({executablePath:process.env.BROWSER_PATH||undefined});
const out=path.resolve(process.env.BROWSER_OUT||'out/stacking-'+engine);
const temp=await fs.mkdtemp(path.join(tmpdir(),'kintsura-stacking-'));
const errors=[];
try {
  await fs.mkdir(out,{recursive:true});
  const src=await fs.readFile(process.argv[2]||'out/Start.html','utf8');
  const button=src.match(/<button [^>]*data-kid="sample"[^>]*>.*?<\/button>/)?.[0];
  assert(button);
  const styles='<style>main{width:640px;margin:0 auto}main>h1,main>p{display:none}'+
    '.k-layer{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:20px 0}'+
    '.k-material{width:100%;height:200px;box-sizing:border-box;transition:none}'+
    '.card{position:relative;min-width:0}.painted{background:linear-gradient(#f0a,#804);overflow:hidden}'+
    '.raised{background:#ff02cd;transform:translateY(0);isolation:isolate}'+
    '.raised button.k-material{background:orange}'+
    '.card .badge{position:absolute;top:1rem;right:1rem;pointer-events:none;color:white}'+
    'body{margin:0!important;padding:0!important}</style>';
  const html=src.replace('</head>',styles+'</head>').replace(button,
    '<div class="card" id="one">'+button+'<span class="badge">01</span></div>'+
    '<div class="card" id="two">'+button.replace('data-kid="sample"','data-kid="other"').replace('Try it','Second')+'</div>');
  const file=path.join(temp,'cards.html');
  await fs.writeFile(file,html);
  for (const scale of [1,2]) {
    const p=await browser.newPage({viewport:{width:720,height:560},deviceScaleFactor:scale});
    p.setDefaultTimeout(10000);
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(()=>addEventListener('kintsura:ready',()=>kintsura.pause()));
    await p.goto(pathToFileURL(file).href);
    await p.waitForFunction(()=>window.kintsura?.stats().drawn===2 && !kintsura.stats().scheduled);
    const initial=await p.evaluate(()=>kintsura.stats());
    assert.equal(initial.tileCopies,0);
    assert.equal(initial.residency.tileBytes,0);
    assert(!initial.software);
    async function capture(name) {
      const png=await p.screenshot({path:path.join(out,name+'-'+scale+'.png')});
      return p.evaluate(async ({source,scale,name})=>{
        const image=new Image();
        image.src='data:image/png;base64,'+source;
        await image.decode();
        const canvas=document.createElement('canvas');
        canvas.width=image.width;canvas.height=image.height;
        const ctx=canvas.getContext('2d');
        ctx.drawImage(image,0,0);
        const reports=[];
        for (const [i,item] of kintsura.layers[0].drawable.entries()) {
          const r=item.el.getBoundingClientRect();
          const pixels=ctx.getImageData(Math.round((r.x+22)*scale),Math.round((r.y+18)*scale),
                                       Math.floor((r.width-44)*scale),Math.floor((r.height-36)*scale)).data;
          if (name==='base') (window.baseline??=[])[i]=pixels;
          let green=0,delta=0,outliers=0;
          for (let j=0;j<pixels.length;j+=4) {
            const d=Math.max(...[0,1,2].map(c=>Math.abs(pixels[j+c]-window.baseline[i][j+c])));
            delta+=d;
            if (d>4) outliers++;
            if (pixels[j+1]>pixels[j]+8 && pixels[j+1]>pixels[j+2]+8) green++;
          }
          const n=pixels.length/4;
          reports.push({id:item.id,green:green/n,error:delta/n,outliers:outliers/n});
        }
        return reports;
      },{source:png.toString('base64'),scale,name});
    }
    for(const report of await capture('base')) assert(report.green>.5,JSON.stringify(report));
    for (const [name,a,b,count] of [['mixed','painted','',1],['both','painted','raised',2],['clear','','',0]]) {
      await p.evaluate(([a,b])=>{
        document.querySelector('#one').className='card '+a;
        document.querySelector('#two').className='card '+b;
      },[a,b]);
      await p.waitForFunction(n=>document.querySelectorAll('.k-tile').length===n&&!kintsura.stats().scheduled,count);
      const s=await p.evaluate(()=>kintsura.stats());
      assert.equal(s.residency.tileBytes,count*312*200*4*scale*scale);
      assert.equal(s.memory.color,initial.memory.color+s.residency.tileBytes);
      assert.equal(s.residency.contexts,1);
      assert.equal(s.steps,initial.steps);
      const reports=await capture(name);
      console.log(scale,name,JSON.stringify(reports));
      for (const report of reports) {
        assert(report.green>.5 && report.error<.25 && report.outliers<.002,JSON.stringify(report));
      }
      const after=await p.evaluate(()=>kintsura.stats());
      assert.equal(after.tileCopies,s.tileCopies);
      assert.equal(after.drawn,s.drawn);
    }
    await p.evaluate(()=>document.querySelector('#one').className='card painted');
    await p.waitForFunction(()=>document.querySelectorAll('.k-tile').length===1);
    await p.evaluate(()=>kintsura.pause(false));
    const sample=p.getByRole('button',{name:'Try it'});
    await sample.click();
    await sample.press('Space');
    await p.waitForFunction(()=>Number(document.querySelector('output[data-value]').value)===2);
    await p.evaluate(()=>document.querySelector('#one').remove());
    await p.waitForFunction(()=>kintsura.stats().controls===1 && !kintsura.stats().residency.tileBytes);
    await p.evaluate(()=>kintsura.destroy());
    assert.equal(await p.locator('.k-tile,.k-plane').count(),0);
    await p.close();
  }
  const grid=await browser.newPage({viewport:{width:1280,height:800}});
  grid.on('pageerror',e=>errors.push(e.message));
  await grid.goto(pathToFileURL(path.resolve(process.argv[3]||'out/Meadow.html')).href);
  await grid.waitForFunction(()=>window.kintsura?.stats().visible===100&&kintsura.stats().drawn>=1000);
  const result=await grid.evaluate(()=>kintsura.stats());
  assert.equal(result.tileCopies,0);
  assert.equal(result.residency.tileBytes,0);
  assert.equal(result.residency.contexts,1);
  assert.deepEqual(errors,[]);
  console.log(engine,'PASS, 100 moving controls, no local copies');
} finally {
  await browser.close();
  await fs.rm(temp,{recursive:true,force:true});
}
