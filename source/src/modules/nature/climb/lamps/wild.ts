
import { rngFrom } from '../../site.ts';
import type { Grown } from '../../realism/planting-grow.ts';
import { Mesh, TAU, UP, add, along, arc, clamp, heading, mix, norm, type Foliage, type V } from './mesh.ts';

const by = <T>(l: number, ...v: T[]) => v[Math.min(l, v.length - 1)];
const rand = (seed: number) => { const r = rngFrom(seed); return (a = 0, b = 1) => a + (b - a) * r(); };

interface Cane { pts: V[]; r: number; twigs: V[][]; tone: number }

function canes(seed: number, n: number, R: number, H: number, arch: number, twigs: number, spread = 0.12): Cane[] {
  const u = rand(seed), out: Cane[] = [];
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + u(-0.4, 0.4), c = Math.cos(a), s = Math.sin(a);
    const f = i === 0 ? u(0.15, 0.3) : 0.5 + 0.5 * ((i * 0.618) % 1);
    const reach = R * f, top = H * (1 - 0.45 * f * f) * u(0.85, 1.05);
    const foot: V = [c * R * spread * u(0.3, 1), -0.05, s * R * spread * u(0.3, 1)];
    const tip: V = [c * reach, top, s * reach];
    const pull: V = [c * reach * (0.6 - 0.25 * arch), top * (0.65 + 0.55 * arch), s * reach * (0.6 - 0.25 * arch)];
    const pts = arc(foot, pull, tip, 8), tw: V[][] = [];
    for (let j = 0; j < twigs; j++) {
      const t = 0.25 + (0.65 * (j + u(0.2, 0.8))) / twigs, o = along(pts, t), b = a + (j % 2 ? 1 : -1) * u(0.6, 1.5), L = R * u(0.35, 0.6);
      const e = add(o, norm([Math.cos(b), u(0.3, 0.8), Math.sin(b)]), L);
      tw.push(arc(o, add(mix(o, e, 0.5), UP, L * 0.2), e, 2));
    }
    out.push({ pts, r: u(0.8, 1.2), twigs: tw, tone: u(0.9, 1.1) });
  }
  return out;
}

const thin = (pts: V[], n: number) => Array.from({ length: n + 1 }, (_, i) => along(pts, i / n));
const tint = (g: V, k: number): V => [g[0] * k, g[1] * k, g[2] * k];

export function wildShrub(F: Foliage, l: number): Grown {
  const R = 0.55, H = 1.0, cs = canes(3101, 7, R * 1.05, H * 0.95, 0.6, 2, 0.25), m = new Mesh(F, 3102);
  m.sway = 0.03; m.gloss = 0.3; m.inner = 0.8; m.outer = 1.12; m.gain = [0.84, 0.96, 0.86];
  m.out = (p) => norm([p[0] / R, (p[1] - H * 0.3) / H + 0.35, p[2] / R]);
  m.open = (p) => clamp(0.45 + 0.55 * Math.hypot(p[0] / R, Math.max(0, p[1] - 0.3) / H, p[2] / R));
  m.give = (p) => clamp(0.15 + p[1] / H);
  const leaves = [F.small, F.herb, F.small, F.herb, F.lance];
  for (const [i, c] of cs.entries()) {
    if (l === 0) {
      m.tube(thin(c.pts, 3), 0.011 * c.r, 0.003, 3, true, [0.75, 0.7, 0.64]);
      for (const t of c.twigs) m.tube([t[0], t[2]], 0.0045, 0.0015);
    } else if (l === 1 && i < 6) m.tube(thin(c.pts, 2), 0.014 * c.r, 0.004);
    else if (l === 2 && i < 3) m.tube([c.pts[0], along(c.pts, 0.6)], 0.016, 0.006);
    const g = () => tint(m.vary(0.12, 0.08), c.tone);
    if (l === 2) {
      const o = along(c.pts, 0.75), h = heading(c.pts, 0.75);
      m.patch(F.small, o, norm(add(h, m.rnd(0.3))), 0.5, norm(add(m.out(o), m.rnd(0.4))), { gain: g() });
      m.patch(F.herb, along(c.pts, 0.45), h, 0.45, norm(add([-o[2], 0.3, o[0]], m.rnd(0.3))), { gain: g() });
      continue;
    }
    const shoots: [V[], number][] = [[c.pts, 1], ...c.twigs.map((t): [V[], number] => [t, 0.85])];
    for (const [k, [pts, w]] of shoots.entries()) {
      const n = k ? by(l, 4, 1) : by(l, 9, 3);
      for (let j = 0; j < n; j++) {
        const t = (k ? 0.2 : 0.12) + ((k ? 0.8 : 0.88) * (j + m.u(0.2, 0.8))) / n;
        const o = along(pts, t), h = heading(pts, t), side = norm(m.rnd(1));
        const dir = norm(add(mix(h, side, 0.6), UP, 0.1)), q = m.pick(leaves);
        const size = by(l, 0.3, 0.42) * w * m.u(0.8, 1.2) * m.scale(q);
        m.spray(q, add(o, dir, -0.02), dir, size, norm(add(m.out(o), m.rnd(0.7))), { gain: g() });
      }
    }
  }
  return m.done();
}

