// Use a disposable "new --example pigment" project. This saves and undoes site.syl.
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const [url,source]=process.argv.slice(2);
const before=await readFile(source,'utf8');
const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await pw[process.env.WEBKIT?'webkit':'chromium'].launch({executablePath:process.env.BROWSER_PATH||undefined});
try {
  const p=await browser.newPage({viewport:{width:1480,height:980}});
  p.setDefaultTimeout(12000);
  const errors=[],requests=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{
    if (/\/__kit\/(preview|apply)$/.test(r.url())) requests.push(r.postDataJSON().changes);
  });
  await p.goto(url);
  await p.waitForFunction(()=>window.kintsura?.inspector);
  const drawer=p.locator('.kt-drawer');
  const button=name=>drawer.locator('.kt-'+name);
  const input=name=>drawer.locator('input[aria-label="'+name+'"]');
  const field=(id,name)=>p.evaluate(([id,name])=>kintsura.inspector.describe(id).fields.find(f=>f.name===name),[id,name]);
  const change=(name,value)=>input(name).evaluate((el,value)=>{
    el.value=value;
    el.dispatchEvent(new Event('input',{bubbles:true}));
  },value);
  const tap=id=>p.locator('[data-kid="'+id+'"]').evaluate(el=>el.click());
  const near=(actual,expected)=>assert(Math.abs(actual-expected)<1e-8,actual+' should be '+expected);
  const checkOil=async load=>{
    const rough=await field('oil','roughness');
    near(rough.current,.74-.68*load);
    near(rough.saved,.36);
    assert.equal(rough.binding,'shine');
    assert.equal(rough.readOnly,true);
    assert(await input('Roughness').isDisabled());
    const label=input('Roughness').locator('..');
    assert.match(await label.textContent(),/Read only.*shine/);
    near(Number(await label.locator('b').textContent()),rough.current);
    near((await field('field','wind')).current,1.1-2.2*load);
  };
  await checkOil(.85);
  await change('Roughness',.82); // Even synthetic input must leave a binding alone.
  await checkOil(.85);
  await tap('field');
  await checkOil(.15);
  await button('preview').click();
  assert.match(await drawer.locator('output').textContent(),/Change a field/);
  assert.deepEqual(requests,[]);
  await change('Breeze',.63);
  await tap('oil');
  assert.equal(await input('Breeze').inputValue(),'0.63');
  await assert.rejects(p.evaluate(()=>kintsura.inspector.preview('field',{height:1.7,wind:.32})),/read only.*breeze/);
  assert.equal(await button('target').inputValue(),'oil');
  near((await field('field','height')).current,1.18);
  await button('clear').click();
  await checkOil(.85);
  near((await field('oil','wind')).current,0);
  await p.evaluate(()=>kintsura.inspector.preview('oil',{wind:.71}));
  await tap('field');
  await button('target').selectOption('field');
  assert(await input('Breeze').isDisabled());
  near((await field('oil','wind')).current,0);
  await p.evaluate(()=>kintsura.inspector.revert('oil'));
  await checkOil(.15);

  await change('Length',1.27);
  await button('preview').click();
  await button('save').waitFor();
  await tap('oil');
  assert(await button('save').isVisible());
  await button('save').click();
  await p.waitForFunction(()=>document.querySelector('.kt-inspector output').textContent.startsWith('Saved'));
  assert.deepEqual(requests,[{height:1.27},{height:1.27}]);
  assert.match(await readFile(source,'utf8'),/height = 1\.27/);
  await checkOil(.85);
  near((await field('oil','height')).saved,1.27);
  await p.evaluate(()=>{
    const el=kintsura.item('oil').el;
    el.replaceWith(el.cloneNode(true));
  });
  await button('target').selectOption('oil');
  near((await field('oil','height')).saved,1.27);
  await checkOil(.85);
  await tap('field');
  await button('undo').click();
  await p.waitForFunction(()=>document.querySelector('.kt-inspector output').textContent.startsWith('Restored'));
  assert.equal(await readFile(source,'utf8'),before);
  await checkOil(.15);
  near((await field('oil','height')).current,1);

  // If a live edit assigns a callback to a reviewed field, drop the stale
  // patch. Removing the callback later restores the authored value.
  await change('Length',1.42);
  await button('preview').click();
  await button('save').waitFor();
  await p.evaluate(()=>{
    const binding=document.querySelector('[data-k-bind="oil"][data-k-param="roughness"]');
    binding.dataset.kParam='height';
  });
  assert(await button('save').isHidden());
  assert(await input('Length').isDisabled());
  assert(await input('Roughness').isEnabled());
  near((await field('oil','roughness')).current,.36);
  await p.evaluate(()=>{
    document.querySelector('[data-k-bind="oil"][data-k-param="height"]').dataset.kParam='roughness';
  });
  near((await field('oil','height')).current,1);
  await checkOil(.15);

  // Losing one or all targets must leave no stale selection, save or timer.
  await button('record').click();
  await p.evaluate(()=>{
    window.oil=kintsura.item('oil').el;
    oil.remove();
  });
  await p.waitForFunction(()=>document.querySelector('.kt-target').value==='field');
  assert(await input('Breeze').isDisabled());
  assert.equal(await p.evaluate(()=>kintsura.recording),null);
  await p.evaluate(()=>kintsura.item('field').el.remove());
  await p.waitForFunction(()=>document.querySelector('.kt-inspector').hidden);
  assert.deepEqual(await p.evaluate(()=>kintsura.inspector.controls()),[]);
  await p.evaluate(()=>document.querySelector('[data-layer="plates"]').append(window.oil));
  await button('target').waitFor();
  assert.equal(await button('target').inputValue(),'oil');
  assert(await input('Roughness').isDisabled());
  near((await field('oil','roughness')).current,.74-.68*.15);
  assert.deepEqual(errors,[]);
  console.log('Inspector bindings passed · live values, drafts, review, save, undo and remount');
} finally {await browser.close()}
