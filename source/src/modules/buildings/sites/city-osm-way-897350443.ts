import { SURF, at, pt2, type Edge, type MassSite, type Model, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { c: 0xf0eee8, s: SURF.plain }, DECK: Surf = { c: 0x8b877f, s: SURF.plain };
const BASE: Surf = { c: 0x8f8b83, s: SURF.concrete }, STEP: Surf = { c: 0xa8a49a, s: SURF.concrete }, TOP: Surf = { c: 0x4c4d4f, s: SURF.plain };

const EAST = -2.3, WEST = 5.6, DEEP = 2.8, BACK = -4.5;

function pen(k: MassSite, e: Edge) {
  const m = k.m;
  const front = (a: number, b: number, y0: number, y1: number, o: number, d = 1) => m.faceTo([at(e, a, y0, o), at(e, b, y0, o), at(e, b, y1, o), at(e, a, y1, o)], e.nx * d, 0, e.nz * d);
  const side = (s: number, y0: number, y1: number, o0: number, o1: number, d: number) => m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * d, 0, e.tz * d);
  const flat = (a: number, b: number, y: number, o0: number, o1: number, d = 1) => m.faceTo([at(e, a, y, o0), at(e, b, y, o0), at(e, b, y, o1), at(e, a, y, o1)], 0, d, 0);
  const box = (a: number, b: number, y0: number, y1: number, o0: number, o1: number, f = 'fklrt') => {
    if (f.includes('f')) front(a, b, y0, y1, o1);
    if (f.includes('k')) front(a, b, y0, y1, o0, -1);
    if (f.includes('l')) side(a, y0, y1, o0, o1, -1);
    if (f.includes('r')) side(b, y0, y1, o0, o1, 1);
    if (f.includes('t')) flat(a, b, y1, o0, o1);
    if (f.includes('b')) flat(a, b, y0, o0, o1, -1);
  };
  const rail = (a: number, o0: number, y0: number, b: number, o1: number, y1: number, h = 0.92) => {
    const len = Math.hypot(b - a, o1 - o0), us = (b - a) / len, uo = (o1 - o0) / len, near = k.lod === 0;
    const nx = e.tx * uo + e.nx * us, nz = e.tz * uo + e.nz * us, ax = e.tx * us + e.nx * uo, az = e.tz * us + e.nz * uo;
    const P = (d: number, v: number, off = 0) => at(e, a + us * d + uo * off, y0 + ((y1 - y0) * d) / len + v, o0 + uo * d + us * off);
    if (k.col) { for (const f of [1, -1]) m.faceTo([P(0, 0, f * 0.05), P(len, 0, f * 0.05), P(len, h, f * 0.05), P(0, h, f * 0.05)], nx * f, 0, nz * f); return; }
    if (k.lod >= 2) return;
    for (const [h0, h1, q] of near ? [[h - 0.09, h, 0.06], [0.1, 0.17, 0.035]] : [[h - 0.12, h, 0.05]]) {
      for (const f of [1, -1]) m.faceTo([P(0, h0, f * q), P(len, h0, f * q), P(len, h1, f * q), P(0, h1, f * q)], nx * f, 0, nz * f);
      if (near) m.faceTo([P(0, h1, -q), P(len, h1, -q), P(len, h1, q), P(0, h1, q)], 0, 1, 0);
    }
    const hw = near ? 0.025 : 0.05, cnt = Math.max(1, Math.floor(len / (near ? 0.15 : 0.4)));
    for (let i = 1; i < cnt; i++) {
      const d = (i * len) / cnt, q = [P(d - hw, 0.17), P(d + hw, 0.17), P(d + hw, h - 0.09), P(d - hw, h - 0.09)];
      for (const f of [1, -1]) m.faceTo(q, nx * f, 0, nz * f);
      if (near && k.close) for (const f of [-1, 1]) m.faceTo([P(d + f * hw, 0.17, -hw), P(d + f * hw, 0.17, hw), P(d + f * hw, h - 0.09, hw), P(d + f * hw, h - 0.09, -hw)], ax * f, 0, az * f);
    }
  };
  const flight = (a: number, b: number, o0: number, top: number, g: number, n: number, t = 0.32) => {
    const r = (top - g) / n, end = o0 + (n - 1) * t, foot = g - 0.6;
    const slope = (o: number, lo: number) => {
      m.faceTo([at(e, a, top, o0), at(e, b, top, o0), at(e, b, lo, o), at(e, a, lo, o)], 0, 1, 0);
      for (const [s, d] of [[a, -1], [b, 1]]) m.faceTo([at(e, s, foot, o0), at(e, s, top, o0), at(e, s, lo, o), at(e, s, foot, o)], e.tx * d, 0, e.tz * d);
    };
    if (k.col) slope(end + t, g);
    else if (k.lod) { slope(end, g + r / 2); if (k.lod === 1) front(a, b, foot, g + r / 2, end); }
    else for (let i = 1; i < n; i++) box(a, b, foot, top - i * r, o0 + (i - 1) * t, o0 + i * t, 'flrt');
    return end;
  };
  const walk = (a: number, b: number, o0: number, o1: number) => {
    if (k.col || k.lod >= 2) return;
    const n = Math.max(1, Math.ceil((o1 - o0) / (k.lod ? 4 : 1.5)));
    const P = (s: number, o: number): [number, number, number] => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.06, z]; };
    for (let i = 0; i < n; i++) { const u = o0 + ((o1 - o0) * i) / n, v = o0 + ((o1 - o0) * (i + 1)) / n; m.faceTo([P(a, u), P(b, u), P(b, v), P(a, v)], 0, 1, 0); }
  };
  return { front, side, flat, box, rail, flight, walk };
}

