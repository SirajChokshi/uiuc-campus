
import { rngFrom } from '../../site.ts';
import type { Cells, Grown, Growth, Rect } from '../../realism/planting-grow.ts';
import { rect } from './atlas.ts';

type V = [number, number, number];
const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V): V => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const UP: V = [0, 1, 0];
const TAU = Math.PI * 2;

interface Level { sprays: number; spray: number; clumps: number; clump: number; core: number; canes: number; heads: number; head: number; parts: number }

export interface Hyd {
  seed: number;
  R: number; H: number; waist: number; lump: number;
  lift: number; deep: number; own: number;
  inner: number; outer: number; coreK: number; coreShade: number; clumpK: number;
  r: number; flat: number; sink: number; tilt: number; gap: number; low: number;
  under: number; crown: number; vary: number; open: number; hown: number;
  levels: Level[];
}

export const HYD: Hyd = {
  seed: 2207, R: 0.86, H: 1.42, waist: 0.4, lump: 0.4,
  lift: 0.55, deep: 0.7, own: 0.4,
  inner: 0.6, outer: 1.15, coreK: 0.72, coreShade: 0.5, clumpK: 0.86,
  r: 0.115, flat: 0.78, sink: -0.3, tilt: 0.35, gap: 2.5, low: 0.05,
  under: 0.7, crown: 1.1, vary: 0.08, open: 0.75, hown: 0.8,
  levels: [
    { sprays: 396, spray: 0.44, clumps: 60, clump: 0.5, core: 12, canes: 8, heads: 22, head: 1, parts: 6 },
    { sprays: 70, spray: 0.62, clumps: 40, clump: 0.72, core: 10, canes: 0, heads: 20, head: 1.2, parts: 2 },
    { sprays: 0, spray: 0.8, clumps: 26, clump: 0.95, core: 8, canes: 0, heads: 12, head: 1.4, parts: 1 },
  ],
};

class Mesh {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; tint: number[] = []; look: number[] = []; idx: number[] = [];
  r: () => number;
  constructor(seed: number) { this.r = rngFrom(seed); }
  u(a = 0, b = 1) { return a + (b - a) * this.r(); }
  rnd(k = 1): V { return [(this.r() - 0.5) * 2 * k, (this.r() - 0.5) * 2 * k, (this.r() - 0.5) * 2 * k]; }
  vert(p: V, n: V, q: Rect, s: number, t: number, g: V, paint: number, sway: number, open: number, gloss: number) {
    this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]);
    this.uv.push(q[0] + (q[2] - q[0]) * s, q[1] + (q[3] - q[1]) * t);
    this.tint.push(g[0], g[1], g[2], paint); this.look.push(sway, open, gloss);
    return this.pos.length / 3 - 1;
  }
  quad(a: number, b: number, c: number, d: number) { this.idx.push(a, b, c, a, c, d); }
  done(): Grown {
    const f = (a: number[]) => Float32Array.from(a);
    return { pos: f(this.pos), nor: f(this.nor), uv: f(this.uv), tint: f(this.tint), look: f(this.look), idx: Uint32Array.from(this.idx) };
  }
}

const aspect = (q: Rect) => (q[2] - q[0]) / (q[3] - q[1]);

function seats(P: Hyd, n: number): { d: V; k: number; spin: number; tone: number }[] {
  const r = rngFrom(P.seed + 99), u = (a: number, b: number) => a + (b - a) * r();
  const groups = Array.from({ length: 8 }, (_, i) => ({ a: (i / 8) * TAU + u(-0.3, 0.3), y: u(P.low + 0.15, 0.75) }));
  const out: { d: V; k: number; spin: number; tone: number }[] = [];
  for (let i = 0; out.length < n && i < n * 80; i++) {
    const g = groups[i % groups.length], loose = i % 3 === 2;
    const a = loose ? u(0, TAU) : g.a + u(-0.45, 0.45), y = clamp(loose ? u(P.low, 0.95) : g.y + u(-0.22, 0.22), P.low, 0.97), s = Math.sqrt(1 - y * y);
    const d: V = [Math.cos(a) * s, y, Math.sin(a) * s];
    if (out.some((o) => Math.hypot(o.d[0] - d[0], o.d[1] - d[1], o.d[2] - d[2]) * P.R < P.r * P.gap)) continue;
    out.push({ d, k: u(0.7, 1.3), spin: u(0, TAU), tone: u(1 - P.vary, 1 + P.vary) });
  }
  return out;
}

