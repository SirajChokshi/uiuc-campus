
import { FINISH } from '../realism/fvl/porch-kit/finish.ts';
import { ALL, B, L, R, T } from '../realism/facades-mesh.ts';
import { craftDoor } from '../realism/mf-craft-doors.ts';
import { SIGN_GLOW } from '../realism/mf-craft-signs-glow.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import { carries } from '../realism/mf-palette.ts';
import { worldPart } from '../realism/mf-parts-core.ts';
import * as P from '../realism/mf-parts.ts';
import type { Brush, P2 } from '../realism/mf-parts.ts';
import { site, type KitWall, type SiteKit } from '../realism/mf-site-kit.ts';
import { FIN } from '../realism/roofwork-kit.ts';
import { SURF, material, mixc, pt2, type Door, type MassSite, type P3, type Model, type Surf, type Wall } from './_api.ts';

const paint = P.paint;
const ID = 'osm:relation/19072544';
const SHEET = 0xb0b3b4, TRIM = paint(0x5a5755), WHITE = paint(0xf1f1ee), IRON = paint(0x2b2c2e), CHAR = paint(0x3b3c3e);
const RED = paint(0x8c2236), RED_DARK = paint(0x3a0d16), INK = paint(0x1d1214), STEEL = paint(0xa4a7a8, SURF.metal);
const CONCRETE = paint(0xa5a197, SURF.concrete), LAMP = paint(0xffe2b8, SURF.lamp), VOID = paint(0x161718);

const FOOT = -0.8;

const APRON = { rise: 0.16, depth: 5.8 };

function cladding(): Surf {
  const c = material('metal_panel_ribbed_steel', '#b0b3b4', { s: SURF.seam, c: SHEET });
  return carries(ID, c.s) ? c : { s: SURF.seam, c: SHEET };
}

function sheets(k: MassSite) {
  const m = k.m, { s, c } = k.detail.style.wall;
  if (k.col || !carries(ID, s)) return;
  const r = c >> 16, g = (c >> 8) & 255, b = c & 255;
  for (let v = m.nv - 1; v >= 0; v--) {
    const i = v * 10, x = m.f[i], z = m.f[i + 2];
    if (x < -1345 || x > -1306 || z < -424 || z > -374) break;
    const q = v * 4;
    if (m.c[q + 3] !== s || m.f[i + 9] !== 0 || m.c[q] !== r || m.c[q + 1] !== g || m.c[q + 2] !== b) continue;
    m.f[i + 9] = SIGN_GLOW;
    m.f[i + 8] = k.model.base || 1e-3;
    const nx = m.f[i + 3], nz = m.f[i + 5], l = Math.hypot(nx, nz) || 1;
    m.f[i + 6] = ((x * nz - z * nx) / l) * SPREAD; m.f[i + 7] = m.f[i + 1];
  }
}
const SPREAD = 0.8, PROUD = 0.04;
const clad = (g: Brush, w: KitWall, c = w.finish.c) => {
  g.paint(c, w.finish.s);
  if (carries(ID, w.finish.s)) { g.m.style = SIGN_GLOW; g.m.bay = g.base || 1e-3; }
  return g;
};
const OVER = { over: true };

type Kind = 'bay' | 'exit' | 'entry';
interface Hole { kind: Kind; a: number; b: number; lo: number; hi: number; d: number }
interface Plan { wall: Wall; holes: Hole[];   peak?: P2; spouts: number[]; lamps: P2[]; role: string;   deck?: number }
const plans = new WeakMap<Wall, Plan>();

const hole = (kind: Kind, c: number, w: number, lo: number, h: number, d: number): Hole => ({ kind, a: c - w / 2, b: c + w / 2, lo, hi: lo + h, d });
const along = (w: Wall, x: number, z: number) => (x - w.e.a[0]) * w.e.tx + (z - w.e.a[1]) * w.e.tz;

function arrange(m: Model, ground: (x: number, z: number) => number) {
  m.detail!.forEach((d, i) => {
    const q = m.masses[i];
    for (const w of d.walls) {
      const e = w.e, len = e.len, g = (s: number) => { const [x, z] = pt2(e, s, 0.5); return ground(x, z) - m.base; };
      const p: Plan = { wall: w, holes: [], spouts: [], lamps: [], role: '' };
      const gab = d.roof.walls.find((k) => k.e.nx * e.nx + k.e.nz * e.nz > 0.95);
      if (gab) { const top = gab.pts.reduce((u, v) => (v[1] > u[1] ? v : u)); p.peak = [along(w, top[0], top[2]), top[1] - m.base]; }
      const door = m.doors?.find((o) => o.wall === w);
      const exit = (c: number, pair = false) => { p.holes.push(hole('exit', c, pair ? 1.9 : 1.0, g(c), 2.15, 0.14)); p.lamps.push([c, g(c) + 2.75]); };
      if (q.part === 0) {
        if (e.nz < -0.9) {
          p.role = 'north';
          p.spouts = [0.3, 7.2, 14.4, 21.4, len - 0.3];
          p.lamps.push([3.6, 3.3], [15.1, 3.9]);
          const c = along(w, -1329.0, -418.72);
          p.deck = Math.max(g(1), g(c), g(len - 1)) + APRON.rise;
          p.holes.push(hole('bay', c, 4.3, p.deck, 4.2, 0.12));
        } else if (e.nx > 0.9) {
          p.role = 'east';
          exit(8.4, true);
          p.holes.push(hole('bay', 15.2, 3.0, g(15.2), 3.2, 0.12));
          p.lamps.push([15.2, 3.9], [3.2, 4.2]);
        } else if (e.nx < -0.9) {
          p.role = 'west';
          exit(3.0, true);
        } else {
          p.role = 'south';
          p.spouts = [0.3, len - 0.3];
          exit(len - 4.2);
        }
      } else if (q.part === 2) {
        if (e.nx > 0.9) p.role = 'front';
        else if (e.nz > 0.9) {
          p.role = 'back'; p.spouts = [6.5, 17, 25.4]; p.lamps.push([21.5, 3.1]);
          p.holes.push(hole('bay', 11.2, 2.8, g(11.2), 2.7, 0.12)); p.lamps.push([13.3, 2.9]);
          exit(19.6);
        }
        else p.role = 'annex';
      } else p.role = 'neck';
      if (door) {
        const lo = door.ground + door.rise - m.base;
        p.holes.push(hole('entry', door.s, 3.4, lo, 2.75, 0.45));
      }
      p.holes.sort((u, v) => u.a - v.a);
      w.fit = {
        cuts: p.holes.map((h) => ({ s0: h.a, s1: h.b, y0: h.lo + m.base, y1: h.hi + m.base })),
        panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [],
        crossings: q.part === 0 ? [[0, len]] : [],
      };
      plans.set(w, p);
    }
  });
  for (const o of m.doors ?? ([] as Door[])) o.seat = -0.9;
}

