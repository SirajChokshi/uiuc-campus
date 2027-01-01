import { SURF, at, pt2, type Edge, type MassSite, type Model, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { c: 0xf1efe9, s: SURF.plain }, STEP: Surf = { c: 0xa8a49a, s: SURF.concrete };
const ARRAYS = [
  [1246.4, 17.3, 1248.6, 19.9, 2, 2], [1248.6, 17.6, 1249.6, 19.2, 1, 1],
  [1252.4, 16.8, 1253.9, 19.8, 1, 3], [1253.9, 18.2, 1255.2, 21.2, 1, 3],
  [1248.3, 21.5, 1253.3, 23.1, 5, 1], [1249.8, 20.0, 1251.8, 21.5, 2, 1],
];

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

function entry(k: MassSite) {
  const door = D.mainDoor(k);
  if (!door) return;
  const e = door.wall.e, m = k.m, { box, rail, flight, walk } = pen(k, e);
  const y = door.ground + door.rise + 0.012, g = door.ground, land = 1.2;
  const a = door.s - 1.1, b = door.s + 1.1, n = 3, t = 0.32, end = land + (n - 1) * t, r = (y - g) / n;
  if (k.col) {
    box(a, b, g - 0.6, y, 0, land, 'flrt'); flight(a, b, land, y, g, n, t);
    for (const s of [a + 0.07, b - 0.07]) rail(s, 0, y, s, land, y);
    return;
  }
  if (k.lod >= 2) return;
  m.paint(STEP); box(a, b, g - 0.6, y, 0, land, 'flrt'); flight(a, b, land, y, g, n, t);
  walk(door.s - 0.7, door.s + 0.7, end, 13.5 - 4.9);
  if (k.lod === 0) {
    m.paint(WHITE);
    for (const s of [a + 0.07, b - 0.07]) {
      rail(s, 0, y, s, land, y); rail(s, land, y, s, end - 0.08, g + r);
      box(s - 0.06, s + 0.06, y, y + 1.0, land - 0.06, land + 0.06);
      box(s - 0.06, s + 0.06, g, g + r + 1.0, end - 0.14, end - 0.02);
    }
  }
  const top = D.entrance(k, door, { kind: 'pilaster', head: 'none', transom: 0.35, color: WHITE });
  D.hood(k, door, { kind: 'gable', width: 2.5, depth: 1.0, y: top ?? undefined, color: WHITE });
}

function build(k: MassSite) {
  if (k.mass.part !== 0) return;
  entry(k);
  const R = k.detail.roof, m = k.m;
  const P = (x: number, z: number): P3 => [x, R.heightAt(x, z) + 0.1, z];
  m.paint({ s: SURF.plain, c: 0x23272e });
  for (const [x0, z0, x1, z1, nx, nz] of ARRAYS) {
    if (k.lod > 0) { m.faceTo([P(x0, z0), P(x1, z0), P(x1, z1), P(x0, z1)], 0, 1, 0); continue; }
    const dx = (x1 - x0) / nx, dz = (z1 - z0) / nz;
    for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
      const x = x0 + a * dx, z = z0 + b * dz;
      m.faceTo([P(x, z), P(x + dx - 0.06, z), P(x + dx - 0.06, z + dz - 0.06), P(x, z + dz - 0.06)], 0, 1, 0);
    }
  }
  if (k.lod) return;
  D.eaves(k, D.outerWalls(k, { min: 2 }), { frieze: 0.22, color: WHITE });
}

export default {
  id: 'osm:way/904628688',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', bands: true }); ownSteps(model); },
  draw: build,
  collide: entry,
} satisfies Site;
