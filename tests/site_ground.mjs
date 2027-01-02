// Compare a completely open cover to the same material on the same grid.
// One small installed project also exercises each family's standalone shader.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const engine=process.env.WEBKIT?'webkit':'chromium';
const out=path.resolve(process.env.BROWSER_OUT||'out/proof-ground-'+engine);
const env={...process.env,ARCHIMEDES:process.env.ARCHIMEDES||path.join(root,'out/toolchain-fields/archimedes')};
const run=(cwd,...args)=>execFileSync(args[0],args.slice(1),{cwd,env,stdio:'pipe'});
const families={agate:12,nacre:13,copper:8};
const body='#005BFF', accent='#F0A914';

function source(ids,layered) {
  return `@import("vendor/kintsura/zk/site.syl") as ui
@import("vendor/kintsura/zk/finishes.syl") as studio

pub fn main() i32 {
    ui.page("Ground", "Material checks", "en");
    ui.model("samples", "count", 0);
    ui.layer("workbench");
${ids.map(id=>`    let ${id}: ui.Finish = studio.${id}();
    ${id}.tint = "${body}";
    ${id}.paint = "${accent}";
    ${id}.roughness = 0.125;
    ui.button("${id}", "${id}", "${id}", ${layered?'ui.reveal(ui.frost(), '+id+')':id});`).join('\n')}
    ui.end_layer();
    ui.end_model();
    ui.end_page();
    return 0;
}
`;
}

function measure({ids,layered,families,body,accent}) {
  const k=window.kintsura;
  k.pause();
  const {sim}=k, {renderer:r,items}=k.layers[0], gl=r.context;
  if (!gl || !sim.batched) throw Error('Requires WebGL 2 and batched Sylor Wasm');
  const rows=[];
  if (!layered && k.options.materials.join(',')!==String(families[ids[0]]))
    throw Error('Expected only the '+ids[0]+' family');
  for (const id of ids) {
    const item=items.find(i=>i.id===id);
    const {record,w,h}=item, recipe=record.recipe;
    if (layered ? recipe.backing!==families[id] || recipe.paint!==body ||
                  recipe.backing_paint!==accent || recipe.backing_roughness!==.125
                : recipe.kind!==families[id] || recipe.tint!==body || recipe.paint!==accent)
      throw Error('Authored material lost for '+id+' '+JSON.stringify(recipe));
    if (layered) {
      let rejected=false;
      try { k.configure(id,{backing_paint:'#ABCDEG'}) }
      catch (e) { rejected=e instanceof TypeError && e.message.includes('backing_paint') }
      if (!rejected || record.recipe!==recipe) throw Error('Invalid backing color accepted or changed recipe');
    }
    // Reuse the same seed, origin, dimensions and derivative quads for all comparisons.
    const tile=[{...item,x:0,y:0}];
    for (const scale of [1,2]) {
      const check=(condition,msg)=>{if (!condition) throw Error(id+' '+scale+'x '+msg)};
      function draw(reference=false) {
        r.draw(tile,w,h,scale,{density:1,reference},true,false);
        const W=w*scale,H=h*scale;
        check(gl.drawingBufferWidth===W && gl.drawingBufferHeight===H && r.split!==reference,'bad geometry or packing');
        const data=new Uint8Array(W*H*4);
        gl.readPixels(0,0,W,H,gl.RGBA,gl.UNSIGNED_BYTE,data);
        check(!gl.isContextLost() && gl.getError()===gl.NO_ERROR,'readback failed');
        check(data[3]===0 && data[(W*(H>>1)+(W>>1))*4+3]===255,'missing rounded surface');
        // Reject bright fringes at the translucent rounded edge.
        for (let j=0;j<data.length;j+=4) {
          if (data[j+3]===255) continue;
          const peak=Math.max(data[j],data[j+1],data[j+2]);
          check(peak<=data[j+3]+1,'RGB '+peak+' exceeds alpha '+data[j+3]+' at pixel '+j/4);
        }
        return data;
      }
      function compare(a,b,tolerance,label) {
        for (let i=0;i<a.length;i++) {
          if (Math.abs(a[i]-b[i])>(i%4===3?0:tolerance))
            check(false,label+' differs at '+i+' ('+a[i]+', '+b[i]+')');
        }
      }
      function delta(a,b,c,d) {
        let sum=0;
        for (let i=0;i<a.length;i++)
          if (i%4!==3) sum+=Math.abs((a[i]-b[i])-(c?c[i]-d[i]:0));
        return sum/(a.length*.75);
      }
      if (layered) {
        sim.reset(id);
        k.configure(id,{...recipe,backing_paint:'#000000'});
        const closed=draw();
        k.configure(id,{backing_paint:'#FFFFFF'});
        compare(closed,draw(),0,'accent visible through closed cover');
        // Set every memory cell to one, including the rounded edge. A real
        // brush leaves a mixed boundary where the cover legitimately shows.
        const reveal=(tint,paint,backing_paint,backing_roughness)=>{
          k.configure(id,{...recipe,tint,paint,backing_paint,backing_roughness});
          sim.reset(id);
          const snapshot=sim.snapshot(id);
          for (let j=7;j<snapshot.values.length;j+=8) snapshot.values[j]=1;
          sim.restore(id,snapshot);
          return draw();
        };
        const samples=[];
        for (const [color,ink,rough] of [[body,accent,.125],[body,'#000000',.875],
              [body,'#FFFFFF',.875],['#000000','#000000',0],['#FFFFFF','#FFFFFF',1]]) {
          const opened=reveal(recipe.tint,color,ink,rough);
          const label='ground '+color+' '+ink;
          for (let j=0;j<3;j++) {
            const pair=hex=>parseInt(hex.slice(1+2*j,3+2*j),16);
            check(r.entries[12+j]===-1-256*pair(color)-pair(ink),label+' packed channel '+j);
          }
          compare(opened,draw(true),0,label+' split/reference');
          compare(opened,reveal('#FF00EE',color,ink,rough),0,label+' cover tint');
          sim.reset(id);
          k.configure(id,{kind:families[id],backing:0,tint:color,paint:ink,roughness:rough});
          // Packed byte / 255 in GLSL may round one code differently from JS.
          compare(opened,draw(),1,label+' bare');
          samples.push(opened);
        }
        const accentChange=delta(samples[1],samples[2]);
        // Copper only exposes paint after pigment is deposited.
        if (id!=='copper') check(accentChange>5,'ground lost accent');
        rows.push({id,scale,accentChange});
      } else {
        sim.reset(id);
        const finishes=()=>{
          k.configure(id,{roughness:.125});
          const polished=draw();
          compare(polished,draw(true),0,'polished split/reference');
          k.configure(id,{roughness:.875});
          const satin=draw();
          compare(satin,draw(true),0,'satin split/reference');
          return [polished,satin];
        };
        const [p,s]=finishes();
        for (let n=1;n<=30;n++) {
          const u=.18+.02*n;
          sim.step(record,1/60,{u0:u-.02,v0:.4,u,v:.4,aspect:w/h,pressure:1,tool:0});
        }
        const [movedP,movedS]=finishes();
        // Mean absolute RGB differences, in 8-bit levels. Subtract the
        // two motion vectors so a static brightness shift cannot pass.
        const row={id,scale,finish:delta(p,s),polishedMotion:delta(p,movedP),
          satinMotion:delta(s,movedS),response:delta(p,s,movedP,movedS)};
        check(row.finish>4 && row.satinMotion>1 && row.polishedMotion>row.satinMotion &&
          row.response>.25,'missing roughness or motion response '+JSON.stringify(row));
        rows.push(row);
      }
    }
  }
  return rows;
}

