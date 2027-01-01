
import { extend, markKept } from './doorpatio.js';
import { envlink } from './envlink.js';
import { installFirst2 } from './first2.js';
import { trackFirst4 } from './first4.js';
import { embedDefaults } from './dboot.js';
import { perspective, mul, viewFrom, invert } from './math.js';
import { createRenderer } from './render.js';
import { createLoader } from './load.js';
import { trackGpu } from './host-meter.js';
import { bootFor } from './boot-start.js';
import { warm as warmEarly } from './boot-early.js';
import { openShip } from './ship-open.js';
export const warm = (base) => openShip(base).then(() => warmEarly(base), () => {});
import { watchBoot } from './boot.js';
import { fetchPlan } from './mips.js';
import { apply } from './ultra/world.js';
import { handle, stubbed } from './embed-device.js';
import { keepShaders } from './mmshader.js';
import { districtOf, openRoam } from './roam.js';
import { applyPreset, choosePreset } from './preset.js';
import { bootLight } from './steady-nlook-boot.js';
import { leanStats } from './preset-mem.js';
import { restSavings } from './stall-off.js';

const names = (s) => (Array.isArray(s) ? s : String(s ?? '').split(/[+.,\s]/)).filter(Boolean);
const STAGES = ['begin', 'shadow', 'opaque', 'hdr', 'late'];
const USAGE = 0x10 | 0x01 | 0x04;

function nearest(path, x, z) {
  let best = path[0], d = Infinity;
  for (const r of path) { const e = (r[1] - x) ** 2 + (r[3] - z) ** 2; if (e < d) { d = e; best = r; } }
  return { row: best, d: Math.sqrt(d) };
}

const FRAME = { label: 'renderContext_engine' };

function relay(device) {
  const R = { cur: null };
  for (const k of Object.getOwnPropertyNames(GPUCommandEncoder.prototype)) {
    if (k !== 'constructor' && typeof Object.getOwnPropertyDescriptor(GPUCommandEncoder.prototype, k).value === 'function') R[k] = function (...a) { return R.cur[k](...a); };
  }
  R.open = () => { R.cur = device.createCommandEncoder(FRAME); return R; };
  R.send = () => { device.queue.submit([R.cur.finish()]); R.cur = null; };
  return R;
}

