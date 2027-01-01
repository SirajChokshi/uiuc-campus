// What can be paving in lists of walls, props and grass, and the sorting the decode worker does ahead of the upload.

import { isLaid } from './steady-paving.js';
import { groundSamples, localFeet } from './steady-paving-ground.js';
import { waterTris } from './steady-paving-water.js';

/** What a material is: paving, concrete whose level faces are paving, stone whose low level faces are, or a landmark
 * whose low level faces are. */
export const LAID = 1, LEVEL = 2, LOW = 3, LANDMARK = 4;
/** Level faces higher than this over the foot of their piece are roofs or ledges, where no ground is known. */
export const FOOT = [0, 0, 6.5, 3, 5];
/** Square metres of unnamed level faces below which a mixed cluster is left whole. */
export const LEAST = 0.1;
/** Level landmark faces higher than this over the ground are ledges or roofs. */
export const ABOVE = 2;
/** Whether faces of `kind` are measured from the ground. */
export const fromGround = (kind) => kind >= LEVEL;
const NAME = /pav|sidewalk|walk|plaza|asphalt|apron|curb|court|track|herringbone|cobble|gravel|terrace|patio|river_stone/;
const NOT = /wall|roof|glass|window|emissive|trim|rail|door|sign|letter|^prop_|awning|mesh|column/;
const GROWN = /grass|lawn|turf|mulch|soil|foliage|hedge|(^|_)(tree|leaf|leaves|ivy|moss|dirt|earth|plants?|bed_cover|maize|crops?|sedum)(_|$)|glass|window|water|shadow|^unused$/;
// Rails keep the lead of the ballast under them.
const SLAB = /^(solid\.(concrete|cast|pavers)(\.flat)?|infra\.(ballast|yards|rail_iron|rail_head)(\.flat)?|infra\.(concrete|timber)\.flat|wfinish\/walk)$/;
const SLAB_LEVEL = /^(trails\.solid\d|infra\.timber|infra\.precast(\.flat)?)$/;
const INSET = /manhole|tree_grate|parking_corral|(^|[/_])pav(e|ers|ing)(_|$)/;
const SHELL = /^(shell|kept)\/mat_(concrete_(plain|curb|scan_cast|scan_aggregate)|cast_stone)$/;

/** Whether a landmark material can be paving. Every material can, but grass, mulch, plants, glass and water. */
export const heroPaving = (m) => {
  const n = String(m?.name ?? '').split('/').pop().split('__')[0].toLowerCase();
  if (GROWN.test(n)) return 0;
  return NAME.test(n) && !NOT.test(n) ? LAID : LANDMARK;
};

/** Whether a material of lean class `cls`, or of ufast family `f` outside lean classes, is paving or lies on it. */
export const mixedPaving = (cls, f, m, layer = '') => {
  const n = String(m?.name ?? '').toLowerCase();
  if (cls === 'ground') return isLaid(f, m) ? LAID : 0;
  if (cls === 'hero' || cls === 'shops' || (!cls && (f === 96 || f === 100 || f === 101 || (f >= 160 && f <= 165)))) return heroPaving(m);
  if (cls === 'plain' || (!cls && (f === 0 || f === 1 || f === 144))) {
    if (SLAB.test(n)) return LAID;
    if (SLAB_LEVEL.test(n)) return LEVEL;
    if (SHELL.test(n) || n === 'stops') return LOW;
    return /hero/.test(layer) || n.startsWith('landmark/') || n.startsWith('hero_') ? heroPaving(m) : 0;
  }
  if (cls === 'props' || cls === 'furn' || (!cls && ((f >= 112 && f <= 117) || (f >= 168 && f <= 173)))) {
    if (INSET.test(n)) return LAID;
    return n === 'stops' || n === 'mat_concrete_scan_cast' ? LOW : 0;
  }
  if (cls === 'masonry' || cls === 'clad' || (!cls && f >= 145 && f <= 150)) return SHELL.test(n) ? LOW : 0;
  return 0;
};

/** Whether the triangle at `i` faces up. */
export function facesUp(vf, si, i, base) {
  const a = (base + si[i]) * 8, b = (base + si[i + 1]) * 8, c = (base + si[i + 2]) * 8;
  const ux = vf[b] - vf[a], uy = vf[b + 1] - vf[a + 1], uz = vf[b + 2] - vf[a + 2], vx = vf[c] - vf[a], vy = vf[c + 1] - vf[a + 1], vz = vf[c + 2] - vf[a + 2];
  const y = uz * vx - ux * vz;
  return y > 0 && y * y > 0.64 * ((uy * vz - uz * vy) ** 2 + y * y + (ux * vy - uy * vx) ** 2);
}

