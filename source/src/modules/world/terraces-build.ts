import type { XZ } from '../../core/data.ts';
import type { Out } from './build-roads.ts';
import { PATH_Y, type Street } from './layout.ts';
import type { Mesh } from './mesh.ts';
import { L } from './surfaces.ts';
import { bankAt, hasBank, levelAt, runEnd, runTop, type Built, type Terraces } from './terraces.ts';
import { hash2, lerp, noise } from './util.ts';
import { edgeSeed } from './place-seed.ts';

const SOFT = 1, PATH = 3;
const CHEEK = 0.2, IRON = 0x34373a;

function stations(b: Built, a: number, c: number, step: number) {
  const out = [a], Ln = b.st.e.line, marks = [a, ...Array.from(Ln.s).filter((s) => s > a + 0.1 && s < c - 0.1), c];
  for (let i = 1; i < marks.length; i++) {
    const n = Math.max(1, Math.ceil((marks[i] - marks[i - 1]) / step - 0.05));
    for (let k = 1; k <= n; k++) out.push(lerp(marks[i - 1], marks[i], k / n));
  }
  return out;
}
function across(b: Built, s: number): XZ {
  const Ln = b.st.e.line, p = Ln.at(Math.max(0, s - 0.3)), q = Ln.at(Math.min(Ln.len, s + 0.3)), dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz);
  return l < 1e-4 ? [-p[3], p[2]] : [-dz / l, dx / l];
}
function frame(b: Built, s: number) {
  const Ln = b.st.e.line, p = Ln.at(s), n = across(b, s);
  return (o: number): XZ => [p[0] + n[0] * o, p[1] + n[1] * o];
}
const P3 = (p: XZ, y: number) => [p[0], y, p[1]];

function top(g: Mesh, a: number[], b: number[], c: number[], d: number[], uv: number[]) {
  const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = (Math.hypot(nx, ny, nz) || 1) * (ny < 0 ? -1 : 1);
  nx /= l; ny /= l; nz /= l;
  const i = g.v(a[0], a[1], a[2], nx, ny, nz, uv[0], uv[1]);
  g.v(b[0], b[1], b[2], nx, ny, nz, uv[2], uv[3]); g.v(c[0], c[1], c[2], nx, ny, nz, uv[4], uv[5]); g.v(d[0], d[1], d[2], nx, ny, nz, uv[6], uv[7]);
  g.up(i, i + 1, i + 2); g.up(i, i + 2, i + 3);
}
const world = (...p: number[][]) => p.flatMap((q) => [q[0], q[2]]);
function face(g: Mesh, a: XZ, b: XZ, lo0: number, lo1: number, hi0: number, hi1: number, nx: number, nz: number, u = 0) {
  const w = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (w < 1e-3) return;
  const from = g.n, du = (p: XZ) => u + (p === a ? 0 : w);
  g.faceTo(P3(a, lo0), P3(b, lo1), P3(b, hi1), P3(a, hi0), nx, 0, nz);
  if (g.n === from) return;
  for (let k = from; k < g.n; k++) {
    const first = Math.abs(g.pos[k * 3] - a[0]) + Math.abs(g.pos[k * 3 + 2] - a[1]) < 1e-6;
    g.uv[k * 2] = du(first ? a : b); g.uv[k * 2 + 1] = g.pos[k * 3 + 1];
  }
}

function joined(T: Terraces, b: Built, p: XZ, y: number) {
  return T.lift(p[0], p[1], b.t.at(p[0], p[1])) && T.hit !== b && !T.banked && T.y > y - 0.12;
}

const liftOf = (st: Street) => PATH_Y + (st.e.hw > 1.5 ? 0.004 : 0) + (st.s.layer === L.pavers ? 0.003 : 0);
const tone = (x: number, z: number) => 0.88 + 0.18 * noise(x / 90, z / 90, 3) + 0.08 * noise(x / 23, z / 23, 4);

const surface = (b: Built, s: number, g: number) => Math.max(g, levelAt(b, s));

function turf(o: Out, q: number[][]) {
  const [x, , z] = q[2], lawn = o.lawn?.(x, z);
  o.g.use(L.grass, lawn ?? 0xffffff, lawn === undefined ? tone(x, z) : 1, SOFT);
  top(o.g, q[0], q[1], q[2], q[3], world(...q));
}

