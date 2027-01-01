import { SURF, at, edgeAB, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win, type XZ } from './_api.ts';
import * as D from './_city-0-kit.ts';

const TIMBER: Surf = { s: SURF.plain, c: 0x75605a };
const DEEP: Surf = { s: SURF.plain, c: 0x62504a };
const CREAM: Surf = { s: SURF.stucco, c: 0xe6dcc2 };
const STONE: Surf = { s: SURF.dressed, c: 0xd9d0ba };
const COPPER: Surf = { s: SURF.copper, c: 0x4f8a74 };
const AMBER: Surf = { s: SURF.glass, c: 0x9a7a3c };
const LAMP: Surf = { s: SURF.lamp, c: 0xffdca8 };

type Q = [number, number, number];
function poly(k: MassSite, e: Edge, q: Q[], ds = 0, dy = 0, dout = 1) {
  k.m.faceTo(q.map(([s, y, o]): P3 => at(e, s, y, o)), e.tx * ds + e.nx * dout, dy, e.tz * ds + e.nz * dout);
}
function board(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o = 0, d = 0.05) {
  if (k.lod === 0) k.m.relief(e, s0, s1, y0, y1, o + d, y1 - y0 > 0.5 && s1 - s0 > 0.5);
  else k.m.wall(e, s0, s1, y0, y1, s0, y0, o + d);
}
function pane(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, cols: number, rows: number, wall: Surf) {
  const w = s1 - s0, h = y1 - y0, base = k.model.detail![0].style.win;
  const win: Win = { ...base, mode: 1, floorH: h + 0.4, w, h, sill: 0.2, recess: 0.05, cols, rows, barred: true, trimBits: 0, frame: 0xf0eee6, group: 1, uneven: 0 };
  const id = k.kit.id(`g603|${w.toFixed(2)}|${h.toFixed(2)}|${cols}|${rows}`, win);
  k.m.paint(wall, id, w + 0.4).wall(e, s0, s1, y0, y1, 0.2, 0.2, o);
}

const north = (k: MassSite) => k.detail.walls.find((w) => !w.ring && w.e.nz < -0.9);

function gables(k: MassSite, e: Edge) {
  const { m } = k, y = k.mass.y0, roof = k.detail.style.roof;
  const c = e.len / 2, half = e.len / 2, off = 2.25, eave = y + 7.3, peak = y + 12.3, foot = y + 6.7;
  const slope = (peak - eave) / (half - off), valley = peak - off * slope, o = 0.06, back = -5.6;
  const H = (s: number) => {
    const d = Math.abs(s - c);
    return d >= off ? peak - (d - off) * slope : valley + d * slope;
  };
  m.paint(CREAM);
  for (const [a, b] of [[0, c - off], [c - off, c], [c, c + off], [c + off, e.len]]) poly(k, e, [[a, foot, o], [b, foot, o], [b, H(b), o], [a, H(a), o]]);
  const ov = 0.6, th = 0.3;
  for (const g of [-1, 1]) {
    const pk = c + g * off, out = pk + g * (half - off + 0.5);
    const planes: [number, number][] = [[pk, out], [pk, c]];
    for (const [a, b] of planes) {
      const ya = peak + 0.12, yb = peak + 0.12 - Math.abs(b - a) * slope, dir = Math.sign(b - a);
      const top: Q[] = [[a, ya, ov], [b, yb, ov], [b, yb, back], [a, ya, back]];
      m.paint(roof); poly(k, e, top, dir, 1, 0);
      m.paint(DEEP); poly(k, e, top.map(([s, yy, oo]): Q => [s, yy - th, oo]), -dir, -1, 0);
      m.paint(TIMBER); poly(k, e, [[a, ya, ov], [b, yb, ov], [b, yb - th, ov], [a, ya - th, ov]]);
      if (b === out) poly(k, e, [[b, yb, ov], [b, yb, back], [b, yb - th, back], [b, yb - th, ov]], dir, 0, 0);
    }
  }
  const wy = y + 8.5, wh = 1.5;
  const holes: [number, number][] = [];
  for (const g of [-1, 1]) {
    const pk = c + g * off;
    const big: [number, number] = g < 0 ? [pk - 0.25, pk + 1.05] : [pk - 1.05, pk + 0.25];
    const small: [number, number] = g < 0 ? [pk - 1.3, pk - 0.5] : [pk + 0.5, pk + 1.3];
    for (const [a, b] of [big, small]) {
      holes.push([a, b]);
      if (k.lod < 2) { m.paint(TIMBER); board(k, e, a - 0.14, b + 0.14, wy - 0.14, wy + wh + 0.14, o, 0.03); }
      pane(k, e, a, b, wy, wy + wh, o + 0.06, b - a > 1 ? 4 : 2, 4, TIMBER);
    }
  }
  if (k.lod === 2) return;
  m.paint(TIMBER);
  const n = Math.round(e.len / 0.8), step = e.len / n;
  for (let i = 0; i <= n; i++) {
    const s = Math.min(e.len - 0.1, Math.max(0.1, i * step)), a = s - 0.09, b = s + 0.09;
    const hit = holes.some(([h0, h1]) => b > h0 - 0.1 && a < h1 + 0.1);
    const runs: [number, number, number][] = hit ? [[foot, wy - 0.1, wy - 0.1], [wy + wh + 0.1, H(a), H(b)]] : [[foot, H(a), H(b)]];
    for (const [lo, ha, hb] of runs) if (Math.min(ha, hb) > lo + 0.1) poly(k, e, [[a, lo, o + 0.03], [b, lo, o + 0.03], [b, hb, o + 0.03], [a, ha, o + 0.03]]);
  }
  board(k, e, 0, e.len, foot - 0.05, foot + 0.2, o, 0.08);
  for (const yy of [wy - 0.2, wy + wh + 0.1]) {
    const reach = off + (peak - yy - 0.2) / slope;
    board(k, e, c - reach, c + reach, yy, yy + 0.16, o, 0.05);
  }
}

