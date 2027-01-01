import { COVER, FRINGE, MIX_SOIL, Plant as Tuft, SCRUB, plant as tuft, vert } from '../../infra/earthworks/shared.ts';
import type { Mesh } from '../../mesh.ts';
import { L } from '../../surfaces.ts';
import { clamp, hash2, lerp, noise, rng, smooth } from '../../util.ts';
import { creekAsFinish, creekWeather } from '../kit/ext-materials.ts';
import { across, groundAt, heightOn, stretchesOf, type Section, type Station } from '../course.ts';
import { banks, bridges, rails, RIM, SHORE, paint, quad, type BankAt, type Bridge, type Copy, type Creek, type Finish, type Kit, type Profile, type Run, type Segment, type Species, type V3, type XZ } from '../kit/index.ts';

const CONCRETE: Finish = creekAsFinish('concrete');
const DARK: Finish = { layer: 'painted', tint: 0x2e3234, wear: 0.3 };
const RAIL: Finish = { layer: 'painted', tint: 0x3a3d3f, wear: 0.35 };
const TRUSS: Finish = { layer: 'painted', tint: 0x7a4434, k: 1.3, wear: 0.45 };
const ORANGE: Finish = { layer: 'matte', tint: 0xf08a1c, wear: 0.1 };
const CHROME: Finish = { layer: 'steel', tint: 0xc4c8ca, wear: 0.05 };

type Plant = Parameters<Creek['copies']>[0][number];
const up = (p: V3, h: number): V3 => [p[0], p[1] + h, p[2]];
const mix = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const UP: V3 = [0, 1, 0];
const lawn = (x: number, z: number) => 0.88 + 0.18 * noise(x / 90, z / 90, 3) + 0.08 * noise(x / 23, z / 23, 4);


const COURSE: Station[][] = stretchesOf('nb-mid').map((S) => S.reach.st.slice(S.i0, S.i1 + 1));
const LEN = COURSE.map((l) => l[l.length - 1].s - l[0].s);

type Span = [number, number, number, number, number];
const WALKS: Span[][] = [[[-921.9, -1381.4, -912.2, -1382, 0.8], [-905.4, -1314.9, -915, -1314.8, 0.8]], [[-888.2, -1296.6, -899.6, -1296.6, 0.8]]];

interface Mouth {
  half: [number, number];
  face: number;
  wing: [number, number];
  splay: [number, number];
}
const MOUTHS: [Mouth, Mouth][] = [
  [{ half: [1.25, 1.1], face: 1.0, wing: [2.0, 2.0], splay: [0.5, 0.6] }, { half: [1.05, 0.9], face: 1.8, wing: [2.0, 2.0], splay: [0.8, 0.6] }],
  [{ half: [1.4, 1.2], face: 1.6, wing: [2.0, 2.0], splay: [0.6, 0.9] }, { half: [1.4, 1.0], face: 2.0, wing: [2.0, 2.0], splay: [0.4, 0.9] }],
];

const heldOf = (M: Mouth) => Math.ceil((M.face - 0.1) / 2) * 2 + 0.1;

const STONY: [number, number, number, number, number][] = [
  [0, -1, 0, 9.4, 1.9], [0, -1, 67.5, 76, 1.5], [1, -1, 0, 12.5, 2.0], [1, 1, 70.5, 76, 1.6],
];
function stony(r: number, k: number, s: number) {
  let best = 0;
  for (const [i, side, a, b, reach] of STONY) {
    if (i !== r || (side >= 0 && side !== k)) continue;
    const w = Math.min(a <= 0 ? 1 : smooth(a - 1, a + 1.5, s), b >= LEN[r] ? 1 : smooth(b + 1, b - 1.5, s));
    best = Math.max(best, w * reach);
  }
  return best;
}

function band(r: number, k: number, s: number) {
  const n = noise(s / 11, k * 5 + r * 13, 21);
  return r === 0 ? 1.9 + n * 1.0 : k === 0 ? 3.7 + n * 1.5 : 2.0 + n * 1.0;
}

const ALLEY: Record<number, [number, number, number, number]> = {
  24: [1.8, 1.0, 0, 0],
  25: [2.0, 0.9, 0, 0],
  26: [1.9, 1.0, 0.3, 0.45],
  27: [1.7, 1.7, 1, 1],
  28: [1.3, 2.1, 1, 1],
  29: [0.8, 2.3, 1, 0.3],
  30: [0.85, 2.1, 0, 0],
  31: [1.1, 1.8, 0, 0],
};

function clearance(x: number, z: number, nx: number, nz: number, [ax, az, bx, bz, hw]: Span) {
  const L2 = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L2, uz = (bz - az) / L2;
  for (let d = 0.5; d < 10; d += 0.1) {
    const px = x + nx * d - ax, pz = z + nz * d - az, t = px * ux + pz * uz, off = Math.abs(pz * ux - px * uz);
    if (off < hw + 0.5 && ((t < 0.6 && t > -6) || (t > L2 - 0.6 && t < L2 + 6))) return d - 0.1;
  }
  return 99;
}

function alleyRoom(q: Station, g: number) {
  for (let d = 0.6; d < 9; d += 0.05) {
    const x = q.x + q.nx * g * d, z = q.z + q.nz * g * d, out = Math.max(0, Math.abs(z + 1252.55) - 2.8), m = 0.25 - out * (1.0 + out * 0.4);
    if (x < -874.2 + m || x > -868.1 - m) return d - 0.05;
  }
  return 99;
}

interface Cut { half: number; run: number; wall: number; shape: [number, number | null, boolean?][] }

