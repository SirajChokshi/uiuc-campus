
import { FIN } from '../realism/roofwork-kit.ts';
import * as D from './_city-0-kit.ts';
import { MODE, SURF, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Site } from './_api.ts';

const X0 = 1205.2, X1 = 1217.4, Z0 = 535.8, Z1 = 548.0;
const WOOD = { s: SURF.wood, c: 0x5c4034 };
const URN = { s: SURF.concrete, c: 0x7d7064 };
const N = edgeAB([X1, Z0], [X0, Z0]), W = edgeAB([X0, Z0], [X0, Z1]), S = edgeAB([X0, Z1], [X1, Z1]), E = edgeAB([X1, Z1], [X1, Z0]);

function porchAt(k: MassSite) {
  const d = k.doors.find((o) => o.main);
  const s = d ? d.s : 9.35, floor = d ? d.ground + d.rise : k.model.base + 0.7;
  return { s, floor, top: Math.min(floor + 2.35, k.model.base + 3.75), half: 1.85, out: 2.1 };
}

const SOFFIT = { s: SURF.plain, c: 0xd8ccaa }, SHINGLE = { s: SURF.shingle_wood, c: 0x8a6c4c }, BAYWOOD = { s: SURF.wood, c: 0x5e4036 };

function blk(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, open = 0, caps = 0) {
  const m = k.m;
  if (k.lod === 0) { m.ebox(e, s0, s1, y0, y1, o0, o1, open); return; }
  m.wall(e, s0, s1, y0, y1, s0, y0, o1);
  m.faceTo([at(e, s0, y0, o0), at(e, s0, y0, o1), at(e, s0, y1, o1), at(e, s0, y1, o0)], -e.tx, 0, -e.tz);
  m.faceTo([at(e, s1, y0, o0), at(e, s1, y0, o1), at(e, s1, y1, o1), at(e, s1, y1, o0)], e.tx, 0, e.tz);
  if (caps & 1) m.faceTo([at(e, s0, y1, o0), at(e, s1, y1, o0), at(e, s1, y1, o1), at(e, s0, y1, o1)], 0, 1, 0);
  if (caps & 2) m.faceTo([at(e, s0, y0, o0), at(e, s1, y0, o0), at(e, s1, y0, o1), at(e, s0, y0, o1)], 0, -1, 0);
}

function light(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, cols: number, rows: number, o = 0.03) {
  const w = b - a, h = y1 - y0;
  const far = k.lod > 0, gc = far ? Math.min(cols, 4) : 1, gr = 1;
  const id = k.kit.id(`i411-${w.toFixed(2)}-${h.toFixed(2)}-${gc}x${gr}`, { ...k.detail.style.win, mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.04, cols: gc, rows: gr, group: 1, trimBits: 0, band: 0, lift: 0, frame: WOOD.c, frameW: 0.06, lit: 0.4 });
  k.m.paint(WOOD, id, w).wall(e, a, b, y0, y1, 0, 0, o);
  if (far) return;
  k.m.paint({ s: SURF.plain, c: WOOD.c });
  for (let i = 1; i < cols; i++) { const u = a + (w * i) / cols; k.m.wall(e, u - 0.025, u + 0.025, y0, y1, 0, 0, o + 0.015); }
  for (let i = 1; i < rows; i++) { const y = y0 + (h * i) / rows; k.m.wall(e, a, b, y - 0.025, y + 0.025, 0, 0, o + 0.015); }
}

