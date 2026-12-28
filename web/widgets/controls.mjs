import { frame } from './frame.mjs';

const style=`
#zkdrive{display:grid;place-items:center;position:relative;container-type:inline-size}
.rack{width:100%;position:relative}.rack canvas{width:100%;height:auto}
.rack .power,.rack .dial{position:absolute;padding:0;border:0;appearance:none;background:transparent;touch-action:none;margin:0;user-select:none;cursor:grab}
.rack .power{width:50.67%;height:54.3%;left:6.17%;top:22.85%;border-radius:999px}
.rack .dial{width:29%;height:62%;left:63.58%;top:19%;border-radius:50%;opacity:0}
.rack:has(.dial:focus-visible){outline:2px solid white}
.tag{position:absolute;bottom:4%;transform:translateX(-50%);color:#d7d6dc;white-space:nowrap;pointer-events:none;font-size:clamp(13px,2.5cqw,17px)}
.powerLabel{left:31.5%}.driveLabel{left:78.1%}.tag span{color:#ffab74;margin-left:5px}
#zkdrive .test{display:flex;align-items:center;justify-content:space-between;width:92%;gap:10px}
.do{background:#35353a}.msg{font:14px ui-monospace,monospace;color:#ccc}
.timeline{display:flex;width:92%;gap:4px;margin-top:12px}.timeline i{height:3px;flex:1;background:#414147}.timeline .ok{background:#ff834a}
.instruments{display:grid;grid-template-columns:1fr 1fr;gap:20px}
#zkdrive,#synth{background:#1c1d21;border-radius:20px;box-shadow:inset 0 1px 1px #ffffff13;overflow:hidden}
#zkdrive{width:100%;padding:8px 0 20px;align-content:center}
#zkdrive .msg{font-size:clamp(.7rem,2.65cqw,.92rem)}
#synth{display:flex;flex-direction:column;justify-content:center;gap:24px;padding:clamp(18px,2.6cqw,38px);background:linear-gradient(135deg,#292a30,#18191d)}
#scope{width:100%;border:4px solid #111216;border-radius:11px;background:radial-gradient(ellipse at center,#392317 0,#17130f 95%);box-shadow:0 1px 1px #ffffff3b,inset 0 6px 15px #070502}
.effects,#dials,#sliders{display:flex;justify-content:space-between;gap:clamp(15px,2cqw,32px)}
#sliders{flex:auto;flex-direction:column;justify-content:center;gap:7px}
.effects label{display:flex;flex-direction:column;font-size:.87rem;color:#dad8db;gap:5px;user-select:none}
.effects output{color:#ffab74;font-size:.8rem;font-variant-numeric:tabular-nums}
.effects span{display:flex;justify-content:space-between;gap:5px}
.effects .track{position:relative}
.effects input[type=range]{width:100%;height:100%;position:absolute;inset:0;opacity:0;touch-action:none;margin:0;cursor:grab}
.effects label:has(input:focus-visible) .track{outline:2px solid #ffad74;outline-offset:4px}
.rotary .track{width:clamp(70px,7.2cqw,110px);aspect-ratio:1;order:-1;border-radius:50%;background:conic-gradient(from 225deg,#ff773a var(--arc),#555861 var(--arc) 270deg,transparent 270deg);box-shadow:inset 0 0 0 1px #131317}
.rotary .track:before{content:'';position:absolute;inset:4%;border-radius:50%;background:radial-gradient(circle at 37% 33%,#474953 0%,#212328 60%,#17181a 61%,#09090c 70%);box-shadow:0 6px 9px #0009,inset 0 1px 2px #fff8}
.rotary i{position:absolute;inset:10%;border:1px solid #ffffff36;border-radius:50%;transform:rotate(var(--turn));background:repeating-radial-gradient(#9992 1px,transparent 2px),conic-gradient(#44464b,#aaa,#353840,#17191c,#9b9fa7,#44464b)}
.rotary i:after{content:'';position:absolute;top:2%;left:48%;width:4%;height:32%;border-radius:2px;background:#ffd7ac;box-shadow:0 0 5px 2px #ff5500}
.fader .track{height:34px;display:grid;align-items:center;background:repeating-linear-gradient(to right,#666875 0 1px,transparent 1px 5%) center/100% 16px no-repeat}
.fader .track:before{content:'';height:6px;border-radius:20px;background:linear-gradient(to right,#f98942 var(--val),#070709 var(--val));box-shadow:0 1px #ffffff40,inset 0 2px 3px #000a}
.fader i{position:absolute;left:var(--val);transform:translateX(-50%);width:23px;height:32px;border-radius:4px;background:linear-gradient(90deg,#54565b,#b1b1b9 13%,#434449 39%,#17171c 45%,#ff8f4e 48% 52%,#17171c 55%,#424449 64%,#86878d 92%,#45464b);box-shadow:0 4px 8px #000c,inset 0 1px 2px #fff8}
@container (max-width:950px){.instruments{grid-template-columns:1fr;gap:16px}#dials,.effects{gap:5cqw}.rotary .track{width:clamp(68px,17cqw,115px)}}
@container (max-width:510px){.effects{display:grid;grid-template-columns:1fr 1fr}#dials{align-items:center;gap:10px}.rotary .track{width:63px}.effects label,.effects output{font-size:12px}#synth{gap:15px}.effects span{gap:3px}#dials span{justify-content:center;flex-direction:column;text-align:center}.fader i{width:18px;height:28px}}

#zkdrive,#synth,.rack,#scope{min-width:0}
@container (max-width:330px){
 .effects{grid-template-columns:1fr}
 #dials{justify-content:space-evenly}
 .msg{overflow-wrap:anywhere}
}
`;

