// Public-package smoke test in an empty project, including offline HTML.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser=await pw[process.env.WEBKIT?'webkit':'chromium'].launch({
  executablePath:process.env.BROWSER_PATH||undefined});
const tmp=await fs.mkdtemp(path.join(tmpdir(),'kintsura-'));
const folder=path.join(tmp,'notes'),single=path.join(tmp,'example.html');
const tool=(process.env.KINTSURA_BIN||path.join(root,'out/sylor-bin/kintsura'));
const env={...process.env,ARCHIMEDES:process.env.ARCHIMEDES||path.join(root,'out/toolchain-fields/archimedes')};
const run=(args,cwd=tmp)=>execFileSync(args[0],args.slice(1),{env,cwd,stdio:'pipe'});
try {
  run([tool,'new',folder]);
  assert.throws(()=>run([tool,'new',folder]),/left alone/);
  const site=path.join(folder,'site.syl');
  const initial=await fs.readFile(site,'utf8');
  const edited=initial.replace('f.wind = 0.72;', 'f.wind = 0.72;\n    f.weight = 0.17;')
    .replace('ui.button("sample", "Try it", "swatch", swatch());',
      'let coat: ui.Finish = swatch();\n    coat.remember = 1;\n    ui.button("sample","Keep","swatch",coat);\n'+
      '    ui.button("other","Temporary","swatch",swatch());\n    ui.connect("sample","other",1.0);');
  await fs.writeFile(site,edited);
  await fs.writeFile(path.join(folder,'site.css'),'.k-material {height:150px} .k-layer {display:flex;gap:1rem}');
  await fs.writeFile(path.join(folder,'kintsura.json'),'{"scope":"lifecycle","quality":"economy"}');
  const local=(process.env.KINTSURA_BIN||path.join(root,'out/sylor-bin/kintsura'));
  run([local,'build','.','--standalone',single],folder);
  run([local,'new',path.join(tmp,'child')],folder);
  await fs.access(path.join(tmp,'child/vendor/kintsura/zk/site.syl'));
  const files=await fs.readdir(path.join(folder,'out/site'));
  assert(!files.some(n=>n.includes('inspector')));
  const p=await browser.newPage({viewport:{width:1200,height:760}});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',req=>{if (/^https?:/.test(req.url())) errors.push('Unexpected network '+req.url())});
  await p.goto(pathToFileURL(single).href);
  const ready=()=>p.waitForFunction(()=>window.kintsura?.stats().visible===2,null,{timeout:6000});
  await ready();
  const setup=await p.evaluate(()=>{
    const k=window.kintsura;
    const active=k.preferences.active;
    k.preferences.choose('reference');
    k.breeze(['sample','other'],-.84);
    const a=k.item('sample'),b=k.item('other');
    // Place two coated tips close enough for contact across an explicit seam.
    const j=(k.sim.cols-1)*8;
    a.record.read[j]=.32;
    a.record.read[j+5]=a.record.read[j+6]=1;
    return [active,a.wind,b.wind,k.connections.length,k.preferences.active];
  });
  assert.deepEqual(setup,['economy',-.84,-.84,1,'reference']);
  await p.waitForFunction(()=>kintsura.sim.fraction('other',5)>0,null,{timeout:3000});
  await p.evaluate(()=>{kintsura.save();kintsura.sleep(true)});
  // Read before the first post-restart simulation step can transfer fresh paint.
  await p.addInitScript(()=>addEventListener('kintsura:ready',()=>{
    const k=window.kintsura;
    window.initial=[k.preferences.active,k.sim.fraction('sample',5)>0,k.sim.fraction('other',5)>0];
  }));
  await p.reload();
  await ready();
  const restored=await p.evaluate(()=>window.initial);
  assert.deepEqual(restored,['reference',true,false]);
  await p.locator('[data-command="settings"]').click();
  await p.locator('.k-restore').click();
  assert.equal(await p.evaluate(()=>kintsura.preferences.active),'economy');
  await p.keyboard.press('Escape');
  await p.evaluate(()=>{
    const k=window.kintsura;
    document.querySelector('[data-bridge]').remove();
    const el=k.item('other').el;
    const rival=el.cloneNode(true);
    rival.dataset.kid='row';
    el.after(rival);
  });
  await p.waitForFunction(()=>kintsura.stats().visible===3);
  const row=p.locator('[data-kid=row]');
  await row.click();
  assert.equal(await p.locator('output[data-value]').innerText(),'1');
  const results=await p.evaluate(async()=>{
    const k=window.kintsura;
    k.pause();
    const a=k.item('sample'), b=k.item('other'), row=k.item('row');
    const original=k.sim.snapshot(a.id),wasmBytes=k.sim.bytes;
    const tick=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const layer=document.createElement('div');
    layer.className='k-layer';layer.dataset.layer='second';
    a.layer.host.after(layer);
    layer.appendChild(a.el);
    a.el.querySelector('span').textContent='Déplacer 苗';
    await Promise.resolve();
    k.pause();
    await tick();
    const moved=k.item(a.id);
    const stable=original.values.every((x,i)=>x===moved.record.read[i]);
    row.record.read[7]=.65;
    const old=row.record;
    const next=row.el;
    for(let i=0;i<32;i++) {
      next.dataset.kid='row-'+i;
      await Promise.resolve();
    }
    const newRow=k.item('row-31');
    let rejected=false;
    try { k.sim.step(old,1/60) } catch {rejected=true}
    const clean=newRow.record.read.every(v=>v===0);
    const held=k.sim.bytes;
    b.el.disabled=true;b.el.click();newRow.el.click();
    const value=k.models.get('counter').value;
    k.pause(false,'workbench');
    newRow.el.click();
    const resumed=k.models.get('counter').value;
    k.breeze(['sample','other'],1.03);
    const isolated=newRow.wind==null;
    next.remove();await Promise.resolve();
    const count=k.stats().controls;
    const active=k.sim.get('other').version, frozen=k.sim.get('sample').version;
    await tick();
    const independent=k.sim.get('other').version>active && k.sim.get('sample').version===frozen;
    k.destroy();
    return {stable,rejected,clean,reused:wasmBytes===held,isolated,value,resumed,count,independent,
      released:k.sim.instances.size,planes:document.querySelectorAll('.k-plane').length};
  });
  assert.deepEqual(results,{stable:true,rejected:true,clean:true,reused:true,isolated:true,value:1,resumed:2,
    count:2,independent:true,released:0,planes:0});
  assert.deepEqual(errors,[]);
  console.log(browser.version(),'offline project, contact, persistence, custom/default settings, cross-layer moves, 32 recycled IDs, partial pause and disposal passed.');
} finally {
  await browser.close();
  await fs.rm(tmp,{recursive:true,force:true});
}
