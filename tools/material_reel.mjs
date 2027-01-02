// Fixed-step recording from the actual Atelier WebGL renderer and Sylor kernel.
// Run with the same PLAYWRIGHT_MODULE / BROWSER_PATH as the browser tests.
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const dest=resolve(process.argv[3]||'out/material-reel');
await mkdir(dest,{recursive:true});
const stills=process.env.STILLS==='1';
const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH||undefined});
let encode;
try {
  const page=await browser.newPage({viewport:{width:1480,height:920}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(resolve(process.argv[2]||'out/Atelier.html')).href);
  await page.waitForFunction(()=>window.kintsura?.stats().visible>=2&&!window.kintsura.stats().pendingMaps);
  if(!stills) encode=spawn('ffmpeg',['-loglevel','error','-y','-f','image2pipe','-framerate','60',
    '-vcodec','mjpeg','-i','-','-an','-vcodec','libx264','-threads','3','-preset','fast',
    '-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',join(dest,'Kintsura.mp4')],
    {stdio:['pipe','inherit','inherit']});
  const done=encode&&once(encode,'close');
  await page.exposeFunction('saveShot', async (data,plate)=>{
    const bytes=Buffer.from(data.split(',')[1],'base64');
    if(plate) {
      await writeFile(join(dest,'plate-'+plate+'.jpg'),bytes);
      console.log('Plate',plate);
    }
    if(encode&&!encode.stdin.write(bytes)) await once(encode.stdin,'drain');
  });
  const info=await page.evaluate(async stills=>{
    const k=window.kintsura;
    k.pause(true);
    await new Promise(requestAnimationFrame);
    const r=k.layers[0].renderer,g=r.context,sim=k.sim;
    if(!g||k.stats().software||!sim.batched) throw Error('WebGL 2 and batched Sylor required');
    const pages=[
      ['After rain','rain_glass','Rain glass','sand','Fine sand',0],
      ['Wet pigment','grass','Meadow grass','oil_paint','Oil paint',1],
      ['Light on liquid','honey','Wild honey','water','Spring water',0],
      ['Fire and ice','magma','Magma','sea_ice','Sea ice',0],
      ['Reflected light','nacre','Mother of pearl','copper','Hammered copper',0],
      ['Surface traces','velvet','Velvet','impasto','Cobalt impasto',1]
    ];
    const canvas=document.createElement('canvas');
    canvas.width=1920;canvas.height=1080;
    const c=canvas.getContext('2d',{alpha:false});
    function label(value,x,y,font,color='#262827',align='left') {
      c.font=font;c.textAlign=align;c.fillStyle=color;c.fillText(value,x,y);
    }
    function pos(t) {
      const f=Math.max(0,Math.min(1,(t-18)/128)),p=f*f*(3-2*f);
      return [.12+.76*p,.54+.147*Math.sin(7.9*p+.44)-.1*p];
    }
    for(const [n,[title,left,lname,right,rname,tool]] of pages.entries()) {
      const items=[left,right].map((id,slot)=>({id,record:sim.get(id),x:slot*436,y:0,
        w:436,h:360,slot,visible:true,turf:k.item(id).turf}));
      sim.select(new Set(items.map(i=>i.record)));
      await r.maps?.prepare(items);
      if(k.stats().mapErrors)throw Error('A material map failed to load');
      for(const i of items)sim.reset(i.id);
      for(let t=0;t<210;t++){
        const [u,v]=pos(t),[u0,v0]=pos(t-1);
        const stroke=t>=18&&t<=146?{u0,v0,u,v,pressure:.87,aspect:436/360,tool}:null;
        for(const i of items)sim.step(i.record,1/60,stroke);
        const plate=t===116?n+1:0;
        if(stills&&!plate)continue;
        r.draw(items,872,360,2,{density:1,reference:true},true,false);
        if(items.some(i=>i.turf)&&!r.turf?.bytes)throw Error('Missing filtered grass render');
        if(g.isContextLost()||g.getError()||r.canvas.width!==1744||r.canvas.height!==720)
          throw Error('Unexpected render state');
        c.fillStyle='#f5f2ea';c.fillRect(0,0,1920,1080);
        label('K I N T S U R A     /     F I E L D   N O T E S',68,65,'600 21px Helvetica');
        label(title,64,156,'76px Georgia');
        label([n+1,pages.length].map(x=>String(x).padStart(2,'0')).join('   /   '),1852,65,'25px Menlo','#656761','right');
        label(tool?'Paint':'Brush',1852,154,'italic 42px Georgia','#565951','right');
        for(let j=0;j<2;j++){
          const x=68+j*912,y=199;
          c.drawImage(r.canvas,872*j,0,872,720,x,y,872,720);
          if(stroke) {
            c.beginPath();c.arc(x+u*872,y+v*720,20,0,Math.PI*2);
            c.strokeStyle='#17171d88';c.lineWidth=6;c.stroke();
            c.strokeStyle='#fff';c.lineWidth=3;c.stroke();
          }
          label(j?rname:lname,x,988,'42px Georgia');
        }
        c.fillStyle='#d4d1c9';c.fillRect(68,1034,1784,3);
        c.fillStyle='#9c5329';c.fillRect(68,1034,1784*(n+(t+1)/210)/pages.length,3);
        await window.saveShot(canvas.toDataURL('image/jpeg',.97),plate);
      }
    }
    const d=g.getExtension('WEBGL_debug_renderer_info');
    if(k.stats().mapErrors)throw Error('A material map failed to upload');
    return {gpu:g.getParameter(d?.UNMASKED_RENDERER_WEBGL??g.RENDERER),pages,steps:210*pages.length,rate:60};
  },stills);
  if(encode){
    encode.stdin.end();
    if((await done)[0]!==0)throw Error('Encoding failed');
  }
  if(errors.length)throw Error(errors.join('\n'));
  await writeFile(join(dest,'recording.json'),JSON.stringify({...info,stills},null,2)+'\n');
  console.log(info.gpu);
} finally {
  if(encode&&!encode.stdin.writableEnded)encode.stdin.end();
  await browser.close();
}
