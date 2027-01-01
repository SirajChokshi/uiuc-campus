// r-mapcar-night: lends r-night's street lamps to the cars and people the game draws.
// `rNight.lampField` describes a compute pass that copies, for a window of cells around the eye, the lamps that
// reach each cell into a table of the game's own (src/cutover/r-mapcar-night.ts). The game builds and runs it.
// While `taken` is set, r-night leaves link.movers.lamps free.
import { fl } from '../shade-gpu.js';
import { CELL, N, TILE, LAMP, RING, POOLS, KEEP, MID, FAR, FAINT, POOL, WALK, HEADS, INDEX, SHADED, falloff, poolAt, smooth, DOWN, downFalloff } from './r-night-lamps-format.js';

/** vec4 rows per lamp in the table. */
const ROWS = 3;

// `look` is the shape r-night-lamps keeps per entry: 0 street, 1 walk, 2 flood, 3 canopy, 4 none, 5 downlight.
const POOLW = `select(select(select(select(0.0, ${fl(POOLS[6])}, look == 3u), ${fl(POOLS[2])}, look == 2u), ${fl(-POOLS[1])}, look == 1u), ${fl(POOLS[0])}, look == 0u)`;
/** A downlight reaches movers as a plain lamp of the same strength at this share of its squared softening. */
const DOWN_AT = 0.6;

/**
 * Table: `size` × `size` cells, `most` lamps each, ROWS rows per lamp.
 *   0: position, 1 / range² (0 ends the cell's list)
 *   1: colour before gain, knee²
 *   2: weights at the cell's corners packed 6 bits each, pool weight (negative for walkway lamps), cover, 1 for a lamp with a head
 * Uniform: x0, z0 of the window in cells, 0, 0 | eye x, z, 0, 0.
 * The reader strides by `most` lamps a cell, however many r-night keeps.
 */
