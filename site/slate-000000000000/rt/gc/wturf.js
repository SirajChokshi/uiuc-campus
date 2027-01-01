// gc-wturf: grass blades lit once each instead of once per covered pixel.
// Blade clusters are gathered at the end of their shader group's draw range. After culling, a compute pass keeps
// the blades that face the eye and cover a pixel and lights each with the composed turf response; a light draw
// fills them in. Geometry is untouched, so whenever this steps aside the group's own draw covers every blade.
//
// ?off=gc-wturf at load leaves the engine untouched. ?gclive=1 makes the switch live.
// ?wturfcap=N sets how many blades a frame may light this way.

import { FAMILY } from '../format.js';
import { BINS, counters } from '../render-cull.js';
import { argWords } from '../ultra/ufast-plan.js';
import { LISTS, words as leanWords, split } from './lean-route.js';
import { light, shaders, bindings, ARG } from './wturf-blade.js';
import { ublade } from './ublade.js';

const NAME = 'gc-wturf';
const MARK = 64; // cluster info bit of blade clusters
const famOf = (f) => (typeof f === 'number' ? f & 255 : FAMILY[f ?? 'standard'] ?? 0);
const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`culling has another shape`); return s.replace(a, () => b); };

/** Unmarked grass or marked mown blades, without textures. */
function isBlade(m) {
  if (famOf(m.family) !== 3 || ['color', 'normal', 'orm', 'emissive'].some((k) => (m.tex?.[k] ?? -1) >= 0)) return false;
  if ((m.emissive ?? []).some((v) => v > 0) || ((m.flags ?? 0) & (4 | 32 | 128))) return false;
  const p = (m.param ?? 0) >>> 0;
  if ((p & 255) !== 3) return false;
  return ((p >>> 20) & 15) !== 10 || (((p >>> 8) & 15) === 6 && p >>> 24 === 0);
}

/** Records the lighting bindings, which only fragments may read, so that a compute pass can read some of them. */
export function watch(app, ctx) {
  const Q = app.Q ?? new URLSearchParams();
  if (String(Q.get('off') ?? '').split(/[+.,\s]/).includes(NAME) && !Q.has('gclive')) return;
  const d = app.device, mkL = d.createBindGroupLayout, mkG = d.createBindGroup;
  let layout = null;
  d.createBindGroupLayout = function (desc) {
    const l = mkL.call(this, desc);
    if (!layout && desc?.label === 'shade') { layout = l; ctx.wturfShade = { entries: new Map(desc.entries.map((e) => [e.binding, e])), res: null }; }
    return l;
  };
  d.createBindGroup = function (desc) {
    if (layout && desc?.layout === layout && !ctx.wturfShade.res) ctx.wturfShade.res = new Map(desc.entries.map((e) => [e.binding, e.resource]));
    return mkG.call(this, desc);
  };
}

/** Moves blade clusters of the first opaque bucket to the last bin of their group, in the first bank. */
function cullPatch(src, group) {
  const bank = /let bank = select\(\(c\.info >> 8u\) & 0xffffu, 0u, ([^;]*)\);/.exec(src);
  if (!bank) throw new Error('culling has another shape');
  const s = swap(src, bank[0], `let bank = select((c.info >> 8u) & 0xffffu, 0u, (kind == 0u && (c.info & ${MARK}u) != 0u) || (${bank[1]}));`);
  return swap(s, 'key = g * per + min(u32(k * f32(per)), per - 1u);',
    `key = g * per + min(u32(k * f32(per)), per - 1u);
      if (kind == 0u && g == ${group}u) { key = g * per + select(min(u32(k * f32(per)), per - 2u), per - 1u, (c.info & ${MARK}u) != 0u); }`);
}

