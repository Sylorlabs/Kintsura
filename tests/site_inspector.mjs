// Run against a disposable copy of demo/greenhouse opened with 'inspect'.
// This test saves real source and undoes every change.
import { createRequire } from 'node:module';
import { readFile, mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import path from 'node:path';
const [url,source]=process.argv.slice(2);
if (!url || !source) throw Error('Expected URL and path to the disposable site.syl');
const before=await readFile(source,'utf8');
const require=createRequire(import.meta.url);
const pw=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await pw[process.env.WEBKIT?'webkit':'chromium'].launch({executablePath:process.env.BROWSER_PATH||undefined});
const out=process.env.BROWSER_OUT||'out/browser-proof';
await mkdir(out,{recursive:true});
try {
  const p=await browser.newPage({viewport:{width:1480,height:980}});
  p.setDefaultTimeout(8000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(url);
  await p.waitForSelector('.kt-target');
  const k=s=>p.locator('.kt-'+s);
  const value=(id)=>p.evaluate(id=>kintsura.sim.get(id).recipe.wind,id);
  const active='meadow-bed',sibling='tufts';
  const wind=n=>p.locator('.kt-drawer input[aria-label=Breeze]').evaluate((el,v)=>{
    el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));
  },n);
  await k('replay').click();
  await p.waitForFunction(()=>document.querySelector('.kt-playback').textContent.includes('steps ·'));
  await wind(1.05);
  assert.equal(await value(active),1.05);
  assert.equal(await value(sibling),.76);
  await k('replay').click();
  await p.waitForFunction(()=>document.querySelector('.kt-playback').textContent.includes('Previous'));
  await p.screenshot({path:path.join(out,'inspector.png')});
  for (const scope of ['local','shared']) {
    await k('scope').selectOption(scope);
    await wind(1.14);
    await k('preview').click();
    await k('save').waitFor({state:'visible'});
    const diff=await p.locator('pre').textContent();
    assert(diff.includes('1.14') && diff.includes('site.syl'));
    assert.equal(diff.includes('tuned_meadow_bed'),scope==='local');
    await p.screenshot({path:path.join(out,'review-'+scope+'.png')});
    await k('save').click();
    await p.waitForFunction(()=>document.querySelector('.kt-inspector output').textContent.startsWith('Saved'));
    assert((await readFile(source,'utf8')).includes('wind = 1.14;'));
    assert.equal(await value(active),1.14);
    assert.equal(await value(sibling),scope==='shared'?1.14:.76);
    await p.reload();
    await k('target').waitFor();
    assert.equal(await value(active),1.14);
    assert.equal(await value(sibling),scope==='shared'?1.14:.76);
    await k('undo').click();
    await p.waitForFunction(()=>document.querySelector('.kt-inspector output').textContent.startsWith('Restored'));
    assert.equal(await readFile(source,'utf8'),before);
    assert.equal(await value(active),.76);
  }
  await k('record').click();
  const box=await p.locator('[data-kid=meadow-bed]').boundingBox();
  await p.mouse.move(box.x+15,box.y+45);await p.mouse.down();
  await p.mouse.move(box.x+box.width-15,box.y+47,{steps:8});await p.mouse.up();
  await k('record').click();await k('replay').click();
  await p.waitForFunction(()=>document.querySelector('.kt-playback').textContent.includes('steps ·'));
  await k('pick').click();await p.locator('[data-kid=sage-bed]').click();
  assert.equal(await k('target').inputValue(),'sage-bed');
  assert.equal(await p.locator('[data-entries] li').count(),0);
  await k('hide').click();
  assert(await k('open').isVisible());
  assert.deepEqual(errors,[]);
  console.log('Inspector passed · preview, recorded replay, independent and shared save, fresh reload, undo and picker');
} finally {await browser.close()}
