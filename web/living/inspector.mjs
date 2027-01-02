// Development-only. No inspector listeners, routes or source files ship in
// a static release. This tool uses the same public controls as the application.
import {fields,finish} from './simulation.mjs';

async function edit(action,data={}) {
  const r=await fetch('/__kit/'+action,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(data)});
  const result=await r.json();
  if (!r.ok) throw Object.assign(Error(result.error),{status:r.status});
  return result;
}
const ranges={...fields,backing_roughness:[0,1,.01,'Base roughness','Roughness of the surface underneath.']};
const ms=n=>n==null?'—':n===0?'below timer resolution':n.toFixed(3)+' ms';
const kib=n=>(n/1024).toFixed(1)+' KiB';

// The original app owns its model handlers and input callbacks. The physics
// functions (including any bridge) must all use the same linear memory.
async function kernel(binary,original) {
  const bytes=Uint8Array.from(atob(binary),c=>c.charCodeAt(0));
  const {instance}=await WebAssembly.instantiate(bytes,{});
  const exports={...original};
  for (const key of ['memory','advance_surface','living_touch','living_brush','living_awake','living_step',
                     'living_apply','living_impulse','living_water_surface','living_contact','living_bridge',
                     'living_precipitate','living_beads']) {
    if ((key==='living_precipitate'||key==='living_beads') && !(key in original)) continue;
    if (typeof original[key]!==typeof instance.exports[key]) throw Error('The law changed its interface. Refresh the project.');
    if (key in original) exports[key]=instance.exports[key];
  }
  return Object.freeze(exports);
}

function install(kit,next) {
  const {sim}=kit;
  if (next===sim.wasm) return;
  const memory=next.memory, previous=sim.wasm.memory.buffer;
  const extra=previous.byteLength-memory.buffer.byteLength;
  if (extra>0) memory.grow(Math.ceil(extra/65536));
  new Uint8Array(memory.buffer).set(new Uint8Array(previous));
  // Copy synchronously, after compilation. No animation frame can run
  // between copying both sides of every slot and rebinding its public record.
  sim.wasm=kit.wasm=next;
  for (const record of sim.instances.values()) {
    if (record.index!==-1) sim.bind(record,memory.buffer);
    record.awake=true;
  }
  kit.wake();
}

