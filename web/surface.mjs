import {loadShaders} from './shaders.mjs';

const brain = [['cortex', 1], ['hind', 1]];
const layers = {
  skull: [['cranium', 0]],
  brain,
  cast: [['cast', 2]],
  open: [['base', 0], ['left', 0, 1], ['right', 0, -1], ...brain],
  cutaway: [['cranium', 0], ...brain]
};

// See docs/MESH.md. Wide indices can start two bytes off a word boundary.
export function studyMesh(bytes) {
  if (bytes.byteLength < 8) throw Error('Missing study header');
  const data = new DataView(bytes);
  const n = data.getUint32(0, true), count = data.getUint32(4, true);
  const wide = n >= 65536, stride = wide ? 4 : 2;
  const offset = 8 + 10 * n;
  if (!n || n > 300000 || !count || count % 3 || bytes.byteLength !== offset + stride * count)
    throw Error('Invalid study counts or length');
  for (let i = offset; i < bytes.byteLength; i += stride) {
    if ((wide ? data.getUint32(i, true) : data.getUint16(i, true)) >= n)
      throw Error('Study index outside vertex stream');
  }
  return {
    vertices: new Uint8Array(bytes, 8, offset - 8),
    indices: new Uint8Array(bytes, offset),
    normals: 6 * n, count, wide
  };
}

async function readMesh(base, name, signal) {
  const url = new URL(name + '.bin', base);
  const response = await fetch(url, {signal});
  if (!response.ok) throw Error(url + ': HTTP ' + response.status);
  try {
    return studyMesh(await response.arrayBuffer());
  } catch (error) {
    throw Error(url + ': ' + error.message, {cause: error});
  }
}

