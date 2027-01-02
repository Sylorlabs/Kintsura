// End-to-end against the pinned, disposable component and real compiler.
import {createRequire} from 'node:module';
import {execFileSync,spawn} from 'node:child_process';
import {readFile,writeFile,mkdtemp,mkdir,rm} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fileURLToPath(new URL('../',import.meta.url));
const out=path.resolve(process.env.BROWSER_OUT||'out/law-inspector');
await mkdir(out,{recursive:true});
const work=await mkdtemp(path.join(out,'project-'));
const kit=process.env.KINTSURA_BIN||path.join(root,'out/sylor-bin/kintsura');
const rule=path.join(work,'rule.syl'), site=path.join(work,'site.syl');
const source=`pub fn living_effect(kind: i32, tool: i32, dt: f64, time: f64, u: f64, v: f64,
    touch: f64, press: f64, memory: f64, pointer_u: f64, pointer_v: f64,
    drag_x: f64, drag_y: f64) f64 {
    let rate: f64 = 1.8; // @tune 0.1 8 0.1 "1/s" "How quickly paint dries"
    let gain: f64 = 18.0; // @tune 1 30 1 "1/s" "Strength of each brush stroke"
    let add: f64 = 0.0;
    if (tool == 0 && press > 0.0) { add = gain * touch * press; }
    return living_deposit(memory, dt, add, rate);
}
`;
let browser,server;
try {
  execFileSync(kit,['new',work]);
  const page=(await readFile(site,'utf8')).replace('return f;', 'return ui.tagged(f, 1);')
    .replace('ui.button(', 'ui.tap_button(')
    .replace('    ui.end_layer();','    ui.button("plain", "Plain", "grass", ui.grass());\n    ui.end_layer();');
  await writeFile(site,page);
  await writeFile(rule,source);
  server=spawn(kit,['inspect',work],{stdio:['ignore','pipe','inherit']});
  let url;
  const lines=createInterface({input:server.stdout});
  for await(const line of lines) if(line.startsWith('http://127.0.0.1:')) {url=line;break;}
  assert(url);
  browser=await pw[process.env.WEBKIT?'webkit':'chromium'].launch({executablePath:process.env.BROWSER_PATH||undefined});
  const p=await browser.newPage({viewport:{width:1440,height:1040}});
  p.setDefaultTimeout(10000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  const k=s=>p.locator('.kt-'+s);
  const text=value=>p.waitForFunction(value=>document.querySelector('.kt-inspector output')?.textContent.includes(value),value);
  await p.goto(url);
  await k('law-tab').click();
  const law=await p.evaluate(()=>kintsura.inspector.describe('sample').law);
  assert.deepEqual(law.affected,['sample']);
  assert.equal(law.fields[0].unit,'1/s');
  assert.equal(law.fields[0].default,1.8);
  assert(law.fields[0].uses[0].expression.includes('living_deposit'));
  assert.equal(await p.evaluate(()=>kintsura.inspector.describe('plain').law.applies),false);
  assert.equal(await p.evaluate(()=>kintsura.inspector.describe('sample').origin.recipe),'swatch');
  await p.locator('[data-kid=sample]').click();
  await p.evaluate(()=>{
    const app=kintsura;
    app.pause();
    const r=app.sim.get('sample'),plain=app.sim.get('plain');
    app.sim.step(r,1/60,{u0:.4,v0:.5,u:.6,v:.5,tool:0,pressure:1,aspect:2});
    const memory=app.wasm.memory.buffer;
    const old=new Uint8Array(memory).slice(),handler=app.wasm.count;
    window.checkState=()=>{
      if (app.item('sample').record!==r || app.sim.get('plain')!==plain ||
          app.wasm!==app.sim.wasm || r.p.buffer!==app.wasm.memory.buffer ||
          r.write.buffer!==r.p.buffer || plain.read.buffer!==r.p.buffer ||
          app.wasm.count!==handler || app.models.get('counter').update!==handler)
        throw Error('State or handler identity changed');
      const current=new Uint8Array(r.read.buffer);
      if(!old.every((v,i)=>v===current[i])) throw Error('Lost a slot while rebinding');
      return memory!==app.wasm.memory.buffer;
    };
  });
  assert.equal(await p.evaluate(async()=>{
    await kintsura.inspector.previewLaw({rate:6.2,gain:21});
    return checkState();
  }),true);
  await assert.rejects(p.evaluate(()=>kintsura.inspector.previewLaw({rate:6.25})),/steps of/);
  assert.equal(await p.evaluate(()=>kintsura.inspector.describe().law.fields[0].current),6.2);
  assert.equal(await p.evaluate(()=>{kintsura.inspector.revertLaw();return checkState();}),false);
  await p.evaluate(()=>kintsura.pause(false));
  await p.locator('[data-kid=sample]').click();
  assert.equal(await p.locator('[data-value]').textContent(),'2');
  await k('replay').click();
  await p.waitForFunction(()=>kintsura.inspector.lastReplay());
  const first=await p.evaluate(()=>kintsura.inspector.lastReplay());
  assert(first.memory>0 && first.bytes>0 && first.cpu>=0);
  await p.locator('.kt-parameters input[aria-label=rate]').press('End');
  await p.waitForFunction(()=>kintsura.inspector.describe().law.fields[0].current===8);
  assert.equal(await readFile(rule,'utf8'),source);
  const second=await p.evaluate(()=>kintsura.inspector.replay());
  assert.equal(first.frames,second.frames);
  assert.equal(second.previous.memory,first.memory);
  assert(second.memory<first.memory/2);
  await p.screenshot({path:path.join(out,'tune.png')});
  await k('record').click();
  const box=await p.locator('[data-kid=sample]').boundingBox();
  await p.mouse.move(box.x+25,box.y+40);
  await p.mouse.down();
  await p.mouse.move(box.x+box.width-25,box.y+80,{steps:10});
  await p.mouse.up();
  await k('record').click();
  const recorded=await p.evaluate(async()=>{
    const inspector=kintsura.inspector,fast=await inspector.replay();
    inspector.revertLaw();
    const slow=await inspector.replay();
    await inspector.previewLaw({rate:8});
    const repeat=await inspector.replay();
    return {fast,slow,repeat};
  });
  assert.equal(recorded.fast.frames,recorded.repeat.frames);
  assert.equal(recorded.fast.memory,recorded.repeat.memory);
  assert(recorded.fast.memory<recorded.slow.memory);
  const diff=await p.evaluate(()=>kintsura.inspector.reviewLaw());
  assert(diff.patch.includes('rate: f64 = 8.0;') && diff.patch.includes('rule.syl'));
  assert.equal(await readFile(rule,'utf8'),source);
  await k('save').click();
  await text('Saved');
  assert.equal(await readFile(rule,'utf8'),source.replace('1.8;','8.0;'));
  assert.equal(await readFile(site,'utf8'),page);
  await p.reload();
  await k('law-tab').click();
  assert.equal(await p.evaluate(()=>kintsura.inspector.describe().law.fields[0].saved),8);
  await k('undo').click();
  await text('Restored');
  assert.equal(await readFile(rule,'utf8'),source);
  assert.equal(await p.evaluate(()=>kintsura.inspector.describe().law.fields[0].saved),1.8);
  await p.evaluate(async()=>{
    const inspector=kintsura.inspector;
    await Promise.all([inspector.previewLaw({rate:4}),inspector.previewLaw({rate:5})]);
    if (inspector.describe().law.fields[0].current!==5) throw Error('Older response won');
    await inspector.reviewLaw();
  });
  const changed=source.replace('1.8;','2.7;');
  await writeFile(rule,changed);
  await k('save').click();
  await text('Source changed');
  assert.equal(await readFile(rule,'utf8'),changed);
  await Promise.all([p.waitForEvent('load'),k('refresh').click()]);
  await k('law-tab').click();
  assert.equal(await p.evaluate(()=>kintsura.inspector.describe().law.fields[0].saved),2.7);
  assert.deepEqual(errors,[]);
  console.log('Live law passed · two controls, preserved slots and model, replay, review, save, undo, racing previews and disk conflict recovery');
} finally {
  await browser?.close();
  if (server?.exitCode===null && server.kill('SIGINT')) await once(server,'exit');
  await rm(work,{recursive:true,force:true});
}
