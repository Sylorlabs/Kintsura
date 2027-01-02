// Mouse and touch override. Pen pressure and hover remain independent.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const name=process.env.WEBKIT?'webkit':'chromium';
const browser=await pw[name].launch({executablePath:process.env.BROWSER_PATH||undefined});
const out=path.resolve(process.env.BROWSER_OUT||'out/pressure-'+name);
const url=process.argv[2]||'http://127.0.0.1:8317/';
const errors=[];
try {
  await fs.mkdir(out,{recursive:true});
  const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  p.setDefaultTimeout(9000);
  p.on('pageerror',e=>errors.push(e.message));
  async function load(){
    await p.goto(url);
    await p.waitForFunction(()=>window.kintsura?.stats().drawn>0);
  }
  await load();
  const dialog=p.getByRole('dialog');
  const open=()=>p.locator('[data-command=settings]').first().click();
  const select=dialog.locator('select[name=pressure]');
  const close=()=>dialog.getByRole('button',{name:'Close'}).click();
  await open();
  assert.equal(await select.inputValue(),'');
  await select.selectOption('25');
  await dialog.locator('select[name=priority]').selectOption('smooth');
  await p.screenshot({path:path.join(out,'pressure.png')});
  assert(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await close();
  await load();
  assert.deepEqual(await p.evaluate(()=>[kintsura.preferences.pointerPressure,kintsura.preferences.priority]),[25,'smooth']);
  const button=p.locator('[data-kid="meadow-bed"]');
  await button.scrollIntoViewIfNeeded();
  const {x,y,width,height}=await button.boundingBox();
  await p.mouse.move(x+.45*width,y+.5*height);
  await p.mouse.down();
  const force=()=>p.evaluate(()=>kintsura.item('meadow-bed').pressed?.pressure);
  assert.equal(await force(),.25);
  await p.evaluate(()=>kintsura.preferences.tune({pointerPressure:95}));
  await p.mouse.move(x+.55*width,y+.5*height);
  assert.equal(await force(),.25,'a settings change should only affect the next stroke');
  await p.mouse.up();
  await p.mouse.down();
  assert.equal(await force(),.95);
  await p.mouse.up();
  const values=await button.evaluate(el=>{
    const k=window.kintsura, item=k.item(el.dataset.kid);
    const original=el.setPointerCapture;
    el.setPointerCapture=()=>{}; // Synthetic pointers have no OS capture token.
    const r=el.getBoundingClientRect(), out=[];
    const send=(type,pointerType,pressure)=>{
      el.dispatchEvent(new PointerEvent(type,{clientX:r.x+.3*r.width,clientY:r.y+.5*r.height,
        pressure,pointerType,isPrimary:true,button:0,pointerId:88,bubbles:true}));
    };
    const stroke=(tool,reported)=>{
      item.cancel();
      send('pointerdown',tool,reported);
      out.push(item.pressed.pressure);
      send('pointerup',tool,0);
      out.push(item.queue.at(-1).pressure);
      item.cancel();
    };
    try {
      stroke('touch',.5);
      stroke('pen',.63);
      stroke('pen',0);
      k.preferences.tune({pointerPressure:0});
      stroke('mouse',.5);
      k.preferences.tune({pointerPressure:'device'});
      stroke('touch',.5);
      stroke('mouse',.5);
      send('pointermove','pen',.83);
      out.push(item.queue.at(-1).pressure);
      k.preferences.tune({pointerPressure:37});
    } finally { item.cancel();el.setPointerCapture=original; }
    return out;
  });
  assert.deepEqual(values,[.95,.95,.63,.63,0,0,0,0,.5,.5,1,1,0]);
  await open();
  assert.equal(await select.inputValue(),'37');
  await dialog.locator('.k-restore').click();
  assert.equal(await select.inputValue(),'');
  await close();
  assert.equal(await p.evaluate(()=>kintsura.preferences.pointerPressure),null);
  const developer=await p.evaluate(()=>{
    const Prefs=kintsura.preferences.constructor;
    const prefs=new Prefs('pressure-test','faithful',{pointerPressure:80});
    const values=[prefs.pointerPressure];
    prefs.tune({pointerPressure:'device'});
    values.push(prefs.pointerPressure);
    prefs.restore();
    values.push(prefs.pointerPressure);
    for (const v of [-1,true,101,.5,'slow']) {
      try { prefs.tune({pointerPressure:v});values.push('accepted'); }
      catch (e) {if (!(e instanceof RangeError)) throw e;}
    }
    prefs.destroy();
    return values;
  });
  assert.deepEqual(developer,[80,null,80]);
  assert.deepEqual(errors,[]);
  console.log(name,'pointer pressure PASS',JSON.stringify({values,developer}));
} finally {await browser.close();}
