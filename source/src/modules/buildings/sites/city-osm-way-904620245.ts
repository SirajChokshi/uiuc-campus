import { SURF, at, type MassSite, type Site, type Surf, type Door, type Edge, type P3 } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xeeeae0 };
const SHADE: Surf = { s: SURF.plain, c: 0xcfc8b6 };
const STONE: Surf = { s: SURF.stone, c: 0xd8ccb0 };
const STEP: Surf = { s: SURF.concrete, c: 0xa9a59c };
const GLASS: Surf = { s: SURF.glass, c: 0x3a4448 };
const WINS: number[][] = [[1522.6, 902.8, -1, 0, 1.9, 1.1, 1.5], [1522.6, 902.8, -1, 0, 1.9, 4.15, 1.5], [1522.6, 908.3, -1, 0, 1.9, 1.1, 1.5], [1522.6, 908.3, -1, 0, 1.9, 4.15, 1.5], [1516.1, 910, 0, -1, 1.9, 1.1, 1.5], [1516.1, 910, 0, -1, 1.9, 4.15, 1.5]];

function skin(k: MassSite, e: Edge, faces: string, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
  const m = k.m, P = (s: number, y: number, o: number): P3 => at(e, s, y, o);
  if (faces.includes('f')) m.faceTo([P(s0, y0, o1), P(s1, y0, o1), P(s1, y1, o1), P(s0, y1, o1)], e.nx, 0, e.nz);
  if (faces.includes('k')) m.faceTo([P(s0, y0, o0), P(s1, y0, o0), P(s1, y1, o0), P(s0, y1, o0)], -e.nx, 0, -e.nz);
  if (faces.includes('l')) m.faceTo([P(s0, y0, o0), P(s0, y0, o1), P(s0, y1, o1), P(s0, y1, o0)], -e.tx, 0, -e.tz);
  if (faces.includes('r')) m.faceTo([P(s1, y0, o0), P(s1, y0, o1), P(s1, y1, o1), P(s1, y1, o0)], e.tx, 0, e.tz);
  if (faces.includes('t')) m.faceTo([P(s0, y1, o0), P(s1, y1, o0), P(s1, y1, o1), P(s0, y1, o1)], 0, 1, 0);
  if (faces.includes('b')) m.faceTo([P(s0, y0, o0), P(s1, y0, o0), P(s1, y0, o1), P(s0, y0, o1)], 0, -1, 0);
}