function layout(r: number): Cut[][] {
  const st = COURSE[r], len = LEN[r];
  return [0, 1].map((k) => {
    const g = k ? 1 : -1;
    const hard = st.map((q) => Math.min(99, ...WALKS[r].flatMap((sp) => [-1.6, 0, 1.6].map((e) => clearance(q.x + q.nz * e, q.z - q.nx * e, q.nx * g, q.nz * g, sp)))));
    return st.map((q, i): Cut => {
      const s = q.s - st[0].s, seed = r * 31 + k * 7;
      const wob = noise(s / 8, 1, seed) - 0.5, fine = noise(s / 2.7, 4, seed) - 0.5;
      let half = (r ? 1.35 : 1.05) + wob * 0.5 + fine * 0.22, run = (r ? (k ? 4.4 : 5.6) : 4.6) + wob * 1.4, wall = 0;
      let limit = Math.min(...hard.map((h, j) => h + Math.max(0, Math.abs(st[j].s - q.s) - 1) * 0.45));
      if (r === 1 && i > 18 && i < 38) limit = Math.min(limit, alleyRoom(q, g));
      for (const e of [0, 1]) {
        const M = MOUTHS[r][e], d = e ? len - s : s, held = heldOf(M), tip = held + M.wing[k];
        const flare = smooth(tip - 1, tip + 6, d), open = clamp((d - held) / M.wing[k], 0, 1);
        half = lerp(M.half[k] + M.splay[k] * open, half, flare);
        run = lerp(2.2, run, flare);
        wall = Math.max(wall, d <= held ? 1 : 0.7 * (1 - clamp((d - held) / M.wing[k], 0, 1)));
      }
      if (r === 1) {
        const A = ALLEY[i];
        if (A) { half = A[k]; wall = A[k + 2]; }
        else if (i === 23 || i === 32) half = lerp(half, ALLEY[i === 23 ? 24 : 31][k], 0.5);
      }
      const room = q.half[k] + q.room[k];
      half = clamp(half, Math.min(0.6, q.half[k]), Math.max(q.half[k], room - 0.4));
      const least = wall > 0.5 ? 0.25 : 0.8;
      half = Math.max(0.6, Math.min(half, limit - least));
      run = Math.min(run, Math.max(0.15, room - half), Math.max(0.2, limit - half));
      const H = Math.max(0.3, groundAt(q, k, half + run) - q.level);
      const lump = noise(s / 3.3, 9, seed), edge = Math.min(run * 0.2, 0.3 + 0.45 * noise(s / 4.1, 2, seed));
      const rise = Math.min(0.26, edge * 0.6, 0.1 + 0.16 * lump + 0.05);
      const b = clamp(band(r, k, s), edge + run * 0.25, run * 0.8);
      const d1 = lerp(edge, b, 0.45 + fine * 0.2), d3 = lerp(b, run, 0.55);
      const h2 = lerp(rise, H, clamp(0.25 + 0.6 * (b / run) + (lump - 0.5) * 0.25, 0.3, 0.82));
      const soft: [number, number][] = [[edge, rise], [d1, lerp(rise, h2, 0.35 + 0.3 * noise(s / 2.3, 6, seed))], [b, h2], [d3, lerp(h2, H, 0.68)], [run, H]];
      if (wall <= 0) return { half, run, wall, shape: soft.map(([d, h], j) => [d, j === 4 ? null : h]) };
      const alley = r === 1 && !!ALLEY[i];
      const R = Math.min(run, lerp(run, 0.35, smooth(0.7, 1, wall))), top = Math.max(0.3, groundAt(q, k, half + R) - q.level);
      const lift = top * (wall > 0.95 ? 1 : wall);
      if (alley && wall < 0.95) {
        return { half, run, wall, shape: soft.map(([d, h], j): [number, number | null, boolean?] => [j ? Math.max(d, 0.3 + j * 0.1) : 0.04, j === 4 ? null : Math.min(H, Math.max(lift, lerp(lift, H, (h - rise) / Math.max(0.1, H - rise)))), j === 0]) };
      }
      const shape = soft.map(([d, h], j): [number, number | null, boolean?] => {
        const f = j / 4, wd = 0.04 + (R - 0.04) * f, wh = lerp(lift, top, f);
        const t = smooth(0, 0.6, wall);
        return [lerp(d * (R / run), wd, t), j === 4 ? null : Math.min(top, lerp((h / H) * top, wh, t)), j === 0 && wall > 0.35];
      });
      return { half, run: R, wall, shape };
    });
  });
}
const CUTS = [layout(0), layout(1)];
const index = COURSE.map((l) => new Map(l.map((q, i) => [q.s - l[0].s, i])));

function profile(at: BankAt): Profile {
  const r = at.stretch, k = at.side === 'right' ? 1 : 0, C = CUTS[r][k][index[r].get(at.s) ?? 0];
  return { edge: 'natural', shift: C.half - at.half, shape: C.shape, bare: true };
}


interface G { x: number; y: number; z: number; n: number[]; soil: number; grit: number; cover: number; light: number; u: number; v: number }

const P = (q: Section, k: number, o: number, y = heightOn(q.halves[k], o)): V3 => { const [x, z] = across(q.st, k ? o : -o); return [x, y, z]; };

const wallAt = (r: number, k: number, i: number) => CUTS[r][k][i].wall;

function beyond(c: Creek, r: Run, k: number, s: number) {
  if (r.index !== 1 || k !== 0) return 0;
  const b = r.bank(s, 'left'), want = clamp(band(1, 0, s) - (b.rim - b.shore) + 0.6, 0, 1.8) * smooth(14, 20, s) * smooth(80, 74, s) * smooth(9, 14, Math.abs(s - 56));
  if (want <= 0.05) return 0;
  const p = b.at(b.rim - b.shore + want + 0.5);
  return clamp(Math.min(want, c.wayGap(p[0], p[2], 4) + want - 0.5), 0, want);
}

function tri(m: Mesh, a: number, b: number, c: number, n: number[]) {
  const p = m.pos, A = a * 3, B = b * 3, C = c * 3;
  const ux = p[B] - p[A], uy = p[B + 1] - p[A + 1], uz = p[B + 2] - p[A + 2], vx = p[C] - p[A], vy = p[C + 1] - p[A + 1], vz = p[C + 2] - p[A + 2];
  const w = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
  if (w >= 0) m.idx.push(a, b, c); else m.idx.push(a, c, b);
}

