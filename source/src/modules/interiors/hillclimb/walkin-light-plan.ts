import type { Polygon } from '../../../core/data.ts';
import type { V3 } from '../../../core/physics.ts';
import { polyArea } from '../geom.ts';
import type { HeroLevel, HeroSpec } from '../hero-spec.ts';

export function seesFrom(s: Pick<HeroSpec, 'levels' | 'stairs'>, l: HeroLevel, shut = l.sealed) {
  const i = s.levels.indexOf(l);
  return (q: HeroLevel) => q === l || (l.sees ? l.sees.includes(q.level) : Math.abs(s.levels.indexOf(q) - i) <= 1 && (q.sealed === l.sealed || (!q.sealed && !shut) || s.stairs.some((k) => (k.at.level === q.level && k.to.level === l.level) || (k.at.level === l.level && k.to.level === q.level))));
}

export function roomsSeen(s: Pick<HeroSpec, 'levels' | 'stairs'>, l: HeroLevel): { rooms: Polygon[]; r0: number; r1: number } {
  const sees = seesFrom(s, l), rooms: Polygon[] = [];
  let r0 = Infinity, r1 = -Infinity;
  for (const q of s.levels) {
    if (!sees(q)) continue;
    const own = q.rooms.map((r) => r.room.polygon).filter((p) => p?.[0]?.length > 2), o = q.floor.outline;
    const area = own.reduce((a, p) => a + polyArea(p), 0);
    rooms.push(...own);
    if (o && o[0]?.length > 2 && (!own.length || polyArea(o) < area * 1.5)) rooms.push(o);
    r0 = Math.min(r0, q.low - 0.5, ...q.rooms.map((r) => Math.min(r.y, r.spot.y) - 0.5));
    r1 = Math.max(r1, q.y + Math.max(q.h, q.floor.height || 0) + 0.5, ...q.rooms.map((r) => r.y + r.h + 0.5));
  }
  return { rooms, r0, r1 };
}

interface Soup { v: Float32Array; i: Uint32Array; boxes: { c: V3; s: V3; yaw: number }[] }
const CELL = 2;

export class Slice {
  private cells = new Map<number, number[]>();
  private seg: number[] = [];
  private boxes: Soup['boxes'];

  constructor(S: Soup, y: number) {
    const { v, i } = S, out = [0, 0, 0, 0];
    for (let k = 0; k + 2 < i.length; k += 3) {
      const a = i[k] * 3, b = i[k + 1] * 3, c = i[k + 2] * 3;
      const A = v[a + 1] > y, B = v[b + 1] > y, C = v[c + 1] > y;
      if (A === B && B === C) continue;
      let n = 0;
      const edge = (p: number, q: number) => { const t = (y - v[p + 1]) / (v[q + 1] - v[p + 1]); out[n++] = v[p] + (v[q] - v[p]) * t; out[n++] = v[p + 2] + (v[q + 2] - v[p + 2]) * t; };
      if (A !== B) edge(a, b); if (B !== C) edge(b, c); if (C !== A) edge(c, a);
      const id = this.seg.length; this.seg.push(out[0], out[1], out[2], out[3]);
      this.each(out[0], out[1], out[2], out[3], (key) => { const l = this.cells.get(key); if (l) l.push(id); else this.cells.set(key, [id]); });
    }
    this.boxes = S.boxes.filter((b) => Math.abs(b.c.y - y) <= b.s.y / 2);
  }
  private each(ax: number, az: number, bx: number, bz: number, f: (key: number) => void) {
    for (let x = Math.floor(Math.min(ax, bx) / CELL); x <= Math.floor(Math.max(ax, bx) / CELL); x++)
      for (let z = Math.floor(Math.min(az, bz) / CELL); z <= Math.floor(Math.max(az, bz) / CELL); z++) f((x + 32768) * 65536 + z + 32768);
  }
  clear(ax: number, az: number, bx: number, bz: number) {
    const S = this.seg, side = (px: number, pz: number, qx: number, qz: number, x: number, z: number) => (qx - px) * (z - pz) - (qz - pz) * (x - px);
    let free = true;
    this.each(ax, az, bx, bz, (key) => {
      if (!free) return;
      for (const id of this.cells.get(key) ?? []) {
        const cx = S[id], cz = S[id + 1], dx = S[id + 2], dz = S[id + 3];
        if (side(ax, az, bx, bz, cx, cz) * side(ax, az, bx, bz, dx, dz) <= 0 && side(cx, cz, dx, dz, ax, az) * side(cx, cz, dx, dz, bx, bz) <= 0) { free = false; return; }
      }
    });
    if (!free) return false;
    for (const b of this.boxes) {
      const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
      for (let t = 0; t <= 4; t++) {
        const x = ax + ((bx - ax) * t) / 4 - b.c.x, z = az + ((bz - az) * t) / 4 - b.c.z;
        if (Math.abs(x * c - z * s) <= b.s.x / 2 && Math.abs(x * s + z * c) <= b.s.z / 2) return false;
      }
    }
    return true;
  }
}
