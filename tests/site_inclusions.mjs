// Run against a built Atelier standalone. Compare real device pixels
// with fixed Sylor state, including the two upload paths and a reset.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const engine=process.env.WEBKIT?'webkit':'chromium';
const browser=await pw[engine].launch({executablePath:process.env.BROWSER_PATH||undefined});
try {
  const p=await browser.newPage({viewport:{width:1230,height:1024}});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(10000);
  await p.goto(pathToFileURL(path.resolve(process.argv[2]||'out/Atelier.html')).href);
  await p.waitForFunction(()=>window.kintsura?.stats().visible);
  const result=await p.evaluate(async ()=>{
    const k=kintsura;
    k.pause();
    const item=k.item('resin'),layer=item.layer;
    layer.host.scrollIntoView();
    while (!item.visible || layer.invalid || k.stats().pendingMaps) await new Promise(requestAnimationFrame);
    const gl=layer.renderer.context;
    if (!gl || k.stats().software || k.stats().mapErrors) throw Error('Expected hardware WebGL with material maps');
    k.reset(item.id);
    const authored={...item.record.recipe},state=item.record.read.slice();
    const frame=(patch,reference=false)=>{
      k.configure(item.id,patch);
      layer.renderer.draw(layer.items,layer.w,layer.h,1,{reference,density:1},true,false);
      const w=Math.floor(item.w-4),h=Math.floor(item.h-4);
      const buf=new Uint8Array(4*w*h);
      gl.readPixels(Math.round(item.x+2),gl.drawingBufferHeight-Math.round(item.y+2)-h,w,h,gl.RGBA,gl.UNSIGNED_BYTE,buf);
      if (gl.isContextLost()||gl.getError()||!buf.some(x=>x)) throw Error('Invalid pixel readback');
      return buf;
    };
    const delta=(a,b)=>a.reduce((sum,x,i)=>sum+Math.abs(x-b[i]),0)/a.length;
    const brightness=a=>a.reduce((sum,x,i)=>sum+(i%4===3?0:x),0)/a.length;
    const full=frame(authored),split=delta(full,frame(authored,true));
    const clear=frame({inclusions:0}),partial=frame({inclusions:.55});
    const rough=frame({inclusions:1,roughness:.85});
    const thin=frame({...authored,height:.62}),thick=frame({height:1.5});
    const reset=delta(full,frame(authored));
    const invalid=[{inclusions:-.01},{inclusions:1.01},{inclusions:NaN}].every(p=>{
      try { k.configure(item.id,p);return false; } catch(e) {return e instanceof RangeError;}
    });
    return {included:authored.inclusions,honey:k.item('honey').record.recipe.inclusions,
      stable:state.every((x,i)=>x===item.record.read[i]),invalid,split,reset,
      clear:delta(clear,full),partial:delta(partial,full),rough:delta(rough,full),
      thin:brightness(thin),thick:brightness(thick)};
  });
  assert.equal(result.honey,0);
  assert.equal(result.included,1);
  assert.equal(result.reset,0);
  assert.equal(result.split,0);
  assert(result.stable&&result.invalid);
  assert(result.clear>result.partial&&result.partial>.1&&result.rough>.1);
  assert(result.thin>result.thick+1);
  assert.deepEqual(errors,[]);
  console.log(engine,result);
} finally {await browser.close()}
