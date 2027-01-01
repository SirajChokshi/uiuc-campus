import type { Bounds, XZ } from '../../../core/data.ts';
import type { Model } from '../model.ts';
import { bbox, dist, edgeDist, inRing, lerp } from '../util.ts';
import { CAGES, type CageSite, type Floor } from './trails-cages-known.ts';
import { DEPTH, type Sink, type Solid } from './trails-fields.ts';
import { F, K, S, W, blob, fill, shade, stroke, type Kit, type V3 } from './trails-mesh.ts';

const HEIGHT = 4.8, DOOR = { w: 1.3, h: 2.3 }, SPAN = 5.5, POLE = 0.07;
const NET = 0x1a1b1c, STEEL = 0x2c3033, CURB = 0xa9a59b;
const LOOK: Record<Floor, [surf: number, color: number, mow: number]> = {
  clay: [S.clay, 0x8a4a36, 0], turf: [S.turf, 0x3f6a36, 2.4], dark: [S.turf, 0x33282a, 0], blue: [S.turf, 0x3a5a86, 0],
};

interface Run { a: XZ; b: XZ }
export interface Cage {
  site: CageSite; ring: XZ[]; b: Bounds; at: XZ;
  spot(i: number, u: number, v: number): XZ;
  poles: XZ[]; bays: number;
  walls: Run[]; doors: Run[];
  solids: Solid[];
}

export function cagesOf(M: Model): Cage[] {
  return CAGES.flatMap((site) => {
    const { back, front, sides } = site, [w, e] = [sides[0], sides[sides.length - 1]];
    const ring: XZ[] = [[w[0], back], [e[0], back], [e[1], front], [w[1], front]];
    const at: XZ = [(w[0] + e[1]) / 2, (back + front) / 2];
    const host = M.input.buildings.find((q) => q?.id === site.building)?.polygon;
    if (!host || !(host[0]?.length >= 3) || edgeDist(host, w[0], at[1]) > 40) return [];
    const side = (k: number, v: number): XZ => [lerp(sides[k][0], sides[k][1], v), lerp(back, front, v)];
    const spot = (i: number, u: number, v: number): XZ => [lerp(side(i, v)[0], side(i + 1, v)[0], u), lerp(back, front, v)];
    const bays = Math.ceil((front - back) / SPAN), poles: XZ[] = [], walls: Run[] = [], doors: Run[] = [];
    sides.forEach((_, k) => {
      for (let j = 0; j <= bays; j++) poles.push(side(k, j / bays));
      for (let j = 0; j < bays; j++) walls.push({ a: side(k, j / bays), b: side(k, (j + 1) / bays) });
    });
    site.lanes.forEach((_, i) => {
      walls.push({ a: spot(i, 0, 0), b: spot(i, 1, 0) });
      const gap = spot(i, DOOR.w / dist(spot(i, 0, 1), spot(i, 1, 1)), 1);
      doors.push({ a: spot(i, 0, 1), b: gap });
      walls.push({ a: gap, b: spot(i, 1, 1) });
    });
    const y = (p: XZ) => M.ground(p[0], p[1], -1e9).y;
    const solids: Solid[] = [
      ...poles.map((p): Solid => ({ x: p[0], y: y(p), z: p[1], r: POLE, h: HEIGHT })),
      ...walls.map(({ a, b }): Solid => {
        const m: XZ = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        return { x: m[0], y: y(m), z: m[1], r: 0.05, h: HEIGHT, len: dist(a, b), yaw: Math.atan2(a[1] - b[1], b[0] - a[0]) };
      }),
    ];
    if (solids.some((s) => M.F.inBuilding(s.x, s.z, s.r) || M.g.near(s.x, s.z, 3).some((h) => h.d < h.e.hw))) return [];
    const over = (x: number, z: number) => inRing(ring, x, z) || edgeDist([ring], x, z) < 1;
    M.F.clear((it) => !!it.inferred && Math.abs(it.x - at[0]) < 20 && Math.abs(it.z - at[1]) < 20 && over(it.x, it.z));
    return [{ site, ring, b: bbox(ring), at, spot, poles, bays, walls, doors, solids }];
  });
}

