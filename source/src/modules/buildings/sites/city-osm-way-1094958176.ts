
import { SURF, at, pt2, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const TRIM: Surf = { s: SURF.plain, c: 0x5c554d };
const SEAM: Surf = { s: SURF.plain, c: 0x8a8882 };
const SEAL: Surf = { s: SURF.plain, c: 0x2a2a2a };
const LAMP: Surf = { s: SURF.lamp, c: 0xfff0d0 };
const APRON: Surf = { s: SURF.concrete, c: 0xa8a49b };
const JOINT: Surf = { s: SURF.plain, c: 0x86837c };

function lamp(k: MassSite, e: Edge, s: number, y: number) {
  if (k.lod) return;
  k.m.paint(SEAL).ebox(e, s - 0.2, s + 0.2, y, y + 0.28, 0, 0.22);
  k.m.paint(LAMP).ebox(e, s - 0.16, s + 0.16, y - 0.06, y + 0.16, 0.04, 0.25, 2);
}

function bays(k: MassSite) {
  const m = k.m;
  for (const o of k.doors) {
    const e = o.wall.e, a = o.s - o.w / 2, b = o.s + o.w / 2, y = o.ground + o.rise, head = y + o.h;
    const big = o.kind === 'garage', t = big ? 0.2 : 0.14, d = big ? 0.24 : 0.22;
    m.paint(TRIM);
    if (k.lod) {
      if (big || k.lod === 1) {
        m.wall(e, a - t, a + 0.04, y, head + t, 0, 0, 0.2); m.wall(e, b - 0.04, b + t, y, head + t, 0, 0, 0.2);
        m.wall(e, a, b, head - 0.04, head + t, 0, 0, 0.2);
      }
      continue;
    }
    m.relief(e, a - t, a + 0.02, y - 0.2, head, d);
    m.relief(e, b - 0.02, b + t, y - 0.2, head, d);
    m.relief(e, a - t, b + t, head - 0.02, head + t + 0.04, d + 0.02);
    lamp(k, e, o.s, Math.min(head + t + 0.3, k.top - 0.55));
    if (!big || k.lod) continue;
    m.paint(SEAM);
    for (let i = 1; i < 7; i++) { const h = y + (o.h * i) / 7; m.wall(e, a, b, h - 0.025, h + 0.025, 0, 0, 0.115); }
    m.paint(SEAL).wall(e, a, b, y - 0.1, y + 0.1, 0, 0, 0.12);
  }
}

function shell(k: MassSite) {
  const m = k.m, g = k.mass.y0, top = k.top;
  for (const w of k.detail.walls) {
    const e = w.e;
    m.paint(TRIM);
    if (k.lod === 2) continue;
    m.relief(e, -0.04, 0.2, g - 0.3, top, 0.06, k.lod > 0);
    m.relief(e, e.len - 0.2, e.len + 0.04, g - 0.3, top, 0.06, k.lod > 0);
    if (Math.abs(e.nx) > 0.9) {
      m.ebox(e, -0.3, e.len + 0.3, top - 0.26, top - 0.06, 0.28, 0.46);
      if (k.lod) continue;
      for (const s of [0.6, e.len - 0.6]) {
        m.relief(e, s - 0.06, s + 0.06, g + 0.15, top - 0.5, 0.14);
        m.beam(at(e, s, top - 0.5, 0.08), at(e, s, top - 0.2, 0.36), 0.11);
      }
    } else {
      const rise = k.detail.roof.top - top, c = e.len / 2;
      for (const [s, h] of [[-0.3, top - 0.12], [e.len + 0.3, top - 0.12]]) m.beam(at(e, s, h, 0.33), at(e, c, top + rise - 0.06, 0.33), 0.14);
      if (e.nz < 0) lamp(k, e, c, top - 1.2);
    }
  }
}

function pave(k: MassSite, x0: number, x1: number, z0: number, z1: number) {
  if (k.lod === 2) return;
  const m = k.m, step = k.lod ? 10 : 4.5, nx = Math.ceil((x1 - x0) / step), nz = Math.ceil((z1 - z0) / step);
  const X = (i: number) => x0 + ((x1 - x0) * i) / nx, Z = (j: number) => z0 + ((z1 - z0) * j) / nz;
  const P = (x: number, z: number, d = 0.07): P3 => [x, k.groundY(x, z) + d, z];
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const a = X(i), b = X(i + 1), c = Z(j), d = Z(j + 1);
    m.paint(APRON).faceTo([P(a, c), P(b, c), P(b, d), P(a, d)], 0, 1, 0);
    if (k.lod) continue;
    m.paint(JOINT);
    if (i) m.faceTo([P(a, c, 0.08), P(a + 0.05, c, 0.08), P(a + 0.05, d, 0.08), P(a, d, 0.08)], 0, 1, 0);
    if (j) m.faceTo([P(a, c, 0.08), P(b, c, 0.08), P(b, c + 0.05, 0.08), P(a, c + 0.05, 0.08)], 0, 1, 0);
  }
}

function apron(k: MassSite) {
  const w = k.detail.walls.find((q) => q.e.nx < -0.9);
  if (!w || k.lod === 2) return;
  const e = w.e, n = k.lod ? 2 : 6;
  const P = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.07, z]; };
  k.m.paint(APRON);
  for (let i = 0; i < n; i++) {
    const a = -4 + ((e.len + 4) * i) / n, b = -4 + ((e.len + 4) * (i + 1)) / n;
    k.m.faceTo([P(a, -0.2), P(b, -0.2), P(b, 1.6), P(a, 1.6)], 0, 1, 0);
  }
    pave(k, -1501.2, -1480.5, 2369.0, 2380.8);
}

export default {
  id: 'osm:way/1094958176',
  keepCorrections: true,
  draw(k) {
    bays(k);
    shell(k);
    apron(k);
  },
} satisfies Site;
