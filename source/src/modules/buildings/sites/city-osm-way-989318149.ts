
import { SURF, at, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type XZ } from './_api.ts';

const S = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const STEEL = S(0x5d625f), FRAME = S(0x3c403e), GALV = S(0x9a9d9b), DARK = S(0x26282a), WHITE = S(0xe8e6df), RED = S(0xb3261e), YELLOW = S(0xd9a91c);
const CONC = S(0xa09b92, SURF.concrete), LAMP = S(0xffe6c0, SURF.lamp);

const flat = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);

function louvre(k: MassSite, e: Edge, s: number, y: number, w: number, h: number) {
  const m = k.m, a = s - w / 2, b = s + w / 2;
  flat(m.paint(S(0x4a4c4a, SURF.louver)), e, a, b, y, y + h, 0.04);
  if (k.lod) return;
  m.paint(FRAME);
  m.relief(e, a - 0.07, b + 0.07, y + h, y + h + 0.07, 0.1); m.relief(e, a - 0.07, b + 0.07, y - 0.07, y, 0.12);
  m.relief(e, a - 0.07, a, y, y + h, 0.1); m.relief(e, b, b + 0.07, y, y + h, 0.1);
  m.paint(GALV);
  for (let t = y + 0.1; t < y + h - 0.05; t += 0.12) m.faceTo([at(e, a, t, 0.09), at(e, b, t, 0.09), at(e, b, t + 0.07, 0.04), at(e, a, t + 0.07, 0.04)], e.nx, 0.7, e.nz);
}

function placard(m: MeshBuf, e: Edge, s: number, y: number, o: number, w = 0.5) {
  const h = w * 0.7, a = s - w / 2, b = s + w / 2;
  flat(m.paint(WHITE), e, a, b, y, y + h, o);
  flat(m.paint(RED), e, a + 0.02, b - 0.02, y + h * 0.66, y + h - 0.02, o + 0.005);
  flat(m.paint(WHITE), e, a + w * 0.25, b - w * 0.25, y + h * 0.78, y + h * 0.86, o + 0.01);
  const t = a + w * 0.24;
  m.paint(YELLOW).faceTo([at(e, t - w * 0.14, y + h * 0.14, o + 0.006), at(e, t + w * 0.14, y + h * 0.14, o + 0.006), at(e, t, y + h * 0.56, o + 0.006)], e.nx, 0, e.nz);
  m.paint(DARK);
  for (let i = 0; i < 3; i++) flat(m, e, a + w * 0.46, b - w * 0.1, y + h * (0.16 + i * 0.15), y + h * (0.23 + i * 0.15), o + 0.006);
}

function apron(k: MassSite) {
  const m = k.m.paint(CONC), lift = k.lod ? 0.12 : 0.07;
  const G = (x: number, z: number, up = lift): P3 => [x, k.groundY(x, z) + up, z];
  const pad = (x0: number, z0: number, x1: number, z1: number, sides: string) => {
    const nx = k.lod ? 1 : Math.ceil((x1 - x0) / 2), nz = k.lod ? 1 : Math.ceil((z1 - z0) / 2);
    const X = (i: number) => x0 + ((x1 - x0) * i) / nx, Z = (j: number) => z0 + ((z1 - z0) * j) / nz;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) m.faceTo([G(X(i), Z(j)), G(X(i + 1), Z(j)), G(X(i + 1), Z(j + 1)), G(X(i), Z(j + 1))], 0, 1, 0);
    if (k.lod) return;
    const rim = (p: P3, q: P3, dx: number, dz: number) => m.faceTo([p, q, [q[0], q[1] - 0.4, q[2]], [p[0], p[1] - 0.4, p[2]]], dx, 0, dz);
    for (let i = 0; i < nx; i++) { if (sides.includes('n')) rim(G(X(i), z0), G(X(i + 1), z0), 0, -1); if (sides.includes('s')) rim(G(X(i), z1), G(X(i + 1), z1), 0, 1); }
    for (let j = 0; j < nz; j++) { if (sides.includes('w')) rim(G(x0, Z(j)), G(x0, Z(j + 1)), -1, 0); if (sides.includes('e')) rim(G(x1, Z(j)), G(x1, Z(j + 1)), 1, 0); }
  };
  pad(453.3, 1614.6, 456.9, 1619.6, 'ns');
  pad(456.9, 1609.6, 461.5, 1619.6, 'wes');
}

function disconnect(k: MassSite, f: Edge, s: number, B: number) {
  const m = k.m.paint(GALV);
  m.relief(f, s - 0.35, s + 0.35, B + 0.9, B + 1.9, 0.25);
  for (const o of [-0.18, 0, 0.18]) {
    if (k.lod) flat(m, f, s + o - 0.04, s + o + 0.04, B - 0.3, B + 0.9, 0.1);
    else { const p = at(f, s + o, 0, 0.1); m.cyl(p[0], B - 0.5, p[2], 0.045, 0.045, 1.4, 6, false); }
  }
  if (k.lod) return;
  const p = at(f, s, 0, 0.08);
  m.cyl(p[0], B + 1.9, p[2], 0.04, 0.04, 1.6, 6, false);
  m.relief(f, s - 0.15, s + 0.15, B + 3.5, B + 3.8, 0.14);
  m.paint(RED).ebox(f, s + 0.35, s + 0.42, B + 1.3, B + 1.6, 0.1, 0.2);
  placard(m, f, s, B + 1.35, 0.255, 0.36);
}

