// Real document navigations through HTTP and a disconnected folder.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {createInterface} from 'node:readline';
import {fileURLToPath,pathToFileURL} from 'node:url';

const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fileURLToPath(new URL('../',import.meta.url));
const tool=process.env.KINTSURA_BIN||path.join(root,'out/sylor-bin/kintsura');
const engine=process.env.WEBKIT?'webkit':'chromium';
const [site,offline]=process.argv.slice(2).map(dir=>path.resolve(dir));
const out=process.env.BROWSER_OUT||'out/pages-'+engine;
const browser=await pw[engine].launch({executablePath:process.env.BROWSER_PATH||undefined});
const errors=[];
const control=(page,id)=>page.locator('[data-kid="'+id+'"]');

async function serve(args,test) {
  const server=spawn(tool,args,{cwd:root});
  let log='';
  server.stderr.on('data',chunk=>log+=chunk);
  const exit=once(server,'exit');
  try {
    for await (const line of createInterface({input:server.stdout})) {
      const url=line.match(/http:\/\/127\.0\.0\.1:\d+\//);
      if (url) return await test(url[0]);
    }
    throw Error('Server exited before startup\n'+log);
  } finally {
    server.kill('SIGTERM');
    await exit;
  }
}

async function open(url,options={}) {
  const file=url.startsWith('file:');
  // WebKit offline mode blocks file URLs too. Reject any attempted HTTP.
  const page=await browser.newPage({viewport:{width:1280,height:1000},
    offline:file && engine==='chromium',...options});
  page.setDefaultTimeout(10000);
  page.on('pageerror',e=>{errors.push(e.message);console.error(e)});
  await page.route(/^https?:/,r=>{
    if (!file && r.request().url().startsWith(url)) return r.continue();
    errors.push(r.request().url());
    return r.abort();
  });
  page.on('response',r=>{if (r.status()>=400) errors.push(r.url())});
  return page;
}

async function live(page,url) {
  await page.waitForURL(url);
  await page.waitForFunction(()=>window.kintsura?.stats().drawn>0 && !kintsura.hidden);
  const name=new URL(url).pathname.split('/').pop()||'index.html';
  assert.equal(await page.locator('nav [aria-current=page]').getAttribute('href'),name);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),url);
}

async function plate(page,value) {
  await page.locator('[data-k-show="'+value+'"]').waitFor({state:'visible'});
  assert.equal(await page.locator('[data-k-show]:visible').count(),1);
  assert.equal(await page.locator('output[data-value]').textContent(),String(value));
}

async function drag(page,id) {
  const {x,y,width,height}=await control(page,id).boundingBox();
  await page.mouse.move(x+width*.25,y+height*.5);
  await page.mouse.down();
  await page.mouse.move(x+width*.75,y+height*.5,{steps:8});
  await page.mouse.up();
}