function ground(c: Creek, r: Run, blend: boolean) {
  const S = r.secs, n = S.length, under = decks(c);
  const over = [0, 1].map((k) => S.map((q) => beyond(c, r, k, q.s)));
  const rows = (i: number, k: number, far: boolean): G[] => {
    const q = S[i], h = q.halves[k], g = k ? 1 : -1, shore = h.o[SHORE], wall = wallAt(r.index, k, i);
    const stone = stony(r.index, k, q.s), wide = band(r.index, k, q.s), run = h.o[RIM] - shore;
    const shade = r.index === 1 ? 1 - smooth(3, 6, Math.abs(q.s - 56)) : 0;
    const cols = far ? [0, 2, 5, 8] : [0, 2, 3, 4, 5, 6, 8];
    const out: G[] = cols.map((j, m) => {
      const [x, y0, z] = P(q, k, h.o[j], h.y[j]);
      const y = j > SHORE && under(x, z, 0.3) ? Math.min(y0, soffit(c, x, z) + 0.08) : y0, d = h.o[j] - shore, a = cols[Math.max(0, m - 1)], b = cols[Math.min(cols.length - 1, m + 1)];
      const dO = h.o[b] - h.o[a], dY = h.y[b] - h.y[a], l = Math.hypot(dO, dY) || 1;
      const N = j === 0 || j === RIM ? [0, 1, 0] : [(-dY / l) * q.st.nx * g, dO / l, (-dY / l) * q.st.nz * g];
      const patch = noise(x / 3.1, z / 3.1, 5), f = d / Math.max(0.5, Math.min(wide, run));
      let soil = j <= SHORE ? 1 : j === 3 ? 0.95 : j === 4 ? 0.55 + (patch - 0.5) * 0.6 : lerp(0.45, 0.15, clamp(f, 0, 1)) + (patch - 0.5) * 0.5;
      soil = lerp(soil, 0.2, smooth(12, 7, r.index === 1 ? Math.abs(q.s - 56) : 99) * (j > 3 ? 1 : 0));
      if (wall > 0.2 && j > SHORE) soil = 0.15;
      const grit = stone > 0.05 ? (j <= SHORE ? 0.9 : wall > 0.3 ? 0 : 1 - smooth(stone - 0.5, stone + 0.3, d)) * Math.min(1, stone * 1.5) : 0;
      const cover = j <= SHORE ? 1 : j === RIM ? (over[k][i] > 0.3 ? 0.8 : 0) : clamp(1.5 - f * 0.9, 0, 1) * (j === 6 ? 0.6 : 1);
      const light = j <= SHORE ? 0.62 + grit * 0.3 : lerp(0.68, 1, smooth(0, 0.5, y - q.level)) * (0.88 + 0.2 * patch) * (1 - shade * 0.15) + grit * 0.45;
      return { x, y, z, n: N, soil: clamp(soil, 0, 1), grit, cover: Math.max(cover, grit), light, u: q.s, v: 20 + (k ? h.o[j] : -h.o[j]) };
    });
    return out;
  };
  for (let i0 = 0; i0 + 1 < n; i0 += 10) {
    const i1 = Math.min(n - 1, i0 + 10), mid = S[(i0 + i1) >> 1].st;
    c.draw(mid.x, mid.z, (o) => {
      const far = o.lod > 0, step = far ? 4 : 1, idx: number[] = [];
      for (let i = i0; i < i1; i += step) idx.push(i);
      idx.push(i1);
      const g = o.world.g;
      for (const k of [0, 1]) {
        const R = idx.map((i) => rows(i, k, far));
        const made = new Map<number, number>();
        const V = (which: number, a: number, b: number, layer = 0) => {
          const key = ((a * 16 + b) * 4 + which) * 32 + layer;
          let id = made.get(key);
          if (id !== undefined) return id;
          const p = R[a][b];
          if (which < 2) id = vert(o.own(which ? FRINGE : COVER), p.x, p.y, p.z, p.n[0], p.n[1], p.n[2], p.u, p.v, MIX_SOIL, p.soil, p.grit, which ? p.cover : 1, p.light);
          else {
            const t = lawn(p.x, p.z);
            if (layer === L.grass) g.use(layer, p.cover > 0.5 && !blend ? 0xe8e0c0 : 0xffffff, t * (blend ? 1 : lerp(1, p.light * 0.95, p.cover)), 1);
            else g.use(layer, 0xffffff, layer === L.gravel ? 1.15 : p.light, 1);
            id = g.v(p.x, p.y, p.z, p.n[0], p.n[1], p.n[2], p.x, p.z);
          }
          made.set(key, id);
          return id;
        };
        for (let a = 0; a + 1 < R.length; a++) for (let b = 0; b + 1 < R[a].length; b++) {
          const Q = [R[a][b], R[a + 1][b], R[a + 1][b + 1], R[a][b + 1]];
          const N = [0, 1, 2].map((e) => Q.reduce((t, p) => t + p.n[e], 0) + (e === 1 ? 0.5 : 0));
          const put = (w: number, layer = 0) => {
            const m = w < 2 ? o.own(w ? FRINGE : COVER) : g, A = V(w, a, b, layer), B = V(w, a + 1, b, layer), C = V(w, a + 1, b + 1, layer), D = V(w, a, b + 1, layer);
            tri(m, A, B, C, N); tri(m, A, C, D, N);
          };
          const avg = (f: (p: G) => number) => Q.reduce((t, p) => t + f(p), 0) / 4;
          const lo = Math.min(...Q.map((p) => p.cover)), hi = Math.max(...Q.map((p) => p.cover));
          if (!blend) put(2, avg((p) => p.grit) > 0.5 ? L.gravel : avg((p) => p.soil) > 0.7 ? L.dirt : L.grass);
          else if (far) { if (avg((p) => p.cover) > 0.45) put(0); else put(2, L.grass); }
          else if (lo > 0.97) put(0);
          else { put(2, L.grass); if (hi > 0.35) put(1); }
        }
        for (let a = 0; a + 1 < R.length; a++) {
          const lip = (i: number, e: number) => {
            const q = S[i], h = q.halves[k], w = Math.max(0.4, over[k][i]), d = e === 0 ? 0 : e === 1 ? w : w + 0.35;
            const p = P(q, k, h.o[RIM] + d, h.y[RIM]);
            if (!e && under(p[0], p[2], 0.3)) p[1] = Math.min(p[1], soffit(c, p[0], p[2]) + 0.08);
            if (e) p[1] = c.grade(p[0], p[2]) + (e === 1 && over[k][i] > 0.3 ? 0.03 : -0.04);
            return p;
          };
          const i = idx[a], j = idx[a + 1];
          for (const e of !far && (over[k][i] > 0.3 || over[k][j] > 0.3) ? [0, 1] : [0]) {
            const Q = [lip(i, e), lip(j, e), lip(j, e + 1), lip(i, e + 1)];
            g.use(L.grass, 0xffffff, lawn(Q[0][0], Q[0][2]), 1);
            quad(g, Q, UP, Q.map((p) => [p[0], p[2]]));
            if (blend && !far && !e && (over[k][i] > 0.3 || over[k][j] > 0.3)) {
              const m = o.own(FRINGE), src = [R[a][R[a].length - 1], R[a + 1][R[a].length - 1]];
              const id = Q.map((p, t) => { const s = src[t === 0 || t === 3 ? 0 : 1]; return vert(m, p[0], p[1], p[2], 0, 1, 0, s.u, s.v + (t > 1 ? -Math.max(0.4, over[k][t === 2 ? j : i]) : 0), MIX_SOIL, s.soil, 0, t > 1 ? 0 : s.cover, s.light); });
              tri(m, id[0], id[1], id[2], UP); tri(m, id[0], id[2], id[3], UP);
            }
          }
        }
      }
    });
  }
}


function face(k: Kit, q: V3[], n: number[], shade: number[] | number = 1, f: Finish = CONCRETE) {
  paint(k, f);
  const flat = Math.abs(n[1]) > 0.7, l = Math.hypot(n[0], n[2]) || 1, base = f.k ?? 1;
  const uv = q.map((p) => (flat ? [p[0], p[2]] : [(p[0] * n[2] - p[2] * n[0]) / l, p[1]]));
  quad(k, q, n, uv, undefined, (i) => k.shade(f.tint ?? 0xffffff, base * (typeof shade === 'number' ? shade : shade[i])));
}
const damp = (y: number, level: number) => 0.85 + 0.15 * clamp((y - level) / 0.8, 0, 1);

interface Post { p: XZ; out: XZ; top: number; foot: number }
function retain(k: Kit, line: Post[], level: number, thick = 0.3, cap = true) {
  const at = (s: Post, d: number, y: number): V3 => [s.p[0] + s.out[0] * d, y, s.p[1] + s.out[1] * d], from = k.n;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1], n = [-(a.out[0] + b.out[0]), 0, -(a.out[1] + b.out[1])];
    const lo = (s: Post) => Math.min(s.top - 0.02, Math.max(s.foot, level + 0.35));
    face(k, [at(a, 0, a.foot), at(b, 0, b.foot), at(b, 0, lo(b)), at(a, 0, lo(a))], n, [0.8, 0.8, damp(lo(b), level), damp(lo(a), level)]);
    face(k, [at(a, 0, lo(a)), at(b, 0, lo(b)), at(b, 0, b.top), at(a, 0, a.top)], n, [damp(lo(a), level), damp(lo(b), level), damp(b.top, level), damp(a.top, level)]);
    face(k, [at(a, 0, a.top), at(b, 0, b.top), at(b, thick, b.top), at(a, thick, a.top)], UP, 1.08);
    face(k, [at(a, thick, a.top), at(b, thick, b.top), at(b, thick, b.top - 0.5), at(a, thick, a.top - 0.5)], [-n[0], 0, -n[2]], 0.85);
  }
  if (cap) for (const [i, j] of [[0, 1], [line.length - 1, line.length - 2]]) {
    const s = line[i], t = line[j];
    face(k, [at(s, 0, s.foot), at(s, thick, s.foot), at(s, thick, s.top), at(s, 0, s.top)], [s.p[0] - t.p[0], 0, s.p[1] - t.p[1]], 0.85);
  }
  creekWeather(k, from, { water: level, age: 0.7, damp: 0.4, flood: 0.6 }, 'concrete');
}

