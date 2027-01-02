// Exercise the static export in a directory with no source tree or web page.
// Usage: node tests/web_export.mjs ../luna-input
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {realpathSync,mkdtempSync, readFileSync, rmSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const assets=process.argv[2];
if(!assets) throw Error('Supply a directory containing the licensed study meshes');
const root=fileURLToPath(new URL('../',import.meta.url));
const temp=realpathSync(mkdtempSync(join(tmpdir(),'zk kit ')));
const dest=join(temp,'nested','kit');
const script=join(root,'tools','legacy.sh');
const args=['export-web',assets,dest];
const bytes=p=>readFileSync(join(dest,p));
try {
  execFileSync(script,args);
  assert.equal(existsSync(join(dest,'index.html')),false);
  assert.deepEqual(bytes('credits.txt'),readFileSync(join(assets,'credits.txt')));
  const entry=pathToFileURL(join(dest,'materials.mjs'));
  const kit=await import(entry);
  for(const key of ['mountMaterial','mountPaint','mountControls','mountTouch']) assert.equal(typeof kit[key],'function');
  const ids=['glass','water','lava','fur','clay','sand','turf','molasses','head'];
  assert.deepEqual(kit.materials.map(m=>m.id),ids);
  for(const m of kit.materials){
    const file=new URL(m.thumbnail);
    assert.equal(file.href,new URL('./materials/assets/'+m.id+'-small.webp',entry).href);
    assert.equal(readFileSync(file).toString('ascii',8,12),'WEBP');
  }
  for(const name of ['water','lava','glass','terrain','head','finish']){
    await import(new URL('./materials/'+name+'.mjs',entry));
  }
  const {readFinish}=await import(new URL('./materials/syrup.mjs',entry));
  for(const name of ['molasses','gel','emerald','enamel','coral','graphite']){
    const data=bytes('materials/assets/'+name+'.kint');
    assert(readFinish(data).motion.viscosity>0);
    assert.throws(()=>readFinish(data.subarray(1)));
    const baked=join(root,'out',name+'.kint');
    if(existsSync(baked)) assert.deepEqual(data,readFileSync(baked),'finish drift '+name);
  }
  const generated=execFileSync(process.execPath,[join(root,'tools/flow-web.js')],{encoding:'utf8'});
  const solver=bytes('materials/flow.mjs').toString();
  assert.equal(solver,generated.replace("(() => {\n","").replace("window.Flow = {Field, defaults};\n})();","export {Field, defaults};"));
  const original=bytes('materials.mjs');
  assert.notEqual(spawnSync(script,args).status,0);
  assert.deepEqual(bytes('materials.mjs'),original);
  console.log('PASS relocatable exports, entry points, attribution, fluid data and overwrite guard');
} finally {
  rmSync(temp,{recursive:true,force:true});
}
