import type { Ctx, GameModule } from '../core/types.ts';
import { REPLACED, cut, type Any, type Lane, type StandIn } from './api.ts';
import { confine, districtOf, guardBounds, landing } from './build-bounds.ts';
import { openEngine } from './engine.ts';
import { compose } from './compose.ts';
import { collide } from './collide.ts';
import { ground } from './ground.ts';
import { nav } from './nav.ts';
import { things } from './things.ts';
import { indoor } from './indoor.ts';
import { followEngine } from './strip-stream.ts';
import { settleWork } from '../core/progress.ts';
import { isHop } from '../core/indoors-hop.ts';
import { measured } from './ldqeboot-progress.ts';
import { needed, tripLimit, tripStats } from './ldq-trip.ts';
import { needShipped } from './ship-data.ts';
import { nightAhead } from './envlink.ts';

const found = import.meta.glob<Lane>('./*-lane.ts', { eager: true, import: 'lane' });
const lanes = Object.keys(found).sort().map((k) => found[k]).filter(Boolean);
const footing = new Set([found['./recess-lane.ts'], found['./mqlod-land-lane.ts']]);
const parts: Record<string, StandIn>[] = [ground, nav, things, indoor, ...lanes.flatMap((l) => (l.parts ? [l.parts] : []))];

let sized = '';
export function resizeEngine(c: { width: number; height: number }) {
  const k = `${c.width}x${c.height}`;
  if (!cut.engine || k === sized) return;
  sized = k;
  cut.engine.resize(c.width, c.height);
}

export async function cutover(ctx: Ctx, modules: GameModule[]): Promise<void> {
  cut.ctx = ctx;
  await needShipped();
  const keep = new Set([...(ctx.config.params.get('cutkeep') ?? '').split(','), ...lanes.flatMap((l) => l.modules ?? [])]);
  const district = (cut.district = districtOf(ctx.config.params));
  confine(district);
  const held = { returned: 0 }, guard = district ? guardBounds(ctx, held) : null;
  if (district) {
    cut.notes.bounds = held;
    const spawn = ctx.data.manifest.spawn, [sx, sz, yaw] = district.start ?? [-150, -312, 1.571];
    if (spawn && landing(spawn.at[0], spawn.at[1])) ctx.data.manifest.spawn = { ...spawn, at: [sx, sz], yaw };
  }
  const [ax, az] = (ctx.config.params.get('at') ?? (district?.start ?? [-150, -312]).join(',')).split(',').map(Number);
  const [x, z] = landing(ax, az) ?? [ax, az];
  const engine = openEngine(ctx, { x, z });
  engine.catch(() => {});
  followEngine(engine);
  await collide.open(ctx);
  for (const l of lanes) await l.open?.(ctx);
  for (let i = 0; i < modules.length; i++) {
    const { name, order, after } = modules[i];
    if (!REPLACED.includes(name) || keep.has(name)) continue;
    const mine = parts.map((p) => p[name]).filter(Boolean);
    modules[i] = {
      name, order, after,
      async init(c, w) { for (const p of mine) await p.init(c, w); },
      async start(c) { for (const p of mine) await p.start?.(c); },
      ...(mine.some((p) => p.update) && { update: (dt: number, c: Ctx) => { for (const p of mine) p.update?.(dt, c); } }),
      ...(mine.some((p) => p.lateUpdate) && { lateUpdate: (dt: number, c: Ctx) => { for (const p of mine) p.lateUpdate?.(dt, c); } }),
    };
  }
  cut.notes.trip = tripStats;
  needed(ctx.chunks.alongside, ctx.chunks.alongside.length);
  ctx.chunks.alongside.push(async (sx, sz) => {
    const e = cut.engine, trip = !!e && !!(globalThis as Any).game && !isHop(), limit = trip ? tripLimit(sx, sz) : null;
    await Promise.all([
      collide.settle(sx, sz),
      nightAhead(cut.engine, ctx.services.env, sx, sz),
      trip ? measured(settleWork(), e, () => engine.then((n) => n?.settle(sx, sz))) : engine.then((n) => n?.settle(sx, sz)),
      ...lanes.map((l) => { const w = l.settle?.(sx, sz); return w && limit && !footing.has(l) ? limit(w) : w; }),
    ]);
    if (!(globalThis as Any).game) await needShipped();
  });
  modules.push({
    name: 'cutover', order: 1e6, after: [],
    async init(c) { cut.engine = await engine; await needShipped(); resizeEngine(c.canvas); },
    async start(c) {
      if (cut.engine) {
        const before = c.render;
        await compose(c, cut.engine);
        if (c.render === before && (cut.engine as Any).screen && !(c.services.env as Any)?.movers) c.render = () => cut.engine!.draw((cut.engine as Any).screen());
      }
      const night = cut.engine?.app?.rNight?.ready;
      if (night) {
        night.veiled = !(globalThis as Any).game?.ready;
      }
      for (const l of lanes) await l.start?.(c);
    },
    lateUpdate(dt, c) {
      guard?.(dt);
      const p = c.services.player.position; collide.update(p.x, p.z);
      for (const l of lanes) l.lateUpdate?.(dt, c);
      cut.engine?.follow(dt);
      const night = cut.engine?.app?.rNight?.ready;
      if (night?.veiled && (globalThis as Any).game?.ready) night.veiled = false;
    },
  });
}
