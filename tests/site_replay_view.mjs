// Exercise a moved file: replay with the network disabled. No compiler needed.
// Optional arguments are additional completed replay directories to check in place.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const engine=process.env.WEBKIT ? 'webkit' : 'chromium';
const executablePath=process.env.BROWSER_PATH || process.env['KINTSURA_'+engine.toUpperCase()] || undefined;
const browser=await pw[engine].launch({executablePath});
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'replay-view-'));
const title='苗 </script><span id="unexpected"> ✺';
const id='Été & <x>';
const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');

function example(n) {
  const folder=path.join(temp,'raw');
  const save=(name,data)=>fs.writeFileSync(path.join(folder,name),JSON.stringify(data));
  for (const host of ['desktop','game']) {
    fs.mkdirSync(path.join(folder,host),{recursive:true});
    for (const image of ['stage-001','stage-002','stage-003','stage-004','stage-012','final'])
      fs.writeFileSync(path.join(folder,host,image+'.png'),pixel);
  }
  const controls=[id,'proof'], sample=[.37,.23];
  const fields=[],input=[],trace=[];
  for (let i=0;i<n;i++) {
    const rest=i>0;
    input.push(rest ? {rest:1} : {ticks:1,id,tool:'brush',pressure:.123456789,start:[.5,.5],end:[.5,.5]});
    fields.push(rest ? [0,1,0,0,0,0,0,0] : [1,1,0,1234568,5000000,5000000,5000000,5000000]);
    trace.push({stage:i+1,tick:i+1,id:rest ? null : id,value:5,actions:1,
      samples:controls.map((key,k)=>({id:key,seconds:(i+1)/60,coverage:k?0:.035,wetness:0,
        at:{memory:k?0:i<2?.96:.02,wetness:0}}))});
  }
  save('input.json',input);
  save('sequence.json',{ids:controls,units:10000000,fields,sample});
  save('report.json',{trace,controls,sample,ticks:n,actions:1,node:process.version,browsers:[],software:true});
  if (n>1) {
    fs.mkdirSync(path.join(folder,'build'));
    save('build/build.json',{model:{title,initial:5,handler:'count',buttons:[{id,label:id},{id:'proof',label:'B'.repeat(90)}]},
      commands:['private-machine-path']});
    fs.writeFileSync(path.join(folder,'desktop/sequence.csv'),'stage,tick,control,width,height,actions,value\n1,1,1,432,138,1,5\n');
    fs.writeFileSync(path.join(folder,'desktop/model.csv'),'action,1,3,5,1,1,3,0,5\n');
  }
  const cli=process.env.KINTSURA_BIN || fileURLToPath(new URL('../out/sylor-bin/kintsura',import.meta.url));
  execFileSync(cli,['replay-view',folder]);
  const html=fs.readFileSync(path.join(folder,'index.html'),'utf8');
  assert(!html.includes(temp) && !html.includes('private-machine-path'));
  const moved=path.join(temp,'Garden #'+n+' 苗');
  fs.renameSync(folder,moved);
  return moved;
}

const errors=[];
try {
  const short=example(1), long=example(1024);
  for (const width of [1366,375]) {
    const page=await browser.newPage({viewport:{width,height:width===375?812:900},hasTouch:width===375});
    page.setDefaultTimeout(8000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.route(/^https?:/,route=>{errors.push(route.request().url());return route.abort();});
    const loc=s=>page.locator(s);
    const text=s=>loc(s).textContent();
    const fit=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),page.url());
    const loaded=async file=>{
      await page.waitForFunction(name=>{
        const image=document.querySelector('img');
        return image?.naturalWidth && image.src.endsWith('/'+name) &&
          document.querySelector('#open').href===image.src && image.parentElement.href===image.src;
      },file);
      await fit();
    };
    const open=async dir=>{
      await page.goto(pathToFileURL(path.resolve(dir,'index.html')).href);
      await loaded('desktop/stage-001.png');
    };
    await open(short);
    assert.equal(await text('#ticks'),'1 tick');
    assert.equal(await text('#title'),'Stroke replay');
    assert.equal(await loc('#views button').count(),2);
    await page.keyboard.press('ArrowRight');
    assert.equal(await text('#position'),'Stage 1 of 1');
    await open(long);
    assert.equal(await text('#title'),title);
    assert.equal(await loc('#unexpected').count(),0);
    assert.equal(await text('#gesture'),'Brush on '+id);
    assert.match(await text('#duration'),/12\.34568% pressure/);
    assert.match(await text('#call'),/count\(\) received 3% memory/);
    assert.equal(await text('#value'),'5');
    assert.equal(await text('#action'),'Activated on release');
    assert.match(await text('#samples'),/Mark appears96%3.5%/);
    await loc('#details').click();
    const raw=JSON.parse(await text('#raw'));
    assert.deepEqual(raw.grid,{pressure:1234568,start:[5000000,5000000],end:[5000000,5000000]});
    assert.deepEqual(raw.pixels.end,[216,69]);
    assert.deepEqual(raw.sample,[.37,.23]);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Escape');
    assert.equal(await text('#position'),'Stage 1 of 1024');
    await loc('#next').click();
    await loaded('desktop/stage-002.png');
    assert.match(await text('#samples'),/Holds steady/);
    await loc('#rail button').nth(2).click();
    assert.match(await text('#samples'),/Down from 96%/);
    await page.keyboard.press('ArrowLeft');
    assert.equal(await text('#position'),'Stage 2 of 1024');
    await loc('#rail [aria-current]').press('End');
    await loaded('desktop/final.png');
    await page.keyboard.press('Home');
    await loaded('desktop/stage-001.png');
    await loc('#fields button').last().click();
    assert.match(await text('#samples'),/Dry/);
    await loc('#jump').selectOption({index:512});
    assert.equal(await text('#position'),'Stage 513 of 1024');
    assert.equal(await loc('img').count(),0);
    assert.equal(await loc('#open').getAttribute('href'),null);
    await loc('#early').click();
    await loaded('desktop/stage-012.png');
    await loc('#next').click();
    await loc('#last').click();
    await loaded('desktop/final.png');
    await loc('#views button').last().click();
    await loaded('game/final.png');
    await loc('#guide').click();
    assert.match(await text('#checks'),/No browser was recorded/);
    await page.keyboard.press('Escape');
    for (const folder of process.argv.slice(2)) {
      await open(folder);
      const {trace,browsers}=JSON.parse(fs.readFileSync(path.join(folder,'report.json')));
      const hosts=['desktop','game',...browsers.map(b=>b.engine)];
      assert.equal(await loc('#views button').count(),hosts.length);
      const last=trace.at(-1);
      await loc('#jump').selectOption({index:trace.length-1});
      for (const [i,host] of hosts.entries()) {
        await loc('#views button').nth(i).click();
        await loaded(host+'/'+(trace.length>12?'final':'stage-'+String(trace.length).padStart(3,'0'))+'.png');
      }
      await loc('#details').click();
      assert.deepEqual(JSON.parse(await text('#raw')).state,last);
      await page.keyboard.press('Escape');
    }
    await page.close();
  }
  assert.deepEqual(errors,[]);
  console.log(engine+' · offline replay at 1366 and 375 px · 1 and 1,024 stages · '+process.argv.slice(2).length+' recordings');
} finally {
  await browser.close();
  fs.rmSync(temp,{recursive:true,force:true});
}