function soffit(c: Creek, x: number, z: number) {
  for (const b of c.bridges) {
    const A = b.at(0), Z = b.at(b.len), ux = (Z[0] - A[0]) / b.len, uz = (Z[2] - A[2]) / b.len, t = (x - A[0]) * ux + (z - A[2]) * uz;
    if (t > -0.3 && t < b.len + 0.3 && Math.abs((z - A[2]) * ux - (x - A[0]) * uz) < b.half[0] + 0.5) return b.deck(clamp(t, 0, b.len)) - 0.15;
  }
  return Infinity;
}

const outOf = (q: Section, k: number): XZ => (k ? [q.st.nx, q.st.nz] : [-q.st.nx, -q.st.nz]);

function culvert(c: Creek, r: Run, end: 0 | 1) {
  r.ownEnd(end);
  const M = MOUTHS[r.index][end], S = (e: number) => r.section(end ? r.len - e : e);
  const F = S(M.face), E = S(0), level = F.level, dir = end ? -1 : 1;
  const into: V3 = [F.st.nz * dir, 0, -F.st.nx * dir];
  const at = (o: number, y: number, fwd = 0): V3 => [F.st.x + F.st.nx * o + into[0] * fwd, y, F.st.z + F.st.nz * o + into[2] * fwd];
  const crest = (q: Section, k: number) => q.halves[k].y[RIM];
  const top = Math.max(crest(F, 0), crest(F, 1), crest(E, 0), crest(E, 1)) + 0.04;
  const w0 = -(F.halves[0].o[SHORE] - 0.04), w1 = F.halves[1].o[SHORE] - 0.04, roof = top - 0.26, foot = level - 0.45, J = 0.3, T = 0.36;
  const l0 = w0 - J, r1 = w1 + J;

  const es = [0, ...r.secs.map((q) => (end ? r.len - q.s : q.s)).filter((e) => e > 0.2 && e < M.face - 0.2).sort((a, b) => a - b), M.face];
  const B = es.map((e) => S(e));
  const side = (q: Section, k: number, y: number, extra = -0.04) => P(q, k, q.halves[k].o[SHORE] + extra, y);

  const wings = [0, 1].map((k) => {
    const tip = heldOf(M) + M.wing[k], n = 4, line: Post[] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, q = S(lerp(M.face, tip, t)), h = q.halves[k], o = h.o[SHORE] - 0.04;
      const behind = Math.max(heightOn(h, o + 0.35), h.y[3]);
      const p = across(q.st, k ? o : -o);
      let y = i === 0 ? top : i === n ? Math.min(h.y[3], level + 0.3) - 0.1 : Math.max(behind, lerp(top, level + 0.3, t));
      if (i) y = Math.min(y, soffit(c, p[0], p[1]));
      line.push({ p, out: outOf(q, k), top: y, foot });
    }
    let fall = (line[0].top - line[n].top) / n;
    for (let i = 1; i < n; i++) fall = Math.min(fall, Math.max(0, (line[0].top - line[i].top) / i));
    for (let i = 1; i < n; i++) line[i].top = Math.min(line[0].top - fall * i, soffit(c, line[i].p[0], line[i].p[1]));
    return line;
  });

  const lid = B.map((q) => [0, 1].map((k) => side(q, k, 0, Math.max(0.3, q.halves[k].o[RIM] - q.halves[k].o[SHORE] + 0.3))));
  for (const row of lid) for (const p of row) p[1] = Math.max(c.grade(p[0], p[2]) + 0.015, Math.min(top - 0.05, c.grade(p[0], p[2]) + 0.05));
  lid.unshift(lid[0].map((p): V3 => { const x = p[0] - E.st.nz * dir * 0.5, z = p[2] + E.st.nx * dir * 0.5; return [x, c.grade(x, z) - 0.04, z]; }));
  const pos: number[] = [], idx: number[] = [];
  lid.forEach((row, i) => { pos.push(...row[0], ...row[1]); if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i + 1, 2 * i - 2, 2 * i + 1, 2 * i); });
  c.mesh(pos, idx);
  c.wall([at(l0, foot, -0.2), at(r1, foot, -0.2)], top - foot, 0.4);

  c.draw(F.st.x, F.st.z, (o) => {
    const k = o.mid, f = o.flat;
    const front = (a: number, b: number, y0: number, y1: number, fwd = 0) => face(k, [at(a, y0, fwd), at(b, y0, fwd), at(b, y1, fwd), at(a, y1, fwd)], into, [damp(y0, level), damp(y0, level), damp(y1, level), damp(y1, level)]);
    const dark: Finish = { layer: 'matte', tint: 0x0c0d0c, k: 0.5, wear: 0 };
    if (o.lod) {
      front(l0, r1, foot, top);
      face(f, [at(w0, foot, 0.04), at(w1, foot, 0.04), at(w1, roof, 0.04), at(w0, roof, 0.04)], into, 1, dark);
      return;
    }
    front(l0, w0, foot, top); front(w1, r1, foot, top); front(w0, w1, roof, top);
    paint(k, CONCRETE, 1.1).strut(at(l0 - 0.02, top - 0.04, -T / 2 + 0.02), at(r1 + 0.02, top - 0.04, -T / 2 + 0.02), T + 0.06, 0.1);
    for (const [d, s] of [[l0, -1], [r1, 1]]) face(k, [at(d, top - 0.6), at(d, top - 0.6, -T), at(d, top, -T), at(d, top)], [F.st.nx * s, 0, F.st.nz * s], 0.9);
    const cuts = [0, 0.15, 0.35, 0.6, 1].map((t) => t * M.face), sh = (e: number) => lerp(0.1, 1.0, (e / M.face) ** 1.1);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = S(cuts[i]), b = S(cuts[i + 1]), sa = sh(cuts[i]), sb = sh(cuts[i + 1]);
      for (const s of [0, 1]) { const [ox, oz] = outOf(a, s); face(f, [side(a, s, foot), side(b, s, foot), side(b, s, roof), side(a, s, roof)], [-ox, 0, -oz], [sa * 0.8, sb * 0.8, sb, sa]); }
      face(f, [side(a, 0, roof), side(b, 0, roof), side(b, 1, roof), side(a, 1, roof)], [0, -1, 0], [sa * 0.7, sb * 0.7, sb * 0.7, sa * 0.7]);
    }
    const back = S(0.08);
    face(f, [side(back, 0, foot, 0.3), side(back, 1, foot, 0.3), side(back, 1, roof + 0.05, 0.3), side(back, 0, roof + 0.05, 0.3)], [E.st.nz * dir, 0, -E.st.nx * dir], 1, dark);
    const g = o.world.g;
    g.use(L.grass, 0xffffff, lawn(F.st.x, F.st.z), 1);
    for (let i = 0; i + 1 < lid.length; i++) { const Q = [lid[i][0], lid[i][1], lid[i + 1][1], lid[i + 1][0]]; quad(g, Q, UP, Q.map((p) => [p[0], p[2]])); }
    for (const w of wings) retain(k, w, level, 0.28);
  });
}

