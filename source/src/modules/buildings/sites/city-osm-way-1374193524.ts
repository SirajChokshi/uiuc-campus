import { SURF, TRIM, at, edgeAB, pt2, shade, type City, type Door, type Edge, type MassSite, type Model, type Reg, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xeeece6 };
const WHITE2: Surf = { s: SURF.plain, c: 0xc9c7c0 };
const CARVE: Surf = { s: SURF.plain, c: 0xe4e2dc };
const STONE: Surf = { s: SURF.plain, c: 0xd9d4c8 };
const AC: Surf = { s: SURF.metal, c: 0xa9aaa6 };
const GRILLE: Surf = { s: SURF.louver, c: 0x6e706f };

type Q = [number, number];
type Crest = NonNullable<Wall['fit']>['crests'][number];
interface Stair { c: number; hw: number; foot: number; head: number; crest: Crest }
const stairs = new WeakMap<Wall, Stair>();
type Dormer = NonNullable<Wall['fit']>['dormers'][number];
const dormers = new WeakMap<Wall, Dormer[]>();

function arrange(city: City, model: Model, reg: Reg) {
  for (const d of model.detail ?? []) {
    for (const st of d.ids.keys()) {
      if (!st.ground) continue;
      st.win = { ...st.win, frameW: 0.1, trimBits: st.win.trimBits | TRIM.rail };
      st.ground = { ...st.ground, win: { ...st.ground.win, frameW: 0.1, trimBits: st.ground.win.trimBits | TRIM.rail } };
      st.cornice = 0;
      reg(d, st);
    }
    for (const w of d.walls) {
      if (w.fit?.dormers.length) { dormers.set(w, w.fit.dormers); w.fit.dormers = []; }
      const crest = w.fit?.crests.find((g) => g.gable?.lights);
      const L = crest?.gable?.lights;
      if (!w.fit || !crest || !L) continue;
      const c = L.a + L.bw / 2;
      stairs.set(w, { c, hw: L.win.w / 2, foot: L.y + L.win.sill, head: L.y + L.win.sill + L.win.h, crest });
      w.fit.crests = w.fit.crests.filter((g) => g !== crest);
      w.fit.crossings.push([c - BAY, c + BAY]);
    }
  }
  D.prepare(city, model, reg, { doors: 'all' });
}

const BAY = 3.4;

