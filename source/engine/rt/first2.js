


import { twins } from './first2-twin.js';
import { dbootOn, fetchSurvey } from './dboot.js';

const HEAVY = 16000;
const now = () => performance.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const soft = (a) => !a || !!(a.info?.isFallbackAdapter || a.isFallbackAdapter || /swiftshader|llvmpipe|software/i.test(`${a.info?.vendor} ${a.info?.architecture} ${a.info?.description}`));

function binder(d) {
  d = d.real ?? d;
  const E = GPUCommandEncoder.prototype, begin = E.beginRenderPass, finish = E.finish;
  const R = GPURenderPassEncoder.prototype, set = R.setPipeline, end = R.end;
  const submit = GPUQueue.prototype.submit, idle = GPUQueue.prototype.onSubmittedWorkDone;
  const mkTex = GPUDevice.prototype.createTexture, mkEnc = GPUDevice.prototype.createCommandEncoder;
  const targets = new Map();
  const view = (format, samples, i) => {
    const k = `${format}/${samples}/${i}`;
    let t = targets.get(k);
    if (!t) { const tex = mkTex.call(d, { label: 'first2', size: [1, 1], format, sampleCount: samples, usage: 0x10 }); targets.set(k, (t = { tex, view: tex.createView() })); }
    return t.view;
  };
  return {
    async bind(pipe, desc) {
      const samples = desc.multisample?.count ?? 1, ds = desc.depthStencil;
      const o = { label: 'first2', colorAttachments: Array.from(desc.fragment?.targets ?? [], (t, i) => (t ? { view: view(t.format, samples, i), loadOp: 'clear', storeOp: 'discard' } : null)) };
      if (ds) {
        const a = { view: view(ds.format, samples, 'd') };
        if (ds.format.includes('depth')) Object.assign(a, { depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 });
        if (ds.format.includes('stencil')) Object.assign(a, { stencilLoadOp: 'clear', stencilStoreOp: 'discard' });
        o.depthStencilAttachment = a;
      }
      if (!ds && !o.colorAttachments.some(Boolean)) return;
      d.pushErrorScope('validation');
      try {
        const e = mkEnc.call(d), p = begin.call(e, o);
        set.call(p, pipe); end.call(p);
        submit.call(d.queue, [finish.call(e)]);
      } finally { d.popErrorScope().catch(() => {}); }
      await idle.call(d.queue);
    },
    free() { for (const t of targets.values()) t.tex.destroy(); targets.clear(); },
  };
}

function encoder() {
  const E = { busy: false, since: 0, last: 0, binding: 0, spans: [], free: [], held: [], seen: 0 };
  let ch = null;
  try { ch = new BroadcastChannel('first2-enc'); } catch {}
  if (ch) ch.onmessage = ({ data: m }) => {
    const t = now();
    if (m.busy) { E.busy = true; E.since = t; return; }
    E.busy = false; E.last = t;
    if (!m.n) return;
    const from = t - m.ms;
    let over = E.binding ? t - Math.max(from, E.binding) : 0;
    for (const [a, b] of E.spans) over += Math.max(0, Math.min(b, t) - Math.max(a, from));
    E.seen++;
    if (over > m.ms * 0.5) E.held.push(m.ms); else if (over <= 0) E.free.push(m.ms);
  };
  const mid = (l) => (l.length ? [...l].sort((x, y) => x - y)[l.length >> 1] : 0);
  E.active = () => E.busy || now() - E.last < 150;
  E.pace = () => [mid(E.free), mid(E.held)];
  E.known = () => E.free.length >= 3;
  E.hurts = () => {
    if (!E.known()) return false;
    const [free, held] = E.pace();
    return E.held.length >= 2 && held > free * 2 + 30;
  };
  E.close = () => ch?.close();
  return E;
}

