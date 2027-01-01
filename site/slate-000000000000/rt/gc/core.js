// gc-core: work the engine does the expensive way.
//   gc-core-cull  serial steps of culling spread over many threads (core-cull.js)
//   gc-core-tex   texture rows resolved per vertex and unused maps left out of ufast's pipelines (core-wgsl.js)
//   gc-core-vert  displacement, motion and spare values leave the vertex path of groups that never need them
//                 (core-vert.js, and core-lean.js for gc-lean's pipelines)
// ?off=gc-core at load leaves the engine untouched. ?gclive=1 builds both paths for live toggling of gc-core and
// gc-core-cull. Under a measuring probe it also builds, before measuring, each mix of parts the probe will try;
// ?gclive=all builds ahead the paths with each part off alone. Otherwise tex and vert are set at load.
import { FAMILY } from '../format.js';
import { Textures } from '../render-tex.js';
import { planned } from '../boot.js';
import { tagFams } from '../ultra/ufast-wgsl.js';
import { TEX, needs, slotsOf, texWGSL } from './core-wgsl.js';
import { leanVertWGSL } from './core-lean.js';
import { MOVES, ANY, moves, vertWGSL, idsWGSL } from './core-vert.js';
import { cullSwap } from './core-cull.js';

const T = 1, V = 2, BITS = { tex: T, vert: V };
const famOf = (f) => (typeof f === 'number' ? f & 255 : FAMILY[f ?? 'standard'] ?? 0);
const MAPS = ['color', 'normal', 'orm', 'emissive'];

