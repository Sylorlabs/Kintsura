// Build the complete material library outside the repo. Compare every recipe
// to an independent implementation that imports only the public Finish type.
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
const tmp=await fs.mkdtemp(path.join(tmpdir(),'kintsura-recipes-'));
const folder=path.join(tmp,'studio');
const cli=process.env.KINTSURA_BIN||path.join(root,'out/sylor-bin/kintsura');
const out=path.resolve(process.env.BROWSER_OUT||'out/atelier-proof');
await fs.mkdir(out,{recursive:true});
const env={...process.env,ARCHIMEDES:process.env.ARCHIMEDES||path.join(root,'out/toolchain/archimedes')};
const run=(args,cwd=tmp)=>execFileSync(args[0],args.slice(1),{env,cwd,encoding:'utf8'});
const local=cli;
const build=name=>run([local,'build','.','-o','out/'+name,'--standalone','out/'+name+'.html'],folder);

async function replay(name,capture){
  const p=await browser.newPage({viewport:{width:1230,height:1220}});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  try {
    await p.goto(pathToFileURL(path.join(folder,'out',name+'.html')).href);
    await p.waitForFunction(()=>window.kintsura?.stats().visible>0,null,{timeout:8000});
    const count=await p.evaluate(()=>{kintsura.pause();return kintsura.controls.size});
    assert.equal(count,25);
    const traces=[];
    for (const id of ['light','earth','fibre','flow']) {
      await p.evaluate(id=>document.getElementById(id).scrollIntoView(),id);
      await p.waitForFunction(id=>{
        const l=kintsura.layers.find(l=>l.host.dataset.layer===id);
        return l && l.items.every(i=>i.visible) && !l.invalid;
      },id);
      assert.equal(await p.evaluate(()=>kintsura.stats().mapErrors),0);
      await p.evaluate(id=>{
        const layer=kintsura.layers.find(l=>l.host.dataset.layer===id);
        for (const item of layer.items) kintsura.reset(item.id);
        layer.invalid=true;layer.draw(false);
      },id);
      if(capture) await p.screenshot({path:path.join(out,id+'-still.png')});
      const result=await p.evaluate(async id=>{
        const k=window.kintsura,layer=k.layers.find(l=>l.host.dataset.layer===id);
        const gl=layer.renderer.context;
        const bytes=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);
        const digest=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),
          n=>n.toString(16).padStart(2,'0')).join('');
        const draw=async policy=>{
          layer.renderer.draw(layer.items,layer.w,layer.h,1,policy,true,false);
          gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
          if(gl.getError()!==gl.NO_ERROR || !bytes.some(v=>v)) throw Error('Readback failed');
          return digest(bytes);
        };
        const frames=[];
        const checkpoint=async tick=>{
          const pixels=await draw({reference:true,density:1});
          if(pixels!==await draw({density:1})) throw Error('Reference mismatch in '+id+' at step '+tick);
          const states={};
          for (const i of layer.items) states[i.id]=await digest(i.record.read);
          frames.push({tick,pixels,states});
        };
        await checkpoint(0);
        // Separate the visible response of a custom law from regular paint.
        // A correct field change is insufficient if its shader ignores it.
        const lanes=[];
        for(const item of layer.items){
          for(const lane of [5,7]){
            const grid=item.record.read;
            for(let j=lane;j<grid.length;j+=8) grid[j]=1;
            item.record.dirty=true;
            const altered=await draw({density:1});
            if(altered===frames[0].pixels) throw Error('Invisible lane '+lane+' for '+item.id);
            lanes.push([item.id,lane,altered]);
            for(let j=lane;j<grid.length;j+=8) grid[j]=0;
            item.record.dirty=true;
          }
        }
        if(await draw({density:1})!==frames[0].pixels) throw Error('Lane test left stale pixels');
        for (let t=1;t<=80;t++) {
          for(const i of layer.items) {
            const a=(t-1)/20,b=t/20;
            const stroke=t>20?null:{u0:a,v0:.48+.16*Math.sin(5*a),u:b,v:.48+.16*Math.sin(5*b),
              aspect:i.w/i.h,pressure:.8,tool:t<=10?0:1};
            k.sim.step(i.record,1/60,stroke,t<=35?i.record.recipe.wind:-i.record.recipe.wind);
          }
          if([5,10,15,20,36,80].includes(t)) await checkpoint(t);
        }
        // A mutation must affect the image and only the edited record.
        const mutations=[];
        for(const i of layer.items) {
          const was=i.record.recipe.tint;
          k.configure(i.id,{tint:'#EC00DF'});
          const after=await draw({density:1});
          if(after===frames.at(-1).pixels) throw Error('Undetected color mutation on '+i.id);
          k.configure(i.id,{tint:was});
          mutations.push(i.id);
        }
        if(await draw({density:1})!==frames.at(-1).pixels) throw Error('Mutation leaked across controls');
        return {id,frames,mutations,lanes};
      },id);
      if(capture) await p.screenshot({path:path.join(out,id+'-brushed.png')});
      for(const key of result.mutations) {
        assert.notEqual(result.frames[0].states[key],result.frames[4].states[key],key+' did not react');
      }
      traces.push(result);
    }
    await p.evaluate(()=>kintsura.pause(false));
    const key='impasto';
    const tile=p.locator('[data-kid="'+key+'"]');
    await tile.click();
    assert.equal(await p.locator('[data-selection]').innerText().then(s=>s.toLowerCase()),'cobalt impasto');
    await tile.locator('..').locator('summary').click();
    assert((await p.locator('[data-recipe-source="'+key+'"]').innerText()).includes('ui.surface'));
    if(capture) await p.screenshot({path:path.join(out,'source.png')});
    assert.deepEqual(errors,[]);
    return traces;
  } finally {await p.close()}
}

