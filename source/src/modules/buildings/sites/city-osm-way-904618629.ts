import { MODE, SURF, at, edgeAB, pt2, shade, type Door, type Edge, type Model, type MassSite, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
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

function build(k: MassSite) {
  const d = D.mainDoor(k);
  if (!d) return;
  const { along } = pen(k, d.wall.e), a = along(1601.6, 1041.4), b = along(1607, 1041.4);
  if (!D.porch(k, d, { s0: Math.min(a, b), s1: Math.max(a, b), depth: 2.2, roof: 'shed', rise: 0.5, posts: 'square', spacing: 6, rail: 'picket', stair: 1.6 })) { D.stoop(k, d); D.hood(k, d); }
  D.entrance(k, d, { kind: 'casing' });
  pave(k, [[1613.2, 1039.0, 3.0], [1613.2, 1034, 3.0], [1613.2, 1029.8, 3.0]], { s: SURF.concrete, c: 0x9a968d }, 0.05);
  pave(k, [[1605.4, 1038.6, 1.4], [1605.4, 1038.3, 1.4], [1605.47, 1037.87, 1.4], [1605.67, 1037.48, 1.4], [1605.98, 1037.17, 1.4], [1606.37, 1036.97, 1.4], [1606.8, 1036.9, 1.4], [1611.0, 1036.9, 1.4], [1612.2, 1036.9, 1.6]], { s: SURF.concrete, c: 0xb0aba1 }, 0.065);
}

export default {
  id: 'osm:way/904618629',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', noSign: true, noSteps: true }); },
  draw: build,
  collide: build,
} satisfies Site;