function renderer(gl, sources, meshes) {
  const cleanup = [];
  function own(object, release) {
    if (!object) throw Error('Cannot allocate WebGL resource');
    cleanup.push(() => release.call(gl, object));
    return object;
  }
  function release() {
    gl.useProgram(null);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    while (cleanup.length) cleanup.pop()();
  }
  function upload(target, data) {
    gl.bindBuffer(target, own(gl.createBuffer(), gl.deleteBuffer));
    gl.bufferData(target, data, gl.STATIC_DRAW);
  }
  try {
    const program = own(gl.createProgram(), gl.deleteProgram);
    for (const [i, type] of [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].entries()) {
      const shader = own(gl.createShader(type), gl.deleteShader);
      gl.shaderSource(shader, sources[i]);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        throw Error('Kintsura shader: ' + gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw Error('Kintsura program: ' + gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const u = {};
    for (const name of ['spin', 'frame', 'part', 'wave', 'poke', 'albedo', 'finish']) {
      u[name] = gl.getUniformLocation(program, name);
      if (u[name] === null) throw Error('Missing surface uniform ' + name);
    }

    const arrays = new Map();
    for (const [name, mesh] of meshes) {
      const vao = own(gl.createVertexArray(), gl.deleteVertexArray);
      arrays.set(name, vao);
      gl.bindVertexArray(vao);
      upload(gl.ARRAY_BUFFER, mesh.vertices);
      gl.vertexAttribPointer(0, 3, gl.SHORT, false, 6, 0);
      gl.vertexAttribPointer(1, 4, gl.BYTE, true, 4, mesh.normals);
      gl.enableVertexAttribArray(0);
      gl.enableVertexAttribArray(1);
      upload(gl.ELEMENT_ARRAY_BUFFER, mesh.indices);
    }
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.depthMask(true);
    gl.clearDepth(1);
    gl.enable(gl.CULL_FACE);
    gl.frontFace(gl.CW);
    gl.cullFace(gl.BACK);
    gl.enable(gl.SCISSOR_TEST);
    const error = gl.getError();
    if (error !== gl.NO_ERROR) throw Error('WebGL initialization failed: ' + error);

    function draw({yaw, pitch, layer, cut, opening, zoom, wave, poke, alloy}) {
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const span = layer === 'open' ? 392 : layer === 'cast' ? 300 : 250;
      const scale = zoom * Math.min(w, h) / span;
      gl.viewport(0, 0, w, h);
      gl.scissor(0, 0, w, h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform4f(u.spin, Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch));
      gl.uniform4f(u.frame, 2 * scale / w, 2 * scale / h, 0, 0);
      gl.uniform4fv(u.wave, wave);
      if (alloy) {
        gl.uniform4f(u.albedo, .95, .64, .54, .24);
        gl.uniform4f(u.finish, 1, .04, 0, 0);
      } else gl.uniform4fv(u.poke, poke);
      for (const [name, material, side = 0] of layers[layer]) {
        if (layer === 'cutaway') {
          const x = Math.round(w * cut);
          gl.scissor(material ? x : 0, 0, material ? w - x : x, h);
        }
        if (alloy) gl.uniform4f(u.poke, poke[0], poke[1], poke[2], material === 1 ? 1 : 0);
        gl.uniform4f(u.part, alloy ? 3 : material, opening, side, 1);
        gl.bindVertexArray(arrays.get(name));
        const mesh = meshes.get(name);
        gl.drawElements(gl.TRIANGLES, mesh.count, mesh.wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0);
      }
    }
    return {draw, release};
  } catch (error) {
    release();
    throw error;
  }
}

function validate(state, enabled) {
  if (!enabled.has(state.layer)) throw Error('Unavailable layer: ' + state.layer);
  for (const key of ['yaw', 'pitch', 'zoom', 'cut', 'opening'])
    if (!Number.isFinite(state[key])) throw Error('Invalid ' + key);
  if (state.zoom <= 0 || state.cut < 0 || state.cut > 1 || state.opening < 0 || state.opening > 1)
    throw RangeError('Use positive zoom and cut/opening in [0,1]');
  for (const key of ['wave', 'poke']) {
    const v = state[key];
    if (!Array.isArray(v) || v.length !== 4 || !Array.from(v).every(Number.isFinite))
      throw Error('Expected four numbers for ' + key);
  }
}

// Owns a dedicated, CSS-sized canvas. No timer, readback or per-frame upload.
export async function mountStudy(canvas, {
  assets = new URL('./', import.meta.url), layers: selection = Object.keys(layers),
  drag = true, maxDpr = 2, signal, onFrame, onError = console.error, ...initial
} = {}) {
  const enabled = new Set(selection);
  const names = new Set();
  for (const key of enabled) {
    if (!Object.hasOwn(layers, key)) throw Error('Unknown layer: ' + key);
    for (const [name] of layers[key]) names.add(name);
  }
  let state = {
    layer: enabled.values().next().value, yaw: 0.35, pitch: 0.18, zoom: 1,
    opening: 1, cut: 0.5, wave: [0,0,0,0], poke: [0,0,0,0], ...initial
  };
  validate(state, enabled);
  if (!Number.isFinite(maxDpr) || maxDpr <= 0) throw Error('Expected positive maxDpr');
  const gl = canvas.getContext('webgl2', {depth: true, antialias: true, alpha: true});
  if (!gl || !gl.getContextAttributes()?.depth) throw Error('WebGL 2 with depth is required');
  const base = new URL(assets, document.baseURI);
  const [sources, ...entries] = await Promise.all([
    loadShaders(signal),
    ...Array.from(names, async name => [name, await readMesh(base, name, signal)])
  ]);
  signal?.throwIfAborted();
  const meshes = new Map(entries);
  entries.length = 0;
  let gpu = renderer(gl, sources, meshes);
  let frame = null, pointer = null, visible = true, destroyed = false;
  function paint(time) {
    frame = null;
    if (!gpu || !visible || document.hidden) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(window.devicePixelRatio, maxDpr, Math.sqrt(4194304 / (w*h)));
    const width = Math.max(1, Math.floor(w * ratio)), height = Math.max(1, Math.floor(h * ratio));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    gpu.draw(state);
    onFrame?.(time, state);
  }
  function schedule() {
    if (gpu && visible && !document.hidden && frame === null) frame = requestAnimationFrame(paint);
  }
  function set(patch) {
    if (destroyed) throw Error('Study destroyed');
    const next = {...state, ...patch};
    validate(next, enabled);
    state = next;
    schedule();
  }

  function rotate(dx, dy) {
    set({yaw: state.yaw + dx, pitch: Math.max(-1.55, Math.min(1.55, state.pitch + dy))});
  }
  const resize = new ResizeObserver(schedule);
  const intersection = new IntersectionObserver(entries => {
    visible = entries.at(-1).isIntersecting;
    schedule();
  });
  const listeners = new AbortController();
  const options = {signal: listeners.signal};
  resize.observe(canvas);
  intersection.observe(canvas);
  window.addEventListener('resize', schedule, options);
  document.addEventListener('visibilitychange', schedule, options);
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    gpu = null;
  }, options);
  canvas.addEventListener('webglcontextrestored', () => {
    try {
      gpu = renderer(gl, sources, meshes);
      schedule();
    } catch (error) { onError(error); }
  }, options);

  const touch = canvas.style.touchAction;
  if (drag) {
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      pointer = e;
    }, options);
    canvas.addEventListener('lostpointercapture', () => { pointer = null; }, options);
    canvas.addEventListener('pointermove', e => {
      if (pointer?.pointerId !== e.pointerId) return;
      const speed = Math.PI / Math.max(1, Math.min(canvas.clientWidth, canvas.clientHeight));
      rotate((e.clientX - pointer.clientX) * speed, (e.clientY - pointer.clientY) * speed);
      pointer = e;
    }, options);
  }
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    listeners.abort();
    resize.disconnect();
    intersection.disconnect();
    if (drag) canvas.style.touchAction = touch;
    if (frame !== null) cancelAnimationFrame(frame);
    gpu?.release();
    gpu = null;
    meshes.clear();
  }
  signal?.addEventListener('abort', destroy, {once: true, ...options});
  schedule();
  return {set, rotate, destroy};
}
