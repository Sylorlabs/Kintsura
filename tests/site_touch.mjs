// Build a disposable app. Use the browser's touch recognizer in Chromium.
// Playwright WebKit supports taps but doesn't expose a native swipe API.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const engine=process.env.WEBKIT?'webkit':'chromium';
const out=path.resolve(process.env.BROWSER_OUT||'out/brush-touch');
await fs.mkdir(out,{recursive:true});
const dir=await fs.mkdtemp(path.join(out,engine+'-'));
const file=name=>path.join(dir,name);
const run=(cmd,...args)=>execFileSync(cmd,args,{
  cwd:dir,stdio:'pipe',env:{...process.env,
    ARCHIMEDES:process.env.ARCHIMEDES||process.env.ZNC||path.join(root,'out/toolchain-fields/archimedes')}});
const fixture=`@import("vendor/kintsura/zk/site.syl") as ui
pub fn main() i32 {
    ui.page("Brush test", "Swipe up, drag_x or drag_y.", "en");
    ui.settings();
    ui.tools();
    ui.model("counter", "count", 0);
    ui.layer("buttons");
    ui.button("sample", "Surface", "frost", ui.tagged(ui.frost(), 3));
    ui.button("regular", "Regular", "frost", ui.frost());
    ui.end_layer();
    ui.readout("Activations");
    ui.end_model();
    ui.layer("other");
    ui.material_link("link", "Continue", "#done", "frost", ui.tagged(ui.frost(), 3));
    ui.panel("panel", "frost", ui.tagged(ui.frost(), 3));
    ui.input("name", "Name", "");
    ui.end_panel();
    ui.end_layer();
    ui.html("<p id='done' style='height:180px'>Done</p>");
    ui.end_page();
    return 0;
}`;
const rule=`fn mark(drag_y: f64, touch: f64, press: f64, old: f64) f64 {
    if (drag_y != 0.0 && touch > 0.0) { return press; }
    return old;
}
pub fn living_effect(kind: i32, tool: i32, dt: f64, time: f64, u: f64, v: f64,
    touch: f64, press: f64, memory: f64, pointer_u: f64, pointer_v: f64,
    dx: f64, dy: f64) f64 {
    if (tool != 0) { return memory; }
    // dx + dy and drag_y in comments do not reserve scrolling.
    return mark(dx + dy, touch, press, memory);
}`;
async function build(source,settings={}) {
  await fs.writeFile(file('rule.syl'),source);
  await fs.writeFile(file('kintsura.json'),JSON.stringify(settings));
  run((process.env.KINTSURA_BIN||path.join(root,'out/sylor-bin/kintsura')),'build','.', '--standalone','touch.html');
}