const bollards = (e: Edge, s: number, w: number): XZ[] => [-1, 1].map((d) => { const p = at(e, s + d * (w / 2 + 0.75), 0, 0.7); return [p[0], p[2]]; });

function draw(k: MassSite) {
  const m = k.m, B = k.model.base, d = k.doors[0];
  if (!d) return;
  const e = d.wall.e, y = d.ground + d.rise, a = d.s - d.w / 2, b = d.s + d.w / 2, top = y + d.h;
  if (k.lod === 2) { flat(m.paint(STEEL), e, a, b, y, top, 0.12); return; }
  apron(k);
  m.paint(FRAME);
  if (k.lod) flat(m, e, d.s - 0.04, d.s + 0.04, y, top, 0.16);
  else {
    m.relief(e, a - 0.16, a, y, top + 0.16, 0.22); m.relief(e, b, b + 0.16, y, top + 0.16, 0.22); m.relief(e, a, b, top, top + 0.16, 0.22);
    m.paint(CONC).relief(e, a - 0.4, b + 0.4, top + 0.16, top + 0.46, 0.05);
    flat(m.paint(STEEL), e, a, b, y, top, 0.12);
    m.paint(DARK).relief(e, d.s - 0.025, d.s + 0.025, y, top, 0.15);
    for (const dir of [-1, 1]) {
      const c = d.s + dir * d.w / 4, hinge = d.s + dir * (d.w / 2 - 0.04);
      m.paint(GALV);
      flat(m, e, c - d.w / 4 + 0.06, c + d.w / 4 - 0.06, y + 0.03, y + 0.3, 0.125);
      for (const t of [0.35, 1.35, 2.35]) m.relief(e, hinge - 0.03, hinge + 0.03, y + t - 0.08, y + t + 0.08, 0.17);
      const pull = d.s + dir * 0.14;
      m.ebox(e, pull - 0.02, pull + 0.02, y + 0.95, y + 1.3, 0.17, 0.21);
      m.relief(e, pull - 0.015, pull + 0.015, y + 1.0, y + 1.03, 0.17); m.relief(e, pull - 0.015, pull + 0.015, y + 1.22, y + 1.25, 0.17);
      placard(m, e, c, y + 1.6, 0.13);
    }
    m.paint(DARK).relief(e, a - 0.5, a - 0.38, y + 1.15, y + 1.33, 0.05);
  }
  m.paint(DARK).relief(e, d.s - 0.22, d.s + 0.22, top + 0.6, top + 0.9, 0.25);
  flat(m.paint(LAMP), e, d.s - 0.18, d.s + 0.18, top + 0.62, top + 0.8, 0.26);
  m.paint(YELLOW);
  for (const [x, z] of bollards(e, d.s, d.w)) m.cyl(x, k.groundY(x, z) - 0.2, z, 0.09, 0.09, 1.25, k.lod ? 5 : 8);

  for (const w of k.detail.walls) {
    const f = w.e;
    if (w === d.wall) {
      if (!k.lod) placard(m, f, d.s + 2.2, B + 1.6, 0.03, 0.6);
    } else if (f.nz < -0.7) {
      louvre(k, f, 6.4, B + 2.9, 1.8, 1.0); louvre(k, f, 14.4, B + 2.9, 1.8, 1.0);
      disconnect(k, f, 9.6, B); disconnect(k, f, 11.6, B);
      m.paint(GALV).relief(f, 9.2, 12.0, B + 2.2, B + 2.45, 0.2);
      if (!k.lod) {
        m.paint(GALV);
        for (const t of [2.24, 2.36]) m.relief(f, 12.0, 16.2, B + t, B + t + 0.07, 0.1);
        m.relief(f, 16.13, 16.2, B - 0.3, B + 2.36, 0.1);
        placard(m, f, 6.4, B + 1.5, 0.03, 0.7);
      }
    } else if (Math.abs(f.nx) > 0.7) louvre(k, f, f.len / 2, B + 3.0, 1.6, 0.9);
    else {
      louvre(k, f, f.len * 0.65, B + 3.0, 1.6, 0.9);
      disconnect(k, f, 3.2, B);
    }
  }
}

export default {
  id: 'osm:way/989318149',
  draw(k) {
    const f = k.m.facade, c = k.m.cuts; k.m.facade = null; k.m.cuts = null;
    draw(k);
    k.m.facade = f; k.m.cuts = c;
  },
  collide(k) {
    const d = k.doors[0];
    if (d) for (const [x, z] of bollards(d.wall.e, d.s, d.w)) k.m.box(x, k.groundY(x, z) - 0.2, z, 0.18, 1.25, 0.18);
  },
} satisfies Site;
