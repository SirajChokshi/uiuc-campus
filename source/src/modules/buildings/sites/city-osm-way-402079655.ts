
import { MODE, SURF, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Site, type Surf, type Win, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const P = (c: number, s: number = SURF.plain): Surf => ({ s, c });

const S = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;


function backing(k: MassSite, w: Wall) {
  if (k.lod === 2 || !w.fit?.panels.length) return;
  const e = w.e, gaps = k.doors.filter((o) => o.wall === w).map((o) => [o.s - o.w / 2 - 0.3, o.s + o.w / 2 + 0.3]).concat(w.taken.map(([a, b]) => [a, b])).sort((a, b) => a[0] - b[0]);
  k.m.paint(w.style.wall);
  let s = 0.1;
  for (const [a, b] of [...gaps, [e.len - 0.1, e.len]]) { if (a - s > 3) k.m.wall(e, s, a, k.mass.y0, k.top - 0.1, s, 0, -0.4); s = Math.max(s, b); }
}


function vent(k: MassSite, e: Edge, c: number, y: number, w: number, h: number, trim: Surf) {
  const m = k.m, a = c - w / 2, b = c + w / 2;
  m.paint(P(0x3a3836, SURF.louver)).wall(e, a, b, y, y + h, 0, 0, 0.04);
  m.paint(trim);
  for (const [s0, s1, y0, y1] of [[a - 0.1, a, y, y + h], [b, b + 0.1, y, y + h], [a - 0.1, b + 0.1, y + h, y + h + 0.1], [a - 0.14, b + 0.14, y - 0.1, y]]) m.relief(e, s0, s1, y0, y1, 0.08);
}


const WHITE = P(0xf4f4f2), SASH = 0xeeeeea, DECK = P(0x8e9aa8), IRON = P(0x24262a, SURF.metal), HOLE = P(0x55585e);
const south = (x: number, z: number, l = 20) => edgeAB([x, z], [x + l, z]);
const north = (x: number, z: number, l = 20) => edgeAB([x, z], [x - l, z]);
const east = (x: number, z: number, l = 20) => edgeAB([x, z], [x, z - l]);
const west = (x: number, z: number, l = 20) => edgeAB([x, z], [x, z + l]);
type Q = [number, number, number];
const EAVE = 5.8;

function face(k: MassSite, e: Edge, pts: Q[], ds: number, dy: number, dout: number) {
  k.m.faceTo(pts.map(([s, y, o]) => at(e, s, y, o)), e.tx * ds + e.nx * dout, dy, e.tz * ds + e.nz * dout);
}
const flat = (k: MassSite, e: Edge, pts: [number, number][], o: number) => face(k, e, pts.map(([s, y]): Q => [s, y, o]), 0, 0, 1);
const rect = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => k.m.wall(e, a, b, y0, y1, a, y0, o);
const lid = (k: MassSite, e: Edge, a: number, b: number, y: number, o0: number, o1: number, up: number) => face(k, e, [[a, y, o0], [b, y, o0], [b, y, o1], [a, y, o1]], 0, up, 0);
const cheek = (k: MassSite, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, d: number) => face(k, e, [[s, y0, o0], [s, y0, o1], [s, y1, o1], [s, y1, o0]], d, 0, 0);

function trim(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, d = 0.06, o = 0) {
  if (k.lod) { rect(k, e, a, b, y0, y1, o + d); return; }
  rect(k, e, a, b, y0, y1, o + d);
  if (y1 - y0 > b - a) { cheek(k, e, a, y0, y1, o, o + d, -1); cheek(k, e, b, y0, y1, o, o + d, 1); }
  else { lid(k, e, a, b, y1, o, o + d, 1); lid(k, e, a, b, y0, o, o + d, -1); }
}
function board(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, d = 0.05) {
  rect(k, e, a, b, y0, y1, d);
  if (k.lod) return;
  lid(k, e, a, b, y1, 0, d, 1); lid(k, e, a, b, y0, 0, d, -1);
}

function glass(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o = 0.03, cols = 1, rows = 2, frame = SASH) {
  const w = Math.round((b - a) * 20) / 20, h = Math.round((y1 - y0) * 20) / 20, lift = Math.round(Math.max(0.3, y0 - k.model.base) * 2) / 2;
  const win: Win = { mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.08, cols, rows, trim: frame, trimBits: 0, frame, frameW: 0.07, seed: 5, lit: 0.45, room: 1, band: 0, glass: 0x2e3a40, group: 1, shutter: 0, accent: 0, lift, barred: true };
  const id = k.kit.id(`m507|${w}|${h}|${lift}|${cols}|${rows}|${frame}`, win);
  k.m.paint(P(frame), id, b - a).wall(e, a, b, y0, y1, (b - a) * (Math.abs(Math.round(a * 7 + e.a[0] + e.a[1])) % 16), 0, o);
}

function wins(k: MassSite, e: Edge, c: number, y: number, n: number, w: number, h: number, o = 0, cols = 1, rows = 2, t = 0.13) {
  const gap = 0.12, W = n * w + (n - 1) * gap, a = c - W / 2, b = c + W / 2, m = k.m;
  if (k.lod === 2) return;
  if (k.lod) { m.paint(WHITE); rect(k, e, a - t, b + t, y - 0.08, y + h + t, o + 0.04); glass(k, e, a, b, y, y + h, o + 0.08, n); return; }
  for (let i = 0; i < n; i++) glass(k, e, a + i * (w + gap), a + i * (w + gap) + w, y, y + h, o + 0.03, cols, rows);
  m.paint(WHITE);
  for (let i = 1; i < n; i++) { const s = a + i * (w + gap) - gap; rect(k, e, s, s + gap, y, y + h, o + 0.05); }
  trim(k, e, a - t, a, y, y + h, 0.07, o); trim(k, e, b, b + t, y, y + h, 0.07, o);
  trim(k, e, a - t - 0.03, b + t + 0.03, y + h, y + h + t + 0.03, 0.1, o);
  trim(k, e, a - t - 0.04, b + t + 0.04, y - 0.08, y, 0.12, o);
}

type V = [number, number];
function fret(k: MassSite, e: Edge, pts: V[], o: number) {
  const q = pts.map(([s, y]): Q => [s, y, o]);
  face(k, e, q, 0, 0, 1);
  if (!k.lod) face(k, e, q, 0, 0, -1);
}
function ring(k: MassSite, e: Edge, c: number, y: number, R: number, r: number, o: number, lobes = 0, n = 12) {
  for (let i = 0; i < n; i++) {
    const at2 = (j: number, inner: boolean): V => {
      const a = (j / n) * Math.PI * 2 + Math.PI / 4, q = inner ? r * (lobes ? 0.72 + 0.4 * Math.abs(Math.cos((a * lobes) / 2)) : 1) : R;
      return [c + Math.cos(a) * q, y + Math.sin(a) * q];
    };
    fret(k, e, [at2(i, false), at2(i + 1, false), at2(i + 1, true), at2(i, true)], o);
  }
}
function curl(k: MassSite, e: Edge, pts: V[], w: number, o: number) {
  const side = (i: number, d: number): V => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [pts[i][0] - ((b[1] - a[1]) / l) * w * d, pts[i][1] + ((b[0] - a[0]) / l) * w * d];
  };
  for (let i = 0; i < pts.length - 1; i++) fret(k, e, [side(i, -1), side(i + 1, -1), side(i + 1, 1), side(i, 1)], o);
}

