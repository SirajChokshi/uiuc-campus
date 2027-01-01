import type * as THREE from 'three/webgpu';
import { awakeNow } from '../../../core/awake.ts';
import type { Ctx } from '../../../core/types.ts';
import { swapsOf } from '../homes-entry/swap.ts';
import type { HomePreload } from '../preload.ts';
import { HomeWatch, nearHomeStats, pushDecodes } from './near-homes.ts';

interface Level { level: number; max: number; obj?: THREE.Object3D | null; load?: unknown }
export interface NearHome {
  entry: { id: string; lods?: { level: number; path?: string }[] };
  lods: Level[];
  shown: THREE.Object3D | null;
  want: number;
  trip: unknown;
  ahead: HomePreload;
  plan: { held: boolean; arriving: boolean };
  detail: { dressed: boolean };
  beside?: { at: unknown; yield(): void };
  lod(i: number): Promise<void>;
  reveal(): void;
}

interface Watch { w: HomeWatch; seen: string; push?: () => void }
const watches = new WeakMap<object, Watch>();

export function watchNear(ctx: Ctx, e: NearHome, d: number) {
  if (!e.ahead.on || e.lods.length < 2) return;
  let s = watches.get(e);
  if (!s) watches.set(e, (s = { w: new HomeWatch(), seen: '' }));
  const l = e.lods[0], A = e.ahead;
  if ((l.obj !== undefined || !l.load) && s.push) { s.push(); s.push = undefined; }
  const swaps = swapsOf(ctx), on = e.shown ? e.lods.findIndex((k) => k.obj === e.shown) : -1;
  const riding = ctx.services?.player?.mode === 'drive' || ctx.services?.player?.mode === 'ride';
  const owed = d < l.max && !e.trip && !A.trips && !A.startLead && !e.beside?.at && (!riding || A.arriving || e.plan.arriving) && !e.plan.held;
  const short = owed && l.obj !== null && (on !== 0 || !l.obj || !l.obj.visible || !!swaps?.holds(l.obj));
  const seen = `${on}/${e.lods.map((k) => (k.obj ? 2 : k.load ? 1 : 0)).join('')}/${!!A.site.state.model}/${e.detail.dressed}`;
  const act = s.w.mend({ short, moved: seen !== s.seen }, awakeNow() / 1000);
  s.seen = seen;
  if (!act) return;
  nearHomeStats.last = l.obj ? 'not shown' : l.load ? 'loading' : 'not asked';
  e.beside?.yield();
  if (l.obj || A.site.state.model) A.hurry();
  if (!l.obj) {
    s.push ??= pushDecodes(e.entry.id, l.level, e.entry.lods?.find((k) => k.level === l.level)?.path);
    void e.lod(0);
    return;
  }
  e.want = 0;
  if (on === 0) {
    if (swaps?.holds(l.obj) && s.w.mends < 2) swaps.hurry(e.entry.id);
    else { swaps?.end(e.entry.id); l.obj.visible = true; }
  } else {
    e.reveal();
    swaps?.hurry(e.entry.id);
  }
}