export async function inspect(kit) {
  const signal=kit.signal;
  const link=document.createElement('link');
  link.rel='stylesheet';link.href=new URL('./inspector.css',import.meta.url);
  document.head.append(link);
  const root=document.createElement('aside');
  root.className='kt-inspector';
  root.setAttribute('aria-label','Kintsura inspector');
  root.innerHTML='<button type="button" class="kt-open">Inspect</button>'+
    '<div class="kt-drawer" hidden><div class="kt-row"><b>Kintsura</b><button class="kt-hide" aria-label="Close inspector">×</button></div>'+
    '<label>Live control<select class="kt-target"></select></label>'+
    '<div class="kt-row"><button class="kt-pick">Pick from page</button><button class="kt-clear">Revert preview</button></div>'+
    '<p class="kt-stats"></p><details><summary>Source and starting values</summary><code class="kt-origin"></code></details>'+
    '<div class="kt-modes" hidden><button class="kt-finish-tab">Finish</button><button class="kt-law-tab">Physical law</button>'+
    '<button class="kt-light-tab">Lighting</button></div>'+
    '<section class="kt-law" hidden><p class="kt-law-scope"></p><div class="kt-parameters"></div>'+
    '<p class="kt-law-status" role="status"></p></section>'+
    '<div class="kt-finish"><div class="kt-fields"></div>'+
    '<details><summary>Coating and brush</summary><div class="kt-advanced"></div></details></div>'+
    '<div class="kt-row"><button class="kt-record">Record stroke</button><button class="kt-replay">Replay</button></div>'+
    '<p class="kt-playback"></p>'+
    '<label class="kt-save-scope">Save to site.syl<select class="kt-scope"><option value="local">Only this control</option>'+
    '<option value="shared">Shared recipe</option></select></label>'+
    '<div class="kt-row"><button class="kt-preview">Review change</button><button class="kt-undo">Undo save</button></div>'+
    '<output role="status"></output><pre hidden></pre><button class="kt-save" hidden>Apply reviewed change</button>'+
    '<button class="kt-refresh">Rebuild and reload from disk</button></div>';
  document.body.append(root);
  const el=selector=>root.querySelector(selector);
  const drawer=el('.kt-drawer'),target=el('.kt-target'),scope=el('.kt-scope');
  const output=el('output'),patch=el('pre'),save=el('.kt-save'),undo=el('.kt-undo');
  const initial=new Map(), inputs=new Map(), known=new Map();
  let source=await edit('info'),draft,selected,picking=false,timer,recording=null;
  if (signal.aborted || !kit.controls.size) {root.remove();link.remove();return;}
  const original=kit.wasm, status=el('.kt-law-status');
  let endReplay, before=null, lastReplay=null, savedKernel=original, savedLight=null, tuning=null, busy=false;
  let generation=0, delay, pending=false, active={}, desired={}, expected=null, rendered;

  function description(kind,id=selected) {
    const spec=source[kind];
    if (!spec) return null;
    const light=kind==='light', tag=kit.controls.get(id)?.record.recipe.kind>>8;
    const controls=[...kit.controls];
    const fields=spec.fields.filter(f=>!light || f.tags.includes(tag)).map(f=>({
      ...structuredClone(f),saved:f.default,
      current:tuning===kind && Object.hasOwn(active,f.name)?active[f.name]:f.default,
      ...(light?{affected:controls.filter(([,item])=>f.tags.includes(item.record.recipe.kind>>8)).map(([id])=>id)}:{})
    }));
    const affected=light?[...new Set(fields.flatMap(f=>f.affected))]:
      controls.filter(([,item])=>!spec.tagged || item.record.recipe.kind>>8).map(([id])=>id);
    return {...spec,fields,affected,applies:affected.includes(id),pending:tuning===kind && pending};
  }
  function cancelPlayback() {
    const item=known.get(selected)?.item;
    if (item?.play) {
      item.play=null;
      endReplay?.(null);
      endReplay=null;
      el('.kt-playback').textContent='Replay stopped. Replay again to compare.';
    }
  }
  function restorePreview() {
    generation++;
    clearTimeout(delay);
    if (kit.wasm!==savedKernel) cancelPlayback();
    install(kit,savedKernel);
    if (source.light) kit.previewLight(savedLight);
    pending=false;expected=null;desired={};active={};
    status.textContent='';
    cancelPatch();
    renderParameters();
  }
  function revert(kind) {
    if (busy) throw Error('Wait for the rebuild to finish.');
    if (tuning===kind) restorePreview();
    return description(kind);
  }
  // A model may publish between any two inspector actions, including while
  // a change is under review. Never include its fields in either direction.
  function changesFor(id,reset=false) {
    const item=kit.item(id), saved=initial.get(id), current=item.record.recipe;
    return Object.fromEntries(Object.keys(current)
      .filter(key=>!item.bindings?.has(key) && saved[key]!==current[key])
      .map(key=>[key,reset?saved[key]:current[key]]));
  }
  function resetFinish(id) {
    const changes=changesFor(id,true);
    if (Object.keys(changes).length) kit.configure(id,changes);
  }
  function mode(kind) {
    if (busy) throw Error('Wait for the rebuild to finish.');
    if (kind && !source[kind]?.fields.length) {
      const file=kind==='light'?'shade.syl':'rule.syl';
      throw Error(source[kind]?.error||'Add @tune parameters in '+file+' first.');
    }
    if (tuning!==kind) {
      if (tuning) restorePreview();
      else {resetFinish(selected);select(selected,false);}
    }
    tuning=kind;
    el('.kt-finish').hidden=el('.kt-save-scope').hidden=!!kind;
    el('.kt-law').hidden=!kind;
    el('.kt-law-tab').setAttribute('aria-pressed',String(kind==='law'));
    el('.kt-light-tab').setAttribute('aria-pressed',String(kind==='light'));
    el('.kt-finish-tab').setAttribute('aria-pressed',String(!kind));
    cancelPatch();
    renderParameters();
  }
  function renderParameters() {
    el('.kt-law-tab').hidden=!source.law?.fields.length;
    el('.kt-light-tab').hidden=!source.light?.fields.length;
    el('.kt-modes').hidden=el('.kt-law-tab').hidden && el('.kt-light-tab').hidden;
    if (!tuning || !kit.controls.has(selected)) return;
    const spec=description(tuning), light=tuning==='light';
    const affected=spec.affected.join(', ')||'none';
    el('.kt-law-scope').textContent=light?
      (spec.applies?'Shared shade.syl · '+affected:'This control has no tagged lighting parameters.') :
      (spec.applies?'Shared rule.syl · ':'This control is untagged. Use ui.tagged(f, 1) in its recipe. ')+
      (spec.tagged?'Tagged controls':'Controls')+' · '+affected;
    const key=[source.revision,tuning,light?selected:''].join('/');
    const container=el('.kt-parameters');
    if (rendered===key) {
      // Preserve keyboard focus, pointer capture and open source disclosures.
      container.querySelectorAll('label').forEach((label,i)=>{
        const f=spec.fields[i];
        const input=label.querySelector('input');
        input.value=Object.hasOwn(desired,f.name)?desired[f.name]:f.current;
        label.querySelector('b').textContent=input.value+' '+f.unit;
      });
      return;
    }
    rendered=key;
    container.replaceChildren();
    for (const f of spec.fields) {
      const label=document.createElement('label'), input=document.createElement('input');
      const value=document.createElement('b'), help=document.createElement('small');
      const report=v=>value.textContent=v+' '+f.unit;
      label.append(f.name,value,input,help);
      Object.assign(input,{type:'range',min:f.min,max:f.max,step:f.step,value:Object.hasOwn(desired,f.name)?desired[f.name]:f.current});
      input.setAttribute('aria-label',f.name);
      report(input.value);
      help.textContent=[f.help,f.min+' to '+f.max+' · step '+f.step+' · saved '+f.saved].filter(Boolean).join('\n');
      input.addEventListener('input',()=>{
        report(input.value);
        desired={...desired,[f.name]:input.valueAsNumber};
        pending=true;
        generation++;
        cancelPatch();
        status.textContent='Release to preview '+f.file+'…';
        clearTimeout(delay);
        delay=setTimeout(()=>preview(tuning,desired).catch(message),200);
      });
      const details=document.createElement('details'),summary=document.createElement('summary');
      summary.textContent=f.file+' · line '+f.line+' · '+f.function;
      const code=document.createElement('code');
      code.textContent=['let '+f.name+': f64 = '+f.expression+';',
        ...f.uses.map(use=>'L'+use.line+'  '+use.expression)].join('\n');
      details.append(summary,code);
      container.append(label,details);
    }
  }
  async function preview(kind,patch) {
    if (busy) throw Error('Wait for the rebuild to finish.');
    if (!patch || typeof patch!=='object' || Array.isArray(patch)) throw TypeError('Pass named numeric parameters.');
    const fields=description(kind)?.fields||[];
    for (const [name,value] of Object.entries(patch))
      if (!fields.some(f=>f.name===name) || !Number.isFinite(value)) throw Error('Unknown or invalid '+kind+' parameter '+name);
    if (tuning!==kind) mode(kind);
    const values={...desired,...patch};
    const changes=Object.fromEntries(fields.filter(f=>Object.hasOwn(values,f.name)&&values[f.name]!==f.default)
      .map(f=>[f.name,values[f.name]]));
    if (!Object.keys(changes).length) return revert(kind);
    const token=++generation;
    clearTimeout(delay);
    cancelPatch();
    desired=changes;pending=true;
    status.textContent='Compiling '+fields[0].file+'…';
    try {
      const result=await edit('audition',{revision:source.revision,scope:kind,changes});
      const next=kind==='law'?await kernel(result.wasm,original):result.fragment;
      if (token!==generation||signal.aborted) return;
      if (kind==='light') kit.previewLight(next);
      else {cancelPlayback();install(kit,next);}
      active=changes;expected=result.expected;
      status.textContent=(kind==='light'?'Live lighting':'Live Wasm')+' preview · unsaved. Replay to compare.';
    } catch(e) {
      if (token!==generation||signal.aborted) return;
      desired={...active};
      status.textContent='Kept the previous '+kind+'. '+e.message;
      throw e;
    } finally {
      if (token===generation) {pending=false;renderParameters();}
    }
    return description(kind);
  }
  function cancelPatch() {
    draft=null;patch.hidden=save.hidden=true;output.textContent='';
    undo.disabled=!source.canUndo;
  }
  function message(error) {
    cancelPatch();
    output.textContent=error.message;
    if(error.status===409) output.scrollIntoView({block:'nearest'});
  }
  const strandColor=(recipe,key)=>(key==='root_color'||key==='tip_color') &&
    ((recipe.kind&255)===0 || (recipe.kind&255)===5);
  function describe(id=selected) {
    const item=kit.item(id), saved=initial.get(id), f=item.record.recipe;
    const origin=source.origins[id];
    return {id,label:item.el.textContent.trim(),law:description('law',id),light:description('light',id),
      origin:origin?structuredClone(origin):null,
      visible:item.visible,steps:item.record.version,memory:kit.sim.fraction(id),
      rainfall:kit.rainfall(id),
      fields:[...inputs.keys()].filter(name=>(f[name]!=null || strandColor(f,name)) && (name!=='backing_roughness'||item.bindings?.has(name)))
        .map(name=>({name,current:f[name]??null,saved:saved[name]??null,
        ...(item.bindings?.has(name)?{binding:item.bindings.get(name),readOnly:true}:{}),
        source:origin?.fields?.[name]||null,
        ...(ranges[name]?{min:ranges[name][0],max:ranges[name][1],step:ranges[name][2],
          label:ranges[name][3],help:ranges[name][4]}:{format:'#RRGGBB'})}))};
  }
  function sourceInfo(id) {
    const {origin:o,fields}=describe(id);
    const rows=o?[o.file+' · line '+o.line+' · '+o.expression,
      ...(o.recipeLine?['Recipe starts on line '+o.recipeLine]:[])]:['Generated control · edit in Sylor'];
    for(const {name,saved,source} of fields) rows.push(
      name+' = '+(saved??'Natural')+(source?'  (line '+source.line+' · '+source.expression+')':'  (inherited)'));
    el('.kt-origin').textContent=rows.join('\n');
  }
  function renderFinish(boundOnly=false) {
    const item=kit.controls.get(selected);
    if (!item) return;
    for (const [key,input] of inputs) {
      const handler=item.bindings?.get(key), value=item.record.recipe[key];
      if (boundOnly && !handler) continue;
      const label=input.parentElement;
      label.hidden=(value==null && !strandColor(item.record.recipe,key)) || (key==='backing_roughness' && !handler);
      if (label.hidden) continue;
      input.disabled=!!handler;
      if (handler) input.step='any';
      else if (ranges[key]) input.step=ranges[key][2];
      input.value=value??item.record.recipe.tint;
      label.querySelector('b').textContent=String(handler?Number(value.toFixed(6)):(value??'Natural'));
      if (!boundOnly) label.querySelector('small').textContent=handler?
        'Read only. The Sylor function '+handler+' sets this value.':input.dataset.help;
    }
  }
  kit.root.addEventListener('kintsura:change',()=>renderFinish(true),{signal});
  function deselect() {
    if (tuning==='light') restorePreview();
    if (kit.recording) stop();
    known.get(selected)?.item.el.classList.remove('kt-selected');
    cancelPlayback();
    if (kit.controls.get(selected)===known.get(selected)?.item) resetFinish(selected);
    before=null; recording=null;lastReplay=null;
    selected=null;
    cancelPatch();
  }
  // Kit calls this after reconciling a dynamic list and publishing models.
  // A replacement with the same ID still needs a new starting recipe.
  function refresh() {
    if (selected && known.get(selected).item!==kit.controls.get(selected)) deselect();
    let changed=false;
    for (const id of known.keys()) if (!kit.controls.has(id)) {
      initial.delete(id);known.delete(id);changed=true;
    }
    for (const [id,item] of kit.controls) {
      const previous=known.get(id);
      if (previous?.item!==item) {
        initial.set(id,finish(item.el.dataset));
        changed=true;
      } else if (selected===id) {
        if (draft && !tuning && Object.keys(draft.changes).some(key=>item.bindings?.has(key))) cancelPatch();
        renderFinish();
        sourceInfo(id);
      }
      known.set(id,{item});
    }
    if (!changed) return;
    target.replaceChildren();
    for (const [id,item] of kit.controls) target.add(new Option(item.el.textContent.trim()+' · '+id,id));
    root.hidden=!target.length;
    document.body.classList.toggle('kt-editing',!drawer.hidden && !root.hidden);
    if (!selected && target.length) select(target.value,false);
    else if (selected) {target.value=selected;renderParameters();}
  }
  function select(id,scroll=true) {
    const current=kit.item(id);
    if (selected && selected!==id) deselect();
    selected=target.value=id;
    if (!drawer.hidden) current.el.classList.add('kt-selected');
    el('.kt-playback').textContent='';
    if (scroll) current.el.scrollIntoView({block:'nearest'});
    renderFinish();
    sourceInfo(id);
    renderParameters();
    cancelPatch();
    renderCost();
  }
  function renderCost() {
    if (!selected) return;
    const s=kit.stats(),item=kit.item(selected);
    const memory=s.memory.physics+s.memory.atlas+s.memory.staging+s.memory.color+s.memory.photos+s.memory.maps;
    const retained=[...new Set([original,savedKernel])].reduce((n,w)=>n+(w===kit.wasm?0:w.memory.buffer.byteLength),0);
    const water=kit.rainfall(selected);
    el('.kt-stats').textContent='All controls · CPU '+ms(s.simulation.p50)+' + draw '+ms(s.render.p50)+
      '\nGPU '+ms(s.gpu.p50)+' · buffers '+kib(memory)+(retained?'\nInspector backup '+kib(retained):'')+
      '\n'+(item.visible?'On screen':'Offscreen')+' · '+item.record.version+' updates · '+(kit.sim.fraction(selected)*100).toFixed(1)+'% memory'+
      (water?'\n'+water.drops+' drops · '+water.moving+' sliding · '+water.merged+' merges · '+water.released+' releases':'');
  }
  function show(open) {
    drawer.hidden=!open;el('.kt-open').hidden=open;
    clearInterval(timer);
    document.body.classList.toggle('kt-editing',open && !root.hidden);
    kit.reflow();
    if (open) {
      if (selected) select(selected,false);
      timer=setInterval(renderCost,500);
    } else {
      picking=false;
      if (kit.recording) stop();
      kit.controls.get(selected)?.el.classList.remove('kt-selected');
    }
  }
  for(const [field,spec] of Object.entries({...ranges,tint:[0,1,1,'Base color','Light reflected by the surface.'],
    root_color:[0,1,1,'Root color','Shade the base of each blade or hair. Natural follows the base color.'],
    tip_color:[0,1,1,'Tip color','Shade just the ends. Natural follows the base color.'],
    paint:[0,1,1,'Pigment','Color left by the paint tool or an authored memory rule.']})) {
    const [min,max,step,name,help]=spec;
    const label=document.createElement('label');
    label.innerHTML=name+'<b></b><input aria-label="'+name+'"><small>'+help+'</small>';
    const input=label.querySelector('input');
    input.dataset.help=help;
    if (field==='tint'||field==='paint'||field==='root_color'||field==='tip_color') input.type='color';
    else Object.assign(input,{type:'range',min,max,step});
    input.addEventListener('input',()=>{
      if (!selected || input.disabled || kit.item(selected).bindings?.has(field)) return renderFinish();
      const value=input.type==='color'?input.value.toUpperCase():input.valueAsNumber;
      cancelPlayback();
      kit.configure(selected,{[field]:value});
      label.querySelector('b').textContent=String(value);
      cancelPatch();
    },{signal});
    inputs.set(field,input);
    el(['radius','stick','gravity','transfer','weight','adhesion','exchange','tint','paint'].includes(field)?'.kt-advanced':'.kt-fields').append(label);
  }
  function stop() {
    before=lastReplay=null;
    recording=kit.recording;kit.recording=null;
    el('.kt-record').textContent='Record stroke';
    el('.kt-playback').textContent=recording.frames.length+' steps saved';
  }
  function replay() {
    if (busy||pending) throw Error('Wait for the preview to finish.');
    if (kit.recording) stop();
    const item=kit.item(selected);
    if (item.layer.frozen||item.occluded) throw Error('Show this control and resume motion to replay.');
    cancelPlayback();
    item.el.scrollIntoView({block:'nearest'});
    if (!recording?.frames.length) {
      const frames=[];
      const aspect=item.w/item.h;
      for(let i=0;i<72;i++) {
        const u=i/35;
        frames.push(i<36?{u0:u-1/35,v0:.49,u,v:.5,aspect,tool:tuning?0:1,pressure:1}:null);
      }
      recording={id:selected,start:kit.sim.snapshot(selected),frames};
    }
    const id=selected;
    kit.sim.restore(id,recording.start);
    item.cancel();
    const finished=new Promise(resolve=>{endReplay=resolve;});
    item.play={frames:recording.frames,index:0,cpu:0,done:result=>{
      const prev=before?.cpu;
      const details=kit.stats().memory;
      const bytes=details.atlas+details.physics+details.staging+details.color+details.photos;
      const cost=el('.kt-playback');
      const memory=kit.sim.fraction(id);
      lastReplay={...result,bytes,memory,previous:before};
      cost.textContent=result.frames+' steps · '+(100*memory).toFixed(2)+'% memory · physics '+ms(result.cpu)+' per step · '+kib(bytes)+
        (prev==null?' · replay after editing to compare':
          '\nPrevious '+(before.memory*100).toFixed(2)+'% · '+ms(prev)+' · Δ '+ms(result.cpu-prev)+' · '+kib(bytes-before.bytes)+
          (Math.abs(result.cpu-prev)<.05?' · too close to call':' · repeat before deciding'));
      before={cpu:result.cpu,bytes,memory};
      endReplay(structuredClone(lastReplay));
      endReplay=null;
    }};
    el('.kt-playback').textContent='Replaying…';
    kit.wake();
    return finished;
  }
  async function resync(info) {
    if (info.wasm) {
      savedKernel=await kernel(info.wasm,original);
      delete info.wasm;
    }
    if (info.fragment) {
      savedLight=info.fragment;
      delete info.fragment;
    }
    source=info;
    restorePreview();

    const text=await (await fetch(location.pathname,{cache:'no-store'})).text();
    const tree=new DOMParser().parseFromString(text,'text/html');
    for (const button of tree.querySelectorAll('[data-kid]')) {
      const id=button.dataset.kid;
      if(!kit.controls.has(id)) continue;
      const recipe=finish(button.dataset);
      initial.set(id,recipe);
      // Keep the authored values on the element for future remounts.
      const data=kit.item(id).el.dataset;
      data.recipe=button.dataset.recipe;
      for (const key of Object.keys(recipe)) {
        if (button.dataset[key]!=null) data[key]=button.dataset[key];
        else delete data[key];
      }
      resetFinish(id);
    }
    if (selected) select(selected,false);
  }
  const on=(selector,fn)=>el(selector).addEventListener('click',async()=>{
    try { await fn(); } catch(error) { message(error); }
  },{signal});
  on('.kt-open',()=>show(true));
  on('.kt-hide',()=>show(false));
  on('.kt-pick',()=>{picking=true;output.textContent='Select a material on the page.';});
  document.addEventListener('click',e=>{
    const button=e.target.closest('[data-kid]');
    if (!picking||!button) return;
    picking=false;
    e.preventDefault();e.stopImmediatePropagation();
    select(button.dataset.kid,false);
  },{signal,capture:true});
  target.addEventListener('change',()=>select(target.value),{signal});
  scope.addEventListener('change',cancelPatch,{signal});
  on('.kt-record',()=>{
    if(kit.recording) { stop();return; }
    cancelPlayback();before=lastReplay=null;
    kit.recording={id:selected,start:kit.sim.snapshot(selected),frames:[]};
    el('.kt-record').textContent='Stop recording';
    el('.kt-playback').textContent='Brush the selected control. Up to 600 simulation steps.';
  });
  on('.kt-replay',replay);
  on('.kt-law-tab',()=>mode('law'));
  on('.kt-light-tab',()=>mode('light'));
  on('.kt-finish-tab',()=>mode(null));
  on('.kt-refresh',()=>commit('refresh',{}));
  on('.kt-clear',()=>{
    if (tuning) return revert(tuning);
    resetFinish(selected);select(selected,false);
  });
  async function review() {
    if (pending||busy) throw Error('Wait for the preview to finish.');
    cancelPatch();
    const id=selected,token=generation,kind=tuning;
    const changes=kind?active:changesFor(id);
    if (!Object.keys(changes).length) throw Error('Change a field before reviewing.');
    const request={id,changes,scope:kind||scope.value,revision:source.revision};
    const result=await edit('preview',request);
    if (id!==selected || token!==generation || kind!==tuning || request.revision!==source.revision ||
        (!kind && (scope.value!==request.scope ||
          JSON.stringify(changesFor(id))!==JSON.stringify(changes)))) return;
    if(!result.patch) throw Error('The source already has this value.');
    if(kind && result.expected!==expected) throw Error('Preview this change before reviewing it.');
    draft={...request,expected:result.expected};
    if (kind==='law') result.affected=description(kind).affected;
    if (kind==='light') result.affected=[...new Set(description(kind).fields
      .filter(f=>Object.hasOwn(changes,f.name)).flatMap(f=>f.affected))];
    output.textContent=['Affects '+(result.affected.join(', ')||'no current controls'),...result.notes].join('\n');
    patch.textContent=result.patch;patch.hidden=save.hidden=false;
    save.scrollIntoView({block:'nearest'});
    return result;
  }
  async function commit(action,request) {
    if (pending||busy) throw Error('Wait for the preview to finish.');
    generation++;
    busy=drawer.inert=true;
    cancelPatch();
    output.textContent='Rebuilding from Sylor…';
    try {
      const result=await edit(action,request);
      if (action==='refresh') return location.reload();
      await resync(result);
      output.textContent=action==='undo'?'Restored the previous source and rebuilt.':'Saved and rebuilt from Sylor.';
    } finally {busy=drawer.inert=false;}
  }
  on('.kt-preview',review);
  on('.kt-save',()=>{
    if(!draft) throw Error('Review the change first.');
    return commit('apply',draft);
  });
  on('.kt-undo',()=>commit('undo',{revision:source.revision}));
  signal.addEventListener('abort',()=>{
    endReplay?.(null);
    generation++;clearTimeout(delay);clearInterval(timer);root.remove();link.remove();
    document.body.classList.remove('kt-editing');
  },{once:true});
  kit.inspector={select,show,replay,describe,refresh,
    previewLaw:patch=>preview('law',patch),revertLaw:()=>revert('law'),
    previewLight:patch=>preview('light',patch),revertLight:()=>revert('light'),
    reviewLaw:()=>{if (tuning!=='law') mode('law');return review();},
    reviewLight:()=>{if (tuning!=='light') mode('light');return review();},
    lastReplay:()=>structuredClone(lastReplay),
    controls:()=>[...kit.controls.keys()].map(describe),
    preview:(id,patch)=>{
      const item=kit.item(id);
      for (const field of Object.keys(patch)) if (item.bindings?.has(field))
        throw Error(field+' is read only. The Sylor function '+item.bindings.get(field)+' sets this value.');
      if (tuning) mode(null);
      select(id);
      cancelPlayback();
      kit.configure(id,patch);
      select(id,false);
      return describe(id);
    },
    revert:(id=selected)=>{resetFinish(id);select(id,false);return describe(id)}
  };
  refresh();
  mode(null);
  show(true);
  if (source.law?.error || source.light?.error || source.stale) {
    output.textContent=source.law?.error||source.light?.error||'Source changed outside the inspector. Rebuild and reload from disk.';
    output.scrollIntoView({block:'nearest'});
  }
}