const draw = (w: KitWall, fn: (g: Brush) => void, solid?: (g: Brush) => void) => P.part(w, [0, w.length, FOOT, w.top + 2, -1, 3], OVER, fn, solid);
const enamel = (g: Brush, s: Surf, k = 1) => { g.use(s, k); g.m.style = FIN.enamel; return g; };
const satin = (g: Brush, s: Surf, k = 1) => { g.use(s, k); g.m.style = FINISH.paint; return g; };
const zinc = (g: Brush, c = 0xa3a7a9) => { g.paint(c, SURF.plain); g.m.style = FIN.zinc; return g; };
const groundAt = (k: SiteKit, w: KitWall, s: number, o = 0.5) => { const [x, , z] = w.at(s, 0, o); return k.groundAt(x, z); };

function outer(k: SiteKit, w: KitWall, right: boolean) {
  const ws = k.raw.model.detail![w.mass].walls, i = ws.indexOf(w.raw), o = ws[(i + (right ? 1 : ws.length - 1)) % ws.length].e, e = w.raw.e;
  return right ? o.tx * e.nx + o.tz * e.nz < -0.3 : o.tx * e.nx + o.tz * e.nz > 0.3;
}

function trim(k: SiteKit, g: Brush, w: KitWall, p: Plan) {
  if (g.lod > 1) return;
  enamel(g, TRIM);
  const len = w.length, bo = p.peak ? PROUD + 0.025 : 0.03;
  for (const r of w.runs) {
    const lo = r.y0 > 0.1 ? r.y0 : FOOT;
    if (r.s0 < 0.05 && outer(k, w, false)) g.box(-0.06, 0.14, lo, w.crown - 0.02, -0.04, 0.06, 0.01, R | T);
    if (r.s1 > len - 0.05 && outer(k, w, true)) g.box(len - 0.14, len + 0.06, lo, w.crown - 0.02, -0.04, 0.06, 0.01, L | T);
    if (r.y0 > 0.1 || !g.hi) continue;
    let s = r.s0;
    for (const h of [...p.holes, { a: r.s1, b: r.s1 }]) {
      const end = Math.min(h.a, r.s1);
      if (end - s > 0.1) {
        const n = Math.max(1, Math.ceil((end - s) / 6));
        for (let i = 0; i < n; i++) {
          const a = s + ((end - s) * i) / n, b = s + ((end - s) * (i + 1)) / n, ya = (p.deck ?? groundAt(k, w, a, 0.3)) + 0.1, yb = (p.deck ?? groundAt(k, w, b, 0.3)) + 0.1;
          g.quad([a, ya - 0.6, bo, b, yb - 0.6, bo, b, yb, bo, a, ya, bo], 0, 0, 1, 0.8, 0.8);
          g.quad([a, ya, bo, b, yb, bo, b, yb + 0.04, 0, a, ya + 0.04, 0], 0, 1, 1, 0.6, 0.6);
        }
      }
      s = Math.max(s, h.b);
    }
  }
  if (p.peak) {
    const [c, y] = p.peak, t = 0.26;
    for (const [s0, y0, s1, y1] of [[-0.08, w.top, c, y], [c, y, len + 0.08, w.top]]) {
      g.quad([s0, y0 - t, 0.1, s1, y1 - t, 0.1, s1, y1 + 0.05, 0.1, s0, y0 + 0.05, 0.1], 0, 0, 1);
      g.quad([s0, y0 + 0.05, 0.1, s1, y1 + 0.05, 0.1, s1, y1 + 0.07, -0.2, s0, y0 + 0.07, -0.2], 0, 1, 0);
      g.quad([s0, y0 - t, 0, s1, y1 - t, 0, s1, y1 - t, 0.1, s0, y0 - t, 0.1], 0, -1, 0, 0.6, 0.8);
      if (g.hi) g.quad([s0, y0 - t - 0.05, 0.06, s1, y1 - t - 0.05, 0.06, s1, y1 - t, 0.06, s0, y0 - t, 0.06], 0, 0, 1, 0.7);
    }
    return;
  }
  if (p.role === 'north' || p.role === 'south') {
    const y = w.top, a = -0.08, b = len + 0.08;
    g.run(a, b, g.hi ? [[0, y - 0.3], [0.2, y - 0.3], [0.24, y - 0.24], [0.24, y - 0.06], [0.27, y - 0.04], [0.27, y + 0.03], [0, y + 0.03]] : [[0, y - 0.3], [0.24, y - 0.3], [0.26, y + 0.03], [0, y + 0.03]]);
    return;
  }
  if (p.role === 'neck') for (const r of w.runs) g.box(r.s0 - 0.04, r.s1 + 0.04, w.top - 0.18, w.top + 0.04, -0.15, 0.06, 0.01);
  else for (const r of w.runs) {
    const a = r.s0 - (r.s0 < 0.05 ? 0.06 : 0), b = r.s1 + (r.s1 > len - 0.05 ? 0.06 : 0), y = w.crown;
    g.run(a, b, [[0, y - 0.2], [0.06, y - 0.2], [0.06, y + 0.06], [-0.42, y + 0.04], [-0.42, y - 0.12], [-0.3, y - 0.12]]);
  }
}

function spout(k: SiteKit, g: Brush, w: KitWall, p: Plan, s: number) {
  if (g.lod > 1) return;
  const y0 = p.deck ?? groundAt(k, w, s), flat = p.role === 'back', y1 = flat ? w.top - 0.1 : w.top - 0.28, o = 0.14, hw = 0.065;
  enamel(g, TRIM);
  if (!g.hi) { g.front(s - hw, s + hw, y0 + 0.2, y1, o); return; }
  g.post(s, hw * 2, y0 + 0.3, y1, o, 0.04);
  g.bar([s, y0 + 0.32, 0.09], [s, y0 + 0.14, 0.3], hw * 2, 0.1, 0.95, true);
  if (flat) { g.box(s - 0.2, s + 0.2, y1 - 0.4, y1, 0, 0.3); g.box(s - 0.22, s + 0.22, y1, y1 + 0.04, 0, 0.32); }
  if (!g.close) return;
  enamel(g, TRIM, 0.75);
  for (let y = y0 + 1.2; y < y1 - 0.5; y += 2) g.block(s - hw - 0.015, s + hw + 0.015, y, y + 0.035, 0, o + 0.01, 0);
  g.use(WHITE, 0.85).bar([s, y0 + 0.17, 0.27], [s, y0 + 0.1, 0.36], hw * 2 + 0.01, 0.11, 1, true);
}

