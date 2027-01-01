import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Interaction } from '../../../core/interactions.ts';
import type { V3 } from '../../../core/physics.ts';
import type { HeroExit } from '../hero-spec.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const SERVED = 1.2;
const TAKEN = 1.5;

export function exitOffsets(interior: unknown, x: Pick<HeroExit, 'id'>): number[] { return offsetsOf(interior, x).filter((n) => Math.abs(n) >= SERVED); }

export function exitSpread(interior: unknown, x: Pick<HeroExit, 'id'>): number {
  const near = offsetsOf(interior, x).filter((n) => Math.abs(n) < SERVED).map(Math.abs);
  return near.length ? Math.max(...near) + 0.8 : 0;
}

export function exitWidth(interior: unknown, x: Pick<HeroExit, 'id' | 'width'>): number {
  if (!exitOffsets(interior, x).length) return x.width;
  const raw = obj(interior).exits as unknown[], rec = raw.map(obj).find((q, i) => ((typeof q.id === 'string' && q.id) || `exit${i}`) === x.id);
  const w = obj(rec?.portal).width;
  return fin(w) && w > 0 ? Math.min(w, x.width) : x.width;
}

function offsetsOf(interior: unknown, x: Pick<HeroExit, 'id'>): number[] {
  const raw = obj(interior).exits;
  if (!Array.isArray(raw)) return [];
  const rec = raw.map(obj).find((r, i) => ((typeof r.id === 'string' && r.id) || `exit${i}`) === x.id);
  const o = obj(rec?.portal).offsets;
  return Array.isArray(o) ? [...new Set(o.filter((n): n is number => fin(n) && Math.abs(n) < 20))] : [];
}

export function offerExit<T extends Interaction & { at: V3 }>(I: { add(i: T | (Omit<T, 'at'> & { at: () => V3 })): () => void }, interior: unknown, exits: readonly HeroExit[], x: HeroExit, item: T, further?: (shift: XZ) => Partial<Omit<T, 'at'>>): () => void {
  const off = I.add(item), more = exitOffsets(interior, x);
  if (!more.length) return off;
  const [fx, fz] = yawForward(x.at.yaw);
  if ((x.at.at[0] - x.inside.at[0]) * fx + (x.at.at[1] - x.inside.at[1]) * fz < 0.5) return off;
  const offs: (() => void)[] = [];
  for (const o of more) {
    const dx = fz * o, dz = -fx * o, door: XZ = [x.at.at[0] + dx, x.at.at[1] + dz];
    if (exits.some((q) => q !== x && Math.abs(q.at.y - x.at.y) < 2.5 && gap(q.at.at, door) < TAKEN)) continue;
    const at: V3 = { x: item.at.x + dx, y: item.at.y, z: item.at.z + dz };
    const back: V3 = { x: x.inside.at[0] + dx, y: x.inside.y, z: x.inside.at[1] + dz };
    offs.push(I.add({ ...item, at: () => at, reach: item.reach ? { ...item.reach, also: [back] } : item.reach, ...further?.([dx, dz]) }));
  }
  return () => { off(); for (const f of offs) f(); };
}
