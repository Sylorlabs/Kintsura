// View candidates from the Sylor thermal solver with the real renderer.
// Keep simulation time and instance seed fixed while varying the flow field.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await pw.chromium.launch({executablePath:process.env.BROWSER_PATH||undefined});
const [root,dir,...samples]=process.argv.slice(2);
try {
  const p=await browser.newPage({viewport:{width:1232,height:820}});
  let sample;
  p.on('pageerror',e=>console.error(e.message.slice(0,512)));
  await p.route('https://flow.test/**',r=>{
    const file=new URL(r.request().url()).pathname.slice(1);
    if(file.startsWith('kintsura-maps/lava-'))return r.fulfill({path:path.resolve(dir,sample+'.png')});
    return r.fulfill({path:path.resolve(root,file),contentType:file.endsWith('.mjs')?'application/javascript':undefined});
  });
  for(sample of samples){
    await p.goto('https://flow.test/index.html');
    await p.waitForFunction(()=>window.kintsura?.item('magma').visible&&!kintsura.item('magma').layer.invalid);
    const [full,small]=await p.evaluate(()=>{
      const k=kintsura;k.pause();
      const i=k.item('magma'),r=i.layer.renderer,f=i.layer.canvas.toDataURL();
      const item={...i,x:0,y:0,w:320,h:160,slot:0};
      item.record.dirty=true;
      r.draw([item],320,160,2,{reference:true,density:1},true,false);
      if(!r.context||r.context.getError()||k.stats().mapErrors)throw Error('Renderer failed');
      return [f,r.canvas.toDataURL()];
    });
    assert(full.length>100000 && small.length>20000);
    for(const [name,src] of [['hero',full],['card',small]])
      await fs.writeFile(path.join(dir,sample+'-'+name+'.png'),Buffer.from(src.split(',')[1],'base64'));
  }
}finally{await browser.close()}