function pack(g: Brush, s: number, y: number) {
  if (g.lod > 1) return;
  if (!g.hi) { g.use(LAMP).front(s - 0.15, s + 0.15, y - 0.1, y + 0.05, 0.15); return; }
  g.use(IRON).cheek([[0, y - 0.16], [0.1, y - 0.16], [0.24, y - 0.02], [0.24, y + 0.1], [0.18, y + 0.16], [0, y + 0.16]], s - 0.17, s + 0.17);
  g.use(LAMP).quad([s - 0.14, y - 0.155, 0.115, s + 0.14, y - 0.155, 0.115, s + 0.14, y - 0.03, 0.24, s - 0.14, y - 0.03, 0.24], 0, -0.7, 0.7);
  g.front(s - 0.12, s + 0.12, y + 0.01, y + 0.05, 0.25);
}

function reveal(g: Brush, h: Hole, s: Surf) {
  g.use(s);
  const o = h.kind === 'entry' ? 0 : PROUD + 0.01;
  g.ring(h.a, h.b, h.lo, h.hi, o, 0, -h.d, true, 0.9, 0.6, L | R);
  g.ring(h.a, h.b, h.lo, h.hi, o, 0, -h.d, true, 0.6, 0.4, T);
  g.use(CONCRETE).ring(h.a, h.b, h.lo, h.hi, o, 0, -h.d, true, 0.95, 0.8, B);
  g.front(h.a, h.b, h.lo - 0.6, h.lo, 0);
}

function casing(g: Brush, h: Hole, t: number, o = 0.06) {
  enamel(g, TRIM);
  if (!g.hi) { g.ring(h.a, h.b, h.lo, h.hi, o, -t, o, false, 1, 1, L | R | T); return; }
  g.box(h.a - t, h.a, h.lo - 0.3, h.hi, 0, o, 0.012, L | R);
  g.box(h.b, h.b + t, h.lo - 0.3, h.hi, 0, o, 0.012, L | R);
  g.box(h.a - t, h.b + t, h.hi, h.hi + t, 0, o, 0.012, L | R | B);
  g.box(h.a - t - 0.03, h.b + t + 0.03, h.hi + t, h.hi + t + 0.035, 0, o + 0.03, 0.005);
}

function gableEnd(k: SiteKit, g: Brush, w: KitWall, p: Plan, [c, top]: P2) {
  const e = w.raw.e, u0 = e.a[0] * e.nz - e.a[1] * e.nx, len = w.length, dirt = mixc(w.finish.c, 0x6e6252, 0.26);
  const rake = (x: number) => w.top + (top - w.top) * (1 - Math.abs(x - c) / (x < c ? c : len - c));
  const at = new Map<string, number>();
  const v = (x: number, y: number, col = w.finish.c, ao = 1) => {
    const key = `${x.toFixed(3)},${y.toFixed(3)}`;
    let i = at.get(key);
    if (i === undefined) {
      g.m.col = col;
      at.set(key, (i = g.v(x, y, PROUD, 0, 0, 1, ao, (u0 + x) * SPREAD, y + g.base)));
    }
    return i;
  };
  const quads: number[][] = [];
  const col = (a: number, b: number, lo: number, foot: boolean) => {
    const xs = a < c - 0.01 && b > c + 0.01 ? [a, c, b] : [a, b];
    const rows = foot && g.hi;
    const line: number[] = [];
    for (let i = 0; i + 1 < xs.length; i++) {
      const n = rows ? Math.max(1, Math.round((xs[i + 1] - xs[i]) / 1.2)) : 1;
      for (let j = 0; j < n; j++) line.push(xs[i] + ((xs[i + 1] - xs[i]) * j) / n);
    }
    line.push(b);
    const stack = line.map((x) => {
      if (!rows) return [v(x, lo), v(x, rake(x))];
      const y = Math.max(0.02, groundAt(k, w, x, 0.3)), h = 0.8 + P.hash(Math.round(x * 3), w.raw.i + w.mass * 7) * 0.6;
      return [v(x, lo, dirt, 0.8), v(x, y, dirt, 0.8), v(x, y + h * 0.4, mixc(w.finish.c, dirt, 0.4), 0.95), v(x, y + h), v(x, rake(x))];
    });
    for (let i = 0; i + 1 < stack.length; i++) for (let j = 0; j + 1 < stack[i].length; j++) quads.push([stack[i][j], stack[i + 1][j], stack[i + 1][j + 1], stack[i][j + 1]]);
  };
  clad(g, w);
  let s = 0;
  for (const h of p.holes) { col(s, h.a, 0, true); col(h.a, h.b, h.hi, false); s = h.b; }
  col(s, len, 0, true);
  g.m.tri(quads[0][0], quads[quads.length - 1][2], quads[0][0]);
  for (const [a, b, d, e2] of quads) g.m.q(a, b, d, e2);
}

