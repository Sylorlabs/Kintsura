// Pass a standalone tests/fixtures/motion page produced by kintsura-site.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const engine=process.env.WEBKIT?'webkit':'chromium';
const browser=await pw[engine].launch({executablePath:process.env.BROWSER_PATH||undefined});
try {
  const page=await browser.newPage({viewport:{width:960,height:200},deviceScaleFactor:2});
  await page.goto(pathToFileURL(process.argv[2]).href);
  await page.waitForFunction(()=>window.kintsura?.stats().visible===3 && !kintsura.layers[0].invalid);
  const result=await page.evaluate(()=>{
    const kit=window.kintsura,layer=kit.layers[0],renderer=layer.renderer,gl=renderer.context;
    kit.pause();
    if(!gl || !kit.sim.batched) throw Error('Requires WebGL 2 and Sylor Wasm');
    const item=layer.items.find(i=>i.id==='water');
    if(item.x!==640 || item.w!==320 || item.h!==160) throw Error('Unexpected geometry');
    kit.reset('water');
    const draw=reference=>{
      renderer.draw(layer.items,layer.w,layer.h,2,{reference,density:1},true,false);
      const rgba=new Uint8Array(640*320*4);
      gl.readPixels(1280,0,640,320,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
      if(gl.getError()!==gl.NO_ERROR || gl.isContextLost()) throw Error('Readback failed');
      return rgba;
    };
    const rest=draw(false),r=item.record;
    // Average the displayed change in two narrow strips on both sides
    // beyond the initial pressure footprint of radius 35 layout pixels.
    const residual=(pixels,offset)=>{
      let total=0;
      for (const sign of [-1,1]) for(let y=140;y<180;y++) for(let x=-6;x<6;x++){
        const i=4*(y*640+320+sign*offset*2+x);
        for(let c=0;c<3;c++) total+=Math.abs(pixels[i+c]-rest[i+c]);
      }
      return total/(2*40*12*3);
    };
    const peaks=[{t:0,d:0},{t:0,d:0}];
    const stroke={u:.5,v:.5,u0:.5,v0:.5,aspect:2,pressure:1,tool:0};
    let late=0;
    for(let t=1;t<=120;t++) {
      kit.sim.step(r,1/60,t<=4?stroke:null,0);
      const now=draw(false);
      if(t%8===0) {
        const packed=draw(true);
        if(packed.some((v,i)=>v!==now[i])) throw Error('State packing changed the image at tick '+t);
      }
      for(const [j,x] of [50,90].entries()){
        const d=residual(now,x);
        if(d>peaks[j].d)peaks[j]={d,t};
        if(t===120)late=Math.max(late,d);
      }
    }
    return {peaks,late};
  });
  console.log(engine,result);
  const [near,far]=result.peaks;
  assert(near.d>2 && far.d>1 && far.t>near.t+4 && far.t<50,'No outgoing ripple');
  assert(result.late<.5,'Water still moving after two calm seconds');
} finally {await browser.close()}