let browser;
try {
  run((process.env.KINTSURA_BIN||path.join(root,'out/sylor-bin/kintsura')),'new',dir);
  await fs.writeFile(file('site.syl'),fixture);
  await fs.writeFile(file('site.css'),`
    body {margin:24px;min-height:2000px;font:16px system-ui}
    .k-layer {margin:16px 0}
    .k-material {height:105px}
    [data-kid=sample] {height:180px}`);
  await assert.rejects(build(rule,{brushTouch:'vertical'}),/brushTouch/);
  await build(rule);
  browser=await pw[engine].launch({executablePath:process.env.BROWSER_PATH||undefined});
  const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  p.setDefaultTimeout(8000);
  const url='https://touch.invalid/',errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>r.request().url()===url?r.fulfill({path:file('touch.html')}):r.abort());
  const load=async()=>{
    await p.goto(url);
    await p.waitForFunction(()=>window.kintsura?.stats().drawn>0);
  };
  const tile=id=>p.locator('[data-kid='+id+']');
  const sample=tile('sample'),link=tile('link');
  const action=(el=sample)=>el.evaluate(e=>getComputedStyle(e).touchAction);
  const count=()=>p.locator('[data-value]').innerText();
  const command=name=>p.locator('[data-command='+name+']').first().tap();
  const brush=p.locator('[name=brushTouch]'),pressure=p.locator('[name=pressure]');
  const close=()=>p.locator('.k-close').tap();
  const choose=async mode=>{
    await command('settings');
    await brush.selectOption(mode);
    await close();
  };
  const draw='pinch-zoom',scroll='pan-y pinch-zoom';
  await load();
  assert.equal(await action(),draw);
  for (const id of ['regular','link','panel']) assert.equal(await action(tile(id)),scroll);
  const original=await sample.evaluate(e=>Number(e.dataset.kind));
  await p.evaluate(kind=>kintsura.configure('sample',{kind:kind&255}),original);
  assert.equal(await action(),scroll);
  await p.evaluate(kind=>kintsura.configure('sample',{kind}),original);
  assert.equal(await action(),draw);
  await command('settings');
  assert.equal(await brush.inputValue(),'');
  await pressure.selectOption('50');
  await close();
  const client=engine==='chromium'?await p.context().newCDPSession(p):null;
  const swipe=async(el,axis,pan=false)=>{
    await p.evaluate(()=>{
      window.trace=[];
      kintsura.reset('sample');
      if (window.tracing) return;
      window.tracing=true;
      for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])
        document.addEventListener(type,e=>{
          if(e.pointerType==='touch') trace.push([type,kintsura.item('sample').pressed?.pressure]);
        });
    });
    await el.scrollIntoViewIfNeeded();
    const {x,y,width:w,height:h}=await el.boundingBox();
    const start=await p.evaluate(()=>scrollY);
    const send=(type,t)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:t==null?[]:[{
      x:x+w*(axis==='x'?.15+.7*t:.5),y:y+h*(axis==='y'?.85-.7*t:.5),force:.91}]});
    await send('touchStart',0);
    for (let i=1;i<=16;i++) await send('touchMove',i/16);
    await send('touchEnd');
    if (pan) await p.waitForFunction(start=>scrollY>start,start);
    const trace=await p.evaluate(()=>window.trace);
    assert.equal(trace[0][0],'pointerdown');
    assert.equal(trace.at(-1)[0],pan?'pointercancel':'pointerup');
    assert.equal(await p.evaluate(()=>kintsura.item('sample').pressed),null);
    if (!pan) {
      assert.equal(await p.evaluate(()=>scrollY),start);
      assert(trace.length>6 && trace.slice(0,-1).every(([,force])=>force===.5));
      if (el===sample) await p.waitForFunction(()=>kintsura.sim.sample('sample',.5,.5).memory===.5);
    }
    assert.equal(await count(),'0');
  };
  if (client) {
    await swipe(sample,'y');
    await swipe(sample,'x');
  }
  // CSS is authoritative in Automatic. An explicit user choice takes precedence.
  await sample.evaluate(e=>e.style.setProperty('--k-brush-touch','pan-y'));
  assert.equal(await action(),'pan-y');
  await sample.evaluate(e=>e.style.removeProperty('--k-brush-touch'));
  const authored=await p.addStyleTag({content:'button.k-material{touch-action:pan-y}'});
  assert.equal(await action(),'pan-y');
  await choose('draw');
  assert.equal(await action(),draw);
  assert.equal(await action(link),scroll);
  if (client) {
    await swipe(sample,'y');
    await swipe(p.locator('#done'),'y',true);
  }
  await authored.evaluate(e=>e.remove());
  await load();
  assert.deepEqual(await p.evaluate(()=>[kintsura.preferences.brushTouch,kintsura.preferences.pointerPressure]),['draw',50]);
  await choose('scroll');
  assert.equal(await action(),scroll);
  if (client) {
    await swipe(sample,'x');
    await swipe(sample,'y',true);
  }
  await command('settings');
  assert.equal(await pressure.inputValue(),'50');
  await p.locator('.k-restore').tap();
  assert.equal(await brush.inputValue(),'');
  assert.equal(await pressure.inputValue(),'');
  await close();
  await load();
  assert.equal(await action(),draw);
  assert.equal(await p.evaluate(()=>localStorage.getItem(kintsura.preferences.limitsKey)),null);
  if (client) await swipe(link,'y',true);
  assert.equal(p.url(),url);

  await sample.hover();
  assert(await p.evaluate(()=>!!kintsura.item('sample').hover));
  await p.mouse.down();
  await p.mouse.move(3,3,{steps:8});
  await p.mouse.up();
  assert.equal(await count(),'0');
  await sample.tap();
  assert.equal(await count(),'1');
  await sample.press('Enter');
  await sample.press('Space');
  await sample.click();
  assert.equal(await count(),'4');
  for(const tool of ['paint','erase']) {
    await command(tool);
    assert.equal(await action(),draw);
    await sample.tap();
    assert.equal(await count(),'4');
  }
  await command('brush');
  await p.locator('#name').tap();
  await p.keyboard.type('A');
  assert.equal(await p.locator('#name').inputValue(),'A');
  await link.tap();
  await p.waitForURL(url+'#done');

  // A signature and an unrelated helper alone cannot opt in the button.
  const passive=rule.replace('mark(dx + dy, touch, press, memory)','memory');
  await build(passive);
  await load();
  assert.equal(await action(),scroll);
  if (client) await swipe(sample,'y',true);
  await build(passive,{brushTouch:'draw',pointerPressure:35});
  await load();
  assert.equal(await action(),draw);
  await choose('auto');
  assert.equal(await action(),scroll);
  await choose('');
  assert.equal(await action(),draw);
  assert.equal(await p.evaluate(()=>kintsura.preferences.pointerPressure),35);
  if (client) {
    // Both fingers start inside the material. Pinching must still zoom the page.
    await sample.scrollIntoViewIfNeeded();
    const {x,y,width,height}=await sample.boundingBox();
    for (let i=0;i<=10;i++) await client.send('Input.dispatchTouchEvent',{
      type:i?'touchMove':'touchStart',
      touchPoints:[-1,1].map((side,id)=>({id,x:x+width/2+side*(30+9*i),y:y+height/2}))
    });
    await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await p.waitForFunction(()=>visualViewport.scale>1.1);
    assert.equal(await count(),'0');
  }
  assert.deepEqual(errors,[]);
  console.log(engine,'Brush touch PASS',client?'native swipes, scroll, taps and settings':'tap, keyboard, CSS and settings');
} finally {
  await browser?.close();
  await fs.rm(dir,{recursive:true,force:true});
}