function grime(k: SiteKit, g: Brush, w: KitWall, p: Plan) {
  if (!g.hi || p.peak || !carries(ID, w.finish.s)) return;
  const k0 = SPREAD, e = w.raw.e, u0 = e.a[0] * e.nz - e.a[1] * e.nx, dirt = mixc(w.finish.c, 0x6e6252, 0.26), o = 0.008;
  const tint = (v: number, c: number) => { g.m.c[v * 4] = c >> 16; g.m.c[v * 4 + 1] = (c >> 8) & 255; g.m.c[v * 4 + 2] = c & 255; return v; };
  for (const r of w.runs) {
    if (r.y0 > 0.1) continue;
    let s = r.s0;
    for (const h of [...p.holes, { a: r.s1, b: r.s1 }]) {
      const end = Math.min(h.a, r.s1);
      if (end - s > 0.3) {
        clad(g, w);
        const n = Math.max(1, Math.round((end - s) / 1.2)), v0 = g.m.nv;
        for (let i = 0; i <= n; i++) {
          const x = s + ((end - s) * i) / n, y = p.deck ?? groundAt(k, w, x, 0.3), n1 = P.hash(Math.round(x * 3), w.raw.i + w.mass * 7);
          const wet = p.spouts.some((q) => Math.abs(q - x) < 1) ? 0.5 : 0;
          const top = 0.8 + n1 * 0.6 + wet, mid = y + top * 0.4;
          tint(g.v(x, y, o, 0, 0, 1, 0.8, (u0 + x) * k0, y + g.base), dirt);
          tint(g.v(x, mid, o, 0, 0, 1, 0.95, (u0 + x) * k0, mid + g.base), mixc(w.finish.c, dirt, 0.4));
          tint(g.v(x, y + top, o, 0, 0, 1, 1, (u0 + x) * k0, y + top + g.base), w.finish.c);
        }
        for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const v = v0 + i * 3 + j; g.m.q(v, v + 3, v + 4, v + 1); }
      }
      s = Math.max(s, h.b);
    }
  }
}

function sectional(g: Brush, h: Hole) {
  const o = -h.d;
  if (g.lod > 1) { g.use(WHITE).front(h.a, h.b, h.lo, h.hi, o); return; }
  reveal(g, h, P.dim(TRIM, 0.95));
  casing(g, h, 0.12, 0.08);
  const n = Math.max(5, Math.round((h.hi - h.lo) / 0.6)), t = (h.hi - h.lo) / n, z = o + 0.02;
  satin(g, WHITE).front(h.a, h.b, h.lo, h.hi, z);
  if (!g.hi) return;
  satin(g, paint(0xb9bbbc));
  for (let i = 1; i < n; i++) g.front(h.a, h.b, h.lo + i * t - 0.007, h.lo + i * t + 0.007, z + 0.006);
}

function exitDoor(w: KitWall, h: Hole) {
  const leaf = 0x6a6764, n = h.b - h.a > 1.5 ? 2 : 1;
  craftDoor(w, { s0: h.a, s1: h.b, y0: h.lo, y1: h.hi }, { kind: 'steel', color: leaf, frame: TRIM.c, leaves: n, inside: true, o: -h.d, kick: true, closer: true, solid: false, over: true });
  draw(w, (g) => {
    if (g.lod > 1) return;
    reveal(g, h, P.dim(TRIM, 0.9));
    casing(g, h, 0.09, 0.08);
  });
}

function entry(w: KitWall, g: Brush, h: Hole) {
  const o = -h.d, c = (h.a + h.b) / 2, mid = h.lo + 2.3, f = 0.07, side = 0.7;
  if (g.lod < 2) {
    reveal(g, h, paint(0x3a3836));
    enamel(g, IRON);
    const z = o + 0.06;
    g.frame(h.a, h.b, h.lo, h.hi, f, z, o, 0.95, L | R | T, f, g.hi);
    g.rail(mid, 0.09, h.a, h.b, z, o);
    for (const s of [h.a + side, h.b - side]) g.post(s, 0.09, h.lo, h.hi, z + 0.004, o);
    g.post(c, 0.08, mid, h.hi, z, o);
    g.rail(h.lo + 0.25, 0.5, h.a, h.a + side, z - 0.005, o); g.rail(h.lo + 0.25, 0.5, h.b - side, h.b, z - 0.005, o);
    for (const [a, b] of [[h.a + side + 0.045, c], [c, h.b - side - 0.045]]) {
      g.frame(a, b, h.lo, mid - 0.045, 0.1, z - 0.01, o, 0.95, 15, 0.24, g.hi);
      if (!g.hi) continue;
      const x = a < c ? b - 0.16 : a + 0.16;
      g.use(STEEL).cube(x - 0.018, x + 0.018, h.lo + 0.8, h.lo + 1.5, z + 0.04, z + 0.075, 0.005);
      if (g.close) for (const y of [h.lo + 0.88, h.lo + 1.42]) g.box(x - 0.012, x + 0.012, y - 0.012, y + 0.012, z - 0.01, z + 0.04, 0);
      enamel(g, IRON);
    }
    if (g.hi) g.use(LAMP).quad([c - 0.5, h.hi - 0.01, -0.3, c + 0.5, h.hi - 0.01, -0.3, c + 0.5, h.hi - 0.01, -0.18, c - 0.5, h.hi - 0.01, -0.18], 0, -1, 0);
  }
  w.pane(h.a, h.b, h.lo, h.hi, o, { frame: '#2b2c2e', over: true });
}


const PICK: P2[] = [[0, 0.04], [0.01, 0.13], [0.03, 0.228], [0.06, 0.308], [0.1, 0.371], [0.15, 0.418], [0.2, 0.442], [0.25, 0.449], [0.3, 0.445], [0.4, 0.424], [0.5, 0.389], [0.6, 0.343], [0.7, 0.289], [0.8, 0.225], [0.88, 0.166], [0.94, 0.108], [0.98, 0.059], [1, 0.012]];
const BODY: P2[] = [[-0.02, 0.465], [-0.09, 0.47], [-0.113, 0.49], [-0.122, 0.515], [-0.118, 0.55], [-0.11, 0.61], [-0.122, 0.65], [-0.145, 0.69], [-0.163, 0.73], [-0.17, 0.77], [-0.17, 0.81], [-0.152, 0.85], [-0.13, 0.872], [-0.09, 0.89], [-0.03, 0.902], [0.03, 0.902], [0.08, 0.89], [0.122, 0.872], [0.143, 0.85], [0.163, 0.81], [0.167, 0.77], [0.163, 0.73], [0.148, 0.69], [0.125, 0.65], [0.11, 0.61], [0.11, 0.57], [0.122, 0.535], [0.112, 0.525], [0.07, 0.53], [0.035, 0.512], [0.02, 0.48]];

function mirror(half: P2[], c: number, top: number, H: number, k = 1, every = 1): P2[] {
  const pts = half.filter((_, i) => i % every === 0 || i === half.length - 1);
  const at2 = ([t, x]: P2, sg: number): P2 => [c + sg * x * H * k, top - H * (0.45 + (t - 0.45) * k)];
  return [...pts.map((q) => at2(q, -1)), ...[...pts].reverse().map((q) => at2(q, 1))];
}

const SLIM = 0.86;
const HALF: P2[] = PICK.map(([t, x]) => [t, x * SLIM]);

