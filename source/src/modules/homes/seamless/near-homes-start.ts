
import type { AssetEntry } from '../../../core/assets.ts';
import { readAhead } from '../../../core/seamless/tripload.ts';
import { tripsOf } from '../../../core/seamless/tripload-net.ts';
import type { Ctx } from '../../../core/types.ts';
import { swapsOf } from '../homes-entry/swap.ts';
import { streetReady } from '../hifi-street.ts';
import { companions } from '../preload.ts';
import { warmLight } from '../preload-dress.ts';
import { nearHomeStats, pushDecodes } from './near-homes.ts';
import { tripLoad, type TripHome } from './tripload-home.ts';

export const START_LEAD = 500, START_KEEP = 20000, START_MOST = 60000;

interface StartHome extends TripHome {
  entry: AssetEntry;
  lods: { level: number; max: number; obj?: unknown; load?: unknown }[];
  ahead: { on: boolean; trips: number; land(): void; landing: boolean; starting: boolean; leadUntil: number; hurry(): void };
  away(x: number, z: number): number;
  lod(i: number): Promise<void>;
  stream(x: number, z: number): void;
  shown: unknown;
  detail: { wantsAt(x: number, z: number): boolean };
}

export const booting = () => !(globalThis as { game?: { ready?: boolean } }).game?.ready;

const hurryNear = (_ctx: Ctx, _e: AssetEntry, _level: number, load: () => Promise<unknown>, _begun: boolean) => load();

const waiting = new Set<object>();
const pathOf = (e: StartHome, i: number) => e.entry.lods?.find((l) => l.level === e.lods[i].level)?.path;
const later = (f: () => void, ms: number) => { const t = setTimeout(f, ms); (t as { unref?: () => void }).unref?.(); return t; };

export function startAhead(ctx: Ctx, homes: readonly object[]) {
  const f = ctx.chunks?.focus;
  if (!f || ctx.state?.interior || ctx.config?.capture || !booting()) return;
  let best: StartHome | null = null, d = Infinity;
  for (const h of homes as readonly StartHome[]) {
    if (!h.ahead.on || h.lods.length < 2 || h.lods[0].load) continue;
    const k = h.away(f.x, f.z);
    if (k < h.lods[0].max && k < d) { best = h; d = k; }
  }
  if (!best || best.detail.wantsAt(f.x, f.z)) return;
  const e = best;
  waiting.add(e);
  warmLight();
  if (ctx.services?.env?.uniforms) void streetReady();
  later(() => waiting.delete(e), START_KEEP);
  const lib = ctx.assets?.packed, net = lib && tripsOf(lib);
  if (!lib || !net) return;
  if (e.lods.length > 2) void hurryNear(ctx, e.entry, e.lods[1].level, () => e.lod(1), !!e.lods[1].load).catch(() => {});
  const path = pathOf(e, 0);
  if (!path || !readAhead(lib, path, companions(e.dressing?.spec))) return;
  const t = net.of(path);
  if (!t || t.claimed) return;
  t.claim();
  later(() => { if (!e.lods[0].load) t.end(); }, START_KEEP);
}

export function startNear(ctx: Ctx, home: object, x: number, z: number) {
  if (!waiting.delete(home)) return false;
  const e = home as StartHome, A = e.ahead;
  if (e.lods[0].load || A.trips || e.away(x, z) >= e.lods[0].max) return false;
  nearHomeStats.started++;
  A.starting = true;
  A.leadUntil = performance.now() + START_LEAD + 100;
  A.land();
  const done = () => { clearTimeout(most); A.landing = A.starting = false; A.leadUntil = -Infinity; };
  const most = later(done, START_MOST);
  const safe = (f: () => Promise<unknown>) => { try { return Promise.resolve(f()).catch(() => {}); } catch { return Promise.resolve(); } };
  const begun = e.lods.length > 2 ? safe(() => hurryNear(ctx, e.entry, e.lods[1].level, () => e.lod(1), !!e.lods[1].load)) : Promise.resolve();
  void safe(() => e.lod(e.lods.length - 1));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const lead = new Promise<void>((ok) => { timer = later(ok, START_LEAD); });
  void Promise.race([begun, lead]).then(() => {
    clearTimeout(timer);
    A.leadUntil = -Infinity;
    const calm = pushDecodes(e.entry.id, e.lods[0].level, pathOf(e, 0));
    const load = tripLoad(ctx, e, () => e.lod(0), booting);
    A.hurry();
    e.stream(x, z);
    return load.finally(() => {
      calm(); done();
      if (booting() && e.lods[0].obj && e.shown === e.lods[0].obj) swapsOf(ctx)?.end(e.entry.id);
    });
  }).catch(done);
  return true;
}
