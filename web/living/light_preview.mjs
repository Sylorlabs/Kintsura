// Inspector only. Keep the old programs live until every context has
// successfully linked its replacement. Do not change the state or its clock.
import {link} from './renderer.mjs';

export function install(kit) {
  kit.previewLight=source=>{
    if (source!==null && (typeof source!=='string' || !source.length))
      throw new TypeError('Expected an optical preview from this project.');
    const next=source??undefined;
    if (kit.light===next) return;
    const pending=new Map();
    try {
      for (const layer of kit.layers) {
        const r=layer.renderer;
        if (!r || pending.has(r)) continue;
        if (!r.context || r.context.isContextLost())
          throw Error('Wait for WebGL 2 to become available before changing the light.');
        pending.set(r,link(r.context,next));
      }
      if (!pending.size && source!==null)
        throw Error('Scroll to a material before previewing its light.');
    } catch (e) {
      for (const [r,program] of pending) r.context.deleteProgram(program);
      throw e;
    }
    for (const [r,program] of pending) {
      // An optional pair variant belongs to the old light. Rebuild its
      // texture layout and link on demand, after the transaction succeeds.
      if (r.program===r.pairProgram) r.dropTextures();
      if (r.pairProgram) r.context.deleteProgram(r.pairProgram);
      r.pairProgram=null;
      r.failedPairs=false;
      const previous=r.standardProgram;
      r.program=r.standardProgram=program;
      r.light=next;
      r.bindUniforms();
      r.context.deleteProgram(previous);
    }
    kit.light=next;
    for (const layer of kit.layers) {
      layer.invalid=true;
      layer.trial.reset();
    }
    kit.wake();
  };
}
