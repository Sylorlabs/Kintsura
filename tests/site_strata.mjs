// Prove authored layered surfaces on the installed, unprivileged path.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const target=process.env.WEBKIT?'webkit':'chromium';
const browser=await pw[target].launch({executablePath:process.env.BROWSER_PATH||undefined});
const out=path.resolve(process.env.BROWSER_OUT||'out/proof-strata-'+target);
await fs.mkdir(out,{recursive:true});
const dir=await fs.mkdtemp(path.join(tmpdir(),'kintsura-strata-'));
const folder=path.join(dir,'specimens');
const env={...process.env,ARCHIMEDES:process.env.ARCHIMEDES||path.join(root,'out/toolchain-fields/archimedes')};
const run=(cmd,cwd=folder)=>execFileSync(cmd[0],cmd.slice(1),{cwd,env,stdio:'pipe'});
const local=(process.env.KINTSURA_BIN||path.join(root,'out/sylor-bin/kintsura'));
const offline=path.join(folder,'out/index.html');
const dist=path.join(folder,'out/site');
try {
  run([(process.env.KINTSURA_BIN||path.join(root,'out/sylor-bin/kintsura')),'new',folder,'--example','strata'],dir);
  const src=path.join(folder,'site.syl');
  const recipe=await fs.readFile(src,'utf8');
  const build=()=>run([local,'build','.','--standalone',offline]);
  build();
  const release=await fs.readFile(offline);
  const lighting=await fs.readFile(path.join(dist,'shaders.mjs'),'utf8');
  assert(lighting.includes('vec3 under=surfaceRGB')&&lighting.includes('slopeMetal')&&lighting.includes('stria'));
  assert(!lighting.includes('molten-')&&!lighting.includes('float lightBand'));
  const p=await browser.newPage({viewport:{width:1340,height:926}});
  p.setDefaultTimeout(8000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
  await p.goto(pathToFileURL(offline).href);
  await p.waitForFunction(()=>window.kintsura?.stats().visible===2 && !kintsura.layers[0].invalid);
  assert.equal(await p.evaluate(()=>kintsura.stats().mapErrors),0);
  const tile=id=>p.locator('[data-kid="'+id+'"]');
  await p.screenshot({path:path.join(out,'covered.png'),fullPage:true});
  await tile('dune').click();
  await tile('geode').focus();
  await p.keyboard.press('Enter');
  await p.keyboard.press('Space');
  assert.equal(await p.locator('output[data-value]').innerText(),'3');
  const box=await tile('dune').boundingBox();
  await p.mouse.move(box.x+.1*box.width,box.y+.3*box.height);
  await p.mouse.down();
  for(let n=1;n<=32;n++) {
    await p.mouse.move(box.x+(.1+n*.025)*box.width,box.y+(.35+n*.01)*box.height);
    await p.waitForTimeout(16);
  }
  await p.mouse.up();
  assert.equal(await p.locator('output[data-value]').innerText(),'3');
  await p.waitForFunction(()=>kintsura.sim.fraction('dune')>.01);
  await p.screenshot({path:path.join(out,'stroke.png')});
  const proof=await p.evaluate(()=>{
    const k=window.kintsura;
    k.pause();
    const layer=k.layers[0],r=layer.renderer,gl=r.context;
    if(!gl)throw Error('This test requires WebGL 2');
    const draw=reference=>{
      r.draw(layer.items,layer.w,layer.h,1,{density:1,reference},true,false);
      const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
      const data=new Uint8Array(w*h*4);
      gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,data);
      if(gl.getError()!==gl.NO_ERROR)throw Error('Readback failed');
      return data;
    };
    const compare=(a,b)=>{
      let changed=0,max=0,total=0;
      for(let i=0;i<a.length;i++){
        const n=Math.abs(a[i]-b[i]);
        if (n)changed++;
        max=Math.max(max,n);total+=n;
      }
      return {changed,max,total,bytes:a.length};
    };
    const sim=k.sim;
    const tests=[];
    for(const id of ['dune','geode']) {
      for(const i of layer.items)sim.reset(i.id);
      const material=sim.get(id);
      const copy={...material.recipe};
      const original=draw(false);
      const hold={u0:.5,v0:.4,u:.5,v:.4,pressure:1,tool:0,aspect:1.7};
      for(let n=0;n<44;n++)sim.step(material,1/60,hold);
      const steady=sim.sample(id,.5,.4).memory;
      if(id==='dune'){
        for(let n=1;n<=42;n++){
          const u=.07+n*.02;
          sim.step(material,1/60,{...hold,u0:u-.02,u});
        }
      }
      const active=sim.sample(id,.5,.4).memory;
      const layered=draw(false);
      const exact=compare(layered,draw(true));
      sim.configure(id,{backing:0});
      const plain=draw(true);
      sim.configure(id,copy);
      const restored=draw(false);
      for(let n=0;n<60;n++)sim.step(material,1/60);
      const settled=sim.sample(id,.5,.4).memory;
      tests.push({id,steady,active,settled,backing:copy.backing,exact,cover:compare(original,layered),
                  backingVisible:compare(plain,layered),restored:compare(restored,layered)});
    }
    // Replay a curved sweep on the left, then two warm contacts on the right.
    for (const item of layer.items) sim.reset(item.id);
    for(let n=1;n<=92;n++){
      const u=.053+.0097*n;
      const wave=x=>.43+.16*Math.sin(x*7.2);
      sim.step(sim.get('dune'),1/60,{u0:u-.0097,v0:wave(u-.0097),u,v:wave(u),aspect:1.7,pressure:1,tool:0});
      const x=.21+Math.min(n,80)*.007,y=.51+.15*Math.cos(n/25);
      sim.step(sim.get('geode'),1/60,{u0:x-.007,v0:y,u:x,v:y,aspect:1.7,pressure:1,tool:0});
    }
    draw(false);
    return tests;
  });
  for(const row of proof) {
    assert(row.id==='geode'?row.steady>.7:row.steady===0);
    assert(row.active>.5&&row.settled<row.active);
    assert.equal(row.backing,row.id==='dune'?8:12);
    assert(row.cover.changed>10000&&row.backingVisible.changed>5000);
    assert.equal(row.exact.changed,0);
    assert.equal(row.restored.changed,0);
  }
  await p.screenshot({path:path.join(out,'revealed.png'),fullPage:true});
  await p.setViewportSize({width:390,height:844});
  await p.waitForTimeout(250);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
  await p.screenshot({path:path.join(out,'mobile.png'),fullPage:true});
  await p.close();
  assert.deepEqual(errors,[]);
  for (const invalid of ['ui.grass()', 'ui.reveal(copper, fine)']) {
    await fs.writeFile(src,recipe.replace('ui.reveal(fine, copper)','ui.reveal(fine, '+invalid+')'));
    assert.throws(build,/ui.reveal needs two non-fibre surfaces/);
    assert.deepEqual(await fs.readFile(offline),release);
  }
  await fs.writeFile(src,recipe.replace('ui.reveal(fine, copper)','ui.coat(fine, ui.pigment("#CA7400"))')
    .replace('ui.reveal(ice, rock)','ice'));
  build();
  const minimal=await fs.readFile(path.join(dist,'shaders.mjs'),'utf8');
  assert(!minimal.includes('vec3 under=surfaceRGB')&&!minimal.includes('slopeMetal')&&!minimal.includes('stria'));
  await fs.writeFile(path.join(out,'checks.json'),JSON.stringify({engine:browser.version(),proof},null,2));
  console.log(target,'Both backings visible, exact readback, no drag activation and smaller single-layer build');
} finally {
  await browser.close();
  await fs.rm(dir,{recursive:true,force:true});
}
