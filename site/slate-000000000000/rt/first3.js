// Shorter cold boot of the ultra look: the small passes of lighting and post no longer hold up the heavy pipelines,
// and those the scene never runs are not compiled.
//
// bake/first3-prep.mjs records in <data>/first3.json which passes run during boot, which run in frames along the
// route and which never run. With that record:
//   - passes that run during boot are compiled and awaited as before
//   - passes frames run compile in the background; the first frame waits for them
//   - the rest compile only if something runs them, or ahead when a probe will toggle switches
// Callers get a stand-in at once, and bind groups made for it are stand-ins too. Both resolve when bound.
// By default the record is ultra/dboot/passes.json (bake/dboot-gen.mjs), and a pass needed unexpectedly is left out
// of frames until compiled. ?first3=fill compiles the passes left out in the background. ?dboot=0 reads first3.json.
// ?first3=0 turns this off. ?first3=-skip compiles every pass, still in the background. ?first3=record is for the baker.
import { twinCuts } from './first3-twin.js';
import { dbootOn, fetchPasses } from './dboot.js';

export const RECORD = 'first3.json';
// Options that may change which passes run without changing their code.
const SHAPES = /^(off|without|plugins|add|drop|chain|gbuf|nossr|tier|tier\..*|q\..*|pack|ledger|targets|motion|motion2|heavy|.*debug|carsoff|firstdiag)$/;

// Switches that bring in no other pass.
const QUIET = new Set(['stream', 'sim', 'rest', 'aa', 'base', 'none', 'rest-hud']);

export function fnv(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}
// Switching gc-* savings off changes no recorded pass.
const gcShape = ([k, x]) => (k === 'off' && x.includes('gc-') ? [k, x.split(/[+.,\s]/).filter((n) => n && !n.startsWith('gc-')).join(',')] : [k, x]);
export const shapeOf = (Q) => [...Q].map(gcShape).filter(([k, x]) => k !== 'off' || x).filter(([k, x]) => SHAPES.test(k) || (k === 'q' && x === 'low')).map(([k, x]) => `${k}=${x}`).sort().join('&');
export const passKey = (label, code) => `${label.slice(6)}:${fnv(code)}`;

class StandIn {
  constructor(P) { this.P = P; this.label = P.label; }
  getBindGroupLayout(i) { return this.P.real ? this.P.real.getBindGroupLayout(i) : (this.P.layouts[i] ??= new Layout(this.P, i)); }
}
class Layout { constructor(P, i) { this.P = P; this.i = i; this.label = ''; } }
class Group { constructor(L, desc) { this.L = L; this.desc = desc; this.real = null; this.label = desc.label ?? ''; } }

const ours = (desc) => desc?.layout === 'auto' && typeof desc.label === 'string' && desc.label.startsWith('shade.');

