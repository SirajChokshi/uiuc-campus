// Extra draw lists for lean classes beside ufast's groups, in the two opaque buckets.

import { readPiece, writePiece } from '../format.js';
import { splitPiece } from '../ultra/ufast-plan.js';

export const LISTS = 16; // ufast's groups and lean classes together
const SHIFT = 24; // cluster info bits holding lean list + 1
const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`lean: anchor missing: ${a.slice(0, 50)}`); return s.replace(a, () => b); };

export const bits = (list) => (list + 1) << SHIFT;
export const words = (banks) => banks * 2 * LISTS * 8;
/** Byte offset of a list's draw arguments within the appended words. */
export const offset = (bank, late, list) => ((bank * 2 + (late ? 1 : 0)) * LISTS + list) * 32;

/** `at` is the first appended counter word. */
export function cullPatch(src, at, banks) {
  let s = src;
  const total = at + words(banks);
  s = swap(s, 'let bank = select(c.info >> 8u, 0u,', 'let bank = select((c.info >> 8u) & 0xffffu, 0u,');
  s = swap(s, 'if (ufSlot(kind) < 9u) { let per = n / UF_G; key = ufGroup(c.mat) * per + min(u32(k * f32(per)), per - 1u); }',
    `if (ufSlot(kind) < 9u) {
      let wide = kind == 0u || kind == 3u; let per = n / select(UF_G, ${LISTS}u, wide);
      var g = ufGroup(c.mat); let ln = c.info >> ${SHIFT}u;
      if (wide && ln != 0u) { g = ln - 1u; }
      key = g * per + min(u32(k * f32(per)), per - 1u);
    }`);
  const m = /let ufS = ufSlot\(b\); let per = max\(binCount\(b\) \/ UF_G, 1u\);([\s\S]*?)let a = UF_AT \+ \(\(bank \* 4u \+ ufS\) \* UF_G \+ i \/ per\) \* 8u;/.exec(s);
  if (!m) throw new Error('lean: anchor missing in layout');
  s = s.replace(m[0], `let ufS = ufSlot(b); let lnW = ufS == 0u || ufS == 2u; let per = max(binCount(b) / select(UF_G, ${LISTS}u, lnW), 1u);${m[1]}var a = UF_AT + ((bank * 4u + ufS) * UF_G + i / per) * 8u;
          if (lnW) { let q2 = ${at}u + ((bank * 2u + ufS / 2u) * ${LISTS}u + i / per) * 8u; let e2 = at + n; let l2 = min(from_, e2); let h2 = min(q, e2);
            atomicStore(&ctr[q2], h2 - l2); atomicStore(&ctr[q2 + 1u], 1u); atomicStore(&ctr[q2 + 2u], l2);
            if (i / per >= UF_G) { from_ = q; continue; } }`);
  const c = /if \(g\.x < (\d+)u\) \{ atomicStore\(&ctr\[g\.x\], 0u\); \}/.exec(s);
  if (!c) throw new Error('lean: anchor missing in clear');
  return s.replace(c[0], `${c[0]}\n  for (var lnI = ${at}u + g.x; lnI < ${total}u; lnI += ${c[1]}u) { atomicStore(&ctr[lnI], 0u); }`);
}

// ufast's shared splitter, in engines that have it. It is asked for only once ufast is seen using it or a decoded
// piece carries its runs, so engines without it make no request for a missing file.
let shared = null, asked = false;
function seek() {
  asked = true;
  import('../ultra/ufast-split.js').then((m) => { if (typeof m.splitBy === 'function') shared = m.splitBy; }, () => {});
}
if (/\bsplitBy\w*\(/.test(String(splitPiece))) seek();

/**
 * Splits opaque clusters whose triangles belong to different lists. With the shared splitter the result may last
 * only until the next piece is split, so a caller that keeps it must copy it.
 */
export function split(piece, matBase, listOf) {
  if (shared) return shared(piece, matBase, listOf, 0b01, LISTS);
  if (!asked && piece.runs) seek();
  return splitAlone(piece, matBase, listOf);
}

function splitAlone(piece, matBase, listOf) {
  const { buf, cluster: K } = piece;
  if (!K.count || !piece.index.count) return piece;
  const si = new Uint32Array(buf, piece.index.off, piece.index.count), su = new Uint32Array(buf, K.off, K.count * 12), sv = new Uint16Array(buf, piece.vert.off, piece.vert.count * 16);
  const of = (b, i) => listOf(matBase + sv[(b + si[i]) * 16 + 14]);
  let C = null; const extra = [];
  for (let o = 0; o < su.length; o += 12) {
    const f = su[o + 4], e = f + su[o + 5] - (su[o + 5] % 3), b = su[o + 6];
    let mask = 0;
    if ((su[o + 7] & 3) === 0 && e > f) {
      let prev = -1;
      for (let i = f; i < e; i += 3) { const m = sv[(b + si[i]) * 16 + 14]; if (m !== prev) { prev = m; mask |= 1 << listOf(matBase + m); } }
    }
    const mixed = (mask & (mask - 1)) !== 0;
    if (!C) { if (!mixed) continue; C = Array.from(su.subarray(0, o)); }
    if (!mixed) { for (let k = 0; k < 12; k++) C.push(su[o + k]); continue; }
    for (let g = 0; g < LISTS; g++) {
      if (!(mask & (1 << g))) continue;
      const start = si.length + extra.length;
      for (let i = f; i < e; i += 3) if (of(b, i) === g) extra.push(si[i], si[i + 1], si[i + 2]);
      for (let k = 0; k < 12; k++) C.push(k === 4 ? start : k === 5 ? si.length + extra.length - start : su[o + k]);
    }
  }
  if (!C) return piece;
  const all = new Uint32Array(si.length + extra.length); all.set(si); all.set(extra, si.length);
  const sec = (s) => new Uint8Array(buf, s.off, s.bytes);
  return readPiece(writePiece({ vert: sec(piece.vert), index: all, cluster: Uint32Array.from(C), inst: sec(piece.inst) }));
}
