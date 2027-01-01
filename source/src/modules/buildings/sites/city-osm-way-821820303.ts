
import { SURF, at, pt2, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const UNIT: Surf = { s: SURF.plain, c: 0xd6d8d6 };
const CURB: Surf = { s: SURF.plain, c: 0x9a9c9a };
const GRILLE: Surf = { s: SURF.louver, c: 0x6c7072 };
const EDGE: Surf = { s: SURF.plain, c: 0xc9cbc8 };
const FRAME: Surf = { s: SURF.plain, c: 0xa7aaa8 };
const SLAB: Surf = { s: SURF.concrete, c: 0xb3afa6 };
const GALV: Surf = { s: SURF.metal, c: 0xa9acad };
const DARK: Surf = { s: SURF.plain, c: 0x3a3c3d };

const UNITS: Record<number, number[]> = { 0: [-174.3, -164.6], 1: [-155.3, -147.7] };
const VENTS = [[-153.9, 1617.2, 0.5], [-152.2, 1618.2, 1.1], [-151.3, 1619.8, 0.6], [-156.6, 1618.4, 0.4], [-153.6, 1618.6, 0.45]];

const flat = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.wall(e, s0, s1, y0, y1, s0, y0, o);
const ground = (k: MassSite, e: Edge, s: number, o: number) => { const [x, z] = pt2(e, s, o); return k.groundY(x, z); };
const side = (k: MassSite, nx: number, nz: number) => k.detail.walls.find((w) => w.e.nx * nx + w.e.nz * nz > 0.9)?.e;

function unit(k: MassSite, x: number) {
  const m = k.m, r = k.detail.roof.ridges[0];
  if (!r) return;
  const y = r[0][1], z = r[0][2];
  if (k.lod) { m.paint(UNIT).box(x, y - 0.1, z, 2.0, 0.75, 1.1); return; }
  m.paint(CURB).box(x, y - 0.15, z, 1.8, 0.3, 0.95, 1, 0, 3);
  m.paint(UNIT).box(x, y + 0.15, z, 2.0, 0.5, 1.1);
  m.paint({ s: SURF.plain, c: shade(UNIT.c, 1.05) }).box(x, y + 0.65, z, 2.06, 0.05, 1.16);
  m.paint(GRILLE);
  for (const d of [-1, 1]) {
    const f = z + d * 0.56;
    m.faceTo([[x - 0.85, y + 0.24, f], [x - 0.05, y + 0.24, f], [x - 0.05, y + 0.56, f], [x - 0.85, y + 0.56, f]], 0, 0, d);
  }
  m.paint(DARK).cyl(x + 0.5, y + 0.7, z, 0.32, 0.32, 0.02, 10);
}

function vent(k: MassSite, x: number, z: number, h: number) {
  const y = k.detail.roof.heightAt(x, z), r = h > 1 ? 0.14 : 0.1;
  k.m.paint(GALV).cyl(x, y - 0.1, z, r, r, h + 0.1, 8, false);
  k.m.cyl(x, y + h, z, r * 1.8, 0.02, 0.14, 8, false);
}

function coping(k: MassSite) {
  const m = k.m.paint(EDGE);
  for (const v of k.detail.roof.eaves) {
    if (v.inner) continue;
    const [i, , p, q] = v.q, dx = q[0] - i[0], dz = q[2] - i[2], l = Math.hypot(dx, dz) || 1, ox = (dx / l) * 0.06, oz = (dz / l) * 0.06;
    const d = v.rake ? 0.2 : 0.26, A: P3 = [q[0] + ox, q[1] + 0.03, q[2] + oz], B: P3 = [p[0] + ox, p[1] + 0.03, p[2] + oz];
    const C: P3 = [B[0], B[1] - d, B[2]], D: P3 = [A[0], A[1] - d, A[2]];
    m.faceTo([A, B, C, D], ox, 0, oz);
    if (k.lod) continue;
    m.faceTo([q, p, B, A], 0, 1, 0);
    m.faceTo([D, C, [v.q[1][0], C[1], v.q[1][2]], [i[0], D[1], i[2]]], 0, -1, 0);
  }
}

function spout(k: MassSite, e: Edge | undefined, s: number) {
  if (!e) return;
  const top = k.mass.y1, g = ground(k, e, s, 0.1);
  k.m.paint(EDGE).ebox(e, s - 0.07, s + 0.07, g + 0.25, top - 0.2, 0.03, 0.15, 3);
  k.m.beam(at(e, s, g + 0.28, 0.09), at(e, s, g + 0.08, 0.45), 0.13);
}

function pad(k: MassSite, e: Edge, s0: number, s1: number, o1: number) {
  const n = Math.max(1, Math.round((s1 - s0) / 3)), P = (i: number, o: number): P3 => { const s = s0 + ((s1 - s0) * i) / n; return at(e, s, ground(k, e, s, o) + 0.05, o); };
  k.m.paint(SLAB);
  for (let i = 0; i < n; i++) k.m.faceTo([P(i, 0), P(i + 1, 0), P(i + 1, o1), P(i, o1)], 0, 1, 0);
}

function door(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, a = d.s - d.w / 2, b = d.s + d.w / 2, g = d.ground + d.rise, h = g + d.h, big = d.leaf === 'overhead';
  const w = big ? 0.2 : 0.12;
  m.paint(FRAME);
  if (k.lod) { flat(k, e, a - w, b + w, g, h + w, 0.06); return; }
  m.relief(e, a - w, a, g - 0.3, h + w, 0.2); m.relief(e, b, b + w, g - 0.3, h + w, 0.2); m.relief(e, a, b, h, h + w, 0.2);
  if (big) {
    m.paint({ s: SURF.plain, c: shade(d.color, 0.8) });
    for (let y = g + 0.6; y < h - 0.2; y += 0.6) flat(k, e, a, b, y, y + 0.04, 0.11);
    pad(k, e, a - 0.4, b + 0.4, 2.4);
  } else {
    m.paint(GALV).ebox(e, b - 0.2, b - 0.12, g + 0.95, g + 1.05, 0.1, 0.17);
    pad(k, e, a - 0.5, b + 0.5, 1.6);
  }
}

export default {
  id: 'osm:way/821820303',
  keepCorrections: true,
  arrange(_city, model) {
    model.b = { ...model.b, yearBuilt: 2022 };
  },
  draw(k) {
    const part = k.mass.part;
    for (const x of UNITS[part] ?? []) unit(k, x);
    if (k.lod === 2) return;
    coping(k);
    for (const d of k.doors) door(k, d);
    if (k.lod) return;
    const N = side(k, 0, -1), S = side(k, 0, 1);
    if (part === 0) {
      vent(k, -167.4, 1621.9, 0.6);
      spout(k, N, 1.0); spout(k, N, 20.6); spout(k, S, 0.6); spout(k, S, 20.6);
      if (S) pad(k, S, 14, 21.2, 3.2);
    } else if (part === 1) {
      for (const [x, z, h] of VENTS) vent(k, x, z, h);
      spout(k, N, 0.6); spout(k, N, 12.8); spout(k, S, 0.6); spout(k, S, 17.3);
      if (S) pad(k, S, 0, 5.5, 3.5);
    } else spout(k, side(k, -1, 0), 5.3);
  },
} satisfies Site;