/** Whether the triangle at `i` of a material of `kind` is paving. `ground(x, z)` is the height of the ground or NaN. */
export function concretePaving(vf, si, i, base, foot, kind = LEVEL, ground = null) {
  if (kind === LAID) return true;
  if (!kind || !facesUp(vf, si, i, base)) return false;
  const a = (base + si[i]) * 8, b = (base + si[i + 1]) * 8, c = (base + si[i + 2]) * 8, y = (vf[a + 1] + vf[b + 1] + vf[c + 1]) / 3;
  const g = ground ? ground((vf[a] + vf[c] + vf[b]) / 3, (vf[a + 2] + vf[b + 2] + vf[c + 2]) / 3) : NaN;
  return g === g ? y < g + ABOVE : y < foot + FOOT[kind];
}

export const squareOf = (i, j) => (i + 4096) * 8192 + j + 4096;
/** Highest named paving of `p` in 4 m squares. */
export function namedHeights(p, matBase, named, tail = null) {
  const { buf, cluster: K } = p, out = new Map();
  const si = new Uint32Array(buf, p.index.off, p.index.count), su = new Uint32Array(buf, K.off, K.count * 12);
  const sv = new Uint16Array(buf, p.vert.off, p.vert.count * 16), vf = new Float32Array(buf, p.vert.off, p.vert.count * 8);
  const put = (i, j, y) => { const k = squareOf(i, j); if (!(out.get(k) >= y)) out.set(k, y); };
  for (let c = 0; c < K.count; c++) {
    const o = c * 12, f = su[o + 4], e = f + su[o + 5] - 2, b = su[o + 6];
    if (su[o + 7] !== 0 || su[o + 5] < 3) continue;
    const from = tail && tail[c * 2] >= 0 ? f + su[o + 5] - (su[o + 5] % 3) - tail[c * 2 + 1] * 3 : f;
    for (let i = from; i < e; i += 3) {
      const a = b + si[i];
      if (!named[matBase + sv[a * 16 + 14]] || !facesUp(vf, si, i, b)) continue;
      const p0 = a * 8, q = (b + si[i + 1]) * 8, r = (b + si[i + 2]) * 8;
      const ax = vf[p0], ay = vf[p0 + 1], az = vf[p0 + 2], ux = vf[q] - ax, uz = vf[q + 2] - az, vx = vf[r] - ax, vz = vf[r + 2] - az;
      for (let k = 0; k < 3; k++) { const t = (b + si[i + k]) * 8; put(Math.floor(vf[t] / 4), Math.floor(vf[t + 2] / 4), vf[t + 1]); }
      const det = ux * vz - vx * uz;
      if (det > -8) continue;
      const x0 = Math.floor((ax + Math.min(0, ux, vx)) / 4), x1 = Math.floor((ax + Math.max(0, ux, vx)) / 4);
      const z0 = Math.floor((az + Math.min(0, uz, vz)) / 4), z1 = Math.floor((az + Math.max(0, uz, vz)) / 4);
      for (let j = z0; j <= z1; j++) for (let k = x0; k <= x1; k++) {
        const x = k * 4 + 2 - ax, z = j * 4 + 2 - az, u = (x * vz - vx * z) / det, v = (ux * z - x * uz) / det;
        if (u >= 0 && v >= 0 && u + v <= 1) put(k, j, ay + u * (vf[q + 1] - ay) + v * (vf[r + 1] - ay));
      }
    }
  }
  return out;
}

/** Whether the cluster at `o` keeps its triangles together in one record. */
const whole = (si, su, o) => {
  const f = su[o + 4], n = su[o + 5] - (su[o + 5] % 3);
  if (n > 384) return false;
  for (let i = f; i < f + n; i++) if (si[i] > 1023) return false;
  return true;
};

/** In the decode worker. Moves the triangles that can be paving to the end of each cluster: level faces from the
 * highest down, then laid paving. `kinds` holds the kind of each material of the layer. Returns false when none can, null when clusters share indices. */
