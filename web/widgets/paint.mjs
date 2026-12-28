import { frame } from './frame.mjs';

const style=`
#paint .bar{gap:12px;flex-wrap:wrap}
#paint .wp-actions{display:flex;gap:7px}
#paint .wp-actions button,#paint .wp-brush button{min-height:44px}
#paint .wp-actions button:focus-visible,#paint .wp-brush button:focus-visible{outline:2px solid #ffaa7b;outline-offset:2px}
#paint button[data-clear]{border:1px solid #a56d58;color:#ffccb5}
#paint button:disabled{opacity:.4;cursor:default}
#paint button:enabled:hover{background:#34343a}
#paint .wp-layout{display:grid;grid-template-columns:minmax(0,1fr) clamp(278px,24cqw,334px);gap:22px;align-items:center}
#paint .wp-art{background:#f4eee0;border-radius:var(--round);position:relative;overflow:hidden}
#paint .wp-art:focus-within{outline:3px solid #ffaa7b;outline-offset:3px}
#paint canvas{width:100%;height:auto;cursor:crosshair}
#paint .wp-art canvas{cursor:none}
#paint .wp-panel{display:grid;gap:17px;background:#19191c;border:1px solid var(--line);border-radius:var(--round);padding:20px;font-size:.86rem}
#paint .wp-tint,#paint .wp-select>div{display:flex;align-items:center;gap:20px}
#paint .wp-wheel{position:relative;width:42%;max-width:118px;flex:none}
#paint .wp-wheel canvas{border-radius:50%}
#paint i{display:block;border-radius:50%;width:22px;aspect-ratio:1;background:var(--wp-ink);pointer-events:none}
#paint .wp-wheel i,#paint .wp-art i{position:absolute;transform:translate(-50%,-50%);width:15px;border:2px solid white;box-shadow:0 0 0 1px #0009}
#paint .wp-art i[hidden]{display:none}
#paint.wp-erasing .wp-art i{border-style:dashed}
#paint .wp-art i{border-width:1px;background:transparent;box-shadow:0 0 0 1px #0009,inset 0 0 0 1px #0006}
#paint .wp-select{min-width:0;flex:1}
#paint .wp-select>div{gap:8px;margin-bottom:10px}
#paint .wp-select input[type=text]{background:#101013;border:1px solid #35353a;color:white;font:14px monospace;width:84px;min-width:0;padding:8px;border-radius:8px}
#paint label{display:block;color:#dbdbe1}
#paint output{float:right;font-variant-numeric:tabular-nums;color:var(--muted)}
#paint input[type=range]{margin:0;width:100%;display:block;height:25px}
#paint .wp-brush{display:flex;padding:3px;background:#101012;border-radius:12px}
#paint .wp-brush button{flex:1;padding:0 5px;min-width:0;font-size:.83rem;color:#bdbdc4;border-radius:9px}
#paint .wp-brush [aria-pressed=true]{background:#434348;color:white}
#paint .wp-ranges{display:grid;gap:8px}
#paint p{font-size:.91rem;color:var(--muted);margin-top:12px}
#paint:not(:focus-within) .wp-keyboard{display:none}
@container (max-width:1000px){
 #paint .wp-layout{grid-template-columns:1fr;gap:14px}
 #paint .wp-panel{grid-template-columns:minmax(238px,.9fr) 1.6fr;align-items:center;gap:10px 24px}
 #paint .wp-ranges{grid-column:2;grid-row:1/3;grid-template-columns:1fr 1fr;gap:15px 20px}
}
@container (max-width:730px){
 #paint .wp-panel{grid-template-columns:1fr;padding:16px;gap:13px}
 #paint .wp-ranges{grid-column:auto;grid-row:auto;gap:9px 16px}
 #paint .wp-tint{gap:24px}
 #paint .wp-wheel{max-width:100px}
 #paint .bar button{padding:0 10px;font-size:.85rem}

 #paint .wp-actions{gap:5px}
 #paint .wp-keyboard{display:none}
 #paint .wp-select input[type=text]{font-size:16px;width:94px}
}
@container (max-width:410px){
 #paint .wp-ranges{grid-template-columns:1fr}
 #paint .wp-actions{flex:1}
 #paint .wp-actions button{flex:1}
}

#paint .wp-brush,#paint .wp-actions{flex-wrap:wrap}
#paint .wp-brush button{min-width:max-content}
#paint .wp-layout,#paint .wp-panel{min-width:0}
`;
const W=1200,H=744,clamp=n=>Math.min(1,Math.max(0,n));
const linen=[244,238,224,0,0];
const rgb=hex=>hex.slice(1).match(/../g).map(c=>parseInt(c,16));
const hex=channels=>'#'+channels.map(c=>Math.round(c).toString(16).padStart(2,'0')).join('').toUpperCase();
function wheel(h,s,v){
  return [5,3,1].map(offset=>{
    const k=(offset+h*6)%6;
    return v*255*(1-s*clamp(Math.min(k,4-k)));
  });
}
export function surface(canvas){
  const ctx=canvas.getContext('2d',{alpha:false}),frame=ctx.createImageData(W,H);
  const field=new Uint8ClampedArray(W*H*5),paper=new Uint8ClampedArray(W*H);
  const coverage=new Float32Array(W*H),stamp=new Uint32Array(W*H);
  let minX=W,minY=H,maxX=0,maxY=0,stroke=0,brush,seed=89371;
  function noise(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  for(let i=0;i<paper.length;i++){
    paper[i]=128+noise()*10-5+2*Math.sin((i%W)*2.1)+2*Math.cos((i/W|0)*2.3);
  }
  const history=[];
  // One tiled snapshot per edit. Even a full-page operation is undoable.
  let bytes=0,edit;
  function save(){
    edit=new Map();
    history.push(edit);
  }
  function tile(tx,ty,data){
    const w=Math.min(W-tx,64)*5,h=Math.min(H-ty,64);
    const start=(ty*W+tx)*5,copy=data||new Uint8Array(w*h);
    for(let y=0;y<h;y++){
      const i=start+y*W*5;
      if(data)field.set(data.subarray(y*w,(y+1)*w),i);
      else copy.set(field.subarray(i,i+w),y*w);
    }
    return copy;
  }
  function dirty(x,y,r,b){
    minX=Math.min(minX,x);maxX=Math.max(maxX,r);minY=Math.min(minY,y);maxY=Math.max(maxY,b);
    if(!edit)return;
    for(let j=y&~63;j<b;j+=64)for(let i=x&~63;i<r;i+=64){
      const key=j*W+i;
      if(edit.has(key))continue;
      const data=tile(i,j);
      edit.set(key,data);bytes+=data.length;
    }
    while(history.length>40||bytes>32e6){
      for(const data of history.shift().values())bytes-=data.length;
    }
  }
  function undo(){
    edit=null;
    if(!history.length)return;
    for(const [key,data] of history.pop()){
      tile(key%W,Math.floor(key/W),data);bytes-=data.length;
    }
    dirty(0,0,W,H);flush();
  }
  function clear(){
    dirty(0,0,W,H);
    for(let i=0;i<field.length;i+=5){
      field.set(linen,i);
    }
  }
  function flush(){
    if(minX>=maxX)return;
    const x0=Math.max(0,minX-1),x1=Math.min(W,maxX+1),y0=Math.max(0,minY-1),y1=Math.min(H,maxY+1);
    const d=frame.data,f=field;
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
      const p=y*W+x,i=p*5+3,k=p*4;
      const a=(f[x?i-5:i]-f[x<W-1?i+5:i])*.014;
      const b=(f[y?i-W*5:i]-f[y<H-1?i+W*5:i])*.014;
      const diffuse=1/Math.sqrt(1+a*a+b*b);
      const shine=Math.max(0,(.895-.33*a-.3*b)*diffuse);
      const gloss=shine**32*(f[i+1]*.28+f[i]*.08);
      const light=.7+.30*(1-.6*a-.7*b)*diffuse;
      const lift=gloss+(paper[p]-128)*(.74-f[i]*.001)-12*(a+b)*diffuse;
      d[k]=f[i-3]*light+lift;d[k+1]=f[i-2]*light+lift;d[k+2]=f[i-1]*light+lift;d[k+3]=255;
    }
    ctx.putImageData(frame,0,0,x0,y0,x1-x0,y1-y0);
    minX=W;maxX=0;minY=H;maxY=0;
  }
  function begin(p,x,y){
    stroke++;
    if(p.type==='Eraser'){
      brush={type:p.type,size:p.size,x,y};
      return;
    }
    const color=rgb(p.color),lanes=[];
    seed=p.seed||1723;
    for(let j=0;j<=p.size+2;j++){
      const n=noise(),grain=.5*n+.3*noise()+.2*Math.sin(j*.35);
      lanes.push({grain,0:color[0],1:color[1],2:color[2],shade:(n-.5)*.14});
    }
    brush={...p,x,y,color,lanes,dist:0};
  }
  // Sweep a cross section through a short segment. Individual bristles
  // transport pigment downstream. Only incremental coverage deposits paint
  // at overlaps so opacity doesn't depend on pointer event frequency.
  function sweep(x,y){
    const t=brush,r=t.size/2,dx=x-t.x,dy=y-t.y,L=Math.hypot(dx,dy);
    const u=L?dx/L:1,v=L?dy/L:0;
    const x0=Math.max(0,Math.floor(Math.min(x,t.x)-r-2)),x1=Math.min(W,Math.ceil(Math.max(x,t.x)+r+2));
    const y0=Math.max(0,Math.floor(Math.min(y,t.y)-r-2)),y1=Math.min(H,Math.ceil(Math.max(y,t.y)+r+2));
    if(x0<x1&&y0<y1)dirty(x0,y0,x1,y1);
    const flat=t.type==='Flat',dry=t.type==='Dry',round=t.type==='Round',f=field;
    const eff=flat?.19:dry?.31:round?1:.46;
    const wet=t.wet/100*(dry?.32:1),mix=.51*wet;
    for(let j=y0;j<y1;j++)for(let k=x0;k<x1;k++){
      const a=(k-t.x)*u+(j-t.y)*v,b=(j-t.y)*u-(k-t.x)*v;
      if(Math.abs(b)>r)continue;
      const p=j*W+k,i=p*5;
      if(a< -r*eff||a>L+r*eff)continue;
      const lane=t.lanes[Math.floor(b+r)],grain=lane.grain;
      const cap=(a<0?-a:Math.max(0,a-L))/eff;
      if(cap>r)continue;
      const rad=Math.sqrt(cap*cap+b*b)/r;
      if(rad>1)continue;
      const distance=t.dist+Math.max(0,Math.min(a,L));
      const load=clamp((1-distance/t.length)*2.3);
      const tooth=(paper[p]-128)*.035;
      const edge=clamp((1-rad)*Math.min(14,r)+grain-.38);
      const texture=round?1-rad*rad*.6:dry?clamp((grain-.24+tooth)*3):clamp(.78+.48*grain+tooth*.28);
      const cov=t.opacity*.01*edge*texture*load;
      const old=stamp[p]===stroke?coverage[p]:0;
      if(cov<=old+.0001)continue;
      stamp[p]=stroke;coverage[p]=cov;
      const alpha=(cov-old)/(1-old);
      const pickup=mix*f[i+4]/255,transfer=pickup*.055;
      const gain=round?1:1+lane.shade;
      for(let c=0;c<3;c++){
        const channel=c;
        const base=f[i+c],carry=lane[channel];
        const pigment=carry*gain;
        // A geometric mean darkens wet mixtures where pigments absorb
        // different wavelengths. Dry paint coats the substrate directly.
        const blend=pigment+pickup*(Math.sqrt(base*pigment)-pigment);
        f[i+c]=base+(blend-base)*alpha;
        lane[channel]=carry+(base-carry)*transfer+(t.color[c]-carry)*.033;
      }
      const ridge=round?.66:(.33+grain*.63+.24*Math.max(0,1-Math.abs(rad-.88)*10));
      f[i+3]+=t.body*1.8*ridge*(cov-old)-f[i+3]*alpha*.26;
      f[i+4]+=alpha*(wet*255-f[i+4]);
    }
    t.x=x;t.y=y;t.dist+=L;
  }
  function erase(x,y){
    const t=brush,r=t.size/2,dx=x-t.x,dy=y-t.y,length2=dx*dx+dy*dy;
    const x0=Math.max(0,Math.floor(Math.min(x,t.x)-r-.5)),x1=Math.min(W,Math.ceil(Math.max(x,t.x)+r+.5));
    const y0=Math.max(0,Math.floor(Math.min(y,t.y)-r-.5)),y1=Math.min(H,Math.ceil(Math.max(y,t.y)+r+.5));
    if(x0<x1&&y0<y1)dirty(x0,y0,x1,y1);
    for(let j=y0;j<y1;j++)for(let k=x0;k<x1;k++){
      const a=k-t.x,b=j-t.y;
      const u=length2?clamp((a*dx+b*dy)/length2):0;
      const cov=clamp(r+.5-Math.hypot(a-u*dx,b-u*dy));
      const p=j*W+k,i=p*5,old=stamp[p]===stroke?coverage[p]:0;
      if(cov<=old+.0001)continue;
      stamp[p]=stroke;coverage[p]=cov;
      const alpha=(cov-old)/(1-old);
      for(let c=0;c<linen.length;c++)field[i+c]+=(linen[c]-field[i+c])*alpha;
    }
    t.x=x;t.y=y;
  }
  function line(x,y){
    const sx=brush.x,sy=brush.y;
    const count=Math.max(1,Math.ceil(Math.hypot(x-sx,y-sy)/27));
    for(let n=1;n<=count;n++){
      const nx=sx+(x-sx)*n/count,ny=sy+(y-sy)*n/count;
      if(brush.type==='Eraser')erase(nx,ny);
      else if(brush.dist<brush.length)sweep(nx,ny);
      else break;
    }
  }
  return {clear,begin,line,flush,undo,save,get canUndo(){return !!history.length}};
}
// Each row is a loaded brush and one cubic gesture on linen.
const study=[
 ['#ebbba0',165,'Dry',138,559,330,104,621,280,848,115],
 ['#172342',208,'Bristle',133,501,276,484,449,20,738,149],
 ['#1448c4',182,'Flat',102,449,341,424,299,72,695,125],
 ['#377cff',105,'Dry',74,446,294,459,307,116,519,130],
 ['#062c75',126,'Bristle',356,567,638,530,672,252,910,152],
 ['#10aaa9',152,'Bristle',413,606,769,584,848,285,1046,241],
 ['#7be4ce',77,'Dry',557,625,853,535,856,304,1119,272],
 ['#ffc43f',122,'Flat',223,577,439,365,735,434,867,226],
 ['#ff5824',163,'Bristle',352,649,454,336,855,418,865,103],
 ['#ef3534',93,'Flat',439,607,503,424,845,408,901,105],
 ['#ffab69',32,'Dry',462,471,532,360,832,344,833,97],
 ['#fcf3d7',20,'Bristle',139,365,464,-5,242,727,653,507],
 ['#151c32',13,'Round',653,564,1069,136,1067,590,827,611],
 ['#151c32',12,'Round',827,611,558,636,1070,177,1140,394],
 ['#ffb817',44,'Bristle',900,543,934,508,972,476,1020,470],
 ['#ffb817',27,'Bristle',959,542,976,527,1007,506,1033,501]
];
function gesture(s,n,step){
  const [color,size,type,x,y,a,b,c,d,e,f]=study[n];
  if(!step){s.begin({color,size,type,seed:124+n,wet:n>9?24:54,opacity:98,body:78,length:1600},x,y);return}
  const t=step/36,u=1-t;
  s.line(x*u**3+3*a*u*u*t+3*c*u*t*t+e*t**3,y*u**3+3*b*u*u*t+3*d*u*t*t+f*t**3);
}
export function compose(s){
  s.clear();
  for(let n=0;n<study.length;n++)for(let i=0;i<=36;i++)gesture(s,n,i);
  s.flush();
}

