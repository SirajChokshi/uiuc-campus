import { at, shade, SURF, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import type { Door, Model } from '../model.ts';
import type { Edge } from '../poly.ts';


export function closedAwning(m: MeshBuf, e: Edge, s0: number, s1: number, top: number, lip: number, foot: number, d: number, cloth: Surf, under: Surf = { c: shade(cloth.c, 0.7), s: SURF.plain }) {
  const P = (s: number, y: number, o: number) => at(e, s, y, o);
  const slope = [P(s0, top, 0), P(s1, top, 0), P(s1, lip, d), P(s0, lip, d)];
  const front = (o: number) => [P(s0, foot, o), P(s1, foot, o), P(s1, lip, o), P(s0, lip, o)];
  const cheek = (s: number): P3[] => [P(s, top, 0), P(s, lip, d), P(s, foot, d), P(s, foot, 0)];
  m.paint(cloth);
  m.faceTo(slope, e.nx, 1, e.nz);
  m.wall(e, s0, s1, foot, lip, 0, 0, d);
  m.faceTo(cheek(s0), -e.tx, 0, -e.tz);
  m.faceTo(cheek(s1), e.tx, 0, e.tz);
  m.paint(under);
  const t = 0.01;
  m.faceTo(slope.map(([x, y, z]): P3 => [x, y - t, z]), -e.nx, -1, -e.nz);
  m.faceTo(front(d - t), -e.nx, 0, -e.nz);
  m.faceTo(cheek(s0 + t), e.tx, 0, e.tz);
  m.faceTo(cheek(s1 - t), -e.tx, 0, -e.tz);
  m.paint(cloth);
}

export function hoodDepth(o: Door, width: number, depth: number) {
  return o.w <= 1.6 && width <= 3.2 ? Math.min(depth, Math.max(1.2, width * 0.6)) : depth;
}

export function mountHood(m: MeshBuf, e: Edge, o: Door, y: number, jamb: number, depth: number, surf: Surf) {
  const head = o.ground + o.rise + o.h;
  if (y - head < jamb + 0.02 || y - head > 0.8) return;
  m.paint(surf).relief(e, o.s - o.w / 2 - jamb, o.s + o.w / 2 + jamb, head + jamb, y, depth - 0.02);
}

export function mountStoop(m: MeshBuf, model: Model, e: Edge, a: number, b: number, y: number, d: number, surf: Surf) {
  if (d !== 1) return;
  const o = model.doors?.find((k) => k.kind === 'stoop' && !k.shade && Math.abs(k.s - (a + b) / 2) < 1e-6 && Math.abs(k.w + 1 - (b - a)) < 1e-6
    && Math.abs(k.wall.e.tx - e.tx) < 1e-6 && Math.abs(k.wall.e.tz - e.tz) < 1e-6 && Math.abs((e.a[0] - k.wall.e.a[0]) * e.nx + (e.a[1] - k.wall.e.a[1]) * e.nz - (k.seat ?? 0)) < 1e-3
    && y - (k.ground + k.rise + k.h) > 0.2 && y - (k.ground + k.rise + k.h) < 0.5);
  if (o) mountHood(m, e, o, y - 0.1, 0.12, 0.18, surf);
}
