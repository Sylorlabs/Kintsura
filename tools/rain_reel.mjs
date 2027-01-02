// Record actual Rainfall frames. The browser supplies WebGL and the
// stage titles. The Sylor kernel alone advances water on each pane.
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const dest=resolve(process.argv[3]||'out/rain-reel');
await mkdir(dest,{recursive:true});
const stills=process.env.STILLS==='1';
const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH||undefined});
let ff;
try {
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(resolve(process.argv[2]||'out/Rainfall.html')).href);
  await page.waitForFunction(()=>window.kintsura?.rainfall('glass')?.tick>4&&!kintsura.stats().pendingMaps);
  if(!stills) ff=spawn('ffmpeg',['-loglevel','error','-y','-f','image2pipe','-framerate','60',
    '-vcodec','mjpeg','-i','-','-an','-vcodec','libx264','-threads','3','-preset','medium',
    '-crf','14','-pix_fmt','yuv420p','-movflags','+faststart',join(dest,'Rainfall.mp4')],
    {stdio:['pipe','inherit','inherit']});
  const done=ff&&once(ff,'close');
  await page.exposeFunction('recordFrame',async (data,repeats,still) => {
    const bytes=Buffer.from(data.split(',')[1],'base64');
    if(still)await writeFile(join(dest,still+'.jpg'),bytes);
    if(ff)for(let j=0;j<repeats;j++)if(!ff.stdin.write(bytes))await once(ff.stdin,'drain');
  });
  const info=await page.evaluate(async stills=>{
    const k=kintsura,sim=k.sim,renderer=k.item('glass').layer.renderer,g=renderer.context;
    k.pause();await new Promise(requestAnimationFrame);
    if(!g||!sim.batched||k.stats().software)throw Error('Need the live Sylor and WebGL renderer');
    const c=document.createElement('canvas');c.width=1920;c.height=1080;
    const ctx=c.getContext('2d',{alpha:false});
    const text=(s,x,y,font,color='#fbf8ef',align='left')=>{
      ctx.font=font;ctx.textAlign=align;ctx.fillStyle=color;ctx.fillText(s,x,y);
    };
    const gold='#ffc17d',muted='#b8c3c7';
    function bg() {
      ctx.fillStyle='#101416';ctx.fillRect(0,0,1920,1080);
    }
    const item=(r,w,h)=>({id:r.id,record:r,x:0,y:0,w,h,visible:true,slot:0});
    const draw=(r,w,h,x,y,view=null)=>{
      renderer.draw([item(r,w,h)],w,h,2,{density:1,reference:true},true,false,null,false,{view});
      if(g.isContextLost()||g.getError()||renderer.canvas.width!==w*2||renderer.canvas.height!==h*2)
        throw Error('Unexpected render state');
      ctx.drawImage(renderer.canvas,x,y);
    };
    let frames=0;
    const capture=async(repeats=1,still='')=>{
      frames+=repeats;
      if(!stills||still)await window.recordFrame(c.toDataURL('image/jpeg',.975),repeats,still);
    };
    const glass=sim.get('glass');
    sim.reset('glass'); sim.rainStep(glass,0);
    await renderer.maps.prepare([item(glass,960,540)]);
    // Actual wide view, no pointer input.
    for(let i=1;i<=195;i++) {
      sim.rainStep(glass,1/60);
      const still=i===127?'shower':'';
      if(!stills||still) {
        bg();draw(glass,960,540,0,0);
        const fade=ctx.createLinearGradient(0,745,0,1080);
        fade.addColorStop(0,'#070c1100');fade.addColorStop(1,'#06090cdb');
        ctx.fillStyle=fade;ctx.fillRect(0,745,1920,335);
        text('Rainfall',66,1000,'93px Georgia');
        text('Kintsura    /    Wet glass',1844,986,'30px Helvetica','#f3f5f5','right');
      }
      await capture(1,still);
    }
    const shower=k.rainfall('glass');
    // Find a pair that really grew into contact between two impacts.
    let event;
    for(let t=196;t<=7200;t++) {
      const m=glass.beads,joins=m[39];
      sim.rainStep(glass,1/60);
      if(m[39]>joins && m[35]===m[27] && m[34]+1===m[29] &&
          m[36]>70 && m[36]<530 && m[37]>38 && m[37]<290 && m[38]>355) {
        event={tick:m[34],id:m[35],x:m[36],y:m[37]};break;
      }
    }
    if (!event)throw Error('No merging pair found');
    const anchor={zoom:6.6,x:event.x/600-.5/6.6,y:event.y/360-.32/6.6};
    sim.reset('glass');sim.rainStep(glass,0);
    for(let n=1;n<event.tick-55;n++)sim.rainStep(glass,1/60);
    for(let f=-55;f<=55;f++) {
      sim.rainStep(glass,1/60);
      const still=({[-4]:'approach',1:'bridge',7:'joined',24:'sliding',34:'wake'})[f];
      if(!stills||still) {
        bg();draw(glass,960,576,0,-36,anchor);
        const fade=ctx.createLinearGradient(0,0,0,137);
        fade.addColorStop(0,'#050808b6');fade.addColorStop(1,'#05080800');
        ctx.fillStyle=fade;ctx.fillRect(0,0,1920,137);
        text('In the shower',56,69,'39px Georgia');
        text('6.6× close-up     /     ¼ speed',1862,67,'26px Helvetica','#f2f3ec','right');
      }
      await capture(4,still||'');
    }
    // Follow a falling head through a row of held drops. The fixed view
    // shows the entire path. The second view follows the surviving ID.
    const cascade=document.querySelectorAll('button[data-command=droplets]')[1];
    if(!cascade) throw Error('Build the current Rainfall study first');
    cascade.click();
    const pickups=[];
    for(let t=0;t<=114;t++) {
      if(t)sim.rainStep(glass,1/60);
      const m=glass.beads;
      let head=64;
      while(head<64+m[1]*16 && m[head+12]!==1)head+=16;
      if(head>=64+m[1]*16)throw Error('Lost the moving drop at '+t);
      if(m[9]>pickups.length) {
        pickups.push({tick:t,radius:m[head+2],x:m[head],y:m[head+1],volume:m[head+3]});
      }
      const still=({0:'five',22:'before',24:'join1',29:'pull',45:'pass',46:'join2',
        51:'stretch',60:'join3',67:'neck',75:'join4',81:'runner',101:'trail'})[t];
      if(!stills||still) {
        bg();
        text('Cascade',64,99,'76px Georgia');
        text('One drop gathers four more',522,99,'35px Helvetica',muted);
        text('¼ speed',1850,96,'29px Helvetica',gold,'right');
        const zoom=1.79,near=5.55;
        draw(glass,280,391,63,147,{zoom,x:.5-.5/zoom,y:84/360});
        const y=Math.max(0,Math.min(1-1/near,m[head+1]/360-.52/near));
        draw(glass,594,391,665,147,{zoom:near,x:.5-.5/near,y});
        text('Full path',64,1015,'36px Georgia');
        text('Merges    '+pickups.length+' / 4',666,1015,'35px Helvetica',gold);
        text('Radius    '+(m[head+2]/10).toFixed(2)+'×',1853,1015,'35px Helvetica','#f3f5f5','right');
      }
      await capture(t===0?45:4,still||'');
    }
    if(pickups.length!==4 || pickups[3].radius<12.6 || glass.beads[13]!==5)
      throw Error('The runner did not collect exactly four neighbours');
    // Use the author-provided controls to place the exact same water
    // on two independently stepped panes, then raise only the flat pane.
    const isolated=document.querySelector('button[data-command=droplets]');
    isolated.click();
    const second=sim.add('flat',{...glass.recipe,slope:0});
    const drops=Array.from(isolated.querySelectorAll('[data-bead]'),({dataset:d})=>
      ({x:+d.x,y:+d.y,radius:+d.radius,grip:+d.grip,affinity:+d.affinity}));
    sim.placeDrops(second.id,drops);
    sim.select(new Set([glass,second]));
    const panels=[second,glass],stage={},zoom=6.6;
    const view={zoom,x:.5-.5/zoom,y:.4875-.31/zoom};
    for(let t=0;t<262;t++) {
      if(t===191)sim.configure(second.id,{slope:1});
      if(t)for(const r of panels)sim.rainStep(r,1/60);
      const stamp=({14:'pair',109:'contact',112:'union',129:'comparison',171:'held',213:'tilted'})[t];
      if(stamp)stage[stamp]=panels.map(r=>sim.rainfall(r.id));
      if(!stills||stamp) {
        bg();
        text('Two drops',66,110,'76px Georgia');
        text('Same water, different tilt',635,103,'34px Helvetica',muted);
        text('½ speed',1853,104,'30px Helvetica',gold,'right');
        for(const [j,r] of panels.entries()) {
          const x=68+914*j;
          // Pan the camera once the released drop passes the middle.
          // Read its identity after compaction. Never move the drop.
          let center=-1;
          for(let i=64;i<64+r.beads[1]*16;i+=16) {
            if(r.beads[i+12]===1){center=r.beads[i+1];break}
          }
          const y=center<0?1-1/zoom:Math.min(1-1/zoom,Math.max(view.y,center/360-.59/zoom));
          draw(r,435,367,x,161,{...view,y});
          const state=sim.rainfall(r.id);
          const status=center>370||center<0?'Drained':state.moving?'Sliding':state.merged?'Joined':'Collecting moisture';
          text(j===1?'Upright glass':t<191?'Flat glass':'Raised upright',x,974,'47px Georgia');
          text(status,x+867,970,'32px Helvetica',gold,'right');
        }
        ctx.fillStyle='#364044';ctx.fillRect(68,1024,1784,3);
        ctx.fillStyle=gold;ctx.fillRect(68,1024,1784*(t+1)/262,3);
      }
      await capture(2,stamp||'');
    }
    if(stage.held[0].released!==0 || stage.held[1].released!==1 || stage.tilted[0].moving!==1)
      throw Error('The tilt comparison did not reproduce');
    return {event,frameRate:60,frames,shower,pickups,stage};
  },stills);
  if(ff) {ff.stdin.end();if((await done)[0]!==0)throw Error('Encoder exited early')}
  if(errors.length)throw Error(errors.join('\n'));
  await writeFile(join(dest,'recording.json'),JSON.stringify(info,null,2)+'\n');
  console.log('Frames',info.frames,'Natural release',info.event);
}finally{
  if(ff&&!ff.stdin.writableEnded)ff.stdin.end();
  await browser.close();
}