function sides(o: Out, T: Terraces, b: Built, a: number, c: number, lift: number) {
  const g = o.g, hw = b.st.e.hw, ss = stations(b, a, c, o.lod ? 3 : 1), t = b.t;
  const G = (p: XZ) => t.at(p[0], p[1]);
  for (const d of [-1, 1]) {
    const F = ss.map((s) => frame(b, s)), E = F.map((q) => q(d * hw));
    if (o.lod === 0 && !b.bank[d > 0 ? 1 : 0].some((w) => w > 0)) continue;
    const Y = E.map((p, i) => surface(b, ss[i], G(p)) - 0.02 + lift);
    const toe = (i: number) => { const q = F[i](d * (hw + bankAt(b, ss[i], d))); return P3(q, G(q) - 0.03); };
    for (let i = 0; i + 1 < ss.length; i++) {
      const A = E[i], B = E[i + 1], ga = G(A), gb = G(B);
      if (Math.max(Y[i] - ga, Y[i + 1] - gb) < lift + 0.02) continue;
      const banked = hasBank(b, d, ss[i]) && hasBank(b, d, ss[i + 1]);
      if (!banked && o.lod === 0) continue;
      if (banked) { turf(o, [P3(A, Y[i] - 0.012), P3(B, Y[i + 1] - 0.012), toe(i + 1), toe(i)]); continue; }
      const mid = (ss[i] + ss[i + 1]) / 2, n = across(b, mid);
      if (joined(T, b, frame(b, mid)(d * (hw + 0.25)), levelAt(b, mid))) continue;
      g.use(L.concrete, 0xffffff, 0.82, PATH);
      face(g, A, B, Math.min(ga, Y[i]) - 0.15, Math.min(gb, Y[i + 1]) - 0.15, Y[i], Y[i + 1], n[0] * d, n[1] * d, ss[i]);
    }
  }
}