const browser=await pw[engine].launch({executablePath:process.env.BROWSER_PATH||undefined});
const temp=await fs.mkdtemp(path.join(tmpdir(),'kintsura-ground-'));
const folder=path.join(temp,'samples'), offline=path.join(folder,'out/index.html');
try {
  run(temp,(process.env.KINTSURA_BIN||path.join(root,'out/sylor-bin/kintsura')),'new',folder,'--example','pair');
  await fs.writeFile(path.join(folder,'site.css'),`
    body { margin:0 }
    .k-layer { display:flex }
    .k-material { width:192px; height:112px }
  `);
  const errors=[], rows=[];
  const page=await browser.newPage({viewport:{width:768,height:256}});
  page.setDefaultTimeout(10000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if (/^https?:/.test(r.url())) errors.push(r.url())});
  const all=Object.keys(families);
  const build=()=>run(folder,(process.env.KINTSURA_BIN||path.join(root,'out/sylor-bin/kintsura')),'build','.','--standalone',offline);
  const site=path.join(folder,'site.syl');
  await fs.writeFile(site,source(all,true).replace(accent,'#ABCDEG'));
  assert.throws(build,/backing_paint needs a six-digit hex color/);
  for (const ids of [all,...all.map(id=>[id])]) {
    const layered=ids.length>1;
    await fs.writeFile(site,source(ids,layered));
    build();
    const shader=await fs.readFile(path.join(folder,'out/site/shaders.mjs'),'utf8');
    assert.equal(shader.includes('vec3 under=surfaceRGB'),layered);
    await page.goto(pathToFileURL(offline).href);
    await page.waitForFunction(count=>window.kintsura?.stats().visible===count,ids.length);
    rows.push(...await page.evaluate(measure,{ids,layered,families,body,accent}));
  }
  assert.deepEqual(errors,[]);
  await fs.mkdir(out,{recursive:true});
  await fs.writeFile(path.join(out,'checks.json'),JSON.stringify({engine:browser.version(),rows},null,2)+'\n');
  console.log(engine,'Three grounds at 1× and 2× match bare materials. Accents, alpha, packing and motion passed.');
} finally {
  await browser.close();
  await fs.rm(temp,{recursive:true,force:true});
}
