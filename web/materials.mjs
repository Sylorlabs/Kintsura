import {mountTouch} from './widgets/index.mjs';
export {mountTouch, mountPaint, mountControls} from './widgets/index.mjs';

export const materials = Object.freeze([
  ['glass','Liquid glass','Drag the lenses across the lettering or try your own photo.'],
  ['water','Ripple pool','Tap the pool or drag to trace a wake.'],
  ['lava','Lava','Pull the cooling crust through the molten rock.'],
  ['fur','Fur','Brush the pile in different directions.'],
  ['clay','Clay','Press and drag to leave impressions.'],
  ['sand','Sand','Draw in the dunes, then blow the sand back.'],
  ['turf','Turf','Bend the blades or send a gust through them.'],
  ['molasses','Molasses','Stir slowly or pour a ribbon of syrup.'],
  ['head','Anatomy','Drag to rotate. Expose the brain and touch it to send a pulse.']
].map(([id,label,hint]) => Object.freeze({id,label,hint,
  thumbnail:new URL('./materials/assets/'+id+'-small.webp',import.meta.url).href})));

const loaders = {
  glass:()=>import('./materials/glass.mjs'),
  water:()=>import('./materials/water.mjs'),
  lava:()=>import('./materials/lava.mjs'),
  sand:()=>import('./materials/terrain.mjs'),
  turf:()=>import('./materials/terrain.mjs'),
  molasses:()=>import('./materials/syrup.mjs'),
  head:()=>import('./materials/head.mjs')
};

const style = `
:host{display:block;min-width:0;color-scheme:dark}
section{font:500 14px/1.4 system-ui,sans-serif;color:#eee}
.stage{height:var(--zk-height,clamp(260px,51vw,620px));position:relative;display:grid;place-items:center;overflow:hidden;background:radial-gradient(ellipse at 50% 40%,#37343a,#19191e 72%);border-radius:var(--zk-radius,16px)}
.touch{width:min(92%,var(--zk-touch-width,760px));max-height:100%}
canvas{display:block;position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab}
canvas:active{cursor:grabbing}
.loading{position:absolute;pointer-events:none}
.toolbar,[role=group],label{display:flex;align-items:center;flex-wrap:wrap;gap:6px}
.toolbar{justify-content:center;padding:14px 0 4px;gap:10px}
button,label{border:0;border-radius:12px;background:#ffffff0e;color:inherit;min-height:40px;padding:0 14px;font:inherit}
button{cursor:pointer;transition:background .15s}
button:hover{background:#ffffff24}
button[aria-pressed=true]{background:var(--zk-accent,#f4eee7);color:#16151a}
input{accent-color:var(--zk-accent,#f4eee7);width:110px}
[hidden],.toolbar:empty,output:empty{display:none}
`;

function toolbar(root) {
  function add(tag, parent=root) {
    const el=document.createElement(tag);
    parent.append(el);
    return el;
  }
  function button(label, action, parent=root) {
    const b=add('button',parent);
    b.textContent=label;
    b.type='button';
    b.onclick=action;
    return b;
  }
  function choice(label, names, selected, change) {
    const group=add('div');
    group.setAttribute('role','group');
    group.setAttribute('aria-label',label);
    const buttons=names.map(name=>button(name,()=>{select(name);change(name)},group));
    function select(value) {
      for (const b of buttons) b.setAttribute('aria-pressed',String(b.textContent.toLowerCase()===value.toLowerCase()));
    }
    select(selected);
    return select;
  }
  function range(name,min,max,value,step,change) {
    const label=add('label');
    label.textContent=name;
    const input=add('input',label);
    Object.assign(input,{type:'range',min,max,step,value});
    input.oninput=()=>change(input.valueAsNumber);
    return input;
  }
  return {add,button,choice,range,output:()=>add('output')};
}