/** Called by gc-lean. Returns null when off. */
export function wturf(app, E, ctx) {
  const Q = app.Q ?? new URLSearchParams(), info = { on: false, why: '' };
  (app.gc ??= {}).wturf = info;
  const live = Q.has('gclive') && Q.get('gclive') !== '0';
  let P = null; // built pipelines
  const sw = app.switch(NAME, (v) => { if (P) { info.on = v; info.why = v ? '' : 'switched off'; } });
  if (!sw.on && !live) { info.why = 'off'; return null; }
  const UB = ublade(app, live);
  const d = app.device;
  const cap = Math.max(1024, +(Q.get('wturfcap') ?? 0) || 1 << 18);
  info.why = 'not planned';
  const stop = (e) => { info.on = false; info.why = String(e?.message ?? e).slice(0, 200); B = null; P = null; };

  let B = null, R = null, host = null, steady = null, at = 0, spare = 0, routed = false, job = null, next = null, now = false, seen = false;

  const api = {
    /** `M` is the composed shader with cost switches compiled in; `table` maps family to group. */
    plan(M, G, table, of) {
      const t0 = performance.now();
      try {
        const rows = new Set(), params = new Set(), kinds = new Map(); let r = 0, windy = 0;
        for (const Y of app.layers ?? []) for (const m of Y.materials ?? []) {
          if (isBlade(m) && (of?.[r] ?? -1) < 0) { rows.add(r); params.add((m.param ?? 0) >>> 0); kinds.set(r, (3 | ((m.flags ?? 0) << 8)) >>> 0); windy |= (m.flags ?? 0) & 64 ? 2 : 1; }
          r++;
        }
        if (!rows.size) { info.why = ''; return; }
        const group = table[3];
        if (!(group >= 0)) throw new Error('foliage has no shader group');
        if (!ctx.wturfShade?.res) throw new Error('lighting bindings unknown');
        if (!E.wturfU) throw new Error('engine uniform unknown');
        const L = light(M, [...params], G);
        if (E.config.wind && (windy === 3 || (windy === 1 && E.config.wind.all))) throw new Error('blades differ in how wind moves them');
        B = { rows, kinds, group, L, windy: windy === 2 };
        info.why = '';
      } catch (e) { stop(e); }
      info.ms = Math.round(performance.now() - t0);
    },
    attach(h, ok) { host = h; steady = ok; },
    /** Extra counter words for the split draw. `size` is the first word ufast owns. */
    words(size, banks) { at = size; spare = argWords(banks) + leanWords(banks); return 16; },
    cull(src, banks) {
      if (!B) return src;
      try { const s = cullPatch(src, B.group); B.banks = banks; routed = true; return s; } catch (e) { stop(e); return src; }
    },
    materials(row, b, n) {
      if (!B) return;
      const v = new DataView(b.buffer, b.byteOffset, n * 64);
      for (let i = 0; i < n; i++) if (B.rows.has(row + i) && v.getUint32(i * 64 + 28, true) !== B.kinds.get(row + i)) B.rows.delete(row + i);
    },
    piece(piece, matBase) {
      if (!routed || !B) return piece;
      return split(piece, matBase, (row) => { if (!B.rows.has(row)) return 0; seen = true; return 1; });
    },
    cluster(pass, mat) { return routed && B && pass === 0 && B.rows.has(mat) ? MARK : 0; },
    start() {
      if (job || !routed || !B || !host || !R) return;
      const D = host.desc(), head = host.head();
      if (!D || head === null) return;
      job = build(D, head).then((p) => { P = p; info.on = sw.on; info.why = sw.on ? '' : 'switched off'; }, (e) => { stop(e); console.warn(`${NAME}: ${info.why}`); });
      host.track(job);
    },
    /** From the renderer. */
    renderer(r) {
      R = r;
      const F = E.fast, draw0 = F.draw;
      F.draw = (b, k, go, ...rest) => { if (!now || b || k) return draw0(b, k, go, ...rest); next = go; return draw0(b, k, api.draw, ...rest); };
      api.start();
    },
    /** Before the main pass. */
    before(enc) {
      now = false;
      if (!P) return;
      const ok = sw.on && steady() && String(app.ufast?.info.mode).startsWith('split');
      info.on = ok; info.why = ok ? '' : sw.on ? 'standing aside' : 'switched off';
      if (!ok || !seen) return;
      bind();
      UB?.sync(P.work);
      const ctr = R.ctr;
      enc.copyBufferToBuffer(ctr, (at + B.group * 8) * 4, P.work, ARG.group * 4, 16);
      enc.copyBufferToBuffer(ctr, P.bin * 4, P.work, ARG.bin * 4, 8);
      enc.copyBufferToBuffer(ctr, (at + B.group * 8 + 3) * 4, P.work, ARG.count * 4, 4); // never written by culling
      const p = enc.beginComputePass(P.pass);
      p.setBindGroup(0, R.g0b, R.viewOff, 0, 1);
      p.setBindGroup(1, P.g1); p.setBindGroup(2, P.g2); p.setBindGroup(3, P.g3);
      p.setPipeline(P.cull); p.dispatchWorkgroups(1024);
      p.setPipeline(P.light); p.dispatchWorkgroups(1024);
      p.end();
      enc.copyBufferToBuffer(P.work, 0, R.args, R.argsAt + spare * 4, 64);
      now = true;
      if (live && P.idle && --P.wait <= 0) look(enc);
    },
    /** Takes over the draw of the foliage group. */
    draw(pipe, x, off) {
      if (!now || off !== B.group * 32) return next(pipe, x, off);
      now = false;
      next(pipe, 0, spare * 4);
      const p = R.pass();
      p.setPipeline(P.draw); p.setBindGroup(0, P.d0); p.setBindGroup(1, P.d1);
      p.drawIndirect(R.args, R.argsAt + (spare + ARG.draw) * 4);
      R.restore(p);
    },
  };

  async function build(D, head) {
    const S = ctx.wturfShade;
    const per = BINS[0] / LISTS;
    const K = shaders(B.L, { cap, motion: true, windy: B.windy, sway: !!UB });
    const used = bindings(K.compute, ['wtCull', 'wtLight']).filter((x) => x.g === 2);
    if (6 + used.filter((x) => /storage/.test(x.decl)).length > d.limits.maxStorageBuffersPerShaderStage) throw new Error('too many storage buffers');
    const buf = (binding, visibility, type = 'read-only-storage') => ({ binding, visibility, buffer: { type } });
    const lay = (entries) => d.createBindGroupLayout({ label: NAME, entries });
    const pl = (...bindGroupLayouts) => d.createPipelineLayout({ bindGroupLayouts });
    const l1 = lay([buf(0, 4), buf(1, 4), buf(2, 4), buf(5, 4), buf(6, 4, 'storage'), buf(7, 4, 'storage')]);
    const l2 = lay(used.map(({ b, name }) => { const e = S.entries.get(b); if (!e || !S.res.has(b)) throw new Error(`binding ${name} unknown`); return { ...e, visibility: 4 }; }));
    const l3 = lay([buf(0, 4, 'uniform')]);
    const ld = lay([buf(7, 1)]);
    const mod = (label, code) => { d.pushErrorScope('validation'); const m = d.createShaderModule({ label: `${NAME} ${label}`, code }); d.popErrorScope(); return m; };
    const cm = mod('light', head + K.compute), dm = mod('draw', head + K.draw);
    const cl = pl(R.g0, l1, l2, l3);
    const comp = (module, layout, entryPoint) => d.createComputePipelineAsync({ label: `${NAME} ${entryPoint}`, layout, compute: { module, entryPoint } });
    const [cull, lit, draw] = await Promise.all([
      comp(cm, cl, 'wtCull'), comp(cm, cl, 'wtLight'),
      host.make({ ...D, label: `${NAME} draw`, layout: pl(E.empty, ld), primitive: { ...D.primitive, cullMode: 'none' },
        vertex: { module: dm, entryPoint: 'wtVs' }, fragment: { ...D.fragment, module: dm, entryPoint: 'wtFs' } }),
    ]);
    const size = cap * K.stride * 16;
    const out = d.createBuffer({ label: NAME, size, usage: 0x80 });
    const work = d.createBuffer({ label: NAME, size: ARG.words * 4, usage: 0x80 | 4 | 8 });
    info.mb = +(size / 1e6).toFixed(1);
    return {
      cull, light: lit, draw, l1, out, work, seen: [], pass: { label: NAME },
      bin: counters(B.banks).bin + (B.group * per + per - 1) * 2,
      d0: d.createBindGroup({ layout: E.empty, entries: [] }),
      g2: d.createBindGroup({ layout: l2, entries: used.map(({ b }) => ({ binding: b, resource: S.res.get(b) })) }),
      g3: d.createBindGroup({ layout: l3, entries: [{ binding: 0, resource: { buffer: E.wturfU } }] }),
      d1: d.createBindGroup({ layout: ld, entries: [{ binding: 7, resource: { buffer: out } }] }),
      idle: true, wait: 2, back: null,
    };
  }
  function bind() {
    const n = R.now(), l = [n.verts, n.ent, n.tab, n.idx];
    if (l.every((x, i) => x === P.seen[i])) return;
    P.seen = l;
    const e = (binding, buffer) => ({ binding, resource: { buffer } });
    P.g1 = d.createBindGroup({ layout: P.l1, entries: [e(0, n.verts), e(1, n.ent), e(2, n.tab), e(5, n.idx), e(6, P.work), e(7, P.out)] });
  }
  /** Under gclive, reports now and then how many blades were lit. */
  function look(enc) {
    const S = P;
    S.back ??= d.createBuffer({ size: 64, usage: 9 });
    S.idle = false;
    enc.copyBufferToBuffer(S.work, ARG.group * 4, S.back, 0, 64);
    queueMicrotask(() => S.back.mapAsync(1).then(() => {
      const v = new Uint32Array(S.back.getMappedRange()); info.lit = v[8]; info.tris = v[4] / 3; S.back.unmap();
      S.wait = 30; S.idle = true;
    }, () => {}));
  }
  E.wturf = api;
  return api;
}