function alleyWalls(c: Creek, r: Run, b: Bridge) {
  const lines: Post[][] = [];
  for (const k of [0, 1]) {
    const C = CUTS[1][k], on = C.map((q, i) => (ALLEY[i] && q.wall > 0.2 ? i : -1)).filter((i) => i >= 0);
    const s0 = r.secs[on[0]].s - 1.0, s1 = r.secs[on[on.length - 1]].s + 0.8, n = Math.round((s1 - s0) / 1.1), line: Post[] = [];
    for (let i = 0; i <= n; i++) {
      const s = lerp(s0, s1, i / n), q = r.section(s), h = q.halves[k], o = h.o[SHORE] - 0.05, p = across(q.st, k ? o : -o);
      const held = Math.max(h.y[3], heightOn(h, o + 0.4)) + 0.06, end = smooth(0, 2.2, Math.min(s - s0, s1 - s));
      const y = Math.min(lerp(q.level - 0.1, held, end), soffit(c, p[0], p[1]));
      line.push({ p, out: outOf(q, k), top: y, foot: q.level - 0.45 });
    }
    lines.push(line);
  }
  const [x, , z] = b.at(b.len / 2);
  c.draw(x, z, (o) => { if (!o.lod) for (const l of lines) retain(o.mid, l, r.water(56), 0.3); });
}

function clearDeck(c: Creek, b: Bridge) {
  for (let t = 0; t <= b.len; t += 1.5) { const p = b.at(t); c.removeTrees(p[0], p[2], b.half[0] + 2.5); }
  const a = -b.half[0] - 0.3, e = b.half[1] + 0.3;
  c.clearGrass([b.at(-0.3, a), b.at(b.len + 0.3, a), b.at(b.len + 0.3, e), b.at(-0.3, e)].map((p): XZ => [p[0], p[2]]));
}

function slab(k: Kit, b: Bridge, l: number, r: number, depth: number, lift: number) {
  const t0 = 0, t1 = b.len;
  const A = b.at(0), Z = b.at(b.len), ax = [(Z[0] - A[0]) / b.len, 0, (Z[2] - A[2]) / b.len], rt = [-ax[2], 0, ax[0]];
  const f: Finish = { layer: 'concrete', tint: 0xf4ece0, k: 0.95, wear: 0.5 };
  const T = (t: number, o: number, h = lift) => b.at(t, o, h);
  face(k, [T(t0, l), T(t1, l), T(t1, r), T(t0, r)], UP, 1, f);
  face(k, [T(t0, l, -depth), T(t1, l, -depth), T(t1, r, -depth), T(t0, r, -depth)], [0, -1, 0], 0.6, f);
  for (const [o, s] of [[l, -1], [r, 1]]) face(k, [T(t0, o, -depth), T(t1, o, -depth), T(t1, o), T(t0, o)], [rt[0] * s, 0, rt[2] * s], [0.8, 0.8, 0.95, 0.95], f);
  for (const [t, s] of [[t0, -1], [t1, 1]]) face(k, [T(t, l, -depth), T(t, r, -depth), T(t, r), T(t, l)], [ax[0] * s, 0, ax[2] * s], 0.85, f);
}

function member(k: Kit, a: V3, b: V3, s: number) {
  const h = s / 2;
  k.sweep([[-h, -h], [h, -h], [h, h], [-h, h]], [a, b]);
}

function alleyBridge(c: Creek, b: Bridge) {
  const [x, , z] = b.at(b.len / 2), depth = 0.26, l = -b.half[0] - 0.25, r = b.half[1] + 0.25;
  b.claim();
  clearDeck(c, b);
  let lift = 0.005;
  for (let t = 0; t <= b.len; t += 0.5) for (let o = l; o <= r; o += 0.5) { const p = b.at(t, o); lift = Math.max(lift, c.ground(p[0], p[2]) - p[1] + 0.02); }
  lift = Math.min(lift, 0.06);
  c.draw(x, z, (o) => {
    slab(o.big, b, l, r, depth, lift);
    if (!o.lod) {
      for (const [t0, t1] of [[0, 0.5], [b.len - 0.5, b.len]]) {
        const p = b.at((t0 + t1) / 2), low = Math.min(p[1] - 0.6, c.ground(p[0], p[2]) - 0.4), h = p[1] - 0.1 - low;
        paint(o.mid, CONCRETE, 0.85).strut(b.at(t0, 0, -0.1 - h / 2), b.at(t1, 0, -0.1 - h / 2), r - l - 0.02, h);
      }
    }
    for (const s of [0, 1]) {
      const off = (s ? 1 : -1) * (b.half[s] + 0.12), k = paint(o.mid, DARK), n = 3;
      member(k, b.at(0.15, off, 0.9), b.at(b.len - 0.15, off, 0.9), 0.06);
      if (!o.lod) member(k, b.at(0.15, off, 0.5), b.at(b.len - 0.15, off, 0.5), 0.045);
      for (let i = 0; i <= n; i++) { if (o.lod && i % n) continue; const t = lerp(0.18, b.len - 0.18, i / n); member(k, b.at(t, off, -0.05), b.at(t, off, 0.93), 0.07); }
    }
  });
}

function trussBridge(c: Creek, b: Bridge) {
  const [x, , z] = b.at(b.len / 2);
  clearDeck(c, b);
  const lines = bridges.placeBridge(c, b, { preset: 'xtruss' });
  c.draw(x, z, (o) => {
    const k = paint(o.mid, TRUSS);
    for (const { path } of lines) {
      const A = path[0] as V3, Z = path[path.length - 1] as V3, n = Math.max(2, Math.round(Math.hypot(Z[0] - A[0], Z[2] - A[2]) / 1.3));
      const T = (i: number, h: number) => up(mix(A, Z, i / n), h);
      member(k, T(0, 1.06), T(n, 1.06), 0.09);
      member(k, T(0, 0.02), T(n, 0.02), 0.09);
      for (let i = 0; i <= n; i++) if (!o.lod || i % n === 0) member(k, T(i, -0.2), T(i, 1.06), i % n ? 0.06 : 0.09);
      if (o.lod) continue;
      for (let i = 0; i < n; i++) {
        member(k, T(i, 0.02), T(i + 1, 1.06), 0.05);
        if (o.near) member(paint(o.fine(x, z), TRUSS), T(i, 1.06), T(i + 1, 0.02), 0.05);
      }
    }
  });
}


function decks(c: Creek) {
  const list = c.bridges.map((b) => { const A = b.at(0), Z = b.at(b.len); return { A, ux: (Z[0] - A[0]) / b.len, uz: (Z[2] - A[2]) / b.len, len: b.len, w: b.half[0] }; });
  return (x: number, z: number, pad: number) => list.some((d) => { const px = x - d.A[0], pz = z - d.A[2], t = px * d.ux + pz * d.uz; return t > -pad && t < d.len + pad && Math.abs(pz * d.ux - px * d.uz) < d.w + pad; });
}