export function paveAhead(p, kinds) {
  const { buf, cluster: K } = p;
  const si = new Uint32Array(buf, p.index.off, p.index.count), su = new Uint32Array(buf, K.off, K.count * 12);
  const sv = new Uint16Array(buf, p.vert.off, p.vert.count * 16), vf = new Float32Array(buf, p.vert.off, p.vert.count * 8);
  let any = false;
  for (let i = 14; i < sv.length && !any; i += 16) any = kinds[sv[i]] > 0;
  if (!any) return false;
  const used = new Uint8Array(si.length);
  for (let o = 0; o < su.length; o += 12) {
    const f = su[o + 4], e = f + su[o + 5];
    if (e > si.length) return null;
    for (let i = f; i < e; i++) { if (used[i]) return null; used[i] = 1; }
  }
  // Per cluster: candidates, of them laid, and the offset of its original materials. -1 leaves the cluster to the upload.
  const tail = new Int32Array(K.count * 2), low = new Float32Array(K.count).fill(Infinity), at = new Uint32Array(K.count + 1), order = [], copy = new Uint32Array(384), key = new Float32Array(128), seq = [];
  let foot = Infinity, moved = false;
  for (let c = 0; c < K.count; c++) {
    const o = c * 12, f = su[o + 4], n = su[o + 5] - (su[o + 5] % 3), b = su[o + 6];
    at[c] = order.length;
    if (su[o + 7] !== 0 || n < 3) continue;
    let w = 0, laid = 0, prev = -1;
    const ok = whole(si, su, o);
    seq.length = 0;
    for (let i = 0; i < n; i += 3) {
      const x = (b + si[f + i]) * 8, y = (b + si[f + i + 1]) * 8, z = (b + si[f + i + 2]) * 8, m = sv[x * 2 + 14];
      const bottom = Math.min(vf[x + 1], vf[y + 1], vf[z + 1]);
      if (bottom < foot) foot = bottom;
      if (m !== prev) { prev = m; if (order.indexOf(m, at[c]) < 0) order.push(m); }
      if (!ok) continue;
      const kind = kinds[m];
      let up = false;
      if (kind === LAID) { up = true; laid++; key[i / 3] = -Infinity; }
      else if (kind && facesUp(vf, si, f + i, b)) { up = true; key[i / 3] = (vf[x + 1] + vf[y + 1] + vf[z + 1]) / 3; if (key[i / 3] < low[c]) low[c] = key[i / 3]; }
      if (up) seq.push(i / 3);
      else { copy[w++] = si[f + i]; copy[w++] = si[f + i + 1]; copy[w++] = si[f + i + 2]; }
    }
    if (!ok) { tail[c * 2] = -1; order.length = at[c]; continue; }
    if (!seq.length) { order.length = at[c]; continue; }
    tail[c * 2] = seq.length; tail[c * 2 + 1] = laid;
    if (seq.length === laid && w === 0) { if (order.length - at[c] === 1) order.length = at[c]; continue; }
    seq.sort((s, t) => (key[s] === key[t] ? s - t : key[t] - key[s]));
    for (const t of seq) { copy[w++] = si[f + t * 3]; copy[w++] = si[f + t * 3 + 1]; copy[w++] = si[f + t * 3 + 2]; }
    for (let i = 0; i < n; i++) si[f + i] = copy[i];
    moved = true;
  }
  at[K.count] = order.length;
  return { tail, low, at, order: Uint16Array.from(order), foot, moved };
}

/** In the decode worker. `ahead` is { kinds, ground } of the layer of `parts`. */
export function prepareAhead(parts, ahead, move, water = ahead.water ? null : undefined) {
  if (water === null) {
    try { water = waterTris(parts[0], ahead.water); } catch { water = undefined; }
  }
  for (const p of parts) {
    if (!p.cluster.count || !p.index.count) continue;
    try {
      const out = { indices: p.index.count, clusters: p.cluster.count };
      if (ahead.ground) { out.ground = groundSamples(p, ahead.ground); move.push(out.ground.buffer); }
      if (water) { out.water = water.slice(); move.push(out.water.buffer); }
      if (ahead.kinds) {
        const s = paveAhead(p, ahead.kinds);
        if (s) {
          Object.assign(out, s); move.push(s.tail.buffer, s.low.buffer, s.at.buffer, s.order.buffer);
          if (ahead.kinds.some((k) => k === LOW)) { out.feet = localFeet(p); move.push(out.feet.buffer); }
          if (ahead.named) {
            const m = namedHeights(p, 0, ahead.named, s.tail);
            out.named = new Float64Array(m.size * 2);
            let k = 0;
            for (const [q, y] of m) { out.named[k++] = q; out.named[k++] = y; }
            move.push(out.named.buffer);
          }
        } else if (s === false) out.none = true;
      }
      p.paving = out;
    } catch { /* left to the main thread */ }
  }
}
