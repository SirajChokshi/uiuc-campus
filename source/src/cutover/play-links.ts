
import * as THREE from 'three/webgpu';
import type { Building, Business, TerrainGrid, XZ } from '../core/data.ts';
import type { Geo } from '../core/geo.ts';
import type { Ctx } from '../core/types.ts';
import type * as W from '../modules/buildings/windows.ts';
import type { Edge, GNode } from '../modules/world/graph.ts';
import type { Breakables, Walkways } from '../modules/world/api.ts';
import type { Adopted, Adoption } from '../modules/world/nport1/adopted.ts';
import type { Give } from '../modules/world/breakable.ts';
import type { Hull } from '../modules/world/topple.ts';

export type { Adopted, Adoption, Give };

export const links: {
  expectArrival?: (find: () => { at: readonly [number, number]; yaw?: number }) => void;
  arriving?: <T>(go: () => Promise<T>, most?: number) => Promise<T>;
  pushPace?: (ctx: Ctx) => number;
  adopt?: (set: Breakables, a: Adoption) => Adopted | null;
  facades?: { surroundings: typeof W.surroundings; readingFacade(S: ReturnType<typeof W.surroundings>, t: TerrainGrid): ReturnType<typeof W.readingFacade> };
  leadsElsewhere?: (t: Pick<Business, 'id'>, at: XZ | undefined) => boolean;
} = {};

export function expectArrival(find: () => { at: readonly [number, number]; yaw?: number }) { links.expectArrival?.(find); }
export function arriving<T>(go: () => Promise<T>, most?: number): Promise<T> { return links.arriving ? links.arriving(go, most) : go(); }
export const pushPace = (ctx: Ctx) => links.pushPace?.(ctx) ?? 1;
export const adopt = (set: Breakables | undefined, a: Adoption): Adopted | null => (set && links.adopt?.(set, a)) || null;

export function surroundings(b: Building, geo: Geo, businesses: Business[], fronts: Parameters<typeof W.surroundings>[3] = []): ReturnType<typeof W.surroundings> | null {
  return links.facades ? links.facades.surroundings(b, geo, businesses, fronts) : null;
}
export function* readingFacade(S: ReturnType<typeof W.surroundings> | null, terrain: TerrainGrid): ReturnType<typeof W.readingFacade> {
  return S && links.facades ? yield* links.facades.readingFacade(S, terrain) : undefined;
}

export const breakingSpeed = (q: Give) => q.speed ?? 2 + q.mass / 80;

export function postHull(box: THREE.Box3, trim = 0.5): Hull | undefined {
  if (box.isEmpty()) return undefined;
  const lo = Math.max(0, box.min.y), s = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  return { x: c.x, y: (lo + box.max.y) / 2, z: c.z, w: Math.min(s.x * trim, 1), h: Math.max(0.3, box.max.y - lo), d: Math.min(s.z * trim, 1) };
}

interface Pose { x: number; z: number; yaw: number }
export interface RackPlaces { held: Map<string, { fit?: { 4: number[]; 5?: number[] }; found: (number[] | undefined)[] }>; find?: (h: any, moped: boolean) => number[] }

export function besideRack(w: Walkways | undefined, st: Pose & { id: string }, n: number, moped: boolean, ok: (p: Pose) => boolean): Pose[] | undefined {
  const R = (w as (Walkways & { racks?: RackPlaces }) | undefined)?.racks, h = R?.held.get(st.id);
  if (!R || !h) return undefined;
  const l: number[] | undefined = h.fit ? (moped ? h.fit[5] ?? [] : h.fit[4]) : (h.found[+moped] ??= R.find!(h, moped));
  if (!l) return undefined;
  const out: Pose[] = [], c = Math.cos(st.yaw), s = Math.sin(st.yaw);
  for (let i = 0; i + 2 < l.length && out.length < n; i += 3) {
    const u = l[i], v = l[i + 1], p = { x: st.x + u * c + v * s, z: st.z - u * s + v * c, yaw: st.yaw + l[i + 2] };
    if (ok(p)) out.push(p);
  }
  return out;
}

export function outDir(e: Edge, n: GNode, over = 6): XZ {
  const d = Math.min(over, e.line.len), p = e.line.pt(e.a === n ? d : e.line.len - d);
  const l = Math.hypot(p[0] - n.x, p[1] - n.z);
  if (l < 1e-6) { const [, , dx, dz] = e.line.at(0); return e.a === n ? [dx, dz] : [-dx, -dz]; }
  return [(p[0] - n.x) / l, (p[1] - n.z) / l];
}

export class Heap {
  k: number[] = []; v: number[] = [];
  get size() { return this.k.length; }
  push(key: number, val: number) {
    let i = this.k.length; this.k.push(key); this.v.push(val);
    while (i > 0) { const p = (i - 1) >> 1; if (this.k[p] <= key) break; this.k[i] = this.k[p]; this.v[i] = this.v[p]; i = p; }
    this.k[i] = key; this.v[i] = val;
  }
  pop() {
    const top = this.v[0], key = this.k.pop()!, val = this.v.pop()!, n = this.k.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1; if (c >= n) break;
        if (c + 1 < n && this.k[c + 1] < this.k[c]) c++;
        if (this.k[c] >= key) break;
        this.k[i] = this.k[c]; this.v[i] = this.v[c]; i = c;
      }
      this.k[i] = key; this.v[i] = val;
    }
    return top;
  }
}