const wallNear = (r: Run, k: number, s: number) => CUTS[r.index][k][clamp(Math.round((s / r.len) * (r.secs.length - 1)), 0, r.secs.length - 1)].wall;

function riprap(c: Creek, r: Run) {
  const style = banks.styleFor(c, { pale: { layer: 'rockface', tint: 0xfff0d8, k: 1.55, wear: 0.3 } }), under = decks(c);
  STONY.forEach(([i, side, s0, s1, reach], id) => {
    if (i !== r.index) return;
    const R = c.rng(`rip${id}`), list: [V3, number[], number, number][] = [], size = reach > 1.8 ? 0.38 : 0.32, pitch = size * 1.6;
    for (const k of [0, 1]) {
      if (side >= 0 && side !== k) continue;
      for (let s = s0; s < Math.min(s1, r.len); s += pitch) for (let d = -0.6; d < reach + 0.3; d += pitch) {
        const ss = s + R() * pitch, dd = d + (R() - 0.5) * pitch * 0.8, rad = size * (0.6 + R() * 0.75), seed = Math.floor(R() * 1e6), keep = R();
        const here = stony(i, k, ss), q = r.section(ss), h = q.halves[k];
        const e = ss < r.len / 2 ? 0 : 1, M = MOUTHS[i][e], fromEnd = e ? r.len - ss : ss;
        if (fromEnd < M.face + 0.3 || dd > here || keep > 0.35 + here) continue;
        if (dd > h.o[RIM] - h.o[SHORE] - 0.3 || (wallNear(r, k, ss) > 0.3 && dd > -0.15)) continue;
        const o = Math.max(0.25, h.o[SHORE] + dd), p = P(q, k, o);
        if (under(p[0], p[2], 0.1) && dd > 0.3) continue;
        const sl = (heightOn(h, o + 0.3) - heightOn(h, o - 0.3)) / 0.6, [ox, oz] = outOf(q, k), l = Math.hypot(sl, 1);
        list.push([p, [(-ox * sl) / l, 1 / l, (-oz * sl) / l], rad * (0.6 + 0.4 * Math.min(1, here / reach)), seed]);
      }
    }
    if (!list.length) return;
    const m = r.centre((s0 + Math.min(s1, r.len)) / 2), level = r.water((s0 + Math.min(s1, r.len)) / 2);
    c.draw(m.x, m.z, (o) => {
      if (o.lod) return;
      list.forEach(([p, n, rad, seed], j) => {
        const a = ((seed % 97) / 97 - 0.5) * 0.6, b = ((seed % 89) / 89 - 0.5) * 0.6;
        const opt = { size: rad * 2.1, shape: seed % 5 < 2 ? 'slab' as const : 'block' as const, up: [n[0] + a, n[1], n[2] + b], bury: 0.45, water: level, style, seed };
        if (j % 14 === 0) banks.stone(o.flat, p[0], p[1], p[2], { ...opt, detail: 0 });
        else if (o.near) banks.stone(o.fine(p[0], p[2]), p[0], p[1], p[2], { ...opt, detail: rad > size * 1.05 ? 1 : 0 });
      });
    });
  });
}

const GREENS = [0x4e6e2a, 0x58782e, 0x46662a, 0x62782f];

function growth(c: Creek, r: Run, wild: boolean) {
  const under = decks(c), list: Plant[] = [], dens = clamp(c.scale, 0.5, 1.1);
  const spot = (k: number, s: number, d: number) => {
    const q = r.section(s), h = q.halves[k], run = h.o[RIM] - h.o[SHORE], p = P(q, k, h.o[SHORE] + d);
    if (d > run) p[1] = c.grade(p[0], p[2]);
    return { q, h, run, p };
  };
  const open = (k: number, s: number, d: number, p: V3, pad: number) =>
    d > stony(r.index, k, s) - 0.1 && wallNear(r, k, s) < 0.5 && !under(p[0], p[2], pad) && c.wayGap(p[0], p[2], 3) > pad && !(r.index === 1 && Math.abs(s - 56) < 2.5);
  const reachOf = (k: number, s: number, run: number) => Math.min(band(r.index, k, s), run - 0.5 + beyond(c, r, k, s));

  for (const k of [0, 1]) {
    const R = c.rng(`weeds${r.index}${k}`), pitch = (wild ? 1.45 : 1.15) / Math.sqrt(dens);
    for (let s = 3; s < r.len - 3; s += pitch) {
      const run = (() => { const h = r.section(s).halves[k]; return h.o[RIM] - h.o[SHORE]; })(), W = reachOf(k, s, run);
      for (let d = 0.6; d < W; d += pitch * 0.9) {
        const ss = s + R() * pitch, dd = d + R() * pitch * 0.8, v = R(), w = R(), { p } = spot(k, ss, dd);
        const clump = noise(p[0] / 5, p[2] / 5, 31);
        if (dd > W + 0.2 || (wild && v > 0.25 + clump) || !open(k, ss, dd, p, 1.1)) continue;
        const f = dd / W, size = (0.95 + w * 0.45) * (1 - f * 0.3);
        if (c.quality === 'low') { if (v < 0.4) c.plant('grasses', p[0], p[2], { y: p[1] - 0.1, w: 1.2, h: 0.8, tone: 1 }); continue; }
        const kind: Copy['kind'] = clump > 0.62 && f > 0.3 && f < 0.8 && w > 0.4 ? 'viburnum' : 'drift_salvia';
        if (kind === 'viburnum') list.push({ kind, x: p[0], y: p[1] - 0.2, z: p[2], sx: 0.8 * size, sz: 0.8 * size, sy: 0.75 * size });
        else list.push({ kind, x: p[0], y: p[1] - 0.16 * size, z: p[2], sx: size * 1.15, sz: size * 1.15, sy: size * (0.7 + clump * 0.5), color: GREENS[Math.floor(v * 97) % 4] });
      }
    }
  }
  c.copies(list);
  if (!wild) return;
  c.along((o, s0, s1) => {
    if (o.lod) return;
    const out = o.own(SCRUB), R = rng(Math.round(s0 * 10) + r.index * 7919), per = 4.6 * dens;
    for (const k of [0, 1]) {
      const h0 = r.section((s0 + s1) / 2).halves[k], W0 = reachOf(k, (s0 + s1) / 2, h0.o[RIM] - h0.o[SHORE]) + 0.6;
      const n = Math.round((s1 - s0) * (W0 + 0.3) * per);
      for (let i = 0; i < n; i++) {
        const s = lerp(s0, s1, R()), d = lerp(-0.1, W0, R()), a = R(), b = R(), e = R();
        const { q, run, p } = spot(k, s, d), W = reachOf(k, s, run) * (0.8 + 0.4 * noise(s / 3, k, 8));
        const bare = r.index === 1 && Math.abs(s - 56) < 10 ? 0.25 : (noise(s / 5, k * 3 + r.index, 12) - 0.35) * 1.3;
        if (d < bare) continue;
        const f = d / W;
        if (f > 1 || (f > 0.75 && a < (f - 0.75) * 3) || !open(k, s, d, p, 0.6)) continue;
        const clump = noise(p[0] / 3.5, p[2] / 3.5, 17), H = (0.38 + 0.6 * clump * clump * 1.4 + 0.3 * b * b) * lerp(1.05, 0.55, smooth(0.4, 1, f));
        const [ox, oz] = outOf(q, k), lean = d < 0.5 ? 0.22 : 0.1;
        const leafy = noise(p[0] / 4.5, p[2] / 4.5, 44), light = 0.8 + 0.4 * ((b * 7.3) % 1);
        if (e < 0.15 + 0.6 * smooth(0.4, 0.7, leafy) && d > 0.2) tuft(out, p[0], p[1] - 0.22, p[2], Tuft.Bramble, e * 40, H * 1.05, 1.3, light, -ox * lean, -oz * lean);
        else tuft(out, p[0], p[1] - 0.1, p[2], e > 0.85 ? Tuft.Seeded : Tuft.Grass, e * 6.28 + b, H * 1.1, 1.5 + a * 0.7, light, -ox * lean, -oz * lean);
      }
    }
  }, { run: r, s0: 2, s1: r.len - 2, piece: 20 });
}


