
import { SURF, at, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type XZ } from './_api.ts';

const GREEN = 0x557f6c;
const ROOF: Surf = { s: SURF.seam, c: GREEN };
const FASCIA: Surf = { s: SURF.seam, c: shade(GREEN, 0.85) };
const CAP: Surf = { s: SURF.plain, c: shade(GREEN, 0.6) };
const SOFFIT: Surf = { s: SURF.plain, c: 0x8d9a92 };
const STONE: Surf = { s: SURF.dressed, c: 0xd8ccb4 };
const PAVE: Surf = { s: SURF.concrete, c: 0xb4b0a6 };
const PLANT: Surf = { s: SURF.metal, c: 0x9a9d9c };

const RISE = 2.3, HIP = 5.2, GABLE = 1.7, OUT = 0.35, LIFT = 0.12;
const LOW = 4.4;

interface Frame { o: XZ; ux: number; uz: number; L: number; D: number; cu: number; hw: number; tip: number; y: number }

function frame(k: MassSite): Frame | null {
  const ws = k.detail.walls, S = ws.find((w) => w.e.nz > 0.9), N = ws.find((w) => w.e.nz < -0.9);
  const A = ws.find((w) => w.e.nx > 0.4 && w.e.nz < -0.4), B = ws.find((w) => w.e.nx < -0.4 && w.e.nz < -0.4);
  if (!S || !N || !A || !B) return null;
  const { a, tx, tz, len } = S.e;
  const U = (p: XZ) => (p[0] - a[0]) * tx + (p[1] - a[1]) * tz, V = (p: XZ) => (p[0] - a[0]) * tz - (p[1] - a[1]) * tx;
  const D = Math.max(V(A.e.a), V(B.e.b), V(N.e.a), V(N.e.b));
  return { o: a, ux: tx, uz: tz, L: len, D, cu: U(A.e.b), hw: Math.max(U(A.e.a) - U(A.e.b), U(A.e.b) - U(B.e.b)), tip: V(A.e.b), y: k.mass.y1 + LIFT };
}
const P = (f: Frame, u: number, v: number, h: number): P3 => [f.o[0] + f.ux * u + f.uz * v, f.y + h, f.o[1] + f.uz * u - f.ux * v];
const U = (f: Frame, p: XZ) => (p[0] - f.o[0]) * f.ux + (p[1] - f.o[1]) * f.uz;
const gable = (f: Frame, p: XZ, o: number) => GABLE * Math.max(0, 1 - Math.abs(U(f, p) - f.cu) / (f.hw + o));
const prow = (w: Wall) => Math.abs(w.e.nx) > 0.4 && w.e.nz < -0.4;

function roof(k: MassSite, f: Frame, solid = false) {
  const m = k.m, o = solid ? 0 : OUT, { L, D, cu } = f, hw = f.hw + o, mid = D / 2;
  const up = (pts: P3[], du: number, dv: number) => m.faceTo(pts, f.ux * du + f.uz * dv, 2, f.uz * du - f.ux * dv);
  const a = P(f, -o, -o, 0), b = P(f, L + o, -o, 0), c = P(f, L + o, D + o, 0), d = P(f, -o, D + o, 0);
  const r0 = P(f, HIP, mid, RISE), r1 = P(f, L - HIP, mid, RISE);
  m.paint(ROOF);
  up([a, b, r1, r0], 0, -1); up([c, d, r0, r1], 0, 1); up([d, a, r0], -1, 0); up([b, c, r1], 1, 0);
  const ws = k.detail.walls, R = corners(ws, o), back = D + o - (GABLE / RISE) * (mid + o) - 0.3;
  const G = (p: XZ): P3 => [p[0], f.y + gable(f, p, o), p[1]];
  let g0 = P(f, cu, f.tip, GABLE);
  const g1 = P(f, cu, back, GABLE);
  ws.forEach((w, i) => {
    if (!prow(w)) return;
    const A = R[i], B = R[(i + 1) % ws.length], [n, q] = Math.abs(U(f, A) - cu) < Math.abs(U(f, B) - cu) ? [A, B] : [B, A];
    const s = Math.sign(U(f, q) - cu);
    g0 = G(n);
    up([G(q), g0, g1, P(f, cu + s * hw, D - 0.5, 0)], s, 0);
  });
  if (solid) return;
  if (k.lod < 2) {
    m.paint(CAP);
    const t = 0.05;
    m.beam([r0[0], r0[1] + t, r0[2]], [r1[0], r1[1] + t, r1[2]], 0.16);
    m.beam([g0[0], g0[1] + t, g0[2]], P(f, cu, back + 0.3, GABLE + t), 0.14);
    if (k.lod === 0) for (const [p, q] of [[a, r0], [d, r0], [b, r1], [c, r1]]) m.beam([p[0], p[1] + t, p[2]], [q[0], q[1] + t, q[2]], 0.14);
  }
  const u = cu + 6.2, v = D - 5.6, h = (RISE * (5.6 + o)) / (mid + o), [x, y, z] = P(f, u, v, h);
  if (k.lod < 2) {
    m.paint(PLANT).box(x, y - 0.4, z, 1.5, 1.05, 1.1, f.ux, f.uz);
    if (k.lod === 0) m.paint({ s: SURF.metal, c: 0x3a3c3c }).cyl(x, y + 0.65, z, 0.4, 0.4, 0.06, 10);
  }
}

function corners(ws: Wall[], d: number): XZ[] {
  return ws.map((w, i) => {
    const p = ws[(i + ws.length - 1) % ws.length].e, q = w.e, s = d / Math.max(0.35, 1 + p.nx * q.nx + p.nz * q.nz);
    return [q.a[0] + (p.nx + q.nx) * s, q.a[1] + (p.nz + q.nz) * s];
  });
}

