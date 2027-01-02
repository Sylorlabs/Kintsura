// Replay real Sylor fields under both WebGL 2 upload policies. The image
// matcher sees only displayed pixels. It never reads shader coordinates.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const engine=process.env.WEBKIT?'webkit':'chromium';
const out=path.resolve(process.env.BROWSER_OUT||'out/motion',engine);
const movie=process.env.MOTION_MOVIE==='1';
await fs.mkdir(out,{recursive:true});
execFileSync(process.env.KINTSURA_BIN||path.join(root,'out/sylor-bin/kintsura'),['build','tests/fixtures/motion','-o',path.join(out,'site'),
  '--standalone',path.join(out,'site.html')],{cwd:root,stdio:'inherit',
  env:process.env});
const browser=await pw[engine].launch({executablePath:process.env.BROWSER_PATH||undefined});
try {
  const page=await browser.newPage({viewport:{width:960,height:200},deviceScaleFactor:2});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(path.join(out,'site.html')).href);
  await page.waitForFunction(()=>window.kintsura?.stats().visible===3 && !kintsura.layers[0].invalid);
  const prepared=await page.evaluate(()=> {
    const {pendingMaps,mapErrors,mapUploads}=kintsura.stats();
    return {pendingMaps,mapErrors,mapUploads};
  });
  assert.deepEqual(prepared,{pendingMaps:0,mapErrors:0,mapUploads:2});
  await page.exposeFunction('saveFrame',async (name,data)=>{
    await fs.writeFile(path.join(out,name),Buffer.from(data.split(',')[1],'base64'));
  });
  const report=await page.evaluate(async movie=>{
    const k=window.kintsura;
    k.pause();
    const layer=k.layers[0],{renderer:r,items}=layer,g=r.context;
    if(!g||k.stats().software||!k.sim.batched) throw Error('Requires WebGL 2 and batched Sylor Wasm');
    const debug=g.getExtension('WEBGL_debug_renderer_info');
    const gpu=g.getParameter(debug?.UNMASKED_RENDERER_WEBGL??g.RENDERER);
    if(/swiftshader|llvmpipe|software|softpipe|lavapipe|warp\b/i.test(gpu)) throw Error('Software device '+gpu);
    if(layer.w!==960||layer.h!==160||items.some((i,n)=>i.w!==320||i.h!==160||i.x!==320*n||
        i.id!==['magma','honey','water'][n])) throw Error('Motion fixture geometry changed');
    for(const i of items) k.reset(i.id);
    let pairs=0,bytes=0;
    function draw(scale,reference){
      r.draw(items,layer.w,layer.h,scale,{reference,density:1},true,false);
      const {drawingBufferWidth:w,drawingBufferHeight:h}=g;
      if(w!==960*scale||h!==160*scale||r.split===reference) throw Error('Unexpected resolution or packing');
      const data=new Uint8Array(w*h*4);
      g.readPixels(0,0,w,h,g.RGBA,g.UNSIGNED_BYTE,data);
      if(g.isContextLost()||g.getError()!==g.NO_ERROR) throw Error('Readback failed');
      return data;
    }
    function pair(scale,t){
      const states=items.map(i=>i.record.read.slice());
      const a=draw(scale,true),b=draw(scale,false);
      for(let j=0;j<a.length;j++) if(a[j]!==b[j]) throw Error('Pixel drift at tick '+t+' scale '+scale+' byte '+j);
      if(items.some((i,n)=>i.record.read.some((v,j)=>v!==states[n][j]))) throw Error('Drawing altered state');
      pairs++;bytes+=a.length;
      return b;
    }

    // Search translations in a 19 × 15 CSS pixel window. Score bright seams
    // separately from the blue channel in dark rock, rejecting any pixel lit
    // red in either image. Normalized correlation permits changing brightness.
    const at=(x,y)=>((319-y)*1920+x)*4;
    function match(rest,now,x,y,rock){
      let best={score:-1};
      for(let dy=-7;dy<=10;dy++) for(let dx=-20;dx<=20;dx++){
        let n=0,a=0,b=0,aa=0,bb=0,ab=0;
        for(let v=y*2-14;v<=y*2+14;v++) for(let u=x*2-18;u<=x*2+18;u++){
          const i=at(u,v),j=at(u+dx,v+dy);
          if(rock&&(rest[i]>86||now[j]>86)) continue;
          const p=rock?rest[i+2]:Math.min(170,rest[i]);
          const q=rock?now[j+2]:Math.min(170,now[j]);
          n++;a+=p;b+=q;aa+=p*p;bb+=q*q;ab+=p*q;
        }
        if(n<150) continue;
        const score=(n*ab-a*b)/Math.sqrt((n*aa-a*a)*(n*bb-b*b));
        if(score>best.score) best={dx:dx/2,dy:dy/2,score,n};
      }
      return best;
    }
    // Measure residual change over a central strip relative to the untouched
    // swatch. Exclude the outer meniscus, labels and neighbouring materials.
    function residual(rest,now,index){
      let d=0;
      for(let y=40;y<280;y++) for(let x=260;x<380;x++){
        const j=at(index*640+x,y);
        for(let c=0;c<3;c++) d+=Math.abs(rest[j+c]-now[j+c]);
      }
      return d/(240*120*3);
    }
    // Choose three disjoint areas from the resting image alone. Each must
    // contain textured blue-black crust and a hot edge. A different flow
    // seed or swatch cannot turn a pool of molten glass into a tracking
    // target. Lock the selection before taking even one simulation step.
    function selectAnchors(image) {
      const chosen=[];
      const candidates=[];
        const center=160;
        for(let y=64;y<=96;y++)for(let x=108;x<=208;x++){
          let n=0,hot=0,sum=0,ss=0,contrast=0;
          for(let v=y*2-14;v<=y*2+14;v++)for(let u=x*2-18;u<=x*2+18;u++){
            const j=at(u,v),red=image[j];
            if(red<=86){n++;sum+=image[j+2];ss+=image[j+2]**2}
            if(red>130)hot++;
            contrast+=Math.abs(Math.min(red,170)-Math.min(image[j-4],170));
          }
          const variance=ss/n-(sum/n)**2;
          if(n<330||hot<45||variance<16)continue;
          const rank=contrast*Math.sqrt(variance)*Math.min(n/600,1)/(1+((80-y)/13)**2);
          candidates.push({rank:rank/(1+Math.abs(x-center)/120),x,y});
        }
        candidates.sort((a,b)=>b.rank-a.rank);
        for(const {x,y} of candidates){
          if(chosen.every(([u,v])=>Math.abs(x-u)>=20 || Math.abs(y-v)>=17))chosen.push([x,y]);
          if(chosen.length===3)break;
        }
        if(chosen.length!==3)throw Error('Need three separate regions of high-contrast crust and glow');
        return chosen.sort((a,b)=>a[0]-b[0]);
    }
    let anchors;
    let rest,previous,older,peakFlash=0;
    const rows=[],tracks=[];
    const sheet=document.createElement('canvas'),ctx=sheet.getContext('2d');
    const checkpoints=[0,18,36,54,72,84,144];
    sheet.width=1240;sheet.height=72+checkpoints.length*172;
    ctx.fillStyle='#111518';ctx.fillRect(0,0,sheet.width,sheet.height);
    ctx.fillStyle='#f3ead9';ctx.font='500 23px system-ui';
    ['Tick','Magma','Honey','Water'].forEach((s,i)=>ctx.fillText(s,[22,116,494,872][i],46));
    const pos=t=>.285+.43*(1-Math.abs(t/36-1));
    for(let t=0;t<=144;t++){
      if(t) for(const i of items){
        const stroke=i.id==='magma'?(t<=72?{u0:pos(t-1),u:pos(t),v0:.5,v:.5}:null):
          (t<=36?{u0:.5,u:.5,v0:.2+.6*(t-1)/36,v:.2+.6*t/36}:null);
        k.sim.step(i.record,1/60,stroke&&{...stroke,aspect:2,pressure:.85,tool:0},0);
      }
      const now=pair(2,t);
      rest??=now;
      anchors??=selectAnchors(rest);
      const row={tick:t};
      for(const [index,i] of items.entries()){
        const {bendX,bendY,memory}=k.sim.sample(i.id,.5,.5);
        row[i.id]={bendX,bendY,memory,change:residual(rest,now,index)};
      }
      // A one-frame flash reverses immediately. Record the fraction of the
      // moving region with a large (>48) red excursion in BOTH directions.
      let flashes=0;
      for(let y=0;y<320;y++) for(let x=0;x<640;x++){
        const j=at(x,y);
        if(x<100||x>=540||y<78||y>=242){
          for(let c=0;c<4;c++) if(now[j+c]!==rest[j+c]) throw Error('Magma changed outside swept area at '+[t,x,y,c,now[j+c],rest[j+c]]);
        }else if(older){
          const d=now[j]-previous[j],e=previous[j]-older[j];
          if(d*e<0&&Math.min(Math.abs(d),Math.abs(e))>48) flashes++;
        }
      }
      row.flashFraction=flashes/(440*164);
      peakFlash=Math.max(peakFlash,row.flashFraction);
      older=previous;previous=now;
      rows.push(row);
      if(movie) await saveFrame('frame-'+String(t).padStart(3,'0')+'.jpg',r.canvas.toDataURL('image/jpeg',.97));
      if(!checkpoints.includes(t)) continue;
      const y=72+172*checkpoints.indexOf(t);
      ctx.fillText(String(t),22,y+90);
      for(let i=0;i<3;i++) ctx.drawImage(r.canvas,640*i+150,80,340,160,116+i*378,y,340,160);
      if(t===18){
        // A pressure gradient changes velocity in the solver. Pressure
        // alone must never move a stone or drag a reflected highlight.
        const rec=items[2].record,old=rec.read.slice();
        if(rec.recipe.wind!==0 || row.water.bendX<.25) throw Error('Expected loaded water in still air');
        for(let j=0;j<old.length;j+=8) rec.read[j]=0;
        rec.dirty=true;
        const unloaded=draw(2,false);
        if(now.some((v,j)=>v!==unloaded[j])) throw Error('Direct pressure warp');
        rec.read.set(old);
        for(let j=1;j<old.length;j+=8) rec.read[j]=0;
        rec.dirty=true;
        const level=draw(2,false);
        if(residual(rest,level,2)!==0) throw Error('A flat water surface still warped the bed');
        rec.read.set(old);rec.dirty=true;
        const restored=draw(2,false);
        if(now.some((v,j)=>v!==restored[j])) throw Error('Stale restored water');
      }
      if(t===36||t===84){
        for(const [x,y] of anchors) tracks.push({tick:t,x,y,seam:match(rest,now,x,y,false),
          crust:match(rest,now,x,y,true)});
        // Same displaced state with only thermal memory suppressed. Prove
        // heat matters visually, and the pass leaves no stale texture.
        const rec=items[0].record,old=rec.read.slice();
        for(let j=7;j<old.length;j+=8) rec.read[j]=0;
        rec.dirty=true;
        row.heatChange=residual(now,pair(2,t),0);
        rec.read.set(old);rec.dirty=true;
        const restored=draw(2,false);
        if(now.some((v,j)=>v!==restored[j])) throw Error('Stale restored heat');
      }
      for(const scale of [1,1.25,4]) pair(scale,t);
      await saveFrame('detail-'+t+'.png',r.canvas.toDataURL());
    }
    await saveFrame('compare.png',sheet.toDataURL());
    return {gpu,pairs,bytes,tracks,peakFlash,rows};
  },movie);
  report.version=browser.version();
  await fs.writeFile(path.join(out,'motion.json'),JSON.stringify(report,null,2)+'\n');
  const {tracks,rows,peakFlash}=report;
  console.log(engine,report.version,report.gpu,report.pairs,'pairs',report.bytes,'bytes',peakFlash,'peak flash fraction');
  console.table(tracks.map(({tick,x,seam,crust})=>({tick,x,seam:seam.dx,crust:crust.dx,glowScore:seam.score,rockScore:crust.score})));
  assert.deepEqual(errors,[]);
  for(const {tick,x,seam,crust} of tracks){
    const s=tick===36?1:-1;
    assert(s*seam.dx>2&&s*crust.dx>2,'Static or backward motion at '+x+' tick '+tick);
    assert(Math.hypot(seam.dx-crust.dx,seam.dy-crust.dy)<=2,'Detached crust at '+x);
    assert(seam.score>.6&&crust.score>.7,'Lost texture at '+x);
    assert(rows[tick].heatChange>1,'Missing thermal response');
  }
  assert(peakFlash<.004,'Lava edge flicker');
  assert(rows[36].magma.bendX>.3&&rows[84].magma.bendX<-.3&&rows[144].magma.memory<.1);
  assert(rows[18].water.bendY>rows[18].honey.bendY*3&&rows[36].water.bendY<0);
  assert(rows[36].honey.bendY>.5&&rows[72].honey.memory>.4);
  assert(rows[18].water.change>3&&rows[18].honey.change>3,'Missing visible liquid response');
  assert(rows[84].honey.change>3*rows[84].water.change,'Indistinct settling times');
  if(movie) execFileSync('ffmpeg',['-v','error','-y','-framerate','60','-i','frame-%03d.jpg',
    '-frames:v','145','-an','-c:v','libx264','-crf','14','-pix_fmt','yuv420p','motion.mp4'],{cwd:out});
} finally {await browser.close()}