function code(L, size, most, lod) {
  const used = Math.min(most, KEEP);
  return /* wgsl */`
struct MapcarU { at: vec4f, eye: vec4f };
@group(0) @binding(0) var<uniform> mapcarU: MapcarU;
@group(0) @binding(1) var<storage, read> mapcarL: array<vec4f>;
@group(0) @binding(2) var<storage, read> mapcarC: array<u32>;
@group(0) @binding(3) var<storage, read_write> mapcarO: array<vec4f>;
const MAPCAR_W = ${L.W}u;

struct MapcarCell { at: u32, base: u32, head: u32, count: u32, cell: u32, ok: bool };
fn mapcarCell(g: vec2i) -> MapcarCell {
  var o: MapcarCell;
  let t = g >> vec2u(5u); let t0 = vec2i(mapcarL[0].zw);
  if (any(t < t0) || any(t >= t0 + i32(MAPCAR_W))) { return o; }
  let slot = u32(t.y & i32(MAPCAR_W - 1u)) * MAPCAR_W + u32(t.x & i32(MAPCAR_W - 1u));
  let ci = slot * ${N * N}u + u32((g.y & ${N - 1}) * ${N} + (g.x & ${N - 1}));
  let cell = mapcarC[ci];
  o.ok = true; o.cell = cell; o.at = slot * ${L.perList}u + (cell >> 18u); o.base = ${L.shade}u + slot * ${L.per * 3}u; o.head = ${L.head}u + slot * ${L.per * 4}u;
  o.count = min(cell & 7u, ${KEEP}u);
  return o;
}
fn mapcarEntry(c: MapcarCell, k: u32) -> u32 { let e = c.at + k; return (mapcarC[${L.list}u + e / 2u] >> ((e & 1u) * 16u)) & 0xffffu; }
/** Whether a neighbouring cell holds the lamp at p, or dropped it only for being faint there. */
fn mapcarHolds(g: vec2i, p: vec3f) -> bool {
  let c = mapcarCell(g);
  if (!c.ok || c.count < ${used}u) { return true; }
  for (var k = 0u; k < ${used}u; k++) {
    let d = mapcarL[c.base + (mapcarEntry(c, k) & 511u) * 3u].xyz - p;
    if (dot(d, d) < 0.01) { return true; }
  }
  return false;
}
fn mapcarRing(r: u32, i: u32, d: f32, range: f32) -> f32 {
  let j = i % ${RING}u;
  let v = f32((mapcarC[${L.rings}u + r * ${RING / 4}u + j / 4u] >> ((j % 4u) * 8u)) & 255u) / 255.0;
  if (v > 0.999) { return 1.0; }
  let e = v * range + 0.5;
  return 1.0 - smoothstep(e, e + 0.9, d);
}
fn mapcarSeen(r: u32, o: vec2f, range: f32) -> f32 {
  let d = length(o);
  if (d < 0.6) { return 1.0; }
  let a = fract(atan2(o.y, o.x) / 6.2831853 + 1.0) * ${RING}.0 - 0.5 + ${RING}.0; let i = u32(a);
  return mix(mapcarRing(r, i, d, range), mapcarRing(r, i + 1u, d, range), fract(a));
}

@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= ${size}u || id.y >= ${size}u) { return; }
  let g = vec2i(mapcarU.at.xy) + vec2i(id.xy);
  let org = mapcarL[0].xy;
  let lo = org + vec2f(g) * ${fl(CELL)};
  let first = (id.y * ${size}u + id.x) * ${most * ROWS}u;
  let c = mapcarCell(g);
  let away = length(lo + ${fl(CELL / 2)} - mapcarU.eye.xy);
  let t1 = smoothstep(${fl(lod[0])}, ${fl(lod[1])}, away); let t2 = smoothstep(${fl(lod[2])}, ${fl(lod[3])}, away);
  let g0 = 1.0 + f32((c.cell >> 15u) & 7u) / 20.0;
  let g1 = 1.0 + f32((c.cell >> 3u) & 63u) / 63.0; let g2 = 1.0 + f32((c.cell >> 9u) & 63u) / 63.0;
  let lead = mix(mix(g0, g1, t1), g2, t2); let second = mix(g0, g1, t1) * (1.0 - t2);
  let pools = mapcarL[3].z;
  var n = 0u;
  for (var k = 0u; k < min(c.count, ${used}u); k++) {
    let e = mapcarEntry(c, k); let i = e & 511u; let look = e >> 11u;
    let A = mapcarL[c.base + i * 3u]; let B = mapcarL[c.base + i * 3u + 1u]; let X = mapcarL[c.base + i * 3u + 2u];
    let w = select(select(lead, second, k >= ${FAR}u), g0 * (1.0 - t1), k >= ${MID}u);
    if (w <= 0.0 || max(max(B.r, B.g), B.b) <= 0.0) { continue; }
    var bits = 0u;
    for (var q = 0u; q < 4u; q++) {
      let s = vec2i(i32(q & 1u), i32(q >> 1u)); let dir = s * 2 - 1;
      var v = 1.0;
      if (!mapcarHolds(g + vec2i(dir.x, 0), A.xyz) || !mapcarHolds(g + vec2i(0, dir.y), A.xyz) || !mapcarHolds(g + dir, A.xyz)) { v = 0.0; }
      else if (X.x >= 0.0) {
        let o = lo + vec2f(s) * ${fl(CELL)} - A.xz;
        if (dot(o, o) > X.w) { v = mapcarSeen(u32(X.x), o, X.z); }
      }
      bits |= u32(round(v * 63.0)) << (q * 6u);
    }
    if (bits == 0u) { continue; }
    let o = first + n * ${ROWS}u;
    mapcarO[o] = A;
    // r-night judges faintness before gain, so the reader applies gain.
    let down = look == 5u;
    let k2 = select(w, w * ${fl(DOWN_AT / (1 + DOWN_AT))}, down);
    mapcarO[o + 1u] = vec4f(B.rgb * k2, select(B.w, B.w * ${fl(DOWN_AT)}, down));
    // Only the tile a lamp stands in keeps its head size; elsewhere judge by its look.
    let head = select(0.0, 1.0, mapcarL[c.head + i * 4u + 2u].z > 0.0 || look < 4u || down);
    mapcarO[o + 2u] = vec4f(f32(bits), ${POOLW} * pools, select(X.y, 0.01, down), head);
    n++;
  }
  if (n < ${most}u) { mapcarO[first + n * ${ROWS}u] = vec4f(0.0); }
}
`;
}

