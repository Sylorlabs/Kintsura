// Run against a site's app.wasm. All initial conditions use the public
// sheltered pane and deposit operations, including velocity and breakup.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {instance:{exports:api}}=await WebAssembly.instantiate(readFileSync(process.argv[2]));
const base=api.memory.grow(4)*65536;
const p=new Float64Array(api.memory.buffer,base,17);
const m=new Float64Array(api.memory.buffer,base+160,28048);
const solve=mode=>api.living_precipitate(mode,p.byteOffset,m.byteOffset);
const deposit=drop=>{p.set(drop,3);solve(4)};
function start(hz,drops,{slope=1,wind=0,rain=0,drying=0}={}) {
  p.fill(0);
  p.set([1/hz,rain,39728]);
  p.set([wind,1,slope,drying],12);
  solve(5);
  drops.forEach(deposit);
}
function near(a,b) {
  assert.ok(Math.abs(a-b)<1e-10*(1+Math.abs(b)),a+' vs '+b);
}
function advance() {
  solve(1);
  near(m[5],m[16]+m[6]+m[7]);
  assert.equal(m[1],m[13]-m[9]+m[12]);
}
const runner=[300,120,10,1.6,.6];
const path=[[308,149,6,1.7,.5],[291,175,7,1.7,.55],[307,202,6.5,1.7,.5],[296,228,6.5,1.7,.5]];
// Each replay adds one more bead. Until the next pickup, the preceding
// replay gives the free position and momentum, including any shed water.
// Flat glass measures the other bead's evaporation independently.
function pickups(hz) {
  const weather={rain:1,drying:1};
  start(hz,[runner,...path],{...weather,slope:0});
  const flat=[];
  for(let n=0;n<1.5*hz;n++) {
    advance();
    assert.equal(m[9]+m[10],0);
    flat.push(m.slice(64,144));
  }
  let free=[];
  const events=[];
  for(let k=0;k<=path.length;k++) {
    start(hz,[runner,...path.slice(0,k)],weather);
    const trace=[];
    for(let n=0;n<flat.length;n++) {
      const before=m[9];
      advance();
      assert.equal(m[10],1);
      assert.equal(m[33],0);
      assert.equal(m[76],1);
      trace.push(m.slice(64,80));
      if(m[9]===before || m[9]!==k) continue;
      const a=free[n],b=flat[n].subarray(k*16),v=a[3]+b[3];
      near(m[67],v);
      near(m[66]**3,v);
      for(const lane of [0,1,4,5]) near(v*m[64+lane],a[3]*a[lane]+b[3]*b[lane]);
      near(m[72],b[0]-a[0]);
      near(m[73],b[1]-a[1]);
      near(m[74],b[3]/v);
      // The rear of the wet neck stays put during the lateral pull.
      near(m[64]-m[77],a[0]-a[13]);
      near(m[65]-m[71],a[1]-a[7]);
      assert.ok(m[66]>a[2]+.5 && m[69]>0 && m[69]<a[5]);
      events.push(n+1);
    }
    assert.equal(m[9],k);
    free=trace;
  }
  assert.equal(events.length,path.length);
  assert.ok(m[66]>1.25*runner[2] && m[65]>230);
  return events;
}

// At the midpoint of a measured step, place a bead just inside the
// swept edge, then just outside. Neither endpoint intersects either bead.
function graze(hz,wind,radius,side) {
  const head=[300,80,10,.45,.5];
  start(hz,[head],{wind});
  while(m[65]<99 && m[29]<hz) advance();
  assert.ok(m[65]>=99);
  const x=m[64],y=m[65],r=m[66],ticks=m[29];
  advance();
  assert.equal(m[66],r);
  const dx=m[64]-x,dy=m[65]-y,length=Math.hypot(dx,dy);
  const reach=r+radius;
  const margin=(reach-Math.sqrt(reach**2-length**2/4))/2;
  for(const hit of [false,true]) {
    const offset=side*(reach+(hit?-margin:margin))/length;
    const bead=[x+dx/2+dy*offset,y+dy/2-dx*offset,radius,2.3,.5];
    for(const drops of [[head,bead],[bead,head]]) {
      start(hz,drops,{wind});
      for(let n=0;n<ticks;n++) advance();
      assert.equal(m[9],0);
      advance();
      assert.equal(m[9],Number(hit),`graze ${hz} Hz, wind ${wind}, radius ${radius}, side ${side}`);
      assert.equal(m[10],1);
      if(hit) {
        near(m[67],r**3+radius**3);
        assert.ok(m[74]>0 && Math.hypot(m[72],m[73])<=reach,'Detached lobes after grazing contact');
      }
    }
  }
}
// A second moving drop changes the swept line. Measure its free motion
// separately. Place it just inside or outside the closest approach while
// both endpoints remain clear, then release it in the actual shower.
function rollingGraze(hz,wind,side) {
  const head=[300,80,10,.45,.5],radius=6.5;
  start(hz,[head],{wind});
  while(m[65]<99 && m[29]<hz)advance();
  const x=m[64],y=m[65],r=m[66],ticks=m[29];
  advance();
  const ux=m[64]-x,uy=m[65]-y,reach=r+radius;
  for(const hit of [false,true]) {
    let bx=0,by=0,bead;
    for(let k=0;k<8;k++) {
      const dx=ux-bx,dy=uy-by,len=Math.hypot(dx,dy);
      const margin=(reach-Math.sqrt(reach**2-len**2/4))*.37;
      const off=side*(reach+(hit?-margin:margin))/len;
      bead=[x+dx/2+dy*off,y+dy/2-dx*off,radius,.24,.5];
      start(hz,[bead],{wind});
      advance();
      bx=m[64]-bead[0];by=m[65]-bead[1];
    }
    const ax=bead[0]-x,ay=bead[1]-y;
    assert(by>0 && Math.hypot(ax,ay)>reach && Math.hypot(ax+bx-ux,ay+by-uy)>reach);
    assert.equal(Math.hypot(ax+(bx-ux)/2,ay+(by-uy)/2)<reach,hit);
    start(hz,[head],{wind});
    for(let n=0;n<ticks;n++)advance();
    deposit(bead);advance();
    assert.equal(m[10],2);
    assert.equal(m[9],Number(hit),`moving graze ${hz} Hz, wind ${wind}, side ${side}`);
    if(hit) {
      near(m[67],r**3+radius**3);
      near(m[68]*m[67],hz*(ux*r**3+bx*radius**3));
      near(m[69]*m[67],hz*(uy*r**3+by*radius**3));
    }
  }
}
for(const hz of [30,60,120]) {
  console.log(hz+' Hz pickup ticks',pickups(hz));
  for(const wind of [-1,0,1]) for(const radius of [4,5.5,7])
    for(const side of [-1,1]) graze(hz,wind,radius,side);
  for(const wind of [-1,0,1]) for(const side of [-1,1])rollingGraze(hz,wind,side);
}

// Both pairs start on the next tick. A new deposit between steps must
// count as a third release without inflating the resting union count.
start(60,[250,260,277,287].map(x=>[x,150,5.1,.65,.5]));
advance();
assert.equal(m[33],2);
assert.equal(m[10],0);
deposit([450,70,10,.5,.5]);
advance();
assert.equal(m[10],3);
assert.equal(m[39],2);
console.log('Swept pickups, near misses and simultaneous releases passed');