function surround(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, s = d.s, y = d.ground + d.rise, hw = d.w / 2, top = y + d.h, out = d.seat ?? 0;
  const R = (a: number, b: number, y0: number, y1: number, o: number) => m.relief(e, s + a, s + b, y0, y1, out + o, k.lod > 0);
  const P = hw + 0.08, Q = P + 0.3, head = top + 0.5;
  m.paint(WHITE);
  if (k.lod) {
    const F = (a: number, b: number, y0: number, y1: number, o: number) => m.wall(e, s + a, s + b, y0, y1, 0, 0, out + o);
    if (k.lod === 2) { F(-Q, -hw + 0.1, y, head + 0.1, 0.2); F(hw - 0.1, Q, y, head + 0.1, 0.2); F(-hw + 0.1, hw - 0.1, top - 0.1, head + 0.1, 0.2); F(-hw + 0.1, hw - 0.1, y, y + 0.62, 0.2); return; }
    F(-Q, -hw + 0.1, y, head, 0.2); F(hw - 0.1, Q, y, head, 0.2);
    F(-hw + 0.1, hw - 0.1, y, y + 0.62, 0.2); F(-hw + 0.1, hw - 0.1, y + 1.05, y + 1.13, 0.2);
    F(-hw + 0.1, hw - 0.1, top - 0.1, top + 0.08, 0.2); F(-hw + 0.1, hw - 0.1, top + 0.34, head, 0.2);
    skin(k, e, 'ft', s - Q - 0.1, s + Q + 0.1, head, head + 0.1, out, out + 0.38);
    m.paint(GLASS); F(-P, P, top + 0.08, top + 0.34, 0.04);
    const base = head + 0.1, arc = (w: number, r: number, o: number) => [0, 1, 2, 3, 4].map((j) => at(e, s + (j / 2 - 1) * w, base + r * (1 - (j / 2 - 1) ** 2), out + o));
    const A = arc(Q + 0.08, 0.4, 0.38), B = arc(Q + 0.08, 0.4, 0);
    m.paint(WHITE); m.faceTo(A, e.nx, 0, e.nz);
    for (let j = 0; j < 4; j++) m.faceTo([A[j], A[j + 1], B[j + 1], B[j]], 0, 1, 0);
    m.paint(SHADE); m.faceTo(arc(Q - 0.12, 0.27, 0.4), e.nx, 0, e.nz);
    D.course(k, d.wall, { y: k.model.base + 4.03, h: 0.16, d: 0.07, color: STONE });
    m.paint(STEP); skin(k, e, 'flrt', s - 1.0, s + 1.0, d.ground - 0.4, Math.max(y, d.ground + 0.06), out, out + 1.2);
    return;
  }
  R(-Q, -P, y, head, 0.22); R(P, Q, y, head, 0.22);
  R(-P, -hw, y, top, 0.2); R(hw, P, y, top, 0.2);
  R(-P, P, top, top + 0.08, 0.2);
  const f0 = out + 0.13;
  m.wall(e, s - hw, s + hw, y, y + 0.62, 0, 0, f0);
  m.wall(e, s - hw, s - hw + 0.1, y + 0.62, top, 0, 0, f0); m.wall(e, s + hw - 0.1, s + hw, y + 0.62, top, 0, 0, f0);
  m.wall(e, s - hw + 0.1, s + hw - 0.1, top - 0.1, top, 0, 0, f0);
  m.wall(e, s - hw + 0.1, s + hw - 0.1, y + 1.05, y + 1.13, 0, 0, f0);
  R(-P, P, top + 0.34, head, 0.14);
  R(-Q - 0.1, Q + 0.1, head, head + 0.1, 0.38);
  if (k.lod === 2) return;
  m.paint(GLASS); m.wall(e, s - P, s + P, top + 0.08, top + 0.34, 0, 0, out + 0.04);
  const W = Q + 0.08, base = head + 0.1, rise = 0.4, n = k.lod ? 4 : 12, w2 = W - 0.2, r2 = rise - 0.13, f = 0.38;
  const arc = (i: number, w: number, r: number, o: number) => { const t = (i / n) * 2 - 1; return at(e, s + t * w, base + r * (1 - t * t), out + o); };
  for (let i = 0; i < n; i++) {
    const a = arc(i, W, rise, f), b = arc(i + 1, W, rise, f), c = arc(i, w2, r2, f), g = arc(i + 1, w2, r2, f);
    const ci = arc(i, w2, r2, 0.12), gi = arc(i + 1, w2, r2, 0.12);
    m.paint(WHITE);
    m.faceTo([a, b, g, c], e.nx, 0, e.nz);
    m.faceTo([a, b, arc(i + 1, W, rise, 0), arc(i, W, rise, 0)], 0, 1, 0);
    if (k.lod === 0) m.faceTo([c, g, gi, ci], 0, -1, 0);
    m.paint(SHADE);
    m.faceTo([ci, gi, [gi[0], base, gi[2]], [ci[0], base, ci[2]]], e.nx, 0, e.nz);
  }
  if (k.lod === 0) {
    m.paint(WHITE);
    for (const g of [-1, 1]) {
      const a = Math.min(g * (P - 0.03), g * (Q + 0.03)), b = Math.max(g * (P - 0.03), g * (Q + 0.03));
      R(a, b, y, y + 0.3, 0.26); R(a, b, head - 0.12, head, 0.26);
    }
    for (const g of [-1, 0, 1]) R(g * 0.28 - 0.015, g * 0.28 + 0.015, top + 0.08, top + 0.34, 0.07);
    m.paint(SHADE); m.wall(e, s - hw + 0.16, s + hw - 0.16, y + 0.14, y + 0.5, 0, 0, f0 + 0.005);
  }
  D.course(k, d.wall, { y: k.model.base + 4.03, h: 0.16, d: 0.07, color: STONE });
  m.paint(STEP); m.ebox(e, s - 1.0, s + 1.0, d.ground - 0.4, Math.max(y, d.ground + 0.06), out, out + 1.2, 1);
}

function windows(k: MassSite) {
  if (k.lod > 1) return;
  const m = k.m, o = k.lod === 0 && k.fine ? -0.1 : 0.03;
  m.paint(WHITE);
  for (const [x, z, nx, nz, w, y0, h] of WINS) {
    const wall = k.detail.walls.find((q) => !q.ring && q.e.nx * nx + q.e.nz * nz > 0.9 && Math.abs((x - q.e.a[0]) * q.e.nx + (z - q.e.a[1]) * q.e.nz) < 0.3);
    if (!wall) continue;
    const e = wall.e, s = (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
    if (s < 0 || s > e.len) continue;
    const lo = k.model.base + y0, hi = lo + h, c = w * 0.27, mid = lo + h / 2;
    for (const g of [-1, 1]) {
      m.wall(e, s + g * c - 0.04, s + g * c + 0.04, lo, hi, 0, 0, o);
      if (k.lod === 0) m.wall(e, Math.min(s + g * c, s + (g * w) / 2), Math.max(s + g * c, s + (g * w) / 2), mid - 0.025, mid + 0.025, 0, 0, o + 0.005);
    }
  }
}

export default {
  id: 'osm:way/904620245',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'none' }); },
  draw(k) {
    for (const d of k.doors) if (d.main) surround(k, d);
    windows(k);
    if (k.lod === 1) D.course(k, D.outerWalls(k), { y: k.mass.y1 - 0.195, h: 0.35, d: 0.14, color: WHITE, avoid: false });
    else if (k.lod > 1) { k.m.paint(WHITE); for (const w of D.outerWalls(k)) k.m.wall(w.e, 0, w.e.len, k.mass.y1 - 0.3, k.mass.y1 - 0.02, 0, 0, 0.14); }
    else D.cornice(k, D.outerWalls(k), { kind: 'plain', h: 0.35, d: 0.14, color: WHITE });
  },
} satisfies Site;
