
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import { clearBandTower } from '../../band-tower-clear.ts';
import type { Model } from '../../model.ts';
import type { Barrier } from '../../props.ts';
import { planOf } from '../../realism/trails-plan.ts';
import { chunkId, clamp, push } from '../../util.ts';

export type FenceFit = [id: string, x0: number, z0: number, runs: number[][]];
export type MastFit = [x0: number, z0: number, x: number, y: number, z: number];
export type RackFit = [id: string, x: number, z: number, shape: number, bikes: number[], mopeds?: number[]];

export interface Refit { fences: FenceFit[]; masts: MastFit[]; racks: RackFit[] }
export type Refitted = Pick<Refit, 'fences' | 'masts'>;
export interface RefitBaked { refit?: Refit[]; refitOf?: Record<string, number> }

export const refitFor = (b: RefitBaked | undefined, quality: string): Refit | undefined => b?.refit?.[b.refitOf?.[quality] ?? 0];

const SAME = 0.3;
const same = (x: number, z: number, x0: number, z0: number) => Math.abs(x - x0) < SAME && Math.abs(z - z0) < SAME;

function rehome<T>(by: Map<number, T[]>, o: T, was: number, now: number) {
  if (was === now) return;
  const l = by.get(was), k = l ? l.indexOf(o) : -1;
  if (l && k >= 0) l.splice(k, 1);
  push(by, now, o);
}
const lineOf = (v: number[]): XZ[] => { const p: XZ[] = []; for (let i = 0; i + 1 < v.length; i += 2) p.push([v[i], v[i + 1]]); return p; };

export function refit(M: Model, r: Refitted | undefined) {
  if (!r || M.input.refit || (!r.fences.length && !r.masts.length)) return 0;
  M.input.refit = { fences: r.fences, masts: r.masts };
  return replayRefit(M, M.input.refit);
}

export function refitWays(ctx: Ctx, M: Model, b: object | undefined) {
  const r = refitFor(b as RefitBaked | undefined, ctx.config.quality);
  if (!r) return;
  refit(M, r);
  racksFor.set(M, r.racks);
}
export const racksFor = new WeakMap<Model, RackFit[]>();

export function replayRefit(M: Model, r: Refitted) {
  const F = M.F, looks = planOf(M)?.fences, count = F.barriers.length;
  let n = 0;
  for (const [id, x0, z0, runs] of r.fences) {
    let b: Barrier | undefined;
    for (let i = 0; i < count && !b; i++) { const q = F.barriers[i]; if (q.id === id && same(q.pts[0][0], q.pts[0][1], x0, z0)) b = q; }
    if (!b) continue;
    n++;
    if (!runs.length) { b.off = true; continue; }
    const was = chunkId(b.pts[0][0], b.pts[0][1]);
    b.pts = lineOf(runs[0]);
    rehome(F.barByChunk, b, was, chunkId(b.pts[0][0], b.pts[0][1]));
    for (const run of runs.slice(1)) {
      const more: Barrier = { ...b, pts: lineOf(run) }, look = looks?.get(b);
      F.barriers.push(more);
      push(F.barByChunk, chunkId(more.pts[0][0], more.pts[0][1]), more);
      if (look) looks!.set(more, look);
    }
  }
  for (const [x0, z0, x, y, z] of r.masts) {
    const p = F.poles.find((q) => !q.more && same(q.x, q.z, x0, z0));
    if (!p) continue;
    n++;
    const out = (z - p.z) * Math.sin(p.yaw) - (x - p.x) * Math.cos(p.yaw);
    if (Math.abs(out) > 0.01 && p.arm) { p.heads = p.heads.map((h) => clamp(h + out, 1.5, 16)); p.arm = Math.max(...p.heads) + 0.6; }
    rehome(F.poleByChunk, p, chunkId(p.x, p.z), chunkId(x, z));
    p.x = x; p.y = y; p.z = z;
  }
  clearBandTower(M);
  return n;
}