function startDrive(root){
const q=s=>root.querySelector(s),cv=q('canvas'),ctx=cv.getContext('2d'),power=q('.power'),drive=q('.dial'),test=q('.do'),log=q('.msg'),dots=Array.from(root.querySelectorAll('.timeline i'));
const assets=[
 new URL('./assets/track-cold.webp',import.meta.url),
 new URL('./assets/track-hot.webp',import.meta.url),
 new URL('./assets/cap-cold.webp',import.meta.url),
 new URL('./assets/cap-hot.webp',import.meta.url)
];
const clip=n=>Math.min(1,Math.max(0,n)),motion=!matchMedia('(prefers-reduced-motion: reduce)').matches;
let imgs=[],on=true,d=.82,pos=1,energy=0,at=0,anim=0,ready=false,running=false,press=null,ignore=false,rate=0;
function draw(){
 if(!ready)return;
 const p=clip(pos),x=226+304*p,amount=p*(.38+.62*d);
 ctx.drawImage(imgs[0],0,0);
 ctx.globalAlpha=amount;ctx.drawImage(imgs[1],0,0);ctx.globalAlpha=1;
 if(energy>.003&&p>0){
   ctx.save();ctx.globalCompositeOperation='lighter';ctx.globalAlpha=energy*p*.46;
   const beam=ctx.createRadialGradient(200+300*(1-energy),318,5,200+300*(1-energy),318,220);
   beam.addColorStop(0,'#ff650d');beam.addColorStop(.4,'#c82c0266');beam.addColorStop(1,'#ae150000');
   ctx.fillStyle=beam;ctx.beginPath();ctx.roundRect(91,144,574,272,136);ctx.fill();
   ctx.globalAlpha=energy*p*.35;ctx.fillStyle='#ff6706';ctx.filter='blur(15px)';ctx.beginPath();ctx.ellipse(824,297,16,53,-.24,0,Math.PI*2);ctx.fill();ctx.restore()
 }
 ctx.save();ctx.shadowColor='#000e';ctx.shadowBlur=21;ctx.shadowOffsetY=12;ctx.fillStyle='#080807';ctx.beginPath();ctx.arc(x,280,122,0,Math.PI*2);ctx.fill();ctx.restore();
 ctx.save();ctx.beginPath();ctx.arc(x,280,122,0,Math.PI*2);ctx.clip();ctx.drawImage(imgs[2],x-124,156);ctx.globalAlpha=p;ctx.drawImage(imgs[3],x-124,156);ctx.restore();
 ctx.save();ctx.translate(937,280);ctx.rotate((d-.5)*Math.PI*1.5);ctx.lineCap='round';
 for (const [r,c] of [[14,'#121217'],[6.6,p>.5?'#ffb24b':'#dddde1']]){
  ctx.beginPath();ctx.strokeStyle=c;ctx.lineWidth=r;ctx.moveTo(0,-84);ctx.lineTo(0,-117);ctx.stroke()
 }
 ctx.restore()
}
function frame(ms){
 anim=0;
 const dt=Math.min(.03,(ms-at)/1000);at=ms;
 if(!press||press.el!==power){
   if(motion){rate+=((+on-pos)*380-34*rate)*dt;pos+=rate*dt}
   if(!motion||Math.abs(+on-pos)+Math.abs(rate)<.003){pos=+on;rate=0}
 }
 energy=motion?energy*Math.exp(-dt*4.4):0;
 if(energy<.003)energy=0;
 draw();
 if(energy>0||((!press||press.el!==power)&&pos!==+on))wake()
}
function wake(){if(!destroyed&&!anim)anim=requestAnimationFrame(frame)}
function reset(){if(!running){log.textContent='synth.power · synth.drive';dots.forEach(v=>v.className='')}}
function update(v){
 on=v;power.setAttribute('aria-checked',String(on));q('.powerLabel span').textContent=on?'On':'Off';energy=on?1:0;reset();wake()
}
function dial(v){
 d=Math.round(clip(v)*100)/100;drive.value=String(Math.round(100*d));q('.driveLabel span').textContent=drive.value+'%';energy=on ? .82 : 0;reset();wake()
}
for(const el of [power,drive]){
 el.onpointerdown=e=>{
  if(running||press||e.button!==0){e.preventDefault();return}
  if(el===drive)e.preventDefault();
  el.setPointerCapture(e.pointerId);press={el,id:e.pointerId,x:e.clientX,y:e.clientY,d,p:pos,moved:false};ignore=false;rate=0
 };
 el.onpointermove=e=>{
  if(!press||press.id!==e.pointerId)return;
  const dx=e.clientX-press.x,dy=e.clientY-press.y;
  if(Math.abs(dx)+Math.abs(dy)>3)press.moved=true;
  if(!press.moved)return;
  if(el===power){pos=clip(press.p+dx/(cv.getBoundingClientRect().width*.2533));draw()}
  else{dial(press.d+(dx-dy)/(e.shiftKey?640:155))}
 };
 el.onpointerup=e=>{
  if(!press||press.id!==e.pointerId)return;
  const moved=press.moved;press=null;
  if(el===power&&moved){ignore=true;update(pos>.5)}
  if(el===drive&&!moved){
   const b=el.getBoundingClientRect(),u=e.clientX-b.left-b.width*.5,v=e.clientY-b.top-b.height*.5;
   if(Math.hypot(u,v)>5)dial(.5+Math.atan2(u,-v)/(Math.PI*1.5))
  }
 };
 el.onpointercancel=el.onlostpointercapture=e=>{if(press?.id===e.pointerId){press=null;wake()}};
}
power.onclick=e=>{if(running&&e.isTrusted)return;if(ignore&&e.detail){ignore=false;return}ignore=false;update(!on)};
drive.onclick=e=>e.preventDefault();
drive.oninput=()=>{if(running){drive.value=String(Math.round(100*d));return}dial(Number(drive.value)/100)};
let destroyed=false,run=0,timer,cancel;
function stop(){
 run++;
 clearTimeout(timer);
 cancel?.();
 cancel=null;
 running=false;
 press=null;
 ignore=false;
 test.disabled=!ready;
 test.textContent='Run test';
 cancelAnimationFrame(anim);
 anim=0;
}

test.onclick=async()=>{
 if(running||press||!ready)return;
 const token=++run;
 const delay=ms=>new Promise((done,reject)=>{
   cancel=reject;
   timer=setTimeout(done,ms);
 });
 reset();running=true;test.disabled=true;test.textContent='Running';
 try{
  const steps=[['power','set',0],['power','assert',0],['drive','set',25],['power','set',1],['drive','drag',50],['drive','assert',75],['power','assert',1]];
  for(let i=0;i<steps.length;i++){
   const [name,op,n]=steps[i],id='synth.'+name,el=root.querySelector('[id="'+id+'"]');
   if(!el||el.disabled||el.hidden)throw Error('Unavailable '+id);
   const read=()=>name==='power'?Number(el.getAttribute('aria-checked')==='true'):Number(el.value);
   log.textContent=op+' '+id+' '+n;
   if(op==='assert'){if(read()!==n)throw Error('Mismatch '+id)}
   else if(name==='power'){if(read()!==n)el.click()}
   else if(op==='set')dial(n/100);
   else {const start=read();for(let j=1;j<=12;j++){dial((start+j*n/12)/100);await delay(25)}}
   await delay(op==='assert'?220:400);dots[i].className='ok'
  }
  log.textContent='7 passed · Power on · Drive 75%'
 }catch(err){if(run===token)log.textContent=err.message}
 finally{if(run===token){cancel=null;test.disabled=false;test.textContent='Run test';running=false}}
};
test.disabled=true;
const images=assets.map(src=>{
 const image=new Image();
 image.src=src.href;
 return image;
});
Promise.all(images.map(image=>image.decode())).then(()=>{
 if(destroyed)return;
 imgs=images;
 ready=true;
 test.disabled=false;
 draw();
}).catch(()=>{
 if(!destroyed)log.textContent='Material layers unavailable';
});
return {
 reset(){stop();update(true);dial(.82);pos=1;energy=rate=0;draw()},
 destroy(){destroyed=true;stop();images.forEach(im=>im.removeAttribute("src"));imgs=[];ready=false}
};
}

