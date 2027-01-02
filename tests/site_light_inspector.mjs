// Full inspector on a disposable, pinned copy. The repository example stays untouched.
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';

const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fileURLToPath(new URL('../',import.meta.url));
const kit=process.env.KINTSURA_BIN||path.join(root,'out/sylor-bin/kintsura');
const out=path.resolve(process.env.BROWSER_OUT||'out/light-inspector');
await mkdir(out,{recursive:true});
const work=await mkdtemp(path.join(out,'study-'));
const file=name=>path.join(work,name);
const text=name=>readFile(file(name),'utf8');
let server,browser;
try {
  execFileSync(kit,['new',work,'--example','lustre']);
  const shade=await text('shade.syl'),site=await text('site.syl'),law=await text('rule.syl');
  server=spawn(kit,['inspect',work],{stdio:['ignore','pipe','inherit']});
  let url;
  for await (const line of createInterface({input:server.stdout})) {
    if (line.startsWith('http://127.0.0.1:')) {url=line;break;}
  }
  assert(url);
  browser=await pw[process.env.WEBKIT?'webkit':'chromium'].launch({executablePath:process.env.BROWSER_PATH||undefined});
  const page=await browser.newPage({viewport:{width:1440,height:1040}});
  page.setDefaultTimeout(15000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const k=s=>page.locator('.kt-'+s);
  const status=value=>page.waitForFunction(v=>document.querySelector('.kt-inspector output')?.textContent.includes(v),value);
  const current=()=>page.evaluate(()=>kintsura.inspector.describe().light.fields[0]);
  await page.goto(url);
  await k('light-tab').click();
  const info=await current();
  assert.equal(info.name,'violet');
  assert.equal(info.file,'shade.syl');
  assert.equal(info.function,'shade_11');
  assert.equal(info.saved,1);
  assert.deepEqual(info.affected,['wing']);
  assert(info.uses[0].expression.includes('violet'));
  assert.equal(await k('parameters input').count(),1);
  await k('parameters summary').click();
  assert((await k('parameters code').innerText()).includes(info.uses[0].expression));
  // The pressed state gives violet a visible effect. Freeze both simulations,
  // then compare actual pixels with the same Wasm slots and clocks.
  await page.evaluate(()=>{
    const app=kintsura, wing=app.item('wing'), feather=app.item('feather');
    app.pause();
    for(let i=0;i<24;i++) app.sim.step(wing.record,1/60,{u0:.5,v0:.5,u:.5,v:.5,tool:0,pressure:1,aspect:wing.w/wing.h});
    const {wasm}=app,bytes=new Uint8Array(wasm.memory.buffer),copy=bytes.slice();
    const records=[wing,feather].map(i=>[i.record,i.record.read,i.record.write,i.record.seconds,i.record.version]);
    function pixels(item) {
      const {layer,x,y,w,h}=item;
      layer.draw(false);
      const gl=layer.renderer.context;
      const sx=layer.canvas.width/layer.w,sy=layer.canvas.height/layer.h;
      const width=Math.floor(w*sx*.7),height=Math.floor(h*sy*.7);
      const data=new Uint8Array(width*height*4);
      gl.readPixels(Math.floor((x+w*.15)*sx),Math.floor((layer.h-y-h*.85)*sy),
        width,height,gl.RGBA,gl.UNSIGNED_BYTE,data);
      if(!data.some(v=>v)) throw Error('No material pixels');
      return data;
    }
    const a=pixels(wing),b=pixels(feather);
    window.changed=()=>{
      if (wasm!==app.wasm || wasm!==app.sim.wasm || bytes.buffer!==app.wasm.memory.buffer ||
          !copy.every((v,i)=>bytes[i]===v)) throw Error('Changed Wasm or simulation memory');
      records.forEach(([record,read,write,seconds,version],i)=>{
        if ([wing,feather][i].record!==record || record.read!==read || record.write!==write ||
            record.seconds!==seconds || record.version!==version) throw Error('Changed a live slot or clock');
      });
      const diff=(item,base)=>pixels(item).reduce((sum,v,i)=>sum+Number(v!==base[i]),0);
      return [diff(wing,a),diff(feather,b)];
    };
  });
  await k('parameters input[aria-label=violet]').press('Home');
  await page.waitForFunction(()=>kintsura.inspector.describe().light.fields[0].current===0);
  const [wingDiff,featherDiff]=await page.evaluate(()=>changed());
  assert(wingDiff>100 && featherDiff===0,JSON.stringify({wingDiff,featherDiff}));
  await page.screenshot({path:path.join(out,'lighting.png')});
  await assert.rejects(page.evaluate(()=>kintsura.inspector.previewLight({violet:.555})),/steps of/);
  await assert.rejects(page.evaluate(()=>kintsura.inspector.previewLight({burnish:.5})),/invalid/);
  assert.deepEqual(await page.evaluate(()=>changed()),[wingDiff,0]);
  await k('clear').click();
  assert.deepEqual(await page.evaluate(()=>changed()),[0,0]);
  await page.evaluate(async()=>{
    const i=kintsura.inspector;
    const earlier=i.previewLight({violet:.2});
    i.select('feather');
    await earlier;
    if (i.describe().light.fields[0].name!=='burnish') throw Error('Wrong formula');
    await i.previewLight({burnish:.5});
  });
  const [sameWing,changedFeather]=await page.evaluate(()=>changed());
  assert(sameWing===0 && changedFeather>100);
  await k('law-tab').click();
  assert.deepEqual(await page.evaluate(()=>changed()),[0,0]);
  await k('target').selectOption('wing');
  await page.evaluate(async()=>{
    const i=kintsura.inspector,original=kintsura.wasm;
    await i.previewLaw({lift:5});
    await Promise.all([i.previewLight({violet:.6}),i.previewLight({violet:.3})]);
    if (i.describe().law.fields[0].current!==21) throw Error('Previous law still active');
    if (kintsura.wasm!==original) throw Error('Did not restore saved physics');
    kintsura.pause(false);
  });
  assert.equal((await current()).current,.3);
  const first=await page.evaluate(()=>kintsura.inspector.replay());
  assert(first.memory>0 && first.frames===72);
  await k('clear').click();
  const second=await page.evaluate(()=>kintsura.inspector.replay());
  assert.equal(first.frames,second.frames);
  assert.equal(first.memory,second.memory);
  await k('record').click();
  const box=await page.locator('[data-kid=wing]').boundingBox();
  await page.mouse.move(box.x+50,box.y+box.height/2);
  await page.mouse.down();
  await page.mouse.move(box.x+box.width-50,box.y+box.height/2,{steps:8});
  await page.mouse.up();
  await k('record').click();
  const recorded=await page.evaluate(()=>kintsura.inspector.replay());
  assert(recorded.frames>0);
  await page.evaluate(()=>kintsura.inspector.previewLight({violet:.3}));
  const repeat=await page.evaluate(()=>kintsura.inspector.replay());
  assert.equal(recorded.frames,repeat.frames);
  assert.equal(recorded.memory,repeat.memory);
  const live=await page.evaluate(()=>kintsura.light);
  const diff=await page.evaluate(()=>kintsura.inspector.reviewLight());
  assert.deepEqual(diff.affected,['wing']);
  assert(diff.patch.includes('shade.syl') && diff.patch.includes('violet: f64 = 0.3;'));
  assert.equal(await text('shade.syl'),shade);
  await k('save').click();
  await status('Saved');
  assert.equal(await page.evaluate(()=>kintsura.light),live);
  assert.equal(await text('shade.syl'),shade.replace('violet: f64 = 1.0;', 'violet: f64 = 0.3;'));
  assert.equal(await text('site.syl'),site);
  assert.equal(await text('rule.syl'),law);
  assert.equal((await current()).saved,.3);
  await page.evaluate(async()=>{
    const i=kintsura.inspector,saved=kintsura.light;
    await i.previewLight({violet:1});
    i.revertLight();
    if (!saved || saved!==kintsura.light) throw Error('Lost the saved light');
  });
  await page.reload();
  await k('light-tab').click();
  assert.equal((await current()).saved,.3);
  await k('undo').click();
  await status('Restored');
  assert.equal(await text('shade.syl'),shade);
  assert.equal((await current()).saved,1);
  await page.evaluate(async()=>{
    await kintsura.inspector.previewLight({violet:.9});
    await kintsura.inspector.reviewLight();
  });
  const other=law+'\n// edited while reviewing\n';
  await writeFile(file('rule.syl'),other);
  await k('save').click();
  await status('Source changed');
  assert.equal(await text('shade.syl'),shade);
  assert.equal(await text('rule.syl'),other);
  await Promise.all([page.waitForEvent('load'),k('refresh').click()]);
  await k('light-tab').click();
  assert.equal((await current()).saved,1);
  assert.deepEqual(errors,[]);
  console.log('Lighting inspector passed · pressed pixels, tag isolation, state, replay, races, review, save, undo and conflicts');
} finally {
  await browser?.close();
  if (server?.exitCode===null && server.kill('SIGINT')) await once(server,'exit');
  await rm(work,{recursive:true,force:true});
}
