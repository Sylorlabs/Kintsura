// Exercise the material maps through the public pages, real WebGL textures,
// a delayed HTTP response, and the same direct draws used by recordings.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const engine=process.env.WEBKIT?'webkit':'chromium';
const [site,atlas]=process.argv.slice(2);
const out=path.resolve(process.env.BROWSER_OUT||'out/maps-'+engine);
await fs.mkdir(out,{recursive:true});
const browser=await pw[engine].launch({executablePath:process.env.BROWSER_PATH||undefined});
const errors=[],report={engine,version:browser.version()};
const mapURL=/\/kintsura-maps\/[^/]+\.png$/;
const tile=1024*1024*4;
function storage(w,h) {
  let total=0;
  for (;;) {
    total+=w*h*4;
    if (w===1 && h===1) return total;
    w=Math.max(1,Math.floor(w/2));
    h=Math.max(1,Math.floor(h/2));
  }
}
const bytes=storage(1024,1024);
async function page(height=800) {
  const p=await browser.newPage({viewport:{width:1280,height}});
  p.setDefaultTimeout(15000);
  p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>addEventListener('kintsura:ready',()=>{
    const k=kintsura;
    k.pause();
    window.counters=()=>{
      const s=k.stats();
      return {bytes:s.memory.maps,pending:s.pendingMaps,errors:s.mapErrors,uploads:s.mapUploads,
        transferred:s.mapUploadBytes,drawn:s.drawn,steps:s.steps,frames:s.frames};
    };
    window.nextFrames=()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())));
  }));
  return p;
}
const idle=p=>p.waitForFunction(()=>{
  const k=window.kintsura,s=k?.stats();
  return s?.visible && !s.scheduled && !s.pendingMaps && k.layers.every(l=>l.sleeping || !l.invalid);
});
const reveal=async p=>{
  await p.evaluate(()=>{
    kintsura.item('ripple').el.scrollIntoView({block:'center',behavior:'instant'});
    kintsura.reflow();
  });
  await p.waitForFunction(()=>kintsura.item('ripple').visible);
};

