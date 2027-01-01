// Pieces cut out of decoded geometry to stand in for finer levels during the opening.
import { readPiece, writePiece } from './format.js';

/**
 * A copy of the clusters of `p` that `choose(f, u, o)` accepts. `choose` returns the new [near, far] or null.
 * `p` may be one part of a split piece.
 */
export function cut(p, choose, tags, first = 0) {
  const n = p.cluster.count;
  if (!n) return null;
  const C = new Uint32Array(p.buf, p.cluster.off, n * 12), F = new Float32Array(p.buf, p.cluster.off, n * 12);
  const I = new Uint32Array(p.buf, p.index.off, p.index.count), V = new Uint32Array(p.buf, p.vert.off, p.vert.count * 8);
  const picked = [];
  let ni = 0;
  for (let o = 0; o < C.length; o += 12) {
    if (C[o + 5] < 3) continue;
    const b = choose(F, C, o);
    if (b) { picked.push([o, b]); ni += C[o + 5]; }
  }
  if (!picked.length) return null;
  const oc = new Uint32Array(picked.length * 12), of = new Float32Array(oc.buffer), oi = new Uint32Array(ni);
  let ov = new Uint32Array(Math.min(V.length, ni * 8)), nv = 0, at = 0;
  const map = new Map();
  picked.forEach(([o, b], k) => {
    const first = C[o + 4], cnt = C[o + 5], base = C[o + 6], t = k * 12;
    map.clear();
    oc.set(C.subarray(o, o + 12), t);
    oc[t + 4] = at; oc[t + 6] = nv; of[t + 8] = b[0]; of[t + 9] = b[1];
    for (let i = first; i < first + cnt; i++) {
      let l = map.get(I[i]);
      if (l === undefined) {
        l = map.size; map.set(I[i], l);
        if ((nv + 1) * 8 > ov.length) { const g = new Uint32Array(ov.length * 2); g.set(ov); ov = g; }
        const s = (base + I[i]) * 8;
        ov.set(V.subarray(s, s + 8), nv++ * 8);
      }
      oi[at++] = l;
    }
  });
  const out = readPiece(writePiece({ vert: ov.subarray(0, nv * 8), index: oi, cluster: oc }));
  if (tags?.length) {
    // Object keys of the kept clusters, renumbered.
    const at = new Map(picked.map(([o], k) => [first + o / 12, k])), rows = [];
    for (const [key, a, cnt] of tags) for (let c = a; c < a + cnt; c++) {
      const k = at.get(c);
      if (k === undefined) continue;
      const l = rows[rows.length - 1];
      if (l && l[0] === key && l[1] + l[2] === k) l[2]++; else rows.push([key, k, 1]);
    }
    if (rows.length) out.tagged = { objects: rows };
  }
  return out;
}

/** Object keys of instance `i`, as the only instance of a piece. */
export function tagsOf(rows, i) {
  const mine = (rows ?? []).filter(([, a, n]) => i >= a && i < a + n).map(([key]) => [key, 0, 1]);
  return mine.length ? { iobjects: mine } : null;
}

/** Materials a piece uses. */
export function matsIn(p) {
  const s = new Uint16Array(p.buf, p.vert.off, p.vert.count * 16), out = new Set();
  for (let i = 14; i < s.length; i += 16) out.add(s[i]);
  return [...out];
}

export const instances = (u32) => readPiece(writePiece({ inst: u32 }));