function pick(k: SiteKit, w: KitWall, c: number, top: number, H: number) {
  const o = 0.22, Y = (t: number) => top - t * H, X = (x: number) => c + x * H, z = o + 0.02, ink = 0xf6f1ea;
  draw(w, (g) => {
    const ev = g.hi ? 1 : 3, rim = mirror(HALF, c, top, H, 1, ev), face = mirror(HALF, c, top, H, 0.95, ev);
    g.use(RED_DARK).slab(rim, 0.02, o, true);
    satin(g, RED).sheet(face, o + 0.01);
    if (g.lod > 1) return;
    g.use(INK).sheet(BODY.filter((_, i) => g.hi || i % 3 === 0).map(([x, t]): P2 => [X(x * 0.92), Y(0.5 + (t - 0.465) * 0.93)]), z);
    g.poly([[X(-0.024), Y(0.53)], [X(0.024), Y(0.53)], [X(0.018), Y(0.15)], [X(-0.018), Y(0.15)]], z + 0.002);
    g.sheet([[X(-0.018), Y(0.16)], [X(0.018), Y(0.16)], [X(0.032), Y(0.125)], [X(0.03), Y(0.06)], [c, Y(0.045)], [X(-0.03), Y(0.06)], [X(-0.032), Y(0.125)]], z + 0.004);
    if (g.hi) {
      g.use(RED).disc(c, Y(0.615), z, z + 0.008, 0.04 * H, 16);
      g.use(INK);
      for (const t of [0.075, 0.1, 0.125]) g.front(X(-0.045), X(0.045), Y(t), Y(t) + 0.012 * H, z);
    }
    const on = { o: z + 0.006, face: 'serifBold' as const, color: ink, lit: true, style: 'raised' as const, depth: 0.012, on: RED, shadow: false, keep: 0.2 };
    Signs.lettering(g, 'THE', X(-0.135), Y(0.245), { ...on, align: 'right', h: 0.062 * H, w: 0.19 * H });
    Signs.lettering(g, 'CITY', X(0.1), Y(0.215), { ...on, h: 0.125 * H, w: 0.42 * H });
    Signs.lettering(g, 'CENTER', c, Y(0.355), { ...on, h: 0.115 * H, w: 0.64 * H });
    if (g.hi) Signs.lettering(g, 'AT FAT CITY', X(0.15), Y(0.455), { ...on, h: 0.042 * H, w: 0.3 * H, style: 'flat' });
  });
}


const ring = (s: number, y: number, r: number, n = 20, ry = r): P2[] => Array.from({ length: n }, (_, i) => [s + Math.cos((i / n) * 6.2832) * r, y + Math.sin((i / n) * 6.2832) * ry]);

function bill(w: KitWall, s: number, y: number, which: 0 | 1) {
  const hw = 0.62, hh = 0.86, z = 0.06;
  const bg = which ? 0xe0a526 : 0x1d2440, fg = which ? 0x1b1714 : 0xf3e6c8;
  draw(w, (g) => {
    if (g.lod > 1) return;
    g.use(paint(bg)).front(s - hw, s + hw, y - hh, y + hh, z);
    enamel(g, IRON);
    g.frame(s - hw - 0.07, s + hw + 0.07, y - hh - 0.07, y + hh + 0.07, 0.09, 0.13, z, 1, ALL, 0.09, g.hi);
    g.ring(s - hw - 0.07, s + hw + 0.07, y - hh - 0.07, y + hh + 0.07, 0.13, 0, 0, false, 0.95, 0.75);
    if (!g.hi) return;
    const say = (t: string, dy: number, h: number, face: Signs.Face, color = fg, wd = 1.06) => Signs.lettering(g, t, s, y + dy, { o: z + 0.02, h, w: wd, face, color, style: 'flat', lit: true, on: bg });
    const cy = y + 0.06;
    if (!which) {
      g.use(paint(0xd8482f)).poly(ring(s, cy, 0.36), z + 0.005);
      g.use(paint(0xf08a3c)).poly(ring(s, cy - 0.04, 0.25), z + 0.009);
      g.use(paint(bg)).front(s - 0.5, s + 0.5, cy - 0.4, cy - 0.12, z + 0.013);
      g.use(paint(0x3f8f8a));
      for (let i = -4; i <= 4; i++) g.poly([[s + i * 0.12 - 0.03, cy - 0.4], [s + i * 0.12 + 0.03, cy - 0.4], [s + i * 0.04 + 0.008, cy - 0.12], [s + i * 0.04 - 0.008, cy - 0.12]], z + 0.017);
      g.use(paint(0xd8482f)).front(s - hw, s + hw, y - hh, y - hh + 0.24, z + 0.005);
      say('PRAIRIE STATIC', 0.64, 0.15, 'condensed');
      say('MIDWEST WINTER TOUR', 0.5, 0.05, 'bold', 0xf08a3c, 0.9);
      say('WITH THE LOW FIELDS', -0.46, 0.06, 'bold');
      say('SAT FEB 13 · DOORS 7PM', -0.74, 0.07, 'condensed');
    } else {
      g.use(paint(0xc2452d));
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * 6.2832, b = a + 0.26;
        g.poly([[s, cy], [s + Math.cos(a) * 0.44, cy + Math.sin(a) * 0.4], [s + Math.cos(b) * 0.44, cy + Math.sin(b) * 0.4]], z + 0.005);
      }
      g.use(paint(fg));
      g.poly([[s - 0.03, cy - 0.34], [s + 0.03, cy - 0.34], [s + 0.07, cy + 0.05], [s - 0.07, cy + 0.05]], z + 0.01);
      g.poly(ring(s, cy + 0.14, 0.12), z + 0.012);
      g.use(paint(bg)).front(s - 0.12, s + 0.12, cy + 0.125, cy + 0.15, z + 0.016);
      g.use(paint(fg)).front(s - hw, s + hw, y - hh, y - hh + 0.24, z + 0.005);
      say('FLATLAND', 0.7, 0.14, 'slab');
      say('COMEDY NIGHT', 0.54, 0.08, 'condensed', 0x9c2a1c);
      say('FIVE COMICS · ONE STAGE', -0.47, 0.055, 'bold');
      say('FRI FEB 26 · 8PM', -0.74, 0.08, 'condensed', bg);
    }
  });
}

