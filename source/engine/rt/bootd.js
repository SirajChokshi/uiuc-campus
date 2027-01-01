


import { trackFirst4 } from './first4.js';
import { sizer } from './first4-size.js';
import { dbootOn } from './dboot.js';

let asked = null;
const off = (Q) => (Q ?? asked)?.get('bootd') === '0' || (!!globalThis.location && new URLSearchParams(location.search).get('bootd') === '0');
const on = (Q, k) => Q.has(k) && Q.get(k) !== '0';

const LATER = new Set(['r-env', 'gi', 'r-tod', 'r-wet', 'r-taa', 'r-refl', 'furn', 'road', 'facade', 'trees', 'r-leaf-plants', 'r-leaf-dapple', 'shops', 'r-mat', 'r-dayfront', 'r-dayroad', 'r-night', 'r-sky', 'r-env-sky', 'r-shadow', 'r-ao', 'r-daycar-ground', 'r-daycar-props', 'r-post']);

export function deferWaits(G, list) {
  if (!globalThis.__slateEmbedded || off(null) || !list.every((n) => LATER.has(n))) return null;
  const ready = G.ready;
  G.ready = async () => {};
  return async () => { G.ready = ready; };
}

function wrap(o, k, f) {
  const own = Object.getOwnPropertyDescriptor(o, k), was = o[k];
  let live = true;
  const mine = function (...a) { return live ? f.call(this, was, ...a) : was.apply(this, a); };
  o[k] = mine;
  return () => { live = false; if (o[k] === mine) { if (own) Object.defineProperty(o, k, own); else delete o[k]; } };
}

const fitOf = (d) => ({ colors: Array.from(d.fragment?.targets ?? [], (t) => t?.format ?? null), depth: d.depthStencil?.format, samples: d.multisample?.count ?? 1 });

function payerOf(app) {
  const Q = app.Q, P = app.device.real?.__bootd;
  if (!P?.open || app.stub || off(Q) || !dbootOn(Q)) return null;
  if (on(Q, 'gmeasure') || on(Q, 'firstdiag') || /ab/.test(Q.get('compile') ?? '') || Q.get('first4') === 'all') return null;
  return trackFirst4(app.device, Q) ? P : null;
}

export function bootd(app) {
  asked = app.Q ?? null;
  const P = app.first4 ? payerOf(app) : null;
  if (!P) return;
  const info = (app.boot.bootd = { handed: 0, waitMs: 0 });
  const K = trackFirst4(app.device, app.Q);
  P.joined = true;

  const weigh = (s) => {
    const M = s && K.mods.get(s.module);
    if (!M) return 0;
    return M.code.length < 4000 ? M.code.length : (M.size ??= sizer(M.code))(s.entryPoint);
  };
  let late = null;
  if (K.guard) K.guard.taken = (p) => !!P.has?.(p);
  const hand = (p) => {
    const I = K.pipes.get(p), x = I?.desc;
    if (!x || x.compute || K.used.has(p)) return;
    if (!P.open) { late?.(p); return; }
    try {
      if (I.w < 0) I.w = weigh(x.vertex) + weigh(x.fragment);
      if (P.add(p, fitOf(x), I.w)) { K.used.add(p); info.handed++; }
    } catch { late?.(p); }
  };
  const soon = (p) => queueMicrotask(() => hand(p));
  for (const p of K.recent.keys()) soon(p);
  K.made = soon;

  const drain = async () => {
    await null;
    if (!P.busy) return;
    const t = performance.now();
    await P.drain();
    info.waitMs += Math.round(performance.now() - t);
  };
  const F = app.first4, first = F.first, settle = F.settle;
  F.settle = async () => { await settle(); await drain(); };
  F.first = async (step, into) => {
    if (!into || !P.open) return first(step, into);
    await drain();

    const q = app.device.queue, idle = q.onSubmittedWorkDone.bind(q);
    let undo = null;
    const keep = () => {
      late = K.made === soon ? null : K.made;
      if (late) K.made = (p) => { if (P.open) soon(p); else { K.made = late; late(p); } };
    };
    try { await first((...a) => { step(...a); undo = wrap(q, 'onSubmittedWorkDone', () => Promise.resolve()); }, into); } finally { undo?.(); }
    if (K.guard) keep();
    await idle().catch(() => {});
    if (!K.guard) keep();
    else await drain();
  };
}