function oriel(k: MassSite, e: Edge, c: number) {
  const { m } = k, y = k.mass.y0 + 4.75, top = y + 1.85;
  const ring = (sc: number, g: number): XZ[] => [[-1.15, 0], [-0.6, 0.75], [0.6, 0.75], [1.15, 0]].map(([s, o]) => pt2(e, c + s * sc + Math.sign(s) * g, o ? o * sc + g : 0));
  const R = ring(1, 0), faces = [0, 1, 2].map((i) => edgeAB(R[i], R[i + 1]));
  for (const f of faces) {
    m.paint(TIMBER).wall(f, 0, f.len, y, top, 0, 0);
    const pad = f.len > 1 ? 0.28 : 0.25;
    if (k.lod < 2) pane(k, f, pad, f.len - pad, y + 0.3, top - 0.4, 0.03, 3, 4, TIMBER);
  }
  const band = (g0: number, y0: number, g1: number, y1: number, s0: number, s1: number) => {
    const A = ring(s0, g0), B = ring(s1, g1), grow = s1 - s0 + g1 - g0;
    for (let i = 0; i < 3; i++) {
      const f = faces[i];
      m.faceTo([[A[i][0], y0, A[i][1]], [A[i + 1][0], y0, A[i + 1][1]], [B[i + 1][0], y1, B[i + 1][1]], [B[i][0], y1, B[i][1]]], f.nx, -Math.sign(grow), f.nz);
    }
  };
  m.paint(DEEP);
  band(0.08, top - 0.25, 0.08, top, 1, 1);
  band(0, top - 0.3, 0.08, top - 0.25, 1, 1);
  band(0.22, top, 0.22, top + 0.15, 1, 1);
  band(0, top - 0.02, 0.22, top, 1, 1);
  m.paint(k.detail.style.roof);
  band(0.22, top + 0.15, 0, top + 0.5, 1, 0.6);
  m.paint(COPPER);
  if (k.lod === 2) { band(0, y - 0.7, 0, y, 0.2, 1); return; }
  band(0, y - 0.2, 0.03, y, 0.9, 1);
  band(0, y - 0.45, 0, y - 0.2, 0.5, 0.9);
  band(0, y - 0.7, 0, y - 0.45, 0.18, 0.5);
  band(0, y - 0.9, 0, y - 0.7, 0.1, 0.18);
}