async function start(id, canvas, signal, ui, options) {
  const mod=await loaders[id]();
  signal.throwIfAborted();
  if (id==='head') return mod.startHead(canvas,signal,ui,options.assets);
  if (id==='glass') {
    const api=mod.startGlass(canvas,signal);
    await api.ready;
    signal.throwIfAborted();
    const mode=ui.choice('Optics',['Clear','Sea glass','Prism'],'Clear',api.setMode);
    const layer=ui.choice('Backdrop',['Letters','Lines'],'Letters',api.setLayer);
    const input=ui.add('input'), message=ui.output();
    Object.assign(input,{type:'file',accept:'image/*',hidden:true});
    let revision=0;
    input.onchange=async()=>{
      const file=input.files[0];
      if (!file) return;
      input.value='';
      const key=++revision;
      try {
        const bitmap=await createImageBitmap(file);
        if (signal.aborted || key!==revision) {bitmap.close();return}
        layer('');
        api.custom(bitmap);
        message.textContent='';
      } catch {message.textContent='Could not open this image.'}
    };
    ui.button('Your image',()=>input.click());
    return {...api,reset(){revision++;api.reset();mode('Clear');layer('Letters');message.textContent=''}};
  }
  if (id==='sand'||id==='turf') {
    const api=mod.startTerrain(canvas,signal);
    api.material(id);
    ui.button(id==='sand'?'Send wind':'Gust',api.trigger);
    return api;
  }
  if (id==='molasses') {
    const api=mod.startSyrup(canvas,signal);
    const initial=await api.material('molasses');
    signal.throwIfAborted();
    if (initial===undefined) throw Error('Could not load molasses.kint');
    const viscosity=ui.range('Viscosity',.12,5,initial,.01,api.viscosity);
    ui.choice('Finish',['Molasses','Gel','Enamel','Emerald','Coral','Graphite'],'Molasses',async name=>{
      const v=await api.material(name.toLowerCase());
      if (v!==undefined) viscosity.value=v;
    });
    ui.button('Pour',api.drop);
    return api;
  }
  if (id==='water') {
    const api=mod.startWater(canvas,signal);
    ui.range('Viscosity',0,100,22,1,api.viscosity);
    ui.button('Drop',api.drop);
    return api;
  }
  const api=mod.startLava(canvas,signal);
  const heat=ui.range('Heat',0,100,66,1,api.heat);
  ui.button('Erupt',api.erupt);
  return {...api,reset(){api.reset();heat.value=66}};
}

const active=new WeakMap();
export function mountMaterial(parent,id,options={}) {
  const item=materials.find(entry=>entry.id===id);
  if (!item) throw RangeError('Unknown Kintsura material: '+id);
  active.get(parent)?.destroy();
  const host=document.createElement('div');
  const shadow=host.attachShadow({mode:'open'});
  shadow.innerHTML='<style>'+style+'</style><section><div class="stage"></div><div class="toolbar"></div></section>';
  const stage=shadow.querySelector('.stage'), bar=shadow.querySelector('.toolbar');
  const controller=new AbortController(), {signal}=controller;
  const ui=toolbar(bar);
  let instance;
  parent.append(host);
  bar.hidden=options.controls===false;
  async function init() {
    try {
      if (id==='fur'||id==='clay') {
        const box=ui.add('div',stage);
        box.className='touch';
        instance=mountTouch(box,{material:id,sticky:options.sticky,controls:!bar.hidden});
      } else {
        const canvas=ui.add('canvas',stage);
        canvas.setAttribute('aria-label',item.label+'. '+item.hint);
        canvas.tabIndex=0;
        instance=await start(id,canvas,signal,ui,options);
        signal.throwIfAborted();
        if (options.reset!==false) ui.button('Reset',()=>instance.reset());
      }
      return instance;
    } catch (error) {
      if (signal.aborted) return;
      controller.abort();
      stage.textContent=error.message;
      throw error;
    }
  }
  const handle={
    ready:init(),
    reset(){instance?.reset()},
    destroy(){
      if (active.get(parent)!==handle) return;
      active.delete(parent);
      controller.abort();
      instance?.destroy?.();
      instance=null;
      host.remove();
      shadow.replaceChildren();
    }
  };
  active.set(parent,handle);
  return handle;
}