function flight(o: Out, T: Terraces, b: Built) {
  const f = b.flight, st = b.st, g = o.g, hw = st.e.hw, lift = liftOf(st) + 0.006, t = b.t;
  const S = (u: number) => (f.up > 0 ? b.s0 + u : b.s1 - u);
  const F = (u: number) => frame(b, S(u));
  const back = (u: number): XZ => { const p = st.e.line.at(S(u)); return [-p[2] * f.up, -p[3] * f.up]; };
  const layer = st.s.layer === L.sidewalk ? L.concrete : st.s.layer;
  const under = (p: XZ, y: number) => Math.max(y, t.at(p[0], p[1]) + 0.012) + lift;
  const slab = (u0: number, u1: number, y: number, level: boolean) => {
    const ss = level ? [u0, u1] : stations(b, Math.min(S(u0), S(u1)), Math.max(S(u0), S(u1)), 1).map((s) => Math.abs(s - S(0)));
    for (let i = 0; i + 1 < ss.length; i++) {
      const A = F(ss[i]), B = F(ss[i + 1]), h = (p: XZ) => P3(p, (level ? y + lift : under(p, y)));
      const q = [h(A(-hw)), h(A(hw)), h(B(hw)), h(B(-hw))];
      top(g, q[0], q[1], q[2], q[3], [-hw, ss[i], hw, ss[i], hw, ss[i + 1], -hw, ss[i + 1]]);
    }
  };
  if (o.lod > 0) {
    g.use(layer, st.s.tint, 1, PATH);
    const ss = stations(b, b.s0, b.s1, 3);
    const V = (s: number, k: number) => P3(frame(b, s)(k * hw), levelAt(b, s) + lift);
    for (let i = 0; i + 1 < ss.length; i++) top(g, V(ss[i], -1), V(ss[i], 1), V(ss[i + 1], 1), V(ss[i + 1], -1), [-hw, ss[i], hw, ss[i], hw, ss[i + 1], -hw, ss[i + 1]]);
    if (o.lod < 2) sides(o, T, b, b.s0, b.s1, lift);
    return;
  }
  const flat = (i: number) => (i ? runTop(f.runs[i - 1]) : f.lo);
  f.runs.forEach((r, i) => {
    const before = i ? runEnd(f.runs[i - 1]) : 0;
    if (r.from - before > 0.02) { g.use(layer, st.s.tint, 0.97, PATH); slab(before, r.from, flat(i), false); }
    cheek(o, T, b, before, r.from, flat(i), lift, false);
    for (let k = 0; k < r.n; k++) {
      const u = r.from + k * r.going, lo = r.y + k * r.rise, hi = lo + r.rise, A = F(u), n = back(u);
      g.use(layer, st.s.tint, 0.66, PATH);
      face(g, A(-hw), A(hw), lo + lift - 0.02, lo + lift - 0.02, hi + lift, hi + lift, n[0], n[1]);
      if (k === r.n - 1) break;
      g.use(layer, st.s.tint, 1.1, PATH); slab(u, u + 0.05, hi, true);
      g.use(layer, st.s.tint, 0.9 + 0.08 * hash2(k, edgeSeed(st.e), 5), PATH); slab(u + 0.05, u + r.going, hi, true);
      for (const d of [-1, 1]) if (hasBank(b, d, S(u))) {
        const N = across(b, S(u));
        g.use(layer, st.s.tint, 0.8, PATH);
        face(g, A(d * hw), F(u + r.going)(d * hw), hi - r.rise - 0.15, hi - 0.2, hi + lift, hi + lift, N[0] * d, N[1] * d);
      }
    }
    cheek(o, T, b, r.from, runEnd(r), 0, lift, true, r.y + r.rise, runTop(r));
    if (f.rail && r.n >= 2) for (const d of [-1, 1]) {
      const m = o.s.metal(IRON), off = d * (hw - 0.12), H = (u: number, y: number) => P3(F(u)(off), y + lift);
      const ua = r.from + r.going * 0.4, ub = runEnd(r) + 0.1, ya = r.y + r.rise, yb = runTop(r);
      m.tube(H(ua, ya), H(ua, ya + 0.9), 0.025, 4); m.tube(H(ub, yb), H(ub, yb + 0.9), 0.025, 4);
      if (runEnd(r) - r.from > 3) { const k = Math.floor(r.n / 2), um = r.from + (k + 0.5) * r.going, ym = r.y + (k + 1) * r.rise; m.tube(H(um, ym), H(um, lerp(ya, yb, (um - ua) / (ub - ua)) + 0.9), 0.025, 4); }
      m.tube(H(ua, ya + 0.9), H(ub, yb + 0.9), 0.028, 6);
      m.tube(H(ua - 0.15, ya + 0.9), H(ua, ya + 0.9), 0.028, 6); m.tube(H(ub, yb + 0.9), H(ub + 0.15, yb + 0.9), 0.028, 6);
    }
  });
  const last = f.runs[f.runs.length - 1];
  if (f.len - runEnd(last) > 0.02) { g.use(layer, st.s.tint, 0.97, PATH); slab(runEnd(last), f.len, f.hi, false); }
  cheek(o, T, b, runEnd(last), f.len, f.hi, lift, false);
  sides(o, T, b, b.s0, b.s1, lift);
}

