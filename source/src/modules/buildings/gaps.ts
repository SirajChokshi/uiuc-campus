

import type { Cut, Faces } from '../../core/small-faces.ts';

type Spans = readonly (readonly [unknown, number, number])[];

const LINK = 1.2, LEAST = 0.18, LINK2 = LINK * LINK, LEAST2 = LEAST * LEAST, LONGEST2 = 1e6;
const LONG = 3, BESIDE = 0.8;
const SHORTEST = 1.4, GAP = 0.12, GAP_AREA = 0.3;
const REACH = 1.3, HOPS = 6;
const TRUE = 4e-6;
const NEAR = 0.01, NEAR2 = NEAR * NEAR, MARGIN = 0.011, SLAB = 16, CELLS = 4, BEND = 0.03;

export function closeGaps(F: Faces, f: Float32Array, idx: Uint32Array, spans: Spans, cut: Cut) {
  const at = F.at, nf = at.length - 1;
  for (let k = 0, i = 0; k < spans.length; k++) {
    const b = spans[k][2];
    if (at[i] < spans[k][1]) i = faceFrom(at, spans[k][1]);
    const from = i;
    while (i < nf && at[i] < b) i++;
    if (i - from > 2) close(F, f, idx, from, i, cut.thin, cut.long);
  }
}
const faceFrom = (at: Uint32Array, o: number) => { let a = 0, b = at.length - 1; while (a < b) { const m = (a + b) >> 1; if (at[m] < o) a = m + 1; else b = m; } return a; };

type Measure = (f: Float32Array, idx: Uint32Array) => Faces;
const prepared = new WeakMap<Uint32Array, Faces>();

export function gappedFaces(f: Float32Array, idx: Uint32Array, spans: Spans, cut: Cut, measure: Measure): Faces {
  const done = prepared.get(idx);
  if (done) { prepared.delete(idx); return done; }
  const F = measure(f, idx);
  closeGaps(F, f, idx, spans, cut);
  return F;
}

export function* prepareGaps(f: Float32Array, idx: Uint32Array, spans: Spans, cut: Cut, measure: Measure): Generator<void> {
  const F = measure(f, idx);
  yield;
  for (let k = 0; k < spans.length;) {
    let e = k + 1;
    while (e < spans.length && spans[e][2] - spans[k][1] <= 30000) e++;
    closeGaps(F, f, idx, spans.slice(k, e), cut);
    k = e;
    yield;
  }
  prepared.set(idx, F);
}



const S = 8, KEPT = -2, OPEN = -1, SKY = 8;
const HOLD = 2048;

interface Scratch {
  e: Float32Array; wide: Float32Array;
    face: Int32Array; kind: Int32Array;
    beyond: Int32Array;
  head: Int32Array; next: Int32Array; item: Int32Array;
}
function scratch(n: number, from?: Scratch): Scratch {
  let cap = 256;
  while (cap < n * 4) cap *= 2;
  const w: Scratch = { e: new Float32Array(n * 2 * S), wide: new Float32Array(n), face: new Int32Array(n), kind: new Int32Array(n),
    beyond: new Int32Array(n * 2), head: new Int32Array(cap), next: new Int32Array(n * 8), item: new Int32Array(n * 8) };
  if (from) { w.e.set(from.e); w.wide.set(from.wide); w.face.set(from.face); w.kind.set(from.kind); }
  return w;
}
let held: Scratch | undefined;
const row = new Int32Array(HOPS + 1);

const slot = (kind: number, slab: number, u: number, v: number) =>
  Math.imul(Math.imul(slab * 8 + kind, 0x1b873593) ^ Math.imul(u, 0x5bd1e995) ^ Math.imul(v, 0x27d4eb2d), 0x2c1b3c6d) >>> 9;

