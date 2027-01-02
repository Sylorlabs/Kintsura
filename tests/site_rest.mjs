// A latched material must release the scheduler without throwing away the
// mark. A live autonomous surface is a separate, explicit opt-in.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';

const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root=fileURLToPath(new URL('../',import.meta.url));
const folder=await fs.mkdtemp(path.join(tmpdir(),'kintsura-rest-'));
const cli=(process.env.KINTSURA_BIN||path.join(root,'out/sylor-bin/kintsura'));
const env={...process.env,ARCHIMEDES:process.env.ARCHIMEDES || path.join(root,'out/toolchain-fields/archimedes')};
const local=(process.env.KINTSURA_BIN||path.join(root,'out/sylor-bin/kintsura'));
const build=(...args)=>execFileSync(args[0],args.slice(1),{env,cwd:folder,stdio:'pipe'});
const engine=process.env.WEBKIT?'webkit':'chromium';
let browser;
try {
  build(cli,'new',folder);
  build(local,'law','.');
  const site=path.join(folder,'site.syl'),law=path.join(folder,'rule.syl');
  const original=await fs.readFile(site,'utf8');
  const material=original.replace('ui.grass()', 'ui.frost()').replace('f.wind = 0.72;', 'f.wind = 0.0;')
    .replace('return f;', 'return ui.tagged(f, 1);');
  const rule=(await fs.readFile(law,'utf8')).replace('let rate: f64 = 1.8;', 'let rate: f64 = 0.0;')
    .replace('// @tune 0.1 8','// @tune 0 8');
  assert.match(rule,/let rate: f64 = 0\.0;/);
  await fs.writeFile(law,rule);
  await fs.appendFile(path.join(folder,'site.css'),'\n.k-material{color:#142013;--k-brush-touch:pinch-zoom}\n');
  browser=await pw[engine].launch({executablePath:process.env.BROWSER_PATH||undefined});
  for(const live of [false,true]) {
    const html=path.join(folder,'out',live?'live.html':'idle.html');
    await fs.writeFile(site,live?material.replace('f.wind = 0.0;', 'f.keep_time = 1;'):material);
    build(local,'build','.','--standalone',html);
    const p=await browser.newPage({viewport:{width:720,height:820}});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.goto(pathToFileURL(html).href);
    await p.waitForFunction(()=>window.kintsura?.stats().visible===1);
    const tile=p.locator('[data-kid="sample"]');
    assert.equal(await tile.locator('span').evaluate(e=>getComputedStyle(e).color),'rgb(255, 255, 255)');
    const status=()=>p.evaluate(()=>{
      const k=window.kintsura,s=k.stats();
      return {memory:k.sim.sample('sample',.5,.5).memory,steps:s.steps,scheduled:s.scheduled,
        draws:s.drawCalls,uploads:s.uploadBytes,frames:s.frames};
    });
    const b=await tile.boundingBox();
    await p.mouse.move(b.x+b.width/2,b.y+b.height/2);
    await p.mouse.down();
    await p.waitForFunction(()=>kintsura.sim.sample('sample',.5,.5).memory>.8);
    await p.mouse.up();
    await p.mouse.move(1,1);
    if(!live) await p.waitForFunction(()=>!kintsura.stats().scheduled);
    const a=await status();
    await p.waitForTimeout(400);
    const b2=await status();
    if(live){
      assert(b2.steps>a.steps&&b2.scheduled);
    }else{
      assert.deepEqual(a,b2);
      assert.equal(a.scheduled,false);
    }
    assert(a.memory>.8&&a.memory===b2.memory);
    await tile.click();
    await p.waitForFunction(n=>kintsura.stats().steps>n,b2.steps);
    assert.equal(await p.locator('[data-value]').innerText(),'2');
    assert.deepEqual(errors,[]);
    console.log(engine,{live,first:a,second:b2});
    await p.close();
  }
} finally {
  await browser?.close();
  await fs.rm(folder,{recursive:true,force:true});
}
