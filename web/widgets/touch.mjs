import { frame } from './frame.mjs';

const style=`
.piece{padding:0;width:100%;border-radius:50%;touch-action:none;cursor:grab}
.piece canvas{width:100%;filter:drop-shadow(0 24px 15px #000a);pointer-events:none}
.piece:hover{background:transparent}

.piece:active{cursor:grabbing}
.bar{gap:8px;margin:8px 0 0;flex-wrap:wrap}
.hold[aria-checked=true]{color:#fff;background:#395179}
`;

export function mountTouch(parent,{material='fur',sticky=true,controls=true}={}){
 if(!['fur','clay'].includes(material))throw new RangeError('Expected fur or clay');
 return frame(parent,'touch',style,root=>{
 const isFur=material==='fur';
 root.innerHTML=`
 <button type="button" class="piece ${material}" aria-label="${isFur?'Comb the fur':'Dent the clay'}"><canvas width="960" height="440"></canvas></button>
 <div class="bar" ${controls?'':'hidden'}>
 <button type="button" class="hold" role="switch" aria-checked="${!!sticky}">Keep marks</button>
 <button type="button" class="restore">Restore</button></div>
 <span class="sr-only" aria-live="polite"></span>`;
 const button=root.querySelector('.piece'),hold=root.querySelector('.hold'),live=root.querySelector('.sr-only');
const W=960,H=440,N=W*H,{sin,cos,exp,sqrt,min,max,abs,floor,pow}=Math;
const clip=(v,a=0,b=1)=>min(b,max(a,v)),mix=(a,b,t)=>a+(b-a)*t,field=n=>new Float32Array(n||N);
let seed=318;
function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const noise=Float32Array.from({length:65536},()=>rand()*2-1);
function n(x,y){
 const a=floor(x),b=floor(y),i=(a+256*b)&65535;
 x-=a;y-=b;
 return mix(mix(noise[i],noise[(i+1)&65535],x),mix(noise[(i+256)&65535],noise[(i+257)&65535],x),y)
}
function surface(b){
 const c=b.querySelector('canvas').getContext('2d'),im=c.createImageData(W,H);
 return [im.data,()=>c.putImageData(im,0,0)]
}
function ramp(colors){
 const a=new Uint8ClampedArray(256*4);
 for(let i=0;i<256;i++){
  const f=i*(colors.length-1)/256,k=floor(f);
  for(let j=0;j<3;j++)a[i*4+j]=mix(colors[k][j],colors[k+1][j],f-k)
 }
 return a
}
function createFur(){
const [fibers,showFur]=surface(button),blue=ramp([[3,10,22],[7,27,57],[15,51,94],[28,80,143],[52,122,197],[83,161,234],[134,198,255],[192,227,255],[249,254,255]]);
const G=121,L=G*56,comb=field(L),tx=field(L),ty=field(L);
function brush(x,y,u,v,r){
 const len=sqrt(u*u+v*v)||1;
 u/=len;v/=len;
 for(let j=max(0,floor((y-r)/8));j<=min(55,(y+r)/8);j++){
  for(let i=max(0,floor((x-r)/8));i<=min(120,(x+r)/8);i++){
   const dx=i*8-x,dy=j*8-y,d=(dx*dx+dy*dy)/(r*r);
   if(d>=1)continue;
   const k=j*G+i,t=(1-d)**2;
   if(t>=comb[k]*.85){
    const m=clip(3*(t-.85*comb[k])+.2);
    tx[k]=mix(tx[k],u,m);ty[k]=mix(ty[k],v,m)
   }
   comb[k]=max(comb[k],t)
  }
 }
}
function sweep(sign){
 let px,py;
 for(let i=-1;i<=1;i+=.02){
  const x=480+sign*108*sin(3.3*i),y=220+134*i;
  if(px)brush(x,y,x-px,y-py,97-30*i*i);
  px=x;py=y
 }
}
const hairs=[],S=13;
for(let h=0;h<41000;h++){
 const x=72+rand()*816,y=66+rand()*308,X=x-480,Y=y-220;
 const dx=X-clip(X,-252,252),d=sqrt(dx*dx+Y*Y);
 if(d>150)continue;
 const a=dx/150,b=Y/150,e=d/150,z=sqrt(1-e*e);
 const loft=n(x/28,y/28),curl=n(x/11,y/11),wisp=n(x/4,y/4);
 const angle=Math.atan2(b*.85+.18+.13*loft,a+.21+.14*sin(X/73)+.14*curl)+.5*loft+.3*curl+.26*wisp+.42*(rand()-.5);
 const len=(39+17*z)*(rand()*.6+.7)*(1+.11*curl);
 const tone=121-b*55-a*21-55*e**5+15*loft+10*curl+10*wisp+(rand()+rand()-1)*72;
 const bend=9*curl+4*loft+7*(rand()-.5);
 hairs.push([x,y,cos(angle)*len,sin(angle)*len,tone,bend,len,e,rand()*.41+.58,rand()*6-3,rand()*12-6,rand()*12-6,rand()])
}
hairs.sort((a,b)=>b[7]-a[7]);
const strands=field(hairs.length*S);for(let i=0;i<hairs.length;i++)strands.set(hairs[i],i*S);hairs.length=0;
function pixel(p,c,t){
 fibers[p]+=(blue[c]-fibers[p])*t;
 fibers[p+1]+=(blue[c+1]-fibers[p+1])*t;
 fibers[p+2]+=(blue[c+2]-fibers[p+2])*t;
 fibers[p+3]+=(255-fibers[p+3])*t
}
function line(x,y,u,v,tone,t){
 const dx=u-x,dy=v-y,c=clip(tone|0,0,255)*4;
 if(abs(dx)>abs(dy)){
  const step=dy/dx;
  if(dx<0){x=u;y=v;u-=dx}
  let i=Math.ceil(x);y+=step*(i-x);
  for(;i<u;i++,y+=step){
   const p=((y|0)*W+i)*4,f=y-(y|0);
   pixel(p,c,(1-f)*t);pixel(p+W*4,c,f*t)
  }
 }else if(dy){
  const step=dx/dy;
  if(dy<0){y=v;x=u;v-=dy}
  let j=Math.ceil(y);x+=step*(j-y);
  for(;j<v;j++,x+=step){
   const p=(j*W+(x|0))*4,f=x-(x|0);
   pixel(p,c,(1-f)*t);pixel(p+4,c,f*t)
  }
 }
}
function at(f,i,a,b){return mix(mix(f[i],f[i+1],a),mix(f[i+G],f[i+G+1],a),b)}
const resting=new Uint8ClampedArray(fibers.length);
let cached=false;
function drawFur(amount){
 fibers.set(resting);
 if(!amount&&cached){showFur();return}
 const s=strands;
 for(let h=0;h<s.length;h+=S){
  const x=s[h],y=s[h+1],i=floor(x/8)+floor(y/8)*G,a=x/8%1,b=y/8%1;
  const d=at(comb,i,a,b)*amount*clip((.99-s[h+7])*5),m=clip(d*1.6),len=s[h+6];
  if(amount && d<.02) continue;
  const vx=mix(s[h+2],len*.9*at(tx,i,a,b)+s[h+10],m),vy=mix(s[h+3],len*.9*at(ty,i,a,b)+s[h+11],m);
  const light=amount*clip((.99-s[h+7])*5)*((at(comb,i+G,a,b)-at(comb,i-G,a,b))*-255+(at(comb,i+1,a,b)-at(comb,i-1,a,b))*-120);
  const tone=s[h+4]+light+27*m,alpha=s[h+8]*(amount?clip((d-.02)*2):1),bend=s[h+5]*(1-.65*m),j=s[h+9]*(1-.8*m);
  const cx=vy*bend/len,cy=-vx*bend/len;
  let px=x,py=y;
  for(let l=1;l<=4;l++){
   const f=l*.25,w=f*(1-f)*4,k=(l===2?-1:l===4?0:1)*j;
   const xx=x+vx*f+cx*w+k,yy=y+vy*f+cy*w+k*.7;
   line(px,py,xx,yy,tone-48+f*77,alpha*(l===4 ? .65:1));
   px=xx;py=yy
  }
 }
 if(!amount){resting.set(fibers);cached=true}
 showFur()
}
drawFur(0);sweep(1);drawFur(1);
return {draw:drawFur,brush,sweep,fields:[comb],wipe(){comb.fill(0);tx.fill(0);ty.fill(0)}};
}
function createClay(){
// Preserve the seed at which clay grain started in the paired renderer.
seed=1483170756;
const [earth,showClay]=surface(button),clayRamp=ramp([[64,24,26],[112,42,27],[158,69,37],[196,97,58],[232,131,85],[252,160,108],[255,185,132],[255,212,164],[255,238,204]]);
const mound=field(),dent=field(),grain=field(),rim=field(),pressure=field();
for(let y=12;y<H-12;y++)for(let x=10;x<W-10;x++){
 const k=y*W+x,u=x-480,v=y-220;
 const a=u-clip(u,-245,245),r=sqrt(a*a+v*v);
 if(r>198)continue;
 const rough=n(x*.019,y*.019)*1.7+.62*n(x*.081,y*.081)+.22*n(x*.25,y*.25)+.16*rand();
 const d=181-r+rough+1.8*sin(x/57+y/99)+1.7*sin(y/27-x/64);
 if(d<-2)continue;
 const g=rand()+rand()-1,p=n(x*.33,y*.33),t=n(x*.18,y*.18);
 const groove=pow(max(0,p-.38),2)*-2.4;
 grain[k]=g*15+p*5+t*3+groove*23;
 earth[4*k+3]=255*clip(d+.5);
 const j=clip(1-d/90),z=sqrt(1-j*j);
 mound[k]=78*z+24*(1-(r/190)**2)-.00006*u*u+rough*.72+.25*t+.14*p+.065*g+groove*.45;
 rim[k]=clip(d/75);
}
const F=324,pattern=field(F*F),bowl=field(F*F),contactPatch=field(F*F);
for(let y=0;y<F;y++)for(let x=0;x<F;x++){
 const i=x+y*F,a=x-F/2,b=y-F/2,u=(a*.947+b*.32)/.87,v=(-a*.32+b*.947);
 const t=(u*u+v*v)/24964;
 if(t>1)continue;
 bowl[i]=(1-t)**2*(1-1.9*t);
 const pad=clip((.68-t)/.48);
 contactPatch[i]=pad*pad*(3-2*pad);
 const X=u+11*sin(v/45)+5*sin(u/27)+1.8*n(x*.04,y*.04);
 const Y=v+17+8*sin(u/47)-.002*u*u;
 const angle=Math.atan2(Y,X);
 const phase=.87*sqrt(X*X+.68*Y*Y)+angle+.23*sin(.19*u)+.05*n(x,y);
 pattern[i]=(.42*sin(phase)+.09*sin(2*phase))*clip((.6-t)*4)*clip((X*X+Y*Y)*.01);
}
// Integrate pressure rather than selecting the deepest stamp. Each increment
// compresses the remaining thickness and pushes up a shallow outer lip.
// A sliding finger smooths the old ridges. Only stationary contact prints new ones.
function stamp(x,y,load,sliding=false){
 if(load<=0)return;
 x=Math.round(x)-F/2;y=Math.round(y)-F/2;
 for(let j=max(0,-y),end=min(F,H-y),right=min(F,W-x);j<end;j++)for(let i=max(0,-x);i<right;i++){
  const k=(y+j)*W+x+i,b=j*F+i;
  if(!rim[k]||!bowl[b])continue;
  const force=load*rim[k],w=bowl[b]*force;
  const ridge=dent[k]-pressure[k];
  // Positive depth points into the clay. Limit upward displacement separately.
  const limit=w>0?82:-10;
  const rate=w>0?1.28:6/(1+.10*max(0,pressure[k]));
  pressure[k]+=(limit-pressure[k])*(1-exp(-rate*abs(w)));
  const imprint=sliding?0:pattern[b]*rim[k];
  dent[k]=pressure[k]+mix(ridge,imprint,1-exp(-3*force*contactPatch[b]))
 }
}
function drawClay(amount){
 for(let i=W;i<N-W;i++){
  const j=i*4;
  if(!earth[j+3])continue;
  const dx=.5*(mound[i+1]-mound[i-1]-amount*(dent[i+1]-dent[i-1])),dy=.5*(mound[i+W]-mound[i-W]-amount*(dent[i+W]-dent[i-W]));
  const nz=1/sqrt(1+dx*dx+dy*dy);
  const spec=clip((.91+dx*.26+dy*.32)*nz),sq=spec*spec,glow=sq*sq*sq;
  const lit=(.72+dx*.43+dy*.6)*nz;
  const tone=50+lit*119+glow*24-(1-rim[i])*24-(i/W-220)*.066-amount*dent[i]*.71+grain[i];
  const c=clip(tone|0,0,255)*4;
  earth[j]=clayRamp[c];earth[j+1]=clayRamp[c+1];earth[j+2]=clayRamp[c+2]
 }
 showClay()
}
stamp(520,215,1);drawClay(1);
return {draw:drawClay,stamp,fields:[dent,pressure],wipe(){dent.fill(0);pressure.fill(0)}};
}
const model=isFur?createFur():createClay();
const {draw,brush,sweep,stamp}=model;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
function instrument(button,isFur){
 let down=null,x=480,y=220,start=0,since=0,opacity=1,dirty=false,frame=0,returning=false,demo=true,alternate=1,strength=1;

 let applied=0,sliding=false;
 function settle(now,final=false){
  const held=max(0,now-start-(sliding?65:0));
  const target=strength*max(final ? .78 : 0,.62+.53*(1-exp(-held/225)));
  stamp(x,y,target-applied);
  applied=max(applied,target)
 }
 function wipe(){
  model.wipe();
  demo=false
 }
 function queue(){if(!frame)frame=requestAnimationFrame(tick)}
 function tick(now){
  frame=0;
  if(!isFur && down!==null && start && now-start<860){
   settle(now);
   dirty=true;queue()
  }
  if(returning){
   const t=clip((now-since)/760);
   opacity=reduced.matches?0:exp(-6*t)*(1+6*t)*(1-t*t);
   if(opacity<.025){returning=false;wipe();opacity=0}
   else queue();
   dirty=true
  }
  if(dirty){draw(opacity);dirty=false}
 }
 function release(){
  if(down!==null)return;
  if(!sticky&&opacity>0){since=performance.now();returning=true;queue()}
 }
 function prepare(){
  if((demo&&isFur)||returning||opacity===0)wipe();
  returning=false;opacity=1;dirty=true;queue()
 }
 function contact(e,initial){
  const rect=button.getBoundingClientRect();
  const px=clip((e.clientX-rect.left)*W/rect.width,0,W),py=clip((e.clientY-rect.top)*H/rect.height,0,H);
  const center=clip(px,235,725),dx=px-center,dy=py-220,scale=min(1,(isFur?107:100)/(Math.hypot(dx,dy)||1));
  const u=center+dx*scale,v=220+dy*scale;
  if(isFur||e.type!=='pointerup')strength=e.pointerType==="pen" ? .6+.65*e.pressure:1;
  if(initial){x=u;y=v}
  const sx=u-x,sy=v-y,d=Math.hypot(sx,sy);
  if(!initial&&d<1)return;
  const count=max(1,Math.ceil(d/(isFur?7:10)));
  for(let i=1;i<=count;i++){
   const a=x+sx*i/count,b=y+sy*i/count;
   if(isFur)brush(a,b,initial?1:sx,initial?-.45:sy,100*strength);
   else if(initial){applied=.62*strength;stamp(a,b,applied)}
   else stamp(a,b,strength*d/(count*145),true)
  }
  x=u;y=v;
  if(!isFur){
   sliding=!initial;
   if(sliding)applied=.62*strength;
  }
  if(initial||d>3||!isFur)start=performance.now();
  dirty=true;queue()
 }
 button.addEventListener('pointerdown',e=>{
  if(down!==null||e.button!==0)return;
  button.setPointerCapture(e.pointerId);down=e.pointerId;
  prepare();contact(e,true)
 });
 button.addEventListener('pointermove',e=>{if(down===e.pointerId)contact(e,false)});
 for(const type of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(type,e=>{
  if(down!==e.pointerId)return;
  if(type==='pointerup'){
   contact(e,false);
   if(!isFur)settle(performance.now(),true);
   live.textContent=isFur?'Fur brushed':'Clay pressed';
   dirty=true;queue()
  }
  down=null;release()
 });
 button.addEventListener('click',e=>{
  if(e.detail!==0||down!==null)return;
  prepare();alternate*=-1;
  if(isFur){sweep(alternate)}
  else stamp(480+alternate*172,220,1);
  live.textContent=isFur?'Fur brushed':'Clay pressed';
  release()
 });
 return {
  destroy(){cancelAnimationFrame(frame);frame=0;down=null},
  reset(){this.destroy();wipe();returning=false;opacity=0;dirty=false;alternate=1;draw(0)},
  toggle(){
   if(!sticky)release();
   else if(returning){
    returning=false;
    for(const f of model.fields)for(let i=0;i<f.length;i++)f[i]*=opacity;
    opacity=1;dirty=true;queue()
   }
  }
 }
}

const view=instrument(button,isFur);
hold.onclick=()=>{
 sticky=!sticky;
 hold.setAttribute('aria-checked',String(sticky));
 view.toggle();
 live.textContent=sticky?'Marks stay until restored':'Marks spring back after release';
};
root.querySelector('.restore').onclick=()=>{
 view.reset();
 live.textContent='Surface restored';
};
return view;
});
}