try {
  const p=await page();
  let release;
  const held=new Promise(done=>{release=done});
  const requests=[];
  await p.route(mapURL,async r=>{
    requests.push(new URL(r.request().url()).pathname);
    await held;
    await r.continue();
  });
  await p.goto(site);
  await idle(p);
  assert.equal(await p.evaluate(()=>kintsura.item('ripple').visible),false);
  assert.deepEqual(requests,[]);
  assert.equal(await p.evaluate(()=>counters().bytes),0);
  const first=p.waitForRequest(mapURL);
  await reveal(p);
  await first;
  await p.waitForFunction(()=>counters().pending===1 && !kintsura.stats().scheduled);
  assert.match(requests[0],/\/kintsura-maps\/sand-[a-f0-9]{16}\.png$/);
  assert.deepEqual(await p.evaluate(async()=>{
    const before=counters(),l=kintsura.item('ripple').layer;
    await nextFrames();
    return [before.bytes,before.uploads,before.frames===counters().frames,l.host.classList.contains('k-ready')];
  }),[0,0,true,false]);
  // Trimming a paused first paint must not start another download just
  // because a sibling or a command schedules the next frame.
  assert.equal(await p.evaluate(async()=>{
    kintsura.trim();
    kintsura.wake();
    await nextFrames();
    return counters().pending;
  }),0);
  await p.evaluate(()=>{kintsura.pauseMotion();kintsura.pause(false)});
  await p.waitForFunction(()=>counters().pending===1 && !kintsura.stats().scheduled);
  await p.evaluate(()=>{kintsura.pause();kintsura.pauseMotion(false)});
  // Leave during a download. A completion from the old owner must neither
  // schedule a draw nor hold a decoded image in the hidden plane.
  const off=await p.evaluate(()=>{kintsura.sleep(true);return counters()});
  assert.equal(off.pending,0);
  release();
  await p.evaluate(()=>nextFrames());
  assert.deepEqual(await p.evaluate(()=>counters()),off);
  await p.evaluate(()=>kintsura.sleep(false));
  await idle(p);
  const loaded=await p.evaluate(()=>{
    const k=kintsura,l=k.item('ripple').layer;
    window.picture=()=>l.canvas.toDataURL();
    window.saved=picture();
    return counters();
  });
  assert.equal(loaded.bytes,bytes);
  assert.equal(loaded.transferred,tile);
  assert.equal(loaded.uploads,1);
  assert.equal(loaded.errors+loaded.steps,0);
  await p.evaluate(()=>nextFrames());
  assert.deepEqual(await p.evaluate(()=>counters()),loaded,'idle callbacks or repeated uploads');
  // Same kind under a tag, duplicate, remove both users, then reinstate.
  await p.evaluate(()=>kintsura.configure('pool',{kind:3+256}));
  await idle(p);
  await p.evaluate(()=>kintsura.configure('ripple',{kind:4}));
  await idle(p);
  assert.equal(await p.evaluate(()=>counters().uploads),1);
  await p.evaluate(()=>kintsura.configure('pool',{kind:4}));
  await idle(p);
  assert.equal(await p.evaluate(()=>counters().bytes),0);
  await p.evaluate(()=>kintsura.configure('ripple',{kind:3}));
  await idle(p);
  assert.equal(await p.evaluate(()=>picture()===saved),true);
  assert.equal(await p.evaluate(()=>counters().uploads),2);
  const kept=await p.evaluate(async()=>{
    kintsura.trim();
    await nextFrames();
    return [picture()===saved,counters().bytes,counters().uploads];
  });
  assert.deepEqual(kept,[true,0,2]);
  await p.evaluate(()=>{kintsura.pauseMotion();kintsura.pause(false)});
  await idle(p);
  assert.deepEqual(await p.evaluate(()=>[picture()===saved,counters().uploads,counters().steps]),[true,3,0]);
  await p.evaluate(()=>{
    const k=kintsura;
    k.pause();
    k.maxHiddenBytes=0;
    k.sleep(true);
  });
  assert.deepEqual(await p.evaluate(()=>[kintsura.stats().hiddenCache,counters().bytes]),[0,0]);
  await p.evaluate(()=>kintsura.sleep(false));
  await idle(p);
  assert.deepEqual(await p.evaluate(()=>[picture()===saved,counters().uploads]),[true,4]);
  report.http=await p.evaluate(()=>counters());
  await p.close();

  const software=await page();
  await software.addInitScript(()=>{
    const get=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,...args) {
      return type==='webgl2'?null:get.call(this,type,...args);
    };
  });
  software.on('request',r=>{if(mapURL.test(r.url())) errors.push(r.url())});
  await software.goto(site);
  await idle(software);
  await reveal(software);
  await idle(software);
  assert.deepEqual(await software.evaluate(()=>[kintsura.stats().software,counters().bytes,counters().uploads]),[true,0,0]);
  await software.close();

  for (const failure of ['image unavailable','unexpected dimensions','texture upload failed']) {
    const fault=await page();
    if(failure==='texture upload failed') await fault.addInitScript(()=>{
      const gl=WebGL2RenderingContext.prototype,upload=gl.texImage2D;
      gl.texImage2D=function(...args) {
        if (args.at(-1) instanceof HTMLImageElement) throw Error('texture upload failed');
        return upload.apply(this,args);
      };
    });
    else await fault.route(mapURL,r=>failure==='image unavailable'?r.abort():r.fulfill({
      contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
    }));
    await fault.goto(site);
    await idle(fault);
    await reveal(fault);
    await idle(fault);
    const notice=fault.locator('.k-software[role=status]');
    assert.match(await notice.innerText(),new RegExp('sand.*'+failure));
    assert.deepEqual(await fault.evaluate(()=>{
      const r=kintsura.item('ripple').layer.renderer,g=r.context;
      return [counters().errors,counters().bytes,counters().uploads,
        g.getUniform(r.program,g.getUniformLocation(r.program,'uSand')),g.getError()];
    }),[1,4,0,4,0]);
    await fault.evaluate(()=>kintsura.configure('ripple',{kind:4}));
    await idle(fault);
    assert.equal(await notice.count(),0);
    assert.equal(await fault.evaluate(()=>counters().bytes),0);
    await fault.close();
  }

  const a=await page(4400);
  a.on('request',r=>{if(/^https?:/.test(r.url())) errors.push(r.url())});
  await a.goto(pathToFileURL(path.resolve(atlas)).href);
  await idle(a);
  const full=report.atelier=await a.evaluate(()=>{
    const k=kintsura,entries={};
    if(k.stats().software||k.stats().visible!==25) throw Error('Expected the full WebGL library including fur');
    for (const l of k.layers) {
      const r=l.renderer,g=r.context;
      entries[l.host.dataset.layer]=[...r.maps.entries.keys()].sort();
      if (g.getParameter(g.ACTIVE_TEXTURE)!==g.TEXTURE0 ||
          g.getParameter(g.UNPACK_COLORSPACE_CONVERSION_WEBGL)!==g.BROWSER_DEFAULT_WEBGL)
        throw Error('Map upload leaked GL state');
      for (const e of r.maps.entries.values()) {
        const {s,texture}=e;
        if(e.img || !g.isTexture(texture) || g.getUniform(r.program,g.getUniformLocation(r.program,s.sampler))!==s.unit)
          throw Error('Missing texture or stale sampler '+s.key);
        g.activeTexture(g.TEXTURE0+s.unit);
        const get=p=>g.getTexParameter(g.TEXTURE_2D,p);
        if (g.getParameter(g.TEXTURE_BINDING_2D)!==texture ||
            get(g.TEXTURE_MIN_FILTER)!==g.LINEAR_MIPMAP_LINEAR || get(g.TEXTURE_MAG_FILTER)!==g.LINEAR ||
            [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T].some(p=>get(p)!==(s.key==='street'?g.CLAMP_TO_EDGE:g.REPEAT)))
          throw Error('Incorrect map filtering '+s.key);
        g.activeTexture(g.TEXTURE0);
      }
      if (g.getError()) throw Error('Texture inspection failed');
    }
    return {...counters(),entries};
  });
  assert.deepEqual(full.entries,{light:['honey','lava','street'],earth:['sand'],fibre:[],flow:['honey']});
  assert.equal(full.uploads,5);
  assert.equal(full.transferred,tile*4+512*320*4);
  assert.equal(full.bytes,bytes*4+storage(512,320)+256*128*4);
  assert.equal(full.errors+full.steps,0);
  report.direct=await a.evaluate(async()=>{
    const k=kintsura,source=k.item('sand').layer.renderer;
    const r=new source.constructor(document.createElement('canvas'),k.sim,2,new k.metrics.constructor(),source.light);
    r.maps=new k.options.materialCache(r);
    const g=r.context,record=k.item('sand').record;
    const items=[{visible:true,slot:0,x:0,y:0,w:160,h:84,record},
      {visible:false,slot:1,record:k.item('rain_glass').record}];
    const draw=reference=>{
      r.draw(items,160,84,1,{density:1,reference},true,false);
      const pixels=new Uint8Array(160*84*4);
      g.readPixels(0,0,160,84,g.RGBA,g.UNSIGNED_BYTE,pixels);
      if (g.getError() || new Set(pixels).size<64) throw Error('Blank map or failed readback');
      return pixels;
    };
    const state=record.read.slice();
    let rejected=false;
    try { draw(true); }
    catch (error) { rejected=error.message.includes('maps.prepare'); }
    if (!rejected) throw Error('Used an unprepared map');
    await Promise.all([r.maps.prepare(items),r.maps.prepare(items)]);
    if (r.maps.bytes || r.stats.uploadBytes || r.maps.entries.size!==1) throw Error('Eager upload');
    const baseline=draw(true), split=draw(false);
    r.trim();
    await r.maps.prepare(items);
    const restored=draw(false);
    if (baseline.some((v,j)=>v!==split[j]||v!==restored[j])) throw Error('Direct draw mismatch');
    if (record.read.some((v,j)=>v!==state[j])) throw Error('Draw changed simulation');
    const same=r.maps.entries.get('sand').texture;
    // Discover a tagged cover and a different backing with independent maps.
    await r.maps.prepare([{record:{recipe:{kind:256+7,backing:3}}}]);
    const layers=[...r.maps.entries.keys()].sort();
    if (r.maps.entries.get('sand').texture!==same) throw Error('Duplicate texture');
    r.destroy();
    return [r.stats.mapUploads,r.stats.mapErrors,r.maps.bytes,layers];
  });
  assert.deepEqual(report.direct,[2,0,0,['lava','sand']]);
  await a.close();

  const many=await page();
  await many.goto(site);
  await idle(many);
  await many.evaluate(async()=>{
    const k=kintsura;
    document.body.style.cssText='display:grid;grid-template-columns:repeat(4,180px);margin:0;gap:4px';
    document.body.replaceChildren(...Array.from({length:12},(_,i)=>{
      const l=document.createElement('div'),b=document.createElement('button');
      l.dataset.layer='row'+i;
      l.style.cssText='position:relative;width:180px;height:90px';
      b.className='k-material';b.style.cssText='height:90px';
      Object.assign(b.dataset,{kid:'m'+i,kind:i<4?'4':'3',wind:'0',tint:'#EDC687'});
      l.append(b);
      return l;
    }));
    await Promise.resolve();
    k.pause();
    window.sharedFrame=()=>k.item('m4').layer.canvas.toDataURL();
  });
  await idle(many);
  const shared=report.shared=await many.evaluate(()=>{
    const k=kintsura,s=k.stats();
    window.before=sharedFrame();
    return {...counters(),planes:s.residency.sharedPlanes,contexts:s.residency.contexts,batches:s.sectionBatches};
  });
  assert.equal(shared.planes,8);
  assert.equal(shared.contexts,5);
  assert.equal(shared.uploads,1);
  assert.equal(shared.bytes,bytes);
  assert(shared.batches>0);
  await many.evaluate(()=>kintsura.preferences.choose('reference'));
  await idle(many);
  assert.deepEqual(await many.evaluate(()=>[before===sharedFrame(),counters().uploads]),[true,1]);
  await many.evaluate(()=>{
    const k=kintsura,r=k.shared.renderer;
    window.restore=r.context.getExtension('WEBGL_lose_context');
    restore.loseContext();
  });
  await many.waitForFunction(()=>kintsura.shared.lost && counters().bytes===0);
  await many.waitForTimeout(120);
  await many.evaluate(()=>restore.restoreContext());
  await many.waitForFunction(()=>!kintsura.shared.lost);
  await idle(many);
  assert.deepEqual(await many.evaluate(()=>[before===sharedFrame(),counters().uploads,counters().steps]),[true,2,0]);
  await many.evaluate(()=>{for (let i=5;i<12;i++) kintsura.show('m'+i,false)});
  await idle(many);
  assert.equal(await many.evaluate(()=>counters().bytes),bytes);
  await many.evaluate(()=>kintsura.show('m4',false));
  await idle(many);
  assert.equal(await many.evaluate(()=>counters().bytes),0);
  await many.evaluate(()=>kintsura.show('m4',true));
  await many.waitForFunction(()=>kintsura.item('m4').visible);
  await idle(many);
  assert.deepEqual(await many.evaluate(()=>{
    const k=kintsura,r=k.shared.renderer,exact=before===sharedFrame(),count=counters();
    k.destroy();
    return [exact,count.uploads,count.errors,r.maps.bytes,r.maps.entries.size];
  }),[true,3,0,0,0]);
  await many.close();

  assert.deepEqual(errors,[]);
  console.log(engine,'Material maps passed lazy load, recovery, cache lifetime, direct and shared pixel checks');
} finally {
  await fs.writeFile(path.join(out,'maps.json'),JSON.stringify({...report,errors},null,2)+'\n');
  await browser.close();
}