function quatrefoil(k: MassSite, e: Edge, c: number, y: number, R: number, o: number) {
  const n = 8, disc: V[] = [];
  for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * Math.PI * 2; disc.push([c + Math.cos(a) * R, y + Math.sin(a) * R]); }
  k.m.paint(WHITE); flat(k, e, disc, o); face(k, e, disc.filter((_, i) => i % 2 === 0).map(([a, b]): Q => [a, b, o]), 0, 0, -1);
  k.m.paint(HOLE);
  const r = R * 0.62, w = R * 0.24, q = Math.SQRT1_2;
  for (const d of [-1, 1]) {
    const u = r * q, v = w * q * d;
    for (const side of [0.012]) face(k, e, [[c - u - v, y - d * u + v * d, o + side], [c + u - v, y + d * u + v * d, o + side], [c + u + v, y + d * u - v * d, o + side], [c - u + v, y - d * u - v * d, o + side]], 0, 0, side);
  }
  k.m.paint(WHITE);
}

function verge(k: MassSite, e: Edge, c: number, rise: number, simple = false) {
  if (k.lod === 2) return;
  const y = k.model.base + EAVE, o = 0.47, pitch = rise / c, H = (d: number) => y + rise - Math.abs(d) * pitch, drop = 0.42;
  k.m.paint(WHITE);
  for (const d of [-1, 1]) {
    const end = c + 0.45;
    fret(k, e, [[c + d * end, H(end) - drop], [c, H(0) - drop], [c, H(0) - 0.1], [c + d * end, H(end) - 0.1]], o);
    if (k.lod) continue;
    for (const f of [0.55, 0.97]) {
      const u = c * f, s = c + d * u, h = H(u) - drop - 0.08, R = 0.2;
      fret(k, e, [[s - d * 0.24, H(u - 0.24) - drop + 0.03], [s + d * 0.22, H(u + 0.22) - drop + 0.03], [s + d * 0.18, h], [s - d * 0.18, h]], o - 0.005);
      if (f > 0.9 && !simple) curl(k, e, [[s + d * 0.12, h - 0.12], [s + d * 0.14, h - 0.27], [s + d * 0.25, h - 0.33], [s + d * 0.33, h - 0.26]], 0.035, o);
      quatrefoil(k, e, s, h, R, o);
    }
  }
  if (k.lod) return;
  const t = H(0) - drop;
  for (const d of [-1, 1]) fret(k, e, [[c + d * 0.4, H(0.4) - drop + 0.03], [c, t + 0.03], [c, t - 0.25]], o - 0.005);
  fret(k, e, [[c - 0.05, t - 0.25], [c + 0.05, t - 0.25], [c, t - 0.48]], o);
  if (!simple) for (const d of [-1, 1]) curl(k, e, [[c, t - 0.3], [c + d * 0.13, t - 0.37], [c + d * 0.22, t - 0.3]], 0.03, o);
  quatrefoil(k, e, c, t - 0.1, 0.19, o);
}

