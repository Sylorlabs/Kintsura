// Repeatable decisions, including delayed GPU samples, timers and hard limits.
import assert from 'node:assert/strict';
import {PackingTrial,policies} from '../web/living/archimedes.mjs';
const {faithful,reference,economy}=policies;
function replay(cpu,gpu,options={},available=true,count=100) {
  const trial=new PackingTrial(options), queue=[];
  for(let n=0;n<=4*43;n++){
    const layout=trial.decide(faithful,1,count,1228800,available);
    const w=trial.windows.length-1;
    if (trial.sample) {
      trial.record(cpu[w],layout==='split'?313600:1235200);
      if(n%4===0)queue.push([n+2,trial.sample,gpu[w]]);
    }
    while (queue.length && queue[0][0]<=n){
      const [_,sample,ms]=queue.shift();
      if(ms>0) sample.gpu.push(ms);
    }
  }
  return trial;
}
const good=[1,.8,.7,1.1], weak=[1,.95,.94,1.05];
const trial=replay(good,good);
assert.equal(trial.chosen,'interleaved');
assert.deepEqual(trial.scores().map(s=>s.gpu),good);
assert.deepEqual(trial.scores().map(s=>s.bytes),[313600,1235200,1235200,313600]);
assert.equal(replay(weak,weak).chosen,'split');
assert.equal(replay(good,[1,.6,1.2,1]).chosen,'split');
assert.equal(replay(good,[1,.6,0,1]).reason,'insufficient timings');
assert.equal(replay(good,good,{},false).reason,'no GPU timer');
assert.equal(replay(good,good,{maxTrialUploadBytes:1228799}).reason,'trial transfer limit');
assert.equal(replay(good,good,{adaptive:false}).reason,'fixed');
assert.equal(replay(good,good,{priority:'transfer'}).reason,'smaller transfers');
assert.equal(replay(good,good,{priority:'smooth'}).chosen,'interleaved');
assert.equal(replay(good,good,{},true,15).windows.length,0);
assert.equal(trial.decide(faithful,2,100,1228800,true),'split');
assert.equal(trial.windows.length,1);
assert.equal(trial.decide(economy,2,100,1228800,true),'split');
assert.equal(trial.windows.length,0);
trial.options.packing='split';
assert.equal(trial.decide(reference,2,100,1228800,true),'interleaved');
assert.equal(trial.reason,'reference lock');
assert.equal(trial.decide(faithful,2,100,1228800,true),'split');
console.log('PASS • delayed timers, opposing trials, reference, fixed quality, limits, changed geometry');
