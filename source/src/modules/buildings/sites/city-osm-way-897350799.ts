import { SURF, at, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf2f0ea };
const SHADE: Surf = { s: SURF.plain, c: 0xd8d6cf };
const GLASS: Surf = { s: SURF.plain, c: 0x46505a };
const BLUE: Surf = { s: SURF.louver, c: 0x6a7c98 };
const BRICK: Surf = { s: SURF.brick, c: 0xa0583f };
const CAP: Surf = { s: SURF.plain, c: 0x8a8a86 };

type Q = [number, number];
const face = (k: MassSite, e: Edge, pts: Q[], o: number) => k.m.faceTo(pts.map(([s, y]) => at(e, s, y, o)), e.nx, 0, e.nz);
const arc = (c: number, y: number, rx: number, ry: number, n: number): Q[] => Array.from({ length: n + 1 }, (_, i) => [c + Math.cos((i / n) * Math.PI) * rx, y + Math.sin((i / n) * Math.PI) * ry]);

function entry(k: MassSite) {
  const d = D.mainDoor(k);
  if (!d) return;
  const { m, lod } = k, e = d.wall.e, c = d.s, y = d.ground + d.rise, hw = d.w / 2, top = y + d.h;
  const P = (s: number, h: number, o: number): P3 => at(e, s, h, o);
  const lite = lod > 0, sp = hw + 0.36, spring = top + 0.1, dep = 0.8, out = sp + 0.38, beam = spring + 0.22, peak = beam + 0.82, rise = 0.5;
  D.stoop(k, d, { width: 2.4, landing: 1.0, rails: 'none', replaceRails: true });
  if (k.col) return;
  const ov = out + 0.12;
  m.paint(k.detail.style.roof);
  for (const g of [-1, 1]) m.faceTo([P(c + g * ov, beam + 0.08, 0), P(c + g * ov, beam + 0.08, dep + 0.1), P(c, peak, dep + 0.1), P(c, peak, 0)], e.tx * g, 1, e.tz * g);
  m.paint(WHITE);
  if (lod === 2) { face(k, e, [[c - out, spring], [c + out, spring], [c + out, beam + 0.1], [c, peak], [c - out, beam + 0.1]], dep); return; }
  const n = lod ? 4 : 12, A = arc(c, spring, sp, rise, n);
  const under = (s: number) => beam + 0.08 + (peak - beam - 0.08) * (1 - Math.abs(s - c) / ov);
  for (const o of lod ? [dep] : [dep, dep - 0.12]) {
    const dir = o === dep ? 1 : -1, f = (q: Q[]) => m.faceTo(q.map(([s, h]) => P(s, h, o)), e.nx * dir, 0, e.nz * dir);
    for (let i = 0; i < n; i++) f([A[i], A[i + 1], [A[i + 1][0], under(A[i + 1][0])], [A[i][0], under(A[i][0])]]);
    for (const g of [-1, 1]) f([[c + g * sp, spring], [c + g * out, spring], [c + g * out, under(c + g * out)], [c + g * sp, under(c + g * sp)]]);
  }
  for (const g of [-1, 1]) {
    const a = Math.min(c + g * sp, c + g * out), b = Math.max(c + g * sp, c + g * out);
    m.paint(WHITE);
    if (lod) { const s = c + g * out; m.faceTo([P(s, spring, 0), P(s, spring, dep), P(s, beam + 0.1, dep), P(s, beam + 0.1, 0)], e.tx * g, 0, e.tz * g); }
    else m.ebox(e, a, b, spring, beam + 0.1, 0, dep - 0.01);
    const p = c + g * (sp + 0.14);
    m.relief(e, p - 0.14, p + 0.14, y, spring, 0.12, lite);
    if (!lod) m.ebox(e, p - 0.12, p + 0.12, spring - 0.3, spring, 0.1, dep - 0.15);
    if (!lod) {
      m.beam(P(p, spring - 0.95, 0.1), P(p, spring - 0.25, dep - 0.25), 0.16);
      m.relief(e, p - 0.18, p + 0.18, y, y + 0.3, 0.16);
      m.relief(e, p - 0.18, p + 0.18, spring - 1.1, spring - 0.95, 0.16);
    }
    if (!lod) m.beam(P(c + g * ov, beam + 0.02, dep + 0.08), P(c, peak - 0.04, dep + 0.08), 0.14);
  }
  m.paint(SHADE);
  for (let i = 0; i < n; i++) m.faceTo([P(A[i][0], A[i][1], 0), P(A[i + 1][0], A[i + 1][1], 0), P(A[i + 1][0], A[i + 1][1], dep), P(A[i][0], A[i][1], dep)], 0, -1, 0);
  m.paint({ s: SURF.lamp, c: 0xffe2a8 }).ebox(e, c - 0.08, c + 0.08, spring + 0.12, spring + 0.34, 0.4, 0.56);
  if (!lod) m.paint({ s: SURF.plain, c: 0x2a2a2a }).ebox(e, c - 0.02, c + 0.02, spring + 0.34, spring + rise, 0.46, 0.5);
  m.paint(WHITE).relief(e, c - sp, c + sp, top, spring, 0.1, lite);
  face(k, e, arc(c, spring, sp, rise, n), 0.06);
  for (const g of [-1, 1]) m.relief(e, Math.min(c + g * hw, c + g * sp), Math.max(c + g * hw, c + g * sp), y, top, 0.1, lite);
  m.paint(GLASS);
  const fr = hw;
  face(k, e, arc(c, spring + 0.03, fr, 0.36, n), 0.08);
  for (const g of [-1, 1]) { const s = c + g * (hw + 0.19); m.wall(e, s - 0.09, s + 0.09, y + 0.6, top - 0.05, 0, 0, 0.11); }
  if (!lod) {
    m.paint(WHITE);
    for (let i = 1; i < 5; i++) {
      const t = (i / 5) * Math.PI, ex = c + Math.cos(t) * fr, ey = spring + 0.03 + Math.sin(t) * 0.36;
      face(k, e, [[c - 0.02, spring + 0.03], [c + 0.02, spring + 0.03], [ex + 0.02, ey], [ex - 0.02, ey]], 0.09);
    }
    face(k, e, arc(c, spring + 0.03, 0.16, 0.12, 6), 0.095);
  }
}

