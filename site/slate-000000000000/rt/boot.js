// Boot timing and the choice of which pipeline variants to build ahead.
//
// app.boot.laps holds finer laps in ms; app.boot.pipes counts pipelines. ?gmeasure builds every variant ahead, as
// measuring switches needs. Without it only what the current switches draw is built, and a probe that will toggle
// switches gets its variants before it starts. ?bootprof also times each stage of the first frame on the GPU.

import { installFirst3 } from './first3.js';

const names = (s) => (Array.isArray(s) ? s : String(s ?? '').split(/[+.,\s]/)).filter(Boolean);
const list = (v) => (!v || v === true || v === 1 || v === '1' || v === 'all' || v === 'on' ? [] : Array.isArray(v) ? v.map(String) : String(v).split(','));

import { installFirst4 } from './first4.js';
import { bootd } from './bootd.js';

export const measuring = (Q) => Q.has('gmeasure') && Q.get('gmeasure') !== '0';

/** Switch sets a probe run will turn off. */
export function planned(info, Q) {
  const x = { ...(info?.options ?? {}) };
  Object.assign(x, x[info?.side === 'baseline' || info?.side === 'A' ? 'A' : 'B'] ?? {});
  for (const [k, v] of Q) if (k.startsWith('hp_')) x[k.slice(3)] = v;
  const held = names(x.hold);
  return [held, ...[...list(x.cost), ...list(x.cycle)].map((c) => [...held, ...names(c)])].filter((l) => l.length);
}

/** Runs `fn(offLists)` before the harness probe starts. */
export function beforeProbe(fn) {
  const probe = globalThis.__macProbe;
  if (globalThis.__slateEmbedded) return;
  if (!probe?.start) return;
  if (!probe.__boot) {
    const todo = (probe.__boot = []), start = probe.start;
    probe.start = async function (info) {
      const lists = planned(info, new URLSearchParams(location.search));
      if (lists.length) {
        const app = globalThis.slate, was = app?.paused;
        if (app) app.paused = true;
        let t;
        try { await Promise.race([Promise.all(todo.map((f) => f(lists))), new Promise((r) => (t = setTimeout(r, 30000)))]); }
        catch (e) { console.warn('boot: preparing variants failed', e); }
        finally { clearTimeout(t); if (app) app.paused = was; }
      }
      return start.call(this, info);
    };
  }
  probe.__boot.push(fn);
}

export function watchBoot(app) {
  installFirst3(app, { beforeProbe, every: measuring(app.Q ?? new URLSearchParams()) });
  const d = app.device, laps = (app.boot.laps = {}), P = (app.boot.pipes = { n: 0, heavy: 0, ms: 0, slowest: 0, kchars: 0 });
  installFirst4(app);
  bootd(app);
  const size = new WeakMap(), mk = d.createShaderModule;
  let on = true;
  d.createShaderModule = function (desc) { const m = mk.call(this, desc); if (on) size.set(m, desc.code?.length ?? 0); return m; };
  for (const k of ['createRenderPipelineAsync', 'createComputePipelineAsync']) {
    const f = d[k];
    d[k] = function (desc) {
      const p = f.call(this, desc);
      if (!on) return p;
      const t = performance.now(), n = size.get((desc.fragment ?? desc.compute ?? desc.vertex)?.module) ?? 0;
      P.n++; P.kchars += n / 1000; if (n > 30000) P.heavy++;
      const done = () => { const ms = performance.now() - t; P.ms += ms; if (ms > P.slowest) { P.slowest = ms; P.slowName = String(desc.label ?? '').slice(0, 36); } };
      p.then(done, done);
      return p;
    };
  }
  /** Adds the time since `t` to a lap. */
  app.lap = (k, t) => { const now = performance.now(); if (on) laps[k] = (laps[k] ?? 0) + now - t; return now; };
  app.bootDone = () => { on = false; P.kchars = Math.round(P.kchars); };
}

/** Draws the first frame and waits for it, splitting the wait into what was queued before, CPU and GPU. */
export async function firstFrame(app, step) {
  const q = app.device.queue, laps = app.boot.laps;
  if (app.first4 && !app.Q.has('bootprof')) return app.first4.first(step);
  let t = performance.now();
  const queued = q.onSubmittedWorkDone().then(() => { laps.queued = performance.now() - t; });
  const prof = app.Q.has('bootprof') ? profiler(app) : null;
  const t0 = performance.now();
  step(0);
  const T = app.timing;
  Object.assign(laps, { firstCpu: T.total, firstSim: T.sim, firstRest: T.rest, firstDraw: T.draw, firstSubmit: T.submit });
  await q.onSubmittedWorkDone();
  laps.firstGpu = performance.now() - t0 - T.total;
  await queued;
  await prof?.();
}

/** Submits each stage of the frame on its own, so the laps show where the GPU spends the first frame. */
function profiler(app) {
  const d = app.device, R = app.renderer, frame = R.frame, own = Object.getOwnPropertyDescriptor(d.queue, 'submit'), submit = d.queue.submit;
  let tag = app.tag, cur = null, inside = false;
  const t0 = performance.now(), marks = [];
  const mark = (name) => marks.push(d.queue.onSubmittedWorkDone().then(() => [name, performance.now()]));
  const send = (l) => submit.call(d.queue, l);
  let first = null;
  const proxy = new Proxy({}, { get: (_, k) => { const v = cur[k]; return typeof v === 'function' ? v.bind(cur) : v; } });
  const fin = () => { if (cur !== first) first.finish = () => null; };
  mark('before');
  R.frame = function (enc, ...a) {
    first = cur = enc; inside = true;
    Object.defineProperty(app, 'tag', { configurable: true, get: () => tag, set: (v) => {
      if (v === tag) return;
      if (tag) { send([cur.finish()]); mark(tag); cur = d.createCommandEncoder(); }
      tag = v;
    } });
    try { return frame.call(this, proxy, ...a); } finally { inside = false; fin(); Object.defineProperty(app, 'tag', { configurable: true, writable: true, enumerable: true, value: tag }); }
  };
  // The caller finishes the encoder it made; the last stage is in `cur`.
  d.queue.submit = (l) => { if (inside) return send(l); send(cur && cur !== first ? [cur.finish()] : l); cur = null; mark('end'); };
  return async () => {
    R.frame = frame;
    if (own) Object.defineProperty(d.queue, 'submit', own); else delete d.queue.submit;
    let t = t0;
    for (const [k, at] of await Promise.all(marks)) { const key = 'gpu_' + k; app.boot.laps[key] = (app.boot.laps[key] ?? 0) + Math.max(0, at - t); t = Math.max(t, at); }
  };
}