export function buildCage(o: Sink, c: Cage) {
  if (o.solids) {
    o.solids.push(...c.solids);
    return;
  }
  if (o.at(c.at, 0, 0)) frame(o, c);
  if (o.mute) return;
  const g = o.g, len = c.site.front - c.site.back;
  o.worldUV();
  g.depth = DEPTH.base + 1; g.lift = 0.02;
  o.wear.lift = o.paint.lift = 0.028;
  c.site.lanes.forEach((lane, i) => {
    let v0 = 0;
    for (const [kind, v1] of lane.floor) {
      const [surf, color, mow] = LOOK[kind];
      g.buf.set(surf, color, 0, mow, 0, 0.25);
      g.poly([c.spot(i, 0, v0), c.spot(i, 1, v0), c.spot(i, 1, v1), c.spot(i, 0, v1)].map((p) => g.row(p)));
      if (kind === 'clay' && !o.lod) {
        o.wear.buf.set(S.clay, shade(color, 0.82));
        const wide = dist(c.spot(i, 0, v0), c.spot(i, 1, v0)), deep = (v1 - v0) * len;
        for (const t of [0.2, 0.8]) { const p = c.spot(i, 0.5, v0 + (v1 - v0) * t); blob(o.wear, (u, v) => [p[0] + u, p[1] + v], 0, 0, Math.min(1.4, wide * 0.3), Math.min(2, deep * 0.18), 0.45, 0.3, 12, 0.15); }
      }
      v0 = v1;
    }
    o.paint.buf.set(K.paint, 0xe8e6de);
    for (const u of lane.plates) for (const v of [2 / len, 1 - 3 / len]) {
      const p = c.spot(i, u, v), q = (x: number, z: number): XZ => [p[0] + x, p[1] + z];
      if (v < 0.5) { fill(o.paint, [q(-0.3, -0.08), q(0.3, -0.08), q(0.3, 0.08), q(-0.3, 0.08)], 0.95); continue; }
      fill(o.paint, [q(-0.22, -0.22), q(0.22, -0.22), q(0.22, 0), q(0, 0.22), q(-0.22, 0)], 0.95);
      if (lane.plates.length === 1 && !o.lod) for (const s of [-1, 1]) stroke(o.paint, [q(s * 0.4, -0.9), q(s * 1.4, -0.9), q(s * 1.4, 0.9), q(s * 0.4, 0.9)], 0.08, 0.85, true);
    }
  });
  o.paint.buf.set(K.paint, CURB);
  stroke(o.paint, c.ring, 0.35, 0.9, true);
  for (let i = 1; i < c.site.lanes.length; i++) stroke(o.paint, [c.spot(i, 0, 0), c.spot(i, 0, 1)], 0.5, 0.9);
}

function frame(o: Sink, c: Cage) {
  const k: Kit = o.kit, top = HEIGHT - 0.15;
  const up = (p: XZ, h: number): V3 => [p[0] - c.at[0], o.M.t.at(p[0], p[1]) - k.oy + h, p[1] - c.at[1]];
  const net = (a: XZ, b: XZ, lo: number) => k.panel(W.net, NET, 0.08, 0.0075, up(a, lo), up(b, lo), up(b, top), up(a, top), 1, 2, 2, 0.06);
  const cable = (a: XZ, b: XZ, h = top) => { if (k.near) { k.fin(F.paint, STEEL, 0.3); k.tube([up(a, h), up(b, h)], 0.02, 3, false); } };
  for (const p of c.poles) {
    const [x, y, z] = up(p, 0);
    if (k.near) { k.fin(F.concrete, 0x9c978c, 0.6); k.post(x, z, y - 0.2, y + 0.08, 0.2, 8); }
    k.fin(F.paint, STEEL, 0.4); k.post(x, z, y - 0.3, y + HEIGHT, POLE, 8);
    k.fin(F.vinyl, 0x1d2f52, 0.4); k.post(x, z, y + 0.1, y + 1.8, 0.11, 8);
  }
  for (const { a, b } of c.walls) {
    net(a, b, 0.08); cable(a, b);
    if (k.near) cable(a, b, 0.1);
  }
  for (const { a, b } of c.doors) {
    net(a, b, DOOR.h); cable(a, b);
    const [x, y, z] = up(b, 0);
    k.fin(F.paint, STEEL, 0.4); k.post(x, z, y - 0.2, y + top, 0.04, 6);
    if (k.near) cable(a, b, DOOR.h);
  }
  c.site.lanes.forEach((_, i) => {
    for (let j = 0; j < c.bays; j++) {
      const v0 = j / c.bays, v1 = (j + 1) / c.bays;
      k.sheet(W.net, NET, 0.08, 0.0075, 3, 3, (s, t) => up(c.spot(i, s, lerp(v0, v1, t)), top - 0.14 * Math.sin(s * Math.PI) * Math.sin(t * Math.PI)));
      if (j > 0) cable(c.spot(i, 0, v0), c.spot(i, 1, v0));
    }
  });
}