async function published(url) {
  const page=await open(url);
  await page.goto(url);
  await live(page,url);
  await page.screenshot({path:path.join(out,'index.png'),fullPage:true});
  const agate=page.getByRole('link',{name:'Examine agate'});
  assert.equal(await agate.getAttribute('href'),'agate.html');
  await drag(page,'green');
  await page.waitForFunction(()=>kintsura.sim.fraction('green')>0);
  assert.equal(page.url(),url);
  await page.evaluate(()=>kintsura.tool=1);
  await agate.click();
  await page.waitForFunction(()=>kintsura.sim.fraction('green',5)>0);
  assert.equal(page.url(),url);
  await page.evaluate(()=>{ kintsura.tool=0; kintsura.pauseMotion() });
  await agate.press('Enter');
  await live(page,url+'agate.html');
  await plate(page,1);
  await page.goBack();
  await live(page,url);
  await page.goForward();
  await live(page,url+'agate.html');
  await page.getByRole('button',{name:'Display settings'}).click();
  await page.locator('[name=quality][value=economy]').check();
  await page.locator('[name=cache]').selectOption('0');
  await page.getByRole('button',{name:'Close'}).click();
  await page.locator('.next a').click();
  await live(page,url+'nacre.html');
  assert.deepEqual(await page.evaluate(()=>[kintsura.stats().quality,kintsura.stats().maxHiddenBytes]),
    ['economy',0]);
  await page.locator('nav a[href="index.html"]').click();
  await live(page,url+'index.html');
  await control(page,'red').click();
  await live(page,url+'copper.html');
  await page.goto(url+'agate.html');
  await live(page,url+'agate.html');
  await page.evaluate(()=>{
    window.changes=[];
    document.addEventListener('kintsura:change',e=>changes.push(e.detail.id));
  });
  await drag(page,'channel');
  await page.waitForFunction(()=>kintsura.sim.fraction('channel')>0);
  await plate(page,1);
  await page.getByRole('button',{name:'Pause motion'}).click();
  const steps=await page.evaluate(()=>kintsura.stats().steps);
  await control(page,'channel').click();
  await plate(page,2);
  await page.screenshot({path:path.join(out,'agate.png'),fullPage:true});
  await control(page,'cabochon').press('Space');
  await plate(page,1);
  assert.equal(await page.evaluate(()=>kintsura.stats().steps),steps);
  assert.deepEqual(await page.evaluate(()=>changes),['channel','cabochon']);
  await page.getByRole('button',{name:'Resume motion'}).click();
  await page.waitForFunction(n=>kintsura.stats().steps>n,steps);

  // Add a conditional layer after startup. Reordering the original controls
  // must preserve their action indices. Hiding the view must release its image.
  await page.evaluate(()=>{
    const layer=document.querySelector('[data-layer]');
    layer.append(layer.querySelector('[data-kid=cabochon]'));
    document.querySelector('[data-model]').insertAdjacentHTML('afterbegin',
      '<div data-k-show="2" style="width:280px"><input id="note"><div class="k-layer" data-layer="extra">'+
      '<button class="k-material" data-kid="detail" data-kind="3">Detail</button></div></div>');
  });
  await page.waitForFunction(()=>kintsura.stats().controls===3 && kintsura.stats().visible===2);
  await control(page,'channel').press('Enter');
  await page.waitForFunction(()=>kintsura.item('detail').visible);
  await page.locator('#note').fill('kept');
  await control(page,'detail').click();
  await page.waitForFunction(()=>kintsura.sim.fraction('detail')>0);
  await control(page,'cabochon').click();
  await page.waitForFunction(()=>!kintsura.item('detail').visible && kintsura.stats().hiddenCache===0);
  const version=await page.evaluate(()=>kintsura.item('detail').record.version);
  await drag(page,'channel');
  assert.equal(await page.evaluate(()=>kintsura.item('detail').record.version),version);
  await control(page,'channel').click();
  await page.waitForFunction(()=>kintsura.item('detail').visible);
  assert.equal(await page.locator('#note').inputValue(),'kept');
  assert.ok(await page.evaluate(()=>kintsura.sim.fraction('detail')>0));
  await page.close();

  const plain=await open(url,{javaScriptEnabled:false});
  await plain.goto(url);
  await plain.getByRole('link',{name:'Examine nacre'}).click();
  await plain.waitForURL(url+'nacre.html');
  assert.equal(await plain.locator('[data-k-show]:visible').count(),2);
  await plain.locator('.next a').click();
  await plain.waitForURL(url+'copper.html');
  await plain.close();
}

async function inspect(url) {
  const page=await open(url);
  await page.goto(url);
  await page.locator('.kt-pick').click();
  await control(page,'green').click();
  assert.equal(page.url(),url);
  assert.equal(await page.locator('.kt-target').inputValue(),'green');
  await page.goto(url+'agate.html');
  await page.locator('.kt-pick').click();
  await control(page,'channel').click();
  await plate(page,1);
  assert.equal(await page.locator('.kt-target').inputValue(),'channel');
  assert.match(await page.locator('.kt-origin').textContent(),/site\.syl/);
  await page.close();
}

try {
  await mkdir(out,{recursive:true});
  await serve(['serve','--dist',site],published);
  const folder=pathToFileURL(offline+'/').href;
  const phone=await open(folder,{viewport:{width:375,height:812},hasTouch:true});
  await phone.goto(folder+'index.html');
  await live(phone,folder+'index.html');
  await control(phone,'green').tap();
  await live(phone,folder+'agate.html');
  await control(phone,'channel').tap();
  await plate(phone,2);
  await phone.screenshot({path:path.join(out,'mobile.png'),fullPage:true});
  await phone.locator('.next a').tap();
  await live(phone,folder+'nacre.html');
  await phone.close();
  if (process.env.ARCHIMEDES) await serve(['inspect','demo/lapidary'],inspect);
  assert.deepEqual(errors,[]);
  console.log(engine,'Lapidary navigation, conditional controls and offline touch passed');
} finally {
  await browser.close();
}
