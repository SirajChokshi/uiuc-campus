import { BARKS, KINDS, LEAVES, type AtlasInfo, type Kind, type RGB } from './trees-species.ts';
import { seatBoughs } from '../climb/limbs/seat.ts';
import { fitSize, growSprays, placeOnSpray, sprayRng, sprayArea, SPRAY_CARD, type Spray } from '../exterior/treeshape.ts';
import { spraysOf } from '../exterior/treeleaf.ts';

class V {
  x: number; y: number; z: number;
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  c() { return new V(this.x, this.y, this.z); }
  add(o: V, s = 1) { this.x += o.x * s; this.y += o.y * s; this.z += o.z * s; return this; }
  mul(s: number) { this.x *= s; this.y *= s; this.z *= s; return this; }
  len() { return Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z); }
  n() { return this.mul(1 / (this.len() || 1)); }
  dot(o: V) { return this.x * o.x + this.y * o.y + this.z * o.z; }
  dist(o: V) { return Math.hypot(this.x - o.x, this.y - o.y, this.z - o.z); }
}
const sub = (a: V, b: V) => new V(a.x - b.x, a.y - b.y, a.z - b.z);
const mixv = (a: V, b: V, t: number) => new V(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
const cross = (a: V, b: V) => new V(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const UP = new V(0, 1, 0);
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const sat = (v: number) => clamp(v, 0, 1);

export interface GrownMesh { pos: Float32Array; nor: Float32Array; uv: Float32Array; tint: Float32Array; crown: Float32Array; card: Float32Array; idx: Uint16Array | Uint32Array }
export interface Grown { lods: [GrownMesh, GrownMesh][]; height: number; radius: number; trunk: number }
export interface GrowJob { kind: number;   tris: [number, number, number]; gain: RGB; info: AtlasInfo }

export const BARK_SPAN = 64;

interface Limb { pts: V[]; rad: number[]; level: number; parent: Limb | null; at: number; load: number; kids: Limb[] }
interface Lobe { at: V; dir: V; r: number; full?: number; mass?: V; size?: number; flat: number; tone: number; warm: number; limb: Limb | null; spray?: Spray }

class Build {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; tint: number[] = []; card: number[] = []; idx: number[] = [];
  get n() { return this.pos.length / 3; }
  get tris() { return this.idx.length / 3; }
}

function rngFrom(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function lump(seed: number) {
  const r = rngFrom(seed), p = Array.from({ length: 8 }, () => r() * 6.283);
  return (a: number, t: number) => 0.5 * Math.sin(a + p[0] + t * 2) + 0.3 * Math.sin(2 * a + p[1] - t * 3 + Math.sin(p[2])) * Math.cos(t * 3 + p[3]) + 0.2 * Math.sin(3 * a + p[4] + t * 5);
}

class Skeleton {
  s: Kind; r: () => number; H: number; R: number; y0: number; y1: number; mid: V;
  limbs: Limb[] = []; lobes: Lobe[] = []; wob: (a: number, t: number) => number; shift = new V(); lopsided = 0;
  constructor(s: Kind) {
    this.s = s;
    let seed = 17 + (s.seed ?? 0) * 101;
    for (const ch of s.id) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    this.r = rngFrom(seed); this.wob = lump(seed + 9); this.lopsided = lump(seed + 3)(0, 0) * 9;
    this.H = s.h; this.R = s.h * s.spread;
    this.y0 = s.whorls || s.h < 9 ? s.h * s.clear : Math.max(s.h * (s.clear + 0.06), 3.2); this.y1 = s.h;
    this.mid = new V(0, this.y0 + (this.H - this.y0) * s.waist, 0);
    if (s.whorls) this.conifer(); else growSprays(this);
    this.sizes();
  }
  u(a = 0, b = 1) { return a + (b - a) * this.r(); }
  dir() { const z = this.u(-1, 1), a = this.u(0, 6.2832), q = Math.sqrt(1 - z * z); return new V(q * Math.cos(a), z, q * Math.sin(a)); }

  env(y: number, a: number) {
    const s = this.s, t = sat((y - this.y0) / (this.y1 - this.y0)), w = s.waist;
    let round: number;
    if (t < w) { const q = (w - t) / w; round = s.foot + (1 - s.foot) * Math.sqrt(Math.max(0, 1 - q * q)); }
    else { const q = (t - w) / (1 - w); round = Math.sqrt(Math.max(0, 1 - q * q * (0.6 + 0.4 * q))); }
    const cone = 1 - t * Math.min(1, 0.85 + t * 3);
    const w2 = s.whorls ? (0.1 + s.gnarl) * this.wob(a, t) : (0.18 + s.gnarl * 0.45) * this.wob(a, t) + (0.08 - s.fill * 0.04) * Math.cos(a - this.lopsided);
    return this.R * (round * (1 - s.cone) + cone * s.cone) * (1 + w2);
  }

  limb(pts: V[], level: number, parent: Limb | null, at: number) {
    const l: Limb = { pts, rad: pts.map(() => 0.02), level, parent, at, load: 0, kids: [] };
    parent?.kids.push(l); this.limbs.push(l);
    return l;
  }
  point(l: Limb, t: number) { const f = clamp(t, 0, 0.9999) * (l.pts.length - 1), i = Math.floor(f); return mixv(l.pts[i], l.pts[i + 1], f - i); }
  along(l: Limb, y: number) { return sat((y - l.pts[0].y) / (l.pts[l.pts.length - 1].y - l.pts[0].y)); }

  reach(o: V, d: V, to: V, n: number, bend: number, gnarl: number) {
    const L = o.dist(to), out = new V(to.x - o.x, 0, to.z - o.z).n();
    const c1 = o.c().add(d, L * 0.38).add(UP, L * 0.04);
    const c2 = to.c();
    const chordDir = sub(to, o).n();
    if (bend >= 0) c2.add(chordDir.add(UP, bend * 0.8).n(), -L * 0.3);
    else { c1.y += -bend * L * 0.3; c2.add(UP, -bend * L * 0.35).add(out, -L * 0.25); }
    const pts: V[] = [], off = new V();
    for (let i = 0; i <= n; i++) {
      const t = i / n, m = 1 - t;
      const p = new V().add(o, m * m * m).add(c1, 3 * m * m * t).add(c2, 3 * m * t * t).add(to, t * t * t);
      off.add(this.dir(), gnarl * L * 0.1).mul(0.75);
      pts.push(p.add(off, Math.sin(t * Math.PI)));
    }
    return pts;
  }

  trunk(top: number, lean: V, flare = true) {
    const pts: V[] = [], n = 14, off = new V();
    for (let i = 0; i <= n; i++) {
      const t = i / n, y = -0.5 + (top + 0.5) * (flare ? Math.pow(t, 1.7) : t);
      off.add(new V(this.u(-1, 1), 0, this.u(-1, 1)), top * 0.004).mul(0.85);
      const k = sat(y / top);
      pts.push(new V(off.x + lean.x * k, y, off.z + lean.z * k));
    }
    return this.limb(pts, 0, null, 0);
  }

  conifer() {
    const s = this.s, { H, y0 } = this, ch = H - y0, st = this.trunk(H * 0.97, new V());
    const open = s.leaf === 'pine' || s.whorls! < 15;
    const n = Math.round(Math.max(s.whorls!, ch / (s.lobe * (open ? 0.85 : 0.6))));
    for (let w = 0; w < n; w++) {
      const t = (w + 0.3) / n, y = y0 + s.card * 0.3 + t * (ch - s.card * 0.7) + this.u(-0.2, 0.2);
      const cnt = Math.round((open ? 6 : 7) - t * 1.5), ph = this.u(0, 6.3);
      for (let i = 0; i < cnt; i++) {
        const a = ph + (i / cnt) * 6.2832 + this.u(-0.3, 0.3);
        if (open && this.wob(a * 1.5, t * 3) < -0.6 - t * 0.5 && this.r() < 0.7) continue;
        const yy = y + this.u(-0.25, 0.25) * (open ? 1.6 : 0.5), at = this.along(st, yy), o = this.point(st, at);
        const L = Math.max(s.card * 0.25, (this.env(yy, a) * 1.12 - s.card * 0.4) * this.u(open ? 0.78 : 0.9, 1.08));
        const out = new V(Math.cos(a), 0, Math.sin(a));
        const lift = L * (s.rise * 0.6 + t * 0.7 - 0.15);
        const to = o.c().add(out, L).add(UP, lift);
        const d = out.c().add(UP, s.bend < 0 ? -0.25 + t * 0.6 : s.rise + t * 0.6).n();
        const pts = this.reach(o, d, to, 5, s.bend < 0 ? 0.35 * -s.bend * 3 : s.bend, s.gnarl);
        const l = this.limb(pts, 1, st, at);
        const steps = Math.max(1, Math.round(L / (s.lobe * 0.8)));
        const from = open ? 0.35 : 0.25;
        for (let j = 0; j < steps; j++) {
          const q = steps === 1 ? 1 : from + ((1 - from) * j) / (steps - 1), p = this.point(l, q), dd = sub(this.point(l, q), this.point(l, q - 0.2)).n();
          const r = Math.min(s.lobe, L * 0.9 + s.lobe * 0.3) * (q > 0.95 ? 0.85 : 1) * this.u(0.9, 1.1);
          this.lobes.push({ size: 1 - 0.45 * t * t, at: p, dir: dd, r: Math.max(r, s.card * 0.4), flat: s.flat, tone: this.u(0.9, 1.1), warm: this.u(-1, 1), limb: l });
          l.load += 0.5;
        }
      }
    }
    const p = this.point(st, 0.985); p.y -= s.card * 0.3;
    this.lobes.push({ size: 0.75, at: p, dir: UP.c(), r: s.card * 0.4, flat: 1.5, tone: 1.1, warm: 0.5, limb: st });
    st.load += 0.5;
  }

  sizes() {
    seatBoughs(this);
    const s = this.s, G = s.h * s.girth;
    const sum = (l: Limb): number => l.load + l.kids.reduce((n, k) => n + sum(k), 0);
    const totals = new Map(this.limbs.map((l) => [l, sum(l)]));
    const stem = this.limbs.filter((l) => !l.parent);
    const scale = new Map(stem.map((l) => [l, G * 1.0]));
    const thin = Math.max(0.012, s.card * 0.012);
    const visit = (l: Limb, r0: number) => {
      const tot = totals.get(l)! || 1, n = l.pts.length;
      const end = l.level === 0 ? r0 * (s.leader < 0.62 && !s.whorls ? 0.8 : 0.08) : l.level === 3 ? thin * 0.4 : Math.max(thin, r0 * 0.22);
      let prev = r0;
      const keepEnd = !l.load ? 0 : l.load / tot;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        let left = keepEnd;
        for (const k of l.kids) if (k.at > t - 0.02) left += totals.get(k)! / tot;
        const pipe = r0 * Math.pow(left, 0.45);
        const taper = r0 + (end - r0) * t;
        prev = Math.min(prev, Math.max(end, 0.5 * pipe + 0.5 * taper));
        l.rad[i] = i === n - 1 ? Math.min(prev, Math.max(end, pipe * 0.8)) : prev;
      }
      for (const k of l.kids) {
        const f = clamp(k.at, 0, 0.999) * (n - 1), pr = l.rad[Math.floor(f)];
        const share = totals.get(k)! / tot;
        const kr = k.level === 3 ? Math.min(pr * 0.7, Math.max(thin * 1.6, s.lobe * 0.018)) : Math.min(pr * (l.kids.length && k.at >= 0.99 ? 0.95 : 0.78), Math.max(thin * 1.5, r0 * Math.pow(share, 0.5) * (s.whorls ? 0.95 : 1.15)));
        visit(k, kr);
      }
    };
    for (const [l, r] of scale) visit(l, r);
  }
}

class Density {
  N = 18; lo: V; size: V; d: Float32Array; ao: Float32Array;
  constructor(lobes: Lobe[], thick: number) {
    const N = this.N, lo = new V(1e9, 1e9, 1e9), hi = new V(-1e9, -1e9, -1e9);
    for (const l of lobes) for (const k of ['x', 'y', 'z'] as const) { const e = l.r * 1.3; lo[k] = Math.min(lo[k], l.at[k] - e); hi[k] = Math.max(hi[k], l.at[k] + e); }
    this.lo = lo; this.size = sub(hi, lo);
    const d = (this.d = new Float32Array(N * N * N)); this.ao = new Float32Array(N * N * N);
    const cell = (this.size.x + this.size.y + this.size.z) / 3 / N;
    for (const l of lobes) {
      const c = this.at(l.at.x, l.at.y, l.at.z), ex = (l.r / this.size.x) * N, ey = ((l.r * l.flat) / this.size.y) * N, ez = (l.r / this.size.z) * N;
      for (let i = Math.max(0, Math.floor(c[0] - ex)); i <= Math.min(N - 1, Math.ceil(c[0] + ex)); i++)
        for (let j = Math.max(0, Math.floor(c[1] - ey)); j <= Math.min(N - 1, Math.ceil(c[1] + ey)); j++)
          for (let k = Math.max(0, Math.floor(c[2] - ez)); k <= Math.min(N - 1, Math.ceil(c[2] + ez)); k++) {
            const q = ((i - c[0]) / ex) ** 2 + ((j - c[1]) / ey) ** 2 + ((k - c[2]) / ez) ** 2;
            if (q < 1.2) d[(i * N + j) * N + k] += (1.2 - q) * cell * thick;
          }
    }
    const dirs: [number, number, number, number][] = [];
    for (let i = 0; i < 40; i++) {
      const y = 1 - (2 * (i + 0.5)) / 40, r = Math.sqrt(1 - y * y), a = i * 2.39996;
      dirs.push([r * Math.cos(a), y, r * Math.sin(a), y > 0 ? 0.6 + y : 0.25 * (1 + y) + 0.05]);
    }
    const total = dirs.reduce((n, v) => n + v[3], 0);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (let k = 0; k < N; k++) {
      let sum = 0;
      const own = d[(i * N + j) * N + k] * 0.5;
      for (const [x, y, z, w] of dirs) {
        let o = own, a = i + 0.5, b = j + 0.5, c = k + 0.5;
        for (;;) {
          a += x; b += y; c += z;
          if (a < 0 || b < 0 || c < 0 || a >= N || b >= N || c >= N || o > 4) break;
          o += d[((a | 0) * N + (b | 0)) * N + (c | 0)];
        }
        sum += w * Math.exp(-o);
      }
      this.ao[(i * N + j) * N + k] = sum / total;
    }
  }
  at(x: number, y: number, z: number) { const N = this.N; return [((x - this.lo.x) / this.size.x) * N - 0.5, ((y - this.lo.y) / this.size.y) * N - 0.5, ((z - this.lo.z) / this.size.z) * N - 0.5]; }
  open(x: number, y: number, z: number) {
    const N = this.N, c = this.at(x, y, z).map((v) => clamp(v, 0, N - 1.001)), i = c[0] | 0, j = c[1] | 0, k = c[2] | 0;
    const u = c[0] - i, v = c[1] - j, w = c[2] - k, a = this.ao, o = (i * N + j) * N + k;
    const row = (q: number) => a[q] + (a[q + 1] - a[q]) * w, face = (q: number) => row(q) + (row(q + N) - row(q)) * v;
    return face(o) + (face(o + N * N) - face(o)) * u;
  }
}

export function growTree(job: GrowJob): Grown {
  const s = KINDS[job.kind], sk = new Skeleton(s), { H, R } = sk, G = H * s.girth;
  const leaf = job.info.leaves[s.leaf], bark = job.info.bark[s.bark];
  const first = leaf?.cell ?? LEAVES.indexOf(s.leaf) * 4, bcell = bark?.cell ?? BARKS.indexOf(s.bark);
  const sprays = spraysOf(s, SPRAY_CARD);
  const cover = sprays?.cover ?? leaf?.cover ?? [0.4, 0.4, 0.4, 0.45];
  const relief = bark?.relief ? Uint8Array.from({ length: 1024 }, (_, i) => parseInt(bark.relief.slice(i * 2, i * 2 + 2), 16)) : null;
  const den = new Density(sk.lobes, 0.75 * s.density);
  const bu = ((bcell % 4) + 1) * BARK_SPAN, bv = Math.floor(bcell / 4) * BARK_SPAN;

  const lo = new V(1e9, 1e9, 1e9), hi = new V(-1e9, -1e9, -1e9);
  for (const l of sk.lobes) for (const k of ['x', 'y', 'z'] as const) { const e = k === 'y' ? l.r * l.flat : l.r; lo[k] = Math.min(lo[k], l.at[k] - e); hi[k] = Math.max(hi[k], l.at[k] + e); }
  const mid = mixv(lo, hi, 0.5), ext = sub(hi, lo).mul(0.5);
  mid.x *= 0.5; mid.z *= 0.5;
  const extent = (ext.x + ext.y + ext.z) / 3, code0 = clamp(Math.round(extent * 2), 1, 63) * 262144;
  const half = Math.max(ext.x, ext.z);
  const amp = Math.min(1.6, H / 12);
  const sway = (x: number, y: number, z: number) => (Math.pow(clamp(y / H, 0, 1.2), 1.8) * 0.28 + Math.min(1.2, Math.hypot(x, z) / half) ** 1.5 * 0.32 * sat(y / (sk.y0 + 1))) * amp;

  let peak = 0.05;
  for (const l of sk.lobes) peak = Math.max(peak, den.open(l.at.x + l.dir.x * l.r, l.at.y + l.r * 0.6, l.at.z + l.dir.z * l.r));
  const open = (x: number, y: number, z: number) => sat(den.open(x, y, z) / peak);

  const finish = (b: Build, isLeaf: boolean): GrownMesh => {
    const n = b.n, crown = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const x = b.pos[i * 3], y = b.pos[i * 3 + 1], z = b.pos[i * 3 + 2];
      crown[i * 4] = (x - mid.x) / ext.x; crown[i * 4 + 1] = (y - mid.y) / ext.y; crown[i * 4 + 2] = (z - mid.z) / ext.z;
      crown[i * 4 + 3] = isLeaf ? open(x, y, z) : 1;
    }
    return { pos: Float32Array.from(b.pos), nor: Float32Array.from(b.nor), uv: Float32Array.from(b.uv), tint: Float32Array.from(b.tint), crown, card: Float32Array.from(b.card), idx: n > 65535 ? Uint32Array.from(b.idx) : Uint16Array.from(b.idx) };
  };

  const conifer = !!s.whorls;
  const wood = (level: number) => {
    const b = new Build();
    const maxLevel = [3, 2, 1][level], minR = [0, H * (s.whorls ? 0.0022 : 0.0014), H * 0.006][level];
    for (const l of sk.limbs) {
      if (l.level > maxLevel) continue;
      if (l.level > 0 && l.rad[0] < minR && !(!s.whorls && l.level === 1 && (l.parent?.level === 0 || level < 2))) continue;
      if (level === 2 && s.whorls && l.level > 0) continue;
      const r0 = l.rad[0];
      const sides = level === 0 ? (l.level === 0 ? 16 : r0 > 0.22 ? 9 : r0 > 0.1 ? 7 : r0 > 0.05 ? 5 : 3) : level === 1 ? (l.level === 0 ? 8 : r0 > 0.15 ? 5 : 3) : l.level === 0 ? 5 : 3;
      const stride = level === 0 ? (s.whorls && l.level ? 2 : 1) : level === 1 ? (l.level === 0 ? 2 : 2) : 3;
      const P: V[] = [], Q: number[] = [], m = l.pts.length, subdiv = level === 0 && l.level === 1 && r0 > 0.12 ? 2 : 1;
      for (let i = 0; i < m; i += stride) {
        if (subdiv > 1 && i > 0 && P.length) {
          const a = l.pts[Math.max(0, i - 2)], p = l.pts[i - 1], q = l.pts[i], c = l.pts[Math.min(m - 1, i + 1)];
          P.push(new V().add(p, 0.5625).add(q, 0.5625).add(a, -0.0625).add(c, -0.0625)); Q.push((l.rad[i - 1] + l.rad[i]) / 2);
        }
        P.push(l.pts[i].c()); Q.push(l.rad[i]);
      }
      if (P[P.length - 1].dist(l.pts[m - 1]) > 1e-4) { P.push(l.pts[m - 1].c()); Q.push(l.rad[m - 1]); }
      if (l.parent && l.at < 0.99 && l.level < (conifer ? 3 : level ? 2 : 3) && (conifer || l.level === 1 || l.rad[0] > 0.08)) {
        const seg = P[0].dist(P[1]), f = clamp((l.rad[0] * 3) / Math.max(seg, 1e-3), 0.1, 0.6);
        const inset = mixv(P[0], P[1], f);
        P.splice(1, 0, inset); Q.splice(1, 0, Q[0]); Q[0] *= 1.5;
      }
      const reps = Math.max(1, Math.round((r0 * 6.283) / 1.4));
      const arc = l.level === 0 ? reps : Math.min(3, Math.max(0.35, (r0 * 6.283) / 1.2)), per = (r0 * 6.283) / arc;
      let t = sub(P[1], P[0]).n();
      const nrm = Math.abs(t.y) > 0.9 ? new V(1, 0, 0) : new V(0, 1, 0);
      let v = Math.abs((l.pts[0].x * 3.1 + l.pts[0].z * 1.7) % 8);
      const base = b.n, flutes = 5 + ((s.seed ?? 0) % 3), flare = s.cls === 'cypress' ? 0.9 : 0.5;
      for (let i = 0; i < P.length; i++) {
        const p = P[i];
        t = sub(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - 1)]).n();
        nrm.add(t, -nrm.dot(t)).n();
        const bn = cross(t, nrm);
        if (i) v += P[i].dist(P[i - 1]) / per;
        let o = open(p.x, p.y, p.z);
        if (p.y < lo.y) o = Math.max(o * 0.6, 0.35 + 0.4 * sat((lo.y - p.y) / Math.max(2, half * 1.2)));
        let shade = 0.6 + 0.45 * o;
        const sw = -sway(p.x, p.y, p.z) - 0.001;
        const pale = s.pale ? (l.level === 0 ? sat((p.y - sk.y0 * 0.6) / (H * 0.35)) * 0.7 : 0.6 + 0.4 * sat(p.y / H)) : 0;
        const tone = s.pale ? 0.7 + pale * 0.55 : l.level >= 2 ? 0.85 : 1;
        const foot = l.level === 0 ? clamp(1 - p.y / (G * (s.cls === 'cypress' ? 4 : 2.6)), 0, 1.3) : 0;
        for (let k = 0; k <= sides; k++) {
          const a = (k / sides) * 6.28319, cu = Math.cos(a), su = Math.sin(a);
          const dx = nrm.x * cu + bn.x * su, dy = nrm.y * cu + bn.y * su, dz = nrm.z * cu + bn.z * su;
          const uu = (arc * k) / sides;
          let r = Q[i];
          if (foot > 0) r *= 1 + foot ** 2.5 * flare * (0.4 + 0.5 * (0.5 + 0.5 * Math.sin(a * flutes + 1 + Math.sin(a * 2))));
          if (relief && l.level === 0 && level === 0) {
            const ti = (Math.floor((v % 1) * 32) & 31) * 32 + (Math.floor(((k % sides) / sides) * arc * 32) & 31);
            r *= 0.97 + (0.06 * relief[ti]) / 255;
          }
          b.pos.push(p.x + dx * r, p.y + dy * r, p.z + dz * r);
          b.nor.push(dx, dy, dz);
          b.uv.push(bu + uu, bv + v);
          const g = shade * tone * (0.8 + 0.2 * sat(p.y / 0.8));
          b.tint.push(g, g, g * (l.level ? 0.97 : 1), sw);
          b.card.push(-nrm.x * su + bn.x * cu, -nrm.y * su + bn.y * cu, -nrm.z * su + bn.z * cu, code0);
        }
        if (i) for (let k = 0; k < sides; k++) { const a0 = base + (i - 1) * (sides + 1) + k, a1 = a0 + sides + 1; b.idx.push(a0, a0 + 1, a1 + 1, a0, a1 + 1, a1); }
      }
    }
    return finish(b, false);
  };

  const sizeOf = (l: Lobe) => l.r * l.r * (0.75 + 0.25 * l.flat) * (l.full ?? 1);
  const surface = sk.lobes.reduce((n, l) => n + sizeOf(l), 0);
  const needles = !!s.whorls, pine = s.leaf === 'pine';
  const areaOn = (level: number) => (needles ? surface * Math.PI * 4 * 0.95 : Math.PI * (R * R + R * (H - sk.y0)) * sprayArea(s, level) * (sprays?.fill ?? 1)) * s.density;
  const [gr, gg, gb] = job.gain;

  const foliage = (level: number, cap: number) => {
    const b = new Build(), r = rngFrom(99 + level * 7 + job.kind), u = (a: number, c: number) => a + (c - a) * r();
    const rnd = () => { const z = u(-1, 1), a = u(0, 6.2832), q = Math.sqrt(1 - z * z); return new V(q * Math.cos(a), z, q * Math.sin(a)); };
    const folded = level === 0, per = folded ? 4 : 2;
    const cells = level === 0 ? [0, 1, 0, 1, 2] : level === 1 ? [2, 0, 3, 2, 1] : [3, 3, 3, 2];
    const cov = cells.reduce((n, c) => n + cover[c], 0) / cells.length;
    const most = Math.max(20, Math.floor(cap / per));
    const nominal = sprays?.length(level) ?? s.card * (needles ? [0.85, 1.25, 1.8] : SPRAY_CARD)[level];
    const area = areaOn(level);
    const len = Math.max(nominal, Math.sqrt(area / cov / most));
    const total = Math.min(most, Math.round(area / (cov * len * len)));
    const enc = (q: number) => Math.round((q * 0.5 + 0.5) * 511);

    const plan = sk.lobes.map((l) => {
      const L0 = Math.min(len, len * (level === 2 ? 1 : l.size ?? 1), needles ? Math.max(l.r * [1.5, 1.9, 2.4][level], len * 0.7) : len);
      return { l, L0, share: (total * Math.min(1.8, (len / L0) ** 2) * sizeOf(l)) / surface };
    });
    const fitCap = Math.min(1, most / plan.reduce((n, p) => n + p.share, 0));
    for (const { l, L0, share } of plan) {
      const cnt = Math.max(needles && level === 0 ? 2 : 0, Math.floor(share * fitCap + r()));
      const own = l.spray ? sprayRng(l.spray.seed) : r;
      for (let c = 0; c < cnt; c++) {
        const cell = cells[Math.floor(r() * cells.length)], centred = cell === 3;
        const L = L0 * u(0.8, 1.2);
        let d = rnd(), root: V, up: V, face: V, narrow = 1;
        if (l.spray) ({ root, up, face, wide: narrow } = placeOnSpray<V>(l.spray, s, c, cnt, L, centred, own));
        else if (needles && l.dir.y < 0.95) {
          const side = cross(l.dir, UP).n(), sg = c % 2 ? 1 : -1;
          const along = u(-0.6, 0.5);
          if (pine || s.leaf === 'locust') {
            root = l.at.c().add(l.dir, along * l.r * 0.8 - L * 0.2).add(side, u(-0.6, 0.6) * l.r).add(UP, u(-0.3, 0.3) * l.r * l.flat);
            up = l.dir.c().add(side, sg * u(0.2, 1.2)).add(UP, pine ? u(-0.1, 0.55) : u(-0.45, 0.3)).n();
            face = UP.c().add(rnd(), 1.0).add(l.dir, 0.3);
            d = up.c().add(UP, 0.3).n();
          } else {
            root = l.at.c().add(l.dir, along * l.r).add(side, sg * l.r * u(0, 0.3));
            const hang = s.droop && r() < s.droop;
            up = hang ? l.dir.c().mul(0.6).add(side, sg * u(0.2, 0.7)).add(UP, -u(0.5, 1.1)).n() : l.dir.c().add(side, sg * u(0.3, 1.1)).add(UP, u(-0.35, 0.2)).n();
            face = hang ? side.c().mul(sg).add(rnd(), 0.5).add(UP, 0.5) : UP.c().add(rnd(), 0.75);
            d = up.c().add(l.dir, 0.5).add(UP, 0.3).n();
          }
        } else {
          for (let i = 0; i < 3 && d.dot(l.dir) < -0.2 && !centred; i++) d = rnd();
          const shell = u(0, 0.8) * (level === 2 ? 0.8 : 1);
          root = l.at.c().add(new V(d.x, d.y * l.flat * (d.y < 0 ? 0.7 : 0.9), d.z), l.r * shell * 0.85);
          const droop = (s.droop ?? 0) * u(0.3, 1.6) * (d.y < 0.5 ? 1 : 0.3);
          up = d.c().add(l.dir, 0.7).add(rnd(), 0.6).add(UP, 0.35 - droop * 1.3).n();
          if (!s.droop && up.y < -0.15) up = up.add(UP, 0.7).n();
          face = d.c().mul(1.0).add(UP, 0.8).add(rnd(), 1.0);
        }
        if (centred && !l.spray) { root = l.at.c().add(new V(d.x, d.y * l.flat, d.z), l.r * u(0.1, 0.65)); face = d.c().add(l.dir, 0.6).add(rnd(), 0.8); }
        root.y = Math.max(root.y, needles ? Math.min(sk.y0, 2.2) : sk.y0 + L * 0.25);
        let across = cross(up, face.n());
        if (across.len() < 0.05) across = cross(up, UP).add(new V(0.01, 0, 0));
        across.n();
        const fn = cross(across, up).n();
        const o = centred ? root.c().add(up, -L / 2) : root.c().add(up, -L * 0.2);
        const centre = o.c().add(up, L / 2);
        const ci = first + cell, u0 = (ci % 8) / 8, v0 = Math.floor(ci / 8) / 4, flip = r() < 0.5;
        const f2 = fn.y < 0 ? -1 : 1, code = code0 + enc(fn.x * f2) * 512 + enc(fn.z * f2);
        const k = l.tone * u(0.92, 1.08), warm = l.warm * 0.6 + u(-0.5, 0.5);
        const sw = sway(centre.x, centre.y, centre.z) + 0.02;
        const base = b.n, half0 = (L / 2) * (folded ? 0.96 : 1);
        const wid = half0 * narrow;
        const put = (sx: number, sy: number, lift: number) => {
          const x = o.x + across.x * sx * wid + up.x * sy * L + fn.x * lift, y = o.y + across.y * sx * wid + up.y * sy * L + fn.y * lift, z = o.z + across.z * sx * wid + up.z * sy * L + fn.z * lift;
          const ln = new V(x - l.at.x, (y - l.at.y) / l.flat, z - l.at.z).n();
          if (l.mass) ln.mul(0.4).add(new V(x - l.mass.x, (y - l.mass.y) / l.flat, z - l.mass.z).n(), 0.8).n();
          const cn = new V((x - mid.x) / ext.x, (y - mid.y) / ext.y, (z - mid.z) / ext.z).n();
          const nn = new V().add(cn, level === 2 ? 1 : 0.85).add(ln, needles ? 0.65 : 0.55).add(fn, fn.dot(cn) < 0 ? -0.25 : 0.25).add(UP, 0.2).n();
          b.pos.push(x, y, z); b.nor.push(nn.x, nn.y, nn.z);
          const fu = (flip ? -sx : sx) * 0.5 + 0.5;
          b.uv.push(u0 + fu / 8, v0 + (1 - sy) / 4);
          const g = k * (centred ? 1 : 0.88 + 0.2 * sy) * bakedShade(open(x, y, z));
          b.tint.push(gr * g * (1 + 0.1 * warm), gg * g, gb * g * (1 - 0.12 * warm), sw);
          b.card.push(x - centre.x, y - centre.y, z - centre.z, code);
        };
        if (folded) {
          const h = L * 0.1;
          put(-1, 0, 0); put(0, 0, h); put(1, 0, 0); put(-1, 1, -h * 0.5); put(0, 1, h * 0.5); put(1, 1, -h * 0.5);
          const q = (a: number, c2: number, e: number, f: number) => b.idx.push(base + a, base + c2, base + e, base + a, base + e, base + f);
          q(0, 1, 4, 3); q(1, 2, 5, 4);
        } else {
          put(-1, 0, 0); put(1, 0, 0); put(1, 1, 0); put(-1, 1, 0);
          b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
      }
    }
    return finish(b, true);
  };

  const lods: [GrownMesh, GrownMesh][] = [];
  for (let i = 2; i >= 0; i--) { const t = job.tris[i]; if (!t) { lods[i] = lods[i + 1]; continue; } const w = wood(i); lods[i] = [w, foliage(i, Math.max(t * 0.5, t - w.idx.length / 3))]; }

  let top = 0; const rs: number[] = [], P = lods[0][1].pos;
  for (let i = 0; i < P.length; i += 18) rs.push(Math.hypot(P[i], P[i + 2]));
  for (const m of lods[0]) for (let i = 1; i < m.pos.length; i += 3) top = Math.max(top, m.pos[i]);
  rs.sort((a, b) => a - b);
  const [height, radius] = fitSize(s, lods, top, rs[Math.floor(rs.length * 0.97)] ?? R);
  return { lods, height, radius, trunk: Math.max(0.1, G * (s.stems ? 1.6 : 1)) };
}

export const bakedShade = (o: number) => 0.66 + 0.42 * Math.pow(o, 0.85);
