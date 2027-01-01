import { aheadOf as offered, type Preparer } from '../core/prepare-ahead.ts';
import { bounded } from '../core/preload-pace.ts';
import { covered, prepareCovered } from '../core/warmup.ts';
import type { Any } from './api.ts';



export * from '../core/prepare-ahead.ts';

export interface HomeSide { estates: Any[]; busy: boolean; shaders?: { update(dt: number): void } | null; follow(p: Any, dt: number, now?: boolean): void }

export const homeHooks: {
  ahead?: () => Preparer | null;
  pass?: () => Any;
  arrive?: () => Promise<void> | undefined;
  leave?: () => Promise<void> | undefined;
  side?: HomeSide;
  trips?: boolean;
  share?: boolean;
  stats?: Record<string, number>;
} = {};

export const aheadOf = (r: Any): Preparer | null => offered(r) ?? homeHooks.ahead?.() ?? null;
export const sharesHome = (r: Any) => homeHooks.share === true || !!offered(r);

const adopted = new WeakSet<object>();
export function adoptTwin(R: Any, Twin: Any) {
  if (!homeHooks.pass) return;
  if (R.suns?.length && R.suns[0].parent !== R.ctx.scene) R.suns = undefined;
  if (R.twin || adopted.has(R) || R.ctx.config.capture) return;
  adopted.add(R);
  const t = Twin.of(R.ctx.renderer, homeHooks.pass());
  if (!t) return;
  R.twin = t;
  if (homeHooks.stats) homeHooks.stats.twin = 1;
  if (R.source) R.side = t.target(R.source.width, R.source.width);
  if (R.target) { R.target.dispose(); R.target = t.target(64, 64); R.flat.value = R.target.texture; }
}

export async function paidHome(draw = true) {
  const paid = covered() ? homeHooks.arrive?.() : undefined;
  if (paid) {
    await paid;
    if (draw && covered()) await bounded(prepareCovered(), 4000);
  }
  if (covered()) await homeHooks.leave?.();
}

export const knowSide = (G: HomeSide) => { homeHooks.side = G; };

export function veiled(e: Any, o: Any) {
  if (!homeHooks.trips || !o || !e.hifi || !homeHooks.side?.busy || !covered()) return o;
  const full = e.lods[0];
  if (full.obj !== undefined || !full.load || e.want !== 0) return o;
  if (e.shown && homeHooks.stats) homeHooks.stats.veiled = (homeHooks.stats.veiled ?? 0) + 1;
  return null;
}

export function leftBehind(e: Any, x: number, z: number, swaps: { end(id: string): void } | null) {
  if (!homeHooks.trips || homeHooks.side?.busy || e.trip || e.ahead?.trips || x === undefined || z === undefined) return;
  const full = e.lods[0];
  if (!full.obj || e.shown !== full.obj || e.lods.length < 2) return;
  const p = e.ctx.services.player?.position;
  if (!p || Math.hypot(p.x - x, p.z - z) > 30) return;
  if (e.pick(e.away(x, z)) === 0) return;
  try {
    e.hold = -1;
    if (e.here) homeHooks.side?.follow(p, 0, true);
    else e.stream(x, z);
    swaps?.end(e.entry.id);
    if (homeHooks.stats) homeHooks.stats.dropped = (homeHooks.stats.dropped ?? 0) + 1;
  } catch (err) { console.warn('[inbind] could not drop the detail of a home left behind', err); }
}