export function wildThicket(F: Foliage, l: number): Grown {
  const R = 1.3, H = 2.5, cs = canes(4201, 7, R * 0.8, H * 0.88, 0.6, 2, 0.3), u = rand(4203), m = new Mesh(F, 4202);
  const masses: { c: V; r: number; h: number; tone: number }[] = [];
  for (const c of cs) masses.push({ c: along(c.pts, u(0.7, 0.92)), r: u(0.58, 0.72), h: u(0.55, 0.7), tone: c.tone * 1.04 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + u(-0.3, 0.3), d = R * u(0.5, 0.75);
    masses.push({ c: [Math.cos(a) * d, H * u(0.3, 0.55), Math.sin(a) * d], r: u(0.55, 0.7), h: u(0.55, 0.7), tone: u(0.9, 1.05) });
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.4 + u(-0.3, 0.3), d = R * u(0.4, 0.7);
    masses.push({ c: [Math.cos(a) * d, H * u(0.12, 0.22), Math.sin(a) * d], r: u(0.45, 0.58), h: u(0.3, 0.4), tone: u(0.84, 0.96) });
  }
  m.sway = 0.035; m.gloss = 0.3; m.inner = 0.66; m.outer = 1.15; m.gain = [0.82, 0.95, 0.85];
  m.out = (p) => norm([p[0] / R, (p[1] - H * 0.3) / H + 0.3, p[2] / R]);
  m.open = (p) => {
    let deep = 0;
    for (const q of masses) deep = Math.max(deep, 1 - Math.hypot((p[0] - q.c[0]) / q.r, (p[1] - q.c[1]) / q.h, (p[2] - q.c[2]) / q.r));
    const outer = Math.hypot(p[0] / R, Math.max(0, p[1] - H * 0.35) / (H * 0.65), p[2] / R);
    return clamp((1 - deep * 1.3) * clamp(0.4 + outer * 0.7) * clamp(0.5 + p[1] / H));
  };
  m.give = (p) => clamp(0.1 + (p[1] / H) * 1.1);
  for (const [i, c] of cs.entries()) {
    if (l === 0) m.tube(thin(c.pts, 2), 0.024 * c.r, 0.006);
    else if (l === 1 && i < 4) m.tube([c.pts[0], along(c.pts, 0.8)], 0.026 * c.r, 0.008);
    else if (l === 2 && i < 3) m.tube([c.pts[0], along(c.pts, 0.7)], 0.03, 0.012);
  }
  const leaves = [F.small, F.herb, F.small, F.lance, F.herb, F.small];
  for (const q of masses) {
    const o = norm([q.c[0], 0.2, q.c[2]]);
    if (l === 2) {
      m.patch(F.small, q.c, norm(add(UP, m.rnd(0.5))), q.r * 2.5, norm(add(o, m.rnd(0.6))), { gain: tint(m.vary(0.1, 0.06), q.tone) });
      continue;
    }
    const n = by(l, 12, 5);
    for (let j = 0; j < n; j++) {
      const g = tint(m.vary(0.12, 0.08), q.tone);
      const a = m.u(0, TAU), y = m.u(-0.8, 1), s = Math.sqrt(1 - y * y), d = norm(add([Math.cos(a) * s, y, Math.sin(a) * s], o, 0.45));
      if (j === 0) { m.patch(F.small, q.c, norm(add(UP, m.rnd(0.6))), q.r * by(l, 1.8, 2.2), norm(add(o, m.rnd(0.5))), { gain: tint(g, 0.85) }); continue; }
      const k = m.u(0.3, 0.8), p: V = [q.c[0] + d[0] * q.r * k, Math.max(0.1, q.c[1] + d[1] * q.h * k), q.c[2] + d[2] * q.r * k];
      const dir = norm(add(mix(d, UP, m.u(0.1, 0.5)), m.rnd(0.4)));
      const face = norm(add(mix(norm([d[0], 0.2, d[2]]), UP, m.u(0, 0.4)), m.rnd(0.55)));
      const cell = m.pick(leaves), size = by(l, 0.72, 1.0) * m.u(0.8, 1.2) * m.scale(cell);
      m.spray(cell, add(p, dir, -size * 0.5), dir, size, face, { gain: g });
    }
  }
  return m.done();
}

export function wildDrape(F: Foliage, l: number): Grown {
  const W = 1.1, D = 1.8, u = rand(5301), m = new Mesh(F, 5302);
  const ph = [u(0, TAU), u(0, TAU), u(0, TAU)];
  const noise = (x: number, y: number) => Math.sin(x * 2.1 + y * 1.7 + ph[0]) * 0.5 + Math.sin(x * 4.3 - y * 3.1 + ph[1]) * 0.3 + Math.sin(x * 8.1 + y * 5.7 + ph[2]) * 0.2;
  const strands = Array.from({ length: 7 }, (_, i) => ({ x: -W * 0.85 + ((i + u(0.15, 0.85)) / 7) * 1.7 * W, len: D * u(0.45, 0.85), w: u(0.4, 0.6), drift: u(-0.2, 0.2) }));
  strands[2].len = D; strands[5].len = D * 0.92;
  const reach = (x: number) => {
    let v = 0.8;
    for (const s of strands) v = Math.max(v, s.len * Math.exp(-(((x - s.x) / s.w) ** 2)));
    return v * clamp(1.4 - (Math.abs(x) / W) ** 3 * 0.8);
  };
  const crown = (x: number) => (0.06 + 0.3 * clamp(0.45 + noise(x * 1.7, 1))) * clamp(1.3 - (Math.abs(x) / W) ** 2);
  const bulge = (x: number, y: number) => 0.1 + 0.25 * clamp(0.5 + noise(x, y)) * clamp(1 + y / D) + 0.12 * clamp(1 + y * 2.5);
  m.sway = 0.02; m.gloss = 0.3; m.inner = 0.85; m.outer = 1.2; m.gain = [0.9, 1.02, 0.9];
  m.out = (p) => norm([p[0] * 0.25, 0.45 + clamp(1 + p[1] * 2) * 0.6, -1]);
  m.open = (p) => clamp(0.55 - p[2] * 1.5 + Math.max(0, p[1]));
  m.give = (p) => clamp(0.2 - p[1] / D);
  const tone = (x: number, y: number): V => { const k = m.u(0.88, 1.12) * (1 + 0.12 * noise(x + 3, y + 2)), w = m.u(-0.08, 0.08) + 0.06 * clamp(1 + y); return [k * (1 + w), k, k * (1 - w)]; };
  const leaves = l === 2 ? [F.small, F.herb, F.ivy] : [F.small, F.herb, F.broad, F.small, F.clump, F.ivy];
  const top = by(l, 40, 16, 7);
  for (let i = 0; i < top; i++) {
    const x = -W + ((i + m.u(0.1, 0.9)) / top) * 2 * W, h = crown(x);
    const dir = norm([m.u(-0.5, 0.5), m.u(-0.2, 0.7), -m.u(0.5, 1)]);
    const q = m.pick(leaves);
    m.spray(q, [x, h * 0.4, m.u(0.0, 0.3)], dir, by(l, 0.45, 0.6, 0.8) * m.u(0.8, 1.2) * (0.6 + h * 2) * m.scale(q), norm([m.u(-0.4, 0.4), 1, -0.7]), { gain: tone(x, 0.1) });
  }
  const n = by(l, 220, 80, 26), size = by(l, 0.48, 0.66, 0.95);
  for (let i = 0, tries = 0; i < n && tries < n * 30; tries++) {
    const x = m.u(-W, W), y = m.u(-D, crown(x)), e = reach(x) + y + noise(x, y) * 0.15;
    if (e < 0 || m.r() > clamp(0.35 + e * 2)) continue;
    i++;
    const layer = m.r(), z = -0.04 - bulge(x, y) * (0.3 + 0.7 * layer), rim = clamp(1 - e / 0.4);
    const dir = norm([m.u(-0.6, 0.6), -1, -m.u(0, 0.3)]);
    const q = m.pick(leaves);
    m.patch(q, [x, y, z], dir, size * m.u(0.8, 1.2) * (1 - 0.3 * rim) * m.scale(q), norm([m.u(-0.6, 0.6), m.u(0, 0.6), -1]), { gain: tone(x, y) });
  }
  for (const [i, s] of strands.entries()) {
    if (l === 2 || i % 2) continue;
    const len = s.len * 0.3, y0 = -s.len * 0.7;
    m.card(F.vine, [s.x, y0, -0.12], [s.drift, -1, -0.04], len, [m.u(-0.3, 0.3), 0.2, -1], { gain: tone(s.x, y0), segs: by(l, 2, 1), bend: 0.08, wide: by(l, 1.6, 1.8) });
  }
  return m.done();
}

export function wildWeed(F: Foliage, l: number): Grown {
  const m = new Mesh(F, 6401), u = rand(6402);
  m.sway = 0.015; m.gloss = 0.25; m.inner = 0.78; m.outer = 1.12; m.gain = [0.86, 0.97, 0.86];
  m.out = (p) => norm([p[0], 0.3 + p[1], p[2]]);
  m.open = (p) => clamp(0.35 + p[1] * 2.5 + Math.hypot(p[0], p[2]) * 1.2);
  m.give = (p) => clamp(0.2 + p[1] * 2.5);
  const shoots = Array.from({ length: 14 }, (_, i) => ({ a: i * 2.39996 + u(-0.35, 0.35), e: 0.35 + ((i * 0.618) % 1) * 0.9, L: u(0.2, 0.3), r: u(0, 0.08) }));
  const n = by(l, 14, 8, 5);
  for (let i = 0; i < n; i++) {
    const q = shoots[l === 0 ? i : Math.floor((i * shoots.length) / n)], c = Math.cos(q.a), s = Math.sin(q.a);
    const dir: V = [c * Math.cos(q.e), Math.sin(q.e), s * Math.cos(q.e)];
    const o: V = [c * q.r, 0.03, s * q.r];
    if (l === 0 && i % 2 === 0) m.tube([[0, -0.01, 0], add(o, dir, q.L * 0.4)], 0.005, 0.002, 3, false, [0.8, 0.85, 0.75]);
    const cell = i % 3 === 2 ? F.herb : F.broad;
    m.spray(cell, o, dir, q.L * by(l, 1, 1.15, 1.25), norm(add([c * 0.7, 0.7, s * 0.7], m.rnd(0.4))), { segs: by(l, 2, 1), bend: 0.25, own: 0.5, gain: m.vary(0.14, 0.1) });
  }
  if (l === 0) for (let i = 0; i < 6; i++) {
    const a = i * 1.7, c = Math.cos(a), s = Math.sin(a);
    m.spray(F.lance, [0, 0, 0], [c, 0.35, s], 0.26, norm([c * 0.5, 1, s * 0.5]));
  }
  return m.done();
}
