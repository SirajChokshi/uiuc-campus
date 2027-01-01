
import { SURF, at, pt2, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const TIMBER: Surf = { s: SURF.plain, c: 0xb59a74 };
const FASCIA: Surf = { s: SURF.plain, c: 0xa88a64 };
const SOFFIT: Surf = { s: SURF.plain, c: 0x8a8276 };
const TRIM: Surf = { s: SURF.plain, c: 0xc2c1bb };
const SLAB: Surf = { s: SURF.concrete, c: 0xbdb8ae };
const VOID: Surf = { s: SURF.plain, c: 0x0c0c0b };
const YELLOW: Surf = { s: SURF.plain, c: 0xd9b12a };
const GALV: Surf = { s: SURF.metal, c: 0xb4b7b8 };

const S0 = 8.29, S1 = 15.89, DEEP = 4.0, POSTS = [S0 + 3.8, S1 - 0.12], OUT = DEEP - 0.15;

const north = (k: MassSite) => k.detail.walls.find((w) => w.e.nz < -0.9)?.e;
const flat = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.wall(e, s0, s1, y0, y1, s0, y0, o);
const level = (k: MassSite, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up = 1) =>
  k.m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const across = (k: MassSite, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, dir: number) =>
  k.m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * dir, 0, e.tz * dir);
const ground = (k: MassSite, e: Edge, s: number, o: number) => { const [x, z] = pt2(e, s, o); return k.groundY(x, z); };

const roofY = (k: MassSite, o: number) => k.mass.y0 + 4.7 - 0.15 * o;

function posts(k: MassSite, e: Edge) {
  const top = roofY(k, OUT) - 0.4;
  for (const s of POSTS) k.m.paint(TIMBER).ebox(e, s - 0.08, s + 0.08, ground(k, e, s, OUT) - 0.3, top, OUT - 0.08, OUT + 0.08, 3);
}

function porch(k: MassSite, e: Edge) {
  const m = k.m, far = DEEP + 0.2, end = S1 + 0.2, y = (o: number) => roofY(k, o);
  const slab = (a: number, b: number, o0: number, o1: number, dy: number): P3[] => [at(e, a, y(o0) + dy, o0), at(e, b, y(o0) + dy, o0), at(e, b, y(o1) + dy, o1), at(e, a, y(o1) + dy, o1)];
  const a = k.lod === 2 ? S0 : S0 - 0.05;
  m.paint(k.detail.style.roof).faceTo(slab(a, end, 0, far, 0.01), e.nx * 0.15, 1, e.nz * 0.15);
  m.paint(SOFFIT).faceTo(slab(a, end, 0, far, -0.14), 0, -1, 0);
  posts(k, e);
  m.paint(FASCIA);
  if (k.lod === 2) { flat(k, e, 0, S1, y(DEEP) - 0.5, y(DEEP), DEEP + 0.03); return; }
  m.ebox(e, -0.1, S1, y(DEEP) - 0.5, y(DEEP) - 0.1, DEEP - 0.25, DEEP + 0.22);
  m.paint(TRIM).ebox(e, -0.2, end, y(far) - 0.16, y(far) + 0.02, far - 0.06, far + 0.1);
  m.faceTo([at(e, end, y(0) + 0.02, 0), at(e, end, y(far) + 0.02, far), at(e, end, y(far) - 0.2, far), at(e, end, y(0) - 0.2, 0)], e.tx, 0, e.tz);
  const beam = (s: number, d: number) => m.faceTo([at(e, s, y(0) - 0.1, 0), at(e, s, y(DEEP) - 0.1, DEEP), at(e, s, y(DEEP) - 0.46, DEEP), at(e, s, y(0) - 0.46, 0)], e.tx * d, 0, e.tz * d);
  m.paint(FASCIA); beam(S1, 1); beam(S1 - 0.2, -1);
  m.faceTo(slab(S1 - 0.2, S1, 0, DEEP, -0.46), 0, -1, 0);

  const g = (k.doors.find((d) => d.main)?.ground ?? ground(k, e, 12, 2)) + 0.05;
  m.paint(SLAB);
  level(k, e, S0, S1 + 0.1, g, 0, DEEP + 0.1);
  if (k.lod) return;
  flat(k, e, S0, S1 + 0.1, g - 0.6, g, DEEP + 0.1);
  across(k, e, S1 + 0.1, g - 0.6, g, 0, DEEP + 0.1, 1);

  m.paint({ s: SURF.plain, c: shade(TIMBER.c, 0.8) });
  for (let s = S0 + 0.6; s < S1 - 0.4; s += 0.8) m.beam(at(e, s, y(0) - 0.22, 0), at(e, s, y(DEEP - 0.2) - 0.22, DEEP - 0.2), 0.1);
  m.paint(GALV);
  for (const s of POSTS) m.ebox(e, s - 0.1, s + 0.1, g, g + 0.14, OUT - 0.1, OUT + 0.1, 1);
  m.paint(VOID); flat(k, e, S1 - 1.05, S1 - 0.75, k.mass.y0 + 3.3, k.mass.y0 + 3.6, 0.03);
  m.paint({ s: SURF.lamp, c: 0xfff0d8 }); level(k, e, 11.9, 12.3, y(2) - 0.3, 1.9, 2.1, -1);
}

