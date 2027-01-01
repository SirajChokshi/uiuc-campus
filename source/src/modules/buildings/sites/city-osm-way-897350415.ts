import { MODE, SURF, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

function pen(k: MassSite, e: Edge, o = 0) {
  const m = k.m;
  const P = (s: number, y: number, d = 0): P3 => at(e, s, y, o + d);
  const quad = (a: number, b: number, y0: number, y1: number, d: number) => m.wall(e, a, b, y0, y1, a, y0, o + d);
  const side = (s: number, y0: number, y1: number, d0: number, d1: number, g: number) => m.faceTo([P(s, y0, d0), P(s, y0, d1), P(s, y1, d1), P(s, y1, d0)], e.tx * g, 0, e.tz * g);
  const flat = (a: number, b: number, y: number, d0: number, d1: number, g: number) => m.faceTo([P(a, y, d0), P(b, y, d0), P(b, y, d1), P(a, y, d1)], 0, g, 0);
  const box = (a: number, b: number, y0: number, y1: number, d0: number, d1: number, mask = 7) => {
    quad(a, b, y0, y1, d1);
    if (k.lod > 0) return;
    if (mask & 1) flat(a, b, y1, d0, d1, 1);
    if (mask & 2) flat(a, b, y0, d0, d1, -1);
    if (mask & 4) { side(a, y0, y1, d0, d1, -1); side(b, y0, y1, d0, d1, 1); }
  };
  const along = (x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
  return { P, quad, side, flat, box, along };
}

function light(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number, frame: number, cols = 1, rows = 2) {
  const w = Math.round((b - a) * 20) / 20, h = Math.round((y1 - y0) * 20) / 20;
  const win: Win = { ...k.detail.style.win, mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.05, cols, rows, trim: frame, trimBits: 0, frame, frameW: 0.06, band: 0, group: 1, shutter: 0, accent: 0, lift: h < 1.6 ? 0.9 : 0.25, barred: true, uneven: 0 };
  const id = k.kit.id(`s${k.model.id}|${w}|${h}|${frame}|${cols}|${rows}`, win);
  k.m.paint({ s: SURF.plain, c: frame }, id, b - a).wall(e, a, b, y0, y1, 0, 0, o);
}


function pave(k: MassSite, path: [number, number, number][], surf: Surf, lift = 0.05, end = lift) {
  if (k.col || k.lod > 1) return;
  const m = k.m, step = k.lod ? 6 : 2, pts: [number, number, number][] = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let j = 1; j <= n; j++) { const t = j / n; pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
  }
  const last = pts[pts.length - 1];
  const rows = pts.map(([x, z, w], i) => {
    const up = lift + (end - lift) * Math.max(0, 1 - Math.hypot(x - last[0], z - last[1]) / 2.5);
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L;
    const cols = w > 2.5 ? 2 : 1, row: P3[] = [];
    for (let c = 0; c <= cols; c++) { const o = (c / cols - 0.5) * w, px = x + nx * o, pz = z + nz * o; row.push([px, k.groundY(px, pz) + up, pz]); }
    return { row, nx, nz };
  });
  m.paint(surf);
  for (let i = 1; i < rows.length; i++) {
    const A = rows[i - 1].row, B = rows[i].row, n = A.length - 1;
    for (let c = 0; c < n; c++) m.faceTo([A[c], A[c + 1], B[c + 1], B[c]], 0, 1, 0);
    if (k.lod === 0) for (const [c, g] of [[0, -1], [n, 1]]) m.faceTo([A[c], B[c], [B[c][0], B[c][1] - 0.4, B[c][2]], [A[c][0], A[c][1] - 0.4, A[c][2]]], rows[i].nx * g, 0, rows[i].nz * g);
  }
}

const EDGE: Surf = { s: SURF.plain, c: 0xcfcbc2 };
const TOP: Surf = { s: SURF.plain, c: 0xa9a69e };

function fascia(k: MassSite, dep: number) {
  const y = k.mass.y1;
  k.m.paint(EDGE);
  for (const w of k.detail.walls) for (const r of w.runs) {
    if (r.hide != null && r.hide > y - 0.4) continue;
    const a = r.s0 < 0.01 ? -dep : r.s0, b = r.s1 > w.e.len - 0.01 ? w.e.len + dep : r.s1;
    k.m.ebox(w.e, a, b, y - 0.26, y + 0.03, 0, dep);
  }
}

function build(k: MassSite) {
  const m = k.m, d = D.mainDoor(k), h = k.mass.y1 - k.model.base;
  if (d) D.stoop(k, d, { width: 1.8, landing: 1.0 });
  if (k.col) return;
  if (k.lod < 2) fascia(k, h > 5 ? 0.22 : 0.12);
  if (h < 3.5 && k.lod < 2) for (const g of k.doors) {
    const { quad } = pen(k, g.wall.e);
    m.paint({ s: SURF.plain, c: 0x9d998f });
    for (let i = 1; i < 4; i++) quad(g.s - 1.35, g.s + 1.35, g.ground + i * 0.55 - 0.015, g.ground + i * 0.55 + 0.015, 0.03);
  }
  if (!d) return;
  pave(k, [[1603.25, 721.3, 3.0], [1603.1, 726, 3.0], [1601.6, 730.5, 3.0], [1599.8, 734.5, 3.0], [1598.5, 738.5, 3.1], [1598.5, 741.29, 3.3]], { s: SURF.concrete, c: 0x9a968d }, 0.05);
  pave(k, [[1607.2, 722.4, 1.2], [1607.2, 741.25, 1.2]], { s: SURF.concrete, c: 0xb0aba1 }, 0.06);
  const e = d.wall.e, { flat, quad } = pen(k, e);
  const y = Math.max(k.model.base + 2.95, d.ground + d.rise + d.h + 0.2);
  m.paint(EDGE);
  if (k.lod > 1) { quad(0, e.len, y, y + 0.26, 1.1); return; }
  m.ebox(e, 0, e.len, y, y + 0.26, 0, 1.1);
  m.paint(TOP); flat(0.06, e.len - 0.06, y + 0.27, 0, 1.04, 1);
  m.paint({ s: SURF.metal, c: 0xc4c3bd }).box(1611, k.mass.y1 - 0.1, 716.6, 1.0, 1.1, 1.4);
}

export default {
  id: 'osm:way/897350415',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', noSign: true }); },
  draw: build,
  collide: build,
} satisfies Site;