const PATH: [number, number, number, number][] = [
  [-932.8, -1381.0, 1.9, 1.9], [-932.8, -1379.6, 1.25, 1.25], [-932.2, -1377.6, 1.2, 1.25], [-931.5, -1375.4, 1.2, 2.9], [-930.9, -1373.2, 1.2, 3.2],
  [-930.5, -1371.2, 1.3, 1.6], [-930.6, -1369.4, 3.4, 1.4], [-931.0, -1366.4, 4.9, 1.5], [-931.4, -1363.8, 4.3, 1.4], [-931.9, -1361.6, 1.6, 1.25],
  [-932.7, -1358.5, 1.25, 1.25], [-933.0, -1355.0, 1.25, 1.25], [-932.6, -1351.0, 1.3, 1.3], [-932.8, -1347.5, 1.5, 1.4], [-934.2, -1343.0, 1.6, 1.5],
  [-936.5, -1339.0, 1.8, 1.6], [-939.6, -1335.6, 2.0, 1.9], [-939.8, -1332.0, 1.6, 1.6], [-938.3, -1328.6, 1.6, 1.6], [-935.2, -1325.8, 1.7, 1.7],
  [-931.0, -1323.8, 1.7, 1.7], [-926.5, -1322.2, 1.7, 1.7], [-923.0, -1320.2, 1.7, 1.7], [-920.6, -1317.8, 1.7, 1.7], [-919.6, -1316.2, 1.9, 1.9], [-919.3, -1315.2, 2.3, 2.3],
];
const PLAZA = { x: -939.4, z: -1341.0, r: 6.4 };

interface Rib { x: number; z: number; nx: number; nz: number; w: number; e: number; s: number }
function ribs(step: number): Rib[] {
  const out: Rib[] = [], n = PATH.length;
  const cr = (i: number, t: number, j: number) => {
    const g = (m: number) => PATH[clamp(m, 0, n - 1)][j], a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2);
    return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  };
  let s = 0;
  for (let i = 0; i + 1 < n; i++) {
    const m = Math.max(1, Math.round(Math.hypot(PATH[i + 1][0] - PATH[i][0], PATH[i + 1][1] - PATH[i][1]) / step));
    for (let j = 0; j < m || (i === n - 2 && j === m); j++) {
      const t = j / m, x = cr(i, t, 0), z = cr(i, t, 1), p = out[out.length - 1];
      if (p) s += Math.hypot(x - p.x, z - p.z);
      out.push({ x, z, nx: 0, nz: 0, w: cr(i, t, 2), e: cr(i, t, 3), s });
    }
  }
  out.forEach((p, i) => { const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z); p.nx = (b.z - a.z) / l; p.nz = -(b.x - a.x) / l; });
  return out;
}
const edge = (p: Rib, o: number): XZ => [p.x + p.nx * o, p.z + p.nz * o];

const BLUE: Finish = { layer: 'matte', tint: 0x3f6fa8, wear: 0.1 };

function chimes(c: Creek, x: number, z: number, yaw: number, kind: number, panel: Finish = ORANGE) {
  const y = c.grade(x, z) + 0.03, cs = Math.cos(yaw), sn = Math.sin(yaw);
  const at = (u: number, h: number, v = 0): V3 => [x + cs * u + sn * v, y + h, z - sn * u + cs * v];
  const N = [sn, 0, cs];
  const foot = (k: Kit, p: V3) => k.cyl(p[0], y - 0.02, p[2], 0.13, 0.1, 0.06, 8);
  if (kind === 2) {
    c.post(x, y, z, 0.2, 1.1);
    c.draw(x, z, (o) => {
      if (o.lod) return;
      const k = paint(o.mid, ORANGE);
      k.tube(at(0, 0), at(0, 0.98), 0.05, 8);
      foot(k, at(0, 0));
      const axis = (t: number) => at(0, 0.98 + t * 0.85, t * 0.52);
      k.tube(axis(-0.02), axis(0.1), 0.07, 10, 0.27);
      k.tube(axis(0.1), axis(0.16), 0.27, 10, 0.25);
      const rim = (i: number) => { const a = (i / 10) * 6.2832, p = axis(0.16), u = Math.cos(a) * 0.25, w = Math.sin(a) * 0.25; return at(u, p[1] - y - w * 0.52, 0.16 * 0.52 + w * 0.85); };
      paint(k, CHROME).poly(Array.from({ length: 10 }, (_, i) => rim(i)).reverse(), [sn * 0.52, 0.85, cs * 0.52]);
    });
    return;
  }
  const W = kind ? 0.6 : 0.85, H = kind ? 1.85 : 1.25;
  c.wall([at(-W, 0), at(W, 0)], H, 0.25, 'railing');
  c.draw(x, z, (o) => {
    if (o.lod) return;
    const k = paint(o.mid, ORANGE);
    if (kind) {
      const arch = Array.from({ length: 11 }, (_, i) => { const a = (i / 10) * Math.PI; return at(-Math.cos(a) * W, Math.sin(a) * H, Math.sin(a) * 0.4); });
      k.pipe(arch, 0.055, 5);
      foot(k, arch[0]); foot(k, arch[10]);
      if (o.near) for (let i = 2; i < 9; i++) { const p = arch[i]; paint(o.fine(x, z), CHROME).tube(up(p, -0.04), up(p, -0.5 - 0.07 * i), 0.028, 6); }
      return;
    }
    const mid = H - 0.25, hh = 0.25, half = W - hh;
    const ring = (r: number, v: number) => Array.from({ length: 12 }, (_, i) => {
      const s = i < 6 ? 1 : -1, a = ((i % 6) / 5 - 0.5) * Math.PI + (s < 0 ? Math.PI : 0);
      return at(s * half + Math.cos(a) * r, mid + Math.sin(a) * r, v);
    });
    for (const s of [-1, 1]) {
      const leg = [at(s * (W - 0.12), 0), at(s * (W - 0.12), mid - 0.45), at(s * (W - 0.16), mid - 0.3), at(s * (W - 0.28), mid - 0.2)];
      k.pipe(leg, 0.055, 5);
      foot(k, leg[0]);
    }
    const A = ring(hh, 0.04), B = ring(hh, -0.04);
    paint(k, panel);
    k.poly(A, N); k.poly([...B].reverse(), [-sn, 0, -cs]);
    for (let i = 0; i < 12; i++) { const j = (i + 1) % 12, m = mix(A[i], A[j], 0.5); k.faceTo(A[i], A[j], B[j], B[i], m[0] - x, m[1] - y - mid, m[2] - z); }
    for (const s of [-1, 1]) {
      const n = [sn * s, 0, cs * s], slot = ring(0.15, s * 0.046);
      paint(k, DARK).poly(s > 0 ? slot : slot.reverse(), n);
      if (!o.near) continue;
      const f = paint(o.fine(x, z), CHROME);
      for (let i = 0; i < 13; i++) {
        const u = lerp(-half - 0.04, half + 0.04, i / 12), t = lerp(0.13, 0.08, i / 12), v = s * 0.06;
        const q = [at(u - 0.04, mid - t, v), at(u + 0.04, mid - t, v), at(u + 0.04, mid + t, v), at(u - 0.04, mid + t, v)];
        f.faceTo(q[0], q[1], q[2], q[3], n[0], 0, n[2]);
      }
    }
  });
}