function fascia(k: MassSite, f: Frame, solid = false) {
  const m = k.m, ws = k.detail.walls, base = k.model.base, o = solid ? 0 : OUT;
  const R = corners(ws, o), R2 = corners(ws, o + 0.06);
  const X = (p: XZ, y: number): P3 => [p[0], y, p[1]];
  ws.forEach((w, i) => {
    const { e } = w, j = (i + 1) % ws.length, A = R[i], B = R[j], pr = prow(w);
    const y0 = base + LOW;
    const top = (p: XZ) => f.y + (pr ? gable(f, p, o) : 0);
    const ta = top(A), tb = top(B);
    if (solid || !pr) m.paint(FASCIA).faceTo([X(A, y0), X(B, y0), X(B, tb), X(A, ta)], e.nx, 0, e.nz);
    else {
      m.paint(FASCIA).faceTo([X(A, y0), X(B, y0), X(B, f.y), X(A, f.y)], e.nx, 0, e.nz);
      m.faceTo([X(e.a, f.y), X(A, f.y), X(B, f.y), X(e.b, f.y)], 0, 1, 0);
      m.paint(w.style.wall, 0, k.gr).wall(e, 0, e.len, k.mass.y1 - 0.05, top(e.a), 0, k.mass.y1 - base, 0, top(e.b));
      if (k.lod < 2) {
        const r = 0.22;
        m.paint(SOFFIT).faceTo([X(e.a, top(e.a) - r), X(A, ta - r), X(B, tb - r), X(e.b, top(e.b) - r)], 0, -1, 0);
        m.paint(FASCIA).faceTo([X(A, ta - r), X(B, tb - r), X(B, tb), X(A, ta)], e.nx, 0, e.nz);
      } else m.paint(FASCIA).faceTo([X(A, ta - 0.3), X(B, tb - 0.3), X(B, tb), X(A, ta)], e.nx, 0, e.nz);
    }
    if (solid || k.lod === 2) return;
    m.paint(SOFFIT).faceTo([X(e.a, y0), X(A, y0), X(B, y0), X(e.b, y0)], 0, -1, 0);
    if (k.lod > 0) return;
    m.paint(CAP);
    const C = R2[i], E = R2[j];
    for (const [la, lb, ha, hb] of [[ta - 0.12, tb - 0.12, ta + 0.04, tb + 0.04], [y0, y0, y0 + 0.1, y0 + 0.1]]) {
      m.faceTo([X(C, la), X(E, lb), X(E, hb), X(C, ha)], e.nx, 0, e.nz);
      m.faceTo([X(A, la), X(C, la), X(E, lb), X(B, lb)], 0, -1, 0);
      m.faceTo([X(A, ha), X(C, ha), X(E, hb), X(B, hb)], 0, 1, 0);
    }
    if (e.nz < -0.9) {
      m.paint({ s: SURF.lamp, c: 0xfff1d6 });
      for (let s = 2; s < e.len - 1; s += 3.8) m.faceTo([at(e, s - 0.1, y0 - 0.01, 0.08), at(e, s + 0.1, y0 - 0.01, 0.08), at(e, s + 0.1, y0 - 0.01, 0.28), at(e, s - 0.1, y0 - 0.01, 0.28)], 0, -1, 0);
    }
  });
}

function sills(k: MassSite) {
  if (k.lod > 0) return;
  k.m.paint(STONE);
  for (const w of k.detail.walls) {
    const ps = (w.fit?.panels ?? []).filter((p) => p.win).sort((p, q) => p.s0 - q.s0);
    let s = 0;
    for (const p of ps) {
      const c = p.a + p.bw / 2, a = c - p.win!.w / 2, b = c + p.win!.w / 2, y = p.base + p.win!.sill;
      k.m.relief(w.e, a - 0.1, b + 0.1, y - 0.14, y, 0.09);
      if (a - 0.1 - s > 0.05) k.m.relief(w.e, s, a - 0.1, y - 0.2, y - 0.02, 0.03);
      s = b + 0.1;
    }
    if (ps.length && w.e.len - s > 0.05) {
      const p = ps[0], y = p.base + p.win!.sill;
      k.m.relief(w.e, s, w.e.len, y - 0.2, y - 0.02, 0.03);
    }
  }
}

function walk(k: MassSite, e: Edge, s0: number, s1: number, d: number) {
  const n = Math.max(1, Math.round((s1 - s0) / 3));
  const G = (s: number, o: number, h = 0.07): P3 => { const p = at(e, s, 0, o); p[1] = k.groundY(p[0], p[2]) + h; return p; };
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n;
    k.m.faceTo([G(a, 0), G(b, 0), G(b, d), G(a, d)], 0, 1, 0);
    k.m.faceTo([G(a, d, -0.2), G(b, d, -0.2), G(b, d), G(a, d)], e.nx, 0, e.nz);
  }
}

export default {
  id: 'osm:way/1317617070',
  keepCorrections: true,
  arrange(_city, model) {
    const d = model.detail?.[0];
    if (d && d.walls.length === 7) d.roof = { ...d.roof, faces: [], walls: [], ridges: [], eaves: [], flat: [] };
  },
  collide(k) {
    const f = frame(k);
    if (f) { roof(k, f, true); fascia(k, f, true); }
  },
  draw(k) {
    const f = frame(k);
    if (!f) return;
    roof(k, f);
    fascia(k, f);
    sills(k);
    if (k.lod === 0) {
      k.m.paint(PAVE);
      for (const w of k.detail.walls) if (w.e.nz < -0.4) walk(k, w.e, 0, w.e.len, 1.8);
    }
  },
} satisfies Site;