export function mountPaint(parent,{initial='study'}={}){
 if(!['study','blank'].includes(initial))throw new RangeError('Expected study or blank');
 return frame(parent,'paint',style,root=>{
const $=sel=>root.querySelector(sel);
const sliders=[
 ['size','Brush size',4,200,93,' px'],['length','Stroke length',60,2400,1350,' px'],
 ['opacity','Opacity',0,100,95,'%'],['wet','Wetness',0,100,86,'%'],['body','Impasto',0,100,72,'%']
];
const opts={type:'Bristle',color:'#FF5627'};
root.setAttribute('aria-label','Wet paint');
root.innerHTML=`
 <div class="bar">
 <div class="wp-actions"><button type="button" data-undo disabled>Undo</button><button type="button" data-clear>Clear canvas</button><button type="button" data-replay>Replay</button></div></div>
 <div class="wp-layout">
 <div class="wp-art"><canvas width="${W}" height="${H}" tabindex="0" aria-label="Paint on linen" aria-describedby="wp-how"></canvas><i hidden></i></div>
 <div class="wp-panel">
 <div class="wp-tint">
 <div class="wp-wheel"><canvas width="224" height="224" tabindex="0" aria-label="Color wheel. Left and right change hue, up and down change saturation." role="slider" aria-valuemin="0" aria-valuemax="360"></canvas><i></i></div>
 <div class="wp-select"><div><i></i><input type="text" aria-label="Hex color" spellcheck="false" maxlength="7"></div><label>Value<input type="range" min="0" max="100" value="100"></label></div>
 </div>
 <div class="wp-brush" role="group" aria-label="Brush">${['Bristle','Flat','Round','Dry','Eraser'].map(name=>`<button type="button" aria-pressed="${opts.type===name}">${name}</button>`).join('')}</div>
 <div class="wp-ranges">${sliders.map(([id,label,min,max,value,unit])=>`<label><span>${label}</span><output>${value}${unit}</output><input data-${id} aria-label="${label}" type="range" min="${min}" max="${max}" value="${value}"></label>`).join('')}</div>
 </div></div>
 <p id="wp-how"><span class="wp-instruction">Drag to mix colors. Lift to reload the brush.</span><span class="wp-keyboard"> Use arrow keys to move and Space to start or finish a stroke.</span></p><div class="sr-only" role="status"></div>`;
const board=$('.wp-art canvas'),cursor=$('.wp-art i'),dial=$('.wp-wheel canvas'),marker=$('.wp-wheel i');
const value=$('.wp-select input[type=range]'),code=$('.wp-select input[type=text]'),undo=$('[data-undo]'),replay=$('[data-replay]');
let h=0,s=1,v=1;
function tint(){
  opts.color=code.value=hex(wheel(h,s,v));
  root.style.setProperty('--wp-ink',opts.color);
  marker.style.left=50+50*s*Math.cos(h*2*Math.PI)+'%';
  marker.style.top=50+50*s*Math.sin(h*2*Math.PI)+'%';
  dial.style.filter='brightness('+v+')';
  dial.setAttribute('aria-valuenow',Math.round(h*360));
  dial.setAttribute('aria-valuetext',Math.round(h*360)+' degrees, saturation '+Math.round(s*100)+'%, '+opts.color);
  value.value=Math.round(v*100);
}
function fromHex(str){
  if(/^#?[a-f\d]{6}$/i.test(str)){
    const [a,b,c]=rgb('#'+str.slice(-6)),top=Math.max(a,b,c),delta=top-Math.min(a,b,c);
    if(delta)h=((top===a?(b-c)/delta:top===b?2+(c-a)/delta:4+(a-b)/delta)+6)%6/6;
    v=top/255;s=top?delta/top:0;
  }
  tint();
}
code.onchange=()=>fromHex(code.value);
code.onkeydown=e=>{if(e.key==='Enter')code.blur()};
value.oninput=()=>{v=value.value/100;tint()};
const dc=dial.getContext('2d'),img=dc.createImageData(224,224);
for(let y=0;y<224;y++)for(let x=0;x<224;x++){
  const a=x-112,b=y-112,i=(y*224+x)*4;
  img.data.set(wheel((Math.atan2(b,a)/(Math.PI*2)+1)%1,clamp(Math.hypot(a,b)/112),1),i);
  img.data[i+3]=255;
}
dc.putImageData(img,0,0);fromHex(opts.color);
function choose(e){
  const r=dial.getBoundingClientRect(),a=(e.clientX-r.left)/r.width-.5,b=(e.clientY-r.top)/r.height-.5;
  h=(Math.atan2(b,a)/(Math.PI*2)+1)%1;s=clamp(Math.hypot(a,b)*2);tint();
}
dial.onpointerdown=e=>{dial.setPointerCapture(e.pointerId);choose(e)};
dial.onpointermove=e=>{if(dial.hasPointerCapture(e.pointerId))choose(e)};
dial.onkeydown=e=>{
  if(!e.key.startsWith('Arrow'))return;
  e.preventDefault();
  h=(h+(e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0)/180+1)%1;
  s=clamp(s+(e.key==='ArrowUp'?.02:e.key==='ArrowDown'?-.02:0));tint();
};
for(const b of root.querySelectorAll('.wp-brush button'))b.onclick=()=>{
  $('.wp-brush [aria-pressed=true]').setAttribute('aria-pressed','false');
  b.setAttribute('aria-pressed','true');opts.type=b.textContent;
  const erasing=opts.type==='Eraser',sizeLabel=erasing?'Eraser size':'Brush size';
  const size=$('[data-size]');
  size.parentElement.querySelector('span').textContent=sizeLabel;
  size.setAttribute('aria-label',sizeLabel);
  for(const id of ['length','opacity','wet','body'])$('[data-'+id+']').disabled=erasing;
  $('.wp-instruction').textContent=erasing?'Drag to erase paint.':'Drag to mix colors. Lift to reload the brush.';
  root.classList.toggle('wp-erasing',erasing);
};
for(const [id,,,,,unit] of sliders){
  const slider=$('[data-'+id+']');
  slider.oninput=()=>{
    opts[id]=+slider.value;
    slider.previousElementSibling.value=slider.value+unit;
    cursor.style.width=opts.size/W*100+'%';
  };
  slider.oninput();
}
let paint,animation=0,active=null,point=[W/2,H/2],pending=0;
function refresh(){
  pending=0;paint.flush();undo.disabled=!paint.canUndo;
}
function stop(){
  cancelAnimationFrame(animation);animation=0;
  cancelAnimationFrame(pending);pending=0;
  active=null;
  replay.textContent='Replay';
}
function play(initial){
  stop();
  if(!paint)paint=surface(board);
  if(!initial)paint.save();
  if(matchMedia('(prefers-reduced-motion: reduce)').matches){
    compose(paint);refresh();return;
  }
  paint.clear();
  let index=0;
  replay.textContent='Stop';
  function tick(){
    const start=performance.now();
    do{
      gesture(paint,Math.floor(index/37),index%37);
      index++;
    }while(index<study.length*37&&performance.now()-start<10&&(initial||index%5));
    refresh();
    if(index<study.length*37)animation=requestAnimationFrame(tick);
    else stop();
  }
  tick();
}
function prepare(){stop();if(!paint){paint=surface(board);paint.clear()}}
undo.onclick=()=>{
  prepare();paint.undo();refresh();
  $('[role=status]').textContent='Last edit undone.';
};
$('[data-clear]').onclick=()=>{
  prepare();paint.save();paint.clear();refresh();
  cursor.hidden=true;
  $('[role=status]').textContent='Canvas cleared.';
};
replay.onclick=()=>{if(animation)stop();else play(false)};
function move(x,y){
  point=[x,y];cursor.hidden=false;
  cursor.style.left=x/W*100+'%';cursor.style.top=y/H*100+'%';
  if(active!==null){paint.line(x,y);if(!pending)pending=requestAnimationFrame(refresh)}
}
function locate(e){
  const r=board.getBoundingClientRect();
  return [(e.clientX-r.left)/r.width*W,(e.clientY-r.top)/r.height*H];
}
function start(id,x,y){
  prepare();paint.save();paint.begin(opts,x,y);active=id;move(x,y);
}
board.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0)return;
  e.preventDefault();board.setPointerCapture(e.pointerId);start(e.pointerId,...locate(e));
};
board.onpointermove=e=>{if(active===null||active===e.pointerId)move(...locate(e))};
board.onpointerup=e=>{if(active===e.pointerId){move(...locate(e));active=null;cursor.hidden=true}};
board.onpointercancel=board.onlostpointercapture=e=>{if(active===e.pointerId){active=null;cursor.hidden=true}};
board.onpointerleave=()=>{if(active===null)cursor.hidden=true};
board.onfocus=()=>move(...point);
board.onblur=()=>{if(active==='keys')active=null;cursor.hidden=true};
board.onkeydown=e=>{
  if(e.key===' '){
    e.preventDefault();if(e.repeat)return;
    if(active==='keys')active=null;else start('keys',...point);
  }else if(e.key.startsWith('Arrow')){
    e.preventDefault();
    const step=e.shiftKey?28:7;
    move(W*clamp((point[0]+step*((e.key==='ArrowRight')-(e.key==='ArrowLeft')))/W),
         H*clamp((point[1]+step*((e.key==='ArrowDown')-(e.key==='ArrowUp')))/H));
  }
};

let observer;
function reset(){
  stop();
  paint=null;
  point=[W/2,H/2];cursor.hidden=true;undo.disabled=true;
  $('.wp-brush button').click();
  fromHex('#FF5627');
  for(const [id] of sliders){
    const slider=$('[data-'+id+']');
    slider.value=slider.defaultValue;slider.oninput();
  }
  $('[role=status]').textContent='';
  if(initial==='blank'){prepare();refresh()}
  else play(true);
}
if(initial==='study' && typeof IntersectionObserver!=='undefined'){
  observer=new IntersectionObserver(entries=>{
    if(entries.some(entry=>entry.isIntersecting)){observer.disconnect();if(!paint)play(true)}
  });
  observer.observe(root);
}else reset();
return {reset,destroy(){observer?.disconnect();stop();paint=null}};
});
}