function build(cells: Cells, P: Hyd, l: number): Grown {
  const L = P.levels[l], m = new Mesh(P.seed), { R, H } = P, cy = H * P.waist, up = H - cy;
  const ph = [m.u(0, 6), m.u(0, 6), m.u(0, 6)];
  const lobes = Array.from({ length: 9 }, (_, i) => {
    const a = i * 2.39996 + ph[0], y = i === 0 ? 0.95 : 0.05 + 0.75 * ((i * 0.618) % 1), s = Math.sqrt(1 - y * y);
    return { d: [Math.cos(a) * s, y, Math.sin(a) * s] as V, k: m.u(0.6, 1.2) };
  });
  const lobe = (d: V) => { let b = 0; for (const o of lobes) b = Math.max(b, o.k * clamp((dot(o.d, d) - 0.55) / 0.45) ** 1.5); return b * 2 - 0.8; };
  const bump = (d: V) => 1 + P.lump * lobe(d) * 0.6;
  const at = (d: V, k = 1): V => {
    const b = bump(d) * k, y = d[1] >= 0 ? cy + d[1] * up * b : Math.max(0.02, cy + d[1] * (cy + 0.2 * H));
    const w = d[1] >= 0 ? 1 : 1 + d[1] * 0.35;
    return [d[0] * R * b * w, y, d[2] * R * b * w];
  };
  const out = (p: V): V => norm(add(norm([p[0] / R, Math.max(p[1] - cy * 0.7, -0.1) / up, p[2] / R]), [1.5 * P.lump * Math.sin(p[2] * 6 + ph[1] + p[1] * 3), 0.3, 1.5 * P.lump * Math.sin(p[0] * 6 + ph[0] - p[1] * 3)]));
  const openness = (p: V) => {
    const y = p[1] - cy, d = norm([p[0] / R, y / up, p[2] / R]), dep = Math.hypot(p[0] / R, Math.max(y, 0) / up, p[2] / R) / bump(d);
    return clamp(clamp((dep - 0.6) / 0.45) * clamp(0.5 + (p[1] / H) * 1.2) * (0.9 + lobe(d) * P.lump));
  };
  const dirs = (n: number, low: number) => Array.from({ length: n }, (_, i): V => {
    const y = clamp(low + ((1 - low) * (i + m.r())) / n, -1, 1), a = i * 2.39996 + m.u(-0.3, 0.3), s = Math.sqrt(1 - y * y);
    return [Math.cos(a) * s, y, Math.sin(a) * s];
  });
  const sway = (p: V, t: number) => 0.025 * (0.35 + 0.65 * t) * clamp(0.3 + p[1] * 1.2, 0.3, 1.3) + 0.0005;

  const leafCard = (q: Rect, o: V, dir: V, size: number, face: V, dark: number) => {
    const d = norm(dir), len = size / Math.max(1, aspect(q));
    let s = cross(d, face);
    if (dot(s, s) < 1e-4) s = cross(d, Math.abs(d[1]) < 0.9 ? UP : [1, 0, 0]);
    s = norm(s);
    const f = cross(s, d), half = (len * aspect(q)) / 2, flip = m.r() < 0.5;
    const k = m.u(0.88, 1.12), w = m.u(-0.06, 0.06), g: V = [k * (1 + w), k, k * (1 - w)], base = m.pos.length / 3;
    for (let i = 0; i < 2; i++) for (const x of [-1, 1]) {
      const p = add(add(o, d, len * i), s, x * half), vol = out(p), op = openness(p);
      const n = dot(f, vol) < 0 ? mul(f, -1) : f, sh = (P.inner + (P.outer - P.inner) * op) * (dark + (1 - dark) * i);
      m.vert(p, norm(mix(vol, n, P.own)), q, (flip ? -x : x) * 0.5 + 0.5, 1 - i, mul(g, sh), 0, sway(p, i), op, 0.3);
    }
    m.quad(base, base + 1, base + 3, base + 2);
  };

  const bark = cells.bark;
  for (const d of dirs(L.canes, -0.1)) {
    const a: V = [d[0] * 0.12, -0.02, d[2] * 0.12], b = at(d, 0.75), ax = norm(add(b, a, -1)), s = norm(cross(ax, [0.2, 0.1, 1])), t = cross(ax, s), base = m.pos.length / 3;
    for (let i = 0; i <= 4; i++) {
      const n = add(mul(s, Math.cos((i / 4) * TAU)), t, Math.sin((i / 4) * TAU));
      m.vert(add(a, n, 0.026), n, bark, i / 4, 1, [0.85, 0.85, 0.85], 0, -0.0005, 0.4, 0);
      m.vert(add(b, n, 0.008), n, bark, i / 4, 0, [0.85, 0.85, 0.85], 0, -0.0005, 0.4, 0);
      if (i) { const e = base + i * 2; m.idx.push(e - 2, e, e + 1, e - 2, e + 1, e - 1); }
    }
  }

  const core = cells.herb_core, nu = L.core, nv = Math.max(3, nu >> 1);
  const cpt = (i: number, j: number): V => {
    const e = -0.3 + (j / nv) * (Math.PI / 2 + 0.3), a = (i / nu) * TAU, p = at([Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)], P.coreK);
    return j === 0 ? [p[0] * 0.6, 0, p[2] * 0.6] : p;
  };
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const ou = m.u(0.01, 0.48), ov = m.u(0.01, 0.48);
    const k = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => { const p = cpt(i + a, j + b); return m.vert(p, out(p), core, ou + a * 0.5, ov + b * 0.5, [P.coreShade, P.coreShade, P.coreShade], 0, 0.0005, openness(p) * 0.8, 0.1); });
    m.quad(k[0], k[1], k[2], k[3]);
  }

  const A = rect('hyd_a'), M = rect('hyd_m');
  const all = seats(P, P.levels[0].heads), mine = Array.from({ length: Math.min(L.heads, all.length) }, (_, i) => all[l === 0 ? i : Math.floor((i * all.length) / L.heads)]);
  const heads = mine.map((S) => at(S.d, 1.0));
  const clear = (p: V) => { let k = 0; for (const h of heads) k = Math.max(k, 1 - Math.hypot(p[0] - h[0], p[1] - h[1], p[2] - h[2]) / (P.r * 2.4 * L.head)); return clamp(k * 1.5); };
  for (const d of dirs(L.clumps, -0.35)) {
    const p0 = at(d, P.clumpK * m.u(0.93, 1.05)), p = add(p0, d, -0.1 * clear(p0)), n = norm(add(out(p), m.rnd(0.35)));
    let t = norm(add(UP, n, -n[1])); if (Math.abs(n[1]) > 0.97) t = norm([m.u(-1, 1), 0, 1]);
    const dir = norm(add(t, m.rnd(0.4))), size = L.clump * m.u(0.85, 1.15);
    leafCard(M, add(p, dir, -size / Math.max(1, aspect(M)) / 2), dir, size, n, 0.95);
  }
  for (const d of dirs(L.sprays, -0.35)) {
    const size = L.spray * m.u(0.8, 1.2), tip0 = at(d, m.u(0.97, 1.06)), tip = at(d, m.u(0.92, 1.1) - 0.22 * clear(tip0)), n = out(tip);
    let t = norm(add(mul(UP, P.lift), m.rnd(0.8))); t = norm(add(t, n, -dot(t, n)));
    const dir = norm(mix(n, t, m.u(0.35, 0.8))), len = size / Math.max(1, aspect(A));
    leafCard(A, add(tip, dir, -len * P.deep), dir, size, norm(add(n, m.rnd(0.4))), 0.8);
  }

  const fl = [rect('fl0'), rect('fl1')], small = rect('fl2'), heart = rect('flm');
  const petal = (c: V, axis: V, body: V, tone: number, hue: number) => (p: V, n: V, q: Rect, s: number, t: number) => {
    const rel = add(p, c, -1), h = dot(rel, axis) / P.r, lit = clamp(0.5 + 0.35 * n[1] + 0.4 * h);
    const g = tone * (P.under + (P.crown - P.under) * lit);
    return m.vert(p, norm(mix(body, n, P.hown)), q, s, t, [g * (1 + hue), g, g * (1 - hue)], 0.85 - Math.abs(hue) * 0.6, 0.02, P.open * (0.7 + 0.3 * lit), 0.05);
  };
  for (let i = 0; i < mine.length; i++) {
    const S = mine[i];
    const hr = P.r * S.k * L.head, body = out(at(S.d));
    const axis = norm(add(mix(norm(S.d), UP, P.tilt * m.u(0.5, 1.5)), m.rnd(0.2)));
    const c = add(at(S.d, 1.0), S.d, -hr * P.sink);
    const hue = m.u(-0.3, 0.3), flat = P.flat * m.u(0.8, 1.2), put = petal(c, axis, body, S.tone, hue);
    const s0 = norm(cross(axis, Math.abs(axis[1]) < 0.95 ? UP : [1, 0, 0])), t0 = cross(axis, s0);
    const X = norm(add(mul(s0, Math.cos(S.spin)), t0, Math.sin(S.spin))), Y = cross(axis, X);
    const wide = m.u(0.78, 1.25);
    const on = (th: number, phi: number, k = 1): [V, V] => {
      const ct = Math.cos(th), st = Math.sin(th), x = Math.cos(phi), y = Math.sin(phi);
      const off = add(add(mul(axis, ct * flat), X, st * x * wide), Y, (st * y) / wide);
      return [add(c, off, hr * k), norm(add(add(mul(axis, ct / P.flat), X, st * x), Y, st * y))];
    };
    const patch = (q: Rect, p: V, n: V, size: number, face: V) => {
      const f = norm(face), a0 = norm(cross(f, Math.abs(f[1]) < 0.95 ? UP : [1, 0, 0])), b0 = cross(f, a0), roll = m.u(0, TAU);
      const A2 = add(mul(a0, Math.cos(roll)), b0, Math.sin(roll)), B2 = cross(f, A2), h = size / 2, base = m.pos.length / 3;
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const o = add(add(p, A2, x * h), B2, y * h * 0.9);
        put(o, norm(add(add(n, A2, x * 0.35), B2, y * 0.35)), q, (x + 1) / 2, (1 - y) / 2);
      }
      m.quad(base, base + 1, base + 2, base + 3);
    };
    if (L.parts >= 5) {
      const st = cells.stem, foot = add(c, axis, -hr * 2.2), b0 = m.pos.length / 3;
      for (const [o, w] of [[foot, 0.012], [c, 0.008]] as [V, number][]) for (const x of [-1, 1]) m.vert(add(o, X, x * w), body, st, 0.25, 0.5, [0.7, 0.7, 0.7], 0, 0.02, 0.5, 0);
      m.quad(b0, b0 + 1, b0 + 3, b0 + 2);
      const [top, tn] = on(0, 0, 0.8), ti = put(top, tn, heart, 0.5, 0.5), ring: number[] = [];
      for (let e = 0; e < 6; e++) {
        const phi = (e / 6) * TAU, [p, n] = on(1.75, phi, 0.78 * m.u(0.9, 1.1));
        ring.push(put(p, n, heart, 0.5 + 0.45 * Math.cos(phi), 0.5 + 0.45 * Math.sin(phi)));
      }
      for (let e = 0; e < 6; e++) m.idx.push(ti, ring[e], ring[(e + 1) % 6]);
      const [tp, tnn] = on(0.15, 0, 0.9);
      patch(fl[i % 2], tp, tnn, hr * 1.9, axis);
      const sides = L.parts - 1;
      for (let e = 0; e < sides; e++) {
        const phi = (e / sides) * TAU + m.u(-0.4, 0.4), [p, n] = on(m.u(1.05, 1.45), phi, m.u(0.75, 0.9));
        patch(e % 2 ? small : fl[(i + e) % 2], p, n, hr * m.u(1.25, 1.5), norm(add(n, axis, 0.15)));
      }
    } else if (L.parts === 2) {
      const [tp] = on(0, 0, 0.4);
      patch(fl[i % 2], tp, axis, hr * 2.3, axis);
      const side = norm(add(body, axis, -dot(body, axis) * 0.6));
      patch(fl[(i + 1) % 2], add(c, axis, hr * 0.2), norm(mix(side, axis, 0.5)), hr * 2.0, side);
    } else {
      patch(fl[i % 2], add(c, axis, hr * 0.3), axis, hr * 2.3, norm(mix(axis, body, 0.5)));
    }
  }
  return m.done();
}

export function hydrangea(cells: Cells, P: Hyd = HYD): Growth {
  return { kind: 'hydrangea', lods: [0, 1, 2].map((l) => build(cells, P, l)) };
}
