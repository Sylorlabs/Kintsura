// One Wasm instance, one resident grid. Never load the page or its scripts.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const directory = process.argv[2];
const {cols, rows, recipes, model, bindings=[]} = JSON.parse(fs.readFileSync(0, 'utf8'));
const {Simulation, STEP} = await import(pathToFileURL(path.resolve(directory, 'simulation.mjs')));
const {instance} = await WebAssembly.instantiate(fs.readFileSync(path.join(directory, 'app.wasm')), {});
const sim = new Simulation(instance.exports, cols, rows);

// Hit a cell centre even on a coarse grid with a very small brush.
const u = (Math.floor(cols / 2) + .5) / cols;
const v = (Math.floor(rows / 2) + .5) / rows;
const test = {cols, rows, at:[u,v], aspect:2, tool:'brush', hold_ticks:24,
  rest_ticks:24, sweep_ticks:12, from:[u / 2,v]};

function measure(recipe) {
  const id = recipe.kid;
  const r = sim.add(id, recipe);
  for (const b of bindings) if (b.id===id) sim.applyBinding(id,b.field,b.handler,b.initial);
  function run(ticks, pressure, from = u) {
    const x = i => from + (u - from) * (i / ticks);
    for (let i = 0; i < ticks; i++) {
      const stroke = pressure == null ? null : {u0:x(i), v0:v, u:x(i+1), v,
        aspect:test.aspect, pressure:pressure / 100, tool:0};
      if (r.awake || stroke || 'keep-time' in recipe) sim.step(r, STEP, stroke);
    }
    const {memory} = sim.sample(id, u, v);
    if (!Number.isFinite(memory)) throw Error('Non-finite memory for ' + id);
    return memory;
  }

  const sweep = run(test.sweep_ticks, 100, test.from[0]);
  const hold = {};
  for (const pressure of [10, 50, 75, 100]) {
    sim.reset(id);
    hold[pressure] = run(test.hold_ticks, pressure);
  }
  // Compare a light second contact and passive recovery from the same mark.
  const mark = sim.snapshot(id);
  const after_rest = run(test.rest_ticks, null);
  sim.restore(id, mark);
  const after_light = run(test.hold_ticks, 10);
  sim.remove(id);
  return {memory:{hold, sweep, after_rest, after_light},finish:r.recipe};
}

try {
  const samples=recipes.map(measure);
  const activations=[];
  if(model) {
    let value=model.initial;
    const update=instance.exports[model.handler];
    if(typeof update!=='function')throw Error('Missing model handler '+model.handler);
    for(const {id,action} of model.buttons){
      const before=value;
      value=update(before,action,1,0,0);
      activations.push({id,action,before,after:value});
    }
  }
  console.log(JSON.stringify({test,samples,activations}));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
