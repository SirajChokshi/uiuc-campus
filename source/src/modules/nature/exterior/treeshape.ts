
import { alongStem } from '../climb/limbs/seat.ts';
import type { Kind } from '../realism/trees-species.ts';

export interface Vec {
  x: number; y: number; z: number;
  c(): Vec; add(o: Vec, s?: number): Vec; mul(s: number): Vec; len(): number; n(): Vec; dot(o: Vec): number; dist(o: Vec): number;
}
export interface Bough { pts: Vec[]; level: number; parent: Bough | null; at: number; load: number; kids: Bough[] }
export interface Spray { from: Vec; to: Vec; fwd: Vec; side: Vec; face: Vec; wide: number; thick: number; out: Vec; seed: number }
export interface Tuft { at: Vec; dir: Vec; r: number; full?: number; mass?: Vec; size?: number; flat: number; tone: number; warm: number; limb: Bough | null; spray?: Spray }
export interface Stock {
  s: Kind; r: () => number; H: number; R: number; y0: number; mid: Vec; shift: Vec; lopsided: number;
  lobes: Tuft[];
  u(a?: number, b?: number): number; dir(): Vec; env(y: number, a: number): number;
  limb(pts: Vec[], level: number, parent: Bough | null, at: number): Bough;
  point(l: Bough, t: number): Vec;
  reach(o: Vec, d: Vec, to: Vec, n: number, bend: number, gnarl: number): Vec[];
  trunk(top: number, lean: Vec): Bough;
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const sat = (v: number) => clamp(v, 0, 1);

export const sprayArea = (s: Kind, level: number) => 3.7 * (0.55 + 0.45 * s.density) * (1 + 0.2 * s.cone) * [1, 1.06, 1.08 - 0.2 * s.cone][level];
export const SPRAY_CARD = [0.68, 1.0, 1.8];

export function sprayRng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function field(r: () => number, f: number, squash = 1) {
  const w = Array.from({ length: 5 }, (_, i) => {
    const z = r() * 2 - 1, a = r() * 6.283, q = Math.sqrt(1 - z * z), k = f * (0.8 + i * 0.22);
    return [q * Math.cos(a) * k, (z * k) / squash, q * Math.sin(a) * k, r() * 6.283];
  });
  return (x: number, y: number, z: number) => {
    let n = 0;
    for (const [a, b, c, p] of w) n += Math.sin(a * x + b * y + c * z + p);
    return clamp(n / 2.2, -1, 1);
  };
}

const SIZES: Record<string, [number, number]> = {
  'red_oak_19': [20.66, 8.86],
  'red_oak_25': [26.66, 10.79],
  'bur_oak_18': [19.54, 10.06],
  'red_oak_11': [12.16, 4.47],
  'sycamore_23': [24.44, 10.67],
  'red_oak_7': [7.61, 2.68],
  'sugar_maple_18': [19.60, 6.54],
  'sugar_maple_25': [26.75, 9.02],
  'red_maple_14': [15.46, 5.00],
  'linden_12': [13.02, 3.67],
  'sweetgum_15': [16.32, 4.19],
  'red_maple_7': [7.73, 2.22],
  'sugar_maple_16': [17.58, 6.77],
  'american_elm_19': [20.73, 8.45],
  'hackberry_16': [17.44, 7.11],
  'hackberry_7': [7.69, 2.55],
  'ginkgo_10': [10.83, 2.87],
  'ginkgo_7.5': [8.08, 1.68],
  'honeylocust_14': [14.95, 6.24],
  'black_walnut_17': [18.54, 6.87],
  'honeylocust_7.5': [8.14, 2.89],
  'honeylocust_13': [13.94, 7.31],
  'crabapple_6.5': [7.25, 3.94],
  'redbud_6.5': [7.15, 3.96],
};
interface Mesh { pos: Float32Array; card: Float32Array; tint: Float32Array }

export function fitSize(s: Kind, lods: (Mesh[] | undefined)[], height: number, radius: number): [number, number] {
  const want = SIZES[`${s.id}_${s.h}`];
  if (!want) return [height, radius];
  const [H, R] = want, base = Math.min(height, H) * 0.3, sy = (H - base) / (height - base), sx = R / radius;
  const ease = (y: number) => sat((y - base * 0.5) / (base * 0.8));
  const Y = (y: number) => (y > base ? base + (y - base) * sy : y);
  const seen = new Set<Mesh>();
  for (const m of lods.flatMap((l) => l ?? [])) {
    if (seen.has(m)) continue;
    seen.add(m);
    const { pos: P, card: C, tint: T } = m;
    for (let i = 0, n = P.length / 3; i < n; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      if (T[i * 4 + 3] > 0) {
        const cx = x - C[i * 4], cy = y - C[i * 4 + 1], cz = z - C[i * 4 + 2];
        P[i * 3] = x + cx * (sx - 1); P[i * 3 + 1] = y + Y(cy) - cy; P[i * 3 + 2] = z + cz * (sx - 1);
      } else {
        const f = 1 + (sx - 1) * ease(y);
        P[i * 3] = x * f; P[i * 3 + 1] = Y(y); P[i * 3 + 2] = z * f;
      }
    }
  }
  return [H, R];
}

export function growSprays(k: Stock) {
  const { s, H, R, y0 } = k, ch = H - y0, C = k.mid.constructor as new (x?: number, y?: number, z?: number) => Vec;
  const v = (x = 0, y = 0, z = 0) => new C(x, y, z), UP = v(0, 1, 0);
  const sub = (a: Vec, b: Vec) => v(a.x - b.x, a.y - b.y, a.z - b.z);
  const lerp = (a: Vec, b: Vec, t: number) => v(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
  const cross = (a: Vec, b: Vec) => v(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
  const u = (a = 0, b = 1) => k.u(a, b);
  const forked = s.leader < 0.62, droop = s.droop ?? 0;
  const card = s.card * 0.62;
  const span = Math.min(R, ch * 0.6);
  const young = H < 9 && !forked, unit = clamp(span * 0.45, card * (young ? 1.35 : 1.7), card * 3);
  k.shift = v(Math.cos(k.lopsided) * R * 0.04, 0, Math.sin(k.lopsided) * R * 0.04);
  const rough = field(k.r, 3.0 / (unit * 1.5), 0.8), fine = field(k.r, 3.0 / (unit * 0.7), 0.8), gaps = field(k.r, 3.0 / Math.min(unit * 1.1, span * 0.45), 0.65);
  const ragged = (young ? 0.1 : 0.12) + (1 - s.fill) * 0.3 + (s.cls === 'ginkgo' ? 0.12 : 0);
  const top = H * (H < 11 ? 1.1 : 1.07) - card * 0.5, foot = y0 + card * 0.5, wide = (H < 11 ? 1.14 : 1.06) + s.cone * 0.15;

  const shell = (y: number, a: number) => {
    const t = sat((y - y0) / (top - y0)), w = s.waist;
    const env = (q: number) => { const yy = y0 + q * ch; return (k.env(yy, a) * 2 + k.env(yy, a + 2.1) + k.env(yy, a + 4.2)) * 0.25 * wide; };
    let e = env(t);
    if (t > w) {
      const q = (t - w) / (1 - w), dome = Math.sqrt(Math.max(0, 1 - q ** (young ? 2 : 2.6)));
      const ref = env(w), cone = 1 - t * (young ? 1 : 0.9);
      e = Math.max(e, ref * (dome * (1 - s.cone) + cone * s.cone * 0.95));
    }
    const cx = Math.cos(a) * R, cz = Math.sin(a) * R;
    return Math.max(0, e * (1 + ragged * rough(cx, y, cz) + 0.07 * fine(cx, y, cz)));
  };
  const core = v(k.shift.x, y0 + ch * clamp(s.waist, 0.3, 0.55) * 0.9, k.shift.z);
  const outward = (p: Vec) => v((p.x - core.x) / R, ((p.y - core.y) / (ch * 0.55)) + 0.1, (p.z - core.z) / R).n();
  const site = (t: number, a: number, f: number) => {
    const lift = (0.5 + 0.5 * rough(Math.cos(a) * R * 1.3, 3.3, Math.sin(a) * R * 1.3)) * Math.min(ch * 0.12, unit * 0.9);
    const y = foot + lift + (top - foot - lift) * t, e = Math.max(0, shell(y, a) - card * 0.3);
    const p = v(k.shift.x + Math.cos(a) * e, y, k.shift.z + Math.sin(a) * e);
    return v(core.x + (p.x - core.x) * f, t > 0.5 ? core.y + (y - core.y) * (0.4 + 0.6 * f) : y, core.z + (p.z - core.z) * f);
  };
  const phase = u(0, 6.28);

  const stems: Bough[] = [], ns = s.stems ?? 1, lead = Math.max(H * s.leader, 1.8);
  for (let i = 0; i < ns; i++) {
    const a = (i / ns) * 6.2832 + u(0, 1), lean = ns > 1 ? v(Math.cos(a), 0, Math.sin(a)).mul(R * 0.3) : v(u(-1, 1), 0, u(-1, 1)).mul(H * 0.02);
    stems.push(k.trunk(ns > 1 ? lead * 1.1 : lead, lean));
  }
  const end = (l: Bough) => l.pts[l.pts.length - 1];

  interface Main { l: Bough; tone: number; warm: number }
  interface Node { p: Vec; d: Vec; l: Bough; t: number; m: Main }
  const mains: Main[] = [], nodes: Node[] = [];
  const register = (l: Bough, m: Main, from: number) => {
    const n = l.pts.length - 1;
    for (let i = Math.max(1, Math.ceil(from * n)); i < n; i++) nodes.push({ p: l.pts[i], d: sub(l.pts[i], l.pts[i - 1]).n(), l, t: i / n, m });
  };

  const count = clamp(Math.round(s.limbs * (forked ? 1 : 0.9)), 5, 11);
  const lowest = Math.min(Math.max(2.2, y0 * 0.92), lead * 0.85);
  for (let i = 0; i < count; i++) {
    const t = (i + u(0.1, 0.9)) / count, a = phase + i * 2.39996 + u(-0.4, 0.4);
    const tt = forked ? 0.3 + 0.62 * ((i * 0.618 + 0.2) % 1) : 0.1 + t * 0.78;
    const to = site(tt, a, u(0.78, 0.9));
    if (s.bend < 0) to.y -= ch * 0.12 * -s.bend;
    const st = ns > 1 ? stems.reduce((p, q) => (Math.hypot(end(p).x - to.x, end(p).z - to.z) < Math.hypot(end(q).x - to.x, end(q).z - to.z) ? p : q)) : stems[0];
    const stTop = end(st).y, hr = Math.hypot(to.x, to.z);
    const first = forked && !st.kids.length;
    const y = forked ? (first ? stTop : stTop * u(0.9, 0.98)) : clamp(to.y - hr * (0.25 + s.rise * 0.7), Math.min(lowest, stTop * 0.9), stTop * 0.95);
    const at = first ? 1 : alongStem(st, y), o = first ? end(st).c() : k.point(st, at), out = v(to.x - o.x, 0, to.z - o.z).n();
    const up = s.rise + (forked ? 0.3 : t * 0.35);
    const d = out.c().mul(1.05 - up * 0.6).add(UP, 0.25 + up * (s.bend < 0 ? 1.7 : 1.3)).n();
    const l = k.limb(k.reach(o, d, to, 7, s.bend, s.gnarl * 0.8), 1, st, at);
    const m = { l, tone: u(0.95, 1.05), warm: u(-1, 1) };
    mains.push(m); register(l, m, 0.28);
  }
  if (!forked) {
    const st = stems[0], to = v(end(st).x + u(-0.08, 0.08) * R, top - card * 0.3, end(st).z + u(-0.08, 0.08) * R);
    if (to.y - end(st).y > card) { const l = k.limb(k.reach(end(st).c(), UP, to, 4, 0.3, s.gnarl * 0.5), 1, st, 1); const m = { l, tone: 1.03, warm: 0.3 }; mains.push(m); register(l, m, 0.25); }
  }


  const windows = Array.from({ length: 4 }, (_, i) => {
    const a = phase + i * 1.9 + u(-0.6, 0.6), t = 0.22 + i * 0.17 + u(-0.06, 0.06);
    const c = site(t, a + u(0.6, 1.4) * (i % 2 ? 1 : -1), u(0.45, 0.8));
    return { c, d: v(Math.cos(a), u(-0.1, 0.35), Math.sin(a)).n(), r: Math.min(unit, span * 0.45) * u(0.55, 0.8) * (1.5 - 0.6 * s.fill) };
  });
  const inWindow = (p: Vec) => {
    let w = 9;
    for (const o of windows) {
      const d = sub(p, o.c); d.add(o.d, -d.dot(o.d) * 0.85); d.y *= 1.3;
      w = Math.min(w, d.len() / o.r + 0.3 * fine(p.x, p.y, p.z));
    }
    return w;
  };
  const spacing = unit * (0.62 - 0.12 * s.cone);
  const area = (R * R + R * ch * 1.3) * Math.PI;
  const tries = Math.round((area / (spacing * spacing)) * 3);
  const cand: { p: Vec; n: number; win: number; stray: boolean; inner: boolean }[] = [];
  for (let i = 0; i < tries; i++) {
    const inner = i % 4 === 3;
    const t = u(0.02, 1), a = u(0, 6.2832);
    if (inner && t < 0.35) continue;
    const stray = !inner && k.r() < 0.05;
    const p = site(t, a, inner ? u(0.5, 0.72) : stray ? u(1.04, 1.1) : u(0.86, 1.0));
    if (stray) p.y += u(0, 0.2) * unit * t;
    cand.push({ p, n: gaps(p.x, p.y, p.z) + t * 0.3, win: inWindow(p), stray, inner });
  }
  const share = clamp(0.12 + (0.95 - s.fill) * 0.5 + (1.15 - s.density) * 0.3 + (s.cls === 'ginkgo' ? 0.12 : 0), 0.05, 0.3);
  const cut = cand.map((c) => c.n).sort((a, b) => a - b)[Math.floor(cand.length * share)];
  const sites: { p: Vec; w: number; stray: boolean; d: number }[] = [];
  for (const { p, n, win, stray, inner } of cand) {
    const kept = n < cut && k.r() < 0.25;
    if ((n < cut && !kept) || win < 1) continue;
    let ok = true;
    const sp2 = spacing * (inner ? 1.3 : 1);
    for (const q of sites) {
      const dx = q.p.x - p.x, dy = (q.p.y - p.y), dz = q.p.z - p.z;
      if (dx * dx + dy * dy + dz * dz < sp2 * sp2) { ok = false; break; }
    }
    if (ok) sites.push({ p, w: (kept ? 0.7 : sat(0.75 + (n - cut) * 1.5)) * sat(0.75 + (win - 1)) * (inner ? 0.8 : 1), stray, d: Math.hypot(p.x, (p.y - y0) * 0.8, p.z) });
  }
  sites.sort((a, b) => a.d - b.d);

  const flat = clamp(s.flat * 0.45, 0.25, 0.45);
  const add = (m: Main, host: Bough, from: Vec, to: Vec, full: number, stray: boolean, heart: Vec, nrm?: Vec) => {
    const len = from.dist(to), at = lerp(from, to, 0.5);
    if (inWindow(at) < 0.8) full *= 0.6;
    const fwd = sub(to, from).n(), out = outward(at);
    let side = cross(fwd, UP);
    if (side.len() < 0.25) side = cross(fwd, out).add(v(0.01, 0, 0));
    side.n();
    const face = cross(side, fwd).n();
    if (face.y < 0) face.mul(-1);
    if (nrm) face.mul(0.4).add(nrm, 1).add(k.dir(), 0.2); else face.add(out, 0.6).add(k.dir(), 0.3);
    face.add(fwd, -face.dot(fwd)).n();
    side = cross(fwd, face).n();
    k.lobes.push({ at, dir: out.c().add(UP, 0.3).n(), r: Math.max(len * 0.55, card * 0.65), flat: clamp(0.55 + Math.abs(fwd.y) * 0.4, 0.5, 1), mass: heart, size: stray ? 0.85 : 1,
      tone: m.tone * u(0.96, 1.04), warm: m.warm * 0.7 + u(-0.4, 0.4), limb: host, full: full * u(0.8, 1.2),
      spray: { from, to, fwd, side, face, wide: len * u(0.5, 0.75) * (stray ? 0.7 : 1) * (0.6 + 0.4 * sat(full)), thick: len * flat * 0.45, out, seed: Math.floor(k.r() * 1e9) } });
    host.load += 0.5;
  };

  for (const m of mains) {
    const heart = k.point(m.l, 0.6); heart.add(outward(heart), -unit * 0.6).add(UP, -unit * 0.4);
    const e = end(m.l), d = sub(e, k.point(m.l, 0.8)).n();
    add(m, m.l, k.point(m.l, 0.72), e.c().add(d, card * 0.45).add(UP, s.bend < 0 ? card * 0.5 : 0), 1, false, heart);
    if (e.dist(m.l.pts[0]) > unit * 3 && k.point(m.l, 0.5).y > foot) add(m, m.l, k.point(m.l, 0.5).add(UP, card * 0.3), k.point(m.l, 0.75).add(UP, card * 0.3), 0.7, false, heart);
  }

  const fans: { c: Vec; d: Vec; n: Vec; l: Bough; m: Main; heart: Vec }[] = [];
  let drawn = 0;
  for (const q of sites) {
    const out = outward(q.p);
    const h = v(out.x, 0, out.z), hl = h.len();
    if (hl < 0.15) { h.x = Math.cos(q.d * 7); h.z = Math.sin(q.d * 7); }
    h.n();
    const pitch = clamp(out.y * 0.55 + 0.05 + (s.rise - 0.5) * 0.4 + s.cone * 0.3 + (young ? 0.2 : 0), -0.35, young ? 0.8 : 0.6) - droop * 0.7;
    const aim = h.c().add(UP, pitch).add(k.dir(), 0.35).n();
    const len = unit * u(0.9, 1.35) * (q.stray ? 1.15 : 1);
    const from = q.p.c().add(aim, -len);
    let fan: (typeof fans)[number] | null = null, fd = unit * 2.0;
    for (const f of fans) { const d = f.c.dist(from) + Math.abs(from.y - f.c.y) * 2.5; if (d < fd && sub(q.p, f.c).dot(f.d) > unit * 0.3) { fd = d; fan = f; } }
    let host: Bough, m: Main, start = from, heart: Vec, nrm: Vec;
    if (fan) {
      m = fan.m; heart = fan.heart; nrm = fan.n;
      const t = u(0.45, 0.8), o = k.point(fan.l, t);
      const reachOut = sub(q.p, o), far = reachOut.len();
      if (far > len * 1.8) q.p = o.c().add(reachOut, (len * 1.8) / far);
      start = lerp(lerp(from, o, 0.5), q.p, 0.05);
      const tipw = lerp(o, q.p, 0.65);
      const pts = k.reach(o, lerp(fan.d, sub(tipw, o).n(), 0.6).n(), tipw, 2, s.bend * 0.4, s.gnarl * 0.5);
      host = drawn++ % 2 === 0 ? k.limb(pts, 3, fan.l, t) : fan.l;
    } else {
      let best: Node | null = null, bd = 1e9;
      for (const n of nodes) {
        const dx = from.x - n.p.x, dy = from.y - n.p.y, dz = from.z - n.p.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-3;
        if (d > bd) continue;
        const al = (dx * n.d.x + dy * n.d.y + dz * n.d.z) / d, go = (dx * aim.x + dy * aim.y + dz * aim.z) / d;
        const cost = d * (1.5 - 0.4 * al - 0.5 * go) + Math.max(0, -dy) * 3 + (al < 0 ? unit : 0);
        if (cost < bd) { bd = cost; best = n; }
      }
      if (!best) continue;
      m = best.m;
      const dist = best.p.dist(q.p);
      if (dist > unit * 4.5) continue;
      const tipw = lerp(from, q.p, 0.65);
      const pts = k.reach(best.p.c(), lerp(best.d, sub(from, best.p).n(), 0.6).n(), tipw, 3, s.bend < 0 ? s.bend * 0.6 : -0.25, s.gnarl * 0.6);
      host = k.limb(pts, dist > unit * 1.3 ? 2 : 3, best.l, best.t);
      if (host.level === 2) register(host, m, 0.6);
      start = k.point(host, clamp(1 - (len * 0.65) / (dist - len * 0.35), 0.15, 0.75));
      if (dist > unit * 2 && start.y > foot) add(m, host, k.point(host, 0.3).add(UP, card * 0.2), start.c().add(UP, card * 0.2), 0.8, false, start.c().add(UP, -unit * 0.7));
      heart = start.c().add(out, -unit * 0.9).add(UP, -unit * 0.7);
      nrm = UP.c().add(out, 0.75).add(k.dir(), 0.35).n();
      fans.push({ c: start, d: aim, n: nrm, l: host, m, heart });
    }
    add(m, host, start, q.p.c(), q.w, q.stray, heart, nrm);
  }
}

export interface Placed<T> { root: T; up: T; face: T; wide: number }

export function placeOnSpray<T>(sp: Spray, s: Kind, c: number, cnt: number, L: number, centred: boolean, r: () => number): Placed<T> {
  const C = sp.from.constructor as new (x?: number, y?: number, z?: number) => Vec;
  const v = (x = 0, y = 0, z = 0) => new C(x, y, z);
  const u = (a: number, b: number) => a + (b - a) * r();
  const rnd = () => v(u(-1, 1), u(-1, 1), u(-1, 1));
  const droop = s.droop ?? 0;
  const q = (c + u(0.15, 0.85)) / Math.max(1, cnt);
  const along = 0.1 + 0.85 * q;
  const sg = (c + sp.seed) % 2 ? 1 : -1;
  const base = s.card * SPRAY_CARD[0], grow = clamp(L - base, 0, base * 2.2), shrink = (base / (base + grow)) ** 0.7;
  const prof = 0.45 + 0.55 * Math.sin(Math.PI * clamp(along * 0.9 + 0.05, 0, 1));
  const lat = sg * u(0.1, 1) * Math.min(sp.wide, L * 1.1) * prof * shrink;
  const off = u(-1, 1) * Math.min(sp.thick, L * 0.45) * shrink;
  const mid = v().add(sp.from, 1 - along).add(sp.to, along).add(sp.side, lat).add(sp.face, off);
  mid.add(sp.out, -grow * 0.3);
  const fan = sg * u(0.4, 1.5) * (1.1 - along * 0.5);
  const up = sp.fwd.c().add(sp.side, fan).add(sp.face, u(-0.3, 0.4)).add(sp.out, 0.3);
  if (droop) up.y -= droop * u(0.5, 1.8) * 1.6;
  up.n();
  if (!droop && up.y < -0.6) { up.y = -0.6 + u(0, 0.3); up.n(); }
  const crosswise = r() < 0.28;
  const face = crosswise ? sp.side.c().mul(sg * 0.8).add(sp.out, 1).add(rnd(), 0.5) : sp.face.c().add(sp.out, 0.4).add(rnd(), 0.4);
  face.n();
  const root = centred ? mid : mid.add(up, -L * 0.3);
  return { root, up, face, wide: u(0.75, 1.0) } as unknown as Placed<T>;
}
