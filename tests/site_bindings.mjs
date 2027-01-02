// Run against a production build of demo/pigment.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await pw[process.env.WEBKIT?'webkit':'chromium'].launch({
  executablePath:process.env.BROWSER_PATH||undefined
});
const errors=[];
const near=(a,b)=>assert(Math.abs(a-b)<1e-9,`${a} should be ${b}`);

async function open(file,width) {
  const p=await browser.newPage({hasTouch:width<500,viewport:{width,height:960}});
  p.setDefaultTimeout(12000);
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(new URL(file,process.argv[2]).href);
  await p.waitForFunction(()=>window.kintsura?.item('field').visible);
  await p.evaluate(()=>{
    window.changes=[];
    document.addEventListener('kintsura:change',({detail})=>{
      changes.push([detail.id,detail.value,Number(document.querySelector('output').value),
        kintsura.controls.get('field')?.record.recipe.weight]);
    });
  });
  return p;
}

async function check(p,value) {
  const {oil,field,thumb,output}=await p.evaluate(()=>({
    oil:kintsura.item('oil').record.recipe,
    field:kintsura.item('field').record.recipe,
    thumb:document.querySelector('[data-kid=mix] input')?.valueAsNumber,
    output:Number(document.querySelector('output').value)
  }));
  assert.equal(output,value);
  if (thumb!==undefined) assert.equal(thumb,value);
  const load=value/100;
  near(oil.roughness,.74-.68*load);
  near(oil.gravity,.78*(1-load));
  near(oil.recovery,1.8-1.5*load);
  near(oil.radius,.09+.16*load);
  near(field.radius,oil.radius);
  near(field.wind,1.1-2.2*load);
  near(field.weight,load);
  near(field.adhesion,load);
  near(field.height,1.18);
  near(oil.stick,.71);
}

try {
  const p=await open('mix.html',1420);
  const slider=p.getByRole('slider',{name:'Paint load'});
  const oil=p.locator('[data-kid=oil]'),field=p.locator('[data-kid=field]');
  const tool=name=>p.locator('[data-command='+name+']').click();
  await check(p,50);
  await slider.press('ArrowRight');
  await check(p,51);
  await slider.press('Home');
  await check(p,0);
  await slider.press('End');
  await check(p,100);
  const dial=await slider.boundingBox();
  await p.mouse.move(dial.x+dial.width-8,dial.y+dial.height/2);
  await p.mouse.down();
  await p.mouse.move(dial.x+dial.width*.35,dial.y+dial.height/2,{steps:6});
  await p.mouse.up();
  const drag=Number(await slider.inputValue());
  assert(drag>25 && drag<45,drag);
  await check(p,drag);
  await oil.press('Enter');
  await check(p,85);
  await field.press('Space');
  await check(p,15);

  // Change load during a captured stroke. Neither the action nor the
  // eventual release of the drag should consume or restart the stroke.
  await tool('paint');
  const box=await field.boundingBox();
  const move=x=>p.mouse.move(box.x+x*box.width,box.y+box.height/2,{steps:5});
  await move(.15);
  await p.mouse.down();
  await move(.45);
  await p.waitForFunction(()=>kintsura.sim.fraction('field',6)>0);
  await slider.press('ArrowUp');
  await check(p,16);
  assert(await p.evaluate(()=>!!kintsura.item('field').pressed));
  await move(.85);
  await p.mouse.up();
  await check(p,16);
  await tool('brush');
  await tool('pause');
  const snapshot=()=>p.evaluate(()=>['field','oil'].map(id=>{
    const r=kintsura.item(id).record;
    return [r.seconds,...r.read];
  }));
  const before=await snapshot();
  assert(before[0].slice(1).some((x,i)=>i%8===6 && x>0),'no wet pigment');
  assert(before[0].slice(1).some((x,i)=>i%8<4 && x!==0),'no motion to preserve');
  await oil.click();
  await check(p,85);
  await field.click();
  await check(p,15);
  await slider.press('ArrowLeft');
  await check(p,14);
  assert.deepEqual(await snapshot(),before);
  const events=await p.evaluate(()=>changes);
  for (const [,value,output,weight] of events) {
    assert.equal(output,value);
    near(weight,value/100);
  }
  assert.deepEqual(events.slice(-6).map(([id,v])=>[id,v]),
    [['oil',85],['field',15],['mix',16],['oil',85],['field',15],['mix',14]]);
  await tool('pause');
  await p.waitForFunction(t=>kintsura.item('field').record.seconds>t,before[0][0]);

  // Reconcile twice, changing the model while its target is absent.
  await p.evaluate(()=>{
    window.detached=kintsura.item('oil').el;
    detached.remove();
  });
  await p.waitForFunction(()=>!kintsura.controls.has('oil'));
  await slider.press('Home');
  await p.evaluate(()=>document.querySelector('[data-layer=plates]').append(detached));
  await p.waitForFunction(()=>kintsura.item('oil')?.visible);
  await check(p,0);
  await oil.click();
  await check(p,85);
  // Unbinding a single field restores the authored value on a production
  // page too. Other fields still follow the model.
  await p.evaluate(()=>{
    window.wind=document.querySelector('[data-k-bind="field"][data-k-param="wind"]');
    wind.remove();
  });
  await slider.press('Home');
  assert.deepEqual(await p.evaluate(()=>{
    const {wind,weight,height}=kintsura.item('field').record.recipe;
    return [wind,weight,height];
  }),[0,0,1.18]);
  await p.evaluate(()=>document.querySelector('[data-model]').append(window.wind));
  await check(p,0);
  await p.close();

  const phone=await open('index.html',360);
  assert(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await check(phone,85);
  await phone.locator('[data-kid=field]').tap();
  await check(phone,15);
  assert(await phone.locator('[data-k-show="15"]').isVisible());
  await phone.locator('[data-kid=oil]').tap();
  await check(phone,85);
  assert(await phone.locator('[data-k-show="15"]').isHidden());
  assert.deepEqual(errors,[]);
  console.log('Pigment bindings passed · mouse, keys, touch, strokes, pause and remount');
} finally {await browser.close()}