export async function createEngine({ device: real, adapter, canvas, format, base, query = '', width, height, at, onError, errors = [], objects = null, kept = null }) {
  globalThis.__slateEmbedded = true;
  const t0 = performance.now();
  const Q = new URLSearchParams(query);
  const preset = choosePreset(Q);
  Q.set('look', 'ultra');
  const stub = stubbed(real);
  if (stub) { Q.set('notime', ''); if (!Q.has('first3')) Q.set('first3', '0'); }
  const device = handle(real, { stub });
  format ??= navigator.gpu.getPreferredCanvasFormat();
  width = Math.max(1, Math.floor(width ?? canvas.width)); height = Math.max(1, Math.floor(height ?? canvas.height));
  base = new URL(base, location.href).href;
  if (!base.endsWith('/')) base += '/';
  await openShip(base);

  const fail = (e) => {
    const m = String(e?.message ?? e);
    if (errors.length < 100) errors.push(m);
    console.error('[engine]', e);
    onError?.(m);
  };
  real.addEventListener('uncapturederror', (e) => { if (errors.length < 50) fail(`GPUValidationError: ${e.error.message}`); });

  restSavings(Q);
  const off = new Set(names(Q.get('off'))), bootOff = new Set(off);
  const boot = {};
  let mark = t0;
  const lap = (k) => { const t = performance.now(); boot[k] = t - mark; mark = t; };
  const staged = bootFor(base, Q, device), fetch = staged.fetch;
  const shaders = keepShaders(device);
  const gpuMem = trackGpu(device);
  gpuMem.shaders = shaders;
  embedDefaults(Q, query);
  if (!stub) trackFirst4(device, Q);

  const fetched = { bytes: 0, requests: 0 };
  const get = async (p, init) => { const r = await fetch(new URL(p, base), init); if (!r.ok) throw new Error(`${p}: ${r.status}`); fetched.requests++; fetched.bytes += +(r.headers.get('content-length') ?? 0); return r; };
  const world = await (await get('world.json')).json();
  const mipsPlan = world.district ? null : fetchPlan(base, Q);
  world.layers ??= [];
  const district = districtOf(world);
  if (district) world.district = district;
  apply(world, Q);
  for (const k of ['actors', 'sim', 'rest']) delete world[k];
  const layers = await Promise.all(world.layers.map(async (n) => ({ ...(await (await get(`${n}/layer.json`)).json()), name: n, dir: new URL(`${n}/`, base).href })));
  if (objects && !world.district && !layers.some((L) => L.cells?.some((c) => c.objects || c.iobjects))) {
    const side = await objects();
    for (const L of layers) {
      const S = side?.[L.name];
      if (S && S.cells === L.cells?.length) for (const [i, t] of Object.entries(S.table)) Object.assign(L.cells[i], t);
    }
  }
  await markKept(layers, kept);
  lap('index');

  const frame = {
    t: 0, dt: 0, n: 0, width, height, fov: (world.fov ?? 60) * Math.PI / 180, near: 0.1, far: 6000,
    eye: new Float32Array(3), car: new Float32Array(4), view: new Float32Array(16), proj: new Float32Array(16), viewProj: new Float32Array(16), invViewProj: new Float32Array(16),
    sun: Float32Array.from(world.sun ?? [0.4, 0.7, 0.5]),
  };
  const q = [0, 0, 0, 1];
  const project = () => { perspective(frame.fov, frame.width / frame.height, frame.near, frame.far, frame.proj); };
  const aim = () => { viewFrom(frame.eye, q, frame.view); mul(frame.proj, frame.view, frame.viewProj); invert(frame.viewProj, frame.invViewProj); };
  project();
  const roaming = Q.get('roam') !== '0' && (!!district || Q.has('roam'));
  function start(x, z) {
    if (roaming) {
      const row = world.path?.length ? nearest(world.path, x, z).row : null, y = district?.ground ?? row?.[9] ?? 0, yaw = district?.start[2] ?? 0;
      frame.eye.set([x, y + 2.5, z]); frame.car.set([x, y, z, yaw]);
      q[0] = q[2] = 0; q[1] = Math.sin(yaw / 2); q[3] = Math.cos(yaw / 2);
      aim(); return;
    }
    const { row, d } = nearest(world.path, x, z);
    frame.eye.set([row[1], row[2], row[3]]);
    for (let i = 0; i < 4; i++) q[i] = row[4 + i];
    frame.car.set([row[8], row[9], row[10], row[11]]);
    if (d > 30) { frame.eye[0] = frame.car[0] = x; frame.eye[2] = frame.car[2] = z; }
    aim();
  }
  start(at?.x ?? district?.start[0] ?? world.path?.[0]?.[1] ?? 0, at?.z ?? district?.start[1] ?? world.path?.[0]?.[3] ?? 0);

  const switches = new Map(), absent = new Set(['sim', 'rest', 'actors']);
  const declare = (name, fn) => {
    let s = switches.get(name);
    if (!s) switches.set(name, (s = { name, on: !off.has(name), fns: [] }));
    if (fn) s.fns.push(fn);
    return s;
  };
  const none = { update() {}, prepare() {}, draw() {}, stats: () => ({}) };
  const app = {
    services: {}, device, adapter, canvas, format, world, layers, base, get, Q, off, frame, errors, fail, boot, gpuMem, fetched, tag: null, extra: null,
    embedded: true, stub, without: new Set(['cars']), overlap: true, held: false, sim: none, actors: none, rest: none,
    on: (k) => !off.has(k) && !absent.has(k),
    switch: declare,
    switches: () => [...switches.keys()].filter((k) => !absent.has(k)),
    setOff(list) {
      const want = new Set(names(list)), can = app.switches();
      for (const k of can) {
        const on = !want.has(k) && !bootOff.has(k);
        if (on === !off.has(k)) continue;
        if (on) off.delete(k); else off.add(k);
        const s = switches.get(k); s.on = on; for (const f of s.fns) f(on);
      }
      return { off: [...off], unsupported: [...want].filter((k) => !can.includes(k)) };
    },
    charge(name, ms) { if (app.extra) app.extra[name] = (app.extra[name] ?? 0) + ms; },
  };
  const link = envlink(app);
  if (world.moved) app.moved = { url: new URL(world.moved.file, base).href, at: world.moved.at };

  const lists = Object.fromEntries(STAGES.map((k) => [k, []]));
  if (globalThis.__slateLib) app.lib = globalThis.__slateLib;
  openRoam(app);
  if (preset) { app.presetList = preset.listM; app.presetLean = preset.lean ?? null; }
  let count = 0, enc = null, faults = 0;
  const R = relay(device);
  const H = {
    stage: '', enc: null, device: real, width, height, generation: 0, frame,
    view: frame.view, proj: frame.proj, viewProj: frame.viewProj, invViewProj: frame.invViewProj,
    steady: new Float32Array(16), previous: new Float32Array(16), jitter: [0, 0], cut: true,
    color: null, colorTexture: null, depth: null, depthTexture: null, gbuf: [null, null, null], gbufTextures: [null, null, null], motion: null, motionTexture: null, shadow: null,
    flush() { if (!R.cur || app.first4?.flush()) return; R.send(); R.open(); },
  };
  let seen = null, posed = false, dropped = false;
  const unused = new Proxy(function () {}, { get: (_, k) => (k === 'then' ? undefined : unused), apply: () => unused });
  app.hooks = {
    has: (k) => (app.solo ? !!app.solo[k] : lists[k].length > 0),
    tail(e) {
      const T = {};
      dropped = false;
      for (const k of Object.getOwnPropertyNames(GPUCommandEncoder.prototype)) if (k !== 'constructor' && typeof e[k] === 'function') T[k] = (...a) => (dropped ? unused : e)[k](...a);
      return T;
    },
    run(k, e, f, target, shadow = null) {
      const L = app.solo ? (app.solo[k] ? [app.solo[k]] : []) : lists[k];
      if (!L.length) return;
      const S = app.shade, X = S.ultra, T = S.targets, I = X.targets();
      if (seen !== I) {
        seen = I; H.generation++;
        H.width = T.w; H.height = T.h; H.depth = I.depth.view; H.depthTexture = I.depth.t;
        for (let i = 0; i < 3; i++) { const g = S.slots[i] ? T.g[i] : null; H.gbuf[i] = g?.view ?? null; H.gbufTextures[i] = g?.t ?? null; }
        H.motion = X.motion?.tex.view ?? null; H.motionTexture = X.motion?.tex.t ?? null;
      }
      const rt = X.shared.rTemporal;
      if (rt) { H.jitter[0] = rt.jitter[0]; H.jitter[1] = rt.jitter[1]; H.previous.set(rt.prevViewProj); H.cut = !!rt.reset; }
      H.stage = k; H.enc = e; H.color = target?.view ?? null; H.colorTexture = target?.t ?? null; H.shadow = shadow;
      const tag = app.tag;
      for (let i = 0; i < L.length; i++) {
        try { L[i](app.up2?.over ? app.up2.over(H) : H); } catch (err) { if (faults++ < 5) fail(`hook ${k}: ${err?.message ?? err}`); }
      }
      app.tag = tag;
      if (app.solo && k === 'late') dropped = true;
    },
  };

  staged.attach(app);
  installFirst2(app);
  const make = async (k, f) => {
    const t = performance.now();
    gpuMem.owner = k;
    try { return await f(); } finally { gpuMem.owner = 'other'; boot[k] = performance.now() - t; }
  };
  app.mipsPlan = await mipsPlan;
  watchBoot(app);
  if (app.mipsPlan) (await import('./room2.js')).room2For(app);
  app.hideable = Q.get('hide') !== '0';
  app.renderer = await make('renderer', () => createRenderer(app));
  applyPreset(app, preset);
  app.loader = await make('loader', () => createLoader(app));
  leanStats(app, app.loader);
  for (const p of [app.renderer, app.loader]) for (const [k, f] of Object.entries(p?.switches ?? {})) declare(k, typeof f === 'function' ? f.bind(p) : null);
  mark = performance.now();
  gpuMem.owner = 'loader';
  await Promise.all([app.loader.ready(frame), app.renderer.compiled]);
  gpuMem.owner = 'other';
  lap('ready');
  await app.first2?.end();

  const T = (app.timing = { load: 0, sim: 0, rest: 0, draw: 0, total: 0, actors: 0, submit: 0 });
  let owed = 0, fresh = false, settling = null, broken = 0;

  function step(dt) {
    const a = performance.now();
    owed += dt; frame.t += dt; fresh = true;
    if (!settling || app.loader.left?.(frame) || app.loader.away || app.landing?.gone) { gpuMem.owner = 'loader'; app.loader.update(frame); gpuMem.owner = 'other'; }
    T.load = performance.now() - a;
  }
  function draw(target) {
    const a = performance.now();
    frame.dt = fresh ? owed : 0; owed = 0; fresh = false; frame.n++;
    gpuMem.owner = 'renderer';
    try {
      link.tick(frame.dt);
      if (count) {
        if (!app.shade.ultra.shared.rTemporal) { H.previous.set(posed ? H.steady : frame.viewProj); H.cut = !posed; }
        H.steady.set(frame.viewProj); posed = true;
        enc = R.open();
        app.renderer.frame(enc, frame, target, null);
        R.send();
      } else {
        enc = device.createCommandEncoder(FRAME);
        app.renderer.frame(enc, frame, target, null);
        device.queue.submit([enc.finish()]);
      }
      broken = 0;
    } catch (e) {
      R.cur = null; app.tag = null;
      project(); aim();
      if (broken++ < 3) fail(e);
    } finally { gpuMem.owner = 'other'; }
    T.draw = T.total = performance.now() - a;
  }

  {
    const tex = real.createTexture({ size: [width, height], format, usage: USAGE, label: 'engine-first' });
    const view = tex.createView();
    step(0);
    if (app.first4 && Q.get('dboot') !== '0') await app.first4.first(() => draw(view), true);
    else { draw(view); await real.queue.onSubmittedWorkDone(); }
    tex.destroy();
  }
  app.bootDone();
  lap('first');
  app.loadMs = boot.total = performance.now() - t0;
  link.bind();
  bootLight(app);
  app.stats = () => ({ render: app.renderer.stats(), load: app.loader.stats() });

  const X = app.shade.ultra, { U, AT, csm } = X, three = (k) => Array.from(U.subarray(AT[k], AT[k] + 3));
  const lighting = {
    sun: three('sun'), light: three('light'), ambient: three('amb'), exposure: X.exposure, readExposure: () => app.shade.exposure(),
    cascades: csm.tex.t, cascadesView: csm.tex.view, views: csm.slots.map((s) => s.out), redrawShadows: () => { csm.dirty = true; },
    gbufWGSL: X.GBUF_WGSL, commonWGSL: X.COMMON, uniforms: X.ubuf,
  };

  const hide = extend(app.renderer.hide);
  return {
    app, lighting, counts: app.renderer.counts,
    hide: (key, on = true) => hide?.hide(key, on) ?? false,
    hideBox: (id, box) => hide?.box(id, box),
    move: (key, m) => hide?.move(key, m) ?? false,
    hiding: hide ?? null,
    pose(eye, rot, fov, near, far, car) {
      frame.eye[0] = eye[0]; frame.eye[1] = eye[1]; frame.eye[2] = eye[2];
      for (let i = 0; i < 4; i++) q[i] = rot[i];
      if (fov !== frame.fov || near !== frame.near || far !== frame.far) { frame.fov = fov; frame.near = near; frame.far = far; project(); }
      if (car) for (let i = 0; i < 4; i++) frame.car[i] = car[i];
      if (app.roam) app.roam.anchored = !!car;
      aim();
    },
    step, draw, envlink: link,
    resize(w, h) {
      w = Math.max(1, Math.floor(w)); h = Math.max(1, Math.floor(h));
      if (w === frame.width && h === frame.height) return;
      frame.width = w; frame.height = h; project(); aim();
      app.renderer.resize(w, h); app.loader.resize?.(w, h);
      csm.dirty = true;
    },
    pending: () => app.loader.pending(),
    passing: (on) => app.loader.passing?.(on),
    settle(x, z) {
      const f = { ...frame, eye: Float32Array.from(frame.eye), car: Float32Array.from(frame.car) };
      if (app.roam) {
        const at = app.roam.anchored ? f.car : f.eye;
        if (Math.hypot(at[0] - x, at[2] - z) > 20) { f.car[0] = f.eye[0] = x; f.car[2] = f.eye[2] = z; f.eye[1] = f.car[1] + 2.5; app.roam.cut = true; }
      } else if (Math.hypot(f.eye[0] - x, f.eye[2] - z) > 20) {
        const { row, d } = nearest(world.path, x, z);
        if (d < 30) {
          f.eye.set([row[1], row[2], row[3]]); f.view = viewFrom(f.eye, row.slice(4, 8));
          f.viewProj = mul(f.proj, f.view); f.invViewProj = invert(f.viewProj);
        } else { f.eye[0] = x; f.eye[2] = z; }
      }
      const job = (settling = app.loader.ready(f).then(() => { const pipes = Q.get('dboot') !== '0' ? app.first4?.settle() : null; return pipes && app.loader.capped?.() ? app.loader.pipes(pipes) : pipes; }).catch(fail).finally(() => { if (settling === job) settling = null; }));
      return job;
    },
    hook(stage, fn) {
      const L = lists[stage];
      if (!L) throw new Error(`engine: no stage ${stage}`);
      L.push(fn); count++;
      return () => { const i = L.indexOf(fn); if (i >= 0) { L.splice(i, 1); count--; } };
    },
  };
}
