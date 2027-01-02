// A long document must not create a document-sized canvas or thousands of
// live integration buffers. Run against the built standalone starter.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';

const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const engine=process.env.WEBKIT?'webkit':'chromium';
const browser=await pw[engine].launch({executablePath:process.env.BROWSER_PATH||undefined});
const out=path.resolve(process.env.BROWSER_OUT||'out/window-'+engine);
const temp=await fs.mkdtemp(path.join(tmpdir(),'kintsura-window-'));
try {
  await fs.mkdir(out,{recursive:true});
  const src=await fs.readFile(process.argv[2]||'out/Start.html','utf8');
  const button=src.match(/<button [^>]*data-kid="sample"[^>]*>.*?<\/button>/)?.[0];
  assert(button,'expected the starter example');
  const count=1000;
  const row=i=>button.replace('data-kid="sample"','data-kid="r'+i+'"').replace('Try it','Row '+i);
  const styles='<style>main{margin:0 auto;width:420px} main>h1,main>p{display:none}'+
    '.k-layer{grid-template-columns:1fr;margin:0;gap:10px}.k-material{min-height:86px;height:86px;box-sizing:border-box}</style>';
  const html=src.replace('</head>',styles+'</head>').replace(button,Array.from({length:count},(_,i)=>row(i)).join('\n'));
  const file=path.join(temp,'long.html');
  await fs.writeFile(file,html);
  const p=await browser.newPage({viewport:{width:560,height:640},deviceScaleFactor:2});
  p.setDefaultTimeout(9000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>addEventListener('kintsura:ready',()=>{
    const k=window.kintsura;
    k.pause();
    window.summary=()=>{
      const layer=k.layers[0],s=k.stats();
      const align=layer.drawable.every((item,slot)=>{
        const a=layer.canvas.getBoundingClientRect(),b=item.el.getBoundingClientRect();
        return item.slot===slot && Math.abs(b.top-a.top-item.y)<.51 && Math.abs(b.left-a.left-item.x)<.51;
      });
      return {first:layer.drawable[0]?.id,last:layer.drawable.at(-1)?.id,controls:s.controls,visible:s.visible,
        residency:s.residency,memory:s.memory,canvas:[layer.canvas.width,layer.canvas.height],
        height:layer.host.getBoundingClientRect().height,align,software:s.software,steps:s.steps,
        frames:s.frames,drawn:s.drawn,uploads:s.uploads,dpr:devicePixelRatio};
    };
    window.waitFrame=()=>new Promise(res=>requestAnimationFrame(()=>requestAnimationFrame(res)));
  }));
  await p.goto(pathToFileURL(file).href);
  const go=async i=>{
    await p.evaluate(i=>window.scrollTo(0,96*i),i);
    await p.waitForFunction(i=>window.kintsura?.stats().visible===7 &&
      kintsura.layers[0].drawable[0]?.id==='r'+i && !kintsura.stats().scheduled,i);
    return p.evaluate(()=>summary());
  };
  const start=await go(0);
  assert.equal(start.height,95990);
  assert.equal(start.controls,count);assert.equal(start.visible,7);
  assert.equal(start.software,false);assert(start.align);
  assert.equal(start.residency.resident,7);
  assert.equal(start.residency.empty,993);
  assert.equal(start.residency.archived,0);
  assert.equal(start.residency.slots,7);
  assert(start.memory.physics<=8*65536);
  assert.deepEqual(start.canvas,[840,1324]);
  const painted=await p.evaluate(async()=>{
    const k=window.kintsura,r=k.sim.get('r2');
    for(let i=0;i<7;i++) k.sim.step(r,1/60,{u0:.24+.06*i,u:.3+.06*i,v0:.4,v:.45,pressure:.88,aspect:420/86,tool:1});
    // Even observational API calls on untouched records should be free of retained payloads.
    for (const id of k.controls.keys()) {k.sim.sample(id,.25,.25);k.sim.fraction(id)}
    if (k.sim.snapshot('r978').values.some(x=>x!==0)) throw Error('Nonzero initial snapshot');
    window.original=k.sim.snapshot('r2');
    window.stable=()=>{
      const s=k.sim.snapshot('r2');
      return original.seconds===s.seconds && original.values.every((x,i)=>Object.is(x,s.values[i]));
    };
    k.wake();
    await waitFrame();
    const canvas=k.layers[0].canvas;
    window.initialImage=canvas.toDataURL();
    return {pigment:k.sim.fraction('r2',5),...summary()};
  });
  assert(painted.pigment>0);
  assert.equal(painted.residency.empty,993);
  await p.screenshot({path:path.join(out,'before.png')});
  const stops=[];
  for(const i of [16,60,300,720,960,375,35,50]) {
    const s=await go(i);
    assert(s.align);
    assert.equal(s.steps,painted.steps);
    assert.equal(s.residency.archived,1);
    assert(s.residency.savedBytes>0 && s.residency.savedBytes<32*12*8*8);
    assert.equal(s.residency.bytesSaved+s.residency.savedBytes,32*12*8*8);
    assert.equal(s.residency.highWater,7);
    assert.equal(s.residency.slots,7);
    assert.equal(s.memory.physics,start.memory.physics+s.residency.savedBytes);
    assert.deepEqual(s.canvas,start.canvas);
    assert(await p.evaluate(()=>stable() && kintsura.layers[0].drawable.every(i=>i.record.read.every(v=>v===0))));
    stops.push(s);
  }
  await p.screenshot({path:path.join(out,'far.png')});
  const idle=await p.evaluate(async()=>{const a=summary();await waitFrame();await waitFrame();return [a,summary()]});
  assert.deepEqual(idle[0],idle[1]);
  const end=await go(0);
  assert.deepEqual(end.residency,start.residency);
  assert.deepEqual(end.memory,start.memory);
  assert(await p.evaluate(()=>stable() && kintsura.layers[0].canvas.toDataURL()===initialImage));
  await p.screenshot({path:path.join(out,'back.png')});
  // Restore onto a different slot. The document, not the canvas, owns input.
  await go(1);
  assert(await p.evaluate(()=>kintsura.item('r2').slot===1 && stable()));
  await p.evaluate(()=>kintsura.pause(false));
  await p.locator('[data-kid="r2"]').click();
  assert.equal(await p.locator('output[data-value]').innerText(),'1');
  await p.evaluate(()=>kintsura.pause(true));
  await go(120);
  const removed=await p.evaluate(async()=>{
    const k=window.kintsura;
    const prior=k.stats().residency;
    k.item('r2').el.remove();
    await waitFrame();
    const after=k.stats().residency;
    k.destroy();
    return {prior,after,empty:k.stats().residency};
  });
  assert(removed.prior.archived>0);
  assert.equal(removed.prior.archived-removed.after.archived,1);
  assert.equal(removed.empty.savedBytes,0);
  assert.equal(removed.empty.resident,0);
  // The same page split into sections must not leak a context per section.
  // Every section has different initial conditions and its own cached image.
  const sections=path.join(temp,'sections.html');
  const groups=Array.from({length:40},(_,i)=>'<div class="k-layer" data-layer="s'+i+'">'+
    Array.from({length:1+i%6},(_,j)=>row(i*6+j)).join('')+'</div>').join('');
  await fs.writeFile(sections,src.replace('</head>',styles+'<style>.k-layer{height:640px;align-content:start}</style></head>')
    .replace(/<div class="k-layer" data-layer="workbench">[\s\S]*?<\/div>/,groups));
  await p.goto(pathToFileURL(sections).href);
  const section=async i=>{
    await p.evaluate(i=>window.scrollTo(0,640*i),i);
    await p.waitForFunction(i=>window.kintsura?.layers[i]?.drawable.length===1+i%6 &&
      kintsura.stats().visible===1+i%6 && !kintsura.stats().scheduled,i);
    return p.evaluate(async i=>{
      const k=window.kintsura,l=k.layers[i],r=k.sim.get('r'+(i*6));
      if (i===0 && !window.baseline) {
        for (let t=0;t<4;t++) k.sim.step(r,1/60,{u0:.31,u:.65,v0:.7,v:.33,pressure:.92,aspect:4,tool:1});
        k.wake();await waitFrame();
        window.baseline=l.canvas.toDataURL();
      }
      const g=l.renderer.context,s=k.stats();
      if (!g || g.isContextLost() || g.getError()!==0 || l.canvas.parentNode!==l.host)
        throw Error('No active canvas for section '+i);
      if (i===0 && l.canvas.toDataURL()!==baseline) throw Error('Painted section changed');
      if (i!==0 && r.read.some(x=>x!==0)) throw Error('Another owner leaked state');
      if (s.residency.contexts>4 || s.residency.highWater>6) throw Error('Unbounded pool');
      if (i===13) {k.trim();k.preferences.choose('reference')}
      if (i===26) k.preferences.restore();
      return {i,contexts:s.residency.contexts,reused:s.reusedPlanes};
    },i);
  };
  const trail=[];
  for (let i=0;i<40;i++) trail.push(await section(i));
  trail.push(await section(0));
  assert.equal(trail.at(-1).contexts,4);
  assert.equal(trail.at(-1).reused,37);
  assert(await p.evaluate(()=>document.querySelectorAll('.k-plane').length===40));
  assert.deepEqual(errors,[]);
  const result={browser:browser.version(),start,painted,stops,end,removed,trail};
  await fs.writeFile(path.join(out,'results.json'),JSON.stringify(result,null,2));
  console.log(browser.version(),'1000 controls at 2x, 7 slots, '+start.memory.physics+' B in use, one '+stops[0].residency.savedBytes+
    ' B archive, exact pixels and state on return. No idle draws. 40 sections reused 4 GL contexts.');
} finally {
  await browser.close();
  await fs.rm(temp,{recursive:true,force:true});
}