function bay(k: MassSite) {
  const m = k.m, B = k.model.base, c = X1 - 1214.3, y0 = B + 1.75, y1 = B + 3.5, g0 = B - 0.5;
  const ring = (g: number): [number, number][] => [[c - 1.95 - g, 0], [c - 1.2 - g / 2, 0.6 + g], [c + 1.2 + g / 2, 0.6 + g], [c + 1.95 + g, 0]];
  const edge = (r: [number, number][], i: number) => edgeAB(pt2(N, ...r[i]), pt2(N, ...r[i + 1]));
  const slab = (g: number, a: number, b: number, caps = true) => {
    const r = ring(g);
    for (let i = 0; i < 3; i++) { const e = edge(r, i); m.wall(e, 0, e.len, a, b, 0, a, 0); }
    if (!caps) return;
    const q = (y: number) => r.map(([s, o]) => at(N, s, y, o)) as P3[];
    m.faceTo(q(b), 0, 1, 0); if (k.lod === 0) m.faceTo(q(a), 0, -1, 0);
  };
  if (k.col) { m.ebox(N, c - 1.5, c + 1.5, g0, y1, 0, 0.6); return; }
  if (k.lod === 2) { m.paint(k.detail.style.wall); slab(0, g0, y1, false); }
  else { m.paint(k.detail.style.wall); slab(-0.08, g0, y0, false); m.paint(BAYWOOD); slab(0, y0, y1, false); }
  const r = ring(0);
  for (let i = 0; i < 3; i++) {
    const e = edge(r, i), n = i === 1 ? 3 : 1, w = e.len / n;
    if (k.lod === 2) { light(k, e, 0.1, e.len - 0.1, y0 + 0.15, y1 - 0.12, n, 2); continue; }
    for (let j = 0; j < n; j++) light(k, e, j * w + 0.1, (j + 1) * w - 0.1, y0 + 0.15, y1 - 0.12, 1, 2);
  }
  m.paint(WOOD); slab(0.18, y1, y1 + 0.28, k.lod < 2);
  if (k.lod < 2) slab(0.06, y0 - 0.12, y0, k.lod === 0);
  if (k.lod === 0) { slab(0.1, y1 - 0.08, y1, false); slab(0, B + 0.95, B + 1.15, false); }
}

function dormer(k: MassSite, e: Edge, c: number, half: number, n: number) {
  const m = k.m, T = k.mass.y1, f = -0.7, back = -5.2, y0 = T + 0.2, y1 = T + 2.05, ov = 0.75;
  m.paint(SHINGLE); blk(k, e, c - half, c + half, y0, y1, back, f, 3);
  const gw = n * 0.62, a = c - gw / 2;
  if (k.lod === 2) light(k, e, a, a + gw, T + 0.8, y1 - 0.2, n, 2, f + 0.04);
  else m.paint(WOOD).wall(e, a - 0.08, a + gw + 0.08, T + 0.72, y1 - 0.12, 0, 0, f + 0.02);
  if (k.lod < 2) for (let i = 0; i < n; i++) light(k, e, a + i * 0.62 + 0.05, a + (i + 1) * 0.62 - 0.05, T + 0.8, y1 - 0.2, 1, 2, f + 0.04);
  const L = c - half - ov, R = c + half + ov, F = f + ov, top = y1 + 0.16, peak = top + 0.75, P = F - 2.2, q = Math.max(0.2, half - 1.2);
  m.paint(WOOD); blk(k, e, L, R, y1, top, back, F, 3);
  if (k.lod < 2) m.paint(SOFFIT).faceTo([at(e, L, y1, back), at(e, R, y1, back), at(e, R, y1, F), at(e, L, y1, F)], 0, -1, 0);
  m.paint(k.detail.style.roof, k.fine ? FIN.slope : 0);
  m.faceTo([at(e, L, top, F), at(e, R, top, F), at(e, c + q, peak, P), at(e, c - q, peak, P)], e.nx, 1, e.nz);
  for (const [s, t, g] of [[L, c - q, -1], [R, c + q, 1]] as const) m.faceTo([at(e, s, top, F), at(e, t, peak, P), at(e, t, peak, back), at(e, s, top, back)], e.tx * g, 1, e.tz * g);
  if (k.lod < 2) m.faceTo([at(e, c - q, peak, P), at(e, c + q, peak, P), at(e, c + q, peak, back), at(e, c - q, peak, back)], 0, 1, 0);
}

