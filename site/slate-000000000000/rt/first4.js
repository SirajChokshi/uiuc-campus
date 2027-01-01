// Keeps the first use of many pipelines from tripping the GPU watchdog.
//
// On the cloud Macs a pipeline's shader is finished the first time it is used, and that time counts against the
// command buffer it is used in. A first frame holding every pipeline of the scene can run past the limit and lose
// the device. Here frames that introduce new pipelines are cut into several command buffers, each introducing at
// most about BUDGET characters of new shader code, and the first frame's pieces are submitted one at a time.
//
// It works on what the frame itself encodes, so it covers every kind of pipeline, stand-ins included, and only
// those actually used. ?first4=0 turns it off. ?first4=all also times each piece of a frame with nothing new.
// Unless ?dboot=0, every render pipeline made by boot is warmed before the first frame, wherever it will be needed,
// and pipelines made later are warmed as they arrive.
// boot.first4 sums it up; boot.f4ms holds the ms of each costly piece under the name of the pipeline it introduced.
import { sizer } from './first4-size.js';
import { watchCanvas, present } from './first4-show.js';
import { guardTwins } from './first4-twin.js';
import { dbootOn } from './dboot.js';
import { warmer } from './dboot-warm.js';
import { guardOn, lateGuard } from './stall-late.js';

const BUDGET = 12000; // characters of new reached code per piece; a heavier pipeline gets a piece of its own
const LATER = 40000; // characters of new code a later frame may introduce before it is cut too
const now = () => performance.now();
const short = (s) => String(s || 'pipe').replace(/^shade\./, '').replace(/[^\w-]+/g, '_').slice(0, 28);

const RSTATE = ['setBindGroup', 'setIndexBuffer', 'setVertexBuffer', 'setViewport', 'setScissorRect', 'setBlendConstant', 'setStencilReference', 'setImmediates'];
const CSTATE = ['setBindGroup', 'setImmediates'];
const RDO = ['draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect', 'multiDrawIndirect', 'multiDrawIndexedIndirect', 'executeBundles'];
const CDO = ['dispatchWorkgroups', 'dispatchWorkgroupsIndirect'];
const OTHER = ['beginOcclusionQuery', 'endOcclusionQuery', 'pushDebugGroup', 'popDebugGroup', 'insertDebugMarker', 'writeTimestamp'];
const ENC = ['copyBufferToBuffer', 'copyBufferToTexture', 'copyTextureToBuffer', 'copyTextureToTexture', 'clearBuffer', 'resolveQuerySet', 'writeTimestamp', 'pushDebugGroup', 'popDebugGroup', 'insertDebugMarker'];

/** Arguments that outlive the call. */
const keep = (k, a) => {
  if (k === 'setBindGroup') {
    if (a.length > 3) return [a[0], a[1], Array.prototype.slice.call(a[2], a[3], a[3] + a[4])];
    if (a[2]) return [a[0], a[1], Array.from(a[2])];
  }
  if (k === 'setImmediates' && a[1]?.slice) return [a[0], a[1].slice(), ...a.slice(2)];
  return a;
};
const copy = (o) => (o && typeof o === 'object' ? { ...o } : o);

/** A pass descriptor that can be reopened: every attachment keeps its contents. Null when it cannot. */
function splittable(desc) {
  if (desc.occlusionQuerySet) return null;
  const cols = Array.from(desc.colorAttachments ?? [], copy), ds = copy(desc.depthStencilAttachment);
  // Timestamps of a frame cut into pieces mean nothing and are left out.
  const rest = { ...desc };
  delete rest.timestampWrites;
  const head = { ...rest, colorAttachments: cols.map((c) => c && { ...c, storeOp: 'store' }) };
  const tail = { ...rest, colorAttachments: cols.map((c) => c && { ...c, loadOp: 'load', storeOp: 'store' }) };
  if (ds) {
    const h = { ...ds }, t = { ...ds };
    if (ds.depthStoreOp) { h.depthStoreOp = 'store'; t.depthLoadOp = 'load'; t.depthStoreOp = 'store'; }
    if (ds.stencilStoreOp) { h.stencilStoreOp = 'store'; t.stencilLoadOp = 'load'; t.stencilStoreOp = 'store'; }
    head.depthStencilAttachment = h; tail.depthStencilAttachment = t;
  }
  return { head, tail };
}

