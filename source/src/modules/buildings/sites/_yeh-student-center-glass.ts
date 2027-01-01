import { paint } from '../fixes/foellinger-kit.ts';
import { at, MODE, ROOM, type City, type Edge, type MeshBuf, type P3, type Surf, type Win } from './_api.ts';


const CELL_W = 24, CELL_H = 28, ROW = 4, U0 = 0.3, U1 = 0.84, V0 = 0.22, V1 = 0.7, CAPPED = 2048;

export interface Hall { id: number }

export function hall(city: City, like: Win, base: number, glass: number): Hall {
  return { id: city.addStyle({ ...like, mode: MODE.curtain, floorH: CELL_H, w: CELL_W, h: CELL_H, sill: 0, recess: 0, cols: 1, rows: 1, trimBits: CAPPED, frame: 0x2a2c2e, frameW: 0, seed: 0, lit: 2, room: ROOM.hall, band: 0, glass, group: 1, lift: -1, base, uneven: 0, barred: true, deep: undefined, splay: undefined, slab: undefined, mulled: undefined, sashes: undefined }) };
}

export function pane(b: MeshBuf, g: Hall, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, u0: number, u1: number, v0: number, v1: number, y1b = y1) {
  b.paint(paint(0x2a2c2e), g.id, CELL_W);
  const U = (u: number) => (U0 + (U1 - U0) * u) * CELL_W, V = (v: number) => (ROW + V0 + (V1 - V0) * v) * CELL_H;
  const p = (s: number, y: number, u: number, v: number) => { const q = at(e, s, y, o); return b.v(q[0], q[1], q[2], e.nx, 0, e.nz, U(u), V(v)); };
  b.q(p(s0, y0, u0, v0), p(s1, y0, u1, v0), p(s1, y1b, u1, v1 + ((y1b - y1) / (y1 - y0)) * (v1 - v0)), p(s0, y1, u0, v1));
  b.style = b.bay = 0;
}

export function glazingBar(b: MeshBuf, surf: Surf, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, flat = false) {
  b.paint(surf).wall(e, s0, s1, y0, y1, s0, y0, o1);
  if (flat) return;
  const v = b.nv, P = (s: number, y: number, o: number): P3 => at(e, s, y, o);
  if (s1 - s0 > y1 - y0) {
    b.faceTo([P(s0, y0, o0), P(s1, y0, o0), P(s1, y0, o1), P(s0, y0, o1)], 0, -1, 0);
    b.faceTo([P(s0, y1, o0), P(s1, y1, o0), P(s1, y1, o1), P(s0, y1, o1)], 0, 1, 0);
  } else for (const [s, d] of [[s0, -1], [s1, 1]]) b.faceTo([P(s, y0, o0), P(s, y0, o1), P(s, y1, o1), P(s, y1, o0)], e.tx * d, 0, e.tz * d);
  for (let i = v * 10; i < b.nv * 10; i += 10) { b.f[i + 3] = e.nx; b.f[i + 4] = 0; b.f[i + 5] = e.nz; }
}
