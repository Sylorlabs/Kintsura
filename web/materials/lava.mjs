// Material coordinates are advected on a small grid. The incandescent
// seams and the rock share those coordinates, even during a fast drag.
export function startLava(canvas, signal){
  const ctx=canvas.getContext('2d',{alpha:false});
  const {min,max,sqrt,sin,cos,exp,abs,floor,ceil,hypot}=Math;
  const clamp=x=>max(0,min(1,x));
  let seed=425;
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const N=512,S=N*N;
  const white=Float32Array.from({length:S},rand);
  function noise(x,y,d){
    x/=d;y/=d;
    const u=floor(x),v=floor(y),mask=1024/d-1;
    const i=u&mask,j=(v&mask)<<9,k=(u+1)&mask,l=((v+1)&mask)<<9;
    let a=x-u,b=y-v;
    a*=a*(3-2*a);b*=b*(3-2*b);
    return (white[i+j]*(1-a)+white[k+j]*a)*(1-b)+(white[i+l]*(1-a)+white[k+l]*a)*b;
  }
  function rough(x,y){
    return .45*noise(x,y,128)+.27*noise(x,y,64)+.15*noise(x,y,32)+
      .08*noise(x,y,16)+.04*noise(x,y,8)+.01*noise(x,y,4)-.5;
  }
  function crack(x,y,d){
    x/=d;y/=d;
    const a=floor(x),b=floor(y),mask=1024/d-1;
    let first=20,second=20;
    for(let j=b-1;j<=b+1;j++)for(let i=a-1;i<=a+1;i++){
      const k=(i&mask)+((j&mask)<<9);
      const u=i+.08+.84*white[k]-x,v=j+.08+.84*white[k+70]-y;
      const r=u*u+v*v;
      if(r<first){second=first;first=r}else if(r<second)second=r;
    }
    return sqrt(second)-sqrt(first);
  }
  // Bake one seamless sheet. Broad channels follow the down-slope axis,
  // with a smaller set of partially cooled fractures across the plates.
  const depth=new Float32Array(S),stone=new Float32Array(S),relief=new Float32Array(S);
  const texture=new Uint8ClampedArray(S*4);
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){
    const k=i+j*N;
    const a=rough(2*i,2*j),b=rough(2*j+311,2*i+63);
    const x=2*i+125*a,y=2*j+92*b;
    const big=crack(x,y,128),small=crack(x,y,32);
    const grit=noise(i*2,j*2,4)-.5+.5*(white[k]-.5);
    const bank=cos(x*.00613592315+.43*sin(.0122718463*y));
    const pool=.23*bank+.23*(noise(x,y,256)-.5)+.42*b;
    depth[k]=.089+pool+.31*a-.85*min(big,.33+.55*small)-.026*grit;
    relief[k]=.6*min(.19,big)+.17*min(.21,small)+.015*grit+.45*a+.022*noise(i*2,j*2,8);
  }
  for(let k=0;k<S;k++){
    const shade=relief[(k+N+1)&(S-1)]-relief[(k-N-1)&(S-1)];
    stone[k]=max(5,26+shade*305+14*(white[k]-.5)+relief[k]*25);
  }
  const palette=[[0,0,0],[17,1,1],[63,4,1],[182,12,1],[252,43,2],
    [255,96,4],[255,153,11],[255,202,41],[255,229,106],[255,247,194]];
  const lut=new Float32Array(4096*4);
  for(let i=0;i<4096;i++){
    const t=i/2048-1;
    const u=min(8.999,max(0,3.7+t*12)),j=floor(u),f=u-j;
    for(let c=0;c<3;c++)lut[4*i+c]=palette[j][c]*(1-f)+palette[j+1][c]*f;
    lut[4*i+3]=clamp(-t*6);
  }
  let heat=.66,baked=-1;
  function bake(){
    if(baked===heat)return;
    baked=heat;
    const offset=1+(heat-.66)*.57;
    for(let i=0;i<S;i++){
      const p=i*4,q=min(4095,max(0,((depth[i]+offset)*2048)|0))*4;
      const z=stone[i]*lut[q+3];
      texture[p]=lut[q]+z*.91;
      texture[p+1]=lut[q+1]+z*.94;
      texture[p+2]=lut[q+2]+z*1.03;
    }
  }
  let w,h,scale,img,raf=0,last,time=0,visible=true;
  let pointer=null,prev,plumes=[],dirty=false;
  const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let cols,rows,cell,U,V,X,Y,A,B,H;
  function resize(){
    const box=canvas.getBoundingClientRect();
    const ratio=min(devicePixelRatio||1,2,sqrt(730000/max(1,box.width*box.height)));
    w=canvas.width=max(1,Math.round(box.width*ratio));h=canvas.height=max(1,Math.round(box.height*ratio));
    scale=min(w,h)/720;
    img=ctx.createImageData(w,h);
    cell=max(2,Math.round(min(w,h)/120));
    cols=ceil(w/cell)+1;rows=ceil(h/cell)+1;
    [U,V,X,Y,A,B,H]=Array.from({length:7},()=>new Float32Array(cols*rows));
    pointer=null;dirty=false;plumes=[];wake();
  }
  // Midpoint backtrace of the compact stream function in zk/magma.zag.
  // Interpolate the old displacement, then add this step's displacement.
  function stir(x,y,dx,dy,r){
    const left=max(0,floor(x-r-1)),right=min(cols,ceil(x+r+1));
    const top=max(0,floor(y-r-1)),bottom=min(rows,ceil(y+r+1));
    for(let j=top;j<bottom;j++)for(let i=left;i<right;i++){
      const k=i+j*cols;
      let a=(i-x)/r,b=(j-y)/r,q=max(0,1-a*a-b*b),s=6*(dx*b-dy*a);
      const vx=q*q*(q*dx-s*b),vy=q*q*(q*dy+s*a);
      a+=(dx-vx)*.5/r;b+=(dy-vy)*.5/r;
      q=max(0,1-a*a-b*b);s=6*(dx*b-dy*a);
      const du=q*q*(q*dx-s*b),dv=q*q*(q*dy+s*a);
      const u=min(cols-1.00001,max(0,i-du)),v=min(rows-1.00001,max(0,j-dv));
      const p=floor(u)+floor(v)*cols,f=u-floor(u),g=v-floor(v);
      A[k]=(1-g)*((1-f)*X[p]+f*X[p+1])+g*((1-f)*X[p+cols]+f*X[p+cols+1])-du;
      B[k]=(1-g)*((1-f)*Y[p]+f*Y[p+1])+g*((1-f)*Y[p+cols]+f*Y[p+cols+1])-dv;
    }
    for(let j=top;j<bottom;j++){
      const start=j*cols+left,end=j*cols+right;
      X.set(A.subarray(start,end),start);Y.set(B.subarray(start,end),start);
    }
  }
  function update(dt){
    const t=time,drain=exp(-dt*.26);
    plumes=plumes.filter(p=>p.age<3);
    for(const p of plumes)p.age+=dt;
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
      const k=j*cols+i;
      if(dirty&&!reduced&&pointer===null){
        const l=i>0?k-1:k,r=i+1<cols?k+1:k,a=j>0?k-cols:k,b=j+1<rows?k+cols:k;
        const mix=min(.22,dt*3.2);
        A[k]=drain*(X[k]+mix*(X[l]+X[r]+X[a]+X[b]-4*X[k]));
        B[k]=drain*(Y[k]+mix*(Y[l]+Y[r]+Y[a]+Y[b]-4*Y[k]));
      }
      let x=i+X[k],y=j+Y[k],heatAt=0;
      for(const p of plumes){
        const a=i-p.x,b=j-p.y,r=(.055+.20*(1-exp(-2*p.age)))*min(w,h)/cell;
        const q=clamp(1-(a*a+b*b)/(r*r)),z=q*q*clamp((3-p.age)*.68);
        x-=a*z*.68;y-=b*z*.68;heatAt+=z;
      }
      H[k]=heatAt;
      x=(x*cell-w*.5)/scale;y=(y*cell-h*.5)/scale;
      const u=.79*x+.613*y,v=.79*y-.613*x;
      U[k]=.5*(u+30*sin(v*.012+t*.33)+14*cos(u*.021-v*.007+t*.4));
      V[k]=.5*(v*.78-12*t+25*sin(u*.013+t*.44)+13*sin(v*.018+u*.02+t*.21));
    }
    if(dirty&&!reduced&&pointer===null){[X,A]=[A,X];[Y,B]=[B,Y]}
  }
  function render(){
    bake();
    const pixels=img.data;
    let m=0;
    for(let j=0;j<h;j++){
      const row=floor(j/cell),v=j/cell-row;
      for(let i=0;i<w;i+=cell){
        const k=row*cols+i/cell,l=k+cols;
        let x=U[k]+v*(U[l]-U[k]),y=V[k]+v*(V[l]-V[k]),z=H[k]+v*(H[l]-H[k]);
        const dx=(U[k+1]+v*(U[l+1]-U[k+1])-x)/cell;
        const dy=(V[k+1]+v*(V[l+1]-V[k+1])-y)/cell;
        const dz=(H[k+1]+v*(H[l+1]-H[k+1])-z)/cell;
        const end=min(w,i+cell);
        for(let n=i;n<end;n++,x+=dx,y+=dy,z+=dz){
          const u=floor(x),b=floor(y),f=x-u,g=y-b;
          const p=((u&511)+((b&511)<<9))*4,q=(((u+1)&511)+((b&511)<<9))*4;
          const r=(p+2048)&1048575,s=(q+2048)&1048575;
          const aa=(1-f)*(1-g),bb=f*(1-g),cc=(1-f)*g,dd=f*g;
          pixels[m++]=texture[p]*aa+texture[q]*bb+texture[r]*cc+texture[s]*dd+z*600;
          pixels[m++]=texture[p+1]*aa+texture[q+1]*bb+texture[r+1]*cc+texture[s+1]*dd+z*211;
          pixels[m++]=texture[p+2]*aa+texture[q+2]*bb+texture[r+2]*cc+texture[s+2]*dd+z*z*81;
          pixels[m++]=255;
        }
      }
    }
    ctx.putImageData(img,0,0);
  }
  function draw(stamp){
    raf=0;
    if(signal.aborted||!img)return;
    const dt=last==null?0:min(.09,(stamp-last)/1000);
    last=stamp;
    if(!reduced)time+=dt*(.23+1.18*heat);
    update(dt);render();
    if(!reduced||plumes.length)wake();else last=null;
  }
  const visibility=typeof IntersectionObserver==='function'?new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting;
    if(!visible){cancelAnimationFrame(raf);raf=0;last=null}else wake()
  }):null;
  visibility?.observe(canvas);
  function wake(){if(visible&&!raf&&!signal.aborted)raf=requestAnimationFrame(draw)}
  function point(e){
    const box=canvas.getBoundingClientRect();
    return {x:clamp((e.clientX-box.left)/box.width)*w/cell,y:clamp((e.clientY-box.top)/box.height)*h/cell};
  }
  function streak(p){
    const dx=p.x-prev.x,dy=p.y-prev.y;
    if(!dx&&!dy)return;
    const r=.31*min(w,h)/cell;
    const n=min(4096,1+floor(10*hypot(dx,dy)/r));
    for(let i=n-1;i>=0;i--)stir(p.x-dx*i/n,p.y-dy*i/n,dx/n,dy/n,r);
    prev=p;dirty=true;wake();
  }
  canvas.addEventListener('pointerdown',e=>{
    if(pointer!==null||e.button!==0||!img)return;
    canvas.setPointerCapture(e.pointerId);
    pointer=e.pointerId;prev=point(e);
  },{signal});
  canvas.addEventListener('pointermove',e=>{if(pointer===e.pointerId)streak(point(e))},{signal});
  for(const name of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(name,e=>{
    if(e.pointerId===pointer){
      if(name==='pointerup')streak(point(e));
      pointer=null;
    }
  },{signal});
  function erupt(){
    if(!img)return;
    plumes.push({x:w*(.39+.22*rand())/cell,y:h*(.4+.2*rand())/cell,age:0});
    if(plumes.length>4)plumes.shift();
    wake();
  }
  function reset(){
    pointer=null;plumes=[];time=0;heat=.66;last=null;dirty=false;
    X?.fill(0);Y?.fill(0);wake();
  }
  const observer=new ResizeObserver(resize);
  observer.observe(canvas);
  signal.addEventListener('abort',()=>{visibility?.disconnect();observer.disconnect();cancelAnimationFrame(raf)},{once:true});
  return {reset,erupt,heat(v){heat=clamp(v/100);wake()}};
};