export function mountControls(parent){
 return frame(parent,'controls',style,root=>{
 root.setAttribute('aria-label','Interactive controls');
 root.innerHTML=`<div class="bar"><button id="resetControl">Reset controls</button></div>
<div class="instruments">
<div id="zkdrive">
 <div class="rack">
 <canvas width="1200" height="560" aria-label="Lava casts warm light on a chrome dial"></canvas>
 <button class="power" id="synth.power" role="switch" aria-checked="true" aria-label="Power"></button>
 <input id="synth.drive" aria-label="Drive" class="dial" type="range" min="0" max="100" value="82">
 <div class="tag powerLabel">Power <span>On</span></div><div class="tag driveLabel">Drive <span>82%</span></div></div>
 <div class="test"><div class="msg" aria-live="polite">synth.power · synth.drive</div><button class="do">Run test</button></div>
 <div class="timeline"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
</div>
<div id="synth"><canvas id="scope" width="900" height="192" aria-label="Signal shaped by the dials and sliders"></canvas>
<div class="effects"><div id="dials"></div><div id="sliders"></div></div></div>
</div>`;
 const q=s=>root.querySelector(s),drive=startDrive(q('#zkdrive')),canvas=q('#scope'),g=canvas.getContext('2d');
 const controls=[],values=[28,41,49,73],defaults=values.slice();
 const clamp=x=>Math.max(0,Math.min(100,Math.round(x)));
 function paint(){
  const [rate,fold,bias,mix]=values.map(v=>v/100);
  const w=canvas.width,h=canvas.height;
  g.clearRect(0,0,w,h);g.lineWidth=1.4;g.strokeStyle='#ffc59d23';g.beginPath();
  for(let x=0;x<w;x+=45){g.moveTo(x,0);g.lineTo(x,h)}
  for(let y=6;y<h;y+=30){g.moveTo(0,y);g.lineTo(w,y)}g.stroke();
  for(let k=0;k<2;k++){
   g.beginPath();
   for(let i=0;i<=w;i++){
    let t=i/w,p=(1+rate*6)*t*2*Math.PI,base=Math.sin(p);
    let wave=k?base*(1-mix)+mix*Math.sin((1+fold*5)*base+(bias-.5)*4):base;
    g.lineTo(i,h/2-wave*h*.34)
   }
   g.lineWidth=k?3.2:2;g.strokeStyle=k?'#ffb36c':'#987355a8';
   g.shadowColor='#ff5b0d';g.shadowBlur=k?14:0;g.stroke();if(k)g.stroke();g.shadowBlur=0;
  }
 }
 function control(label,i){
  const dial=i<2,node=root.ownerDocument.createElement('label');node.className=dial?'rotary':'fader';
  node.innerHTML='<span>'+label+' <output></output></span><div class="track"><i></i><input type="range" min="0" max="100" id="signal.'+label.toLowerCase()+'" aria-label="'+label+'"></div>';
  q(dial?'#dials':'#sliders').append(node);
  const input=node.querySelector('input'),out=node.querySelector('output');
  function update(n){
   const v=values[i]=clamp(n);input.value=v;out.textContent=v+'%';input.setAttribute('aria-valuetext',v+'%');
   node.style.setProperty('--turn',(2.7*v-135)+'deg');node.style.setProperty('--val',v+'%');
   node.style.setProperty('--arc',v*2.7+'deg');paint()
  }
  let touch;
  function position(e){
   const r=input.getBoundingClientRect();
   update(dial?touch.v+((touch.y-e.clientY)+(e.clientX-touch.x))*(e.shiftKey?.12:.75):100*(e.clientX-r.left)/r.width)
  }
  input.onpointerdown=e=>{
   if(e.button||touch)return;
   e.preventDefault();input.focus({preventScroll:true});input.setPointerCapture(e.pointerId);
   touch={id:e.pointerId,x:e.clientX,y:e.clientY,v:values[i]};if(!dial)position(e)
  };
  input.onpointermove=e=>{if(touch?.id===e.pointerId)position(e)};
  input.onpointerup=e=>{
   if(touch?.id!==e.pointerId)return;
   if(dial&&Math.hypot(e.clientX-touch.x,e.clientY-touch.y)<3){
    const r=input.getBoundingClientRect(),u=e.clientX-r.left-r.width*.5,v=e.clientY-r.top-r.height*.5;
    if(Math.hypot(u,v)>5)update(50+Math.atan2(u,-v)*100/(1.5*Math.PI))
   }touch=null
  };
  input.onpointercancel=e=>{if(touch?.id===e.pointerId){update(touch.v);touch=null}};
  input.onlostpointercapture=()=>touch=null;
  input.oninput=()=>{if(!touch)update(+input.value)};
  input.ondblclick=()=>update(defaults[i]);controls.push(v=>{touch=null;update(v)});update(values[i]);
 }
 ['Rate','Fold','Bias','Mix'].forEach(control);

 function reset(){drive.reset();controls.forEach((f,i)=>f(defaults[i]))}
 q('#resetControl').onclick=reset;
 return {reset,destroy:drive.destroy};
 });
}
