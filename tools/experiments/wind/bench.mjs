// Kernel timing only. Browser routes are local fixtures, no renderer or display.
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {measure,sha256} from './trace.mjs';
import {output} from './lab.mjs';

const root=new URL('../../../',import.meta.url);
const read=file=>fs.readFileSync(new URL(file,root));
const engine=process.argv[2]||'node';
const group=Number(process.env.GROUP||10);
const steps=Number(process.env.TICKS||720);
const repeats=Number(process.env.REPEATS||3);
const names=(process.env.VARIANTS||'original,folded,drift').split(',');
if (![steps,group,repeats].every(n=>Number.isSafeInteger(n)&&n>0) || steps<=120 || 120%group || steps%group)
  throw Error('Choose positive repeats, TICKS > 120 and GROUP dividing 120 and TICKS.');
const variants=names.map(name=>({name,bytes:[...read(new URL(name+'.wasm',output))]}));
const wind=JSON.parse(read('tests/fixtures/meadow-wind.json'));
const config={variants,group,steps,repeats,wind};
let version,samples;
if (engine==='node') {
  version=process.version;
  samples=await measure(config);
} else {
  const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
  const browser=await pw[engine].launch({executablePath:process.env.BROWSER_PATH});
  try {
    version=browser.version();
    const page=await browser.newPage();
    const trace='/tools/experiments/wind/trace.mjs';
    await page.route('**/*',route=>{
      const pathname=new URL(route.request().url()).pathname;
      if (pathname==='/') return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Wind trial</title>'});
      if ([trace,'/web/living/simulation.mjs'].includes(pathname))
        return route.fulfill({contentType:'text/javascript',body:read(pathname.slice(1))});
      return route.abort();
    });
    await page.goto('https://wind.test/');
    samples=await page.evaluate(async ({trace,config})=>(await import(trace)).measure(config),{trace,config});
  } finally {await browser.close();}
}
function quant(arr) {
  const sorted=arr.slice().sort((a,b)=>a-b);
  const percentile=q=>+sorted[Math.ceil(sorted.length*q)-1].toFixed(4);
  return {p50:percentile(.5),p95:percentile(.95),p99:percentile(.99),max:percentile(1)};
}
const summary=[];
for (const {name,bytes} of variants) {
  const rows=samples.filter(row=>row.name===name);
  const sha=await sha256(Uint8Array.from(bytes));
  for (const scope of engine==='node'&&rows[0].cpuSeeded.length?['wall','cpu']:['wall']) {
    const cold=scope==='wall'?'empty':'cpuEmpty',hot=scope==='wall'?'seeded':'cpuSeeded';
    summary.push({name,sha,scope,firstGroup:+rows[0][cold][0].toFixed(4),
      first120:quant(rows[0][cold]),painted120:quant(rows.flatMap(r=>r[hot].slice(0,120/group))),
      steady:quant(rows.flatMap(r=>r[hot].slice(120/group)))});
  }
}
const details={engine,version,group,steps,repeats,summary};
console.log(JSON.stringify(details,null,2));
fs.writeFileSync(new URL('timing-'+engine+'.json',output),JSON.stringify({...details,samples},null,2)+'\n');
