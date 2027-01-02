// Same geometry, history, step order and 600-tick wind recording as tests/site_bench.mjs.
import {Simulation, STEP} from '../../../web/living/simulation.mjs';

export async function sha256(data) {
  const hash=await crypto.subtle.digest('SHA-256',data);
  return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
}

// Fixed-tick host clock, cross-checked by tests/site_ticks.mjs and tests/site_bench.mjs.
export const pins={
  120:'c6915eed27965001d750572f96711ca59fed5fb4689d643ae68066d41213b93e',
  720:'6ffe340680f30c9d5d9954f92dbed87d68b45c174050729063d3c85902025e38',
  7200:'69a9654cb415d9de93b2b1236d770317aff6c1d5996148908c348437a1afa9dc'
};

export function meadow(module,wind,scalar=false) {
  const sim=new Simulation(new WebAssembly.Instance(module).exports);
  if (scalar) sim.batched=false;
  sim.reserve(100);
  const controls=Array.from({length:100},(_,n)=>sim.add(String(n+1)));
  const aspect=121/65;
  function history() {
    for (const [n,r] of controls.entries()) for (let j=0;j<12;j++) {
      const u=.15+((n*37+j)%67)*.01,v=.15+((n*43+j)%71)*.01;
      sim.step(r,STEP,{u0:u-.01,v0:v-.01,u,v,aspect,pressure:.24+n*.007,tool:j<4?1:0},.28+n*.006);
    }
  }
  function tick(step) {
    const t=step%600,cycle=Math.floor(step/600),gust=wind[t];
    let k=-1,contact=null;
    if (t<300) {
      const a=t<150?t:299-t,row=Math.floor(a/15),col=(row+cycle*3)%10;
      k=row*10+col;
      const u=.05+.06*(a%15),v=.18+.04*(a%15),s=t<150?1:-1;
      contact={u0:u-s*.06,v0:v-s*.04,u,v,aspect,pressure:.79,tool:0};
    } else if (t>=326 && t<356) {
      k=(cycle*23+71)%100;
      contact={u0:.56,v0:.53,u:.56,v:.53,aspect,pressure:1,tool:0};
    }
    for (let n=0;n<100;n++) sim.step(controls[n],STEP,k===n?contact:null,(.36+n*.0061)*gust);
  }
  function fingerprint(count) {
    if (sim.steps!==count*100 || controls.some(r=>r.version!==count || !r.awake))
      throw Error('Missing control or update');
    if (new Set(controls.map(r=>r.read[0])).size!==100) throw Error('Expected 100 distinct histories');
    const data=new Float64Array(100*sim.size);
    for (let i=0;i<100;i++) data.set(controls[i].read,i*sim.size);
    return sha256(data);
  }
  return {sim,controls,history,tick,fingerprint};
}

export async function measure({variants,wind,group,steps,repeats}) {
  if (await sha256(Float64Array.from(wind))!=='34b557710fa7d1cc1df4406c5a5cfb11d0b4a8eb2b21f4bd1316e02514aa15c7')
    throw Error('Wrong wind fixture');
  const cpu=globalThis.process?.threadCpuUsage;
  const samples=[];
  for (let pass=0;pass<repeats;pass++) {
    const cases=[];
    for (let i=0;i<variants.length;i++) {
      const {name,bytes}=variants[(i+pass)%variants.length];
      const data=Uint8Array.from(bytes);
      const start=performance.now();
      const module=new WebAssembly.Module(data);
      const field=meadow(module,wind);
      const setup=performance.now()-start;
      const result={name,pass,setup,empty:[],seeded:[],cpuEmpty:[],cpuSeeded:[],digests:[]};
      samples.push(result);
      cases.push({field,module,result});
    }
    // The first pass starts with newly instantiated modules and empty fields.
    // Restart on independent, painted histories for the pinned workload.
    for (const seeded of [false,true]) {
      if (seeded) for (const entry of cases) {
        entry.field=meadow(entry.module,wind);
        entry.field.history();
      }
      const ticks=seeded?steps:120;
      for (let t=0;t<ticks;t+=group) {
        for (let i=0;i<cases.length;i++) {
          const {field,result}=cases[(i+t/group)%cases.length];
          const before=cpu?.();
          const start=performance.now();
          for (let j=t;j<t+group;j++) field.tick(j);
          const elapsed=performance.now()-start;
          const usage=cpu?.(before);
          (seeded?result.seeded:result.empty).push(elapsed/group);
          if (usage) (seeded?result.cpuSeeded:result.cpuEmpty).push((usage.user+usage.system)/1000/group);
        }
        const count=t+group;
        if (count===ticks || count===120) {
          const digests=await Promise.all(cases.map(async ({field,result})=>{
            const digest=await field.fingerprint(count+(seeded?12:0));
            result.digests.push(digest);
            return digest;
          }));
          if (new Set(digests).size!==1 || (seeded && pins[count] && digests[0]!==pins[count]))
            throw Error('State mismatch at '+count+' ticks '+JSON.stringify(digests));
        }
      }
    }
  }
  return samples;
}
