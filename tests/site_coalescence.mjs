// Find an actual condensation-triggered release, then run the unmodified
// pane again and photograph it through the public magnifier projection.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const engine=process.env.WEBKIT?'webkit':'chromium';
const out=path.resolve(process.env.BROWSER_OUT||'out/coalescence',engine);
const url=pathToFileURL(path.resolve(process.argv[2]||'out/Loupe.html')).href;
const browser=await pw[engine].launch({executablePath:process.env.BROWSER_PATH||undefined});
try{
  await fs.mkdir(out,{recursive:true});
  const p=await browser.newPage({viewport:{width:1300,height:880},deviceScaleFactor:2});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(url);
  await p.waitForFunction(()=>window.kintsura?.stats().visible);
  await p.locator('#pick-glass+span').click();
  await p.waitForFunction(()=>kintsura.item('glass').visible&&!kintsura.stats().pendingMaps&&!kintsura.item('glass').layer.invalid);
  await p.evaluate(()=>kintsura.pause(true));
  await p.exposeFunction('storeImage',async (name,png)=>fs.writeFile(path.join(out,name+'.png'),
    Buffer.from(png.split(',')[1],'base64')));
  const result=await p.evaluate(async movie=>{
    const kit=kintsura,sim=kit.sim,owner=kit.item('glass'),state=owner.record;
    const r=owner.layer.renderer,gl=r.context;
    const item={id:'glass',record:state,x:0,y:0,w:600,h:360,visible:true,slot:0};
    const setup=()=>{sim.reset('glass');sim.rainStep(state,0)};
    const advance=()=>sim.rainStep(state,1/60);
    const records=m=>{
      const map=new Map();
      for(let i=64;i<64+m[1]*16;i+=16)
        map.set(m[i+12],{id:m[i+12],x:m[i],y:m[i+1],r:m[i+2],volume:m[i+3],speed:m[i+5]});
      return map;
    };
    const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)-a.r-b.r;
    setup();
    const m=state.beads,before=m.slice(),pre=m.slice();
    let event;
    for(let tick=1;tick<=7200;tick++){
      pre.set(before);before.set(m);advance();
      if (tick<55 || before[13]!==pre[13] || m[34]!==tick-1 || m[35]!==m[27] ||
          m[20]!==m[3] || m[39]<=before[39]) continue;
      const id=m[35];
      if (m[36]<45 || m[36]>555 || m[37]<28 || m[37]>296) continue;
      const joined=records(before),old=records(pre);
      const a=old.get(id),drop=joined.get(id);
      if(!a || !drop || a.speed!==0 || a.r<3.7) continue;
      const b=Array.from(old.values()).find(b=>!joined.has(b.id)&&b.r>3.3 && !b.speed && Math.abs(gap(a,b))<.04);
      if(!b || Math.abs(drop.volume-a.volume-b.volume)>1.6)continue;
      event={tick:tick-1,id,a,b,drop,gap:gap(a,b)};
      break;
    }
    if(!event) throw Error('No resting beads grew into contact and released');
    setup();
    const {tick,id,drop}=event,images=[];
    for(let n=1;n<tick-41;n++)advance();
    const zoom=7.5;
    const view={zoom,x:drop.x/600-.5/zoom,y:drop.y/360-.34/zoom};
    await r.maps.prepare([item]);
    const paint=()=>{
      r.draw([item],600,360,2,{reference:true,density:1},true,false,null,false,{view});
      if(gl.getError()||gl.isContextLost()) throw Error('Invalid frame');
      return r.canvas.toDataURL();
    };
    const trace=[];
    for(let frame=-41;frame<=46;frame++){
      advance();
      const table=records(state.beads),a=table.get(id),b=table.get(event.b.id);
      trace.push({frame,a,b,gap:b&&a?gap(a,b):null});
      if (movie || [-40,-1,0,1,3,6,12,20,27,34,41].includes(frame)) {
        const label='cap-'+String(41+frame).padStart(3,'0');
        const data=paint();
        await window.storeImage(label,data); images.push(label);
        if(frame===0){
          const snapshot=sim.snapshot('glass');
          advance();sim.restore('glass',snapshot);
          if(data!==paint())throw Error('Restore diverged during contact');
        }
      }
    }
    const audit=sim.rainfall('glass');
    return {event,trace,audit,images};
  },!!process.env.RAIN_MOVIE);
  const {event,trace}=result;
  assert.equal(trace[40].a.speed,0);assert.equal(trace[40].b.speed,0);
  assert.ok(trace[1].gap>trace[40].gap);
  assert.ok(trace[41].a.r>event.a.r&&trace[41].a.r>event.b.r);
  assert.ok(!trace[41].b);assert.ok(trace[42].a.speed>0);
  assert.ok(trace[61].a.y>event.drop.y+1);
  assert.deepEqual(errors,[]);
  console.log(engine,event,'displacement after 20 ticks',trace[61].a.y-event.drop.y);
  await fs.writeFile(path.join(out,'coalescence.json'),JSON.stringify(result,null,2)+'\n');
} finally {await browser.close()}
