import type { Ctx } from '../core/types.ts';
import { cut, type Any, type Lane } from './api.ts';
import { bound, joinDoor } from './instep.ts';
import { Approach } from './instep-approach.ts';
import { Arrival } from './instep-arrive.ts';
import { Awake } from './instep-awake.ts';
import { Focus } from './instep-focus.ts';
import { keepTargets } from './instep-keep.ts';
import { spareCanvas } from './instep-spare.ts';
import type { Hold } from './instep-targets.ts';




const doors = Object.values(import.meta.glob<Any>(['./door.ts', './door-ext.ts'], { eager: true }));
const walls: Any = Object.values(import.meta.glob<Any>('../modules/render/inlight-walls.ts', { eager: true }))[0];

let focus: Focus | null = null, arrival: Arrival | null = null, awake: Awake | null = null, wake: (() => Awake | null) | null = null, crossing = false, spared: { spared: number } | null = null, approach: Approach | null = null, seek = false, early: Hold | null = null, stats: Any = null, look = 0;

export const lane: Lane = {
  start(ctx: Ctx) {
    const q = ctx.config.params, off = new Set((q.get('instep') ?? '').split(','));
    if (off.has('off') || q.get('inside') === 'off' || ctx.config.capture) return;
    stats = cut.notes.instep = {};
    if (cut.engine && !off.has('-focus')) focus = new Focus(cut.engine, () => ctx.services.player?.position);
    const env: Any = ctx.services.env;
    if (!env?.movers || q.get('inlight') === 'off' || !(globalThis as Any).__inside?.on) return;
    bound.walls = walls?.hostWalls?.(ctx)?.enclosed ?? null;
    if (!off.has('-spare')) spared = spareCanvas(env);
    seek = !off.has('-approach');
    const door = q.get('door') !== 'off' ? doors.find((m) => m.door)?.door : null;
    if (!off.has('-hold') && typeof env.furnish === 'function') {
      bound.targets = keepTargets(ctx, env, () => !!early);
      if (door) joinDoor(door, doors.find((m) => m.doorExt)?.doorExt);
      if (!off.has('-early')) {
        const end = () => { early?.release(); early = null; };
        ctx.events.on('portal:start', (c) => {
          end();
          if (c.way === 'enter' && !c.glide && !env.within && env.indoor?.rest?.gone?.length) early = bound.targets!.hold({ grace: 0 });
        });
        ctx.events.on('portal:swap', (c) => { if (c.failed || !env.within) end(); });
        ctx.events.on('portal:end', end);
      }
    }
    if (!off.has('-arrive')) arrival = Arrival.of(ctx, env, !off.has('-spread'), () => !!door?.view);
    if (!off.has('-awake') && cut.engine) {
      wake = () => Awake.of(cut.engine, (globalThis as Any).__inlight, () => !!door?.view, undefined, off.has('-cross'));
      const cover = (on: boolean) => { crossing = on; awake?.cover(on); };
      ctx.events.on('portal:start', () => cover(true));
      ctx.events.on('portal:end', () => cover(false));
    }
  },
  lateUpdate(dt, ctx) {
    if (!stats) return;
    if (wake && (globalThis as Any).__inlight) {
      (globalThis as Any).__instepAwake = awake = wake(); wake = null;
      if (crossing) awake?.cover(true);
    }
    awake?.tick();
    focus?.tick(dt);
    arrival?.tick();
    bound.targets?.tick(dt);
    if ((look -= dt) > 0) return;
    look = 0.5;
    if (focus) Object.assign(stats, focus.stats);
    if (arrival) Object.assign(stats, arrival.stats);
    if (awake) Object.assign(stats, awake.stats);
    if (spared) Object.assign(stats, spared);
    if (seek) {
      const W = (ctx.services.interiors as Any)?.walkIn;
      if (W) { seek = false; approach = Approach.of(W, ctx.services.player); }
    }
    if (approach) Object.assign(stats, approach.stats);
    if (bound.targets) { const t = bound.targets.info(); stats.targetsMB = Math.round(t.bytes / 1048576); stats.heldMB = Math.round(t.held / 1048576); stats.holds = t.holds; }
  },
};