function put(e: Float32Array, k: number, p0: number, p1: number, u: number, v: number, slope: number, iu: number, iv: number) {
  e[k] = (p0 + p1) * 0.5; e[k + 1] = p0 < p1 ? p0 : p1; e[k + 2] = p0 < p1 ? p1 : p0;
  e[k + 3] = u; e[k + 4] = v - slope * p0; e[k + 5] = slope; e[k + 6] = iu; e[k + 7] = iv;
}

function close(F: Faces, f: Float32Array, idx: Uint32Array, i0: number, i1: number, tc: number, lc: number) {
  const at = F.at, thin = F.thin, long = F.long, g = idx[at[i0]] * 10, X0 = Math.round(f[g]), Z0 = Math.round(f[g + 2]);
  let W = (held ??= scratch(512)), n = 0;
  for (let i = i0; i < i1; i++) {
    const l = long[i];
    if (l < LINK) continue;
    const t = thin[i], s = at[i];
    if ((t >= tc && l >= lc) || t * l < LEAST || at[i + 1] - s !== 6) continue;
    const qa = idx[s], qb = idx[s + 1], qc = idx[s + 2];
    if (idx[s + 3] !== qa) continue;
    let a = qa * 10, b = qb * 10, c = qc * 10, d = idx[s + 5] * 10;
    if (idx[s + 4] !== qc) { if (idx[s + 5] !== qb) continue; d = b; b = a; a = c; c = idx[s + 4] * 10; }
    let ux = f[b] - f[a], uy = f[b + 1] - f[a + 1], uz = f[b + 2] - f[a + 2];
    const vx = f[d] - f[a], vy = f[d + 1] - f[a + 1], vz = f[d + 2] - f[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const n2 = nx * nx + ny * ny + nz * nz;
    if (!(n2 >= LEAST2)) continue;
    let l2 = ux * ux + uy * uy + uz * uz;
    const m2 = vx * vx + vy * vy + vz * vz;
    if (m2 > l2) { const o = a; a = d; d = c; c = b; b = o; l2 = m2; ux = -vx; uy = -vy; uz = -vz; }
    if (l2 < LINK2 || l2 > LONGEST2) continue;
    const wx = f[d] - f[c], wy = f[d + 1] - f[c + 1], wz = f[d + 2] - f[c + 2], w2 = wx * wx + wy * wy + wz * wz;
    const length = Math.sqrt(l2), area = Math.sqrt(n2), wide = area / length;
    if (wide > REACH || w2 < LINK2 * 0.5 || ux * wx + uy * wy + uz * wz > -0.999 * length * Math.sqrt(w2)) continue;
    nx /= area; ny /= area; nz /= area;
    if (n === W.wide.length) { W = scratch(n * 2, W); if (n * 2 <= HOLD) held = W; }
    const e = W.e, k = n * 2 * S;
    if (ux * ux + uz * uz <= TRUE * l2 && wx * wx + wz * wz <= TRUE * w2) {
      const up = uy > 0 ? 1 : -1, iu = -nz * up, iv = nx * up;
      put(e, k, f[a + 1], f[b + 1], f[a] - X0, f[a + 2] - Z0, 0, iu, iv);
      put(e, k + S, f[c + 1], f[d + 1], f[c] - X0, f[c + 2] - Z0, 0, -iu, -iv);
      W.kind[n] = up > 0 ? 1 : 0;
    } else if (uy * uy <= TRUE * l2 && wy * wy <= TRUE * w2) {
      const x = (ux < 0 ? -ux : ux) >= (uz < 0 ? -uz : uz), o = x ? 0 : 2, q = 2 - o, po = x ? X0 : Z0, qo = x ? Z0 : X0;
      const dp = x ? ux : uz, iu = (nz * ux - nx * uz) / length, iv = x === dp > 0 ? -ny : ny;
      put(e, k, f[a + o] - po, f[b + o] - po, f[a + 1], f[a + q] - qo, (x ? uz : ux) / dp, iu, iv);
      put(e, k + S, f[c + o] - po, f[d + o] - po, f[c + 1], f[c + q] - qo, x ? wz / wx : wx / wz, -iu, -iv);
      W.kind[n] = (x ? 2 : 4) + (dp > 0 ? 1 : 0) + (ny > 0.6 ? SKY : 0);
    } else continue;
    W.wide[n] = wide; W.face[n++] = i;
  }
  if (!n) return;

  const e = W.e, kinds = W.kind, out = W.beyond, wide = W.wide, head = W.head, next = W.next, item = W.item, sides = n * 2;
  let cap = 256;
  while (cap < sides * 2) cap *= 2;
  const mask = cap - 1;
  head.fill(-1, 0, cap); out.fill(OPEN, 0, sides);
  for (let m = 0, c = 0; m < sides; m++) {
    const k = m * S, kind = (kinds[m >> 1] & 7) ^ (m & 1), u = e[k + 3], s = kind < 2 ? 0 : Math.floor(e[k] / SLAB);
    const v = e[k + 4] + e[k + 5] * (s + 0.5) * SLAB, r = kind < 2 ? MARGIN : MARGIN * 1.5 + 0.01;
    const ub = Math.floor((u + MARGIN) * CELLS), va = Math.floor((v - r) * CELLS), vb = Math.floor((v + r) * CELLS);
    for (let i = Math.floor((u - MARGIN) * CELLS); i <= ub; i++) for (let j = va; j <= vb; j++) {
      const h = slot(kind, s, i, j) & mask;
      item[c] = m; next[c] = head[h]; head[h] = c++;
    }
  }

  for (let i = i0; i < i1; i++) {
    const l = long[i];
    if (l < LINK || l < lc || thin[i] < tc) continue;
    const s = at[i];
    if (at[i + 1] - s !== 6) continue;
    const qa = idx[s], qb = idx[s + 1], qc = idx[s + 2];
    if (idx[s + 3] !== qa) continue;
    let a = qa * 10, b = qb * 10, c = qc * 10, d = idx[s + 5] * 10;
    if (idx[s + 4] !== qc) { if (idx[s + 5] !== qb) continue; d = b; b = a; a = c; c = idx[s + 4] * 10; }
    let nx = 0, ny = 0, nz = 0, known = false, p = a;
    for (let r = 0; r < 4; r++) {
      const q = r === 0 ? b : r === 1 ? c : r === 2 ? d : a, from = p;
      p = q;
      const x0 = f[from], y0 = f[from + 1], z0 = f[from + 2], ex = f[q] - x0, ey = f[q + 1] - y0, ez = f[q + 2] - z0;
      const h2 = ex * ex + ez * ez, l2 = h2 + ey * ey;
      if (!(l2 >= LINK2 && l2 < LONGEST2)) continue;
      let kind, lo, hi, u, v, slope, s0, s1, dp;
      if (h2 <= TRUE * l2) {
        kind = ey > 0 ? 0 : 1; dp = ey; lo = ey > 0 ? y0 : y0 + ey; hi = lo + (ey > 0 ? ey : -ey); u = x0 - X0; v = z0 - Z0; slope = 0; s0 = s1 = 0;
      } else if (ey * ey <= TRUE * l2) {
        const x = (ex < 0 ? -ex : ex) >= (ez < 0 ? -ez : ez), along = x ? x0 - X0 : z0 - Z0;
        dp = x ? ex : ez; kind = (x ? 2 : 4) + (dp > 0 ? 0 : 1); slope = (x ? ez : ex) / dp;
        lo = dp > 0 ? along : along + dp; hi = dp > 0 ? along + dp : along; u = y0; v = (x ? z0 - Z0 : x0 - X0) - slope * along;
        s0 = Math.floor(lo / SLAB); s1 = Math.floor(hi / SLAB);
      } else continue;
      const cu = Math.floor(u * CELLS);
      for (; s0 <= s1; s0++) {
        for (let it: number = head[slot(kind, s0, cu, Math.floor((v + slope * (s0 + 0.5) * SLAB) * CELLS)) & mask]; it >= 0; it = next[it]) {
          const m = item[it], k = m * S, mid = e[k];
          if (mid < lo && (e[k + 2] - lo < BESIDE || e[k + 2] - e[k + 1] < LONG)) continue;
          if (mid > hi && (hi - e[k + 1] < BESIDE || e[k + 2] - e[k + 1] < LONG)) continue;
          if (out[m] === KEPT || ((kinds[m >> 1] & 7) ^ (m & 1)) !== kind) continue;
          const du = e[k + 3] - u, bend = e[k + 5] - slope, dv = e[k + 4] - v + bend * mid;
          if (du * du + dv * dv / (1 + slope * slope) > NEAR2 || bend > BEND || bend < -BEND) continue;
          if (!known) {
            const ux = f[c] - f[a], uy = f[c + 1] - f[a + 1], uz = f[c + 2] - f[a + 2], vx = f[d] - f[b], vy = f[d + 1] - f[b + 1], vz = f[d + 2] - f[b + 2];
            nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx;
            const inv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
            nx *= inv; ny *= inv; nz *= inv; known = true;
          }
          const sg = dp > 0 ? 1 : -1, iu = kind < 2 ? -nz * sg : (nz * ex - nx * ez) / Math.sqrt(h2), iv = kind < 2 ? nx * sg : kind < 4 ? -ny * sg : ny * sg;
          if (e[k + 6] * iu + e[k + 7] * iv <= 0.5) out[m] = KEPT;
        }
      }
    }
  }

  const T = Math.fround(tc) < tc ? tc * 1.000001 : tc, L = Math.fround(lc) < lc ? lc * 1.000001 : lc;
  for (let m = 0; m < sides; m++) {
    if (out[m] !== KEPT) continue;
    let far = m ^ 1, used = 0, count = 0, longest = 0;
    const scale = 1 / Math.sqrt(1 + e[m * S + 5] ** 2);
    while (count <= HOPS) {
      const i = far >> 1, k = far * S;
      used += wide[i];
      if (used > REACH) { far = -1; break; }
      row[count++] = i;
      longest = Math.max(longest, (e[k + 2] - e[k + 1]) / scale);
      if (out[far] !== OPEN) { if (out[far] === KEPT) break; far = out[far] ^ 1; continue; }
      const kind = ((kinds[i] & 7) ^ (far & 1)) ^ 1, mid = e[k], u = e[k + 3], v = e[k + 4], slope = e[k + 5], s = kind < 2 ? 0 : Math.floor(mid / SLAB);
      for (let it: number = head[slot(kind, s, Math.floor(u * CELLS), Math.floor((v + slope * (s + 0.5) * SLAB) * CELLS)) & mask]; it >= 0; it = next[it]) {
        const o = item[it], j = o * S;
        if (mid < e[j + 1] || mid > e[j + 2] || ((kinds[o >> 1] & 7) ^ (o & 1)) !== kind) continue;
        const du = e[j + 3] - u, bend = e[j + 5] - slope, dv = e[j + 4] - v + bend * mid;
        if (du * du + dv * dv * scale * scale > NEAR2 || bend > BEND || bend < -BEND || e[k + 6] * e[j + 6] + e[k + 7] * e[j + 7] > 0.5) continue;
        out[far] = o;
        break;
      }
      if (out[far] === OPEN) { far = -1; break; }
      far = out[far] ^ 1;
    }
    if (far < 0 || out[far] !== KEPT || longest < SHORTEST) continue;
    const k = m * S, q = far * S, du = e[q + 3] - e[k + 3], dv = (e[q + 4] - e[k + 4] + (e[q + 5] - e[k + 5]) * e[k]) * scale;
    const gap = Math.sqrt(du * du + dv * dv);
    if (gap < GAP || gap * longest < GAP_AREA) continue;
    for (let r = 0; r < count; r++) {
      const j = row[r], o = W.face[j];
      if (kinds[j] & SKY) continue;
      if (thin[o] < tc) thin[o] = T;
      if (long[o] < lc) long[o] = L;
    }
  }
}
