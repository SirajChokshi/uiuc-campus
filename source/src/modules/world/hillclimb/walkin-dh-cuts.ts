import { groundsOf } from '../../../core/building-grounds.ts';
import type { XZ } from '../../../core/data.ts';
import { sampleTerrain, yawFromDir } from '../../../core/geo.ts';
import { openBefore, unfitCuts, type CutDoor, type LaidCuts } from '../../../core/hillclimb/walkin-dh-cuts.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Declared } from '../cuts/declare.ts';
import type { Terrain } from '../terrain.ts';

export function withSiteCuts(cuts: Declared[] | undefined, dug: readonly LaidCuts[] | undefined, t: Terrain): Declared[] | undefined {
  if (!dug?.length) return cuts;
  const out = [...(cuts ?? [])];
  for (const s of dug) {
    const bad = unfitCuts(s.cuts, (x, z) => t.at(x, z));
    for (const [id, why] of bad) console.warn(`[world] ${id}: ${why}`);
    const ok = s.cuts.filter((c) => !bad.has(c.id));
    if (ok.length) out.push({ id: s.id, cuts: ok });
  }
  return out;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const spot = (v: unknown): v is number[] => Array.isArray(v) && (v.length === 2 || v.length === 3) && v.every(num);
const opened = new WeakSet<LaidCuts>();

export function exitsOf(s: Obj): CutDoor[] {
  const o = s.origin;
  if (!spot(o) || o.length !== 3 || s.doors === 'inner') return [];
  const at = (p: number[]): XZ => [o[0] + p[0], o[2] + p[p.length - 1]];
  const lift = num(s.lift) ? s.lift : (Array.isArray(s.skywells) ? s.skywells.length : s.skywells) ? 0 : undefined;
  const levels = list(s.levels);
  return list(s.exits).flatMap((x): CutDoor[] => {
    if (!spot(x.at)) return [];
    const p = at(x.at), i = obj(x.inside).at, q = spot(i) ? at(i) : undefined;
    const yaw = num(x.yaw) ? x.yaw : q && Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.1 ? yawFromDir(p[0] - q[0], p[1] - q[1]) : undefined;
    if (yaw === undefined) return [];
    const y = x.at.length === 3 ? x.at[1] : num(x.y) ? x.y : levels.find((l) => l.level === (num(x.level) ? x.level : 0))?.y;
    return [{ at: p, yaw, width: num(x.width) ? x.width : 1.6, ...(lift !== undefined && num(y) && { y: o[1] + lift + y }) }];
  });
}

export function openForExits(ctx: Pick<Ctx, 'data' | 'assets' | 'config'>) {
  const dug = groundsOf(ctx.data)?.cuts;
  if (!dug?.length || ctx.config.params?.get('skip')?.split(',').includes('interiors')) return;
  const by = new Map(dug.filter((s) => !opened.has(s)).map((s) => [s.building, s]));
  if (!by.size) return;
  for (const s of by.values()) opened.add(s);
  const grade = (x: number, z: number) => sampleTerrain(ctx.data.terrain, x, z);
  for (const e of ctx.assets.find?.('interiors') ?? []) {
    const s = obj(e.extra?.interior);
    const id = typeof s.buildingId === 'string' && s.buildingId ? s.buildingId : typeof s.interiorId === 'string' ? ctx.data.buildings.find((b) => b.interiorId === s.interiorId)?.id : undefined;
    const site = id === undefined ? undefined : by.get(id);
    if (!site) continue;
    const doors = exitsOf(s);
    for (const c of site.cuts) openBefore(c, doors, grade);
  }
}