const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const S = LAMP / 4;

/** `src`: { L, lb, cb, K, low, origin, slots, lit(), gain() } of r-night-lamps. */
export function lampField(src, lod) {
  const { L, K, slots, origin } = src, W = L.W;
  const slotAt = (i, j) => { const sl = slots[(j & (W - 1)) * W + (i & (W - 1))]; return sl.key === `${i}_${j}` && sl.tile && sl.rows ? sl : null; };
  const index = new WeakMap();
  const of = (T) => {
    let x = index.get(T);
    if (!x) {
      const start = new Uint32Array(N * N + 1), ring = new Int16Array(T.n).fill(-1);
      for (let c = 0; c < N * N; c++) start[c + 1] = start[c] + T.counts[c];
      for (let i = 0, r = 0; i < T.n; i++) if (T.u[i * LAMP + 42] & 1) ring[i] = r++;
      index.set(T, (x = { start, ring }));
    }
    return x;
  };
  const seen = (T, i, dx, dz) => {
    const r = of(T).ring[i];
    if (r < 0) return 1;
    const d = Math.hypot(dx, dz);
    if (d < 0.6) return 1;
    const a = (((Math.atan2(dz, dx) / (2 * Math.PI)) % 1) + 1) % 1 * RING - 0.5 + RING, k = Math.floor(a), f = a - k, range = T.f[i * S + 3];
    const tap = (n) => { const v = T.rings[r * RING + (n % RING)] / 255; return v > 0.999 ? 1 : 1 - smooth(v * range + 0.5, v * range + 1.4, d); };
    return tap(k) * (1 - f) + tap(k + 1) * f;
  };
  const out = Array.from({ length: KEEP }, () => ({ x: 0, y: 0, z: 0, e: 0 }));
  const found = [], res = { n: 0, list: out };
  return {
    cell: CELL, rows: ROWS, origin, faint: FAINT, pool: POOL, walk: WALK, low: src.low,
    buffers: [src.lb, src.cb],
    taken: false,
    code: (size, most) => code(L, size, most, lod),
    /** Whether lamps burn now, and the gain on their light in engine units. */
    lit: () => src.lit() && K.light > 0,
    gain: () => src.gain(),
    /** A number that changes whenever tiles arrive, leave or fade, or lamps are switched. */
    rev() {
      let h = 0;
      for (let i = 0; i < slots.length; i++) {
        const sl = slots[i];
        if (!sl.tile || !sl.rows) continue;
        h = (h * 31 + sl.x * 7 + sl.z * 13 + sl.n + Math.round(sl.fade * 8) * 101 + (sl.level >= 1 ? 1e6 : Math.round((sl.level ?? 0) * 100) * 997)) % 1e9;
        for (let n = 0; n < sl.n; n++) if (sl.off[n]) h = (h * 31 + n + 1) % 1e9;
      }
      return h;
    },
    /** Lamps lighting the point (x, y, z): `{ n, list }` with each one's place and irradiance in engine units. Reused. */
    at(x, y, z) {
      const gx = Math.floor((x - origin[0]) / CELL), gz = Math.floor((z - origin[1]) / CELL), sl = slotAt(gx >> 5, gz >> 5);
      res.n = 0;
      if (!sl) return res;
      const T = sl.tile, c = (gz & (N - 1)) * N + (gx & (N - 1)), from = of(T).start[c], g = src.gain();
      for (let k = 0; k < Math.min(T.keep[c], KEEP); k++) {
        const e = T.list[from + k], i = e & INDEX;
        if (i >= sl.n) continue;
        const f = i * S, q = i * 12, R = sl.rows, vx = R[q] - x, vy = R[q + 1] - y, vz = R[q + 2] - z, d2 = vx * vx + vy * vy + vz * vz;
        let v;
        if (T.u[i * LAMP + 42] & DOWN.flag) v = lum(R[q + 4], R[q + 5], R[q + 6]) * downFalloff(d2, vy, T.f[f + 3], R[q + 7]);
        else v = lum(R[q + 4], R[q + 5], R[q + 6]) * falloff(d2, T.f[f + 3], R[q + 7]) * (1 + (poolAt(vy / Math.sqrt(Math.max(d2, 1e-4)), T.u[i * LAMP + 41] & 7) - 1) * K.pool);
        if (v <= 0) continue;
        v *= smooth(FAINT[0], FAINT[1], v * 1.1);
        if (e & SHADED) v *= seen(T, i, -vx, -vz);
        if (v <= 0) continue;
        const o = out[res.n++];
        o.x = R[q]; o.y = R[q + 1]; o.z = R[q + 2]; o.e = v * g;
      }
      return res;
    },
    /**
     * The `most` lamp heads that show best from (x, y, z), written to `to` as 8 floats each: place and radius of
     * the head, then its radiance in engine units and 0. Returns how many.
     */
    heads(x, y, z, reach, most, to) {
      found.length = 0;
      const i0 = Math.floor((x - reach - origin[0]) / TILE), i1 = Math.floor((x + reach - origin[0]) / TILE);
      const j0 = Math.floor((z - reach - origin[1]) / TILE), j1 = Math.floor((z + reach - origin[1]) / TILE);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const sl = slotAt(i, j);
        if (!sl) continue;
        const T = sl.tile, R = sl.rows;
        for (let n = 0; n < sl.own; n++) {
          const q = n * 12, dx = x - R[q], dy = y - R[q + 1], dz = z - R[q + 2], d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > reach * reach) continue;
          const f = n * S, u = n * LAMP + 40, full = Math.max(T.f[f + 4], T.f[f + 5], T.f[f + 6], 1e-4), top = Math.max(R[q + 4], R[q + 5], R[q + 6]);
          if (top <= 0) continue;
          const look = HEADS[T.u[u + 1] & 7] ?? HEADS[0], work = Math.max(1, Math.min(T.f[f + 3], 40) / 3);
          // Dim fixtures, such as those over doors, barely show in paint.
          const rated = T.u[u + 2] & DOWN.flag ? full / DOWN.gain : full;
          const power = Math.min(1.3, Math.max(0.7, Math.sqrt(rated / (work * work)))) * look[0] * (top / full) * (0.25 + 0.75 * smooth(8, 40, rated));
          const w = power * (1 - smooth(reach * 0.6, reach, Math.sqrt(d2))) * seen(T, n, dx, dz);
          if (w <= 0.01) continue;
          found.push({ w, score: w / (d2 + 100), sl, n, full, look });
        }
      }
      found.sort((a, b) => b.score - a.score);
      // Those near the cut fade, so that a change of choice does not pop.
      const cutAt = found.length > most ? found[most].score : 0, count = Math.min(most, found.length), gain = K.head * (src.gain() / Math.max(K.light, 1e-6));
      for (let k = 0; k < count; k++) {
        const { w, score, sl, n, full, look } = found[k], T = sl.tile, f = n * S, u = n * LAMP + 40, o = k * 8;
        const fade = cutAt > 0 ? smooth(cutAt, cutAt * 1.6, score) : 1, s = w * fade * gain;
        for (let a = 0; a < 3; a++) { to[o + a] = T.f[f + a] + T.i8[u + 6 + a] * 0.04; to[o + 4 + a] = (T.f[f + 4 + a] / full) * (1 - look[2]) * s + look[2] * s; }
        to[o + 3] = Math.max(0.05, T.u[u + 3] / 100); to[o + 7] = 0;
      }
      return count;
    },
  };
}