function front(k: SiteKit, w: KitWall, h: Hole) {
  const c = (h.a + h.b) / 2, y = h.hi + 0.32, D = 1.7, t = 0.46, a = c - 2.7, b = c + 2.7, pier = 0.75;
  draw(w, (g) => {
    enamel(g, CHAR);
    g.box(h.a - pier, h.a, h.lo - 0.4, y, 0, 0.08, 0.012, L | R);
    g.box(h.b, h.b + pier, h.lo - 0.4, y, 0, 0.08, 0.012, L | R);
    g.box(h.a, h.b, h.hi, y, 0, 0.08, 0.012, B);
    if (g.close) {
      g.use(VOID);
      for (const f of [1.0, 2.0]) { g.front(h.a - pier + 0.02, h.a - 0.02, h.lo + f, h.lo + f + 0.02, 0.092); g.front(h.b + 0.02, h.b + pier - 0.02, h.lo + f, h.lo + f + 0.02, 0.092); }
    }
    enamel(g, IRON);
    g.block(a, b, y, y + t, 0, D, 0.015, 1, L | R | T);
    g.use(paint(0x8c8882)).quad([a, y, 0, b, y, 0, b, y, D, a, y, D], 0, -1, 0, 0.7, 0.9);
    if (g.lod > 1) return;
    g.use(RED).box(a - 0.015, b + 0.015, y + 0.01, y + 0.07, 0, D + 0.015, 0, L | R);
    enamel(g, IRON, 1.4).box(a - 0.015, b + 0.015, y + t - 0.05, y + t + 0.015, 0, D + 0.015, 0, L | R | T | B);
    if (!g.hi) return;
    g.use(LAMP);
    for (const d of [-1.8, -0.6, 0.6, 1.8]) g.quad([c + d - 0.1, y - 0.012, 0.8, c + d + 0.1, y - 0.012, 0.8, c + d + 0.1, y - 0.012, 1.0, c + d - 0.1, y - 0.012, 1.0], 0, -1, 0);
    for (const d of [-5.9, 5.9]) pack(g, c + d, h.lo + 2.9);
  });
  Signs.lettering(w, 'THE CITY CENTER', c, y + t / 2 + 0.01, { o: D, w: 4.6, h: 0.24, face: 'serifBold', color: 0xf6f1ea, lit: true, on: IRON, over: true, keep: 0.2 });
  Signs.lettering(w, '505', h.b + pier / 2, h.lo + 2.5, { o: 0.08, w: 0.5, h: 0.2, face: 'bold', color: 0xf2efe8, lit: true, on: CHAR, over: true });
  bill(w, c - 3.75, h.lo + 1.6, 0);
  bill(w, c + 3.75, h.lo + 1.6, 1);
  w.castLight(c, y - 0.8, 2.6, { color: 0xffd6a0, intensity: 2.6, range: 10 });
}


function apron(k: SiteKit, w: KitWall, y: number) {
  const a = -0.3, b = w.length + 0.3, D = APRON.depth, n = 10, step = (b - a) / n, slab = paint(0x9c9a95, SURF.concrete);
  const edge = Array.from({ length: n + 1 }, (_, i) => Math.max(y, groundAt(k, w, a + i * step, D) + 0.12, groundAt(k, w, a + i * step, D / 2) + 0.2));
  const Y = (s: number, o: number) => {
    const f = Math.min(n - 1e-6, Math.max(0, (s - a) / step)), i = Math.floor(f), h = edge[i] + (edge[i + 1] - edge[i]) * (f - i);
    return y + ((h - y) * Math.max(0, o)) / D;
  };
  const top = (g: Brush, s0: number, s1: number, o0: number, o1: number, k0 = 1, k1 = k0) => g.quad([s0, Y(s0, o0), o0, s1, Y(s1, o0), o0, s1, Y(s1, o1), o1, s0, Y(s0, o1), o1], 0, 1, 0, k0, k1);
  const sides = (g: Brush) => {
    for (let i = 0; i < n; i++) { const s0 = a + i * step, s1 = s0 + step; g.quad([s0, y - 0.8, D, s1, y - 0.8, D, s1, edge[i + 1], D, s0, edge[i], D], 0, 0, 1, 0.7, 1); }
    g.quad([a, y - 0.8, D, a, edge[0], D, a, y, -0.1, a, y - 0.8, -0.1], -1, 0, 0, 0.8);
    g.quad([b, y - 0.8, D, b, edge[n], D, b, y, -0.1, b, y - 0.8, -0.1], 1, 0, 0, 0.8);
  };
  P.part(w, [a, b, FOOT, y + 1, -1, D], OVER, (g) => {
    if (g.lod > 1) return;
    g.use(slab, 1.02);
    sides(g);
    if (!g.hi) { g.use(slab); for (let i = 0; i < n; i++) top(g, a + i * step, a + (i + 1) * step, -0.1, D); return; }
    for (let i = 0; i < n; i++) {
      const s0 = a + i * step, s1 = s0 + step, j = 0.012;
      g.use(slab, 0.95 + 0.07 * P.hash(i, 4)); top(g, s0 + j, s1 - j, -0.1, D, 0.88);
      if (i < n - 1) { g.use(paint(0x6a6863)); top(g, s1 - j, s1 + j, -0.1, D); }
      if (i === 0 || i === n - 1) { g.use(slab); if (i) top(g, s1 - j, s1, -0.1, D); else top(g, s0, s0 + j, -0.1, D); }
      if (!g.close || P.hash(i, 9) < 0.35) continue;
      g.use(paint(0x7a7873));
      let x = s0 + 0.6 + P.hash(i, 2) * 1.6, o = 0.2;
      const lean = (P.hash(i, 5) - 0.5) * 0.1;
      for (let q = 0; q < 16; q++) {
        const nx = Math.min(s1 - 0.2, Math.max(s0 + 0.2, x + lean + (P.hash(i, q + 20) - 0.5) * 0.22)), no = o + 0.33, t0 = 0.009 - q * 0.0004, t1 = t0 - 0.0004;
        const h0 = Y(x, o) + 0.008, h1 = Y(nx, no) + 0.008;
        g.quad([x - t0, h0, o, x + t0, h0, o, nx + t1, h1, no, nx - t1, h1, no], 0, 1, 0);
        x = nx; o = no;
      }
    }
  }, (g) => { for (let i = 0; i < n; i++) top(g, a + i * step, a + (i + 1) * step, -0.1, D); sides(g); });
}