function corners(k: MassSite, e: Edge, a: number, b: number, which: string, frieze = false, lo = 0.6) {
  if (k.lod) return;
  const y = k.model.base;
  k.m.paint(WHITE);
  if (which.includes('a')) rect(k, e, a, a + 0.15, y + lo, y + EAVE, 0.03);
  if (which.includes('b')) rect(k, e, b - 0.15, b, y + lo, y + EAVE, 0.03);
  if (frieze) rect(k, e, a, b, y + EAVE - 0.55, y + EAVE, 0.035);
}

function attic(k: MassSite, e: Edge, c: number, y: number) {
  if (k.lod) return;
  k.m.paint(P(0xb4b6bc, SURF.louver)); rect(k, e, c - 0.2, c + 0.2, y, y + 0.5, 0.04);
  k.m.paint(WHITE);
  rect(k, e, c - 0.28, c + 0.28, y - 0.08, y + 0.58, 0.02);
}

function bracket(k: MassSite, e: Edge, s: number, y: number, o: number, d: number) {
  if (k.lod) return;
  k.m.paint(WHITE);
  const R = 0.62, arc = (i: number, n = 4): V => { const a = (i / n) * Math.PI / 2; return [s + d * R * (1 - Math.cos(a)), y - R * (1 - Math.sin(a))]; };
  curl(k, e, [0, 1, 2, 3, 4].map((i) => arc(i)), 0.035, o);
  ring(k, e, s + d * 0.12, y - 0.12, 0.11, 0.065, o, 0, 6);
}

