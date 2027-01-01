// Packs again only the blocks of a piece that hold a moved vertex.
//
// Settling fuel aprons moves a few vertices of a road cell. The layout packed ahead was dropped and every block was
// packed again on the main thread. Here the blocks without a moved vertex are copied as they are.

import { packBlock, room, weld, welded, weldMap } from './mxvpack.js';
import { aheadOf, aheadRead } from './big-cells-relay.js';

const WIDE = 0x80000000, WELDED = 0x80000000, R5 = 5;

/** The layout of `p` from `pre`, its layout before the vertices marked in `moved` moved. Null where it cannot be kept. */
export function repackMoved(p, pre, moved) {
  const A = aheadRead(pre.was ? { ...pre, ahead: pre.was } : pre);
  if (!A) return null;
  const src = new Uint32Array(p.buf, p.vert.off, p.vert.count * 8), I = pre.wasI ?? new Uint32Array(p.buf, p.index.off, p.index.count);
  const nd = pre.dir.length / 3, R = A.R;
  // The blocks lie in the order of dir.
  if (!A.nr) return null;
  let bytes = 0;
  for (let k = 0; k < A.nr; k++) {
    if (R[k * R5 + 4]) return null;
    bytes += R[k * R5 + 1] * 2 + 2;
  }
  const dir = pre.dir.slice(), maps = new Map(), movedAt = new Map();
  let words = new Uint32Array(pre.words.length + 1024), o = 0;
  const need = (n) => { if (o + n > words.length) { const x = new Uint32Array((o + n) * 2); x.set(words.subarray(0, o)); words = x; } };
  for (let k = 0; k < nd; k++) {
    const b = dir[k * 3], n = dir[k * 3 + 1] & ~WELDED;
    let hit = false;
    for (let i = b; i < b + n && !hit; i++) hit = moved[i] === 1;
    dir[k * 3 + 2] = o;
    if (!hit) {
      const s = pre.dir[k * 3 + 2], len = (k + 1 < nd ? pre.dir[k * 3 + 5] : pre.words.length) - s;
      need(len);
      words.set(pre.words.subarray(s, s + len), o);
      o += len;
      if (pre.dir[k * 3 + 1] >= WELDED) maps.set(b, A.welds(k));
      continue;
    }
    const u = weld(src, b, n);
    need(room(n));
    if (u < n) {
      o += packBlock(welded, 0, u, words, o);
      maps.set(b, weldMap.slice(0, n));
      dir[k * 3 + 1] = (n | WELDED) >>> 0;
    } else {
      o += packBlock(src, b, n, words, o);
      dir[k * 3 + 1] = n;
    }
    movedAt.set(b, true);
  }
  const at = new Map();
  for (let k = 0; k < nd; k++) at.set(dir[k * 3], dir[k * 3 + 2]);
  const rec = new Uint32Array(A.nr * 2), idx = new Uint32Array((bytes + 3) >> 2), i8 = new Uint8Array(idx.buffer), i16 = new Uint16Array(idx.buffer);
  let w = 0;
  for (let k = 0; k < A.nr; k++) {
    const f = R[k * R5], n = R[k * R5 + 1], b = R[k * R5 + 2];
    rec[k * 2 + 1] = at.get(b);
    if (!movedAt.has(b)) {
      const e = pre.rec[k * 2], s = (e & ~WIDE) >>> 0, len = e & WIDE ? n * 2 : n;
      if (e & WIDE) w = (w + 1) & ~1;
      rec[k * 2] = (w | (e & WIDE)) >>> 0;
      i8.set(A.bytes.subarray(s, s + len), w);
      w += len;
      continue;
    }
    const map = maps.get(b);
    let top = R[k * R5 + 3];
    if (map) { top = 0; for (let i = 0; i < n; i++) { const l = map[I[f + i]]; if (l > top) top = l; } }
    if (top > 255) {
      w = (w + 1) & ~1;
      rec[k * 2] = (w | WIDE) >>> 0;
      for (let i = 0; i < n; i++) i16[(w >> 1) + i] = map ? map[I[f + i]] : I[f + i];
      w += n * 2;
    } else {
      rec[k * 2] = w;
      for (let i = 0; i < n; i++) i8[w + i] = map ? map[I[f + i]] : I[f + i];
      w += n;
    }
  }
  const ahead = aheadOf(R, dir, maps), out = { words: words.subarray(0, o), idx: idx.subarray(0, (w + 3) >> 2), rec, dir, fresh: 0, saved: pre.saved, ahead };
  if (pre.was) {
    const from = 4 + A.nr * R5, b = new Uint32Array(4 + ahead.length - from);
    b[1] = ahead[1];
    b.set(ahead.subarray(from), 4);
    out.ahead = b; out.was = ahead; out.wasI = I;
  }
  return out;
}
