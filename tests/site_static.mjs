// Test actual requests in an inspector preview and open the same pages from disk.
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {once} from 'node:events';
import {cp,mkdir,mkdtemp} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {createInterface} from 'node:readline';
import {fileURLToPath,pathToFileURL} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const engine=process.env.WEBKIT?'webkit':'chromium';
const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const out=path.resolve(process.env.BROWSER_OUT||'out/static-'+engine);
await mkdir(out,{recursive:true});
const dir=await mkdtemp(path.join(out,'guide-'));
const tool=process.env.KINTSURA_BIN||path.join(root,'out/sylor-bin/kintsura');
const run=(...args)=>execFileSync(tool,args,{cwd:dir});
run('new','app');
await cp(path.join(root,'tests/fixtures/guide'),path.join(dir,'app'),{recursive:true});
run('build','app','--offline-dir','offline');
const browser=await pw[engine].launch({executablePath:process.env.BROWSER_PATH||undefined});
const errors=[];

async function navigate(base,javaScriptEnabled=true) {
  const file=base.startsWith('file:');
  const page=await browser.newPage({javaScriptEnabled,offline:file && engine==='chromium'});
  page.setDefaultTimeout(10000);
  page.on('pageerror',error=>errors.push(error.message));
  const requests=[];
  await page.route(/^https?:/,r=>{
    const url=r.request().url();
    if (!file && url.startsWith(base)) {
      requests.push(new URL(url).pathname);
      return r.continue();
    }
    errors.push(url);
    return r.abort();
  });
  async function article() {
    assert.equal(await page.locator('script,noscript,canvas,.kt-pick').count(),0);
    assert.equal(await page.evaluate(()=>typeof window.kintsura),'undefined');
  }
  await page.goto(base+'index.html');
  await article();
  assert.equal(await page.getByRole('heading').innerText(),'Moss & fern');
  assert.equal(await page.locator('h1').evaluate(e=>getComputedStyle(e).color),'rgb(18, 52, 86)');
  assert.equal(await page.getByAltText('Moss').evaluate(e=>e.naturalWidth),32);
  if (!file) assert.deepEqual([...new Set(requests)].sort(),['/assets/moss.svg','/index.html','/site.css']);
  if (file) {
    await page.getByRole('link',{name:'Notes'}).click();
    await page.waitForURL(base+'notes.html');
  } else {
    await page.getByLabel('Species').fill('fern');
    await page.getByRole('button',{name:'Find'}).click();
    await page.waitForURL(base+'notes.html?species=fern');
    assert.deepEqual([...new Set(requests)].sort(),['/assets/moss.svg','/index.html','/notes.html','/site.css']);
  }
  await article();
  if (javaScriptEnabled) {
    await page.getByRole('link',{name:'Garden'}).click();
    await page.waitForFunction(()=>window.kintsura?.stats().drawn>0);
    if (!file) {
      await page.locator('.kt-pick').waitFor();
      assert.ok(requests.includes('/app.wasm'));
    }
    await page.locator('[data-kid=leaf]').click();
    await page.waitForFunction(()=>document.querySelector('[data-value]').value==='1');
  }
  await page.getByRole('link',{name:'Home'}).click();
  await page.waitForURL(base+'index.html');
  await article();
  await page.close();
}

const server=spawn(tool,['inspect','app'],{cwd:dir,stdio:['ignore','pipe','inherit']});
const exited=once(server,'exit');
try {
  let base;
  for await (const line of createInterface({input:server.stdout})) {
    if (line.startsWith('http://127.0.0.1:')) { base=line; break; }
  }
  assert.ok(base,'Inspector server exited during startup');
  await navigate(base);
  await navigate(base,false);
  await navigate(pathToFileURL(path.join(dir,'offline')+'/').href);
  assert.deepEqual(errors,[]);
  console.log(engine,'articles load only their own resources. Native forms, live navigation and offline links passed.');
} finally {
  server.kill('SIGTERM');
  await exited;
  await browser.close();
}
