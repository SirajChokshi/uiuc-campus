// Hands the layout and the plan of a piece what they need to reuse the layout made ahead.
import { aheadRead, relayRecords } from './big-cells-relay.js';
import { keptCount } from './big-cells-kept.js';

const R = { A: null, was: [], records: null };

/** Wraps layout(p, pre, reuse) so that it takes the piece split from as a fourth argument. */
export function aheadLayout(layout, records) {
  let from = null;
  const run = (p, pre, reuse = false, src0 = from, ...rest) => {
    const A = aheadRead(pre), was = [];
    if (!A) return layout(p, pre, reuse, ...rest);
    const outer = { ...R };
    Object.assign(R, { A, was, records: (I, C, nv) => relayRecords(I, C, nv, A, was, src0 ? keptCount(src0, p) : 0, src0 ? new Uint32Array(src0.buf, src0.index.off, src0.index.count) : null) });
    try { return layout(p, pre, reuse, ...rest); } finally { Object.assign(R, outer); }
  };
  const listed = (I, C, nv, ...rest) => (R.records ?? records)(I, C, nv, ...rest);
  return { run, listed, now: R, from(src) { const was = from; from = src; return was; } };
}

/** Wraps plan(piece, pre) so that it takes the piece split from as a third argument. */
export function aheadPlan(plan, use) {
  return function (piece, pre, src = null, ...rest) {
    const was = use(src);
    try { return plan.call(this, piece, pre, ...rest); } finally { use(was); }
  };
}

/** Where each block of `A` is listed. */
export function relayedAt(A) {
  return { set() {}, get: (b) => (A.byBase.has(b) ? A.byBase.get(b) * 3 : undefined) };
}