/** `beforeProbe(fn)` runs fn before a probe that toggles switches starts. */
export function installFirst3(app, { beforeProbe, every }) {
  const Q = app.Q, v = Q?.get('first3') ?? '';
  if (!Q || Q.get('look') !== 'ultra' || v === '0' || !globalThis.GPUDevice) return null;
  const parts = v.split(/[,+ ]/), use = (k) => !parts.includes('-' + k);
  const d = app.device, info = (app.boot.first3 = { passes: 0, later: 0, skipped: 0, unknown: 0, missed: 0 });
  const D = d.inner ?? GPUDevice.prototype, mk = D.createShaderModule, codes = new WeakMap();
  let booting = true;
  D.createShaderModule = function (desc) { const m = mk.call(this, desc); if (booting && m && typeof desc?.code === 'string') codes.set(m, desc.code); return m; };
  const codeOf = (desc) => codes.get((desc.fragment ?? desc.compute)?.module);

  if (use('twin') && !every) twinCuts(app, codeOf, info);

  const raw = { r: d.createRenderPipelineAsync, c: d.createComputePipelineAsync, rs: d.createRenderPipeline, cs: d.createComputePipeline };
  const group0 = d.createBindGroup;
  const record = parts.includes('record');
  let known = null, skip = false;
  const wide = dbootOn(Q), mode = app.embedded ? 'embed' : 'alone';
  // One record per way the engine runs, since the embedded engine leaves plugins out.
  const loaded = record || every || !app.get ? Promise.resolve() : (wide ? fetchPasses(app, mode) : app.get(RECORD).then((r) => r.json())).then((R) => {
    if (wide) {
      if (!R) return;
      info.from = R.from;
    } else if (R?.version !== 1) return;
    known = R.passes; skip = use('skip') && (R.shape ?? '') === shapeOf(Q);
  }, () => {});

  const all = [], jobs = new Set(), seen = new Map();
  let live = false; // frames are being drawn

  const done = (P, p) => { P.real = p; P.desc = null; return p; };
  const start = (P) => {
    if (P.job) return P.job;
    let j;
    try { j = raw[P.k].call(d, P.desc); } catch (e) { j = Promise.reject(e); }
    P.job = j.then((p) => done(P, p), (e) => { P.bad = e; console.error(`first3: ${P.label}: ${e?.message ?? e}`); return null; });
    const w = P.job.finally(() => jobs.delete(w));
    jobs.add(w);
    return P.job;
  };
  const settle = async () => { while (jobs.size) await Promise.all([...jobs]); };
  const everything = () => { for (const P of all) start(P); return settle(); };

  // ---- recording
  if (record) {
    const R = (app.first3rec = { version: 1, shape: shapeOf(Q), passes: {}, phase: 'b' });
    for (const [k, name] of [['r', 'createRenderPipelineAsync'], ['c', 'createComputePipelineAsync']]) d[name] = function (desc) {
      const p = raw[k].call(this, desc), code = ours(desc) && codeOf(desc);
      if (!code) return p;
      const key = passKey(desc.label, code);
      R.passes[key] ??= 'n';
      return p.then((x) => { seen.set(x, key); return x; });
    };
    const note = (x) => { const key = seen.get(x); if (key && R.passes[key] === 'n') R.passes[key] = R.phase; };
    hookSet(note);
    return (app.first3 = { join: (c) => { R.phase = 'f'; return c; } });
  }

  for (const [k, name] of [['r', 'createRenderPipelineAsync'], ['c', 'createComputePipelineAsync']]) d[name] = function (desc) {
    const code = booting && ours(desc) ? codeOf(desc) : null;
    if (!code) {
      if (!open && !soon && queue.length && desc?.layout !== 'auto') soon = setTimeout(release, 0);
      return raw[k].call(this, desc);
    }
    const self = this;
    return loaded.then(() => {
      info.passes++;
      // Records made before shU.env was appended still hold.
      const was = code.replace(/, peek: array<vec4f, \d+>/, '');
      let how = known?.[passKey(desc.label, code)] ?? known?.[passKey(desc.label, was)] ?? known?.[passKey(desc.label, was.replace(/, env: array<vec4f, \d+>/, ''))];
      // Passes for other hours and weathers never run in a 15:45 recording.
      if (how === 'n' && /^shade\.(renv|r-env|rtod|r-tod|tod|rn|r-night|rw|r-wet|ultra-copy)/.test(desc.label)) how = 'f';
      if (!how) info.unknown++;
      // A pass the record does not know may run during boot, so it is awaited as before.
      if (!how || how === 'b' || !booting) return raw[k].call(self, desc);
      const P = { k, desc, label: desc.label, real: null, job: null, bad: null, layouts: [] };
      P.stand = new StandIn(P);
      all.push(P);
      if (how === 'n' && skip) info.skipped++;
      else { info.later++; if (open) start(P); else queue.push(P); }
      return P.stand;
    });
  };
  // Held until the heavy pipelines have been asked for, so that those start first.
  const queue = [];
  let open = false, soon = 0;
  const release = () => { open = true; for (const P of queue.splice(0)) start(P); };

  d.createBindGroup = function (desc) {
    const L = desc?.layout;
    if (!(L instanceof Layout)) return group0.call(this, desc);
    if (L.P.real) return group0.call(this, { ...desc, layout: L.P.real.getBindGroupLayout(L.i) });
    return new Group(L, { label: desc.label, entries: Array.from(desc.entries, (e) => ({ binding: e.binding, resource: e.resource })) });
  };
  const need = (P) => {
    if (P.real) return P.real;
    if (P.bad) throw new Error(`first3: ${P.label} failed to compile`);
    if (wide && live) {
      // Never stall a frame: compile in the background and leave the draw out meanwhile.
      if (!P.job) { info.missed++; info.missedName = P.label.slice(6, 40); start(P); }
      return null;
    }
    info.missed++;
    if (live || !P.job) info.missedName = P.label.slice(6, 40);
    return done(P, raw[P.k + 's'].call(d, P.desc));
  };
  hookSet(null, (x) => (x instanceof StandIn ? need(x.P) : x), (g) => {
    if (!(g instanceof Group)) return g;
    if (g.real) return g.real;
    const p = need(g.L.P);
    return p && (g.real = group0.call(d, { label: g.desc.label, layout: p.getBindGroupLayout(g.L.i), entries: g.desc.entries }));
  }, wide);
  // On request, passes left out at boot follow in the background, a few at a time.
  const fill = async () => {
    const rest = all.filter((P) => !P.job);
    for (let i = 0; i < rest.length; i += 2) { await Promise.all(rest.slice(i, i + 2).map(start)); info.filled = Math.min(rest.length, i + 2); }
  };

  beforeProbe((lists) => (lists.some((l) => l.some((n) => !QUIET.has(n))) ? everything() : null));
  return (app.first3 = {
    all: everything,
    /** Joins `compiled`, the renderer's wait for its own pipelines. */
    join(compiled) { release(); const j = compiled.then(() => this.settle()); j.catch(() => {}); return j; },
    /** Resolves once every pass frames are expected to run has compiled. */
    async settle() {
      const t = performance.now();
      release();
      if (live && wide) return;
      await settle();
      booting = false; live = true;
      info.wait = Math.round(performance.now() - t);
      if (wide && parts.includes('fill')) setTimeout(fill, 2000);
      const bad = all.find((P) => P.bad);
      if (bad) throw new Error(`shade pass ${bad.label.slice(6)}: ${bad.bad.message ?? bad.bad}`);
    },
  });
}