/** Called before ufast is created, so that it sits beneath ufast's wrappers of the device. */
export function core(app, E) {
  const Q = app.Q ?? new URLSearchParams();
  if (!app.switch || !app.embedded) return E;
  const live = Q.has('gclive') && Q.get('gclive') !== '0', each = Q.get('gclive') === 'all', probed = live && !!globalThis.__macProbe;
  const state = { on: false, why: '' };
  const sw = app.switch('gc-core', (v) => { state.on = v && !state.why; });
  (app.gc ??= {}).core = state;
  if (!sw.on && !live) { state.why = 'off'; return E; }
  const notes = (state.notes = {});
  const note = (k, e) => { if (!notes[k]) { notes[k] = String(e?.message ?? e).slice(0, 200); console.warn(`gc-core ${k}: ${notes[k]}`); } };
  const info = (state.info = { built: 0, still: 0, lean: 0, cull: false });
  const d = app.device;
  const cull = app.switch('gc-core-cull');
  if (live || cull.on) cullSwap(d, () => sw.on && cull.on, (e) => note('cull', e), (n) => { info.cull = n > 0; }, live);
  const frame0 = E.frame;
  state.on = sw.on;
  if (Q.get('ufast') === '0' || E.config.views) {
    note('shaders', 'needs ufast and no extra views');
    return E;
  }
  const part = Object.fromEntries(Object.keys(BITS).map((k) => [k, app.switch(`gc-core-${k}`)]));
  const asked = () => Object.entries(BITS).reduce((m, [k, b]) => m | (part[k].on ? b : 0), 0);
  const first = asked();

  // ---- what the layers declare
  const need = new Map();
  let every = 0;
  const declare = () => { for (const Y of app.layers ?? []) for (const m of Y.materials ?? []) {
    const f = famOf(m.family), t = m.tex ?? {};
    const k = needs(m.flags ?? 0, MAPS.map((s) => t[s] !== undefined && t[s] !== null && t[s] >= 0)) | moves(E.config, f, m.flags ?? 0);
    need.set(f, (need.get(f) ?? 0) | k); every |= k;
  } };
  declare();
  let narrow = false, slots = 0, broken = 0, gen = 0, cur = '';

  // ---- variants
  tagFams.on = true;
  const jobs = new Set();
  const ahead = !live ? [] : each ? [0, ...Object.values(BITS).filter((b) => first & b).map((b) => first & ~b)] : [0];
  const codes = new WeakMap(), labels = new WeakMap(), mods = new Map(), list = [], swapTo = new Map();
  // Modules go through the same wrappers as the originals, so edits made beneath still reach them.
  const mk = d.createShaderModule;
  d.createShaderModule = function (desc) {
    const m = mk.call(this, desc);
    if (typeof desc?.code === 'string' && (desc.code.includes('fn slSurf(') || desc.code.includes('fn lnFs('))) { codes.set(m, desc.code); labels.set(m, desc.label ?? 'gc-core'); }
    return m;
  };
  const mkp = d.createRenderPipelineAsync;
  // Cutouts keep the vertex code of their prepass, whose depth they must match exactly.
  const eff = (R, x) => x & R.mask;

  function source(R, x) {
    let per = mods.get(R.mod);
    if (!per) mods.set(R.mod, (per = new Map()));
    if (per.has(x)) return per.get(x);
    let code = R.code;
    const main = x === eff(R, first);
    // Code of another shape keeps its original form and costs the other part nothing.
    const trim = (k, f) => { try { code = f(code); } catch (e) { note(k, e); } };
    if (R.lean) { trim('vert', leanVertWGSL); if (main && code !== R.code) info.lean++; }
    else {
      const k = R.fams ? R.fams.reduce((a, f) => a | (need.get(f) ?? (TEX | ANY)), 0) : every;
      if (x & V) { trim('vert', (c) => vertWGSL(c, E.config, R.fams, k)); if (main && !(k & MOVES)) info.still++; }
      if (x & T) trim('tex', (c) => texWGSL(c, { need: k & TEX }));
      if (x & V && narrow) trim('vert', idsWGSL);
    }
    let m = R.mod;
    if (code !== R.code) {
      // first3 lends modules only between pipelines whose code after the family tag agrees.
      code += `\n//gc-core ${x}\n`;
      d.pushErrorScope('validation'); m = mk.call(d, { label: labels.get(R.mod), code }); d.popErrorScope();
    }
    per.set(x, m);
    return m;
  }
  function variant(R, x) {
    x = eff(R, x);
    let W = R.v.get(x);
    if (W) return W;
    R.v.set(x, (W = { p: null }));
    let desc = R.desc;
    const m = x ? source(R, x) : R.mod;
    if (m !== R.mod) desc = { ...desc, vertex: { ...desc.vertex, module: m }, fragment: { ...desc.fragment, module: m } };
    W.job = mkp.call(d, desc).then((p) => { W.p = p; if (m !== R.mod) info.built++; gen++; return p; });
    jobs.add(W.job); W.job.catch(() => {}).finally(() => jobs.delete(W.job));
    return W;
  }

  d.createRenderPipelineAsync = function (desc) {
    const v = desc?.vertex, f = desc?.fragment, code = first && slots && v && !E.bare ? codes.get(v.module) : null;
    if (!code || !f || f.module !== v.module) return mkp.call(this, desc);
    const lean = v.entryPoint === 'lnVs' && f.entryPoint === 'lnFs';
    const plain = v.entryPoint === 'slVs' && ['slOpaque', 'slCut', 'slFade', 'ufEq'].includes(f.entryPoint);
    const opaque = plain && f.entryPoint === 'slOpaque' && desc.primitive?.cullMode === 'back' && desc.depthStencil?.depthCompare !== 'equal';
    const mask = lean ? V : opaque ? T | V : plain ? T : 0;
    if (!(mask & first)) return mkp.call(this, desc);
    const tag = /\/\/fams:([\d,]+);/.exec(code);
    const R = { desc, mod: v.module, code, lean, mask, fams: tag ? tag[1].split(',').map(Number) : null, v: new Map(), h: null };
    const main = variant(R, first & ~broken).job.catch((e) => { note('shaders', `${desc.label}: ${e?.message ?? e}`); return variant(R, 0).job; });
    const more = ahead.map((x) => variant(R, x).job.catch(() => null));
    return Promise.all([main, ...more]).then(([p]) => { R.h = p; list.push(R); gen++; return p; });
  };

  function refresh() {
    const x = sw.on ? asked() & ~broken : 0, k = `${x}|${gen}`;
    if (k === cur) return;
    cur = k; swapTo.clear();
    if (probed && x && !ahead.includes(x)) ahead.push(x);
    for (const R of list) {
      let W = R.v.get(eff(R, x));
      // Only a broken assumption builds after load; a switch without its variant keeps what is drawn.
      if (!W && (probed || broken)) W = variant(R, x);
      if (W?.p && W.p !== R.h) swapTo.set(R.h, W.p);
    }
  }
  const fail = (b, why) => { if (!(broken & b)) { broken |= b; gen++; note(b & T ? 'tex' : 'vert', why); } };

  // ---- hooks
  const mat0 = E.materials, draw0 = E.draw;
  E.materials = (row, b, n) => {
    mat0(row, b, n);
    if (!(first & ~broken)) return;
    const v = new DataView(b.buffer, b.byteOffset, n * 64);
    for (let i = 0; i < n; i++) {
      const o = i * 64, w = v.getUint32(o + 28, true), f = w & 255;
      // A family no layer declares is drawn through the full shader, which assumes only what was declared.
      const k = need.get(f) ?? every;
      if (first & T & ~broken && needs(w >>> 8, [0, 1, 2, 3].map((j) => v.getUint32(o + 32 + j * 4, true) !== 0xffffffff)) & ~k) fail(T, `a material of family ${f} needs more than its layer declared`);
      if (first & V & ~broken && moves(E.config, f, w >>> 8) & ~k) fail(V, `a material of family ${f} moves more than its layer declared`);
    }
  };
  E.draw = (s, code, Lay) => {
    // Wrappers above this one add maps while the shader is composed (r-night's window masks). Counted only now,
    // they no longer make every pipeline be built a second time.
    if (!slots) declare();
    const out = draw0(s, code, Lay);
    slots = slotsOf(out); narrow = Lay.banks === 1 && (Lay.inst - Lay.mat) / 4 <= 65536;
    return out;
  };
  if (first & T) {
    // A texture row the packed word can't hold turns tex off.
    const setRow = Textures.prototype.setRow;
    Textures.prototype.setRow = function (c, l, x, lo, hi, edge = c.edge) {
      if (x !== 0xffffffff && ((x & 255) > 31 || (x >>> 8) > 2047 || (edge & (edge - 1)) || edge > 32768 || (hi < 255 && (hi > 14 || lo > 15)))) fail(T, 'a texture row does not fit one word');
      return setRow.call(this, c, l, x, lo, hi, edge);
    };
  }
  E.frame = (f) => { frame0(f); refresh(); };

  // Whoever waits for the scene also waits for variants being built.
  const settle = async () => { do { refresh(); await Promise.allSettled([...jobs]); refresh(); } while (jobs.size); };
  // ufast and gc-lean issue every solid draw through E.fast.draw.
  let next = null;
  const go = (p, x, at) => next(swapTo.get(p) ?? p, x, at);
  queueMicrotask(() => {
    const U = app.ufast, F = E.fast;
    if (U?.settle) { const s0 = U.settle; U.settle = async () => { await s0(); await settle(); }; }
    if (F) { const draw = F.draw; F.draw = (b, k, g, ...rest) => { if (!swapTo.size) return draw(b, k, g, ...rest); next = g; return draw(b, k, go, ...rest); }; }
  });
  const probe = probed && globalThis.__macProbe;
  if (typeof probe?.start === 'function') {
    const start = probe.start;
    probe.start = async function (o) {
      try {
        await app.ufast?.settle?.();
        const all = { ...(o?.options ?? {}) }; Object.assign(all, all[o?.side === 'baseline' || o?.side === 'A' ? 'A' : 'B'] ?? {});
        const sets = planned(o, new URLSearchParams(globalThis.location?.search ?? ''));
        if (['all', 1, true, '1'].includes(all.cost)) for (const k of Object.keys(BITS)) sets.push([`gc-core-${k}`]);
        for (const l of sets) {
          const x = l.includes('gc-core') ? 0 : Object.entries(BITS).reduce((m, [k, b]) => (l.includes(`gc-core-${k}`) ? m & ~b : m), first);
          if (x && !ahead.includes(x)) ahead.push(x);
          for (const R of list) variant(R, x).job.catch(() => null);
        }
        await settle();
      } catch (e) { note('probe', e); }
      return start.call(this, o);
    };
  }
  return E;
}