const trackers = new WeakMap();
const enabled = (Q) => !!Q && Q.get('look') === 'ultra' && Q.get('first4') !== '0' && !!globalThis.GPUDevice;

/** Notes every pipeline the device makes. Call before other layers wrap pipeline creation. */
export function trackFirst4(d, Q = globalThis.location ? new URLSearchParams(location.search) : null) {
  if (!enabled(Q)) return null;
  if (trackers.has(d)) return trackers.get(d);
  const D = d.inner ?? GPUDevice.prototype;
  const T = { mods: new WeakMap(), pipes: new WeakMap(), used: new WeakSet(), recent: new Map(), fresh: false, made: null, guard: null };
  trackers.set(d, T);
  const mk = D.createShaderModule;
  D.createShaderModule = function (desc) { const m = mk.call(this, desc); if (m && typeof desc?.code === 'string') T.mods.set(m, { code: desc.code, size: null }); return m; };
  let seq = 0;
  const note = (p, desc) => {
    if (!p || typeof p !== 'object' || T.pipes.has(p)) return p;
    const s = desc.fragment ?? desc.compute ?? desc.vertex ?? {};
    const I = { desc, name: short(desc.label || s.entryPoint || `p${seq}`), w: -1 };
    T.pipes.set(p, I); T.recent.set(p, I); seq++; T.fresh = true; T.made?.(p);
    return p;
  };
  for (const k of ['createRenderPipeline', 'createComputePipeline']) {
    const f = d[k], g = d[k + 'Async'];
    d[k] = function (desc) { return note(f.call(this, desc), desc); };
    d[k + 'Async'] = function (desc) {
      const job = g.call(this, desc).then((p) => {
        if (!T.guard || !p || T.pipes.has(p)) return note(p, desc);
        const held = T.guard.hold(note(p, desc), desc);
        return held ? held.then(() => p) : p;
      });
      T.guard?.expect(job, desc);
      return job;
    };
  }
  return T;
}