/** Sees or replaces what passes bind. Stand-in encoders of local tools are plain objects. */
const WORK = ['draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect', 'dispatchWorkgroups', 'dispatchWorkgroupsIndirect'];
function hookSet(note, pipe, group, omit) {
  const wrap = (o) => {
    const set = o.setPipeline, bind = o.setBindGroup;
    if (note) { o.setPipeline = function (x) { note(x); return set.call(this, x); }; return; }
    if (omit) {
      const off = new WeakMap(), noop = () => {};
      o.setPipeline = function (x) {
        const p = pipe(x);
        if (p === null) {
          if (!off.has(this)) { const was = WORK.filter((k) => o[k]).map((k) => [k, Object.hasOwn(this, k) ? this[k] : null]); off.set(this, was); for (const [k] of was) this[k] = noop; }
          return;
        }
        const was = off.get(this);
        if (was) { off.delete(this); for (const [k, f] of was) { if (f) this[k] = f; else delete this[k]; } }
        return set.call(this, p);
      };
      o.setBindGroup = function (i, g, ...a) { const b = group(g); if (b === null && g) return; return bind.call(this, i, b, ...a); };
      return;
    }
    o.setPipeline = function (x) { return set.call(this, pipe(x)); };
    o.setBindGroup = function (i, g, ...a) { return bind.call(this, i, group(g), ...a); };
  };
  for (const C of [GPURenderPassEncoder, GPUComputePassEncoder]) wrap(C.prototype);
  if (globalThis.GPURenderBundleEncoder) wrap(GPURenderBundleEncoder.prototype);
  const E = GPUCommandEncoder.prototype;
  for (const k of ['beginRenderPass', 'beginComputePass']) {
    const f = E[k];
    E[k] = function (desc) {
      const p = f.call(this, desc);
      if (p && !p.__f3 && Object.getPrototypeOf(p) === Object.prototype) { p.__f3 = 1; wrap(p); }
      return p;
    };
  }
}
