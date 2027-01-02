// A study must keep the original control, world geometry and every stored
// value. Sampling with more physical pixels must not create more physics.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const engine=process.env.WEBKIT?'webkit':'chromium';
const out=path.resolve(process.env.BROWSER_OUT||'out/closeup',engine);
const url=pathToFileURL(path.resolve(process.argv[2]||'out/Atelier.html')).href;
const b=await pw[engine].launch({executablePath:process.env.BROWSER_PATH||undefined});
const errors=[];
try {
  await fs.mkdir(out,{recursive:true});
  for(const phone of [false,true]) {
    const viewport=phone?{width:375,height:844}:{width:1340,height:890};
    const ratio=phone?2:1;
    const p=await b.newPage({viewport,isMobile:phone,hasTouch:phone,deviceScaleFactor:ratio});
    const name=phone?'phone':'desktop';
    p.setDefaultTimeout(11000);
    p.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,380))});
    p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
    await p.goto(url);
    await p.waitForFunction(()=>window.kintsura?.stats().visible&&!kintsura.stats().pendingMaps);
    const press=async loc=>phone?loc.tap():loc.click();
    await press(p.locator('[data-command=pause]').first());
    const ids=await p.locator('[data-closeup]').evaluateAll(list=>list.map(e=>e.dataset.closeup));
    assert.equal(ids.length,25);
    assert.equal(new Set(ids).size,25);
    const live=async id=>p.waitForFunction(id=>{
      const k=kintsura,i=k.item(id),s=k.stats();
      return i.visible && !i.layer.invalid && !s.pendingMaps && !s.scheduled;
    },id);
    const report={};
    const check=async id=>{
      const start=await p.evaluate(id=>{
        const k=kintsura,i=k.item(id);
        const s=window.proof;
        const after=k.sim.snapshot(id);
        if(i.el!==s.el||i.record!==s.record||i.w!==s.w||i.h!==s.h) throw Error('Identity changed for '+id);
        if(after.seconds!==s.snap.seconds || after.rainTime!==s.snap.rainTime ||
            !after.values.every((v,j)=>Object.is(v,s.snap.values[j])) ||
            (after.moisture && !after.moisture.every((v,j)=>Object.is(v,s.snap.moisture[j]))))
          throw Error('Camera changed physical state for '+id);
        const l=i.layer,c=l.canvas,g=l.renderer.context;
        if(!g || g.isContextLost() || g.getError()) throw Error('WebGL issue with '+id);
        return {w:i.w,h:i.h,steps:i.record.version,pixelWidth:c.width,pixelHeight:c.height,
          cssWidth:c.getBoundingClientRect().width,cssHeight:c.getBoundingClientRect().height,
          shown:k.stats().visible,zoom:l.view?.zoom||1,mem:k.stats().memory.color,
          overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth+1};
      },id);
      assert.equal(start.overflow,false,'Horizontal overflow on '+id);
      return start;
    };
    for(const id of (phone?['grass','rain_glass','stoneware','fur','water','resin']:ids)) {
      const open=p.locator('[data-closeup="'+id+'"]');
      await open.evaluate(el=>el.scrollIntoView({block:'center'}));
      await live(id);
      // Mark each material before taking the snapshot. The pause applies
      // to user motion. A direct deterministic step seeds the test state.
      await p.evaluate(id=>{
        const k=kintsura,i=k.item(id),r=i.record,l=i.layer;
        const stroke={u0:.46,v0:.41,u:.54,v:.57,pressure:.64,aspect:i.w/i.h,tool:1};
        k.sim.step(r,1/60,stroke,r.recipe.wind);
        if(r.recipe.rain) k.sim.rainStep(r,1/60);
        l.invalid=true;l.draw(false);
        window.proof={el:i.el,record:r,w:i.w,h:i.h,snap:k.sim.snapshot(id)};
      },id);
      await press(open);
      const dialog=p.locator('.k-study[open]');
      await dialog.waitFor();
      await live(id);
      const info=report[id]=await check(id);
      assert.equal(info.shown,1);
      assert(Math.abs(info.pixelWidth-info.cssWidth*ratio)<1.1 && Math.abs(info.pixelHeight-info.cssHeight*ratio)<1.1);
      if(id==='water'||id==='fur'||id==='rain_glass'||id==='honey'||id==='grass')
        await p.screenshot({path:path.join(out,name+'-'+id+'.png')});
      await p.evaluate(id=>{
        const k=kintsura,i=k.item(id);
        k.magnify(i.layer.host.dataset.layer,64,.35,.74);
      },id);
      await live(id);
      const near=await check(id);
      assert.equal(near.zoom,64);assert.equal(near.pixelWidth,info.pixelWidth);assert.equal(near.pixelHeight,info.pixelHeight);
      if(id==='water'||id==='fur'||id==='grass')await p.screenshot({path:path.join(out,name+'-'+id+'-64.png')});
      if(id==='water') {
        await press(dialog.locator('[data-zoom=reset]'));
        await press(dialog.locator('[data-zoom=in]'));
        await press(dialog.locator('[data-zoom=pan]'));
        const plate=await dialog.locator('[data-kid]').boundingBox();
        await p.mouse.move(plate.x+plate.width*.5,plate.y+plate.height*.4);
        await p.mouse.down();
        await p.mouse.move(plate.x+plate.width*.75,plate.y+plate.height*.6,{steps:8});
        await p.mouse.up();
        const v=await p.evaluate(()=>({...kintsura.study.item.layer.view}));
        assert(v.pan&&Math.abs(v.x-.125)<.006&&Math.abs(v.y-.15)<.006,JSON.stringify(v));
        await check(id);
      }
      if(!phone && id==='water')await p.keyboard.press('Escape');
      else await press(dialog.locator('[data-dismiss]'));
      await dialog.waitFor({state:'detached'});
      await live(id);await check(id);
      assert.equal(await p.evaluate(()=>document.activeElement?.dataset?.closeup),id);
    }
    const open=p.locator('[data-closeup=fur]');
    await open.evaluate(el=>el.scrollIntoView({block:'center'}));await live('fur');
    await press(open);
    const d=p.locator('.k-study[open]');
    await press(d.locator('[data-command=pause]'));
    await press(d.locator('[data-command=paint]'));
    const f=d.locator('[data-kid=fur]');
    const rect=await f.boundingBox();
    await p.mouse.move(rect.x+rect.width*.24,rect.y+rect.height*.24);
    await p.mouse.down();
    await p.mouse.move(rect.x+rect.width*.76,rect.y+rect.height*.76,{steps:16});
    await p.mouse.up();
    await p.waitForFunction(()=>kintsura.sim.fraction('fur',5)>.01);
    await press(d.locator('[data-command=pause]'));await live('fur');
    const ink=()=>p.evaluate(()=>kintsura.sim.fraction('fur',5));
    const saved=await ink();
    await press(d.locator('[data-dismiss]'));await live('fur');
    assert.equal(await ink(),saved);
    assert.equal(await p.evaluate(()=>window.kintsura.stats().mapErrors),0);
    await fs.writeFile(path.join(out,name+'.json'),JSON.stringify({report,saved},null,2));
    console.log(engine,name,Object.keys(report).length,'studies passed. Retained pigment',saved);
    await p.close();
  }
  assert.deepEqual(errors,[]);
} finally {await b.close()}