function ownSteps(model: Model) {
  const d = model.doors?.find((q) => q.main);
  if (d) (model.terraces ??= []).push({ at: pt2(d.wall.e, d.s, 1), tx: d.wall.e.tx, tz: d.wall.e.tz, hw: 1.5, hd: 1.5, top: d.ground + d.rise });
}

function porch(k: MassSite) {
  const door = D.mainDoor(k);
  if (!door) return;
  const w = door.wall, e = w.e, m = k.m, { front, side, flat, box, rail, flight, walk } = pen(k, e);
  const y = door.ground + door.rise + 0.012, g = door.ground, foot = g - 0.6;
  const top = k.mass.y0 + 3.5, ceil = top - 0.42, ins = 0.2;
  const L = EAST + ins, Rr = WEST - ins, po = DEEP - ins, mid = (BACK + po) / 2;
  const sa = door.s - 0.95, sb = WEST - 0.4, n = 3, t = 0.32, end = DEEP + (n - 1) * t, r = (y - g) / n;
  const pa = sa - 0.15;
  const posts: [number, number][] = [[L, po], [0.35, po], [pa, po], [Rr, po], [L, mid], [L, BACK + ins]];
  const rails: [number, number, number, number][] = [[L, BACK, L, po], [L, po, pa, po], [Rr, po, Rr, 0]];

  if (k.col) {
    box(EAST, WEST, foot, y, 0, DEEP, 'flrt');
    box(EAST, 0, foot, y, BACK, 0, 'lt');
    flight(sa, sb, DEEP, y, g, n, t);
    for (const [a, o0, b, o1] of rails) rail(a, o0, y, b, o1, y);
    return;
  }
  const bal = (a: number, o0: number, b: number, o1: number, y0: number, h = 0.9) => {
    const len = Math.hypot(b - a, o1 - o0), along = Math.abs(b - a) > Math.abs(o1 - o0);
    const seg = (u: number, v: number, lo: number, hi: number, q: number, f: string) => {
      const s0 = a + ((b - a) * u) / len, s1 = a + ((b - a) * v) / len, p0 = o0 + ((o1 - o0) * u) / len, p1 = o0 + ((o1 - o0) * v) / len;
      if (along) box(Math.min(s0, s1), Math.max(s0, s1), y0 + lo, y0 + hi, o0 - q, o0 + q, f);
      else box(a - q, a + q, y0 + lo, y0 + hi, Math.min(p0, p1), Math.max(p0, p1), f);
    };
    const two = along ? 'fk' : 'lr';
    seg(0, len, h - 0.1, h, 0.06, k.lod ? two : two + 't');
    if (!k.lod) seg(0, len, 0.1, 0.18, 0.04, two + 't');
    const cnt = Math.max(2, Math.round(len / (k.lod ? 1.6 : 0.18))), hw = k.lod ? 0.06 : 0.03;
    for (let i = 1; i < cnt; i++) seg((i * len) / cnt - hw, (i * len) / cnt + hw, k.lod ? 0 : 0.18, h - 0.1, 0, two);
  };
  const near = k.lod === 0, ov = 0.15, A = EAST - ov, B = WEST + ov, O = DEEP + ov;
  m.paint(TOP); flat(A, B, top, 0, O); flat(A, 0, top, BACK, 0);
  m.paint(WHITE); box(A, B, ceil, top, 0, O, 'flr'); side(A, ceil, top, BACK, 0, -1);
  m.paint(BASE); box(EAST, WEST, foot, y, 0, DEEP, 'flr'); side(EAST, foot, y, BACK, 0, -1);
  if (k.lod >= 2) return;

  m.paint(DECK); flat(EAST, WEST, y, 0, DEEP); flat(EAST, 0, y, BACK, 0);
  m.paint(STEP); flight(sa, sb, DEEP, y, g, n, t); walk(door.s - 0.7, door.s + 0.7, end, 639.3 - 624.0);
  m.paint(WHITE);
  flat(A, B, ceil, 0, O, -1); flat(A, 0, ceil, BACK, 0, -1);
  if (near) {
    box(A - 0.07, B + 0.07, top - 0.1, top + 0.03, 0, O + 0.07, 'flrb'); side(A - 0.07, top - 0.1, top + 0.03, BACK, 0, -1);
    flat(A - 0.07, B + 0.07, top + 0.03, O - 0.05, O + 0.07); flat(A - 0.07, A + 0.05, top + 0.03, BACK, O - 0.05); flat(B - 0.05, B + 0.07, top + 0.03, 0, O - 0.05);
    box(EAST - 0.03, WEST + 0.03, y - 0.14, y, 0, DEEP + 0.03, 'flr'); side(EAST - 0.03, y - 0.14, y, BACK, 0, -1);
  }
  for (const [s, o] of posts) {
    const q = (hw: number, lo: number, hi: number, f: string) => box(s - hw, s + hw, lo, hi, o - hw, o + hw, f);
    q(0.14, y, ceil, near ? 'fklr' : 'fl');
    if (near) { q(0.19, y, y + 0.35, 'fklrt'); q(0.19, ceil - 0.16, ceil, 'fklrb'); }
  }
  for (const [a, o0, b, o1] of rails) bal(a, o0, b, o1, y);
  const upper: [number, number, number, number][] = [[L, BACK, L, po], [L, po, Rr, po], [Rr, po, Rr, 0]];
  for (const [a, o0, b, o1] of upper) bal(a, o0, b, o1, top, 0.85);
  for (const [s, o] of posts) box(s - 0.1, s + 0.1, top, top + 0.95, o - 0.1, o + 0.1, near ? 'fklrt' : 'fl');
  if (near) for (const s of [sa + 0.07, sb - 0.07]) {
    rail(s, DEEP, y, s, end - 0.08, g + r);
    box(s - 0.07, s + 0.07, g, g + r + 1.0, end - 0.15, end - 0.01);
  }
  D.entrance(k, door, { kind: 'casing', width: 0.14, color: WHITE });
}

function build(k: MassSite) {
  porch(k);
  if (k.col || k.lod) return;
  const walls = D.outerWalls(k, { min: 1.5 });
  D.eaves(k, walls, { frieze: 0.25, color: WHITE });
  D.head(k, D.windows(k, walls.filter((w) => w.e.nz < -0.7)), { kind: 'cap', color: WHITE });
}

export default {
  id: 'osm:way/897350443',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', bands: true }); ownSteps(model); },
  draw: build,
  collide: porch,
} satisfies Site;
