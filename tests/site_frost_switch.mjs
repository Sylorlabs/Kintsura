// Real pointer input and compiled Glasshouse. Only the browser clock is virtual.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir, mkdtemp, rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const engine=process.env.WEBKIT?'webkit':'chromium';
const root=fileURLToPath(new URL('../',import.meta.url));
const out=process.env.BROWSER_OUT||path.join(root,'out/frost-switch');
await mkdir(out,{recursive:true});
const work=await mkdtemp(path.join(out,engine+'-'));
const html=path.join(work,'glasshouse.html');

async function run(browser,switching) {
  const p=await browser.newPage({viewport:{width:1050,height:800}});
  p.setDefaultTimeout(8000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  const start=new Date('2026-01-01T00:00:00Z');
  await p.clock.install({time:start});
  await p.clock.pauseAt(new Date(+start+60000));
  await p.goto(pathToFileURL(html).href);
  // IntersectionObserver runs on the browser's compositor clock.
  async function visible(id) {
    for(let n=0;n<30;n++) {
      await p.clock.fastForward(50);
      if(await p.evaluate(id=>window.kintsura?.item(id).visible,id)) return;
      await p.waitForTimeout(16);
    }
    assert.fail('No visible '+id+' '+errors.join(', '));
  }
  await visible('meadow-bed');
  assert.equal(await p.evaluate(()=>kintsura.stats().quality),'faithful');
  await p.locator('[data-command=settings]').first().click();
  const menu=p.locator('.k-settings');
  await menu.locator('[name=priority]').selectOption('transfer');
  await menu.locator('[value=reference]').check();
  // A conflict with smaller transfers, plus sustained slow draws. The panel
  // should report the low rate while honoring the player's reference lock.
  for(let n=0;n<36;n++) await p.clock.fastForward(50);
  assert.match(await menu.locator('p').innerText(),/Your choice.*Below 60 draws/);
  assert(await menu.locator('[value=reference]').isChecked());
  await p.keyboard.press('Escape');
  await p.evaluate(()=>scrollTo(0,document.body.scrollHeight));
  await visible('window');
  await p.locator('[data-require]').check();
  const button=p.locator('[data-kid=window]');
  const box=await button.boundingBox();
  await p.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await p.clock.fastForward(50);
  await p.evaluate(()=>{
    const k=kintsura,i=k.item('window');
    k.configure(i.id,{radius:.52});
    k.reset(i.id);
    // Reset the fixed-step clock and seed only the first percentage. All
    // subsequent changes, including the unlock event, come from Sylor.
    k.pause(false);
    const slider=document.querySelector('[data-gate] input[type=range]');
    slider.value=59;
    slider.dispatchEvent(new Event('input',{bubbles:true}));
    window.events=[];
    window.snapshot=id=>{
      const {seconds,values}=k.sim.snapshot(id);
      // Base64 preserves every bit, including the sign of zero, over Playwright.
      return {seconds,bytes:btoa(String.fromCharCode(...new Uint8Array(values.buffer)))};
    };
    for(const name of ['unlock','activate']) document.addEventListener('kintsura:'+name,e=>{
      events.push([name,e.detail.id,e.detail.percent??null,Math.round(i.record.seconds*60)]);
    });
  });
  await p.mouse.down();
  const initial=await p.evaluate(()=>{
    const k=kintsura,i=k.item('window');
    window.held=i.pressed;
    const {hiddenCache,drawHz,quality}=k.stats();
    return {locked:held.locked,pressure:held.pressure,hiddenCache,drawHz,quality,allowed:i.allowed,
      percent:Math.floor(100*k.sim.fraction(i.id)+1e-8),events};
  });
  assert.deepEqual([initial.locked,initial.pressure,initial.allowed,initial.percent,initial.events],[true,1,false,59,[]]);
  assert(initial.hiddenCache>0 && initial.drawHz>0 && initial.drawHz<59.5,JSON.stringify(initial));
  assert.equal(initial.quality,'reference');

  const trace=[];
  for(const [tick,choice] of ['economy','reference',null].entries()) {
    const time=await p.evaluate(({tick,choice,switching})=>{
      const k=kintsura,i=k.item('window');
      const state=()=>JSON.stringify([snapshot(i.id),snapshot('meadow-bed'),i.pressed,i.hover,i.queue,i.allowed,events]);
      const before=state();
      if(switching) {
        if(!tick) k.preferences.tune({maxHiddenBytes:0,pointerPressure:25});
        k.preferences.choose(choice);
        k.trim();
      }
      if(before!==state()) throw Error('Policy changed the physical state or input at tick '+tick);
      if(!held || i.pressed!==held || !held.locked || held.pressure!==1 || !i.el.hasPointerCapture(held.id))
        throw Error('Lost original press at tick '+tick);
      return i.record.seconds;
    },{tick,choice,switching});
    assert.equal(time,tick/60);
    await p.clock.fastForward(17);
    const result=await p.evaluate(()=>{
      const k=kintsura,i=k.item('window'),s=k.stats(),gate=s.packing.find(l=>l.id==='gate');
      if(i.pressed!==held || !i.el.hasPointerCapture(held.id)) throw Error('Lost press during draw');
      return {...snapshot(i.id),
        percent:Math.floor(100*k.sim.fraction(i.id)+1e-8),allowed:i.allowed,
        disabled:i.el.getAttribute('aria-disabled'),events,
        quality:s.quality,override:k.preferences.override,layout:gate.layout,reason:gate.reason,
        cache:s.hiddenCache,hz:s.drawHz};
    });
    const {seconds,bytes,percent,allowed,disabled,events,quality,override,layout,reason,cache,hz}=result;
    assert.equal(seconds,(tick+1)/60);
    assert.equal(percent,[60,61,61][tick]);
    assert.deepEqual([allowed,disabled,events],[true,'false',[['unlock','window',60,1]]]);
    const expected=switching?choice:'reference';
    assert.equal(override,expected);
    assert.equal(quality,expected??'faithful');
    assert.deepEqual([layout,reason],quality==='reference'?
      ['interleaved','reference lock']:['split','smaller transfers']);
    assert(hz>0 && hz<59.5);
    if(switching) assert.equal(cache,0);
    trace.push(bytes);
  }
  await p.mouse.up();
  const opened=p.locator('[data-unlocked]');
  assert(!(await opened.isVisible()));
  assert.deepEqual(await p.evaluate(()=>events),[['unlock','window',60,1]]);
  // Only a fresh press may activate. A changed pressure takes effect now.
  await p.mouse.down();
  assert.equal(await p.evaluate(()=>kintsura.item('window').pressed.pressure),switching ? .25 : 1);
  await p.mouse.up();
  assert(await opened.isVisible());
  assert.deepEqual(await p.evaluate(()=>events),[['unlock','window',60,1],['activate','window',null,3]]);
  assert.deepEqual(errors,[]);
  await p.close();
  return trace;
}

let browser;
try {
  execFileSync(process.env.KINTSURA_BIN||path.join(root,'out/sylor-bin/kintsura'),['build','demo/greenhouse','-o',path.join(work,'site'),
    '--standalone',html],{cwd:root,stdio:'inherit',env:{...process.env,TMPDIR:work}});
  browser=await pw[engine].launch({executablePath:process.env.BROWSER_PATH||undefined});
  const reference=await run(browser,false), switched=await run(browser,true);
  for(const [tick,field] of reference.entries())
    assert(field===switched[tick],'Physical field differs at tick '+(tick+1));
  console.log(engine,'PASS · 59 → 60 → 61, same fields per tick, one unlock, one fresh activation');
} finally {
  await browser?.close();
  await rm(work,{recursive:true,force:true});
}