export function installFirst4(app) {
  const Q = app.Q, v = Q?.get('first4') ?? '';
  if (!enabled(Q)) return null;
  const wide = dbootOn(Q);
  if (wide && app.stub) return null;
  const every = Q.has('gmeasure') && Q.get('gmeasure') !== '0';
  const d = app.device, K = trackFirst4(d, Q), { mods, pipes, used, recent } = K;
  const info = (app.boot.first4 = { pieces: 0, pipes: 0, ms: 0, worst: 0, kNew: 0, later: 0 });
  const each = (app.boot.f4ms = {});
  const weigh = (s) => {
    const M = s && mods.get(s.module);
    if (!M) return 0;
    if (M.code.length < 4000) return M.code.length;
    return (M.size ??= sizer(M.code))(s.entryPoint);
  };

  guardTwins(d, (m) => mods.get(m)?.code, info);
  const G = wide && !every && app.embedded && guardOn(Q) ? (K.guard = app.guard = lateGuard(app, K, { weight: (I) => weight(I), warmer })) : null;

  /** The pipeline behind a stand-in such as first3's. */
  const real = (p) => (p && !pipes.has(p) && p.P?.real) || p;
  const weight = (I) => {
    if (I.w < 0) { const x = I.desc; I.w = weigh(x.compute) + weigh(x.vertex) + weigh(x.fragment); I.desc = wide && !x.compute ? { fragment: x.fragment && { targets: x.fragment.targets }, depthStencil: x.depthStencil, multisample: x.multisample } : null; }
    return I.w;
  };
  /** Marks `p` used. Returns its name and weight when this is its first use. */
  const take = (p) => {
    p = real(p);
    if (!p || typeof p !== 'object' || used.has(p)) return null;
    used.add(p);
    const I = pipes.get(p);
    return I ? { name: I.name, w: weight(I) } : { name: short(p.label || 'unknown'), w: BUDGET };
  };

  // Pipelines used outside a cut frame, such as bakes during boot, are no longer new.
  let cutting = false;
  for (const C of [GPURenderPassEncoder, GPUComputePassEncoder]) {
    const set = C.prototype.setPipeline;
    C.prototype.setPipeline = function (p) { if (!cutting && p && typeof p === 'object') { const r = real(p); if (!used.has(r)) used.add(r); } return set.call(this, p); };
  }

  /** An encoder that moves on to a new command buffer whenever the current one holds enough new code. */
  function cutter(every, send, into) {
    const pieces = [];
    let cur = d.createCommandEncoder(), load = 0, n = 0, top = null, tag = '', any = false;
    const close = () => { pieces.push({ buf: cur.finish(), n, w: load, top, tag }); load = n = 0; top = null; };
    const cut = () => { close(); cur = d.createCommandEncoder(); tag = app.tag || ''; };
    const add = (N) => { load += Math.max(1, N.w); n++; if (!top || N.w > top.w) top = N; };
    const full = (N) => load > 0 && load + N.w > BUDGET;

    const pass = (R, desc = {}) => {
      const begin = R ? 'beginRenderPass' : 'beginComputePass';
      if (every && any) cut();
      any = true;
      if (!tag) tag = app.tag || desc.label || '';
      const S = R ? splittable(desc) : { head: { label: desc.label ?? '' }, tail: { label: desc.label ?? '' } };
      let p = cur[begin](S ? S.head : desc);
      const state = new Map(), o = { label: desc.label ?? '' };
      o.setPipeline = (x) => {
        const N = take(x);
        if (N) {
          if (S && full(N)) {
            p.end(); cut();
            p = cur[begin](S.tail);
            for (const [k, a] of state.values()) p[k](...a);
          }
          add(N);
        }
        p.setPipeline(x);
      };
      for (const k of R ? RSTATE : CSTATE) {
        if (typeof p[k] !== 'function') continue;
        const keyed = k === 'setBindGroup' || k === 'setVertexBuffer';
        o[k] = (...a) => { if (S) state.set(keyed ? k + a[0] : k, [k, keep(k, a)]); p[k](...a); };
      }
      for (const k of [...(R ? RDO : CDO), ...OTHER, 'end']) if (typeof p[k] === 'function') o[k] = (...a) => p[k](...a);
      return o;
    };
    const E = { label: '', beginRenderPass: (x) => pass(true, x), beginComputePass: (x) => pass(false, x) };
    for (const k of ENC) if (typeof cur[k] === 'function') E[k] = (...a) => cur[k](...a);
    if (into) {
      E.copyBufferToBuffer = (...a) => { into.add(a.length > 2 ? a[2] : a[1]); cur.copyBufferToBuffer(...a); };
      E.copyTextureToBuffer = (s, t, z) => { into.add(t.buffer); cur.copyTextureToBuffer(s, t, z); };
    }
    // The embedder submits what was encoded so far, so that its own work lands in between.
    const flush = () => { close(); send(pieces.splice(0).map((p) => p.buf)); cur = d.createCommandEncoder(); };
    return { E, flush, finish() { close(); return pieces; } };
  }

  /** Runs `draw`, which encodes and submits one frame, through a cutter. Returns the pieces unsubmitted. */
  function record(draw, every, target, into) {
    const R = app.renderer, frame = R.frame, q = d.queue;
    const own = Object.getOwnPropertyDescriptor(q, 'submit'), submit = q.submit;
    let pieces = [], mine = null;
    R.frame = function (enc, f, view, ...a) {
      const C = cutter(every, null, into);
      cutting = true;
      try { return frame.call(this, C.E, f, target ? target(view) : view, ...a); } finally {
        cutting = false;
        pieces = C.finish();
        const fin = enc.finish;
        enc.finish = (x) => (mine = fin.call(enc, x));
        q.submit = function (l) {
          const list = Array.from(l);
          if (!mine || !list.includes(mine)) return submit.call(q, l);
          restore();
          pieces = list.flatMap((c) => (c === mine ? pieces : [{ buf: c, n: 0, w: 0, top: null, tag: 'other' }]));
        };
      }
    };
    const restore = () => { if (own) Object.defineProperty(q, 'submit', own); else delete q.submit; };
    try { draw(); } finally { R.frame = frame; restore(); }
    return pieces;
  }

  // ---- the first frame
  async function first(step, into) {
    const q = d.queue, B = GPUBuffer.prototype, map = B.mapAsync, held = [], gone = [];
    const drops = [GPUBuffer.prototype, GPUTexture.prototype].map((P) => [P, P.destroy]);
    const t0 = now();
    await q.onSubmittedWorkDone();
    info.before = Math.round(now() - t0);
    // Pipelines for places the camera has not reached yet are paid for now too.
    G?.arm();
    if (wide && !every) await warmAll();

    // The canvas texture expires before the pieces have run, so the frame goes to a texture of its own.
    const { width, height } = app.frame;
    let tex = null;
    const target = into ? (view) => view : () => (tex ??= d.createTexture({ label: 'first4', size: [width, height], format: app.format, usage: 0x17 })).createView();
    // On a shared device only what this frame writes is held back.
    const mine = into ? new Set() : null;
    B.mapAsync = function (...a) { if (mine && !mine.has(this)) return map.apply(this, a); return new Promise((ok, no) => held.push(() => map.apply(this, a).then(ok, no))); };
    // The loader keeps uploading while the pieces wait, and a texture array it grows or frees is still bound in them.
    // One submit over destroyed storage rejects its whole piece, so every destroy waits for the last piece.
    let waiting = true;
    const settleDrops = () => {
      waiting = false;
      for (const [P, f] of drops) P.destroy = f;
      for (const f of gone.splice(0)) f();
    };
    for (const [P, f] of drops) P.destroy = function () { if (!waiting) return f.call(this); gone.push(() => f.call(this)); };
    let pieces = [], lost = false;
    d.lost?.then(() => { lost = true; });
    const t1 = now();
    try {
      const W = into ? { out: record(() => step(0), v === 'all', target, mine) } : watchCanvas(app.canvas, () => record(() => step(0), v === 'all', target));
      pieces = W.out;
      const T = app.timing;
      Object.assign(app.boot.laps ?? {}, { firstCpu: T.total, firstSim: T.sim, firstRest: T.rest, firstDraw: T.draw, firstSubmit: T.submit });
      for (const P of pieces) {
        const t = now();
        q.submit([P.buf]);
        if (P === pieces.at(-1)) settleDrops();
        await q.onSubmittedWorkDone().catch(() => { lost = true; });
        const ms = now() - t;
        info.pieces++; info.pipes += P.n; info.kNew += P.w / 1000;
        const name = P.top ? P.top.name : `_${short(P.tag || 'rest')}`;
        if (ms >= 10 || v === 'all') each[name] = Math.round((each[name] ?? 0) + ms);
        if (ms > info.worst) { info.worst = Math.round(ms); info.worstName = name; }
        await null;
        if (lost) { info.lost = name; console.error(`first4: device lost in the piece with ${name}`); break; }
      }
      if (tex && !lost) info.shown = await present(d, W.ctx, tex);
    } finally {
      B.mapAsync = map;
      if (waiting) settleDrops();
      for (const f of held) f();
      tex?.destroy();
    }
    info.ms = Math.round(now() - t1); info.kNew = Math.round(info.kNew);
    if (app.boot.laps) app.boot.laps.firstGpu = info.ms;
    const setOff = app.setOff;
    if (setOff) app.setOff = (...a) => { K.fresh = true; return setOff(...a); };
    watch();
    if (wide && !every) K.made = (p) => { late.push(p); warming ??= warmLate(); };
    // What arrived while the first frame was on its way.
    if (G && !lost) for (const [p, I] of recent) if (!used.has(p) && !I.desc?.compute) K.made(p);
  }

  // ---- warming
  let W = null, warming = null;
  const late = [];
  const batch = (list, mark = true) => {
    const out = [];
    let cur = [], load = 0;
    for (const p of list) {
      const I = pipes.get(p);
      if (!I || used.has(p)) continue;
      const w = weight(I);
      if (!I.desc || !W.can(I.desc)) continue;
      if (cur.length && load + w > BUDGET) { out.push(cur); cur = []; load = 0; }
      cur.push([p, I.desc]); load += Math.max(1, w); if (mark) used.add(p);
    }
    if (cur.length) out.push(cur);
    return out;
  };
  async function warm(list, key) {
    W ??= warmer(d);
    for (let b of batch(list, !(G && key === 'warmedLater'))) {
      if (G && key === 'warmedLater') {
        b = b.filter(([p]) => !used.has(p));
        if (!b.length) continue;
        for (const [p] of b) used.add(p);
      }
      const t = now();
      await (G ? G.pay(b[0][0], () => W.bind(b)) : W.bind(b)).catch(() => {});
      const ms = now() - t;
      info[key] = (info[key] ?? 0) + b.length;
      if (key === 'warmed') { info.warmMs = Math.round((info.warmMs ?? 0) + ms); if (ms >= 10) each[pipes.get(b[0][0]).name] = Math.round(ms); }
    }
    W.free();
  }
  const warmAll = () => warm([...recent.keys()], 'warmed');
  async function warmLate() {
    await null;
    while (late.length) await warm(late.splice(0), 'warmedLater');
    warming = null;
  }
  /** Resolves once pipelines made so far have been compiled and warmed. */
  async function settle() {
    await app.ufast?.settle?.();
    await app.first3?.settle?.();
    while (warming) await warming;
    if (G?.busy) await G.idle();
  }

  // ---- later frames
  // Pipelines made after boot, or held back for switches, arrive in later frames. The few frames after new heavy
  // pipelines appear or switches change are cut the same way, their pieces submitted together.
  function watch() {
    const R = app.renderer, frame = R.frame, q = d.queue;
    const chains = new WeakMap(), submit = q.submit;
    q.submit = function (l) {
      // Dawn makes one Metal command buffer of everything in one call.
      if (G) for (const c of l) if (chains.has(c)) { for (const x of l) for (const y of chains.get(x) ?? [x]) submit.call(q, [y]); return; }
      for (const c of l) if (chains.has(c)) return submit.call(q, Array.from(l).flatMap((x) => chains.get(x) ?? [x]));
      return submit.call(q, l);
    };
    R.frame = function (enc, ...a) {
      if (!pending()) return frame.call(this, enc, ...a);
      let sent = 0;
      const C = cutter(false, (l) => { sent += l.length; if (G) for (const x of l) submit.call(q, [x]); else submit.call(q, l); });
      let r;
      cutting = true; K.flush = C.flush;
      try { r = frame.call(this, C.E, ...a); } finally { cutting = false; K.flush = null; }
      const bufs = C.finish().map((p) => p.buf);
      if (bufs.length + sent > 1) info.later += bufs.length + sent - 1;
      // An embedder's relay finishes the encoder it holds.
      const holder = enc.cur ?? enc, fin = holder.finish;
      holder.finish = (x) => { const b = fin.call(holder, x); chains.set(b, [b, ...bufs]); return b; };
      return r;
    };
  }
  let armed = 0, owed = false;
  function pending() {
    if (K.fresh) {
      K.fresh = false;
      let w = 0;
      for (const [p, I] of recent) { if (used.has(p)) { recent.delete(p); continue; } w += weight(I); }
      if (w > LATER) armed = 3;
      if (G) owed = 0;
      if (G) for (const [p, I] of recent) if (!used.has(p) && I.desc && I.w >= LATER / 2) owed = 120;
    }
    // A heavy pipeline let go unpaid is cut out of the frame that first draws with it.
    if (owed > 0) {
      owed--;
      for (const [p, I] of recent) if (!used.has(p) && I.desc && I.w >= LATER / 2) return true;
      owed = 0;
    }
    return armed > 0 && armed-- > 0;
  }

  if (G) G.settle = () => G.drain(() => app.ufast?.settle?.());
  return (app.first4 = { first, settle, flush: () => { if (!K.flush) return false; K.flush(); return true; } });
}
