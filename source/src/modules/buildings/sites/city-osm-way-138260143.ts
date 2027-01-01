import { SURF, type MassSite, type P3, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE = { s: SURF.plain, c: 0xefede6 };
const STONE = { s: SURF.dressed, c: 0xd6cdb8 };
const CARVED = { s: SURF.dressed, c: 0xc4b79c };
const IRON = { s: SURF.metal, c: 0x1e1e20 };
const GLASS = { s: SURF.glass, c: 0x3c4650 };
const POT = { s: SURF.terracotta, c: 0xa65a3c };
const C = 884.3, Z = 1091.2, R = 1.9;
const COLS: [number, number][] = [[C - 1.1, Z - 1.3], [C + 1.1, Z - 1.3]];
const CHIMNEYS: [number, number][] = [[C - 12.0, 1097.6], [C + 12.0, 1097.6], [C - 6.6, 1100.8], [C + 6.6, 1100.8]];

const arc = (r: number, t: number, y: number): P3 => [C + r * Math.cos(t * Math.PI), y, Z - r * Math.sin(t * Math.PI)];

function half(k: MassSite, r: number, y0: number, y1: number, n: number, under = false) {
  const m = k.m, top: P3[] = [];
  for (let i = 0; i <= n; i++) top.push(arc(r, i / n, y1));
  for (let i = 0; i < n; i++) {
    const a = arc(r, i / n, y0), b = arc(r, (i + 1) / n, y0), t = ((i + 0.5) / n) * Math.PI;
    m.faceTo([a, b, top[i + 1], top[i]], Math.cos(t), 0, -Math.sin(t));
  }
  m.faceTo(top, 0, 1, 0);
  if (under) m.faceTo(top.map((p): P3 => [p[0], y0, p[2]]), 0, -1, 0);
}

function oval(k: MassSite, x: number, y: number, rx: number, ry: number, o: number, n: number) {
  const p: P3[] = [];
  for (let i = 0; i < n; i++) { const t = (i / n) * 2 * Math.PI; p.push([x + rx * Math.cos(t), y + ry * Math.sin(t), Z - o]); }
  k.m.faceTo(p, 0, 0, -1);
}

function lv(k: MassSite) {
  const d = k.doors.find((q) => q.main);
  const g = d ? d.ground : k.groundY(C, Z - 1);
  return { g, f: g + (d ? d.rise : 0.3), dh: d ? d.h : 2.5, dw: d ? d.w : 1.4, lo: k.model.base + 3.8, hi: k.model.base + 4.45 };
}

function build(k: MassSite) {
  const m = k.m, base = k.model.base;
  if (k.index > 3) return;
  if (!k.col) {
    const front = D.wallsFacing(k, 'N');
    D.budget(k, [2600, 600, 300]);
    if (k.index < 3) D.head(k, D.windows(k, front, { where: (w) => w.y0 < base + 2 }), { kind: 'jack', h: 0.3, d: 0.05, ext: 0.12, color: STONE });
    if (k.lod < 2) D.cornice(k, front, { kind: 'modillion', h: 0.5, d: 0.45, pitch: 0.8, color: WHITE });
  }
  if (k.index !== 0) return;
  const { g, f, dh, dw, lo, hi } = lv(k);
  if (k.col) {
    half(k, R, g - 0.5, f, 8);
    for (const [x, z] of COLS) m.box(x, f, z, 0.4, lo - f, 0.4);
    return;
  }
  const n = k.lod === 0 ? 14 : k.lod === 1 ? 8 : 5;
  m.paint(STONE);
  half(k, R + 0.1, g - 0.5, f, n);
  if (k.lod < 2) half(k, R + 0.45, g - 0.5, (g + f) / 2, n);
  m.paint(WHITE);
  half(k, R, lo, hi - 0.2, n, true);
  half(k, R + 0.15, hi - 0.2, hi, n, true);
  for (const [x, z] of COLS) {
    m.cyl(x, f, z, 0.21, 0.18, lo - f, k.lod ? 6 : 12, false);
    if (k.lod === 0) { m.box(x, f, z, 0.52, 0.2, 0.52); m.box(x, lo - 0.14, z, 0.52, 0.14, 0.52, 1, 0, 2); m.cyl(x, lo - 0.4, z, 0.2, 0.25, 0.26, 12, false); }
  }
  if (k.lod === 2) return;
  for (const s of [-1, 1]) m.box(C + s * 1.5, f, Z - 0.08, 0.4, lo - f, 0.16, 1, 0, 3);
  const fy = f + dh + 0.08, fr = dw / 2, seg = k.lod ? 5 : 10, fan: P3[] = [];
  for (let i = 0; i <= seg; i++) { const t = (i / seg) * Math.PI; fan.push([C + fr * Math.cos(t), fy + Math.min(fr, lo - fy - 0.1) * Math.sin(t), Z - 0.06]); }
  m.paint(GLASS).faceTo(fan, 0, 0, -1);
  if (k.lod === 0) {
    m.paint(WHITE);
    m.box(C, fy - 0.1, Z - 0.06, dw + 0.2, 0.12, 0.12, 1, 0, 0);
    for (let i = 1; i < 5; i++) { const t = (i / 5) * Math.PI; m.beam([C, fy, Z - 0.08], [C + fr * Math.cos(t), fy + Math.min(fr, lo - fy - 0.1) * Math.sin(t), Z - 0.08], 0.04); }
  }
  m.paint(IRON);
  const rr = R - 0.02, rn = k.lod ? 6 : 12;
  for (let i = 0; i < rn; i++) m.beam(arc(rr, i / rn, hi + 0.95), arc(rr, (i + 1) / rn, hi + 0.95), 0.05);
  const bars = k.lod ? 8 : 28;
  for (let i = 1; i < bars; i++) {
    const p = arc(rr, i / bars, hi), t = (i / bars) * Math.PI, tx = -Math.sin(t) * 0.02, tz = -Math.cos(t) * 0.02;
    const q: P3[] = [[p[0] - tx, hi, p[2] - tz], [p[0] + tx, hi, p[2] + tz], [p[0] + tx, hi + 0.95, p[2] + tz], [p[0] - tx, hi + 0.95, p[2] - tz]];
    m.faceTo(q, Math.cos(t), 0, -Math.sin(t)); m.faceTo(q, -Math.cos(t), 0, Math.sin(t));
  }
  const on = k.lod ? 8 : 16;
  for (const s of [-1, 1]) {
    const x = C + s * 2.4;
    m.paint(STONE); oval(k, x, base + 6.4, 0.55, 0.72, 0.04, on);
    if (k.lod === 0) { m.paint(CARVED); oval(k, x, base + 6.4, 0.36, 0.48, 0.06, on); m.paint(STONE); oval(k, x, base + 6.4, 0.24, 0.32, 0.08, 12); m.paint(CARVED); oval(k, x, base + 6.4, 0.12, 0.16, 0.1, 10); }
    m.paint(WHITE); oval(k, C + s * 2.3, base + 2.5, 0.36, 0.36, 0.05, on);
    m.paint(GLASS); oval(k, C + s * 2.3, base + 2.5, 0.27, 0.27, 0.07, on);
  }
  for (const [x, z] of CHIMNEYS) {
    m.paint(STONE).box(x, base + 14.2, z, 1.4, 0.22, 2.2, 1, 0, 0);
    m.paint(POT);
    for (const o of [-0.5, 0.5]) m.cyl(x, base + 14.6, z + o, 0.2, 0.16, 0.7, k.lod ? 4 : 8);
  }
}

export default {
  id: 'osm:way/138260143',
  keepCorrections: true,
  arrange(_city, model) {
    for (const d of model.detail!.slice(0, 3)) for (const w of d.walls) if (w.e.nz < -0.9 && w.fit) w.fit.bands.push({ s0: 0, s1: 0, y0: 0, y1: 0, depth: 0.4, surf: WHITE });
  },
  draw: build,
  collide: build,
} satisfies Site;