function collide(k: MassSite) {
  if (k.mass.part !== 0) return;
  bay(k);
  const p = porchAt(k);
  for (const u of [p.s - p.half, p.s + p.half]) k.m.ebox(N, u - 0.35, u + 0.35, k.model.base - 0.5, p.top, p.out - 0.35, p.out + 0.35);
}

function draw(k: MassSite) {
  if (k.mass.part !== 0) return;
  const m = k.m, B = k.model.base, T = k.mass.y1, near = k.lod === 0, wall = k.detail.style.wall;
  const p = porchAt(k), a = p.s - p.half, b = p.s + p.half, o = p.out;
  const g = k.groundY(X1 - p.s, Z0 - o) - 0.4;

  bay(k);
  dormer(k, N, 6.1, 2.0, 4); if (k.lod < 2) dormer(k, W, 5.8, 1.6, 3);
  if (k.lod < 2) dormer(k, E, 6.1, 1.6, 3);
  if (k.lod < 2) D.entrance(k, D.mainDoor(k), { kind: 'casing', width: 0.16, color: WOOD });

  const sb = edgeAB([X0 - 1.0, Z0], [X0 - 1.0, Z1]), sc = 5.8;
  if (k.lod === 2) light(k, sb, sc - 1.1, sc + 1.1, B + 3.15, B + 5.35, 3, 4, 0.05);
  else m.paint(WOOD).wall(sb, sc - 1.2, sc + 1.2, B + 3.05, B + 5.45, 0, 0, 0.03);
  if (k.lod < 2) for (let i = 0; i < 3; i++) { const u = sc - 1.08 + i * 0.72; light(k, sb, u + 0.05, u + 0.67, B + 3.2, B + 5.3, 2, 4, 0.05); }
  m.paint(WOOD); blk(k, W, sc - 2.1, sc + 2.1, B + 6.45, B + 6.68, 0.9, 1.6, 0, k.lod === 1 ? 2 : 0);
  m.paint(k.detail.style.roof).faceTo([at(W, sc - 2.1, B + 6.68, 1.6), at(W, sc + 2.1, B + 6.68, 1.6), at(W, sc + 1.2, B + 7.2, -0.6), at(W, sc - 1.2, B + 7.2, -0.6)], W.nx, 1, W.nz);
  if (k.lod < 2) for (const g of [-1, 1]) m.faceTo([at(W, sc + g * 2.1, B + 6.68, 1.6), at(W, sc + g * 2.1, B + 6.68, 0.9), at(W, sc + g * 1.2, B + 7.2, -0.6)], W.tx * g, 1, W.tz * g);
  if (k.lod < 2) {
    m.paint(WOOD);
    if (k.lod === 0) { m.ebox(sb, sc - 1.25, sc + 1.25, B + 5.45, B + 5.6, 0, 0.1); m.wall(sb, sc - 0.55, sc + 0.55, B - 0.2, B + 2.2, 0, 0, 0.03); }
    m.paint({ s: SURF.plain, c: 0x46302a }).wall(sb, sc - 0.42, sc + 0.42, B - 0.2, B + 2.05, 0, 0, 0.05);
  }

  m.paint(wall);
  for (const u of [a, b]) blk(k, N, u - 0.35, u + 0.35, g, p.top, o - 0.35, o + 0.35, 3);
  if (k.lod < 2) {
    for (const u of [a, b]) blk(k, N, u - 0.25, u + 0.25, g, p.floor + 0.35, 0, o - 0.35, 1, 1);
    m.paint({ s: SURF.concrete, c: 0x9a948a });
    blk(k, N, a + 0.25, p.s - 0.6, g, p.floor - 0.02, 0, o, 1, 1); blk(k, N, p.s + 0.6, b - 0.25, g, p.floor - 0.02, 0, o, 1, 1);
  }
  m.paint(wall);
  if (near) m.ebox(N, a, b, p.top + 0.25, p.top + 0.85, o - 0.12, o + 0.12, 1); else m.wall(N, a, b, p.top + 0.25, p.top + 0.85, a, p.top, o + 0.12);
  if (k.lod < 2) for (const u of [a, b]) blk(k, N, u - 0.12, u + 0.12, p.top + 0.25, p.top + 0.85, 0, o - 0.12, 1);

  m.paint(WOOD);
  blk(k, N, a - 0.3, b + 0.3, p.top, p.top + 0.25, 0, o + 0.3, 0, k.lod === 1 ? 3 : 0);
  if (k.lod === 2) return;
  m.ebox(N, a, b, p.top + 0.85, p.top + 0.93, o - 0.16, o + 0.16, 1);
  for (const u of [a, b]) m.ebox(N, u - 0.16, u + 0.16, p.top + 0.85, p.top + 0.93, 0, o - 0.16, 1);
  blk(k, N, a - 1.2, b + 1.2, p.top - 0.05, p.top + 0.22, o + 0.3, o + 0.48);
  for (const u of [a, b]) blk(k, N, u - 0.12, u + 0.12, p.top - 0.05, p.top + 0.22, o + 0.48, o + 1.2);
  if (near) {
    for (let u = a - 1.0; u <= b + 1.01; u += (b - a + 2) / 10) m.ebox(N, u - 0.05, u + 0.05, p.top + 0.22, p.top + 0.36, o + 0.3, o + 1.05, 2);
    for (let v = 0.3; v < o; v += 0.55) { m.ebox(N, a - 1.1, a - 0.3, p.top + 0.22, p.top + 0.36, v, v + 0.1); m.ebox(N, b + 0.3, b + 1.1, p.top + 0.22, p.top + 0.36, v, v + 0.1); }
    for (const u of [a, b]) m.ebox(N, u - 0.06, u + 0.06, g, p.top, o + 0.35, o + 0.38, 3);
  }
  for (const u of [a, b]) {
    const c = at(N, u, 0, o), y = p.top + 0.25, n = 10;
    if (!near) { m.paint(URN).cyl(c[0], y + 0.2, c[2], 0.3, 0.4, 0.8, 4, false); continue; }
    m.paint(URN);
    m.paint(WOOD); m.ebox(N, u - 0.25, u + 0.25, y, y + 0.3, o - 0.25, o + 0.25, 1); m.paint(URN);
    m.cyl(c[0], y + 0.3, c[2], 0.24, 0.34, 0.2, n, false); m.cyl(c[0], y + 0.5, c[2], 0.34, 0.36, 0.4, n, false);
    m.cyl(c[0], y + 0.9, c[2], 0.41, 0.41, 0.12, n, true);
  }

  m.paint(WOOD);
  const y = B + 4.78, bar = (e: Edge, s0: number, s1: number, y0: number, y1: number) => (near ? m.relief(e, s0, s1, y0, y1, 0.04, true) : m.wall(e, s0, s1, y0, y1, s0, y0, 0.03));
  for (const e of [N, W, S, E]) {
    bar(e, 0, e.len, y, y + 0.16);
    bar(e, 0, 0.14, B + 0.6, T); bar(e, e.len - 0.14, e.len, B + 0.6, T);
    bar(e, 0, e.len, T - 0.2, T);
  }
  bar(N, 6.03, 6.17, y, T); bar(W, 9.73, 9.87, B + 0.6, T);
  if (near) {
    for (const u of [1.6, 3.1, 4.6]) m.ebox(N, u - 0.07, u + 0.07, y - 0.3, y - 0.14, 0, 0.22);
  }
  m.paint(WOOD);
  blk(k, edgeAB([1220.6, 537], [X1, 537]), -0.25, 3.2, B + 3.75, B + 4.08, -0.1, 0.25);
  blk(k, edgeAB([1220.6, 543.5], [1220.6, 537]), -0.25, 6.75, B + 3.75, B + 4.08, -0.1, 0.25);
}

export default { id: 'osm:way/402081527', keepCorrections: true, draw, collide } satisfies Site;
