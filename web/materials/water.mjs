import {frames} from './frames.mjs';
export function startWater(canvas, signal) {
  const {next:requestAnimationFrame, stop:cancelAnimationFrame}=frames(canvas,signal);
  const ctx = canvas.getContext('2d', {alpha:false});
  if (!ctx || signal?.aborted) return {drop(){},reset(){},viscosity(){}};
  let pool, medium=22, previousSize='';
  function resize(){
    const w=canvas.clientWidth||768,h=canvas.clientHeight||Math.round(w*9/16);
    const mobile=w<650;
    // Keep the wave solver independent of screen density. Spend the additional
    // pixels on the grout and refraction where stair steps are most visible.
    const density=Math.min(2,Math.max(1.05,window.devicePixelRatio||1));
    const scale=Math.min(density,Math.sqrt((mobile?350000:870000)/(w*h)));
    const S=3,W=Math.max(8,Math.round(w*scale/S)),H=Math.max(8,Math.round(h*scale/S));
    const size=W+'x'+H;
    if(previousSize===size||signal?.aborted)return;
    previousSize=size;
    pool?.stop();
    pool=createPool(W,H,S,mobile);
  }
  resize();
  const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(resize):null;
  observer?.observe(canvas);
  canvas.style.touchAction='none';
  for(const name of ['pointerdown','pointermove'])canvas.addEventListener(name,e=>pool.touch(e),{signal});
  for(const name of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(name,()=>pool.release(),{signal});
  signal?.addEventListener('abort',()=>{observer?.disconnect();pool.stop()},{once:true});
  return {drop:()=>pool.drop(),reset:()=>pool.reset(),viscosity:v=>pool.viscosity(v)};

  function createPool(W,H,S,mobile){
    const N=W*H,width=W*S,height=H*S;
    canvas.width=width; canvas.height=height;
    const span=Math.sqrt(N*16/9);
    const image=ctx.createImageData(width,height), pix=image.data;
    pix.fill(255);
    const field=()=>new Float32Array(N);
    let a=field(), b=field(), t=0, frame=0, elapsed=0, last=0, remain=0;
    const dx=field(),dy=field(),surface=field(),flux=field(),noise=field();
    const nodes=new Float32Array(5*N),line=new Float32Array(5*(W+1));
    const motion=window.matchMedia?.('(prefers-reduced-motion: reduce)');
    let seed=52739;
    function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
    // A periodic background swell mixed with a drifting copy.
    for(let k=0;k<48;k++){
      const angle=random()*6.2832, freq=(5+random()*21)*W/span;
      const u=Math.round(freq*Math.cos(angle))*6.283185/W;
      const v=Math.round(freq*Math.sin(angle)*H/W)*6.283185/H;
      const phase=random()*6.28, amp=20*(W/384)**2/(freq*freq);
      const sn=new Float32Array(W), cs=new Float32Array(W);
      for(let x=0;x<W;x++){sn[x]=amp*Math.sin(x*u+phase);cs[x]=amp*Math.cos(x*u+phase)}
      for(let y=0,i=0;y<H;y++){
        const sy=Math.sin(y*v),cy=Math.cos(y*v);
        for(let x=0;x<W;x++,i++) noise[i]+=sn[x]*cy+cs[x]*sy;
      }
    }
    // A margin lets refracted rays see beyond the viewport without stretching
    // the first/last texel. Smooth both sides of each recessed joint.
    const pad=64,stride=width+2*pad;
    const floor=new Uint8Array(stride*(height+2*pad));
    const tileColors=Array.from({length:1024},()=>random()*20);
    const tilePitch=span*S/17, aa=.85/tilePitch;
    function smooth(t){t=Math.min(1,Math.max(0,t));return t*t*(3-2*t)}
    for(let y=-pad,i=0;y<height+pad;y++)for(let x=-pad;x<width+pad;x++,i++){
      const X=(x-width*.5)/tilePitch, Y=(y-height*.5)/tilePitch, p=1+Y*.32/17;
      const u=(X+.095*Y)/p+10.13,v=(Y*1.09-.095*X)/p+6.3;
      const r=Math.min(Math.abs(u-Math.round(u)),Math.abs(v-Math.round(v)));
      const grout=1-smooth(.5+(r-.014)/(2*aa));
      const rim=1-smooth(.5+(r-.033)/(3*aa));
      const color=tileColors[(Math.floor(u)&31)+32*(Math.floor(v)&31)];
      floor[i]=194+(color+13*rim)*(1-grout)-34*grout+random()*3;
    }
    function step(){
      const damp=.997-medium*.00051;
      for(let i=W+1;i<N-W-1;i++){
        const lap=a[i-1]+a[i+1]+a[i-W]+a[i+W]-4*a[i];
        const old=b[i];
        b[i]=a[i]+damp*(a[i]-old)+.422*lap;
      }

      for(let i=W;i<N-W;i+=W){ b[i]=b[i+1];b[i+W-1]=b[i+W-2] }
      b.copyWithin(0,W,2*W); b.copyWithin(N-W,N-2*W,N-W);
      const swap=a;a=b;b=swap;
    }
    function draw(){
      const fade=remain>0?Math.min(1,remain/145):1;
      const tx=t*4.4, ty=t*2.9, fx=tx%1, fy=ty%1;
      const X=tx%W|0,Y=ty%H|0;
      for(let y=0,i=0;y<H;y++){
        const j=((y+Y)%H)*W,k=((y+Y+1)%H)*W;
        for(let x=0;x<W;x++,i++){
          const l=(x+X)%W,m=(l+1)%W;
          surface[i]=a[i]*fade+noise[i]*.54+.52*((noise[j+l]*(1-fx)+noise[j+m]*fx)*(1-fy)+(noise[k+l]*(1-fx)+noise[k+m]*fx)*fy);
        }
      }
      flux.fill(0);
      // Refract sunlight and distribute each ray's energy over four floor samples.
      for(let y=1,i=W;y<H-1;y++)for(let x=0;x<W;x++,i++){
        let u=(surface[i+1]-surface[i-1])*.5,v=(surface[i+W]-surface[i-W])*.5;
        if(!x || x===W-1)u=0;
        dx[i]=u;dy[i]=v;
        const px=x+u*39,py=y+v*39;
        if(px<0||py<0||px>=W-1||py>=H-1)continue;
        const j=(px|0)+(py|0)*W,r=px-(px|0),s=py-(py|0);
        flux[j]+=(1-r)*(1-s);flux[j+1]+=r*(1-s);flux[j+W]+=(1-r)*s;flux[j+W+1]+=r*s;
      }
      // Finite sun disc. Filter ray density before refraction to suppress
      // isolated bright pixels on the rapidly moving circular wavefronts.
      for(let i=0;i<N;i++)surface[i]=.25*(flux[i?i-1:0]+2*flux[i]+flux[i<N-1?i+1:i]);
      for(let i=W;i<N-W;i++)flux[i]=.25*(surface[i-W]+2*surface[i]+surface[i+W]);
      // Shade the simulation nodes once. Interpolate light and displacement
      // separately so that grout remains crisp at full display resolution.
      for(let y=0,j=0;y<H;y++)for(let x=0;x<W;x++,j++){
        const u=dx[j],v=dy[j],X=x/W,Y=y/H;
        const rx=Math.min(W-1.001,Math.max(0,x+u*17)),ry=Math.min(H-1.001,Math.max(0,y+v*17));
        const z=(rx|0)+(ry|0)*W,r=rx-(rx|0),s=ry-(ry|0);
        const rays=(flux[z]*(1-r)+flux[z+1]*r)*(1-s)+(flux[z+W]*(1-r)+flux[z+W+1]*r)*s;
        const sun=Math.max(0,1-.84*X-.49*Y+.12*u);
        const light=(.83+.125*rays)/204;
        const lx=X-.21+u*1.9,ly=Y-.12+v*2.4;
        const spot=1/(1+28*lx*lx+10*ly*ly);
        const glint=145/(1+5000*(lx*lx+ly*ly))+spot*spot*48;
        const shine=glint+Math.max(0,rays-1.5)*(8+18*sun);
        const k=j*5;
        nodes[k]=Math.max(0,Math.min(2*pad-2,pad+u*17*S));
        nodes[k+1]=Math.max(0,Math.min(2*pad-2,pad+v*17*S));
        nodes[k+2]=(3+sun*sun*40)*light+shine/204;
        nodes[k+3]=(33+197*sun)*light+shine/204;
        nodes[k+4]=(101+128*sun)*light+shine/204;
      }
      for(let y=0,i=0;y<height;y++){
        const row=Math.min(H-2,(y/S)|0), f=Math.min(1,y/S-row);
        for(let j=0,k=row*W*5;j<W*5;j++,k++)line[j]=nodes[k]+f*(nodes[k+W*5]-nodes[k]);
        line.copyWithin(W*5,W*5-5,W*5);
        for(let x=0,j=0;x<width;j+=5){
          let tx=x+line[j],ty=y+line[j+1],red=line[j+2],green=line[j+3],blue=line[j+4];
          const du=1+(line[j+5]-line[j])/S,dv=(line[j+6]-line[j+1])/S;
          const dr=(line[j+7]-red)/S,dg=(line[j+8]-green)/S,db=(line[j+9]-blue)/S;
          for(let end=x+S;x<end;x++,i+=4){
            const k=(tx|0)+(ty|0)*stride,h=tx-(tx|0),g=ty-(ty|0);
            const tile=(floor[k]*(1-h)+floor[k+1]*h)*(1-g)+(floor[k+stride]*(1-h)+floor[k+stride+1]*h)*g;
            pix[i]=red*tile;pix[i+1]=green*tile;pix[i+2]=blue*tile;
            tx+=du;ty+=dv;red+=dr;green+=dg;blue+=db;
          }
        }
      }
      ctx.putImageData(image,0,0);
    }
    function pulse(x,y,strength){
      for(let j=Math.max(1,y-12);j<=Math.min(H-2,y+12);j++)for(let i=Math.max(1,x-12);i<=Math.min(W-2,x+12);i++){
        const d=((i-x)**2+(j-y)**2)/19;
        b[j*W+i]+=strength*(1-d*.65)*Math.exp(-d);
      }
    }
    function animate(now){
      frame=0;
      if(signal?.aborted)return;
      if(motion?.matches){last=0;return}
      elapsed+=last?Math.min(55,now-last):16; last=now;
      if(elapsed>=1000/(mobile?30:50)){
        let count=Math.floor(elapsed*.12);
        elapsed-=count/.12;
        while(count-->0){step();t+=1/120;remain--}
        if(remain<=0){a.fill(0);b.fill(0)}
        draw();
      }
      if(remain>0)frame=requestAnimationFrame(animate);else last=0;
    }
    function wake(){
      if(signal?.aborted)return;
      remain=760-medium*5;
      if(motion?.matches){for(let i=0;i<32;i++)step();draw();return}
      if(!frame)frame=requestAnimationFrame(animate);
    }
    function reset(){
      cancelAnimationFrame(frame);frame=last=elapsed=remain=t=0;
      a.fill(0);b.fill(0);draw();
    }
    function drop(){ pulse(Math.floor(W*(.16+random()*.68)),Math.floor(H*(.17+random()*.66)),2.6);wake() }
    let prev=null;
    function touch(e){
      const box=canvas.getBoundingClientRect();
      const x=Math.round((e.clientX-box.left)/box.width*W),y=Math.round((e.clientY-box.top)/box.height*H);
      if(e.type==='pointerdown'){
        canvas.setPointerCapture?.(e.pointerId);pulse(x,y,2.6);
      }else{
        if(!prev||prev.id!==e.pointerId)return;
        const dist=Math.hypot(x-prev.x,y-prev.y);
        if(dist<2)return;
        const n=Math.min(48,Math.ceil(dist/5));
        for(let i=1;i<=n;i++)pulse(Math.round(prev.x+(x-prev.x)*i/n),Math.round(prev.y+(y-prev.y)*i/n),.48);
      }
      prev={x,y,id:e.pointerId}; wake();
    }
    pulse(Math.round(W*.39),Math.round(H*.44),3.5);for(let i=0;i<span*.126;i++)step();
    pulse(Math.round(W*.64),Math.round(H*.61),2.6);for(let i=0;i<span*.09;i++)step();
    draw();if(!motion?.matches)wake();
    return {drop,reset,touch,release(){prev=null},stop(){cancelAnimationFrame(frame)},viscosity(v){medium=Math.min(100,Math.max(0,Number(v)||0));if(frame)remain=Math.min(remain,760-medium*5)}};
  }
};
