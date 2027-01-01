
import { SURF, at, edgeAB, pt2, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';

const STEEL: Surf = { s: SURF.metal, c: 0x5c4a42 };
const PAD: Surf = { s: SURF.concrete, c: 0x8f8b84 };
const TAN: Surf = { s: SURF.brick3, c: 0xa08270 };
const INFILL: Surf = { s: SURF.brick2, c: 0x86685e };
const ARCH: Surf = { s: SURF.brick2, c: 0x7a5c50 };
const SCAR: Surf = { s: SURF.brick2, c: 0x7c6658 };
const FLUE: Surf = { s: SURF.brick2, c: 0x86695c };
const CAP: Surf = { s: SURF.metal, c: 0x4a4440 };
const WALL = edgeAB([-1032.5, -903.7], [-1040.4, -878.9]);
const BRACES = [3.8, 7.9, 12.0, 16.0, 19.6];
const REACH = 3.8;

const flat = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);

function infill(m: MeshBuf, e: Edge, c: number, w: number, y0: number, y1: number, fine: boolean) {
  const hw = w / 2, rise = 0.16, n = fine ? 6 : 2;
  const arc = (i: number, up: number, o: number): P3 => {
    const t = i / n * 2 - 1;
    return at(e, c + t * hw, y1 + rise * (1 - t * t) + up, o);
  };
  m.paint(INFILL);
  flat(m, e, c - hw, c + hw, y0, y1, 0.02);
  m.faceTo([at(e, c - hw, y1, 0.02), at(e, c + hw, y1, 0.02), ...Array.from({ length: n - 1 }, (_, i) => arc(n - 1 - i, 0, 0.02))], e.nx, 0, e.nz);
  if (!fine) return;
  m.paint(ARCH);
  for (let i = 0; i < n; i++) m.faceTo([arc(i, 0, 0.04), arc(i + 1, 0, 0.04), arc(i + 1, 0.2, 0.04), arc(i, 0.2, 0.04)], e.nx, 0, e.nz);
}

function scars(k: MassSite) {
  const e = WALL, m = k.m, y0 = k.mass.y0, top = k.top, fine = k.lod === 0;
  m.paint(TAN).ebox(e, 0.35, 11.6, top - 0.05, top + 0.4, -0.3, 0, 1);
  m.paint(CAP).ebox(e, 0.35, 11.65, top + 0.4, top + 0.47, -0.34, 0.04, 1);
  if (k.lod === 2) return;
  m.paint(FLUE);
  m.relief(e, 7.0, 7.75, y0 + 4.4, top + 0.75, 0.1, !fine);
  if (fine) {
    flat(m, e, 2.75, 2.95, y0 + 4.4, top, 0.02);
    m.ebox(e, 7.0, 7.75, top + 0.4, top + 0.75, -0.3, 0, 1);
  }
  m.paint(SCAR);
  flat(m, e, 0.5, 20.9, y0 + 4.3, y0 + 4.55, 0.02);
  if (fine) for (let s = 0.9; s < 20.5; s += 0.8) flat(m, e, s, s + 0.12, y0 + 4.12, y0 + 4.3, 0.02);
  for (const c of [5.2, 9.4, 13.8, 20.4]) infill(m, e, c, 1.0, y0 + 5.3, y0 + 7.0, fine);
  for (const c of [1.6, 5.0, 6.3, 9.4, 10.7, 17.0]) infill(m, e, c, 0.9, y0 + 1.7, y0 + 3.5, fine);
  m.paint(TAN);
  m.faceTo([at(e, 21.0, y0 + 4.4, 0.02), at(e, 22.9, y0 + 4.4, 0.02), at(e, 21.0, y0 + 6.6, 0.02)], e.nx, 0, e.nz);
  m.paint({ s: SURF.brick, c: 0x8f6455 });
  m.faceTo([at(e, 23.6, y0 - 0.5, 0.02), at(e, 23.6, y0 + 2.6, 0.02), at(e, 22.4, y0 - 0.5, 0.02)].reverse(), e.nx, 0, e.nz);
  m.paint({ s: SURF.louver, c: 0x5d5652 });
  m.relief(e, 21.1, 21.75, y0 + 6.7, y0 + 7.35, 0.06, !fine);
  m.relief(e, 21.7, 22.3, y0 + 3.3, y0 + 3.95, 0.06, !fine);
  m.paint({ s: SURF.plain, c: 0xc9c7c0 }).relief(e, 22.3, 22.95, y0 + 6.3, y0 + 6.75, 0.4, !fine);
}

function braces(k: MassSite) {
  const e = WALL, m = k.m, y0 = k.mass.y0;
  for (const s of BRACES) {
    const [fx, fz] = pt2(e, s, REACH);
    const g = k.groundY(fx, fz), top = y0 + 6.7;
    m.paint(STEEL);
    if (k.col) {
      m.ebox(e, s - 0.12, s + 0.12, g - 0.3, g + 2.2, REACH - 1.6, REACH + 0.1);
      continue;
    }
    m.ebox(e, s - 0.11, s + 0.11, y0 - 0.6, top + 0.35, 0.06, 0.28, 1);
    m.beam(at(e, s, top - 0.7, 0.24), at(e, s, g, REACH), 0.2);
    if (k.lod === 2) continue;
    if (k.lod === 0) {
      for (const y of [top, y0 + 3.4, y0 + 1.0]) m.relief(e, s - 0.28, s + 0.28, y, y + 0.3, 0.07);
    }
    m.paint(PAD).ebox(e, s - 0.4, s + 0.4, g - 0.4, g + 0.15, REACH - 0.5, REACH + 0.4, 1);
  }
}

export default {
  id: 'osm:way/614968610', keepCorrections: true,
  draw(k) { if (k.index === 0) { scars(k); braces(k); } },
  collide(k) { if (k.index === 0) braces(k); },
} satisfies Site;
