import {mountStudy} from '../surface.mjs';

export async function startHead(canvas, signal, ui, assets) {
  const initial = {layer:'skull', yaw:.35, pitch:.18, zoom:1, opening:1, cut:.5,
    wave:[0,0,0,0], poke:[0,0,0,0], alloy:false};
  let state = initial, transition, impulse, sample;
  const view = await mountStudy(canvas, {...initial, assets, signal, onFrame});
  signal.throwIfAborted();
  const layer = ui.choice('Layer',['Cast','Skull','Cutaway','Brain'],'Skull', value => {
    transition = impulse = null;
    set({layer:value.toLowerCase(), wave:initial.wave, poke:initial.poke});
  });
  const fracture = ui.button('Fracture', () => {
    const closing = state.layer === 'open';
    transition = {start:performance.now(), from:closing ? state.opening : 0, to:closing ? 0 : 1};
    set({layer:'open', opening:transition.from});
  });
  const pulse = ui.button('Fluid pulse', () => {
    if (!exposed()) set({layer:'brain'});
    press(0,0,0);
  });
  const alloy = ui.button('Alloy', () => set({alloy:!state.alloy}));
  const cut = ui.range('Section',0,1,.5,.01,cut => set({cut}));
  const zoom = ui.range('Zoom',.65,1.9,1,.01,zoom => set({zoom}));
  const test = ui.button('Test FPS', () => {
    if (sample) { stopTest(); return; }
    sample = {start:null, count:0};
    test.textContent = 'Stop test';
    result.textContent = 'Measuring…';
    view.rotate(.01,0);
  });
  const result = ui.output();
  function stopTest(message='') {
    sample = null;
    test.textContent = 'Test FPS';
    result.textContent = message;
  }
  function exposed() { return ['brain','cutaway','open'].includes(state.layer); }
  function sync() {
    layer(state.layer === 'open' ? '' : state.layer);
    fracture.textContent = state.layer === 'open' ? 'Rejoin' : 'Fracture';
    cut.parentElement.hidden = state.layer !== 'cutaway';
    alloy.setAttribute('aria-pressed', String(state.alloy));
  }
  function set(patch) {
    state = {...state,...patch};
    view.set(patch);
    if ('layer' in patch || 'alloy' in patch) sync();
  }
  function press(x,y,strength) {
    impulse = {x,y,strength,start:performance.now()};
    set({poke:[x,y,strength,0],wave:[x,y,1,0]});
  }
  canvas.addEventListener('pointerdown', e => {
    if (!exposed() || !e.isPrimary || e.button !== 0) return;
    const r = canvas.getBoundingClientRect();
    if (state.layer === 'cutaway' && e.clientX-r.left < r.width*state.cut) return;
    const k = (state.layer === 'open' ? 392 : 250) / (state.zoom*Math.min(r.width,r.height));
    press((e.clientX-r.left-r.width/2)*k, (r.top+r.height/2-e.clientY)*k, .92);
  },{signal});
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && sample) stopTest('Test interrupted');
  },{signal});
  // Only submitted full-resolution draws advance this test or request another frame.
  function onFrame(now, drawn) {
    state = drawn;
    if (transition) {
      const {start,from,to} = transition;
      const t = Math.max(0,Math.min(1,(now-start)/700));
      set({opening:from+(to-from)*t*t*(3-2*t)});
      if (t === 1) {
        transition = null;
        if (!to) set({layer:'skull'});
      }
    }
    if (impulse) {
      const {start,x,y,strength} = impulse;
      const t = Math.max(0,(now-start)/1000);
      if (t < 1.8) {
        set({poke:[x,y,strength*Math.exp(-5*t)*Math.cos(t*12),0],wave:[x,y,Math.exp(-3*t),t*11]});
      } else {
        impulse = null;
        set({poke:initial.poke,wave:initial.wave});
      }
    }
    if (sample) {
      if (sample.start === null) sample.start = now;
      else sample.count++;
      const dt = now-sample.start;
      if (dt >= 3000) stopTest((1000*sample.count/dt).toFixed(1)+' fps · '+canvas.width+'×'+canvas.height);
      else view.rotate(.018,0);
    }
  }
  sync();
  return {set, reset() {
    transition = impulse = null;
    stopTest();
    zoom.value = initial.zoom;
    cut.value = initial.cut;
    set(initial);
  }};
}