function service(g: Brush, c: number, y: number, n: number, top: number) {
  if (g.lod > 1) return;
  const W = n * 0.36, a = c - W / 2;
  if (!g.hi) { g.use(paint(0x8a8e90)).front(a - 0.6, a + W, y + 0.9, y + 1.8, 0.15); return; }
  zinc(g, 0x9a9ea0);
  g.box(a - 0.65, a - 0.15, y + 0.9, y + 2.0, 0, 0.24);
  g.box(a - 0.15, a + W + 0.05, y + 0.9, y + 1.12, 0, 0.15);
  g.post(a - 0.45, 0.1, y - 0.2, y + 0.9, 0.12, 0.02);
  g.post(a - 0.4, 0.07, y + 2.0, top, 0.1, 0.03);
  for (let i = 0; i < n; i++) {
    const s = a + 0.18 + i * 0.36;
    zinc(g, 0x9a9ea0).box(s - 0.15, s + 0.15, y + 1.12, y + 1.72, 0, 0.13, 0.008, L | R | T);
    g.use(paint(0xc4c8c8)).disc(s, y + 1.45, 0.13, 0.23, 0.09, 10);
    if (g.close) g.use(IRON).front(s - 0.045, s + 0.045, y + 1.44, y + 1.48, 0.236);
  }
  if (g.close) { g.use(paint(0xb3261e)).box(a - 0.15, a - 0.11, y + 1.5, y + 1.7, 0.14, 0.2); g.use(paint(0xd8b020)).front(a - 0.5, a - 0.3, y + 1.6, y + 1.75, 0.246); }
}

function pipe(g: Brush, pts: P2[], r = 0.025, c = 0x8f9395) {
  if (!g.hi) return;
  zinc(g, c);
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    if (Math.abs(x1 - x0) < 1e-3) g.post(x0, r * 2, Math.min(y0, y1), Math.max(y0, y1), 0.06 + r * 2, 0.06);
    else g.rail(y0, r * 2, Math.min(x0, x1), Math.max(x0, x1), 0.06 + r * 2, 0.06);
  }
  for (const [x, y] of pts) g.box(x - 0.08, x + 0.08, y - 0.08, y + 0.08, 0, 0.14, 0.005);
}

function louvre(g: Brush, s: number, y: number, W: number, H: number) {
  if (g.lod > 1) return;
  const a = s - W / 2, b = s + W / 2, lo = y - H / 2, hi = y + H / 2;
  g.use(paint(0x4a4c4e, SURF.louver)).front(a, b, lo, hi, 0.05);
  if (!g.hi) return;
  enamel(g, TRIM).frame(a - 0.07, b + 0.07, lo - 0.07, hi + 0.07, 0.07, 0.11, 0, 1, ALL, 0.07, true);
  g.ring(a - 0.07, b + 0.07, lo - 0.07, hi + 0.07, 0.11, 0, 0, false, 1, 0.8);
  if (g.close) { g.use(paint(0x7d8082)); for (let v = lo + 0.06; v < hi - 0.04; v += 0.1) g.quad([a, v, 0.1, b, v, 0.1, b, v + 0.07, 0.055, a, v + 0.07, 0.055], 0, 0.6, 1, 0.9, 0.6); }
}

function exhaust(g: Brush, s: number, y: number, r = 0.5) {
  if (g.lod > 1) return;
  if (!g.hi) { g.use(paint(0x55585a)).front(s - r, s + r, y - r, y + r, 0.1); return; }
  zinc(g).box(s - r, s + r, y - r, y + r, 0, 0.22, 0.02);
  g.use(VOID).disc(s, y, 0.22, 0.23, r * 0.82, 14);
  g.use(paint(0x77797a));
  for (let i = -2; i <= 2; i++) { const v = i * r * 0.3, hw = Math.sqrt((r * 0.8) ** 2 - v * v); g.rail(y + v, 0.05, s - hw, s + hw, 0.27, 0.23, 1, !g.close); }
}

function gas(g: Brush, s: number, y: number) {
  if (!g.hi) return;
  g.use(paint(0x8c8a80));
  const path: P3[] = [[s - 0.5, y - 0.2, 0.25], [s - 0.5, y + 1.0, 0.25], [s + 0.5, y + 1.0, 0.25], [s + 0.5, y + 1.6, 0.25], [s + 0.5, y + 1.6, 0]];
  g.tube(path, 0.03, 6, false);
  g.cube(s - 0.2, s + 0.2, y + 0.55, y + 0.95, 0.12, 0.38, 0.03);
  g.lathe(s - 0.5, 0.25, [[0.03, y + 0.6], [0.13, y + 0.66], [0.13, y + 0.7], [0.04, y + 0.78]], 10);
}

function clutter(k: SiteKit, g: Brush, w: KitWall, p: Plan) {
  const y = (s: number) => groundAt(k, w, s, 0.3);
  if (p.role === 'east') {
    service(g, 20.2, y(20.2), 4, 6.9);
    louvre(g, 4.0, 5.3, 1.6, 1.1); louvre(g, 11.4, 5.6, 1.6, 1.1);
    exhaust(g, 11.6, 3.0, 0.45);
    pipe(g, [[19.0, 2.6], [17.2, 2.6], [17.2, 3.9], [15.4, 3.9]]);
    pipe(g, [[9.7, 2.75], [9.7, 4.2], [3.4, 4.2]]);
    gas(g, 1.8, y(1.8));
    if (g.hi) for (const s of [13.3, 17.1]) { g.use(paint(0xc9a227)).lathe(s, 0.45, [[0.08, y(s) - 0.2], [0.08, y(s) + 1.0], [0, y(s) + 1.05]], 10); }
  } else if (p.role === 'west') {
    service(g, 8.5, y(8.5), 3, 6.9);
    louvre(g, 13.8, 4.6, 1.4, 1.2); louvre(g, 18, 4.6, 1.4, 1.2);
  } else if (p.role === 'back') {
    gas(g, 15.2, y(15.2));
    service(g, 3.4, y(3.4), 2, 3.7);
    exhaust(g, 23.2, 2.5, 0.42); louvre(g, 15.2, 2.7, 1.2, 0.8);
    pipe(g, [[3.9, 1.0], [3.9, 3.25], [21.5, 3.25], [21.5, 3.2]]);
    if (g.hi) for (const s of [9.4, 13.0]) g.use(paint(0xc9a227)).lathe(s, 0.4, [[0.08, y(s) - 0.2], [0.08, y(s) + 1.0], [0, y(s) + 1.05]], 10);
  } else if (p.role === 'neck' && w.raw.e.nz > 0.9) {
    louvre(g, 4, 5.2, 1.6, 1.0); louvre(g, 11, 5.2, 1.6, 1.0);
  }
}


