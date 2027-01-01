
import { arrive } from '../../../core/indoor-progress.ts';
import { HOP } from '../../../core/indoors-hop.ts';
import { bounded } from '../../../core/preload-pace.ts';
import { settleWork } from '../../../core/progress.ts';
import { prioritizeDecodes } from '../../../core/slim/decodes.ts';
import { placing } from '../../../core/spawn-guard.ts';
import type { Ctx } from '../../../core/types.ts';
import { covered, prepareCovered } from '../../../core/warmup.ts';
import type { Place } from '../estate.ts';
import { prepareWhileLoading } from './tripnow-ahead.ts';
import { swapsOf } from '../homes-entry/swap.ts';
import { endCopies, holdCopies } from './trip-copies.ts';
import { headStart } from './tripload-home.ts';

export interface Destination {
  readonly entry: { id: string; lods?: { level: number; path?: string }[] };
  readonly model: unknown;
  prepare(): Promise<boolean>;
  put(to: Place): Promise<void>;
  at(to: Place): { at: [number, number]; y: number; yaw: number };
}

const fresh = new WeakMap<object, string>();
const sharpening = new WeakMap<object, Destination>();

export const DRAW_MS = 4000;

export async function shownHome(ctx: Ctx) {
  const e = sharpening.get(ctx);
  if (!e) return shown(ctx);
  sharpening.delete(ctx);
  await shown(ctx);
  await endCopies(e);
}
async function shown(ctx: Ctx) {
  const id = fresh.get(ctx);
  if (id === undefined) return;
  fresh.delete(ctx);
  swapsOf(ctx)?.end(id);
  if (covered()) await bounded(prepareCovered(), DRAW_MS);
}

type Wait = (x: number, z: number) => Promise<void>;

export function mayOverlap(ctx: Ctx, e: Destination, x: number, z: number) {
  const c = ctx.chunks, S = ctx.services, pl = S?.player;
  if (!covered() || ctx.config?.capture || e.model || !Array.isArray(c?.alongside) || !c.focus || c.opening || c.settling) return false;
  if (!pl || pl.vehicle || S.interiors?.inside) return false;
  return Math.hypot(x - c.focus.x, z - c.focus.z) > HOP;
}

export async function arriveHome(ctx: Ctx, e: Destination, t: { on(k: 'load', p: Promise<boolean>): Promise<boolean> }, spot: () => Place): Promise<boolean> {
  const was = sharpening.get(ctx);
  if (was) { sharpening.delete(ctx); void endCopies(was); }
  if (!covered() || e.model) return arriveAt(ctx, e, t, spot);
  const drop = holdCopies(e);
  let ok = false;
  try { ok = await arriveAt(ctx, e, t, spot); } finally { if (ok) sharpening.set(ctx, e); else drop(); }
  return ok;
}
async function arriveAt(ctx: Ctx, e: Destination, t: { on(k: 'load', p: Promise<boolean>): Promise<boolean> }, spot: () => Place): Promise<boolean> {
  const usual = async () => {
    if (!(await t.on('load', e.prepare()))) return false;
    await e.put(spot());
    return true;
  };
  if (!covered() || e.model) return usual();
  const to = spot(), { at: [x, z], y, yaw } = e.at(to);
  if (!mayOverlap(ctx, e, x, z)) return usual();

  const pl = ctx.services.player, list = ctx.chunks.alongside;
  const from = { x: pl.position.x, y: pl.position.y, z: pl.position.z, yaw: pl.yaw };
  const level = e.entry.lods?.find((l) => l.path)?.level ?? 0;
  const calm = prioritizeDecodes(e.entry.id, level);
  try {
    const load = t.on('load', e.prepare());
    const over = load.then(() => {}, () => {});
    let held = false;
    prepareWhileLoading(ctx, e, { at: [x, z], y });
    const wait: Wait = (u, v) => {
      if (held || Math.hypot(u - x, v - z) > 5) return Promise.resolve();
      held = true;
      const k = settleWork();
      if (k) k.weight = 0;
      return over;
    };
    list.push(wait);
    let landed = false;
    const lead = headStart(e), go = () => placing(ctx, 'indoor', x, z, () => pl.teleport(x, z, yaw, y));
    const moved = lead ? lead.then(go) : go();
    const done = () => { landed = true; };
    moved.then(done, done);
    let ok = false;
    try {
      ok = await load;
      if (ok) { if (lead) await lead; await (landed ? e.put(to) : arrive(ctx, () => moved)); fresh.set(ctx, e.entry.id); }
    } finally {
      const i = list.indexOf(wait);
      if (i >= 0) list.splice(i, 1);
      await moved.catch(() => {});
    }
    if (!ok) await pl.teleport(from.x, from.z, from.yaw, from.y);
    return ok;
  } finally { calm(); }
}