try {
  run([cli,'new',folder,'--example','atelier']);
  const catalogue=JSON.parse(run([local,'catalog','--json'],folder));
  assert.equal(catalogue.length,25);
  assert(catalogue.every(r=>r.example.includes('ui.surface(') && r.memory && r.tintRole && r.paintRole));
  const powder=JSON.parse(run([local,'catalog','snow','--json'],folder));
  assert.deepEqual(powder.map(r=>r.kind),[10]);
  assert.match(powder[0].paintRole,/ground/);
  assert.equal(JSON.parse(run([local,'catalog','grass','--json'],folder)).length,1);
  build('original');
  const siteFile=path.join(folder,'site.syl');
  let site=await fs.readFile(siteFile,'utf8');
  for (const [src,dst] of [['studio','studio'],['site','basics']]) {
    const original=await fs.readFile(path.join(folder,'vendor/kintsura/demo/finishes',src+'.syl'),'utf8');
    assert(!original.includes('zk/finishes.syl'));
    const copy=original.replace('../../zk/site.syl','vendor/kintsura/zk/site.syl');
    await fs.writeFile(path.join(folder,dst+'.syl'),copy);
  }
  site=site.replace('"vendor/kintsura/zk/finishes.syl"','"studio.syl"')
      .replace('@import("studio.syl")','@import("basics.syl") as basics\n@import("studio.syl")');
  for (const r of catalogue.filter(r=>r.alias==='ui'))
    site=site.replace(', ui.'+r.name+'());',', basics.'+r.name+'());');
  assert.equal((site.match(/basics\.\w+\(\)/g)||[]).length,6);
  await fs.writeFile(siteFile,site);
  build('rebuilt');
  for(const name of ['index.html','app.wasm','shaders.mjs'])
    assert.deepEqual(await fs.readFile(path.join(folder,'out/original',name)),
                     await fs.readFile(path.join(folder,'out/rebuilt',name)),name+' differs');
  const first=await replay('original',true);
  const second=await replay('rebuilt',false);
  assert.deepEqual(second,first);
  await fs.writeFile(path.join(out,'recipes.json'),JSON.stringify({browser:browser.version(),first,second},null,2));
  console.log(browser.version(),'25 public recipes rebuilt in an installed app. All 175 state checkpoints, framebuffer pairs, 50 isolated pigment and memory checks and 25 visible tint changes passed.');
} finally {
  await browser.close();
  await fs.rm(tmp,{recursive:true,force:true});
}