function post(k: MassSite, e: Edge, s: number, o: number, y0: number, y1: number) {
  const m = k.m.paint(WHITE);
  if (k.col || k.lod) { m.ebox(e, s - 0.09, s + 0.09, y0, y1, o - 0.09, o + 0.09, 3); return; }
  m.ebox(e, s - 0.11, s + 0.11, y0, y0 + 0.8, o - 0.11, o + 0.11, 1);
  m.ebox(e, s - 0.085, s + 0.085, y0 + 0.8, y1 - 0.12, o - 0.085, o + 0.085, 3);
  m.ebox(e, s - 0.12, s + 0.12, y1 - 0.12, y1, o - 0.12, o + 0.12, 2);
}

function porch(k: MassSite) {
  const door = k.doors[0];
  if (!door) return;
  const e = north(1125, -678.1, 4.5), m = k.m, fl = door.ground + door.rise, g = door.ground, foot = g - 0.5;
  const c = S(e, ...pt2(door.wall.e, door.s)), a = 0.35, b = 4.15, F = 2.1, ceil = fl + 2.68, n = 5, tread = 0.3, end = F + (n - 1) * tread;
  const sa = c - 1.6, sb = c + 1.6, posts = [a + 0.15, b - 0.15], po = F - 0.15;
  if (k.col) {
    m.ebox(e, a, b, foot, fl, 0, F, 1);
    face(k, e, [[sa, fl, F], [sb, fl, F], [sb, g, end + tread], [sa, g, end + tread]], 0, 1, 0.5);
    for (const s of posts) post(k, e, s, po, fl, ceil);
    return;
  }
  m.paint(DECK);
  m.ebox(e, a, b, foot, fl, 0, F, 1);
  if (k.lod === 1) face(k, e, [[sa, fl, F], [sb, fl, F], [sb, g + 0.1, end], [sa, g + 0.1, end]], 0, 1, 0.5);
  else if (!k.lod) {
    for (let i = 1; i < n; i++) m.ebox(e, sa, sb, foot, fl - (i * (fl - g)) / n, F + (i - 1) * tread, F + i * tread, 1);
    const lo = g + 0.05, hi = fl - 0.2, h = hi - lo;
    for (const [s, d] of [[a - 0.01, -1], [b + 0.01, 1]]) {
      m.paint(HOLE); cheek(k, e, s, lo, hi, 0.15, F - 0.15, d);
      m.paint(DECK);
      const x = s + d * 0.01;
      for (let u = 0.15; u + h < F - 0.15; u += 0.3) {
        face(k, e, [[x, lo, u], [x, lo, u + 0.04], [x, hi, u + h + 0.04], [x, hi, u + h]], d, 0, 0);
        face(k, e, [[x, lo, u + h], [x, lo, u + h + 0.04], [x, hi, u + 0.04], [x, hi, u]], d, 0, 0);
      }
    }
  }
  const A = a - 0.25, B = b + 0.25, O = F + 0.25, top = ceil + 0.4;
  m.paint(WHITE);
  m.ebox(e, A, B, ceil + 0.26, top, 0, O, 2);
  if (k.lod < 2) {
    m.ebox(e, a + 0.05, b - 0.05, ceil, ceil + 0.26, po - 0.1, po + 0.1, 2);
    for (const s of posts) m.ebox(e, s - 0.1, s + 0.1, ceil, ceil + 0.26, 0, po - 0.1, 2);
  }
  m.paint(k.detail.style.roof);
  const r = top + 0.15;
  face(k, e, [[A, top, O], [B, top, O], [B - 0.6, r, 0], [A + 0.6, r, 0]], 0, 1, 0.1);
  face(k, e, [[A, top, O], [A + 0.6, r, 0], [A, top, 0]], -0.3, 1, 0);
  face(k, e, [[B, top, O], [B - 0.6, r, 0], [B, top, 0]], 0.3, 1, 0);
  if (k.lod === 2) return;
  for (const s of posts) post(k, e, s, po, fl, ceil);
  if (k.lod) return;
  m.paint(WHITE);
  for (const s of posts) m.ebox(e, s - 0.1, s + 0.1, fl, ceil, 0, 0.08, 3);
  bracket(k, e, posts[0] + 0.085, ceil, po, 1); bracket(k, e, posts[1] - 0.085, ceil, po, -1);
  const side = west(1125 - posts[0], -678.1, F);
  for (const off of [0, posts[1] - posts[0]]) { bracket(k, side, po - 0.085, ceil, off, -1); bracket(k, side, 0.08, ceil, off, 1); }
  m.paint(IRON);
  for (const s of [sa + 0.08, sb - 0.08]) {
    const y1 = fl + 0.9, y2 = g + (fl - g) / n + 0.9;
    m.beam(at(e, s, y1, F - 0.4), at(e, s, y1, F), 0.04); m.beam(at(e, s, y1, F), at(e, s, y2, end - 0.1), 0.04);
    m.beam(at(e, s, fl, F - 0.4), at(e, s, y1, F - 0.4), 0.04); m.beam(at(e, s, g, end - 0.1), at(e, s, y2, end - 0.1), 0.04);
    for (let i = 1; i < 4; i++) { const t = i / 4, o = F + (end - 0.1 - F) * t, h = y1 + (y2 - y1) * t; for (const q of [-1, 1]) cheek(k, e, s, h - 1.05, h, o - 0.015, o + 0.015, q); }
  }
}

