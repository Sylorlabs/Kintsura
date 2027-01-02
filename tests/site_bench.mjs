// Real HTTP site, live GPU. rAF is a browser opportunity, not evidence of
// physical presentation. We never score display passes from this trace.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
const require=createRequire(import.meta.url);
const pw=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser=await pw[process.env.WEBKIT?'webkit':'chromium'].launch({
  executablePath:process.env.BROWSER_PATH||undefined});
const folder=process.env.BROWSER_OUT||'out/meadow-bench';
const warm=Number(process.env.WARMUP||1500), length=Number(process.env.DURATION||5000);
const repeats=Number(process.env.REPEATS||1);
const priority=process.env.KINTSURA_PRIORITY;
const sections=Number(process.env.MEADOW_SECTIONS||1);
assert([1,10,100].includes(sections));
await fs.mkdir(folder,{recursive:true});

try {
  // Generated once for t=0..599. The sign reverses on [143,284) and [365,446).
  // sign*(.87+.22*cos(t*.033)+.68*exp(-((t-120)*(t-120))/300))
  // Engines can round the transcendental terms differently. Feed the original
  // binary64 values to each engine and verify the received bytes before timing.
  const wind=await fs.readFile(new URL('./fixtures/meadow-wind.json',import.meta.url),'utf8');
  await fs.writeFile(path.join(folder,'meadow-wind.json'),wind);
  const p=await browser.newPage({viewport:{width:1280,height:800},deviceScaleFactor:1});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  const started=performance.now();
  await p.goto(process.argv[2]||'http://127.0.0.1:8319/');
  await p.waitForFunction(()=>window.kintsura?.stats().visible===100,null,{timeout:12000});
  const ready=performance.now()-started;
  if(sections>1) {
    // Same seeds, physical extents, text, input and browser. Measure the
    // cost of an author composing the grid from separate UI sections.
    await p.evaluate(count=>{
      const grid=document.querySelector('[data-layer]');
      const buttons=[...grid.querySelectorAll('[data-kid]')];
      const n=buttons.length/count;
      grid.removeAttribute('data-layer');
      const layers=Array.from({length:count},(_,i)=>{
        const row=document.createElement('div');
        row.dataset.layer='section'+i;
        row.style.cssText='position:relative;display:grid;isolation:isolate;gap:6px;grid-column:span '+n+
          ';grid-template-columns:repeat('+n+',1fr)';
        row.append(...buttons.slice(n*i,n*(i+1)));
        return row;
      });
      grid.replaceChildren(...layers);
    },sections);
    await p.waitForFunction(n=>kintsura.layers.length===n && kintsura.stats().visible===100 &&
      kintsura.layers.every(l=>l.renderer && (l.canvas.width>1 || l.sheet)),sections);
  }
  if(priority)await p.evaluate(priority=>window.kintsura.preferences.tune({priority}),priority);
  const machine=await p.evaluate(()=>{
    const g=kintsura.layers[0].renderer.context;
    const s=kintsura.shared?.renderer.context;
    const e=g?.getExtension('WEBGL_debug_renderer_info');
    return {sampleCount:s?.getParameter(s.SAMPLES),renderer:e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):String(g),userAgent:navigator.userAgent,
      pixels:[innerWidth*devicePixelRatio,innerHeight*devicePixelRatio]};
  });
  machine.coldNavigationMs=ready;
  machine.sections=sections;
  machine.warmupMs=warm;
  machine.requestedTraceMs=length;
  machine.priority=await p.evaluate(()=>kintsura.preferences.priority);
  if(priority)assert.equal(machine.priority,priority);
  machine.windSHA256=await p.evaluate(async source=>{
    const values=JSON.parse(source);
    if(values.length!==600||!values.every(Number.isFinite))throw Error('Invalid wind recording');
    const bytes=new DataView(new ArrayBuffer(8*values.length));
    values.forEach((v,n)=>bytes.setFloat64(n*8,v,true));
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');
  },wind);
  assert.equal(machine.windSHA256,'34b557710fa7d1cc1df4406c5a5cfb11d0b4a8eb2b21f4bd1316e02514aa15c7');
  machine.provenance=await p.evaluate(async()=>{
    const files=['index.html','app.wasm','main.mjs','kit.mjs','metrics.mjs','renderer.mjs',
      'simulation.mjs','shaders.mjs','archimedes.mjs','sections.mjs','site.css','kit.css'];
    const items=await Promise.all(files.map(async name=>{
      const bytes=await (await fetch('./'+name)).arrayBuffer();
      const hash=await crypto.subtle.digest('SHA-256',bytes);
      return [name,[...new Uint8Array(hash)].map(n=>n.toString(16).padStart(2,'0')).join('')];
    }));
    return Object.fromEntries(items);
  });
  await p.screenshot({path:path.join(folder,'meadow.png')});
  console.log(machine);
  await p.locator('[data-kid="4"]').click();
  assert.equal(await p.locator('[data-value]').innerText(),'1');
  await p.locator('[data-command="paint"]').click();
  const g=await p.locator('[data-kid="32"]').boundingBox();
  await p.mouse.move(g.x+1,g.y+g.height*.3);
  await p.mouse.down();
  await p.mouse.move(g.x+g.width-5,g.y+g.height*.6,{steps:15});
  await p.mouse.up();
  await p.mouse.move(32,26);
  await p.waitForTimeout(160);
  assert.equal(await p.locator('[data-value]').innerText(),'1');
  const ink=await p.evaluate(()=>[...kintsura.controls.keys()].filter(id=>kintsura.sim.fraction(id,5)>0));
  assert.deepEqual(ink,['32']);
  assert.deepEqual(errors,[]);
  let previousDigest;
  for (let pass=0;pass<repeats;pass++) {
    await p.waitForTimeout(warm);
    if(sections===1)
      await p.waitForFunction(()=>!['pending','measuring'].includes(kintsura.stats().packing[0].reason));
    const trace=await p.evaluate(async ({length,wind})=>{
      const gusts=JSON.parse(wind);
      const kit=window.kintsura, stats=kit.metrics;
      const controls=[...kit.controls.values()];
      const geometry=controls.map(i=>[i.id,i.w,i.h]);
      kit.pause(true);
      const expected=Math.round(length*.06);
      for(const [n,i] of controls.entries()) {
        kit.reset(i.id);
        const r=i.record;
        // Give each material its own history before measurement. No state
        // from the previous pass or preliminary click test participates.
        for(let j=0;j<12;j++) {
          const u=.15+((n*37+j)%67)*.01,v=.15+((n*43+j)%71)*.01;
          kit.sim.step(r,1/60,{u0:u-.01,v0:v-.01,u,v,aspect:i.w/i.h,
            pressure:.24+n*.007,tool:j<4?1:0},.28+n*.006);
        }
      }
      const initial=kit.stats(), before=controls.map(i=>i.record.version);
      const frames=[],gpuTimes=[];
      let tick=0,lastDraw=stats.drawn,lastCalls=stats.drawCalls,lastUploads=stats.uploadBytes;
      let lastGpu=stats.gpu.n, lastSteps=initial.steps, t0=null, endDigest;
      let quiet=0,contacts=0,reversals=0,presses=0;
      kit.options.beforeStep=()=>{
        // On a late callback the host can take several fixed steps. End
        // the input stream exactly at N, including inside the last callback.
        if(tick===expected) {
          for (const l of kit.layers) l.paused=true;
          return;
        }
        const t=tick%600, cycle=Math.floor(tick++/600);
        const gust=gusts[t];
        if ([143,284,365,446].includes(t)) reversals++;
        for(let n=0;n<controls.length;n++) controls[n].wind=(.36+n*.0061)*gust;
        if(t<300) {
          const n=t<150?t:299-t, row=Math.floor(n/15), col=(row+cycle*3)%10;
          const i=controls[row*10+col], u=.05+.06*(n%15), v=.18+.04*(n%15);
          const s=t<150?1:-1;
          i.queue.push({u0:u-s*.06,v0:v-s*.04,u,v,aspect:i.w/i.h,pressure:.79,tool:0});
          contacts++;
        } else if(t>=326 && t<356) {
          const i=controls[(cycle*23+71)%100];
          i.queue.push({u0:.56,v0:.53,u:.56,v:.53,aspect:i.w/i.h,pressure:1,tool:0});
          presses++;
        } else quiet++;
      };
      const measured=new Promise(resolve=>{
        kit.options.onFrame=({time,work,steps})=>{
          const advanced=steps-lastSteps, drawn=stats.drawn-lastDraw;
          if(t0===null) t0=time;
          while(lastGpu<stats.gpu.n) gpuTimes.push(stats.gpu.data[lastGpu++%stats.gpu.data.length]);
          const recent=s=>s.data[(s.n-1)%s.data.length];
          frames.push([time-t0,work,advanced,drawn,stats.drawCalls-lastCalls,stats.uploadBytes-lastUploads,
            advanced?recent(stats.simulation):null,drawn?recent(stats.render):null]);
          lastSteps=steps;lastDraw=stats.drawn;lastCalls=stats.drawCalls;lastUploads=stats.uploadBytes;
          if(tick>=expected) {
            kit.options.onFrame=null;
            kit.options.beforeStep=null;
            for (const l of kit.layers) l.paused=false;
            resolve();
          }
        };
      });
      kit.pause(false);
      await measured;
      const result=kit.stats();
      const counts=controls.map((i,k)=>i.record.version-before[k]);
      const unique=new Set(controls.map(i=>i.record.read[0])).size;
      const samples=new Float64Array(kit.sim.size*controls.length);
      for (let n=0;n<controls.length;n++) samples.set(controls[n].record.read,n*kit.sim.size);
      const digest=await crypto.subtle.digest('SHA-256',samples);
      endDigest=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
      return {initial,result,geometry,counts,frames,unique,gpuTimes,endDigest,expected,quiet,contacts,reversals,presses,
        columns:['raf_ms','host_ms','updates','visible_draws','calls','upload_bytes','simulation_ms','submission_ms']};
    },{length,wind});
    assert.equal(trace.result.visible,100);
    assert.equal(trace.result.tileCopies,0,'Direct grass controls must stay on the shared canvas');
    if(sections===100){
      assert.equal(trace.result.residency.contexts,5);
      const batches=trace.result.sectionBatches-trace.initial.sectionBatches;
      const common=trace.result.sectionImages-trace.initial.sectionImages;
      const copies=trace.result.sharedCopies-trace.initial.sharedCopies;
      assert.equal(copies+96*common,trace.frames.filter(f=>f[3]).length*96,
        'Repeated a retained copy or missed a changing section');
      if(machine.sampleCount>0)assert.equal(batches,trace.frames.filter(f=>f[3]).length);
    }
    assert.equal(trace.unique,100);
    assert.equal(new Set(trace.counts).size,1);
    assert.equal(trace.counts[0],trace.expected);
    assert.equal(trace.quiet+trace.contacts+trace.presses,trace.expected);
    assert.equal(trace.geometry.length,100);
    assert(trace.geometry.every(([,w,h])=>w===121 && h===65),'Unexpected Meadow control dimensions');
    if(trace.expected===720)
      assert.equal(trace.endDigest,'6ffe340680f30c9d5d9954f92dbed87d68b45c174050729063d3c85902025e38');
    if(trace.expected===120)
      assert.equal(trace.endDigest,'c6915eed27965001d750572f96711ca59fed5fb4689d643ae68066d41213b93e');
    if(trace.expected===7200)
      assert.equal(trace.endDigest,'69a9654cb415d9de93b2b1236d770317aff6c1d5996148908c348437a1afa9dc');
    if (previousDigest) assert.equal(trace.endDigest,previousDigest,'end state changed under the same trace');
    previousDigest=trace.endDigest;
    const quant=(arr)=>{
      const sorted=[...arr].sort((a,b)=>a-b);
      const q=n=>+sorted[Math.ceil(sorted.length*n)-1]?.toFixed(4);
      return {p50:q(.5),p95:q(.95),p99:q(.99),max:q(1)};
    };
    const frames=trace.frames.filter(f=>f[3]);
    assert(frames.every(f=>f[3]===100 && f[2]>=100 && f[2]%100===0));
    const patches=trace.result.coatingPatches-trace.initial.coatingPatches;
    const savedBytes=trace.result.coatingBytesSaved-trace.initial.coatingBytesSaved;
    if(machine.priority==='transfer'){
      assert.equal(trace.result.packing[0].layout,'split');
      assert(patches>0 && savedBytes>0,'No partial coating transfers');
    }else{
      assert.equal(patches,0,'Unexpected priority change');
      assert.equal(savedBytes,0);
    }
    const ms=trace.frames.at(-1)[0]-trace.frames[0][0];
    const gaps=frames.slice(1).map((v,i)=>v[0]-frames[i][0]);
    let longest=0,late=0;
    for (const n of gaps) {late=n>17.5?late+1:0;longest=Math.max(late,longest);}
    const summary={pass,ms,callbacks:trace.frames.length,rendered:frames.length,sections,
      contexts:trace.result.residency.contexts,sharedCopies:trace.result.sharedCopies-trace.initial.sharedCopies,
      batches:trace.result.sectionBatches-trace.initial.sectionBatches,
      commonImages:trace.result.sectionImages-trace.initial.sectionImages,
      updatesPerControl:trace.counts[0],distinctStates:trace.unique,
      meanRendersPerSecond:+((frames.length-1)*1000/(frames.at(-1)[0]-frames[0][0])).toFixed(2),
      gaps_ms:quant(gaps),host_ms:quant(frames.map(f=>f[1])),drawCallsPerRender:quant(frames.map(f=>f[4])),
      simulation_ms:quant(frames.map(f=>f[6])),submission_ms:quant(frames.map(f=>f[7])),
      gpu_ms:trace.gpuTimes.length?{n:trace.gpuTimes.length,...quant(trace.gpuTimes)}:null,
      uploadPerDraw:quant(frames.map(f=>f[5])),bytes:trace.result.memory,
      longestLateSequence:longest,callbacksWithMultipleSteps:frames.filter(f=>f[2]>100).length,
      digest:trace.endDigest,packing:trace.result.packing[0].layout,
      priority:machine.priority,coatingPatches:patches,coatingBytesSaved:savedBytes,
      textureUploads:trace.result.uploads-trace.initial.uploads,
      blades:trace.result.blades-trace.initial.blades,
      uploads:trace.result.uploadBytes-trace.initial.uploadBytes,lateGaps:gaps.filter(v=>v>17.5).length,
      display:'unverified'};
    const file=path.join(folder,'run-'+(pass+1)+'.json');
    await fs.writeFile(file,JSON.stringify({machine,summary,trace})+'\n');
    console.log(summary);
  }
  await p.locator('[data-command=pause]').click();
  await p.waitForTimeout(200);
  const a=await p.evaluate(()=>kintsura.stats());
  await p.waitForTimeout(250);
  const b=await p.evaluate(()=>kintsura.stats());
  assert.equal(a.steps,b.steps);
  assert.equal(a.uploadBytes,b.uploadBytes);
  assert.deepEqual(errors,[]);
} finally {await browser.close()}