function cheek(o: Out, T: Terraces, b: Built, u0: number, u1: number, y: number, lift: number, sloped: boolean, ya = y, yb = y) {
  if (u1 - u0 < 0.05) return;
  const f = b.flight, g = o.g, hw = b.st.e.hw, t = b.t, S = (u: number) => (f.up > 0 ? b.s0 + u : b.s1 - u);
  const n = sloped ? 1 : Math.max(1, Math.ceil((u1 - u0) / 0.6)), up = 0.08;
  for (const d of [-1, 1]) for (let i = 0; i < n; i++) {
    if (hasBank(b, d, S(lerp(u0, u1, (i + 0.5) / n)))) {
      if (sloped) break;
      const p = lerp(u0, u1, i / n), q = lerp(u0, u1, (i + 1) / n), A = frame(b, S(p))(d * hw), B = frame(b, S(q))(d * hw), N = across(b, S(p));
      g.use(L.concrete, 0xffffff, 0.8, PATH);
      face(g, A, B, y - 0.3, y - 0.3, y + lift, y + lift, N[0] * d, N[1] * d, p);
      continue;
    }
    const p = lerp(u0, u1, i / n), q = lerp(u0, u1, (i + 1) / n), A = frame(b, S(p)), B = frame(b, S(q)), N = across(b, S((p + q) / 2));
    const ha = lerp(ya, yb, i / n) + lift, hb = lerp(ya, yb, (i + 1) / n) + lift;
    const a0 = A(d * hw), b0 = B(d * hw), a1 = A(d * (hw + CHEEK)), b1 = B(d * (hw + CHEEK));
    const ga = t.at(a1[0], a1[1]), gb = t.at(b1[0], b1[1]);
    if (!sloped && Math.max(ha - ga, hb - gb) < lift + 0.04) continue;
    if (joined(T, b, frame(b, S((p + q) / 2))(d * (hw + 0.15)), (ha + hb) / 2 - lift)) continue;
    const nx = N[0] * d, nz = N[1] * d, k = [P3(a0, ha + up), P3(a1, ha + up), P3(b1, hb + up), P3(b0, hb + up)];
    g.use(L.concrete, 0xf4f0e8, 1.02, PATH); top(g, k[0], k[1], k[2], k[3], world(...k));
    g.use(L.concrete, 0xf4f0e8, 0.8, PATH);
    face(g, a1, b1, Math.min(ga, ha) - 0.2, Math.min(gb, hb) - 0.2, ha + up, hb + up, nx, nz, p);
    face(g, a0, b0, ha - (sloped ? 0.25 : 0.02), hb - (sloped ? 0.25 : 0.02), ha + up, hb + up, -nx, -nz, p);
    const walled = (j: number) => j >= 0 && j < n && !hasBank(b, d, S(lerp(u0, u1, (j + 0.5) / n)));
    if (!walled(i - 1)) face(g, a0, a1, Math.min(ga, ha) - 0.2, Math.min(ga, ha) - 0.2, ha + up, ha + up, A(0)[0] - B(0)[0], A(0)[1] - B(0)[1]);
    if (!walled(i + 1)) face(g, b0, b1, Math.min(gb, hb) - 0.2, Math.min(gb, hb) - 0.2, hb + up, hb + up, B(0)[0] - A(0)[0], B(0)[1] - A(0)[1]);
  }
}

export function buildTerrace(o: Out, T: Terraces, st: Street, s0: number, s1: number, rest: (a: number, b: number) => void) {
  const b = T.on(st)!;
  if (o.lod === 2 && st.e.hw < 1.2) return;
  const a = Math.max(s0, b.s0), c = Math.min(s1, b.s1);
  if (c - a < 0.02) { rest(s0, s1); return; }
  if (a - s0 > 0.05) rest(s0, a);
  if (a - b.s0 < 0.05) flight(o, T, b);
  if (s1 - c > 0.05) rest(c, s1);
}

interface Faces { up(a: number[], b: number[], c: number[], d: number[]): void }

export function terraceFaces(b: Built, s: Faces) {
  const st = b.st, hw = st.e.hw, t = b.t, f = b.flight, lift = PATH_Y;
  const ss = [...new Set([...f.path.map(([u]) => Math.round((f.up > 0 ? b.s0 + u : b.s1 - u) * 1000) / 1000), ...stations(b, b.s0, b.s1, 2)])].sort((p, q) => p - q);
  const row = (q: number) => {
    const F = frame(b, q);
    const V = (o: number) => { const p = F(o); return P3(p, surface(b, q, t.at(p[0], p[1])) + lift); };
    const side = (d: number, e: number[]) => {
      const drop = e[1] - t.at(e[0], e[2]), w = Math.max(bankAt(b, q, d), Math.min(0.5, 0.15 + Math.max(0, drop) * 0.5)), p = F(d * (hw + w));
      return P3(p, t.at(p[0], p[1]) - 0.08);
    };
    const A = V(-hw), B = V(hw);
    return [side(-1, A), A, B, side(1, B)];
  };
  let R = row(ss[0]);
  for (let i = 1; i < ss.length; i++) {
    if (ss[i] - ss[i - 1] < 0.02) continue;
    const Q = row(ss[i]);
    for (let k = 0; k < 3; k++) s.up(R[k], R[k + 1], Q[k + 1], Q[k]);
    R = Q;
  }
}
