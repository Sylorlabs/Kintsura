import {frames} from './frames.mjs';
// The lens table contains local ray offsets, coverage and light, never the
// backdrop itself. Moving a lens only resamples the pixels below its footprint.
export function startGlass(canvas,signal){
  const {next:requestAnimationFrame, stop:cancelAnimationFrame}=frames(canvas,signal);
  const ctx=canvas.getContext('2d',{alpha:false}),src=document.createElement('canvas'),face=src.getContext('2d',{willReadFrequently:true});
  const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),sq=x=>x*x;
  const art=new Image(),motion=!matchMedia('(prefers-reduced-motion: reduce)').matches;
  let source=art,mode='Clear',layer='Letters',gain=1.5,W,H,K,planes=[],focus=0,active=null,frame=0,stamp=0,ink,frost,output,words=true;
  const fit=(c,img)=>{const s=Math.max(W/img.width,H/img.height);c.drawImage(img,(W-img.width*s)/2,(H-img.height*s)/2,img.width*s,img.height*s)};
  function backdrop(){
    if(!source.width||!W)return;
    face.fillStyle='#19181d';face.fillRect(0,0,W,H);
    if(layer==='Lines'){
      face.fillStyle='#ece5d2';face.fillRect(0,0,W,H);face.fillStyle='#272228';
      for(let i=0;i<W;i+=Math.ceil(K*.033))face.fillRect(i,0,Math.ceil(K*.013),H);
      face.fillStyle='#ff4c17';face.beginPath();face.arc(W*.53,H*.5,K*.29,0,Math.PI*2);face.fill()
    }else fit(face,source);
    if(layer==='Letters'){
      face.save();
      let fs=Math.floor(Math.min(W*.247,H*.62));
      face.font='bold '+fs+'px Arial, sans-serif';
      if('letterSpacing' in face)face.letterSpacing=(-fs*.069)+'px';
      face.textAlign='center';face.fillStyle='#fff9ee';face.shadowColor='#44111133';face.shadowBlur=14;
      face.fillText('Kintsura',W*.49,H*.5+fs*.274,W*.82);face.restore()
    }
    ink=face.getImageData(0,0,W,H).data;
    if(mode==='Sea glass'){
      const blur=document.createElement('canvas');blur.width=W;blur.height=H;
      const b=blur.getContext('2d');b.filter='blur('+Math.max(4,K*.012)+'px)';b.drawImage(src,0,0);
      if(!b.filter){b.clearRect(0,0,W,H);b.drawImage(src,0,0,W/12,H/12);b.drawImage(blur,0,0,W/12,H/12,0,0,W,H)}
      frost=b.getImageData(0,0,W,H).data
    }
    paint()
  }
  function table(scale,shape){
    const r=Math.round(K*scale),water=mode==='Sea glass',prism=mode==='Prism';
    const w=2*r+4,N=w*w,D=new Float32Array(N*6),rim=Math.max(1.3,K/360);
    const eta=1/gain;
    for(let j=0,t=0;j<w;j++)for(let i=0;i<w;i++,t+=6){
      const x=(i+.5-w*.5)/r,y=(j+.5-w*.5)/r;
      const angle=Math.atan2(y,x),a=shape?.031:0,l=Math.sqrt(x*x+y*y)+1e-8;
      const phase=angle*3+.35,rho=.949+a*Math.sin(phase)+.4*a*Math.cos(2*angle);
      const grad=(a*3*Math.cos(phase)-.8*a*Math.sin(2*angle))/rho;
      const depth=(rho-l)*r/Math.sqrt(1+grad*grad);
      if(depth<-.8)continue;
      const mask=clamp(.5+depth/1.35),d=Math.max(depth,mask*.5),u=clamp(d/(r*.39)),q=1-u;
      const bx=x/l,by=y/l;
      const fac=1/Math.sqrt(1+grad*grad);
      const nx=(bx+grad*by)*fac,ny=(by-grad*bx)*fac;
      const slope=.85*q/Math.sqrt(Math.max(.001,1-q*q))+.51*l,cos=1/Math.sqrt(1+slope*slope),sin=slope*cos;
      const bend=Math.sqrt(1-eta*eta*sin*sin)-eta*cos,travel=sin*bend/(eta+bend*cos);
      const thickness=r*(.56+.13*(1-l*l));
      const shift=travel*thickness,rx=nx*2*sin*cos,ry=ny*2*sin*cos;
      const edge=Math.exp(-d/(r*.045)),facing=nx*-.56-ny*.83;
      const flip=clamp(-facing),key=clamp(facing),fres=.04+.96*Math.pow(1-cos,5);
      const shine=(.25+1.2*key**5+1.05*flip**4)*Math.exp(-d/rim);
      const stripe=Math.exp(-sq((ry-.19*rx+.89)*19))*clamp(.8-rx)*clamp((cos-.32)*9);
      const long=Math.exp(-sq((rx+.95-.13*ry)*37))*clamp(.44-ry);
      const lower=Math.exp(-sq((ry-.92+.23*rx)*28))*.67;
      const sky=clamp((-ry+.08)*1.3)*clamp((cos-.25)*10);
      const sheen=(stripe+long+lower)*(1+fres*4)+sky*.145+shine*1.42+fres*.45;
      const caustic=Math.exp(-sq((d-3*rim)/(rim*1.5)))*flip*flip;
      D[t]=mask;D[t+1]=nx*shift;D[t+2]=ny*shift;
      D[t+3]=(.99-.41*edge-.145*q*q)*(1-fres*.58);
      D[t+4]=sheen*225+caustic*145;
      D[t+5]=(prism?.14:.014)*(1+.75*edge)
    }
    return {w,r,D,buf:ctx.createImageData(w,w)}
  }
  function lenses(){
    const slim=W/H<1.45;
    const xy=slim?[[.61,.51,.274],[.176,.26,.078],[.84,.817,.055]]:[[.603,.5,.339],[.195,.29,.104],[.81,.73,.067]];
    planes=xy.map(([x,y,r],i)=>{let prev=planes[i];return {x:prev?.x??x,y:prev?.y??y,dx:0,dy:0,...table(r,i===0)}});
  }
  function sample(buf,x,y,c,width,height){
    x=clamp(x,0,width-1.001);y=clamp(y,0,height-1.001);
    const a=x|0,b=y|0,at=(b*width+a)*4+c,m=x-a,n=y-b;
    return (buf[at]*(1-m)+buf[at+4]*m)*(1-n)+(buf[at+4*width]*(1-m)+buf[at+4*width+4]*m)*n
  }
  // All displacement rays bend inward. Only the smaller upper lenses need
  // a local copy of the composite, captured before drawing their own shadow.
  const fog=document.createElement('canvas'),mist=fog.getContext('2d',{willReadFrequently:true});
  function lowerPixels(x,y,w,sea){
    if(!sea)return ctx.getImageData(x,y,w,w).data;
    const blur=Math.max(4,K*.012),pad=Math.ceil(3*blur),size=w+2*pad;
    if(fog.width!==size)fog.width=fog.height=size;
    mist.clearRect(0,0,size,size);
    mist.filter='blur('+blur+'px)';
    mist.drawImage(canvas,x-pad,y-pad,size,size,0,0,size,size);
    return mist.getImageData(pad,pad,w,w).data
  }
  function paint(){
    if(!ink||ink.length!==W*H*4||signal.aborted)return;
    ctx.drawImage(src,0,0);
    for(const [index,p] of planes.entries()){
      const {r,w,D,buf}=p,ox=Math.round(p.x*W-w*.5),oy=Math.round(p.y*H-w*.5);
      const U=buf.data,sea=mode==='Sea glass';
      const overlap=planes.some((q,i)=>i<index&&Math.hypot((q.x-p.x)*W,(q.y-p.y)*H)<r+1.45*q.r+(sea?K*.04:0));
      const base=overlap?lowerPixels(ox,oy,w,sea):sea?frost:ink;
      const width=overlap?w:W,height=overlap?w:H;
      if(!base)continue;
      ctx.save();ctx.shadowBlur=r*.16;ctx.shadowOffsetX=r*.034;ctx.shadowOffsetY=r*.081;ctx.shadowColor='#110311a8';
      ctx.fillStyle='rgba(30,10,10,.83)';ctx.beginPath();ctx.arc(p.x*W,p.y*H,r*.92,0,Math.PI*2);ctx.fill();ctx.restore();
      const previous=ctx.getImageData(ox,oy,w,w).data;U.set(previous);
      for(let j=0,t=0,i=0;j<w;j++)for(let k=0;k<w;k++,t+=6,i+=4){
        const a=D[t];if(!a)continue;
        const x=overlap?k:ox+k,y=overlap?j:oy+j,dx=D[t+1],dy=D[t+2],trans=D[t+3],spec=D[t+4],s=D[t+5];
        const rr=sample(base,x-dx*(1-s),y-dy*(1-s),0,width,height);
        const gg=sample(base,x-dx,y-dy,1,width,height);
        const bb=sample(base,x-dx*(1+s),y-dy*(1+s),2,width,height);
        U[i]+=(Math.min(255,(sea?rr*.48+31:rr)*trans+spec)-U[i])*a;
        U[i+1]+=(Math.min(255,(sea?gg*.71+91:gg)*trans+spec)-U[i+1])*a;
        U[i+2]+=(Math.min(255,(sea?bb*.72+80:bb)*trans+spec*1.025)-U[i+2])*a;
      }
      ctx.putImageData(buf,ox,oy)
    }
  }
  function resize(){
    if(signal.aborted)return;
    const box=canvas.getBoundingClientRect(),d=Math.min(2,devicePixelRatio||1,1920/box.width);
    W=canvas.width=src.width=Math.max(4,Math.round(box.width*d));H=canvas.height=src.height=Math.max(4,Math.round(box.height*d));
    K=Math.min(W,H);lenses();backdrop()
  }
  function tick(time){
    frame=0;if(signal.aborted)return;
    const dt=clamp((time-stamp)*.001,.001,.04);stamp=time;
    let again=false;
    if(!active&&motion)for(const p of planes){
      p.x+=p.dx*dt;p.y+=p.dy*dt;
      const u=clamp(p.x,p.r/W,1-p.r/W),v=clamp(p.y,p.r/H,1-p.r/H);
      if(u!==p.x)p.dx*=-.39;if(v!==p.y)p.dy*=-.39;p.x=u;p.y=v;
      p.dx*=Math.exp(-dt*8);p.dy*=Math.exp(-dt*8);
      if(Math.abs(p.dx)+Math.abs(p.dy)>.005)again=true
    }
    paint();if(again)wake()
  }
  function wake(){if(!frame)frame=requestAnimationFrame(tick)}
  function point(e){const b=canvas.getBoundingClientRect();return [(e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height]}
  canvas.addEventListener('pointerdown',e=>{
    if(active||!planes.length||e.button!==0)return;
    canvas.setPointerCapture(e.pointerId);let [x,y]=point(e);focus=0;
    let inside=false;
    planes.forEach((p,i)=>{if(Math.hypot((x-p.x)*W,(y-p.y)*H)<p.r){focus=i;inside=true}});
    const p=planes[focus];p.dx=p.dy=0;
    active={id:e.pointerId,x:inside?x-p.x:0,y:inside?y-p.y:0,t:e.timeStamp};
    if(!inside){p.x=clamp(x,p.r/W,1-p.r/W);p.y=clamp(y,p.r/H,1-p.r/H);wake()}
  },{signal});
  canvas.addEventListener('pointermove',e=>{
    if(active?.id!==e.pointerId)return;
    const p=planes[focus],[x,y]=point(e),dt=Math.max(12,e.timeStamp-active.t);
    const a=clamp(x-active.x,p.r/W,1-p.r/W),b=clamp(y-active.y,p.r/H,1-p.r/H);
    p.dx=clamp((a-p.x)*550/dt,-.8,.8);p.dy=clamp((b-p.y)*550/dt,-1,1);
    p.x=a;p.y=b;active.t=e.timeStamp;wake()
  },{signal});
  const release=e=>{if(active?.id===e.pointerId){if(e.timeStamp-active.t>90)planes[focus].dx=planes[focus].dy=0;active=null;wake()}};
  for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,release,{signal});
  canvas.addEventListener('keydown',e=>{
    if(!['ArrowRight','ArrowLeft','ArrowUp','ArrowDown'].includes(e.key))return;
    e.preventDefault();const p=planes[focus];
    p.x=clamp(p.x+(e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0)*.04,p.r/W,1-p.r/W);
    p.y=clamp(p.y+(e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0)*.04,p.r/H,1-p.r/H);
    wake()
  },{signal});
  const ro=new ResizeObserver(resize);ro.observe(canvas);art.onload=()=>{if(source===art)backdrop()};art.src=new URL('./assets/folds.png',import.meta.url).href;
  signal.addEventListener('abort',()=>{ro.disconnect();cancelAnimationFrame(frame);art.onload=null;if(source!==art)source.close()},{once:true});
  return {ready:art.decode?.(),setMode(v){mode=v;gain=v==='Prism'?1.85:v==='Sea glass'?1.42:1.5;lenses();backdrop()},
    setLayer(v){layer=v;backdrop()},
    custom(img){if(source!==art)source.close();source=img;layer='Photo';backdrop()},
    reset(){planes=[];if(source!==art)source.close();source=art;mode='Clear';gain=1.5;layer='Letters';resize()}}
}