function park(c: Creek) {
  const R = ribs(1.5), lift = 0.03, brick = 0.22;
  const ring = (pad: number): XZ[] => [...R.map((p) => edge(p, p.e + pad)), ...R.map((p) => edge(p, -p.w - pad)).reverse()];
  const disc = (r: number, n = 32): XZ[] => Array.from({ length: n }, (_, i) => [PLAZA.x + Math.cos((i / n) * 6.2832) * r, PLAZA.z + Math.sin((i / n) * 6.2832) * r]);
  c.clearGrass(ring(0.1)); c.clearGrass(disc(PLAZA.r + 0.1));
  const near = (x: number, z: number, pad: number) => Math.hypot(x - PLAZA.x, z - PLAZA.z) < PLAZA.r + pad || R.some((p) => { const o = (x - p.x) * p.nx + (z - p.z) * p.nz, t = (x - p.x) * -p.nz + (z - p.z) * p.nx; return Math.abs(t) < 1 + pad && o < p.e + pad && o > -p.w - pad; });
  c.trees((t) => {
    if (!near(t.x, t.z, 1.2)) return;
    for (let d = 4; d < 16; d += 2) for (const [ax, az] of [[-1, 0], [-0.7, 0.7], [-0.7, -0.7], [0, 1]]) {
      const x = t.x + ax * d, z = t.z + az * d;
      if (!near(x, z, 3) && c.wayGap(x, z, 6) > 3 && c.nearest(x, z).locate(x, z).d > 9) { t.move(x, z); return; }
    }
    t.remove();
  }, 40);

  const drape = (g: Mesh, pts: XZ[], uv: number[][], h: number) => g.drape(pts.map((p, i) => [p[0], p[1], uv[i][0], uv[i][1], h]));
  c.draw(-932, -1348, (o) => {
    const g = o.world.g, Q = o.lod ? ribs(5) : R;
    for (let i = 0; i + 1 < Q.length; i++) {
      const a = Q[i], b = Q[i + 1];
      const strip = (a0: number, a1: number, b0: number, b1: number, h: number) => drape(g, [edge(a, a0), edge(b, b0), edge(b, b1), edge(a, a1)], [[a0, a.s], [b0, b.s], [b1, b.s], [a1, a.s]], h);
      g.use(L.sidewalk, 0xffffff, 1.08, 3);
      if (o.lod) { strip(-a.w, a.e, -b.w, b.e, lift + 0.03); continue; }
      strip(-a.w + brick, a.e - brick, -b.w + brick, b.e - brick, lift);
      for (const s of [-1, 1]) {
        const ea = s > 0 ? a.e : -a.w, eb = s > 0 ? b.e : -b.w;
        g.use(L.pavers, 0xffffff, 1.1, 3);
        drape(g, [edge(a, ea - s * brick), edge(b, eb - s * brick), edge(b, eb), edge(a, ea)], [[0, a.s * 1.5], [0, b.s * 1.5], [brick * 1.5, b.s * 1.5], [brick * 1.5, a.s * 1.5]], lift);
      }
    }
    const n = o.lod ? 12 : 28, C: XZ = [PLAZA.x, PLAZA.z], O = disc(PLAZA.r, n), I = disc(PLAZA.r - 1.3, n), h = lift + 0.012;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      g.use(L.concrete, 0xf0e6d2, 1.0, 3);
      drape(g, [C, I[i], I[j]], [C, I[i], I[j]], h);
      g.use(L.concrete, 0xffffff, 1.12, 3);
      drape(g, [I[i], O[i], O[j], I[j]], [I[i], O[i], O[j], I[j]], h);
    }
  });

  chimes(c, -929.6, -1374.6, 1.75, 2);
  chimes(c, -929.0, -1372.9, 1.75, 2);
  chimes(c, -933.2, -1369.3, 0.5, 0);
  chimes(c, -934.6, -1367.0, 1.3, 1);
  chimes(c, -934.2, -1363.6, -0.8, 0, BLUE);

  const young: [number, number, Species, number][] = [[-922.6, -1370.5, 'redbud', 4.5], [-923.2, -1357, 'oak', 5.5], [-937.2, -1364.8, 'locust', 5], [-926.5, -1340, 'elm', 5.5], [-926, -1327.5, 'ginkgo', 5], [-943.5, -1329, 'redbud', 4.5]];
  young.forEach(([x, z, species, height], i) => {
    c.tree(x, z, { species, height });
    const D: XZ[] = Array.from({ length: 12 }, (_, j) => { const a = (j / 12) * 6.2832, r = 0.95 + hash2(i, j, 3) * 0.12; return [x + Math.cos(a) * r, z + Math.sin(a) * r]; });
    c.clearGrass(D);
    c.draw(x, z, (o) => {
      if (o.lod) return;
      const g = o.world.g.use(L.mulch, 0xffffff, 0.9, 2);
      drape(g, D, D, 0.025);
    });
  });
}

export const segment: Segment = {
  active: true,
  mode: 'lowered',
  water: { depth: 0.25, speed: 0.15 },
  banks: [{ mode: 'lowered', profile }],
  build(c) {
    if (c.mode !== 'lowered') return;
    const [north, south] = c.runs, wild = banks.styleFor(c).ground === 'blend';
    for (const r of c.runs) { ground(c, r, wild); culvert(c, r, 0); culvert(c, r, 1); riprap(c, r); growth(c, r, wild); }
    rails.placeRail(c, [[-921.8, -1384.6], [-917.7, -1384.6], [-913.6, -1384.6]], { preset: 'guardrail', inside: -1, finish: RAIL, trim: DARK });
    rails.placeRail(c, [[-912.2, -1309.9], [-908.1, -1309.9], [-904.0, -1309.9]], { preset: 'guardrail', inside: 1, finish: RAIL, trim: DARK });
    rails.placeRail(c, [[-853.85, -1230.5], [-853.85, -1227.5], [-853.85, -1224.5]], { preset: 'dark', rows: 3, height: 1.05, bay: 2, finish: DARK, trim: DARK });
    for (const b of c.bridges) {
      if (b.cls === 'drive') { alleyBridge(c, b); alleyWalls(c, south, b); } else trussBridge(c, b);
    }
    if (north) park(c);
    for (let z = -1227; z < -1212; z += 3) if (c.free(-875, z, 1)) c.tree(-875, z, { species: 'spruce', height: 5 });
  },
};
