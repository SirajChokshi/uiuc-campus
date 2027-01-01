
import type { Entrance, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { GroundCut, GroundCuts } from '../../world/api.ts';
import type { InteriorsEntrance } from '../api.ts';
import { inPoly, inRect } from '../geom.ts';
import { openRoom } from '../hero-open.ts';
import { byHeight } from '../hero-stacked.ts';
import type { HeroExit, HeroLevel, HeroSpec } from '../hero-spec.ts';

export const CUT_SITE = 'grounds:cut:';
const PROBE = [1, 0.5, 1.5, 2];
const RISE = 1, NEAR = 4;
const ASIDE = 2.5, BEHIND = 1.5, AHEAD = 4, FACING = 0.7;

export interface Sunk {
  before(at: XZ, yaw: number): number | undefined;
  on(at: XZ): boolean;
}

const ours = (c: GroundCut) => typeof c.site === 'string' && c.site.startsWith(CUT_SITE);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const round = (v: number) => Math.round(v * 100) / 100;

const known = new WeakMap<object, Map<string, Sunk>>();
export function sunkOf(cuts: GroundCuts | undefined, id: string): Sunk | undefined {
  if (!cuts?.list) return undefined;
  let m = known.get(cuts);
  if (!m) {
    known.set(cuts, (m = new Map()));
    for (const c of cuts.list) if (ours(c) && !m.has(c.site.slice(CUT_SITE.length))) m.set(c.site.slice(CUT_SITE.length), floors(cuts));
  }
  return m.size ? m.get(id) : undefined;
}

function floors(cuts: GroundCuts): Sunk {
  const at = (x: number, z: number) => { const h = cuts.at(x, z); return h && ours(h.cut) ? h.y : undefined; };
  return {
    on: ([x, z]) => at(x, z) !== undefined,
    before([x, z], yaw) {
      if (!fin(yaw)) return undefined;
      const [fx, fz] = yawForward(yaw);
      for (const d of PROBE) { const y = at(x + fx * d, z + fz * d); if (y !== undefined) return y; }
      return undefined;
    },
  };
}

const seated = new WeakMap<Entrance, InteriorsEntrance>();
export function seatDoors(cuts: GroundCuts | undefined, id: string, list: Entrance[]): Entrance[] {
  const S = sunkOf(cuts, id);
  if (!S) return list;
  let changed = false;
  const out = list.map((e) => {
    if (fin((e as InteriorsEntrance).doorY)) return e;
    let d = seated.get(e);
    if (!d) {
      const y = S.before(e.at, e.yaw);
      if (y === undefined) return e;
      seated.set(e, (d = { ...e, doorY: round(y) }));
    }
    changed = true;
    return d;
  });
  return changed ? out : list;
}

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const fits = (x: HeroExit, y: number) => Math.abs(y - x.at.y) <= RISE;

export function stranded(x: HeroExit, S: Sunk): boolean {
  const y = S.before(x.at.at, x.at.yaw);
  if (y === undefined || !fits(x, y)) return false;
  const d = x.door as InteriorsEntrance | undefined;
  if (!d || !x.matched || x.serves || gap(d.at, x.at.at) > NEAR || (fin(d.doorY) && !fits(x, d.doorY))) return true;
  const [fx, fz] = yawForward(x.at.yaw), [ex, ez] = yawForward(d.yaw), dx = d.at[0] - x.at.at[0], dz = d.at[1] - x.at.at[1];
  const along = dx * fx + dz * fz, aside = Math.abs(dx * fz - dz * fx);
  return !(along >= -BEHIND && along <= AHEAD && aside <= ASIDE && ex * fx + ez * fz >= FACING);
}

export function settleDoors(spec: HeroSpec, S: Sunk, doors: readonly InteriorsEntrance[]): HeroLevel[] {
  const levels = new Set<HeroLevel>();
  for (const x of spec.exits) {
    const d = x.door as InteriorsEntrance | undefined;
    if (!d || !x.matched || x.serves || gap(d.at, x.at.at) > NEAR) continue;
    const y = S.before(d.at, d.yaw) ?? S.before(x.at.at, x.at.yaw);
    if (y === undefined || !fits(x, fin(d.doorY) ? d.doorY : y)) continue;
    if (!fin(d.doorY)) d.doorY = round(y);
    if (!fin(d.level)) d.level = x.at.level;
    const l = spec.levels.find((q) => q.level === x.at.level);
    if (!l) continue;
    levels.add(l);
    if (l.sealed) {
      const [ix, iz] = x.inside.at;
      const all = l.rooms.filter((q) => inRect(q.box, ix, iz) && inPoly(q.room.polygon, ix, iz)), r = all.length ? byHeight(all, x.inside.y) : null;
      if (r) openRoom(l, r);
    }
  }
  for (const d of doors) {
    if (fin(d.level) || !fin(d.doorY) || S.before(d.at, d.yaw) === undefined) continue;
    const x = spec.exits.filter((q) => fits(q, d.doorY!) && gap(q.at.at, d.at) < 15).sort((m, n) => gap(m.at.at, d.at) - gap(n.at.at, d.at))[0];
    if (x) d.level = x.at.level;
  }
  return [...levels];
}