function entry(k: MassSite, e: Edge, c: number, y: number, w: number, h: number) {
  const { m } = k, r = w / 2 + 0.12, spring = y + h + 0.05, n = k.lod === 0 ? 12 : 6;
  const A = (i: number, rr: number, o: number): Q => { const a = (Math.PI * i) / n; return [c + rr * Math.cos(a), spring + rr * Math.sin(a), o]; };
  const brick: Surf = { s: k.detail.style.wall.s, c: shade(k.detail.style.wall.c, 0.85) };
  m.paint(AMBER);
  poly(k, e, Array.from({ length: n + 1 }, (_, i) => A(i, r, 0.05)));
  m.wall(e, c - r, c + r, y + h - 0.05, spring, 0, 0, 0.05);
  if (k.lod === 2) return;
  for (let i = 0; i < n; i++) {
    m.paint(TIMBER); poly(k, e, [A(i, r - 0.1, 0.08), A(i + 1, r - 0.1, 0.08), A(i + 1, r, 0.08), A(i, r, 0.08)]);
    if (k.lod === 0) {
      poly(k, e, [A(i, r * 0.55, 0.07), A(i + 1, r * 0.55, 0.07), A(i + 1, r * 0.55 + 0.06, 0.07), A(i, r * 0.55 + 0.06, 0.07)]);
      if (i % 3 === 0 && i) { const p = A(i, r * 0.55, 0.07), q = A(i, r, 0.07); m.beam(at(e, ...p), at(e, ...q), 0.05); }
    }
    m.paint(brick); poly(k, e, [A(i, r, 0.07), A(i + 1, r, 0.07), A(i + 1, r + 0.28, 0.07), A(i, r + 0.28, 0.07)]);
  }
  m.paint(TIMBER);
  board(k, e, c - r, c + r, spring - 0.1, spring + 0.04, 0, 0.1);
  for (const g of [-1, 1]) board(k, e, c + g * r - 0.1, c + g * r + 0.1, y, spring, 0, 0.08);
  m.paint(STONE);
  board(k, e, c - 0.13, c + 0.13, spring + r - 0.02, spring + r + 0.36, 0, 0.1);
  for (const g of [-1, 1]) {
    const s = c + g * (r + 0.14);
    board(k, e, s - 0.18, s + 0.18, spring - 0.1, spring + 0.08, 0, 0.1);
    board(k, e, c + g * 1.5 - 0.12, c + g * 1.5 + 0.12, k.mass.y0 + 4.1, k.mass.y0 + 4.34, 0, 0.04);
    if (k.lod === 0) { m.paint(LAMP); board(k, e, c + g * 1.35 - 0.07, c + g * 1.35 + 0.07, spring - 0.1, spring + 0.15, 0, 0.14); m.paint(STONE); }
  }
}

function porch(k: MassSite, w: Wall) {
  const { m } = k, e = w.e, wins = D.windows(k, w, { all: true });
  if (!wins.length) return;
  const rows = [...new Set(wins.map((o) => Math.round(o.y0 * 10)))].sort((a, b) => a - b).map((v) => wins.find((o) => Math.round(o.y0 * 10) === v)!);
  const lo = rows[0], hi = rows[rows.length - 1];
  m.paint(STONE); board(k, e, -0.03, e.len + 0.03, lo.y0 - 0.14, lo.y0 - 0.02, 0, 0.08);
  if (hi !== lo) {
    const a = lo.y1 + 0.25, b = hi.y0 - 0.25, n = e.len > 3 ? 3 : 1, inset = 0.3, gap = 0.2, cw = (e.len - 2 * inset - gap * (n - 1)) / n;
    m.paint(CREAM);
    for (let i = 0; i < n; i++) { const s = inset + i * (cw + gap); m.wall(e, s, s + cw, a, b, s, a, 0.02); }
    if (k.lod < 2) {
      m.paint(DEEP);
      board(k, e, 0, e.len, lo.y1 + 0.05, lo.y1 + 0.2, 0, 0.07);
      board(k, e, 0, e.len, hi.y0 - 0.2, hi.y0 - 0.05, 0, 0.07);
    }
  }
  if (k.lod === 2) return;
  m.paint(DEEP);
  board(k, e, -0.04, e.len + 0.04, hi.y1 + 0.12, hi.y1 + 0.3, 0, 0.1);
  if (k.lod === 0) for (const s of [0.06, e.len - 0.26]) board(k, e, s, s + 0.2, lo.y0, hi.y1 + 0.12, 0, 0.05);
}

function build(k: MassSite) {
  const part = k.mass.part;
  if (part === 0) {
    const door = D.mainDoor(k), w = north(k);
    if (!w || !door) return;
    D.stoop(k, door, { width: 2.6, landing: 0.8, rails: 'none' });
    if (k.col) return;
    gables(k, w.e);
    oriel(k, w.e, door.s);
    entry(k, w.e, door.s, door.ground + door.rise, door.w, door.h);
    D.surround(k, D.windows(k, D.outerWalls(k)), { head: false, sill: 'stone' });
  } else if ((part === 2 || part === 3) && !k.col) {
    for (const w of k.detail.walls) if (!w.ring && w.e.nz < 0.5) porch(k, w);
  }
}

export default {
  id: 'osm:way/904629597',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build,
  collide: build,
} satisfies Site;
