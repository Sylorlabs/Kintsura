// node tests/water_physics.mjs out/loupe-site/app.wasm
// All updates run in the built application's Sylor kernel.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Simulation, STEP} from '../web/living/simulation.mjs';

const module=new WebAssembly.Module(readFileSync(process.argv[2]));
function pool({cols=65,rows=33,wind=0,recovery=1,kind=4,scalar=false}={}) {
  const wasm=new WebAssembly.Instance(module).exports;
  assert.equal(typeof wasm.living_water_surface,'function','Rebuild the CLI and site together');
  const sim=new Simulation(wasm,cols,rows);
  if (scalar) sim.batched=false;
  const record=sim.add('water',{kind,wind,recovery,radius:.14});
  const value=(x,y)=>record.read[8*((Math.floor(rows/2)+y)*cols+Math.floor(cols/2)+x)+1];
  function tick(contact=null,dt=STEP) {
    sim.step(record,dt,contact);
    let level=0;
    for (let i=1;i<record.read.length;i+=8) {
      const z=record.read[i];
      assert(Math.abs(z)<=1,'Surface exceeded its amplitude bound');
      level+=z;
    }
    assert(Math.abs(level)<1e-9,'The mean water level changed');
  }
  return {sim,record,value,tick};
}
const tap={u0:.5,u:.5,v0:.5,v:.5,aspect:1.625,pressure:.75,tool:0};

// Physical distances are 0.20, 0.40 and 0.60 control heights. The last
// two probes check a transverse and an oblique path to the 0.40 ring.
for (const hz of [30,60,120]) {
  const {tick,value}=pool();
  const probes=[[8,0],[16,0],[24,0],[0,13],[12,9]].map(([x,y])=>({x,y,peak:0,frame:0}));
  for (let i=0;i<hz*.4;i++) {
    tick(i<hz/15?tap:null,1/hz);
    for (const p of probes) {
      const z=value(p.x,p.y);
      if (z<p.peak) { p.peak=z; p.frame=i+1; }
    }
  }
  const times=probes.map(p=>p.frame);
  assert(probes.every(p=>p.peak<-.012),'Wave dissipated before reaching the far probe');
  const speed=.4*hz/(times[2]-times[0]);
  assert(speed>1.8 && speed<2.2,'Crest speed changed with frame rate');
  assert(Math.abs(times[1]-times[3])<=1 && Math.abs(times[1]-times[4])<=1,
    'Wave warped into an ellipse or diamond');
  console.log(hz+' Hz, first crest at ticks',times,'speed',speed.toFixed(3),'heights/s');
}

// Remove the ambient swells from each run. Reversing the current must
// transport the same tap in the opposite direction.
for (const wind of [-1,0,1]) {
  const a=pool({wind}),b=pool({wind});
  for (let i=0;i<18;i++) { a.tick(i<3?tap:null); b.tick(); }
  let energy=0,moment=0;
  for (let y=-16;y<=16;y++) for (let x=-32;x<=32;x++) {
    const q=(a.value(x,y)-b.value(x,y))**2;
    energy+=q;
    moment+=q*x;
  }
  const offset=moment/energy;
  assert(wind===0?Math.abs(offset)<1e-10:offset*wind>1.5,'Current failed to carry the wake');
  console.log('Wind',wind,'wave centre shifted',offset.toFixed(3),'columns');
}

// Reverse a single swipe across the centre. The swept area is identical,
// but the stroke must lift water ahead and drive a return flow at the
// sides. A positive bendY denotes a depression, so the crest is negative.
function swipe(hz,dx,dy,wind=0) {
  const {tick,record,value}=pool({wind});
  const x=dx/(2*hz*tap.aspect),y=dy/(2*hz);
  tick({...tap,u0:.5-x,v0:.5-y,u:.5+x,v:.5+y},1/hz);
  let pressure=0;
  for (let i=0;i<record.read.length;i+=8) pressure+=record.read[i];
  const side=value(2,5)-value(-2,5);
  for (let j=1;j<hz/20;j++) tick(null,1/hz);
  return {pressure,side,x:value(3,0)-value(-3,0),y:value(0,3)-value(0,-3)};
}
for (const hz of [30,60,120]) {
  const still=swipe(hz,0,0),right=swipe(hz,5,0),left=swipe(hz,-5,0),down=swipe(hz,0,5);
  for (const s of [right,left,down])
    assert(Math.abs(s.pressure/still.pressure-1)<.01,'Fast strokes multiplied the normal load');
  assert(right.x<-.02 && left.x>.02 && down.y<-.02,'Stroke lost its direction');
  assert(right.side>.01 && left.side<-.01,'Missing return flow');
  assert(Math.abs(right.x+left.x)+Math.abs(right.y)+Math.abs(down.x)<1e-8,'Asymmetric wake');
}
// A stroke just below wave speed can outrun an opposing current.
const oppose=swipe(60,1.9,0,-1).side-swipe(60,0,0,-1).side;
const follow=swipe(60,1.9,0,1).side-swipe(60,0,0,1).side;
assert(oppose>.005 && Math.abs(follow)<.002,'Wake ignored the current');

// A fast drag must leave a trail *outside* the wetted strip, with no
// ongoing contact required. The scalar adapter, a restored instance and
// the continuously resident batch must agree on every lane and wake bit.
const a=pool(),b=pool({scalar:true}),c=pool();
const x=i=>.15+.70*i/15;
let wake=0,idle=0;
for (let i=1;i<=300;i++) {
  const stroke=i<=15?{...tap,u0:x(i-1),u:x(i)}:null;
  a.tick(stroke); b.tick(stroke);
  if (i===15) {
    c.sim.restore('water',a.sim.snapshot('water'));
    a.sim.park(a.record);
  } else if (i>15) c.tick();
  assert.deepEqual(a.record.read,b.record.read,'Scalar path at tick '+i);
  assert.equal(a.record.awake,b.record.awake);
  if (i>15) {
    assert.deepEqual(a.record.read,c.record.read,'Restored path at tick '+i);
    assert.equal(a.record.awake,c.record.awake);
  }
  if (i>15 && i<30) wake=Math.max(wake,Math.abs(a.value(-8,8)));
  if (!a.record.awake) { idle=i; break; }
}
assert(wake>.025 && idle>30,'Missing wake or failure to settle');
console.log('Wake beyond stroke',wake.toFixed(4),'asleep at tick',idle);

// Keep the high spatial frequencies active across a change of cadence.
// An earlier variable wave speed pumped this mode even after release.
const dense=pool({cols:120,rows:80,recovery:.1});
for (let i=0;i<280;i++)
  dense.tick(i<3?{...tap,aspect:1.5}:null,i%2?STEP:2*STEP);
assert(!dense.record.awake,'Alternating 30/60 Hz amplified a grid mode');
console.log('Water travel, advection, scalar replay, restore, conservation and sleep passed');