function overlap(app, info, codeOf) {
  const d = app.device, B = GPUBuffer.prototype;
  const make = d.createRenderPipelineAsync, map = B.mapAsync;
  const queue = [], reads = new Set(), done = new WeakSet(), S = binder(d), each = (app.boot.f2ms = {}), E = encoder();
  let on = true, busy = null, spent = 0, began = 0, yielded = 0, hurt = false, probed = 0;
  Object.assign(info, { bound: 0, bindMs: 0, left: 0 });

  B.mapAsync = function (...a) {
    const p = map.apply(this, a);
    if (on) { reads.add(p); const f = () => reads.delete(p); p.then(f, f); }
    return p;
  };
  const pump = async () => {
    began ||= now();
    while (on && queue.length) {
      await sleep(0);
      if (reads.size) await Promise.race([Promise.allSettled([...reads]), sleep(1000)]);
      const w = now();
      if (!hurt && E.hurts()) hurt = true;
      while (on && E.active() && (hurt || (!E.known() && probed < 3 && now() - w < 300))) await sleep(20);
      yielded += now() - w;
      if (!on) break;
      if (app.guard?.taken?.(queue[0][0])) { queue.shift(); continue; }
      const [pipe, desc] = queue.shift(), t = now();
      E.binding = t;
      try { await (app.guard ? app.guard.pay(pipe, () => S.bind(pipe, desc)) : S.bind(pipe, desc)); info.bound++; } catch {}
      const ms = now() - t;
      E.binding = 0; E.spans.push([t, t + ms]); if (E.spans.length > 8) E.spans.shift();
      spent += ms;
      if (ms > 50) probed++;
      each[String(desc.label || desc.fragment.entryPoint || 'pipe').replace(/[^\w-]+/g, '_').slice(0, 24)] = Math.round(ms);
      if (ms > 50) await sleep(Math.min(60, ms * 0.1));
    }
    busy = null;
  };
  d.createRenderPipelineAsync = function (desc) {
    const p = make.call(this, desc);
    const lit = desc?.fragment?.targets?.some?.((t) => t && t.writeMask !== 0);
    if (on && lit && !desc.vertex?.buffers?.length && (codeOf(desc.fragment.module)?.length ?? 0) >= HEAVY) {
      p.then((pipe) => {
        if (!on || !pipe || done.has(pipe)) return;
        done.add(pipe); queue.push([pipe, desc]); busy ??= pump();
      }, () => {});
    }
    return p;
  };
  return async () => {
    on = false;
    info.left = queue.length; queue.length = 0;
    const t = now();
    if (busy) await busy;
    S.free(); E.close();
    Object.assign(info, { bindMs: Math.round(spent), bindAt: Math.round(began), bindWait: Math.round(now() - t), yielded: Math.round(yielded),
      encFree: Math.round(E.pace()[0]), encHeld: Math.round(E.pace()[1]), hurt: hurt || E.hurts() ? 1 : 0 });
  };
}

export function installFirst2(app) {
  const Q = app.Q, v = Q.get('first2') ?? '';
  if (Q.get('look') !== 'ultra') return null;
  const parts = v.split(/[,+ ]/);
  const use = (k) => v !== '0' && !parts.includes('-' + k);
  const info = (app.boot.first2 = {});
  const every = (Q.has('gmeasure') && Q.get('gmeasure') !== '0') || /ab/.test(Q.get('compile') ?? '');
  const diag = Q.has('firstdiag') && Q.get('firstdiag') !== '0';
  const F = (app.first2 = { use, info, end: async () => {}, survey: dbootOn(Q) && app.get ? fetchSurvey(app) : null });
  const bind = use('bind') && !every && !diag && (!soft(app.adapter) || parts.includes('force')), twin = use('twin') && !every;
  if (!bind && !twin) return F;
  const P = app.device.inner ?? GPUDevice.prototype, mk = P.createShaderModule, d = app.device, codes = new WeakMap();
  let on = true;
  P.createShaderModule = function (desc) { const m = mk.call(this, desc); if (on && m && typeof desc?.code === 'string' && desc.code.length >= HEAVY) codes.set(m, desc.code); return m; };
  const codeOf = (m) => codes.get(m);
  const stop = bind ? overlap(app, info, codeOf) : null, untwin = twin ? twins(d, codeOf, info) : null;
  F.end = async () => { on = false; untwin?.(); await stop?.(); };
  return F;
}
