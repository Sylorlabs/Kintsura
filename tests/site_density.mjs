// Check the actual WebGL backing store and pointer coordinates while
// Chromium moves its visual viewport independently of the layout viewport.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const engine=process.env.WEBKIT?'webkit':'chromium';
const out=resolve(process.env.BROWSER_OUT||'out/density-test',engine);
const url=pathToFileURL(resolve(process.argv[2]||'out/Loupe.html')).href;
const viewport={width:1232,height:820};
const browser=await pw[engine].launch({executablePath:process.env.BROWSER_PATH||undefined});
const errors=[];
const near=(a,b,tol)=>assert(Math.abs(a-b)<=tol,a+' vs '+b+' ±'+tol);

async function trial(dpr){
  const page=await browser.newPage({viewport,deviceScaleFactor:dpr,isMobile:engine==='chromium',hasTouch:true});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
  const cdp=engine==='chromium'?await page.context().newCDPSession(page):null;
  const report={engine,version:browser.version(),dpr,views:[],strokes:[]};
  await page.goto(url);
  await page.waitForFunction(()=>window.kintsura?.stats().visible);
  await page.evaluate(()=>kintsura.pauseMotion());
  const settle=async()=>{
    await page.evaluate(async()=>{
      for(let n=0;n<3;n++)await new Promise(requestAnimationFrame);
    });
    await page.waitForFunction(()=>!kintsura.layoutDirty&&!kintsura.stats().pendingMaps&&
      kintsura.layers.every(l=>l.sleeping||!l.invalid));
  };
  const scale=async pageScaleFactor=>{
    await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor});
    await settle();
  };
  const position=()=>page.evaluate(()=>{
    const v=visualViewport;
    return {x:v.offsetLeft,y:v.offsetTop,w:v.width,h:v.height,scale:v.scale};
  });
  // CDP synthetic scroll and pointer offsets use CSS pixels relative to
  // the visual viewport. Panning via scrollTo would move only the document.
  const pan=async(x,y)=>{
    const p=await position();
    await cdp.send('Input.synthesizeScrollGesture',{x:75,y:80,gestureSourceType:'mouse',
      xDistance:Math.round(p.x+p.w/2-x),yDistance:Math.round(p.y+p.h/2-y),speed:6000,preventFling:true});
    await settle();
    const q=await position();
    near(q.x+q.w/2,x,3);near(q.y+q.h/2,y,3);
  };
  for(const id of ['turf','fur','water']){
    await page.locator('#pick-'+id+'+span').click();
    await page.waitForFunction(id=>kintsura.item(id).visible,id);
    await settle();
    const rect=await page.locator('[data-kid='+id+']').boundingBox();
    const cx=rect.x+.5*rect.width,cy=rect.y+.5*rect.height;
    // With the simulation running, the second finger must cancel the
    // brush. Verify the very next single touch reaches the Sylor kernel.
    const record=()=>page.evaluate(id=>{
      kintsura.recording={id,frames:[]};
      kintsura.pauseMotion(false);
    },id);
    const touch=async (zoom,u,v)=>{
      const p=await position();
      const x=Math.round(rect.x+u*rect.width-p.x),y=Math.round(rect.y+v*rect.height-p.y);
      await record();
      await page.touchscreen.tap(x,y);
      await page.waitForFunction(()=>kintsura.recording.frames.some(f=>f?.pressure>0),null,{timeout:5000});
      const f=await page.evaluate(()=>{
        kintsura.pauseMotion();
        return kintsura.recording.frames.find(f=>f?.pressure>0);
      });
      const expectedU=.5+(u-.5)/zoom,expectedV=.5+(v-.5)/zoom;
      near(f.u,expectedU,1.5/(rect.width*zoom));
      near(f.v,expectedV,1.5/(rect.height*zoom));
      near(f.aspect,rect.width/rect.height,.001);
      report.strokes.push({id,scale:p.scale,zoom,expectedU,expectedV,...f});
    };
    const pinch=async(x,y,scaleFactor)=>{
      await record();
      await cdp.send('Input.synthesizePinchGesture',{x:Math.round(x),y:Math.round(y),
        scaleFactor,relativeSpeed:4000,gestureSourceType:'touch'});
      await settle();
      const p=await position();
      const frames=await page.evaluate(()=>{
        kintsura.pauseMotion();
        return kintsura.recording.frames;
      });
      assert(frames.length>0);
      assert.deepEqual(frames.filter(Boolean),[],'Pinch brushed the material');
      return {scaleFactor,actual:p.scale,frames:frames.length};
    };
    await page.evaluate(id=>{
      const k=kintsura,i=k.item(id);
      k.magnify('plate',1);k.reset(id);
      for(let n=0;n<60;n++)k.sim.step(i.record,1/60);
      window.frozen=k.sim.snapshot(id);
    },id);
    await settle();
    const check=async (stage,requested=1,expectedDpr=dpr)=>{
      const data=await page.evaluate(({id,stage})=>{
        const k=kintsura,i=k.item(id),l=i.layer,c=l.canvas,g=l.renderer.context,v=visualViewport;
        const r=i.el.getBoundingClientRect(),b=c.getBoundingClientRect(),s=devicePixelRatio*v.scale;
        const state=k.sim.snapshot(id),saved=window.frozen;
        if(state.seconds!==saved.seconds||state.seed!==saved.seed||state.values.length!==saved.values.length||
          !state.values.every((x,n)=>Object.is(x,saved.values[n])))throw Error('Simulation changed during '+stage);
        const sample={stage,id,actual:v.scale,dpr:devicePixelRatio,zoom:l.view.zoom,visible:i.visible,
          viewport:[v.offsetLeft,v.offsetTop,v.width,v.height],view:[b.x,b.y,b.width,b.height]};
        const left=Math.max(v.offsetLeft,r.left),top=Math.max(v.offsetTop,r.top);
        const right=Math.min(v.offsetLeft+v.width,r.right),bottom=Math.min(v.offsetTop+v.height,r.bottom);
        if(stage==='culled'){
          if(right>left&&bottom>top||i.visible||!l.sleeping||l.drawable.length||l.activeItems.length||b.width)
            throw Error('Offscreen work retained '+JSON.stringify(sample));
          return sample;
        }
        if(!i.visible||l.sleeping||i.w!==r.width||i.h!==r.height||!g||k.stats().mapErrors||
          (i.turf&&!l.renderer.turf?.bytes))throw Error('Missing material '+JSON.stringify(sample));
        const w=g.drawingBufferWidth,h=g.drawingBufferHeight;
        // The outer edges round outwards to the device grid. The CSS
        // bounding box itself can have subpixel layout rounding.
        if(c.width!==w||c.height!==h||Math.abs(l.scale-s)>.0001||
          Math.abs(w-b.width*s)>.65||Math.abs(h-b.height*s)>.65||
          Math.max(...[left-b.left,top-b.top,b.right-right,b.bottom-bottom].map(d=>Math.abs(d*s)))>1.4||
          w>v.width*s+2||h>v.height*s+2)throw Error('Bad raster '+JSON.stringify({...sample,w,h,s}));
        const pixels=new Uint8Array(w*h*4);
        g.readPixels(0,0,w,h,g.RGBA,g.UNSIGNED_BYTE,pixels);
        if(g.isContextLost()||g.getError())throw Error('Failed readback');
        let total=0,energy=0;
        for(let y=Math.floor(h*.2);y<h*.8;y+=3)for(let x=Math.floor(w*.2);x<w*.8;x+=3){
          const j=4*(x+y*w);
          if(pixels[j+3]!==255)throw Error('Hole at '+x+', '+y);
          for(let a=j;a<j+3;a++){energy+=(pixels[a]-pixels[a+4])**2;total++;}
        }
        sample.framebuffer=[w,h];sample.rms=Math.sqrt(energy/total);
        if(stage==='initial')window.baseline=pixels;
        if(stage==='reset'&&(window.baseline.length!==pixels.length||!pixels.every((x,n)=>x===window.baseline[n])))
          throw Error('Zoom reset changed pixels for '+id);
        if(stage==='center')window.centerImage={pixels,w,h,x:b.left,y:b.top};
        if(stage==='pan'){
          const old=window.centerImage,dx=Math.round((b.left-old.x)*s),dy=old.h-h-Math.round((b.top-old.y)*s);
          let error=0,shift=0,count=0;
          for(let y=20;y<h-20;y+=3)for(let x=20;x<w-20;x+=3){
            if(x+dx<20||x+dx>=old.w-44||y+dy<20||y+dy>=old.h-20)continue;
            for(let a=0;a<3;a++){
              const j=4*((y+dy)*old.w+x+dx)+a,p=pixels[4*(y*w+x)+a];
              error+=Math.abs(p-old.pixels[j]);shift+=Math.abs(p-old.pixels[j+4*24]);count++;
            }
          }
          sample.overlap={dx,dy,count,mae:error/count,shifted:shift/count};
          window.centerImage=null;
        }
        return sample;
      },{id,stage});
      report.views.push({requested,...data});
      assert.equal(data.dpr,expectedDpr);
      if(requested===1)near(data.actual,1,.0001);
      else if(requested===2)near(data.actual,2,.0001);
      else assert(data.actual>2&&data.actual<=requested);
      if(data.visible)assert(data.rms>0,JSON.stringify(data));
      if(data.overlap){
        const {count,dx,dy,mae,shifted}=data.overlap;
        assert(count>100000&&Math.abs(dx)>50&&Math.abs(dy)>50&&mae<shifted*.2,JSON.stringify(data));
      }
      return data;
    };
    await check('initial');
    if(cdp){
      await scale(2);
      await check('edge',2);
      await scale(8);
      await pan(cx,cy);
      const frame=await check('center',8);
      await page.screenshot({path:join(out,id+'-dpr'+dpr+'-pinch.png')});
      await pan(cx+frame.viewport[2]*.18,cy-frame.viewport[3]*.15);
      await check('pan',8);
      await pan(frame.viewport[2]/2,frame.viewport[3]/2);
      await check('culled',8);
      await pan(cx,cy);
    }
    await page.evaluate(()=>kintsura.magnify('plate',64));
    await settle();
    const macro=await check('loupe',cdp?8:1);
    assert.equal(macro.zoom,64);
    await page.screenshot({path:join(out,id+'-dpr'+dpr+'-loupe.png')});
    await page.evaluate(()=>kintsura.magnify('plate',1));
    if(cdp)await scale(1);
    await settle();
    await check('reset');
    if(cdp){await scale(8);await pan(cx,cy);}
    await touch(1,.46,.52);
    await page.evaluate(()=>kintsura.magnify('plate',64));
    await settle();
    await touch(64,.57,.45);
    await page.evaluate(()=>kintsura.magnify('plate',1));
    if(cdp)await scale(1);
    if(cdp&&id==='water'){
      report.pinch=await pinch(cx,cy,2);
      near(report.pinch.actual,2,.05);
      await touch(1,.46,.52);
      report.reverse=await pinch(300,200,.48);
      near(report.reverse.actual,1,.0001);
      await touch(1,.46,.52);
      // CDP silently changes a DPR-only override. Include a resize so
      // Chromium issues a media-query change as well as a layout event.
      await page.evaluate(id=>{window.frozen=kintsura.sim.snapshot(id)},id);
      for(const deviceScaleFactor of [3-dpr,dpr]){
        const width=viewport.width+(deviceScaleFactor===dpr?0:1);
        await cdp.send('Emulation.setDeviceMetricsOverride',{...viewport,width,mobile:true,deviceScaleFactor});
        await settle();
        await check('display',1,deviceScaleFactor);
      }
    }
    console.log(engine,dpr,id,macro.actual,macro.framebuffer);
  }
  // Exercise browser limits without allocating a huge square image.
  // The accepted framebuffer can be smaller than the canvas in one axis.
  if(dpr===2)report.strips=await page.evaluate(()=>{
    const k=kintsura,i=k.item('water'),l=i.layer,g=l.renderer.context;
    return [[20480,256],[256,20480]].map(([width,height])=>{
      const s=Math.max(width/i.w,height/i.h)/.9,w=width/s,h=height/s;
      const item={...i,x:(w-i.w)/2,y:(h-i.h)/2};
      l.renderer.draw([item],w,h,s,k.preferences.policy,true,false,null,false,l);
      const W=g.drawingBufferWidth,H=g.drawingBufferHeight,view=g.getParameter(g.VIEWPORT);
      const bytes=new Uint8Array(W*H*4);
      g.readPixels(0,0,W,H,g.RGBA,g.UNSIGNED_BYTE,bytes);
      if(g.getError()||g.isContextLost()||W<=0||H<=0||view[2]!==W||view[3]!==H||
        width!==l.canvas.width||height!==l.canvas.height)throw Error('Invalid strip viewport');
      for(let n=3;n<bytes.length;n+=4)if(bytes[n]!==255)throw Error('Partial strip');
      return {requested:[width,height],actual:[W,H]};
    });
  });
  await page.close();
  assert.deepEqual(errors,[]);
  await writeFile(join(out,'density-'+dpr+'.json'),JSON.stringify(report,null,2)+'\n');
}
try {
  await mkdir(out,{recursive:true});
  for(const dpr of engine==='webkit'?[2]:[1,2])await trial(dpr);
} finally {await browser.close()}
