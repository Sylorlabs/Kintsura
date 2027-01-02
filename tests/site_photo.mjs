// Check the browser's actual pixels, upload lifetime and inspector round trip.
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {createInterface} from 'node:readline';
import {fileURLToPath,pathToFileURL} from 'node:url';

const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const engine=process.env.WEBKIT?'webkit':'chromium';
const root=fileURLToPath(new URL('../',import.meta.url));
const out=path.resolve(process.env.BROWSER_OUT||'out/photo-'+engine);
const single=pathToFileURL(path.resolve(process.argv[2]||'out/Undercurrent.html')).href;
await mkdir(out,{recursive:true});
const work=await mkdtemp(path.join(out,'study-'));
const file=name=>path.join(work,name);
const text=name=>readFile(file(name),'utf8');
function mipBytes(w,h) {
  let total=4;
  while(w>1||h>1) {
    total+=4*w*h;
    w=Math.max(1,Math.floor(w/2));h=Math.max(1,Math.floor(h/2));
  }
  return total;
}
const stones=mipBytes(1536,1024), fern=mipBytes(1983,793);
const browser=await pw[engine].launch({executablePath:process.env.BROWSER_PATH||undefined});
let server;
const errors=[];
const report={engine,version:browser.version()};
const ready=(p,count=2)=>p.waitForFunction(count=>{
  const s=window.kintsura?.stats();
  return s && s.photoUploads>=count && !s.pendingPhotos && !s.pendingMaps;
},count);
const snap=(p,name)=>p.screenshot({path:path.join(out,name+'.png')});
const page=async(width=1370,height=920)=>{
  const p=await browser.newPage({viewport:{width,height}});
  p.setDefaultTimeout(12000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{
    if (/^https?:/.test(r.url()) && !r.url().startsWith('http://127.0.0.1:')) errors.push(r.url());
  });
  return p;
};
try {
  const p=await page();
  await p.route(/^https?:/,r=>r.abort());
  await p.goto(single);
  await ready(p);
  await snap(p,'desktop');
  const before=await p.evaluate(()=>kintsura.stats());
  assert.equal(before.memory.photos,stones+fern);
  assert.equal(before.photoUploadBytes,4*(1536*1024+1983*793));
  assert.equal(before.photoUploads,2);
  assert.equal(before.photoErrors,0);
  assert.equal(before.mapUploads,1);
  assert.equal(before.mapErrors,0);
  assert.equal(before.memory.maps,256*128*4+mipBytes(512,320));
  assert.equal(before.software,false);

  report.pixels=await p.evaluate(()=>{
    const k=kintsura,l=k.layers[0],r=l.renderer,g=r.context;
    k.pause();
    const draw=(ref,scale=1)=>{
      r.draw(l.drawable,l.w,l.h,scale,{density:1,reference:ref},true,false);
      const w=g.drawingBufferWidth,h=g.drawingBufferHeight;
      const data=new Uint8Array(w*h*4);
      g.readPixels(0,0,w,h,g.RGBA,g.UNSIGNED_BYTE,data);
      if(g.getError()) throw Error('Reading the lens failed');
      return data;
    };
    const diff=(a,b,threshold=0)=>{
      let changed=0;
      for(let i=0;i<a.length;i++) if(Math.abs(a[i]-b[i])>threshold) changed++;
      return changed;
    };
    const out=[];
    for(const id of ['run','pane']) {
      for(const i of l.items) k.sim.reset(i.id);
      const record=k.sim.get(id),depth=record.recipe.depth;
      const start=draw(true);
      k.configure(id,{depth:0});
      const flat=draw(false);
      k.configure(id,{depth});
      const restored=draw(true);
      const stroke={u0:.56,v0:.53,u:.56,v:.53,tool:0,pressure:1,aspect:1.7};
      for(let j=0;j<30;j++) k.sim.step(record,1/60,stroke);
      const state=record.read.slice();
      const held=draw(true),packed=draw(false);
      const a=draw(true,1.25),b=draw(false,1.25);
      if(state.some((v,i)=>v!==record.read[i])) throw Error('Drawing changed physical state');
      out.push({id,depth,refraction:diff(start,flat,4),restored:diff(start,restored),
        response:diff(start,held,8),packed:diff(held,packed),scaled:diff(a,b),
        memory:k.sim.sample(id,.56,.53).memory,bytesCompared:held.length+a.length});
    }
    l.invalid=true;
    k.wake();
    return out;
  });
  console.log(report.pixels);
  for (const shot of report.pixels) {
    assert.ok(shot.response>7000 && shot.refraction>2000);
    assert.equal(shot.packed+shot.scaled+shot.restored,0);
  }
  assert.ok(report.pixels[1].memory>.9);
  await p.waitForFunction(()=>!kintsura.stats().scheduled);
  await snap(p,'wiped');

  // The paused image is retained while the GPU storage is reclaimed.
  report.pause=await p.evaluate(async()=>{
    const k=kintsura,l=k.layers[0],start=k.stats(),image=l.canvas.toDataURL();
    k.trim();
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const end=k.stats();
    return {uploaded:start.photoUploads,changed:image!==l.canvas.toDataURL(),maps:end.memory.maps,
      bytes:end.memory.photos,steps:end.steps-start.steps,uploads:end.photoUploads-start.photoUploads};
  });
  assert.deepEqual(report.pause,{uploaded:2,changed:false,bytes:0,maps:0,steps:0,uploads:0});
  await p.evaluate(()=>kintsura.pause(false));
  await ready(p,4);
  await p.evaluate(()=>kintsura.pause());
  await p.waitForFunction(()=>!kintsura.stats().scheduled);
  // Share a single photograph between two different surface kinds.
  await p.evaluate(()=>kintsura.configure('pane',{photo:'assets/riverbed.png'}));
  await p.waitForFunction(n=>kintsura.stats().memory.photos===n,stones);
  assert.equal(await p.evaluate(()=>kintsura.stats().photoUploads),4);
  await p.evaluate(()=>kintsura.configure('pane',{photo:'assets/fern.png'}));
  await ready(p,5);
  for(const change of [{photo:'assets/unknown.png'},{photo:'https://example.org/1.png'},
                       {depth:-.5},{depth:97},{kind:0},{backing:1,backing_roughness:.1}]) {
    assert.equal(await p.evaluate(change=>{
      const k=kintsura,recipe=k.sim.get('run').recipe;
      try { k.configure('run',change);return false; }
      catch {return k.sim.get('run').recipe===recipe;}
    },change),true,JSON.stringify(change));
  }

  // Re-create a real GL context. The owner clock and every field must survive it.
  const canRestore=await p.evaluate(()=>{
    const l=kintsura.layers[0],ext=l.renderer.context.getExtension('WEBGL_lose_context');
    if (!ext) return false;
    window.savedPhotoState=l.items.map(i=>i.record.read.slice());
    window.lostContext=ext;
    ext.loseContext();
    return true;
  });
  if (canRestore) {
    await p.waitForFunction(()=>kintsura.layers[0].lost && !kintsura.stats().memory.photos && !kintsura.stats().memory.maps);
    await p.evaluate(()=>window.lostContext.restoreContext());
    await ready(p,7);
    assert.equal(await p.evaluate(()=>kintsura.stats().memory.maps),before.memory.maps);
    assert.equal(await p.evaluate(()=>kintsura.layers[0].items.every((i,j)=>
      i.record.read.every((x,m)=>x===window.savedPhotoState[j][m]))),true);
  }
  report.restored=canRestore;
  // A zero hidden budget must release images in the same visibility change.
  await p.evaluate(()=>{
    kintsura.maxHiddenBytes=0;
    kintsura.sleep(true);
  });
  const hidden=await p.evaluate(()=>kintsura.stats());
  assert.equal(hidden.hiddenCache+hidden.memory.photos+hidden.memory.maps,0);
  await p.evaluate(()=>kintsura.sleep(false));
  await ready(p,hidden.photoUploads+2);
  report.awake=await p.evaluate(()=>{
    const s=kintsura.stats();
    return {bytes:s.memory.photos,errors:s.photoErrors,uploads:s.photoUploads};
  });
  assert.equal(report.awake.bytes,stones+fern);
  assert.equal(report.awake.errors,0);
  await p.setViewportSize({width:375,height:812});
  await p.waitForFunction(()=>kintsura.item('pane').w<375);
  await snap(p,'phone');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth===innerWidth),true);
  await p.close();

  // A fresh pinned copy permits inspector writes without editing the example.
  execFileSync(process.env.KINTSURA_BIN||path.join(root,'out/sylor-bin/kintsura'),['new',work,'--example','undercurrent']);
  server=spawn(process.env.KINTSURA_BIN||path.join(root,'out/sylor-bin/kintsura'),['inspect',work],{stdio:['ignore','pipe','inherit']});
  let url;
  for await(const line of createInterface({input:server.stdout})) {
    if(line.startsWith('http://127.0.0.1:')) {url=line;break;}
  }
  assert(url);
  const edit=await page(1560,1040);
  const orig=await text('site.syl');
  await edit.goto(url);
  await ready(edit);
  await edit.waitForFunction(()=>!!kintsura.inspector);
  const k=name=>edit.locator('.kt-'+name);
  await k('target').selectOption('run');
  await k('scope').selectOption('shared');
  const depth=edit.getByRole('slider',{name:'Lens depth',exact:true});
  await depth.evaluate(input=>{
    input.value=64.5;
    input.dispatchEvent(new Event('input',{bubbles:true}));
  });
  assert.equal(await edit.evaluate(()=>kintsura.item('run').record.recipe.depth),64.5);
  await k('preview').click();
  await k('save').waitFor({state:'visible'});
  await snap(edit,'inspector');
  await k('save').click();
  const status=word=>edit.waitForFunction(word=>document.querySelector('.kt-inspector output')?.textContent.startsWith(word),word);
  await status('Saved');
  assert.match(await text('site.syl'),/depth = 64\.5;/);
  await edit.reload();
  await ready(edit);
  await edit.waitForFunction(()=>!!kintsura.inspector);
  assert.equal(await edit.evaluate(()=>kintsura.item('run').record.recipe.depth),64.5);
  await k('undo').click();
  await status('Restored');
  assert.equal(await text('site.syl'),orig);
  assert.equal(await edit.evaluate(()=>kintsura.stats().photoErrors),0);
  await edit.close();

  // The served page should issue no download for a pane below the viewport.
  const lazy=await page(1500,880),requests=[];
  await lazy.addInitScript(()=>{
    document.addEventListener('DOMContentLoaded',()=>{
      const sheet=document.createElement('style');
      sheet.textContent='.k-layer article+article{transform:translateY(3000px)}';
      document.head.append(sheet);
    });
  });
  lazy.on('request',r=>{if(r.url().endsWith('.png')) requests.push(new URL(r.url()).pathname)});
  await lazy.goto(url);
  await ready(lazy,1);
  assert.deepEqual(requests,['/assets/riverbed.png']);
  await lazy.evaluate(()=>{
    kintsura.pause();
    kintsura.inspector?.show(false);
    kintsura.item('pane').el.scrollIntoView({block:'center'});
    kintsura.reflow();
  });
  await ready(lazy,2);
  report.lazy={requests,memory:await lazy.evaluate(()=>kintsura.stats().memory.photos)};
  assert.equal(requests.length,3);
  assert.deepEqual(requests.filter(url=>url.startsWith('/assets/')),['/assets/riverbed.png','/assets/fern.png']);
  const maps=requests.filter(url=>url.startsWith('/kintsura-maps/')).sort();
  assert.equal(maps.length,1);
  assert.match(maps[0],/^\/kintsura-maps\/street-[a-f0-9]{16}\.png$/);
  assert.equal(await lazy.evaluate(()=>kintsura.stats().mapErrors),0);
  assert.equal(report.lazy.memory,fern);
  await lazy.close();

  const refused=await page(1490,1000);
  await refused.route('**/assets/fern.png',r=>r.abort());
  await refused.goto(url);
  await refused.waitForFunction(()=>window.kintsura?.stats().photoErrors===1);
  await ready(refused,1);
  assert.match(await refused.locator('.k-software').first().textContent(),/fern\.png/);
  assert.equal(await refused.evaluate(()=>kintsura.stats().memory.photos),stones);
  await refused.locator('[data-kid=run]').press('Enter');
  assert.equal(await refused.locator('[data-value]').textContent(),'1');
  await refused.close();
  assert.deepEqual(errors,[]);
  console.log(report);
  await writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2)+'\n');
} finally {
  await browser.close();
  if (server && server.exitCode===null && server.signalCode===null) {
    const done=once(server,'exit');
    server.kill();
    await done;
  }
  await rm(work,{recursive:true,force:true});
}
