// The browser consumes the Sylor-generated solver and preintegrated optical
// response. This file contains the scene, camera, input and reconstruction.
import {Field} from './flow.mjs';
import {finishRenderer} from './finish.mjs';
const {min,max,exp,sin,cos,sqrt,hypot,floor,abs}=Math;
const clamp=(x,a=0,b=1)=>min(b,max(a,x)),ease=x=>(x=clamp(x),x*x*(3-2*x));

function readFinish(bytes){
 if(bytes.length!==270408||bytes[270406]!==90||bytes[270407]!==1)throw Error('Incompatible material');
 const param=i=>(bytes[i]+bytes[i+1]*256)/1000;
 const table=new Float32Array(270336);
 for(let i=0;i<table.length;i++)table[i]=(bytes[i]/127.5)**2;
 const offset=Float32Array.from(bytes.subarray(270336,270400),v=>v/127.5);
 return {bytes,table,offset,motion:{viscosity:param(270400),tension:param(270402),yield_stress:param(270404)}};
}
function fetchFinish(name,cache,signal){
 if(!cache.has(name))cache.set(name,fetch(new URL('./assets/'+name+'.kint',import.meta.url).href,{signal}).then(r=>{
  if(!r.ok)throw Error(name);return r.arrayBuffer()
 }).then(b=>readFinish(new Uint8Array(b))).catch(err=>{cache.delete(name);throw err}));
 return cache.get(name)
}
function createPool(){
 const W=192,H=110,field=new Field(W,H);
 let rope=null,stir=null,serial=0,slow=0,accum=0;
 function seed(){
  field.depth.fill(0);
  for(let j=0,i=0;j<H;j++)for(let x=0;x<W;x++,i++){
   const v=j+.13*x,p=.054*x-.068*j;
   field.depth[i]=2.55+.65*sin(p)+.48*sin(.13*v+sin(p))+.28*cos(.23*x-.07*j+1.4*sin(.11*j))
  }
  // A continuous folded ribbon. No "rest" image or age-dependent removal.
  for(let i=0;i<1050;i++){
   const t=i*.018,r=92-4.56*t+3.6*cos(3*t+.5)+1.9*sin(2*t);
   const x=93+r*cos(t+.82)+5*sin(1.8*t),y=55+.79*r*sin(t+.82)+.22*(x-90)+2.1*sin(2.6*t);
   field.add(x,y,9.2+1.2*sin(1.65*t),.51*r)
  }
  serial=slow=accum=0;rope=stir=null
 }
 function begin(x,y,duration=Infinity){
  rope={x,y,u:x,v:y,tx:x,ty:y,t:0,stop:duration,angle:.9+serial++*1.95,width:0};
  slow=0;
 }
 function release(cancel=false){
  if(stir){
   if(!cancel&&!stir.moved)begin(stir.x,stir.y,.66);
   stir=null
  }else if(rope)rope.stop=min(rope.stop,max(.22,rope.t));
 }
 function move(x,y){
  if(!stir){if(rope){rope.tx=x;rope.ty=y}return}
  const dx=x-stir.x,dy=y-stir.y,dist=hypot(dx,dy);
  if(dist<(stir.moved?.08:.52))return;
  const n=max(1,Math.ceil(dist/2.8));
  for(let i=0;i<n;i++)field.push(stir.x+i*dx/n,stir.y+i*dy/n,dx*.82/n,dy*.82/n,12);
  stir={x,y,moved:true};slow=0
 }
 function step(dt,style){
  if(rope){
   const p=rope;
   p.t+=dt;
   const k=1-exp(-dt*5.2);
   p.u+=(p.tx-p.u)*k;p.v+=(p.ty-p.v)*k;
   const stretch=hypot(p.u-p.tx,p.v-p.ty);
   const flow=ease(p.t/.16)*(1-ease((p.t-p.stop)/.48));
   const t=p.t;
   p.angle+=dt*(2.45+.25*sin(t*2.5));
   const rad=(9+6*sin(1.61*t-.96)+3*t/(t+1))*ease(t/.6)/(1+stretch*.26);
   const x=clamp(p.u+rad*cos(p.angle),0,W-1),y=clamp(p.v+.72*rad*sin(p.angle)+2*sin(3.2*t),0,H-1);
   p.width=3.55*sqrt(flow)/sqrt(1+.12*stretch);
   const n=max(1,Math.ceil(hypot(x-p.x,y-p.y)/1.5));
   for(let i=1;i<=n;i++)field.add(p.x+(x-p.x)*i/n,p.y+(y-p.y)*i/n,2.8+p.width*1.2,dt*flow*705/n);
   p.x=x;p.y=y;
   if(t>p.stop+.49)rope=null;
   slow=0
  }
  field.step(style,dt * .18); // Slow-motion macro view, in simulation seconds.
  slow+=dt
 }
 function advance(seconds,style){
  accum+=min(.25,seconds);
  while(accum+1e-10>=1/60){step(1/60,style);accum-=1/60}
 }
 seed();
 return {field,seed,advance,begin,release,
  drop(){begin(99+8*sin(serial*2),55+5*cos(serial*1.6),3.5)},
  move,
  stir(x,y){stir={x,y,moved:false};slow=0},
  get active(){return !!(rope||stir)},get rope(){return rope},get idle(){return slow},
  resume(){slow=0}}
}
// B-spline reconstruction avoids cell-sized facets under moving highlights.
// Separate horizontal and vertical passes keep the 4x4 kernel inexpensive.
function weights(origin,span,n,limit){
 const out=new Float32Array(n*5);
 for(let i=0,k=0;i<n;i++,k+=5){
  const x=clamp(origin+(i+.5)*span/n,1,limit-2.001),t=x-floor(x),u=1-t;
  out[k]=floor(x)-1;out[k+1]=u*u*u/6;out[k+2]=(4+t*t*(3*t-6))/6;
  out[k+3]=(4+u*u*(3*u-6))/6;out[k+4]=t*t*t/6
 }
 return out
}
function rebuild(pool,camera,z,tmp){
 const {w,h,wx,wy}=camera,{depth,w:W,h:H}=pool.field;
 for(let j=0,k=0;j<H;j++)for(let x=0,t=0;x<w;x++,k++,t+=5){
  const i=j*W+wx[t];
  tmp[k]=depth[i]*wx[t+1]+depth[i+1]*wx[t+2]+depth[i+2]*wx[t+3]+depth[i+3]*wx[t+4];
 }
 for(let y=0,j=0,k=0;y<h;y++,j+=5){
  const a=wy[j+1],b=wy[j+2],c=wy[j+3],d=wy[j+4];
  for(let x=0,i=wy[j]*w;x<w;x++,i++,k++)z[k]=tmp[i]*a+tmp[i+w]*b+tmp[i+w*2]*c+tmp[i+w*3]*d
 }
}
function setup(w,h,gpu=false){
 const scale=max(w/184,h/100),x0=96-w*.5/scale,y0=55-h*.5/scale;
 if(gpu)return {w,h,x0,y0,scale};
 const wx=weights(x0,w/scale,w,192),wy=weights(y0,h/scale,h,110);
 const pixel=new Float32Array(w*h),z=new Float32Array(w*h),tmp=new Float32Array(w*110);
 let seed=84;
 const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
 for(let y=0,k=0;y<h;y++)for(let x=0;x<w;x++,k++){
  const u=x/w,v=y/h,r=(u-.24)**2+.47*(v-.28)**2;
  pixel[k]=.29+.87*exp(-r*6)+.89*exp(-((u+.5*v-1.14)**2)*55)+.09*sin(u*17+v*10)+.055*rand();
 }
 return {w,h,x0,y0,scale,wx,wy,pixel,z,tmp}
}
const channel=new Uint8ClampedArray(32769);
for(let i=0;i<channel.length;i++){const v=i/4096;channel[i]=255*sqrt(v/(.82+.71*v))}
function bilerp(t,a,s,d,u,v){
 return (t[a]+(t[a+s]-t[a])*u)*(1-v)+(t[a+d]+(t[a+d+s]-t[a+d])*u)*v
}
function draw(pool,cam,finish,rgba){
 const {w,h,x0,y0,scale,pixel,z,tmp}=cam,{table:t,offset}=finish;
 rebuild(pool,cam,z,tmp);
 const rope=pool.rope,d=scale*.5,strand=rope&&rope.width>.03;
 const px=strand?(rope.x-x0)*scale:0,py=strand?(rope.y-y0)*scale:0;
 const off=roundStep(3.2),long=roundStep(8.8);
 function roundStep(cells){return max(1,Math.round(scale*cells))}
 for(let y=0,k=0;y<h;y++){
  const down=y===h-1?0:w,up=y===0?0:w;
  const tY=strand?(py-y)/scale:0,blend=strand?ease((tY+rope.width)/max(rope.width*2.6,.1)):0;
  const stem=strand?px+(rope.tx-rope.x)*scale*(1-exp(-max(0,tY)*.07))+scale*.45*sin(.1*tY+rope.t*1.6):0;
  const radius=strand?scale*rope.width*(.86+.46*max(0,tY)/70+.51*exp(-max(0,tY)*.43)):1;
  const row1=max(0,y-off)*w,row2=max(0,y-long)*w;
  for(let x=0;x<w;x++,k++){
   let depth=z[k],a=(z[k-(x>0?1:0)]-z[k+(x===w-1?0:1)])*d,b=(z[k-up]-z[k+down])*d;
   const shadow1=max(0,z[row1+max(0,x-off)]-depth-.72);
   const shadow2=max(0,z[row2+max(0,x-long)]-depth-2.23);
   let shadow=1/(1+.28*shadow1+.13*shadow2);
   let strandMix=0;
   if(blend){
    const side=(x-stem)/radius;
    if(abs(side)<1.06){
     const thick=sqrt(max(.001,1-side*side));
     const g=blend*clamp((1-abs(side))*radius+.5);
     strandMix=g;
     a+=g*(side/thick+.11*sin(.127*tY+1.2)-a);
     b+=g*(.093-.42*exp(-.18*max(0,tY))-.22*side-b);
     depth+=g*(2*radius*thick/scale-depth+.68);
     shadow+=g*(1-shadow)
    }else if(side>1&&side<4)shadow*=1-.49*blend*(1-ease((side-1)/3))
   }
   const inv=1/sqrt(1+a*a+b*b);
   const nx=a*inv,ny=b*inv;
   const sx=clamp((nx+1)*127.5,0,254.999),sy=clamp((ny+1)*127.5,0,254.999);
   const si=((sy|0)*256+(sx|0))*3,su=sx-(sx|0),sv=sy-(sy|0);
   const ux=min(190.9999,depth*11.9375),uy=min(62.9999,inv*63);
   const ui=196608+((uy|0)*192+(ux|0))*6,fu=ux-(ux|0),fv=uy-(uy|0);
   const lens=offset[uy|0]*scale*depth/sqrt(max(.0001,1-inv*inv));
   const q=(clamp(y-ny*lens+.5,0,h-1)|0)*w+(clamp(x-nx*lens+.5,0,w-1)|0);
   const bg=pixel[q]*(1+.34*strandMix);
   const key=shadow*(.91+.09*pixel[k]);
   const diffuse=clamp(.94-.34*nx-.44*ny,.46,1.56)*shadow;
   for(let c=0;c<3;c++){
    const gloss=bilerp(t,si+c,3,768,su,sv);
    const base=bilerp(t,ui+c,6,1152,fu,fv);
    const trans=bilerp(t,ui+c+3,6,1152,fu,fv);
    const light=gloss*key+base*diffuse+trans*bg*shadow;
    rgba[k*4+c]=channel[min(32768,light*4096+.5)|0]
   }
   rgba[k*4+3]=255
  }
 }
}
function startSyrup(canvas,signal){
 const cache=new Map();
 let gpu;
 try{gpu=finishRenderer(canvas,signal,wake)}catch(err){
  console.warn('WebGL unavailable',err);
  const fallback=canvas.cloneNode();canvas.replaceWith(fallback);canvas=fallback
 }
 const ctx=gpu?null:canvas.getContext('2d',{alpha:false}),pool=createPool();
 let cam,frame,current,mode='molasses',motion,raf=0,last,pointer=null,visible=true,first=true;
 const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
 const status=document.createElement('span');status.className='loading';status.textContent='Loading materials…';canvas.after(status);
 function wake(){if(!raf&&visible&&!signal.aborted&&current&&cam)raf=requestAnimationFrame(tick)}
 function tick(now){
  raf=0;if(signal.aborted||!visible)return;
  const dt=last===undefined?0:(now-last)*.001;last=now;
  pool.advance(dt,motion);
  if(gpu)gpu(pool,current);else{draw(pool,cam,current,frame.data);ctx.putImageData(frame,0,0)}
  if(current&&mode===current.name)status.remove();
  if(pool.rope||pool.idle<5)wake();else last=undefined
 }
 async function material(name){
  mode=name;
  try{
   const next=await fetchFinish(name,cache,signal);
   if(mode!==name||signal.aborted)return;
   current=next;current.name=name;motion={...next.motion};
   if(first&&!reduced)pool.drop();
   first=false;pool.resume();wake();
   return motion.viscosity
  }catch(err){if(!signal.aborted&&name===mode){status.textContent='Material unavailable. Reopen to retry.';canvas.after(status)}}
 }
 function resize(){
  const box=canvas.getBoundingClientRect(),ratio=min(1.7,devicePixelRatio||1,sqrt((gpu?2500000:245000)/max(1,box.width*box.height)));
  const w=canvas.width=max(2,Math.round(box.width*ratio)),h=canvas.height=max(2,Math.round(box.height*ratio));
  if(!cam||w!==cam.w||h!==cam.h){cam=setup(w,h,!!gpu);if(ctx)frame=ctx.createImageData(w,h)}
  wake()
 }
 function point(e){
  const b=canvas.getBoundingClientRect();
  return [cam.x0+(e.clientX-b.left)*cam.w/(b.width*cam.scale),cam.y0+(e.clientY-b.top)*cam.h/(b.height*cam.scale)]
 }
 canvas.addEventListener('pointerdown',e=>{
  if(pointer!==null||e.button!==0||!current)return;
  canvas.setPointerCapture(e.pointerId);pointer=e.pointerId;
  const [x,y]=point(e);pool.stir(x,y);wake()
 },{signal});
 canvas.addEventListener('pointermove',e=>{if(e.pointerId===pointer){pool.move(...point(e));wake()}},{signal});
 for(const key of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(key,e=>{
  if(e.pointerId===pointer){if(key==='pointerup')pool.move(...point(e));
   pool.release(key!=='pointerup');pointer=null;wake()}
 },{signal});
 const observer=new ResizeObserver(resize);observer.observe(canvas);
 const watch=typeof IntersectionObserver==='function'?new IntersectionObserver(([e])=>{
  visible=e.isIntersecting;last=undefined;
  if(visible)wake();else{cancelAnimationFrame(raf);raf=0}
 }):null;
 watch?.observe(canvas);
 signal.addEventListener('abort',()=>{cancelAnimationFrame(raf);observer.disconnect();watch?.disconnect();cache.clear();status.remove()},{once:true});
 resize();
 return {material,reset(){pointer=null;pool.seed();last=undefined;wake()},drop(){pool.drop();wake()},
   viscosity(v){if(motion){motion.viscosity=v;pool.resume();wake()}}}
}
export {startSyrup,readFinish,createPool,setup,draw};