function apron(k: MassSite, e: Edge, s0: number, s1: number, o0: number, o1: number) {
  const n = 4, P = (i: number, o: number): P3 => { const s = s0 + ((s1 - s0) * i) / n; return at(e, s, ground(k, e, s, o) + 0.04, o); };
  k.m.paint(SLAB);
  for (let i = 0; i < n; i++) k.m.faceTo([P(i, o0), P(i + 1, o0), P(i + 1, o1), P(i, o1)], 0, 1, 0);
}

function bay(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, a = d.s - d.w / 2, b = d.s + d.w / 2, g = d.ground + d.rise, h = g + d.h;
  m.paint(VOID); flat(k, e, a, b, g - 0.2, h, 0.12);
  m.paint(TRIM);
  if (k.lod) { flat(k, e, a - 0.16, b + 0.16, h, h + 0.2, 0.17); return; }
  m.relief(e, a - 0.18, a, g - 0.3, h + 0.22, 0.26); m.relief(e, b, b + 0.18, g - 0.3, h + 0.22, 0.26); m.relief(e, a, b, h, h + 0.22, 0.26);
  m.paint({ s: SURF.plain, c: 0x8d8e8b }); flat(k, e, a, b, h - 0.16, h, 0.14);
  m.paint({ s: SURF.plain, c: 0x24231f }); flat(k, e, a, b, g - 0.2, g + 0.4, 0.13);
  apron(k, e, a - 0.8, b + 0.8, 0.1, 3.5);
  for (const s of [a - 0.55, b + 0.55]) {
    const [x, z] = pt2(e, s, 0.5), f = k.groundY(x, z);
    m.paint(YELLOW).cyl(x, f - 0.2, z, 0.1, 0.1, 1.35, 10);
  }
  m.paint({ s: SURF.plain, c: 0x3b3d3f }).relief(e, d.s - 0.2, d.s + 0.2, h + 0.45, h + 0.7, 0.22);
  m.paint({ s: SURF.lamp, c: 0xfff0d8 }); flat(k, e, d.s - 0.15, d.s + 0.15, h + 0.48, h + 0.6, 0.23);
}

function spout(k: MassSite, e: Edge, s: number, top: number) {
  const g = ground(k, e, s, 0.1);
  k.m.paint(TRIM).ebox(e, s - 0.06, s + 0.06, g + 0.25, top - 0.3, 0.04, 0.14, 3);
  k.m.beam(at(e, s, top - 0.32, 0.09), at(e, s, top - 0.1, 0.3), 0.11);
  k.m.beam(at(e, s, g + 0.28, 0.09), at(e, s, g + 0.1, 0.4), 0.11);
}

function roof(k: MassSite) {
  const m = k.m, R = k.detail.roof;
  m.paint(TRIM);
  for (const v of R.eaves) {
    if (v.rake || v.inner) continue;
    const [i, , p, q] = v.q, dx = q[0] - i[0], dz = q[2] - i[2], l = Math.hypot(dx, dz) || 1, ox = (dx / l) * 0.1, oz = (dz / l) * 0.1;
    const A: P3 = [q[0] + ox, q[1], q[2] + oz], B: P3 = [p[0] + ox, p[1], p[2] + oz];
    m.faceTo([A, B, [B[0], B[1] - 0.2, B[2]], [A[0], A[1] - 0.2, A[2]]], ox, 0, oz);
    m.faceTo([[A[0], A[1] - 0.2, A[2]], [B[0], B[1] - 0.2, B[2]], [p[0], p[1] - 0.2, p[2]], [q[0], q[1] - 0.2, q[2]]], 0, -1, 0);
  }
  for (const [x, z, r, h] of [[-91.6, 1695.6, 0.13, 0.8], [-92.6, 1696.9, 0.08, 0.6], [-93.0, 1704.8, 0.2, 0.45]]) {
    const y = R.heightAt(x, z);
    m.paint(GALV).cyl(x, y - 0.2, z, r, r, h + 0.2, 8, false);
    m.cyl(x, y + h + 0.08, z, r * 1.7, 0.02, r * 1.1, 8, false);
    m.cyl(x, y + h, z, r * 0.6, r * 0.6, 0.1, 6, false);
  }
}

export default {
  id: 'overture:-85_1699',
  keepCorrections: true,
  draw(k) {
    const e = north(k);
    if (!e) return;
    if (k.mass.part === 1) { if (!k.lod) spout(k, e, 0.25, k.mass.y1); return; }
    porch(k, e);
    if (k.lod === 2) return;
    for (const d of k.doors) if (d.leaf === 'overhead') bay(k, d);
    if (k.lod) return;
    roof(k);
    spout(k, e, e.len - 0.3, k.mass.y1);
    const south = k.detail.walls.find((w) => w.e.nz > 0.9)?.e;
    if (south) for (const s of [0.3, south.len - 0.3]) spout(k, south, s, k.mass.y1);
  },
  collide(k) {
    const e = north(k);
    if (k.mass.part === 0 && e) posts(k, e);
  },
} satisfies Site;