function chimney(k: MassSite) {
  const { m, mass: q, lod } = k, B = q.box, x = B.minX + 0.7, z = (B.minZ + B.maxZ) / 2 + 0.3, top = k.detail.roof.top + 1.0;
  m.paint(BRICK).box(x, q.y1, z, 0.8, top - q.y1, 1.5, 1, 0, 1);
  if (lod === 2) return;
  m.paint(CAP).box(x, top + 0.25, z, 1.0, 0.1, 1.7, 1, 0, 0);
  if (!lod) for (const a of [-1, 1]) for (const b of [-1, 1]) m.box(x + a * 0.35, top, z + b * 0.7, 0.06, 0.25, 0.06, 1, 0, 3);
}

function build(k: MassSite) {
  if (k.mass.part !== 0) return;
  entry(k);
  if (k.col) return;
  chimney(k);
  const w = D.wallsFacing(k, 'S')[0];
  if (!w || k.lod === 2) return;
  const e = w.e, m = k.m, wins = D.windows(k, w).slice().sort((a, b) => a.sill - b.sill || a.s - b.s);
  const groups: { s0: number; s1: number; y0: number; y1: number }[] = [];
  for (const o of wins) {
    const l = groups[groups.length - 1];
    if (l && Math.abs(l.y0 - o.sill) < 0.1 && o.s0 - l.s1 < 0.6) l.s1 = o.s1; else groups.push({ s0: o.s0, s1: o.s1, y0: o.sill, y1: o.y1 });
  }
  for (const o of groups) {
    const op = D.opening(w, o.s0, o.s1, o.y0, o.y1);
    D.surround(k, op, { sill: 'wood', head: { kind: 'cap', h: 0.08, d: 0.1 }, casing: 0.12, color: WHITE });
    m.paint(BLUE);
    const sw = o.s1 - o.s0 > 1.4 ? 0.6 : 0.42;
    m.relief(e, o.s0 - 0.14 - sw, o.s0 - 0.14, o.y0, o.y1, 0.05, k.lod > 0);
    m.relief(e, o.s1 + 0.14, o.s1 + 0.14 + sw, o.y0, o.y1, 0.05, k.lod > 0);
  }
  m.paint(WHITE);
  m.relief(e, 0, 0.18, k.mass.y0 + 0.45, k.mass.y1, 0.04, true);
  m.relief(e, e.len - 0.18, e.len, k.mass.y0 + 0.45, k.mass.y1, 0.04, true);
  D.eaves(k, k.lod ? [w] : D.outerWalls(k), { frieze: 0.25, color: WHITE });
}

export default {
  id: 'osm:way/897350799',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', bands: true }); },
  draw: build,
  collide: build,
} satisfies Site;
