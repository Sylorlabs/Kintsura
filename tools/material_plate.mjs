// Render the same Loupe specimen twice at one fixed simulation time.
// The browser must actually supply an 8K WebGL framebuffer.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const url=pathToFileURL(resolve(process.argv[2]||'out/Loupe.html')).href;
const out=resolve(process.argv[3]||'out/material-plates');
const proof=resolve(process.env.BROWSER_OUT||out);
await mkdir(out,{recursive:true});
await mkdir(proof,{recursive:true});
const browser=await pw.chromium.launch({executablePath:process.env.BROWSER_PATH||undefined});
const report={chromium:browser.version(),plates:[]};
try {
  const page=await browser.newPage({viewport:{width:1232,height:820}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
  await page.goto(url);
  await page.waitForFunction(()=>window.kintsura?.stats().visible);
  await page.evaluate(()=>kintsura.pauseMotion());
  // Frame the opaque undercoat inside the natural fur fringe.
  for(const [id,name,zoom] of [['water','Spring',1],['turf','Meadow',1],['fur','Foxfur',1.25]]) {
    await page.locator('#pick-'+id+'+span').click();
    await page.waitForFunction(id=>{
      const i=kintsura.item(id);
      return i.visible && !i.layer.invalid && !kintsura.stats().pendingMaps;
    },id);
    const plate=await page.evaluate(async ({id,zoom})=>{
      const k=kintsura,i=k.item(id),l=i.layer,r=i.record,g=l.renderer.context;
      if (!g || !k.sim.batched || k.stats().mapErrors) throw Error('Requires WebGL 2, the Sylor batch kernel and material maps');
      const debug=g.getExtension('WEBGL_debug_renderer_info');
      const renderer=g.getParameter(debug?.UNMASKED_RENDERER_WEBGL??g.RENDERER);
      k.reset(id);
      k.magnify('plate',zoom);
      for(let t=0;t<60;t++)k.sim.step(r,1/60);
      await new Promise(requestAnimationFrame);
      const field=r.read.slice(),seconds=r.seconds,policy=k.preferences.policy;
      const width=i.w*.94,height=width*9/16;
      if(height>i.h || policy.density!==1)throw Error('Expected a full density 16:9 crop');
      // Only move the origin. Changing i.w or i.h would regenerate roots.
      const {x,y}=i;
      i.x=(width-i.w)/2;i.y=(height-i.h)/2;
      const draw=scale=>{
        const blades=k.metrics.blades;
        l.renderer.draw([i],width,height,scale,policy,true,false,null,false,l);
        const w=g.drawingBufferWidth,h=g.drawingBufferHeight;
        if(w!==Math.round(width*scale)||h!==Math.round(height*scale)||w!==l.canvas.width||h!==l.canvas.height)
          throw Error(id+' requested '+l.canvas.width+'×'+l.canvas.height+' but got '+w+'×'+h);
        const pixels=new Uint8Array(w*h*4);
        g.readPixels(0,0,w,h,g.RGBA,g.UNSIGNED_BYTE,pixels);
        if(g.getError()||g.isContextLost()||(i.turf&&!l.renderer.turf?.bytes))throw Error('Failed to draw '+id);
        for(let j=3;j<pixels.length;j+=4)if(pixels[j]!==255)throw Error(id+' transparency at pixel '+(j>>2));
        return {w,h,pixels,blades:k.metrics.blades-blades};
      };
      const small=draw(1),reference=l.canvas.toDataURL();
      const {w,h,pixels,blades}=draw(7680/width);
      i.x=x;i.y=y;
      if(w!==7680||h!==4320||blades!==small.blades||(id!=='water'&&!blades)||r.seconds!==seconds||
        !field.every((v,j)=>Object.is(v,r.read[j])))
        throw Error('Changed simulation, strand count or framebuffer size');

      // Sample every fourth row and column. Compare the actual horizontal
      // gradient with the prediction from a linearly filtered 1× render.
      // Compare 32 × 18 block means to catch shifts of the entire subject.
      const bins=new Float64Array(32*18),low=new Float64Array(bins.length),samples=new Uint32Array(bins.length);
      let raw=0,linear=0,changed=0,delta=0,count=0;
      for(let y=8;y<h-8;y+=4)for(let x=8;x<w-8;x+=4){
        const bin=Math.floor(y/240)*32+Math.floor(x/240);
        samples[bin]+=3;
        const sx=(x+.5)*small.w/w-.5,sy=(y+.5)*small.h/h-.5;
        const row=small.w*4,j=(x+w*y)*4;
        const interpolate=(s,c)=>{
          const p=4*Math.floor(s)+row*Math.floor(sy)+c,a=s%1,b=sy%1,v=small.pixels;
          return (v[p]*(1-a)+v[p+4]*a)*(1-b)+(v[p+row]*(1-a)+v[p+row+4]*a)*b;
        };
        for(let c=0;c<3;c++){
          const value=pixels[j+c],expected=interpolate(sx,c),d=value-pixels[j+c+4];
          bins[bin]+=value;low[bin]+=expected;
          raw+=d*d;linear+=(expected-interpolate(sx+small.w/w,c))**2;
          changed+=d!==0;delta+=Math.abs(value-expected);count++;
        }
      }
      // Remove the average brightness difference caused by resolving
      // many slender, high-contrast strands into the same 1× pixel.
      const bias=(bins.reduce((a,b)=>a+b)-low.reduce((a,b)=>a+b))/count;
      let aligned=0,mirrored=0;
      for(let n=0;n<bins.length;n++){
        aligned+=Math.abs(bins[n]-low[n]-bias*samples[n]);
        mirrored+=Math.abs(bins[n]-low[n^31]-bias*samples[n]);
      }
      // Copy exactly one pixel per pixel. Verify the result directly against
      // the GL bytes, whose first row is at the bottom of the canvas.
      const c=document.createElement('canvas'),size=c.width=c.height=864;
      const ctx=c.getContext('2d'),left=(w-size)/2,top=(h-size)/2;
      ctx.drawImage(l.canvas,-left,-top);
      const copy=ctx.getImageData(0,0,size,size).data;
      for(let y=0;y<size;y++)for(let x=0;x<size*4;x++)
        if(copy[y*size*4+x]!==pixels[((h-1-top-y)*w+left)*4+x])throw Error('Crop differs from GL readback');
      const blob=await new Promise(done=>l.canvas.toBlob(done,'image/png'));
      if(!blob)throw Error('PNG encoding failed');
      window.plateURL=URL.createObjectURL(blob);
      return {id,renderer,zoom,seconds,blades,grid:[k.sim.cols,k.sim.rows],world:[i.w,i.h],projection:[width,height],
        small:[small.w,small.h],framebuffer:[w,h],opaque:w*h,cropRect:[left,top,size,size],
        rms:Math.sqrt(raw/count),linearRms:Math.sqrt(linear/count),changed:changed/count,mae:delta/count,
        aligned:aligned/count,mirrored:mirrored/count,reference,crop:c.toDataURL()};
    },{id,zoom});
    const {reference,crop,...metrics}=plate;
    console.log(name,metrics);
    assert(metrics.aligned<metrics.mirrored*.5,'World position mismatch');
    assert(metrics.rms>metrics.linearRms*1.25&&metrics.changed>.2&&metrics.mae>1,'Missing fine detail');
    const path=join(out,name+'-8K.png');
    const [download]=await Promise.all([page.waitForEvent('download'),page.evaluate(()=>{
      const a=document.createElement('a');
      a.href=window.plateURL;a.download='plate.png';a.click();
    })]);
    await download.saveAs(path);
    await download.delete();
    await page.evaluate(()=>URL.revokeObjectURL(window.plateURL));
    const png=await readFile(path);
    assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],metrics.framebuffer);
    await writeFile(join(out,name+'-crop.png'),Buffer.from(crop.split(',')[1],'base64'));
    await writeFile(join(proof,name+'-1x.png'),Buffer.from(reference.split(',')[1],'base64'));
    report.plates.push(metrics);
  }
  assert.deepEqual(errors,[]);
  await writeFile(join(proof,'plates.json'),JSON.stringify(report,null,2)+'\n');
} finally {await browser.close()}