function handler(k: SiteKit, x: number, z: number, turn: number, big: boolean) {
  const y = k.roofAt(x, z), W = big ? 1.3 : 0.95, D = big ? 0.78 : 0.6, lo = y + 0.28, hi = lo + (big ? 1.3 : 1.05);
  const body = paint(0xa7a69f);
  worldPart(k, x, z, turn, (g) => {
    if (g.lod > 1) { g.use(body, 0.9).cube(-W, W, y - 0.2, hi, -D, D, 0); return; }
    g.use(paint(0x6f7273)).cube(-W + 0.08, W - 0.08, y - 0.4, lo, -D + 0.08, D - 0.08, 0, L | R);
    enamel(g, body).cube(-W, W, lo, hi, -D, D, 0.02);
    g.use(paint(0x55585a)).cube(-W - 0.02, W + 0.02, lo, lo + 0.1, -D - 0.02, D + 0.02, 0, L | R | B);
    enamel(g, body, 1.08).cube(-W - 0.04, W + 0.04, hi - 0.06, hi + 0.03, -D - 0.04, D + 0.04, 0);
    const c0 = W * 0.05, c1 = W - 0.12, v0 = lo + 0.2, v1 = hi - 0.18;
    g.paint(0x3c3f42, SURF.plain); g.m.style = FIN.coil;
    g.front(c0, c1, v0, v1, D + 0.012);
    g.quad([c0, v0, -D - 0.012, c1, v0, -D - 0.012, c1, v1, -D - 0.012, c0, v1, -D - 0.012], 0, 0, -1);
    g.quad([W + 0.012, v0, -D + 0.12, W + 0.012, v0, D - 0.12, W + 0.012, v1, D - 0.12, W + 0.012, v1, -D + 0.12], 1, 0, 0);
    if (!g.hi) return;
    const fans = big ? 2 : 1, r = Math.min(D * 0.62, 0.42);
    for (let i = 0; i < fans; i++) {
      const fx = big ? W * 0.52 : W * 0.45, fz = big ? (i ? 0.36 : -0.36) * D * 1.3 : 0, rr = big ? Math.min(r, D * 0.44) : r;
      g.use(paint(0x6d7072)).lathe(fx, fz, [[rr, hi + 0.03], [rr, hi + 0.14]], 12);
      g.use(VOID).lathe(fx, fz, [[rr, hi + 0.14], [0, hi + 0.14]], 12);
    }
    for (const sd of [1, -1]) {
      const o = sd * (D + 0.012);
      g.use(paint(0x4b4d4f));
      for (const f of [-0.55, -0.08]) { const sx = W * f; g.quad([sx - 0.015, lo + 0.12, o, sx + 0.015, lo + 0.12, o, sx + 0.015, hi - 0.08, o, sx - 0.015, hi - 0.08, o], 0, 0, sd); }
      g.use(paint(0x2f4f6f)).quad([-W * 0.9, hi - 0.36, o, -W * 0.65, hi - 0.36, o, -W * 0.65, hi - 0.2, o, -W * 0.9, hi - 0.2, o], 0, 0, sd);
    }
    if (g.close) { g.use(paint(0xb59a3a)).tube([[-W * 0.3, lo + 0.3, D], [-W * 0.3, lo + 0.3, D + 0.25], [-W * 0.3, y - 0.1, D + 0.25]], 0.025, 6, false); }
  }, (g) => g.solid(-W, W, y, hi, -D, D));
}

function plant(k: SiteKit) {
  for (const x of [-1333.2, -1324]) { handler(k, x, -411.8, 90, true); handler(k, x, -401.8, 270, true); }
  handler(k, -1314.6, -404.2, 90, false);
  handler(k, -1323.6, -389.6, 90, false); handler(k, -1317, -387.2, 0, false); handler(k, -1331.5, -380.4, 0, false);
  if (k.lod > 0) return;
  P.roofVent(k, -1331.5, -389, { kind: 'mushroom' }); P.roofVent(k, -1320, -389.2, { kind: 'mushroom' });
  P.roofVent(k, -1319.5, -380.5, { kind: 'stack', h: 1.1 });
}

function build(k: SiteKit) {
  for (const w of k.walls) {
    const p = plans.get(w.raw);
    if (!p) continue;
    for (const h of p.holes) if (h.kind === 'exit') exitDoor(w, h);
    draw(w, (g) => {
      if (p.peak && carries(ID, w.finish.s)) gableEnd(k, g, w, p, p.peak);
      grime(k, g, w, p);
      trim(k, g, w, p);
      for (const s of p.spouts) spout(k, g, w, p, s);
      for (const h of p.holes) if (h.kind === 'bay') sectional(g, h);
      for (const [s, y] of p.lamps) pack(g, s, y);
      clutter(k, g, w, p);
      if (p.role === 'north' && g.lod < 2) {
        const s = w.length + 0.7, y = groundAt(k, w, s, 0.4);
        g.use(paint(0x7a3a2c)).lathe(s, 0.4, [[0.09, y - 0.2], [0.09, y + 1.1], [0.06, y + 1.16], [0, y + 1.18]], 10);
      }
    });
    if (p.deck !== undefined) apron(k, w, p.deck);
    for (const h of p.holes) if (h.kind === 'entry') {
      if (k.lod > 1) w.pane(h.a, h.b, h.lo, h.hi, -h.d, { frame: '#2b2c2e', over: true });
      else draw(w, (g) => entry(w, g, h));
      front(k, w, h);
    }
    if (p.role === 'north') { pick(k, w, 22.62, 6.55, 2.2); w.castLight(15.1, 3.2, 2.0, { color: 0xffe6c8, intensity: 1.8, range: 12 }); }
  }
  plant(k);
}

export default site({
  id: ID,
  far: true,
  style(st) {
    st.wall = cladding(); st.trim = { ...TRIM, s: SURF.metal };
    st.plinthH = 0; st.cornice = 0; st.bands = false;
    st.feat = new Set(['no_sign', 'no_chimney', 'no_clutter']);
  },
  arrange(city, m) { arrange(m, (x, z) => city.groundY(x, z)); },
  draw: sheets,
  build,
});
