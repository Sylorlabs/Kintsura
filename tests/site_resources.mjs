// Browser tests for priority, display cache lifetime and in-progress input.
// Supply the built Glasshouse and Meadow over HTTP, plus a local Atelier.html.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser=await pw[process.env.WEBKIT?'webkit':'chromium'].launch({
  executablePath:process.env.BROWSER_PATH||undefined});
const [web='http://127.0.0.1:8317/',meadow='http://127.0.0.1:8319/',atelier='out/Atelier.html']=process.argv.slice(2);
const folder=process.env.BROWSER_OUT||'out/resources';
await fs.mkdir(folder,{recursive:true});
const errors=[],report={browser:browser.version()};
try {
  const p=await browser.newPage({viewport:{width:1280,height:800}});
  p.setDefaultTimeout(12000);
  p.on('pageerror',e=>errors.push(e.message));
  const launch=async url=>{
    await p.goto(url);
    await p.waitForFunction(()=>window.kintsura?.stats().visible>0);
  };
  await launch(web);
  const settings=p.locator('.k-settings');
  await p.locator('[data-command=settings]').first().click();
  await settings.locator('[name=cache]').selectOption('0');
  await settings.locator('[name=priority]').selectOption('smooth');
  await settings.locator('[value=reference]').check();
  await p.keyboard.press('Escape');
  await launch(web);
  const stored=await p.evaluate(()=>{
    const k=window.kintsura;
    return [k.preferences.priority,k.preferences.active,k.maxHiddenBytes];
  });
  assert.deepEqual(stored,['smooth','reference',0]);
  // Frozen color stays available for a visible pause. Atlas/staging can go.
  report.cache=await p.evaluate(async()=>{
    const k=window.kintsura;
    const i=k.item('meadow-bed'), l=i.layer, id=i.id;
    const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    k.sim.step(i.record,1/60,{u0:.3,u:.7,v0:.3,v:.7,aspect:3,pressure:1,tool:1});
    k.pause(true);
    await frame();
    const color=()=>l.canvas.toDataURL();
    const initial=color(),state=k.sim.snapshot(id);
    const untouched=()=>state.seconds===i.record.seconds && state.values.every((v,j)=>v===i.record.read[j]);
    const before=k.stats();
    k.trim();
    await frame();
    const paused=k.stats();
    const identical=color()===initial && untouched();
    k.sleep(true);
    const hidden=k.stats();
    await frame();
    const later=k.stats();
    k.sleep(false);
    await frame();await frame();
    const restored=k.stats();
    const rebuilt=color()===initial && untouched();
    let sameLock;
    k.preferences.tune({maxHiddenBytes:1e9});
    sameLock=k.preferences.maxHiddenBytes===16777216 && k.preferences.active==='reference';
    k.preferences.tune({maxHiddenBytes:0});
    k.pause(false);
    return {before,paused,hidden,later,restored,identical,rebuilt,sameLock};
  });
  const {before,paused,hidden,later,restored,identical,rebuilt,sameLock}=report.cache;
  assert(before.memory.atlas>0);
  assert.equal(paused.memory.atlas,0);
  assert.equal(paused.memory.color,before.memory.color);
  assert.equal(paused.steps,before.steps);
  assert.equal(hidden.hiddenCache,0);
  assert.equal(hidden.memory.atlas,0);
  assert.equal(hidden.scheduled,false);
  assert.equal(later.uploadBytes,hidden.uploadBytes);
  assert.equal(later.steps,hidden.steps);
  assert(restored.memory.atlas>0);
  assert(identical&&rebuilt&&sameLock);
  // Exercise a live WebGL context cycle without any page reload.
  report.context=await p.evaluate(async()=>{
    const k=window.kintsura, i=k.item('meadow-bed'), l=i.layer, g=l.renderer.context;
    const ext=g?.getExtension('WEBGL_lose_context');
    if (!ext) return {supported:false};
    k.pause();
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const state=i.record.read.slice(), before=l.canvas.toDataURL();
    const event=type=>new Promise((resolve,reject)=>{
      const t=setTimeout(()=>reject(Error('No '+type)),4500);
      l.canvas.addEventListener(type,()=>{clearTimeout(t);resolve()},{once:true});
    });
    let lost=event('webglcontextlost');
    ext.loseContext();await lost;
    await new Promise(r=>setTimeout(r,120));
    let restored=event('webglcontextrestored');
    ext.restoreContext();await restored;
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const result={supported:true,image:before===l.canvas.toDataURL(),
      slots:state.every((v,j)=>v===i.record.read[j]),error:g.getError()};
    k.pause(false);
    return result;
  });
  if (report.context.supported) assert(report.context.image && report.context.slots && report.context.error===0,JSON.stringify(report.context));
  await p.locator('#gate').scrollIntoViewIfNeeded();
  await p.waitForFunction(()=>kintsura.item('window').visible);
  await p.locator('[data-require]').check();
  const box=await p.locator('[data-kid=window]').boundingBox();
  await p.mouse.move(box.x+.58*box.width,box.y+.42*box.height);
  await p.evaluate(()=>{
    window.actions=[];
    for (const type of ['unlock','activate']) document.addEventListener('kintsura:'+type,e=>actions.push([type,e.detail.id,e.detail.percent??null]));
    window.clearance=value=>{
      const slider=document.querySelector('[data-gate] input[type=range]');
      slider.value=value;
      slider.dispatchEvent(new Event('input',{bubbles:true}));
    };
    clearance(30);
  });
  await p.mouse.down();
  report.threshold=await p.evaluate(()=>{
    const k=window.kintsura,i=k.item('window'),held=i.pressed, out=[];
    for (const [n,quality] of [[59,'faithful'],[60,'economy'],[61,'reference']]) {
      clearance(n);
      k.preferences.choose(quality);
      k.trim();
      i.layer.draw(false);
      out.push([Math.round(100*k.sim.fraction(i.id)),k.stats().quality,
        held!==null && i.pressed===held && held.locked,i.allowed]);
    }
    return out;
  });
  assert.deepEqual(report.threshold,[[59,'faithful',true,false],[60,'economy',true,true],[61,'reference',true,true]]);
  await p.mouse.up();
  assert.deepEqual(await p.evaluate(()=>actions),[['unlock','window',60]]);
  await p.evaluate(()=>clearance(100));
  await p.locator('[data-kid=window]').focus();await p.keyboard.press('Enter');
  assert.deepEqual(await p.evaluate(()=>actions),[['unlock','window',60],['activate','window',null]]);
  await p.evaluate(()=>kintsura.preferences.restore());
  await launch(pathToFileURL(path.resolve(atelier)).href);
  const custom=p.locator('select[data-quality-choice]');
  await custom.selectOption('reference');
  await p.locator('[data-command=settings]').first().click();
  assert(await settings.locator('[value=reference]').isChecked());
  await settings.locator('[value=economy]').check();
  assert.equal(await custom.inputValue(),'economy');
  await p.keyboard.press('Escape');
  await custom.selectOption('');
  assert.equal(await p.evaluate(()=>kintsura.preferences.active),'faithful');
  await p.locator('[data-command=settings]').first().click();
  await settings.locator('[value=reference]').check();
  await settings.locator('.k-restore').click();
  assert.equal(await custom.inputValue(),'');
  await p.keyboard.press('Escape');
  await launch(meadow);
  await p.waitForFunction(()=>kintsura.stats().visible===100);
  await p.waitForFunction(()=>!['measuring','pending'].includes(kintsura.stats().packing[0].reason));
  report.measured=await p.evaluate(()=>kintsura.stats());
  assert.equal(report.measured.quality,'faithful');
  if (report.measured.packing[0].reason!=='no GPU timer') {
    assert.equal(report.measured.packing[0].windows.length,4);
    assert(report.measured.packing[0].windows.every(w=>w.cpuN===40));
  }
  await p.evaluate(()=>kintsura.preferences.tune({priority:'transfer'}));
  await p.waitForFunction(()=>kintsura.stats().packing[0].reason==='smaller transfers');
  await p.evaluate(()=>kintsura.preferences.choose('reference'));
  await p.waitForFunction(()=>kintsura.stats().packing[0].reason==='reference lock');
  const raw=await p.evaluate(()=>kintsura.stats().packing[0]);
  assert.equal(raw.layout,'interleaved');
  assert.equal(raw.windows.length,0);
  await p.evaluate(()=>kintsura.preferences.restore());
  assert.deepEqual(errors,[]);
  console.log('PASS • cache eviction, pause, restore, threshold, custom menu, locked reference', JSON.stringify(report.context), JSON.stringify(report.measured.packing));
} finally {
  await fs.writeFile(path.join(folder,'resources.json'),JSON.stringify({...report,errors},null,2));
  await browser.close();
}