function frontWing(k: MassSite) {
  porch(k);
  if (k.lod === 2) return;
  const y = k.model.base, f = north(1125, -678.1, 4.5), door = k.doors[0];
  verge(k, f, 2.25, 2.3); verge(k, south(1120.5, -668.3, 4.5), 2.25, 2.3, true);
  wins(k, f, 2.25, y + 4.3, 1, 0.8, 1.8);
  attic(k, f, 2.25, y + 6.6);
  corners(k, f, 0, 4.5, 'ab');
  corners(k, east(1125, -676.8, 1.3), 0, 1.3, 'b', true); corners(k, west(1120.5, -678.1, 1.3), 0, 1.3, 'a', true);
  corners(k, east(1125, -668.3, 3.1), 0, 3.1, 'a', false, 4.1); corners(k, south(1120.5, -668.3, 4.5), 0, 4.5, 'ab', false, 4.0);
  wins(k, east(1125, -668.3, 3.1), 1.5, y + 4.4, 1, 0.7, 1.1);
  wins(k, south(1120.5, -668.3, 4.5), 2.25, y + 4.4, 1, 0.8, 1.5);
  rear(k);
  if (door) {
    const c = S(f, ...pt2(door.wall.e, door.s)), h = door.ground + door.rise + door.h;
    D.entrance(k, door, { kind: 'casing', head: 'plain', transom: 0.35, width: 0.16, color: WHITE });
    if (!k.lod) { k.m.paint(WHITE); trim(k, f, c - 0.03, c + 0.03, h + 0.08, h + 0.4, 0.06); }
  }
}

function crossWing(k: MassSite) {
  if (k.lod === 2) return;
  const y = k.model.base, f = north(1127.1, -676.8, 8.8), E = east(1127.1, -671.4, 5.4), W = west(1118.3, -676.8, 5.4);
  wins(k, f, 1.05, y + 1.45, 1, 0.75, 2.0); wins(k, f, 7.7, y + 1.45, 1, 0.75, 2.0);
  corners(k, f, 0, 2.1, 'a', true); corners(k, f, 6.6, 8.8, 'b', true);
  corners(k, E, 0, 5.4, 'ab'); corners(k, W, 0, 5.4, 'a');
  for (const e of [E, W]) {
    wins(k, e, 2.7, y + 4.35, 2, 0.6, 1.7);
    attic(k, e, 2.7, y + 6.55);
  }
  verge(k, E, 2.7, 2.15); verge(k, W, 2.7, 2.15, true);
  wins(k, E, 2.7, y + 1.45, 1, 0.75, 2.0); wins(k, W, 2.3, y + 1.45, 1, 0.75, 2.0);
}

