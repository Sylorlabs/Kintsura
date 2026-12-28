import {frames} from './frames.mjs';
// Windblown dunes and rooted turf.
export function startTerrain(canvas, signal) {
  const {next:requestAnimationFrame, stop:cancelAnimationFrame}=frames(canvas,signal);
  const {sin,cos,sqrt,exp,min,max,abs,floor,imul}=Math;
  const sat=x=>max(0,min(1,x));
  const now=()=>performance.now()/1000;
  function smooth(a,b,x) {
    const s=sat((x-a)/(b-a));
    return s*s*(3-2*s);
  }
  function hash(x,y) {
    let h = (imul(x,374761393)+imul(y,668265263))|0;
    h = imul(h^(h>>13),1274126177);
    return ((h^(h>>16)) & 16777215)/16777216;
  }
  function noise(x,y) {
    const a=floor(x),b=floor(y),u=smooth(0,1,x-a),v=smooth(0,1,y-b);
    return (1-v)*(hash(a,b)*(1-u)+hash(a+1,b)*u)+v*(hash(a,b+1)*(1-u)+hash(a+1,b+1)*u)-.5;
  }
  canvas.style.touchAction='none';
  const ctx=canvas.getContext('2d',{alpha:false});
  let W,H,N,frame,pixels,scene,drag,raf=0,kind;
  const grid=()=>new Float32Array(N);
  function wake() {
    if(!raf && !signal.aborted) raf=requestAnimationFrame(draw);
  }
  function draw() {
    raf=0;
    if(signal.aborted) return;
    if(!scene) init();
    if(scene.draw(now())) wake();
    ctx.putImageData(frame,0,0);
  }
  function init() {
    const {width,height}=canvas.getBoundingClientRect();
    const ratio=height?max(.55,min(4,width/height)):1.78;
    const area=kind==='sand'?(width<600?480000:1120000):(width<600?228000:415000);
    W=canvas.width=Math.round(sqrt(area*ratio));
    H=canvas.height=Math.round(W/ratio);
    N=W*H;
    frame=ctx.createImageData(W,H);pixels=frame.data;
    scene=kind==='sand'?dunes():meadow();
  }
  function material(name) {
    if(!['sand','turf'].includes(name)||signal.aborted) return;
    kind=name;scene=null;drag=null;wake();
  }
  function point(e) {
    const r=canvas.getBoundingClientRect();
    return {x:(e.clientX-r.left)*W/r.width,y:(e.clientY-r.top)*H/r.height,id:e.pointerId};
  }
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0||drag) return;
    if(!scene) init();
    canvas.setPointerCapture(e.pointerId);
    drag=point(e);scene.stroke(drag,drag);wake();
  },{signal});
  canvas.addEventListener('pointermove',e=>{
    if(drag?.id!==e.pointerId) return;
    const p=point(e);scene.stroke(drag,p);drag=p;wake();
  },{signal});
  for(const event of ['pointerup','pointercancel','lostpointercapture'])
    canvas.addEventListener(event,e=>{if(drag?.id===e.pointerId) drag=null;},{signal});
  signal.addEventListener('abort',()=>{cancelAnimationFrame(raf);scene=null;},{once:true});
  material('sand');
  return {material, reset(){drag=null;scene=null;wake()}, trigger(){
    if(signal.aborted) return;
    if(!scene) init();
    scene.trigger();wake();
  }};

  function dunes() {
    const grain=grid(), bed=grid(), relief=grid(), marks=grid(), lip=grid();
    const unit=sqrt(N/820000), radius=27*unit;
    const motes=[];
    let wind=null;
    // Wind ripples share a flow direction, but dunes split and fade with
    // exposure. Sharpen only their upwind crests.
    // The broad dunes need fewer samples than mineral glints and lip detail.
    const cols=Math.ceil(W/4)+1,rows=Math.ceil(H/4)+1;
    const coarse=new Float32Array(cols*rows),rough=new Float32Array(cols*rows);
    for(let y=0,i=0;y<rows*4;y+=4) for(let x=0;x<cols*4;x+=4,i++) {
      const u=x/unit,v=y/unit;
      const flow=.29*u+v+24*sin(u*.009+v*.006)+60*noise(u/245,v/200);
      const phase=flow*.077+1.5*sin(.008*u-.012*v)+.18*sin(.06*u+.02*v);
      const a=sin(phase),b=sin(phase*.69+.002*u);
      const mix=smooth(-.31,.37,noise(u/345+31,v/280));
      const h=(a+.26*a*a)*(1-mix)+(b+.32*b*b)*mix;
      coarse[i]=unit*(7.3*h+24*noise(u/295+72,v/242)+.7*noise(u/15,v/13));
      rough[i]=noise(x/6,y/6)*2.4+noise(x/18,y/18)*3;
    }
    function interp(a,i,x,y) {
      return (a[i]*(1-x)+a[i+1]*x)*(1-y)+(a[i+cols]*(1-x)+a[i+cols+1]*x)*y;
    }
    for(let y=0,i=0;y<H;y++) for(let x=0;x<W;x++,i++) {
      const j=(y>>2)*cols+(x>>2),dx=(x&3)*.25,dy=(y&3)*.25;
      bed[i]=interp(coarse,j,dx,dy);
      lip[i]=interp(rough,j,dx,dy);
      const sand=hash(x,y), crystal=hash(x+57,y+81);
      grain[i]=(sand-.5)*39+(crystal-.5)*26+(hash(x>>1,y>>1)-.5)*18+
        (crystal>.985?51:crystal<.019?-45:0)+
        (hash(x+56,y+80)>.985?-35:0);
    }
    relief.set(bed);
    let left=0,right=W,top=0,bottom=H;
    function stroke(a,b) {
      if(!clean) {shade();clean=pixels.slice()}
      if(wind!==null) {wind=null;left=0;right=W;top=0;bottom=H}
      const vx=b.x-a.x,vy=b.y-a.y,vv=vx*vx+vy*vy||1,r=radius*2.3+6;
      const x0=max(0,floor(min(a.x,b.x)-r)),x1=min(W,Math.ceil(max(a.x,b.x)+r));
      const y0=max(0,floor(min(a.y,b.y)-r)),y1=min(H,Math.ceil(max(a.y,b.y)+r));
      left=min(left,x0);right=max(right,x1);top=min(top,y0);bottom=max(bottom,y1);
      for(let y=y0;y<y1;y++) for(let x=x0;x<x1;x++) {
        const i=y*W+x,u=x-a.x,v=y-a.y,t=sat((u*vx+v*vy)/vv);
        const dx=u-vx*t,dy=v-vy*t;
        const d=sqrt(dx*dx+dy*dy)/radius;
        if(d>2.1) continue;
        const depth=2.1-d;
        if(depth<=marks[i]) continue;
        marks[i]=depth;
        const f=d+(lip[i]+grain[i]*.018)*min(1,d)/radius;
        const rim=(f-1.21)*3.1;
        relief[i]=bed[i]*(1-.55*exp(-d*d*1.8))+
          radius*(-.61*exp(-f*f*1.96)+(.31+.024*lip[i])*exp(-rim*rim))*smooth(2.1,1.7,d);
      }
      if(motes.length<700) {
        const theta=Math.atan2(vy,vx);
        for(let j=0;j<min(85,10+sqrt(vv)*.7);j++) {
          const t=Math.random(),angle=theta+(Math.random()-.5)*3.7;
          const speed=radius*(2+Math.random()*3);
          motes.push({x:a.x+t*vx,y:a.y+t*vy,vx:speed*cos(angle),vy:speed*sin(angle),
            start:now(),life:.19+Math.random()*.21});
        }
      }
    }
    function paint(x,y) {
        const i=y*W+x,j=i*4,h=relief[i];
        const gx=(relief[x<W-1?i+1:i]-relief[x?i-1:i])*.5;
        const gy=(relief[y<H-1?i+W:i]-relief[y?i-W:i])*.5;
        const light=(.59+.36*gx+.76*gy)/sqrt(1+gx*gx+gy*gy);
        const occ=max(0,(bed[i]-h)/radius);
        const k=(sqrt(max(.03,.18+.78*light))-.8)*182-35*occ;
        const sun=12*(1-x/W-y/H),g=grain[i]*(1+.002*k);
        pixels[j]=223+.86*k+sun+g;
        pixels[j+1]=178+k+sun+g;
        pixels[j+2]=119+.94*k+sun+g;
        pixels[j+3]=255;
    }
    function shade() {
      for(let y=top;y<bottom;y++) for(let x=left;x<right;x++) paint(x,y);
      left=W;right=0;top=H;bottom=0;
    }
    // Keep the clean bed for exact recovery and start each gust with
    // the actual marks present, including partially filled earlier grooves.
    let clean;
    function blow() {
      if(!clean) {shade();clean=pixels.slice()}
      const cells=[],delay=[],heights=[],depths=[];
      for(let i=0;i<N;i++) if(marks[i]>0) {
        const x=i%W,y=floor(i/W);
        cells.push(i);
        heights.push(relief[i]-bed[i]);
        depths.push(marks[i]);
        delay.push(.26+.35*x/W+.53*noise(x/160,y/85)+.14*noise(x/30,y/17)+grain[i]*.0008);
      }
      wind={start:now(),cells,heights,depths,delay};
      motes.length=0;
    }
    function airborne(a) {
      // Independent, drifting plumes. Coarse grains hop along the surface
      // while fines loft in long, translucent wisps behind them.
      const envelope=smooth(0,.32,a)*smooth(1.94,1.22,a);
      const count=80;
      for(let j=0;j<count;j++) {
        const age=(a*.96+hash(j,14))%1;
        const intensity=envelope*sin(age*Math.PI);
        const speed=.42+.58*hash(j,26);
        const cx=(hash(j,41)*1.7-.45+age*speed)*W;
        const cy=H*(hash(j,61)+.08-age*.16)+13*unit*sin(7*age+j);
        const rx=(76+93*age)*unit,ry=(4+19*hash(j,42))*unit;
        if(cx < -rx||cx>W+rx) continue;
        for(let x=max(0,floor(cx-rx));x<min(W,cx+rx);x++) {
          const u=(x-cx)/rx;
          const center=cy-u*rx*.13+ry*.34*sin(u*4+j);
          const alpha=.35*intensity*(1-u*u)**2;
          for(let y=max(0,floor(center-ry));y<min(H,center+ry);y++) {
            const v=(y-center)/ry,k=alpha*(1-v*v)**2;
            const i=(y*W+x)*4;
            pixels[i]+=(255-pixels[i])*k;
            pixels[i+1]+=(229-pixels[i+1])*k;
            pixels[i+2]+=(182-pixels[i+2])*k;
          }
        }
        for(let k=0;k<84;k++) {
          const u=hash(k,j)*2-1;
          const hop=sin(age*14+k)*unit*4;
          const x=floor(cx+u*rx*(.65+hash(k,j+56)*age));
          const y=floor(cy-u*rx*.13+hop+ry*(hash(j+47,k)-.5)*2.3);
          if(x<10||x>=W||y<1||y>=H-9) continue;
          const i=(y*W+x)*4,d=i+4*W*floor(3+abs(hop));
          const n=floor(2+6*speed);
          for(let h=0;h<n;h++) {
            const light=(1-h/n)*intensity;
            for(let c=0;c<3;c++) {
              pixels[i-h*4+c]+=light*73;
              pixels[d-h*4+c]*=1-.16*light;
            }
          }
        }
      }
    }
    function draw(t) {
      if(wind!==null) {
        const {start,cells,heights,depths,delay}=wind;
        const age=t-start;
        pixels.set(clean);
        if(age>=1.94) {
          wind=null;marks.fill(0);relief.set(bed);
        } else {
          for(let j=0;j<cells.length;j++) {
            const i=cells[j],fraction=smooth(.94,0,age-delay[j]);
            relief[i]=bed[i]+heights[j]*fraction;
            marks[i]=depths[j]*fraction;
          }
          for(let j=0;j<cells.length;j++) {const i=cells[j];if(marks[i]>0) paint(i%W,floor(i/W));}
          airborne(age);
        }
        return wind!==null;
      }
      shade();
      if(!clean) clean=pixels.slice();
      for(let j=motes.length-1;j>=0;j--) {
        const p=motes[j],a=t-p.start,k=a/p.life;
        if(k>=1) {motes.splice(j,1);continue}
        const z=radius*1.38*k*(1-k);
        const x=floor(p.x+p.vx*a),y=floor(p.y+p.vy*a);
        if(x<0||x>W-3||y<z+1||y>=H-z-1) continue;
        const i=(x+floor(y-z)*W)*4,s=(x+1+floor(y+z)*W)*4;
        for(let c=0;c<3;c++) {
          pixels[s+c]*=.72;
          pixels[i+c]+=54;pixels[i+4+c]+=29;
        }
        left=min(left,x);right=max(right,x+3);top=min(top,floor(y-z));bottom=max(bottom,floor(y+z)+1);
      }
      return wind!==null||motes.length;
    }
    return {stroke,draw,trigger:blow};
  }

  function meadow() {
    const blades=[],scale=sqrt(N/450000),length=66*scale;
    let gust=null,last=now();
    // Nearby shoots share light and lean. Vary height, leaf width, elastic
    // response and hue even within the same tussock.
    const spacing=9.9*scale;
    for(let v=-length;v<H+length*1.5;v+=spacing) {
      for(let u=-length;u<W+length;u+=spacing) {
        const x=u+spacing*hash(u,v),y=v+spacing*hash(v,u);
        const a=x/scale,b=y/scale;
        const sun=noise(a/173,b/137), curl=noise(a/80+30,b/68);
        const high=hash(u+141,v), hue=hash(u,v+213), face=hash(u-11,v+38);
        const light=(.72+.43*face+.56*sun+.16*noise(a/32,b/32));
        const h=length*(.46+.6*high);
        blades.push({x,y,h,width:scale*(2.42+5.1*hash(u+15,v)),lean:
          .11+curl*.94+.92*(hash(u-29,v)-.5),
          tip:hash(u+39,v)-.5, spring:14+9*hue,phase:sin(b*.038)*.09+curl*.22,
          red:(84+75*hue+34*sun)*light,green:(156+47*hue+18*high)*light,
          blue:(29+28*high-18*hue)*light,face:face-.5,
          dx:0,dy:0,vx:0,vy:0,tx:0,ty:0,release:0});
      }
    }
    blades.sort((a,b)=>a.y-b.y);
    // A swept brush affects the whole segment even with sparse touch events.
    function stroke(a,b) {
      const vx=b.x-a.x,vy=b.y-a.y,vv=vx*vx+vy*vy||1,d=sqrt(vv);
      const r=length*1.52;
      for(const p of blades) {
        const x=p.x-a.x+p.lean*p.h*.47,y=p.y-a.y-p.h*.64;
        const t=sat((x*vx+y*vy)/vv),u=x-t*vx,v=y-t*vy;
        const dist=sqrt(u*u+v*v);
        if(dist>r) continue;
        const w=smooth(r,r*.18,dist),away=1/(dist+3);
        p.tx=(1.3*vx/d+u*away*(a===b?1.19:.45))*w;
        p.ty=(1.3*vy/d+v*away*(a===b?1.19:.45))*w;
        p.release=now()+.15;
        p.vx=.6*p.vx+(p.tx-p.dx)*5;
        p.vy=.6*p.vy+(p.ty-p.dy)*5;
      }
    }
    // Scan across the short axis of a tapered leaf. Fractional coverage
    // antialiases both edges. A bright rib separates the folded faces.
    function blade(p,left=0,right=W,top=0,bottom=H) {
      const {x,y,h,dx,dy}=p;
      const lean=p.lean+dx, lift=1/sqrt(1+.86*(lean*lean+dy*dy));
      const sx=h*lean*lift*1.34,sy=h*(dy*lift*.91-lift);
      const curve=(sy+h)*.58, curl=h*(p.tip*.34-.24*lean);
      let x0=x,y0=y;
      const glint=1+.18*dx-.23*dy+.13*p.face;
      for(let n=1;n<=5;n++) {
        const t=n*.2,arc=t*(1-t);
        const x1=x+t*sx+curl*arc,y1=y+t*sy-curve*arc;
        const u=x1-x0,v=y1-y0,vertical=abs(v)>abs(u);
        const start=vertical?y0:x0,end=vertical?y1:x1;
        const cross=vertical?x0:y0,across=vertical?u:v;
        const from=max(vertical?top:left,Math.ceil(min(start,end))),to=min(vertical?bottom:right,Math.ceil(max(start,end)));
        const extent=vertical?right:bottom,stride=vertical?4:W*4;
        const norm=sqrt(u*u+v*v)/max(.001,abs(end-start));
        for(let i=from;i<to;i++) {
          const f=(i-start)/(end-start),s=t+.2*(f-1);
          const center=cross+across*f,half=.5*p.width*norm*(1-s*s);
          const a=center-half,b=center+half;
          const lo=max(vertical?left:top,Math.ceil(a-.5)),hi=min(extent,Math.ceil(b+.5));
          const brightness=(.19+.83*s)*glint,inv=1/(half+.05);
          let j=(vertical?i*W+lo:lo*W+i)*4;
          for(let k=lo;k<hi;k++,j+=stride) {
            const w=min(1,b-k+.5,k-a+.5,half*2),l=(k-center)*inv;
            const light=brightness*(l<0?1.17-.13*l:.92-.21*l)+.21*max(0,1-abs(l)*4);
            const tip=s*s*16;
            pixels[j]=pixels[j]*(1-w)+w*(p.red*light+tip);
            pixels[j+1]=pixels[j+1]*(1-w)+w*(p.green*light+tip);
            pixels[j+2]=pixels[j+2]*(1-w)+w*(p.blue*light+tip*.3);
          }
        }
        x0=x1;y0=y1;
      }
    }
    let settled;
    const ground=new Uint32Array(pixels.buffer);
    function draw(t) {
      const dt=min(.08,max(.008,t-last));last=t;
      if(gust!==null&&t-gust>2.4) gust=null;
      let moving=gust!==null;
      let x0=W,x1=0,y0=H,y1=0;
      for(const p of blades) {
        const age=t-gust-p.x/W*1.34+p.phase;
        const force=gust===null||age<-.28||age>.8?0:1.34*exp(-18*(age-.19)**2);
        if(t>p.release) p.tx=p.ty=0;
        if(force||abs(p.dx)+abs(p.dy)+abs(p.vx)+abs(p.vy)+abs(p.tx)+abs(p.ty)>.002) {
          moving=true;
          x0=min(x0,p.x);x1=max(x1,p.x);y0=min(y0,p.y);y1=max(y1,p.y);
          // Substep for slower phones, so the damping remains stable.
          const steps=Math.ceil(dt*90),step=dt/steps,k=p.spring;
          for(let j=0;j<steps;j++) {
            p.vx+=step*k*((p.tx+force-p.dx)*k-p.vx*.77);
            p.vy+=step*k*((p.ty+force*.25-p.dy)*k-p.vy*.77);
            p.dx+=step*p.vx;p.dy+=step*p.vy;
          }
        } else p.dx=p.dy=p.vx=p.vy=0;
      }
      if(!settled || !moving) {
        if(settled) ground.set(settled);
        else {
          ground.fill(0xff0b1e10);
          for(const p of blades) blade(p);
          if(!moving) settled=ground.slice();
        }
      } else {
        // Restore the stationary field and redraw only the patch whose
        // coverage has changed, including occluding leaves on all sides.
        ground.set(settled);
        x0=max(0,floor(x0-length*1.55));x1=min(W,Math.ceil(x1+length*1.55));
        y0=max(0,floor(y0-length*1.64));y1=min(H,Math.ceil(y1+length));
        for(let y=y0;y<y1;y++) ground.fill(0xff0b1e10,y*W+x0,y*W+x1);
        for(const p of blades) if(p.x+length*1.56>=x0&&p.x-length*1.56<x1&&
           p.y+length>=y0&&p.y-length*1.64<y1) blade(p,x0,x1,y0,y1);
      }
      return moving;
    }
    return {stroke,draw,trigger(){gust=now()}};
  }

};
