// Compare an outside author's GPU lighting with the actual Sylor function.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const root=fileURLToPath(new URL('..',import.meta.url));
const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const target=process.env.WEBKIT?'webkit':'chromium';
const browser=await pw[target].launch({executablePath:process.env.BROWSER_PATH||undefined});
const out=path.resolve(process.env.BROWSER_OUT||'out/light-'+target);
const dir=await fs.mkdtemp(path.join(tmpdir(),'Kintsura optical tests '));
const folder=path.join(dir,'Iridescent');
const env={...process.env,ARCHIMEDES:process.env.ARCHIMEDES||path.join(root,'out/toolchain-fields/archimedes')};
const run=(cmd,cwd=folder)=>execFileSync(cmd[0],cmd.slice(1),{cwd,env,stdio:'pipe'});
const local=(process.env.KINTSURA_BIN||path.join(root,'out/sylor-bin/kintsura')),app=path.join(folder,'out/app.html');
const build=()=>run([local,'build','.','--standalone',app]);
const errors=[];
try {
  await fs.mkdir(out,{recursive:true});
  run([(process.env.KINTSURA_BIN||path.join(root,'out/sylor-bin/kintsura')),'new',folder,'--example','lustre'],dir);
  build();
  const p=await browser.newPage({viewport:{width:1320,height:900}});
  p.setDefaultTimeout(12000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{if(/^https?:/.test(r.url())) errors.push(r.url())});
  const goto=async()=>{
    await p.goto(pathToFileURL(app).href);
    await p.waitForFunction(()=>window.kintsura?.stats().drawn>=2);
    assert(await p.evaluate(()=>kintsura.layers[0].renderer.context!==null && !kintsura.previewLight));
  };
  await goto();
  await p.screenshot({path:path.join(out,'lustre.png'),fullPage:true});
  const wing=p.locator('[data-kid="wing"]');
  await wing.click();
  const feather=p.locator('[data-kid="feather"]');
  await feather.press('Enter');
  await feather.press('Space');
  const box=await wing.boundingBox();
  await p.mouse.move(box.x+.1*box.width,box.y+.37*box.height);
  await p.mouse.down();
  await p.mouse.move(box.x+.9*box.width,box.y+.6*box.height,{steps:28});
  await p.waitForFunction(()=>kintsura.sim.fraction('wing')>.035);
  await p.screenshot({path:path.join(out,'touch.png')});
  await p.mouse.up();
  assert.equal(await p.locator('output[data-value]').innerText(),'3');
  const result=await p.evaluate(()=>{
    const k=kintsura,l=k.layers[0],r=l.renderer,g=r.context;
    k.pause(true);
    const pixels=reference=>{
      r.draw(l.drawable,l.w,l.h,1,{density:1,reference},true,false);
      const w=g.drawingBufferWidth,h=g.drawingBufferHeight;
      const data=new Uint8Array(w*h*4);
      g.readPixels(0,0,w,h,g.RGBA,g.UNSIGNED_BYTE,data);
      if(g.getError()) throw Error('Optical readback failed');
      return data;
    };
    const tests=[];
    for(const id of ['wing','feather']) {
      for (const i of l.items) k.sim.reset(i.id);
      const record=k.sim.get(id), before=pixels(true);
      const stroke={u0:.56,v0:.53,u:.56,v:.53,tool:0,pressure:1,aspect:1.7};
      for(let j=0;j<30;j++) k.sim.step(record,1/60,stroke);
      const peak=k.sim.sample(id,.56,.53).memory;
      const state=record.read.slice();
      const after=pixels(true),split=pixels(false);
      let changed=0,different=0;
      for (let i=0;i<before.length;i++){
        if(Math.abs(before[i]-after[i])>8)changed++;
        if(split[i]!==after[i])different++;
      }
      if(state.some((v,i)=>v!==record.read[i])) throw Error('Shader mutated physical state');
      for(let j=0;j<180;j++) k.sim.step(record,1/60);
      tests.push({id,changed,different,peak,relaxed:k.sim.sample(id,.56,.53).memory});
    }
    return tests;
  });
  for(const {changed,different,peak} of result) {
    assert(changed>10000,JSON.stringify(result));
    assert.equal(different,0);
    assert(peak>.8);
  }
  assert(result[0].relaxed<result[1].relaxed);
  await p.setViewportSize({width:390,height:844});
  await p.waitForFunction(()=>kintsura.stats().visible===2&&kintsura.item('wing').w<390);
  await p.screenshot({path:path.join(out,'phone.png'),fullPage:true});
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));

  // Build a completely different response, including negative lattice inputs,
  // a two-sided branch, channel masks and the highest representable user tag.
  const law=`pub fn shade_255(u: f64, v: f64, red: f64, green: f64, blue: f64) f64 {
    let grain: f64 = fx_noise(11.0 * u - 9.0, 7.0 * v - 5.75);
    let light: f64 = 0.15 + 0.5 * grain;
    if (u < 0.5 && v > 0.02) {
        light = 0.88 - light;
    } else {
        light = light + 0.06;
    }
    return light * red + (0.5 + 0.34 * fx_wave(3.25 * v + grain)) * green + fx_smooth(0.1, 0.81, light) * blue;
}`;
  const site=await fs.readFile(path.join(folder,'site.syl'),'utf8');
  await fs.writeFile(path.join(folder,'site.syl'),site.replace('ui.tagged(f, 11)','ui.tagged(f, 255)'));
  await fs.writeFile(path.join(folder,'shade.syl'),law);
  build();
  await p.setViewportSize({width:1320,height:900});
  await goto();
  await p.screenshot({path:path.join(out,'diagnostic.png')});
  const {fragment}=await import(pathToFileURL(path.join(folder,'out/site/shaders.mjs')).href);
  assert(!fragment.includes('// shade_11'));
  const targetFn=fragment.match(/\/\/ shade_255\s+cover = vec3\((kLight\d+)\(/)[1];
  const helpers=fragment.slice(fragment.indexOf('float kLight'),fragment.indexOf('vec3 coat('));
  const lib=await fs.readFile(path.join(folder,'vendor/kintsura/zk/living/optics.syl'),'utf8');
  await fs.writeFile(path.join(dir,'replay.syl'),lib+'\n'+law+'\n');
  run([env.ARCHIMEDES,path.join(dir,'replay.syl'),'--target','wasm','--no-zagd','--no-foreground-cache','--wasm-exports','shade_255',
    '-o',path.join(dir,'replay.wasm')]);
  const mod=await WebAssembly.instantiate(await fs.readFile(path.join(dir,'replay.wasm')));
  const fn=mod.instance.exports.shade_255;
  const w=64,h=32;
  const raw=await p.evaluate(({w,h,targetFn,helpers})=>{
    const canvas=document.createElement('canvas');
    canvas.width=w;canvas.height=h;
    const gl=canvas.getContext('webgl2',{antialias:false});
    const program=gl.createProgram();
    function compile(type,source) {
      const s=gl.createShader(type);
      gl.shaderSource(s,'#version 300 es\nprecision highp float;\n'+source);
      gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(program,s);
    }
    compile(gl.VERTEX_SHADER,`void main() {
       vec2 p = vec2(float((gl_VertexID & 1) * 4), float((gl_VertexID & 2) * 2));
       gl_Position = vec4(p - 1., 0., 1.);
    }`);
    compile(gl.FRAGMENT_SHADER,helpers+`
    out vec4 result;
    void main() {
       vec2 pos = gl_FragCoord.xy / vec2(`+w+'.0,'+h+`.0);
       result = vec4(`+targetFn+`(pos.x,pos.y,1.,0.,0.),
                     `+targetFn+`(pos.x,pos.y,0.,1.,0.),
                     `+targetFn+`(pos.x,pos.y,0.,0.,1.),1.);
    }`);
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.disable(gl.DITHER);
    gl.drawArrays(gl.TRIANGLES,0,3);
    const data=new Uint8Array(w*h*4);
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,data);
    if(gl.getError())throw Error('Diagnostic readback failed');
    return Array.from(data);
  },{w,h,targetFn,helpers});
  let peakDelta=0,changedChannels=0;
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) for(let ch=0;ch<3;ch++) {
    const value=fn((x+.5)/w,(y+.5)/h,+(ch===0),+(ch===1),+(ch===2));
    const delta=Math.abs(Math.round(255*value)-raw[(y*w+x)*4+ch]);
    assert(delta<=1,JSON.stringify({x,y,ch,value,delta}));
    peakDelta=Math.max(delta,peakDelta);
    if(delta)changedChannels++;
  }
  // A per-blade function gets its own strand's sampled memory and bend.
  // Exercise both fibre types, then remove the tag without changing state.
  const fibreSite=site.replace('ui.surface(2,','ui.surface(0,').replace('ui.surface(2,','ui.surface(5,');
  await fs.writeFile(path.join(folder,'site.syl'),fibreSite);
  const tips=run([local,'light','--example','tips','--tag','11','--show']).toString();
  const tipLaw=`pub fn shade_12(lit: f64, memory: f64, along: f64, root: f64,
      ink: f64, wet: f64, paint: f64, red: f64, blue: f64) f64 {
    let tip: f64 = fx_smooth(0.22, 0.97, along);
    let dyed: f64 = fx_mix(lit, paint, root * 0.2 + ink * 0.3);
    return fx_mix(dyed, blue + 0.27 * red, fx_clamp(tip * memory + 0.2 * wet, 0.0, 1.0));
}`;
  await fs.writeFile(path.join(folder,'shade.syl'),tips+'\n'+tipLaw);
  build();
  await p.setViewportSize({width:920,height:740});
  await goto();
  const strands=await p.evaluate(()=>{
    const k=kintsura,l=k.layers[0],r=l.renderer,g=r.context;
    k.pause();
    const draw=(ref,scale=1)=>{
      r.draw(l.drawable,l.w,l.h,scale,{density:1,reference:ref},true,false);
      const w=g.drawingBufferWidth,h=g.drawingBufferHeight;
      const data=new Uint8Array(w*h*4);
      g.readPixels(0,0,w,h,g.RGBA,g.UNSIGNED_BYTE,data);
      if(g.getError())throw Error('Failed to read strand pixels');
      return data;
    };
    const diff=(a,b)=>a.reduce((n,x,i)=>n+Number(x!==b[i]),0);
    for(const {id,record} of l.items) {
      k.sim.reset(id);
      for(let j=0;j<32;j++)
        k.sim.step(record,1/60,{u0:.36,v0:.44,u:.58,v:.58,tool:j<10?1:0,pressure:1,aspect:1.7},.6);
    }
    const results=[];
    for(const {id,record} of l.items) {
      const {kind}=record.recipe, state=record.read.slice();
      const before=draw(false);
      k.sim.configure(id,{kind:kind&255});
      const delta=diff(before,draw(false));
      k.sim.configure(id,{kind});
      const restored=diff(before,draw(false));
      const reference=diff(draw(true),draw(false));
      const scaled=diff(draw(true,1.25),draw(false,1.25));
      r.trim();
      const reloaded=diff(before,draw(false));
      if(state.some((v,i)=>!Object.is(v,record.read[i])))throw Error('Strand optics changed the state');
      results.push({id,delta,reference,restored,scaled,reloaded});
    }
    return results;
  });
  await p.screenshot({path:path.join(out,'strands.png')});
  for(const entry of strands) {
    assert(entry.delta>500,JSON.stringify(strands));
    for(const key of ['reference','restored','scaled','reloaded'])
      assert.equal(entry[key],0,JSON.stringify(strands));
  }
  assert.deepEqual(errors,[]);
  console.log({target,result,channels:w*h*3,changedChannels,peakDelta,strands});
} finally {
  await browser.close();
  await fs.rm(dir,{recursive:true,force:true});
}
