
import { MODE, SURF, at, pt2, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';
import { handDoors } from '../realism/sites-chapel.ts';

const plain = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const NAVY = 0x34405c;
const FRAME = plain(0xdedcd6), SILL = plain(0xc4b8a4), DARK = plain(0x2a2b2d), LAMP = plain(0xffe2b8, SURF.lamp);
const WALK = plain(0xa29e95, SURF.concrete), LOT = plain(0x5e5d5b, SURF.gravel);

const SHIFT = 2.5, HALF = 4.2, REACH = 1.2;
const WINS: [number, number][] = [[-15.5, 1], [-12.2, 0.55], [-8.9, 1], [-5.15, 1], [5.15, 0], [7.5, 0.45], [9.9, 0.9], [14.1, 1]];
const SIDE_DOORS = [-7.0, 12.0];
const PACKS = [-18.0, -6.8, 1.6, 6.3, 16.5];
const CAMERAS = [-20.0, -6.2, 12.4, 20.5];
const TREES: [number, number][] = [[12.17, 1.78], [20.96, 1.62], [32.79, 1.72]];

const quad = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => k.m.wall(e, a, b, y0, y1, a, y0, o);
const level = (k: MassSite, e: Edge, a: number, b: number, y: number, o0: number, o1: number, up = 1) =>
  k.m.faceTo([at(e, a, y, o0), at(e, b, y, o0), at(e, b, y, o1), at(e, a, y, o1)], 0, up, 0);
const ground = (k: MassSite, e: Edge, s: number, o: number) => { const [x, z] = pt2(e, s, o); return k.groundY(x, z); };

function light(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, drop: number, tone = 0xb4b8b2) {
  const m = k.m, f = 0.06, lo = y1 - f - (y1 - y0 - 2 * f) * drop;
  if (k.lod) {
    m.paint(plain(drop > 0.5 ? shade(tone, 0.95) : 0x5a6266));
    quad(k, e, a, b, y0, y1, 0.03);
    return;
  }
  if (drop < 1) k.pane(e, a + f, b - f, y0 + f, drop ? lo : y1 - f, 0.015, { ...k.detail.style.win, frame: FRAME.c }, MODE.punched);
  if (drop) {
    m.paint(plain(tone));
    quad(k, e, a + f, b - f, lo, y1 - f, 0.02);
    if (k.close) {
      m.paint(plain(shade(tone, 0.9)));
      for (let y = lo + 0.08; y < y1 - f - 0.04; y += 0.09) quad(k, e, a + f, b - f, y, y + 0.012, 0.024);
    }
    m.paint(plain(shade(tone, 0.75)));
    quad(k, e, a + f, b - f, lo, lo + 0.03, 0.026);
  }
  m.paint(FRAME);
  m.relief(e, a, a + f, y0, y1, 0.05);
  m.relief(e, b - f, b, y0, y1, 0.05);
  m.relief(e, a + f, b - f, y1 - f, y1, 0.05);
  m.relief(e, a + f, b - f, y0, y0 + f, 0.05);
}

function reveal(k: MassSite, w: Wall, a: number, b: number, y0: number, y1: number) {
  if (k.lod) return;
  const m = k.m, e = w.e, c = w.style.wall.c;
  m.paint(plain(shade(c, 0.55)));
  quad(k, e, a - 0.04, b + 0.04, y0, y1 + 0.04, 0.008);
  m.paint(SILL).relief(e, a - 0.05, b + 0.05, y0 - 0.1, y0, 0.1);
  m.paint({ s: w.style.wall.s, c: shade(c, 0.92) }).relief(e, a - 0.08, b + 0.08, y1 + 0.02, y1 + 0.2, 0.03, true);
}

function awning(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, c = d.s - SHIFT, a = c - HALF, b = c + HALF, g = d.ground + d.rise;
  const lo = g + 2.55, mid = lo + 0.38, top = k.model.base + 4.25;
  const slope = [at(e, a, top, 0), at(e, b, top, 0), at(e, b, mid, REACH), at(e, a, mid, REACH)];
  m.paint(plain(NAVY));
  m.faceTo(slope, e.nx, 1, e.nz);
  quad(k, e, a, b, lo, mid, REACH);
  for (const [s, q] of [[a, -1], [b, 1]]) m.faceTo([at(e, s, lo, 0), at(e, s, lo, REACH), at(e, s, mid, REACH), at(e, s, top, 0)], e.tx * q, 0, e.tz * q);
  if (k.lod === 2) return;
  m.paint(plain(shade(NAVY, 0.6)));
  m.faceTo(slope, -e.nx, -1, -e.nz);
  m.faceTo([at(e, a, lo, REACH), at(e, b, lo, REACH), at(e, b, mid, REACH), at(e, a, mid, REACH)], -e.nx, 0, -e.nz);
  for (const [s, q] of [[a, 1], [b, -1]]) m.faceTo([at(e, s, lo, 0), at(e, s, lo, REACH), at(e, s, mid, REACH), at(e, s, top, 0)], e.tx * q, 0, e.tz * q);
  if (k.lod) return;
  m.paint(plain(shade(NAVY, 0.85)));
  for (let i = 1; i < 6; i++) {
    const s = a + (2 * HALF * i) / 6;
    m.faceTo([at(e, s, top + 0.006, 0.004), at(e, s + 0.02, top + 0.006, 0.004), at(e, s + 0.02, mid + 0.006, REACH + 0.004), at(e, s, mid + 0.006, REACH + 0.004)], e.nx, 1, e.nz);
  }
  m.paint(plain(0x77797c, SURF.metal));
  m.ebox(e, a, b, lo, lo + 0.04, REACH - 0.05, REACH - 0.01);
  for (let i = 0; i <= 6; i++) { const s = a + 0.03 + ((2 * HALF - 0.06) * i) / 6; m.ebox(e, s - 0.015, s + 0.015, lo + 0.01, lo + 0.04, 0, REACH - 0.05); }
  const x = c - 0.72, y = (lo + mid) / 2, o = REACH + 0.01;
  m.paint(plain(0xd39a72));
  const stroke = (cx: number, cy: number, r: number, t0: number, sweep: number) => {
    const Q = (i: number, inner: boolean): P3 => {
      const u = i / 8, t = t0 + sweep * u, q = inner ? r - 0.012 - 0.05 * Math.sin(u * Math.PI) : r;
      return at(e, cx + Math.cos(t) * q, cy + Math.sin(t) * q, o);
    };
    for (let i = 0; i < 8; i++) m.faceTo([Q(i, false), Q(i + 1, false), Q(i + 1, true), Q(i, true)], e.nx, 0, e.nz);
  };
  stroke(x + 0.03, y + 0.02, 0.13, 0.3, 2.9);
  stroke(x - 0.01, y - 0.02, 0.13, 3.4, 2.9);
  k.signs.push({ text: 'Strides', p: at(e, c + 0.22, y, REACH + 0.015), nx: e.nx, nz: e.nz, w: 1.7, h: 0.4, fg: 0xf4f2ee, bg: NAVY, serif: false, font: 'script', lit: false,
    bare: { depth: 0.002, layers: 0, markColor: 0xf4f2ee, shadow: NAVY } });
}

function entrance(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, g = d.ground + d.rise, head = g + d.h + 0.08, sill = g + 0.7;
  const a = d.s - d.w / 2, b = d.s + d.w / 2, left = a - 3.8, pier = a - 1.0;
  if (k.lod === 2) { m.paint(plain(0x6d7478)); quad(k, e, left, b, sill, head, 0.05); return; }
  const w = (pier - 0.15 - left) / 3;
  for (let i = 0; i < 3; i++) light(k, e, left + i * w, left + (i + 1) * w, sill, head, 1, 0xa9aea8);
  light(k, e, pier, a, sill, head, 0);
  if (k.lod) { m.paint(FRAME); quad(k, e, a, b + 0.06, g, head, 0.03); m.paint(plain(0x3a4046)); quad(k, e, a + 0.1, b - 0.04, g + 0.3, head - 0.1, 0.05); return; }
  m.paint(FRAME); m.relief(e, pier - 0.15, pier, sill, head, 0.05);
  m.paint(SILL).relief(e, left - 0.05, a, sill - 0.1, sill, 0.1);
  k.pane(e, a + 0.12, b - 0.06, g + 0.3, head - 0.14, 0.015, { ...k.detail.style.win, frame: FRAME.c }, MODE.punched);
  m.paint(FRAME);
  m.relief(e, a, a + 0.12, g - 0.05, head, 0.06);
  m.relief(e, b - 0.06, b + 0.06, g - 0.05, head, 0.06);
  m.relief(e, a + 0.12, b - 0.06, head - 0.14, head, 0.06);
  m.relief(e, a + 0.12, b - 0.06, g - 0.05, g + 0.3, 0.05);
  m.paint(plain(0x8e9093, SURF.metal)).ebox(e, a + 0.18, a + 0.21, g + 0.9, g + 1.25, 0.015, 0.09);
  m.paint(plain(0xa8aaa6));
  quad(k, e, pier + 0.22, pier + 0.42, sill + 0.12, sill + 0.38, 0.022);
  quad(k, e, pier + 0.5, pier + 0.7, sill + 0.12, sill + 0.38, 0.022);
  for (const s of [left - 1.5, b + 0.85]) {
    m.paint(plain(0xe6e6e2)); quad(k, e, s - 0.17, s + 0.17, g + 1.75, g + 2.1, 0.015);
    m.paint(plain(0x2c4a86)); quad(k, e, s - 0.16, s + 0.16, g + 1.98, g + 2.09, 0.02);
    m.paint(plain(0x55585c));
    for (const y of [1.82, 1.9]) quad(k, e, s - 0.12, s + 0.12, g + y, g + y + 0.03, 0.02);
  }
  m.paint(plain(0x9a9c9e, SURF.metal));
  m.relief(e, b + 0.28, b + 0.38, g + 1.35, g + 1.52, 0.03);
  m.relief(e, b + 0.5, b + 0.7, g + 1.42, g + 1.62, 0.03);
}

function sideDoor(k: MassSite, w: Wall, s: number, head: number, glazed: boolean) {
  const m = k.m, e = w.e, g = ground(k, e, s, 0.3), a = s - 0.48, b = s + 0.48;
  m.paint(plain(0xd9c3a2)); quad(k, e, a, b, g - 0.1, head, 0.02);
  if (k.lod) return;
  m.paint(plain(0xa8977e));
  m.relief(e, a - 0.07, a, g - 0.1, head + 0.07, 0.05);
  m.relief(e, b, b + 0.07, g - 0.1, head + 0.07, 0.05);
  m.relief(e, a, b, head, head + 0.07, 0.05);
  if (glazed) {
    m.paint(plain(0x4a5258)); quad(k, e, s - 0.28, s + 0.28, head - 1.05, head - 0.2, 0.025);
    m.paint(plain(0xc8ccc8)); quad(k, e, s - 0.25, s + 0.25, head - 1.02, head - 0.23, 0.03);
  }
  m.paint(plain(0x8c8e90, SURF.metal)).ebox(e, b - 0.2, b - 0.08, g + 1.1, g + 1.14, 0.02, 0.08);
}

function pack(k: MassSite, e: Edge, s: number, y: number) {
  const m = k.m;
  m.paint(plain(0x4a4038));
  if (k.lod) { quad(k, e, s - 0.17, s + 0.17, y - 0.12, y + 0.12, 0.05); return; }
  m.relief(e, s - 0.17, s + 0.17, y - 0.12, y + 0.12, 0.18);
  m.paint(LAMP);
  quad(k, e, s - 0.13, s + 0.13, y - 0.09, y + 0.05, 0.185);
  level(k, e, s - 0.13, s + 0.13, y - 0.125, 0.03, 0.16, -1);
}

function camera(k: MassSite, e: Edge, s: number, y: number) {
  const m = k.m;
  m.paint(plain(0xd8d6d0));
  m.relief(e, s - 0.05, s + 0.05, y - 0.06, y + 0.06, 0.04);
  m.ebox(e, s - 0.02, s + 0.02, y - 0.02, y + 0.02, 0.04, 0.2);
  m.ebox(e, s - 0.06, s + 0.06, y - 0.1, y, 0.16, 0.4);
  m.paint(DARK); quad(k, e, s - 0.04, s + 0.04, y - 0.09, y - 0.01, 0.405);
}

function front(k: MassSite, d: Door) {
  const m = k.m, w = d.wall, e = w.e, c = d.s - SHIFT, y = k.model.base, y0 = y + 1.35, y1 = y + 2.7;
  for (const [u, drop] of WINS) { reveal(k, w, c + u - 0.55, c + u + 0.55, y0, y1); light(k, e, c + u - 0.55, c + u + 0.55, y0, y1, drop); }
  SIDE_DOORS.forEach((u, i) => sideDoor(k, w, c + u, y1, i === 0));
  for (const u of PACKS) pack(k, e, c + u, y + 4.85);
  m.paint(plain(0x5a4a3e)); quad(k, e, e.len - 3.6, e.len - 1.8, y + 0.9, y + 2.3, 0.02);
  m.paint(plain(0xbfc0bb)); quad(k, e, 2.1, 3.1, y + 1.45, y + 2.05, 0.02);
  if (k.lod) return;
  for (const u of CAMERAS) camera(k, e, c + u, y + 3.85);
  m.paint(plain(0x6d7074));
  for (const h of [1.6, 1.72, 1.84]) quad(k, e, 2.25, 2.95, y + h, y + h + 0.04, 0.025);
  const p = c - 7.75;
  m.paint(plain(0x9c9a94, SURF.metal));
  m.relief(e, p - 0.025, p + 0.025, y - 0.2, y + 3.7, 0.05, true);
  m.relief(e, p - 0.08, p + 0.08, y + 3.65, y + 3.85, 0.08);
  m.paint(plain(0x4a3d33));
  for (let s = e.len - 3.3; s < e.len - 1.9; s += 0.3) quad(k, e, s, s + 0.02, y + 0.9, y + 2.3, 0.025);
  const wall = w.style.wall;
  m.paint({ s: wall.s, c: shade(wall.c, 0.84) });
  for (let s = 2.4, i = 0; s < e.len - 1; s += 0.4, i++) {
    if ((i * 7 + (i >> 2)) % 5 > 1 || PACKS.some((u) => Math.abs(s + 0.2 - c - u) < 0.45)) continue;
    quad(k, e, s + 0.01, s + 0.39, y + 4.8, y + 4.99, 0.006);
  }
  const [bx, bz] = pt2(e, c - 6.0, 0.6), by = k.groundY(bx, bz) + 0.09;
  m.paint(DARK).cyl(bx, by, bz, 0.26, 0.3, 0.85, 10);
  m.cyl(bx, by + 0.85, bz, 0.33, 0.33, 0.06, 10);
}

function west(k: MassSite, w: Wall) {
  const e = w.e, y = k.model.base, s = e.len - 5.2;
  for (const u of [-0.5, 0.5]) { reveal(k, w, s + u - 0.45, s + u + 0.45, y + 1.7, y + 2.5); light(k, e, s + u - 0.45, s + u + 0.45, y + 1.7, y + 2.5, u < 0 ? 0.6 : 0); }
  pack(k, e, s, y + 4.6);
  pack(k, e, 5, y + 4.6);
}

function frontage(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, A = -4.1, Z = 41.3, kerb = 4.05;
  const H = (o: number) => 0.08 + (Math.max(0, o) / kerb) * 0.1;
  const P = (s: number, o: number, dy = 0): P3 => at(e, s, ground(k, e, s, Math.max(o, 0.2)) + H(o) + dy, o);
  const step = k.lod ? 12 : 2.5;
  const run = (a: number, b: number, f: (s0: number, s1: number) => void) => {
    const n = Math.max(1, Math.ceil((b - a) / step));
    for (let i = 0; i < n; i++) f(a + ((b - a) * i) / n, a + ((b - a) * (i + 1)) / n);
  };
  const slab = (a: number, b: number, o0: number, o1: number, dy = 0) =>
    run(a, b, (s0, s1) => m.faceTo([P(s0, o0, dy), P(s1, o0, dy), P(s1, o1, dy), P(s0, o1, dy)], 0, 1, 0));
  m.paint(WALK);
  let s = A;
  for (const [t, o] of TREES) {
    slab(s, t - 0.7, -0.05, kerb);
    slab(t - 0.7, t + 0.7, -0.05, o - 0.6);
    slab(t - 0.7, t + 0.7, o + 0.6, kerb);
    s = t + 0.7;
  }
  slab(s, Z, -0.05, kerb);
  const Q = (q: number, o: number): P3 => at(e, q, ground(k, e, q, o) + 0.03, o);
  m.paint(LOT);
  for (const [o0, o1] of [[kerb, 7], [7, 10.2]]) m.faceTo([Q(A, o0), Q(0.3, o0), Q(0.3, o1), Q(A, o1)], 0, 1, 0);
  if (k.lod) return;
  m.paint(plain(0x4e3c2e));
  for (const [t, o] of TREES) slab(t - 0.7, t + 0.7, o - 0.6, o + 0.6, -0.03);
  m.paint(plain(0x98948b, SURF.concrete));
  run(A, Z, (s0, s1) => m.faceTo([P(s0, kerb, -0.4), P(s1, kerb, -0.4), P(s1, kerb), P(s0, kerb)], e.nx, 0, e.nz));
  for (const [q, g] of [[A, -1], [Z, 1]]) m.faceTo([P(q, 0, -0.4), P(q, kerb, -0.4), P(q, kerb), P(q, 0)], e.tx * g, 0, e.tz * g);
  m.paint(plain(0x8a877f));
  for (let q = A + 2.5; q < Z - 0.5; q += 2.5) {
    const t = TREES.find(([u]) => Math.abs(u - q) < 0.75);
    slab(q, q + 0.02, 0, t ? t[1] - 0.6 : kerb, 0.01);
    if (t) slab(q, q + 0.02, t[1] + 0.6, kerb, 0.01);
  }
}

function westWalk(k: MassSite, w: Wall) {
  const e = w.e, n = k.lod ? 2 : 8, far = 4.2;
  const P = (s: number, o: number): P3 => at(e, s, ground(k, e, s, Math.max(o, 0.2)) + (o > 1 ? 0.02 : 0.08), o);
  k.m.paint(LOT);
  for (let i = 0; i < n; i++) {
    const a = (e.len * i) / n, b = (e.len * (i + 1)) / n;
    k.m.faceTo([P(a, -0.05), P(b, -0.05), P(b, far), P(a, far)], 0, 1, 0);
  }
}

export default {
  id: 'osm:way/620916007',
  arrange(_city, model) { for (const d of model.doors ?? []) if (d.main) handDoors.add(d); },
  draw(k) {
    const d = k.doors.find((o) => o.main);
    if (!d) return;
    awning(k, d);
    entrance(k, d);
    if (k.lod === 2) return;
    front(k, d);
    frontage(k, d);
    const w = k.detail.walls.find((q) => q.e.nx < -0.7);
    if (w) { west(k, w); westWalk(k, w); }
  },
  collide(k) {
    const d = k.doors.find((o) => o.main);
    if (!d) return;
    const [x, z] = pt2(d.wall.e, d.s - SHIFT - 6.0, 0.6);
    k.m.box(x, k.groundY(x, z), z, 0.55, 1.0, 0.55);
  },
} satisfies Site;
