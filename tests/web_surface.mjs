// Node 20+. Exercise the actual standalone export with a recording WebGL API.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL, fileURLToPath} from 'node:url';
import {studyMesh} from '../web/surface.mjs';

function fixture(n) {
  const b = new ArrayBuffer(8 + 10*n + (n < 65536 ? 6 : 12));
  const data = new DataView(b);
  data.setUint32(0,n,true);
  data.setUint32(4,3,true);
  data.setUint32(8+10*n,n-1,true);
  return b;
}
assert.equal(studyMesh(fixture(65535)).wide,false);
assert.equal(studyMesh(fixture(65536)).wide,true);
assert.equal(studyMesh(fixture(65537)).indices.byteOffset % 4,2);
assert.throws(() => studyMesh(fixture(300001)), /counts/);
assert.throws(() => studyMesh(fixture(3).slice(1)), /counts/);
const bad = fixture(3);
new DataView(bad).setUint16(38,3,true);
assert.throws(() => studyMesh(bad), /outside/);

const assets = process.argv[2];
if (!assets) throw Error('Supply the study directory as argument');
const root = fileURLToPath(new URL('../',import.meta.url));
const dir = mkdtempSync(join(tmpdir(),'surface-'));
try {
  execFileSync('python3',[join(root,'tools/export_surface.py'),assets,dir]);
  const {mountStudy} = await import(pathToFileURL(join(dir,'surface.mjs')));
  const calls = [];
  const gl = new Proxy({
    getContextAttributes: () => ({depth:true}), drawingBufferWidth:801, drawingBufferHeight:600,
    getError: () => 'NO_ERROR', getUniformLocation: (_,name) => name
  }, {get(object,key) {
    if (key in object) return object[key];
    if (/^[A-Z_]+$/.test(key)) return key;
    return (...args) => { calls.push([key,...args]); return {}; };
  }});
  const canvas = Object.assign(new EventTarget(),{
    getContext: key => key === 'webgl2' && gl, clientWidth:801, clientHeight:600, style:{}
  });
  globalThis.window = Object.assign(new EventTarget(),{devicePixelRatio:1});
  globalThis.document = Object.assign(new EventTarget(),{baseURI:pathToFileURL(dir+'/')});
  globalThis.IntersectionObserver = globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  let pending;
  globalThis.requestAnimationFrame = fn => { assert(!pending); pending=fn; return 1; };
  globalThis.cancelAnimationFrame = () => { pending=null; };
  function paint() { const fn=pending; pending=null; fn(); }
  const fetches = [];
  globalThis.fetch = async url => {
    const name = url.pathname.split('/').at(-1);
    const bytes = readFileSync(url);
    fetches.push(name);
    assert.deepEqual(bytes,readFileSync(join(assets,name)));
    return new Response(bytes);
  };
  const list = key => calls.filter(row => row[0] === key);
  const view = await mountStudy(canvas);
  paint();
  assert.equal(fetches.length,7);
  assert.deepEqual(list('shaderSource').map(row => row[2]),
    ['vert','frag'].map(ext => readFileSync(join(root,'render/surface.'+ext),'utf8')));
  assert.deepEqual(list('frontFace')[0],['frontFace','CW']);
  assert.deepEqual(list('depthFunc')[0],['depthFunc','LESS']);
  assert(list('enable').some(row => row[1] === 'DEPTH_TEST'));
  assert.equal(list('bufferData').length,14);
  function expected(name) {
    const bytes = readFileSync(join(assets,name+'.bin'));
    return ['drawElements','TRIANGLES',bytes.readUInt32LE(4),
      bytes.readUInt32LE(0) >= 65536 ? 'UNSIGNED_INT':'UNSIGNED_SHORT',0];
  }
  assert.deepEqual(list('drawElements'),[expected('cranium')]);
  calls.length=0;
  view.rotate(0.3,0);
  view.set({layer:'open'});
  paint();
  assert.equal(list('clear').length,1);
  assert.deepEqual(list('drawElements'),['base','left','right','cortex','hind'].map(expected));
  assert.equal(list('bufferData').length,0);
  calls.length=0;
  view.set({layer:'cutaway'});
  paint();
  assert.deepEqual(list('scissor').map(row => row.slice(1)),[
    [0,0,801,600],[0,0,401,600],[401,0,400,600],[401,0,400,600]
  ]);
  assert.throws(() => view.set({pitch:NaN}));
  canvas.dispatchEvent(new Event('webglcontextlost',{cancelable:true}));
  view.set({layer:'cast'});
  assert(!pending);
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  paint();
  assert.equal(fetches.length,7);
  assert.deepEqual(list('drawElements').at(-1),expected('cast'));
  view.set({layer:'brain'});
  view.destroy();
  view.destroy();
  assert(!pending);
  assert.equal(list('deleteBuffer').length,14);
  assert.equal(list('deleteVertexArray').length,7);
  fetches.length=0;
  const controller = new AbortController();
  const one = await mountStudy(canvas,{layers:['skull'],signal:controller.signal});
  assert.deepEqual(fetches,['cranium.bin']);
  assert.throws(() => one.set({layer:'open'}));
  controller.abort();
  assert(!pending);
  console.log('PASS standalone study, shader identity, full index streams, depth, cuts, scheduling and cleanup');
} finally {
  rmSync(dir,{recursive:true,force:true});
}