function sunroom(k: MassSite) {
  if (k.lod === 2) return;
  const y = k.model.base;
  wins(k, east(1127.1, -667.3, 4.1), 2.05, y + 1.45, 4, 0.7, 1.4, 0, 2, 3, 0.12);
  wins(k, south(1125, -667.3, 2.1), 1.05, y + 1.45, 2, 0.65, 1.4, 0, 2, 3, 0.12);
}

function rear(k: MassSite) {
  if (k.lod) return;
  D.budget(k, [40, 0, 0]);
  D.surround(k, D.windows(k, D.outerWalls(k)), { head: false, casing: 0.12, color: WHITE });
}

export default {
  id: 'osm:way/402079655',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { noSteps: true });
    const front = model.detail?.[model.masses.findIndex((q) => q.part === 0)]?.walls.find((w) => w.e.nz < -0.9);
    if (front) (front.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] })
      .cuts.push({ s0: 0.45, s1: front.e.len - 0.45, y0: -900, y1: -899 });
    const roofOf = (part: number) => model.detail?.[model.masses.findIndex((q) => q.part === part)]?.roof;
    const lay = (part: number, eaves: number[][], rakes: number[][]) => {
      const R = roofOf(part);
      if (!R || R.shape !== 'gabled') return;
      const y = R.eave, top = R.top, low = y - (0.5 * (top - y)) / R.box.hw;
      R.eaves = [
        ...eaves.map(([x0, z0, x1, z1, nx, nz, ka = 0, kb = 0]) => {
          const l = Math.hypot(x1 - x0, z1 - z0), tx = ((x1 - x0) / l) / 2, tz = ((z1 - z0) / l) / 2;
          return { rake: false, q: [[x0, y, z0], [x1, y, z1], [x1 + nx / 2 + tx * kb, low, z1 + nz / 2 + tz * kb], [x0 + nx / 2 - tx * ka, low, z0 + nz / 2 - tz * ka]] as P3[] };
        }),
        ...rakes.map(([x0, z0, x1, z1, nx, nz]) => ({ rake: true, q: [[x0, low, z0], [x1, top, z1], [x1 + nx / 2, top, z1 + nz / 2], [x0 + nx / 2, low, z0 + nz / 2]] as P3[] })),
      ];
    };
    lay(0, [[1127.6, -676.8, 1125, -676.8, 0, -1, 0, -1], [1120.5, -676.8, 1117.8, -676.8, 0, -1, -1], [1117.8, -671.4, 1120.5, -671.4, 0, 1, 0, -1], [1125, -671.4, 1127.6, -671.4, 0, 1, -1]],
      [[1127.1, 1], [1118.3, -1]].flatMap(([x, d]) => [-677.3, -670.9].map((z) => [x, z, x, -674.1, d, 0])));
    lay(1, [[1125, -676.8, 1125, -678.6, 1, 0, -1], [1120.5, -678.6, 1120.5, -676.8, -1, 0, 0, -1], [1125, -667.8, 1125, -671.4, 1, 0, 0, -1], [1120.5, -671.4, 1120.5, -667.8, -1, 0, -1]],
      [[-678.1, -1], [-668.3, 1]].flatMap(([z, d]) => [1120, 1125.5].map((x) => [x, z, 1122.75, z, 0, d])));
  },
  collide(k) { if (k.mass.part === 1) porch(k); },
  draw(k) {
    switch (k.mass.part) {
      case 0: crossWing(k); break;
      case 1: frontWing(k); break;
      case 2: sunroom(k); break;
      case 3:
        rear(k);
        wins(k, north(1118.3, -672.4, 2.4), 1.2, k.model.base + 1.6, 1, 0.8, 1.2);
        break;
      default: rear(k);
    }
  },
} satisfies Site;
