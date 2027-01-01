import type { AssetEntry } from '../../../core/assets.ts';
import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { inPoly, inRect } from '../geom.ts';
import type { HeroSpec } from '../hero-spec.ts';

export interface Goal { at: XZ; building?: string; level?: number }
interface Place { spec: HeroSpec }
interface Way<K> { key: K; x: number; z: number }

const NEAR = 10;
const RECENT = 8;

const isXZ = (a: unknown): a is XZ => Array.isArray(a) && Number.isFinite(a[0]) && Number.isFinite(a[1]);

export function goalsOf(ctx: Pick<Ctx, 'services' | 'state'>): Goal[] {
  const out: Goal[] = [], A = ctx.services?.activities, o = A?.objective, g = A?.indoorGuide?.place;
  const inside = g?.spot?.at ?? g?.near;
  if (isXZ(inside)) out.push({ at: inside, building: o?.buildingId, level: g!.level });
  if (o && isXZ(o.target) && !o.course?.length) out.push({ at: o.target, building: o.buildingId, level: o.level });
  const w = ctx.state?.waypoint;
  if (isXZ(w)) out.push({ at: w });
  return out;
}

export function goalAmong<K extends Place>(goal: Goal, ways: readonly Way<K>[]): K | null {
  const [x, z] = goal.at;
  let best: K | null = null, bd = Infinity;
  const seen = new Set<K>();
  for (const w of ways) {
    const s = w.key.spec, d = Math.hypot(w.x - x, w.z - z);
    if (d > 150) continue;
    let r = d < NEAR ? d : Infinity;
    if (!seen.has(w.key)) {
      seen.add(w.key);
      for (const l of s.levels) {
        if (goal.level !== undefined && l.level !== goal.level) continue;
        if (inRect(l.box, x, z) && l.rooms.some((q) => inRect(q.box, x, z) && inPoly(q.room.polygon, x, z))) { r = -100; break; }
      }
    }
    if (goal.building && s.b.id === goal.building) r = Math.min(r, d - 50);
    if (r < bd) { bd = r; best = w.key; }
  }
  return best;
}

export class Visits<K extends Place> {
  private recent: K[] = [];
  private raw: unknown = null;
  private ever = new Map<string, number>();

  note(k: K) { this.recent = [k, ...this.recent.filter((q) => q !== k)].slice(0, RECENT); }

  weight(k: K, flags?: Record<string, unknown>) {
    const i = this.recent.indexOf(k);
    if (i >= 0) return 1 - i / (RECENT * 2);
    const raw = flags?.['hud.visitedIds'];
    if (raw !== this.raw) {
      this.raw = raw; this.ever.clear();
      const ids = typeof raw === 'string' ? raw.split(',').slice(-20) : [];
      ids.forEach((id, j) => this.ever.set(id, 0.2 + (0.3 * (j + 1)) / ids.length));
    }
    return this.ever.get(k.spec.b.id) ?? 0;
  }
}

const DROPS_IN = /^(bar|pub|tavern|nightclub|fast[ _-]?(food|casual)?|quick[ _-]service|late[ _-]night|coffee|grocery|supermarket)$/;

export function fameOf(spec: Pick<HeroSpec, 'people'>, e: Pick<AssetEntry, 'extra' | 'tags'>): number {
  const crowd = Math.min(1, (spec.people?.length ?? 0) / 25);
  const trade = (e.tags ?? []).some((t) => DROPS_IN.test(String(t).toLowerCase()));
  return Math.min(1, 0.4 * crowd + (e.extra?.priority === true ? 0.45 : 0) + (trade ? 0.15 : 0));
}