class Pen {
  k: MassSite; e: Edge;
  constructor(k: MassSite, e: Edge) { this.k = k; this.e = e; }
  use(f: Surf) { this.k.m.paint(f); return this; }
  p(s: number, y: number, o: number) { return at(this.e, s, y, o); }
  f(pts: [number, number, number][], ds: number, dy: number, dO: number) {
    const e = this.e;
    this.k.m.faceTo(pts.map(([s, y, o]) => at(e, s, y, o)), e.tx * ds + e.nx * dO, dy, e.tz * ds + e.nz * dO);
  }
  front(a: number, b: number, y0: number, y1: number, o: number) { this.k.m.wall(this.e, a, b, y0, y1, a, y0, o); }
  poly(pts: Q[], o: number) { this.f(pts.map(([s, y]) => [s, y, o]), 0, 0, 1); }
  side(s: number, y0: number, y1: number, o0: number, o1: number, dir: number) { this.f([[s, y0, o0], [s, y0, o1], [s, y1, o1], [s, y1, o0]], dir, 0, 0); }
  flat(a: number, b: number, y: number, o0: number, o1: number, dir = 1) { this.f([[a, y, o0], [b, y, o0], [b, y, o1], [a, y, o1]], 0, dir, 0); }
  box(a: number, b: number, y0: number, y1: number, o1: number, o0 = 0, under = true) {
    this.front(a, b, y0, y1, o1);
    if (this.k.lod >= 2) return;
    if (this.k.lod === 1) {
      if (o1 - o0 < 0.45) return;
      if (y1 - y0 > 0.4) { this.side(a, y0, y1, o0, o1, -1); this.side(b, y0, y1, o0, o1, 1); }
      this.flat(a, b, y1, o0, o1); this.flat(a, b, y0, o0, o1, -1);
      return;
    }
    this.side(a, y0, y1, o0, o1, -1); this.side(b, y0, y1, o0, o1, 1);
    this.flat(a, b, y1, o0, o1);
    if (under && this.k.lod === 0) this.flat(a, b, y0, o0, o1, -1);
  }
  slab(pts: Q[], o0: number, o1: number) {
    this.poly(pts, o1);
    if (this.k.lod >= 1) return;
    const cs = pts.reduce((t, q) => t + q[0], 0) / pts.length, cy = pts.reduce((t, q) => t + q[1], 0) / pts.length;
    pts.forEach((q, i) => {
      const r = pts[(i + 1) % pts.length];
      this.f([[q[0], q[1], o0], [r[0], r[1], o0], [r[0], r[1], o1], [q[0], q[1], o1]], (q[0] + r[0]) / 2 - cs, (q[1] + r[1]) / 2 - cy, 0);
    });
  }
  bar(path: Q[], w: number, o: number) {
    for (let i = 0; i + 1 < path.length; i++) {
      const [a, b] = [path[i], path[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / l) * w / 2, ny = ((b[0] - a[0]) / l) * w / 2;
      this.poly([[a[0] - nx, a[1] - ny], [b[0] - nx, b[1] - ny], [b[0] + nx, b[1] + ny], [a[0] + nx, a[1] + ny]], o);
    }
  }
  disc(s: number, y: number, rx: number, ry: number, n = 10): Q[] {
    return Array.from({ length: n }, (_, i): Q => [s + Math.cos((i / n) * 2 * Math.PI) * rx, y + Math.sin((i / n) * 2 * Math.PI) * ry]);
  }
}

const arc = (c: number, y: number, r: number, n: number, t0 = 0, t1 = Math.PI): Q[] =>
  Array.from({ length: n + 1 }, (_, i): Q => { const t = t0 + ((t1 - t0) * i) / n; return [c + Math.cos(t) * r, y + Math.sin(t) * r]; });

function stairEnd(k: MassSite, w: Wall, S: Stair) {
  const P = new Pen(k, w.e), lod = k.lod, { c, hw, foot, head } = S, eave = k.mass.y1;
  const brick = w.style.wall, brick2: Surf = { s: brick.s, c: shade(brick.c, 0.9) };
  const O = 0.12, sh = eave + 0.4, base = eave + 0.85, ph = 2.8, rise = 1.35, back = -3.6;
  if (k.col) { k.m.wall(w.e, c - BAY, c + BAY, eave, base, 0, 0, O); return; }
  if (lod >= 2) {
    const ex = 0.35, top = base + 0.3 + rise + 0.32, low = base + 0.62 - (ex * rise) / ph, G = S.crest.gable!.lights!;
    P.use(brick);
    P.poly([[c - ph, eave - 0.3], [c + ph, eave - 0.3], [c + ph, base + 0.3], [c, base + 0.3 + rise], [c - ph, base + 0.3]], O);
    P.use(w.style.roof);
    for (const g of [-1, 1]) P.f([[c + g * (ph + ex), low, 0.5], [c, top, 0.5], [c, top, back], [c + g * (ph + ex), low, back]], g * 0.5, 1, 0);
    k.m.paint(brick, G.id, G.bw).wall(w.e, G.a, G.a + G.bw, G.y, Math.min(G.y + G.win.floorH, eave), 0, 0, 0.03);
    P.use(WHITE);
    P.front(c - ph - 0.1, c + ph + 0.1, base - 0.05, base + 0.3, 0.28);
    for (const g of [-1, 1]) P.poly([[c + g * (ph + ex), low - 0.3], [c, top - 0.3], [c, top], [c + g * (ph + ex), low]], 0.5);
    P.use(CARVE);
    const cy = base - 0.55;
    P.poly([[c, cy - 0.9], [c + 0.75, cy + 0.1], [c, cy + 0.7], [c - 0.75, cy + 0.1]], 0.34);
    P.front(c - 1.8, c + 1.8, foot - 1.1, foot + 0.01, 0.7);
    return;
  }

  P.use(brick);
  P.front(c - BAY, c + BAY, eave - 0.3, sh, O);
  if (!lod) P.flat(c - BAY, c + BAY, eave - 0.3, 0, O, -1);
  P.front(c - ph, c + ph, sh, base + 0.3, O);
  P.poly([[c - ph, base + 0.3], [c + ph, base + 0.3], [c, base + 0.3 + rise]], O);
  P.side(c - BAY, eave - 0.3, sh, back, O, -1); P.side(c + BAY, eave - 0.3, sh, back, O, 1);
  P.side(c - ph, sh, base + 0.3, back, O, -1); P.side(c + ph, sh, base + 0.3, back, O, 1);
  P.use(w.style.roof);
  P.flat(c - BAY, c - ph, sh, back, O); P.flat(c + ph, c + BAY, sh, back, O);
  const ex = 0.35, top = base + 0.3 + rise + 0.32, low = base + 0.3 + 0.32 - (ex * rise) / ph;
  for (const g of [-1, 1]) P.f([[c + g * (ph + ex), low, 0.5], [c, top, 0.5], [c, top, back], [c + g * (ph + ex), low, back]], g * 0.5, 1, 0);

  const L = S.crest.gable!.lights!;
  k.m.paint(brick, L.id, L.bw).wall(w.e, L.a, L.a + L.bw, L.y, Math.min(L.y + L.win.floorH, eave), 0, 0, 0.03);
  const spring = head - hw;

  P.use(WHITE);
  if (lod < 2) { P.box(c - BAY - 0.1, c - ph, sh - 0.05, sh + 0.12, 0.26, -0.4); P.box(c + ph, c + BAY + 0.1, sh - 0.05, sh + 0.12, 0.26, -0.4); }
  P.box(c - ph - 0.1, c + ph + 0.1, base - 0.05, base + 0.12, 0.28);
  if (lod < 2) for (const g of [-1, 1]) P.box(g < 0 ? c - ph - ex : c + 0.5, g < 0 ? c - 0.5 : c + ph + ex, base + 0.12, base + 0.34, 0.5);
  const slope = (g: number, d0: number, d1: number, o: number, reach: number) => {
    const y = (x: number) => base + 0.3 + rise * (1 - x / ph);
    const x = ph + reach;
    P.poly([[c + g * x, y(x) + d0], [c, y(0) + d0], [c, y(0) + d1], [c + g * x, y(x) + d1]], o);
    if (lod < 2) {
      P.f([[c + g * x, y(x) + d0, O], [c, y(0) + d0, O], [c, y(0) + d0, o], [c + g * x, y(x) + d0, o]], g * 0.5, -1, 0);
      P.f([[c + g * x, y(x) + d0, O], [c + g * x, y(x) + d1, O], [c + g * x, y(x) + d1, o], [c + g * x, y(x) + d0, o]], g, 0, 0);
    }
  };
  for (const g of [-1, 1]) { slope(g, 0.08, 0.32, 0.5, ex); if (lod < 2) { P.use(WHITE2); slope(g, -0.08, 0.08, 0.3, 0.1); P.use(WHITE); } }

  const n = lod ? 5 : 14, r0 = hw + 0.22, r1 = hw + 0.5;
  if (lod === 1) { P.use(brick2); P.bar(arc(c, spring, (r0 + r1) / 2, n - 1), r1 - r0, 0.16); }
  if (lod === 0) {
    P.use(brick2);
    const A = arc(c, spring, r0, n), B = arc(c, spring, r1, n);
    for (let i = 0; i < n; i++) {
      P.poly([A[i], B[i], B[i + 1], A[i + 1]], 0.16);
      if (!lod) {
        const t = ((i + 0.5) / n) * Math.PI;
        P.f([[...A[i], 0], [...A[i + 1], 0], [...A[i + 1], 0.16], [...A[i], 0.16]], -Math.cos(t), -Math.sin(t), 0);
        P.f([[...B[i], 0], [...B[i + 1], 0], [...B[i + 1], 0.16], [...B[i], 0.16]], Math.cos(t), Math.sin(t), 0);
      }
    }
    for (const g of [-1, 1]) {
      const m = c + g * (r0 + r1) / 2;
      P.box(m - 0.32, m + 0.32, spring - 0.14, spring + 0.02, 0.22);
      P.box(c + g * (hw + 0.11) - 0.11, c + g * (hw + 0.11) + 0.11, foot, spring, 0.09);
    }
  }
  if (lod === 0) {
    P.use(WHITE);
    const lw = (2 * hw) / 5, R = 2.5 * lw, y = spring - 0.1;
    for (let i = 0; i <= 5; i++) for (const g of [-1, 1]) {
      const x = c - hw + i * lw, path: Q[] = [];
      for (let j = 0; j <= 12; j++) {
        const t = (j / 12) * 1.3, q: Q = [x + g * R * (1 - Math.cos(t)), y + R * Math.sin(t)];
        if (Math.hypot(q[0] - c, q[1] - spring) > hw && q[1] > spring) break;
        path.push(q);
      }
      P.bar(path.filter((_, j) => j % 2 === 0 || j === path.length - 1), 0.05, 0.05);
    }
    P.bar(arc(c, spring, hw - 0.03, 14), 0.08, 0.05);
  }

  const crown = spring + r1, cy = base - 0.55;
  P.use(CARVE);
  P.slab([[c - 0.17, crown - 0.3], [c + 0.17, crown - 0.3], [c + 0.3, cy - 0.85], [c - 0.3, cy - 0.85]], 0, 0.28);
  if (!lod) P.slab([[c - 0.42, cy - 0.98], [c + 0.42, cy - 0.98], [c + 0.5, cy - 0.8], [c - 0.5, cy - 0.8]], 0, 0.34);
  const shield = (f: number): Q[] => ([[0, -0.9], [0.42, -0.78], [0.62, -0.45], [0.6, -0.1], [0.78, 0.25], [0.7, 0.55], [0, 0.62], [-0.7, 0.55], [-0.78, 0.25], [-0.6, -0.1], [-0.62, -0.45], [-0.42, -0.78]] as Q[]).map(([x, y]) => [c + x * f, cy + y * f]);
  if (lod >= 2) P.poly(P.disc(c, cy, 0.7, 0.8, 6), 0.34); else P.slab(shield(1), 0, 0.34);
  if (lod < 2) {
    for (const g of [-1, 1]) {
      const m = (pts: Q[]): Q[] => pts.map(([x, y]) => [c + g * x, cy + y]);
      P.slab(m([[0.1, 0.5], [0.85, 0.45], [0.95, 0.7], [0.55, 1.0], [0.2, 1.15], [0.08, 0.95]]), 0, 0.42);
      P.slab(P.disc(c + g * 0.62, cy + 0.3, 0.24, 0.24, lod ? 6 : 10), 0.3, 0.44);
      if (!lod) P.slab(P.disc(c + g * 0.5, cy - 0.55, 0.2, 0.2, 10), 0.3, 0.42);
      if (!lod) {
        P.use(WHITE2);
        P.poly(P.disc(c + g * 0.62, cy + 0.3, 0.12, 0.12, 8), 0.445);
        P.poly(P.disc(c + g * 0.5, cy - 0.55, 0.1, 0.1, 8), 0.425);
        P.use(CARVE);
        P.poly(P.disc(c + g * 0.62, cy + 0.3, 0.06, 0.06, 6), 0.45);
      }
    }
    if (!lod) {
      P.use(WHITE2); P.poly(shield(0.62), 0.345);
      P.use(CARVE); P.slab(shield(0.52), 0.34, 0.4);
      P.slab(P.disc(c, cy + 0.62, 0.16, 0.2, 8), 0.3, 0.46);
      P.slab([[c - 0.3, cy - 0.72], [c + 0.3, cy - 0.72], [c + 0.25, cy - 0.6], [c - 0.25, cy - 0.6]], 0.34, 0.4);
    }
  }

  const bw = 1.8, d = 0.7, y0 = foot - 0.85, y1 = foot + 0.15;
  P.use(CARVE);
  P.box(c - bw, c + bw, y0 - 0.25, y0, d + 0.05);
  if (lod < 2) P.box(c - bw - 0.06, c + bw + 0.06, y1 - 0.14, y1, d + 0.08);
  if (lod >= 2) { P.front(c - bw, c + bw, y0, y1 - 0.14, d); return; }
  for (const g of [-1, 1]) {
    const a = g < 0 ? c - bw : c + bw - 0.6;
    P.box(a, a + 0.6, y0, y1 - 0.14, d);
    const m = c + g * (bw - 0.45);
    P.box(m - 0.28, m + 0.28, y0 - (lod ? 0.62 : 0.5), y0 - 0.25, d - 0.08);
    if (!lod) P.box(m - 0.22, m + 0.22, y0 - 0.68, y0 - 0.5, d - 0.3);
    if (!lod) { P.use(WHITE2); P.front(a + 0.14, a + 0.46, y0 + 0.18, y1 - 0.32, d + 0.01); P.use(CARVE); }
  }
  if (!lod) P.box(c - bw + 0.6, c + bw - 0.6, y0, y0 + 0.1, d - 0.05, d - 0.3);
  const nb = 5;
  for (let i = 0; i < nb; i++) {
    const s = c - 1.2 + (2.4 * (i + 0.5)) / nb, [x, z] = pt2(w.e, s, d - 0.17), h = y1 - y0 - 0.24, b0 = y0 + 0.1;
    if (lod) { P.front(s - 0.08, s + 0.08, b0, b0 + h, d - 0.1); continue; }
    k.m.cyl(x, b0, z, 0.1, 0.14, h * 0.3, 8, false);
    k.m.cyl(x, b0 + h * 0.3, z, 0.14, 0.06, h * 0.45, 8, false);
    k.m.cyl(x, b0 + h * 0.75, z, 0.06, 0.1, h * 0.25, 8);
  }
}

function dormer(k: MassSite, w: Wall, G: Dormer) {
  const b = k.m, { s0, s1, inset, y, head, rise } = G, e = edgeAB(pt2(w.e, 0, -inset), pt2(w.e, w.e.len, -inset));
  const T = G.back - inset, c = (s0 + s1) / 2, foot = y - 0.6, E = (s: number, h: number, o: number) => at(e, s, h, o);
  const full = !k.lod || !!k.col;
  if (k.lod >= 2 && !k.col) return;
  b.paint(G.surf);
  if (full) {
    b.wall(e, s0, s1, foot, head, s0, foot - y);
    b.faceTo([E(s1, head, -T), E(s0, head, -T), E(s0, foot, -T), E(s1, foot, -T)], -e.nx, 0, -e.nz);
    b.faceTo([E(s0, head, 0), E(c, head + rise, 0), E(s1, head, 0)], e.nx, 0, e.nz);
    b.faceTo([E(s0, head, -T), E(c, head + rise, -T), E(s1, head, -T)], -e.nx, 0, -e.nz);
  } else b.faceTo([E(s0, foot, 0), E(s1, foot, 0), E(s1, head, 0), E(c, head + rise, 0), E(s0, head, 0)], e.nx, 0, e.nz);
  for (const [s, g] of [[s0, -1], [s1, 1]] as Q[]) b.faceTo([E(s, foot, 0), E(s, foot, -T), E(s, head, -T), E(s, head, 0)], e.tx * g, 0, e.tz * g);
  const ov = Math.min(0.2, (s1 - s0) * 0.08), drop = (rise / ((s1 - s0) / 2)) * ov, f = ov * 1.3;
  for (const [s, g] of [[s0, -1], [s1, 1]] as Q[]) {
    const x = s + g * ov, yy = head - drop;
    b.paint(k.detail.style.roof);
    if (k.col) { b.faceTo([E(s, head, 0), E(c, head + rise, 0), E(c, head + rise, -T), E(s, head, -T)], 0, 1, 0); continue; }
    if (!full) { b.faceTo([E(x, yy + 0.06, f), E(c, head + rise + 0.06, f), E(c, head + rise + 0.06, -T), E(x, yy + 0.06, -T)], 0, 1, 0); continue; }
    b.faceTo([E(s, head, 0), E(c, head + rise, 0), E(c, head + rise, -T), E(s, head, -T)], 0, 1, 0);
    b.faceTo([E(x, yy + 0.06, f), E(c, head + rise + 0.06, f), E(c, head + rise + 0.06, -T), E(x, yy + 0.06, -T)], 0, 1, 0);
    b.paint(w.style.trim).faceTo([E(x, yy - 0.06, f), E(c, head + rise - 0.06, f), E(c, head + rise - 0.06, 0), E(x, yy - 0.06, 0)], 0, -1, 0);
    b.faceTo([E(x, yy - 0.06, f), E(c, head + rise - 0.06, f), E(c, head + rise + 0.08, f), E(x, yy + 0.08, f)], e.nx, 0, e.nz);
  }
  const L = G.lights;
  if (k.col || !L?.id) return;
  const a = Math.max(s0, L.a), z = Math.min(s1, L.a + L.n * L.bw), lo = Math.max(L.y, y - 0.3);
  b.paint(G.surf, L.id, L.bw).wall(e, a, z, lo, Math.min(head, L.y + L.win.floorH), a - L.a, lo - L.y, 0.02);
}

const hash = (a: number, b: number) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

function keystone(P: Pen, s: number, y0: number, y1: number) {
  const pts: Q[] = [[s - 0.1, y0], [s + 0.1, y0], [s + 0.15, y1], [s - 0.15, y1]];
  P.poly(pts, 0.07);
  if (!P.k.lod) for (const [a, b, g] of [[pts[0], pts[3], -1], [pts[1], pts[2], 1]] as [Q, Q, number][]) P.f([[...a, 0], [...b, 0], [...b, 0.07], [...a, 0.07]], g, 0, 0);
}

function dress(k: MassSite, w: Wall, belt: number, plinth: number) {
  const P = new Pen(k, w.e), lod = k.lod;
  for (const o of D.windows(k, w)) {
    const { s0, s1, y0, y1, s } = o, t = 0.1, ground = o.zone === 'ground';
    P.use(WHITE);
    if (lod === 0) {
      P.front(s0 - t, s0, y0, y1 + t, 0.05); P.front(s1, s1 + t, y0, y1 + t, 0.05);
      P.front(s0, s1, y1, y1 + t, 0.05); P.flat(s0, s1, y1, 0, 0.05, -1);
    }
    if (ground) {
      P.front(s0 - t, s1 + t, plinth, y0, 0.05);
      if (lod === 0) { P.use(WHITE2); P.front(s0 + 0.12, s1 - 0.12, plinth + 0.2, y0 - 0.2, 0.055); }
      if (lod === 0) { P.use(STONE); keystone(P, s, y1 + 0.12, belt - 0.2); }
    } else if (!lod) {
      P.front(s0 - t - 0.05, s1 + t + 0.05, y0 - 0.1, y0, 0.1);
      { P.flat(s0 - t - 0.05, s1 + t + 0.05, y0, 0, 0.1); P.flat(s0 - t - 0.05, s1 + t + 0.05, y0 - 0.1, 0, 0.1, -1); }
      { P.use(STONE); keystone(P, s, y1 + 0.1, y1 + 0.36); }
    }
    if (lod === 0) {
      const [x, z] = pt2(w.e, s);
      if (hash(Math.round(x * 3), Math.round(z * 3 + y0 * 7)) < 0.45) {
        const a = s - 0.1, b = s + 0.5;
        P.use(AC); P.box(a, b, y0 + 0.06, y0 + 0.44, 0.36, -0.1, false);
        P.use(GRILLE); P.front(a + 0.05, b - 0.05, y0 + 0.11, y0 + 0.39, 0.365);
      }
    }
  }
}

function footing(k: MassSite, w: Wall, plinth: number) {
  if (k.lod >= 2 || w.runs.reduce((t, r) => t + (r.hide > plinth ? r.s1 - r.s0 : 0), 0) <= w.e.len * 0.5) return;
  const P = new Pen(k, w.e).use(w.style.plinth);
  const doors = D.doorsOn(k, w).map((d): Q => [d.s - d.w / 2, d.s + d.w / 2]);
  for (const r of w.runs) {
    if (r.hide !== -Infinity) continue;
    let a = r.s0;
    for (const [p, q] of [...doors.sort((u, v) => u[0] - v[0]), [r.s1, r.s1] as Q]) {
      const b = Math.min(p, r.s1);
      if (b > a + 0.05) P.box(a, b, Math.min(k.mass.y0, k.mass.foot) - 1, plinth, 0.08, 0, false);
      a = Math.max(a, q);
    }
  }
}

const GLASS: Surf = { s: SURF.glass, c: 0x2f3a40 };

function door(k: MassSite, d: Door, belt: number) {
  if (k.lod >= 2 && !k.col) return;
  const w = d.wall, e = w.e;
  if (w.runs.some((r) => r.hide > d.ground + 1) && e.nx < -0.9 && pt2(e, d.s)[0] < 600) return;
  const dir = d.s < 3.5 ? 1 : e.len - d.s < 3.5 ? -1 : 0, run = dir && d.rise >= 0.3 ? Math.min(7, d.rise * 10) : 0;
  const F = D.stoop(k, d, { width: 3.4, landing: 1.5, rails: k.lod && !k.col ? 'none' : run ? (dir > 0 ? 'left' : 'right') : 'both', rail: 'bars', railColor: WHITE });
  const P = new Pen(k, e);
  if (F && run) {
    const a = dir > 0 ? F.s1 : F.s0, b = a + dir * run, o = F.landing, [x, z] = pt2(e, b, o / 2), g = Math.min(F.top - 0.1, k.groundY(x, z));
    P.use(D.palette(w).steps);
    P.f([[a, F.top, 0], [b, g, 0], [b, g, o], [a, F.top, o]], 0, 1, 0);
    P.poly([[a, g - 0.8], [b, g - 0.8], [b, g], [a, F.top]], o);
    if (!k.lod || k.col) D.railing(k, w, { path: [[a, F.top, o - 0.06], [b, g, o - 0.06]], kind: 'bars', color: WHITE });
  }
  if (k.col) return;
  const y = d.ground + d.rise, head = y + d.h, a = d.s - d.w / 2, b = d.s + d.w / 2, stair = stairs.get(w);
  let room = Math.min(a, e.len - b);
  for (const o of D.windows(k, w)) if (o.y0 < head && o.y1 > y) room = Math.min(room, Math.max(a - o.s1, o.s0 - b) - 0.15);
  const j = Math.max(0.2, Math.min(stair ? 0.25 : 0.42, room)), top = stair ? head + 0.2 : Math.max(head + 0.3, Math.min(belt - 0.3, head + 0.95));
  P.use(WHITE);
  P.box(a - j, a, y, top, 0.3, 0, false); P.box(b, b + j, y, top, 0.3, 0, false);
  P.box(a, b, head, top, 0.24);
  P.box(a - j - 0.08, b + j + 0.08, top, top + 0.14, 0.4);
  if (top - head > 0.6) {
    P.use(GLASS); P.front(a + 0.1, b - 0.1, head + 0.16, top - 0.12, 0.25);
    if (!k.lod) { P.use(WHITE); for (const f of [1, 2, 3]) { const s = a + 0.1 + ((b - a - 0.2) * f) / 4; P.front(s - 0.025, s + 0.025, head + 0.16, top - 0.12, 0.26); } }
  }
  if (!k.lod) {
    P.use(WHITE2);
    for (const s of [a - j, b]) P.front(s + 0.1, s + j - 0.1, y + 0.4, top - 0.3, 0.305);
    P.use(WHITE);
    P.box(a - j - 0.04, a, y, y + 0.28, 0.34, 0, false); P.box(b, b + j + 0.04, y, y + 0.28, 0.34, 0, false);
  }
}

function spouts(k: MassSite, walls: Wall[]) {
  if (k.lod) return;
  walls.forEach((w, i) => {
    const prev = walls[(i + walls.length - 1) % walls.length], e = w.e, s = 0.6;
    if (prev.e.tx * e.tz - prev.e.tz * e.tx >= 0 || e.len < 6) return;
    const r = w.runs.find((q) => s >= q.s0 && s <= q.s1);
    if (!r || r.hide !== -Infinity || r.clear < 2) return;
    if (D.windows(k, w).some((o) => o.s0 < s + 0.35) || D.doorsOn(k, w).some((d) => d.s < s + 2)) return;
    const [x, z] = pt2(e, s, 0.3), g = k.groundY(x, z), top = k.mass.y1 - 0.4, P = new Pen(k, e).use(WHITE);
    P.box(s - 0.06, s + 0.06, g, top - 0.3, 0.26, 0.14, false);
    P.box(s - 0.18, s + 0.18, top - 0.35, top, 0.36);
  });
}

function build(k: MassSite) {
  if (k.index !== 0) return;
  const st = k.detail.style, g = st.ground;
  if (!g) return;
  const y = k.mass.y0, plinth = y + st.plinthH;
  const belt = y + (g.win.sill + g.win.h + 0.05 + g.h + st.win.sill - 0.15) / 2;
  D.budget(k, [8000, 1500, 400]);
  for (const d of k.doors) door(k, d, belt);
  const walls = k.detail.walls.filter((w) => !w.ring);
  for (const w of walls) { const S = stairs.get(w); if (S) stairEnd(k, w, S); }
  for (const w of walls) for (const G of dormers.get(w) ?? []) dormer(k, w, G);
  if (k.col) return;
  if (k.lod >= 2) {
    const t = k.mass.y1 - 0.02;
    k.m.paint(WHITE).sweep(k.mass.poly[0], [[0.3, t - 0.3], [0.6, t]], undefined, (i) => walls[i]?.fit?.crossings.map(([a, b]): Q => [a / walls[i].e.len, b / walls[i].e.len]));
  } else D.cornice(k, walls, { kind: 'modillion', h: 0.44, d: 0.6, pitch: 0.8, color: WHITE });
  spouts(k, walls);
  for (const w of walls) {
    footing(k, w, plinth);
    if (k.lod < 2) dress(k, w, belt, plinth);
  }
}

export default { id: 'osm:way/1374193524', keepCorrections: true, arrange, draw: build, collide: build } satisfies Site;
