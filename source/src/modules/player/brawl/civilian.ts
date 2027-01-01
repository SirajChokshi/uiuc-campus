import { peacefulStarts } from '../peaceful-start/start.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Ped } from '../../pedestrians/api.ts';
import { traitsOf } from '../../pedestrians/reactions/mind.ts';
import type { EngageOptions, MeleeBody, MeleeNerve, MeleeOutcome } from '../melee/api.ts';

export const CIVILIAN: EngageOptions = { spare: 30, leash: 18, downFor: 4, crime: true };

export class Civilians {
  private ctx: Ctx;
  private beaten = new WeakSet<object>();
  private told = new WeakMap<object, number>();
  private since = new WeakMap<object, number>();
  private blows = 0; private last = -100;
  constructor(ctx: Ctx) { this.ctx = ctx; }
  private get wanted() { return this.ctx.services.police?.level ?? 0; }

  nerve(who: object, b: MeleeBody, asked: MeleeNerve | undefined, heavy: boolean, fighting: number): MeleeNerve {
    if (heavy) return 'plain';
    if (asked) return asked;
    if (this.beaten.has(who)) return 'reels';
    const look = b.character()?.appearance, t = traitsOf(look?.seed ?? b.id, false, look?.outfit);
    const S = this.ctx.services, recent = this.ctx.time - this.last <= 20;
    if (t.courage + t.temper <= 1.3 || (recent && this.blows >= 3)) return 'reels';
    if (S.interiors?.inside || S.homes?.current || this.wanted >= 3 || fighting >= 1) return 'reels';
    return 'fights';
  }
  began(who: object, f: object) {
    const now = this.ctx.time;
    this.beaten.add(who); this.since.set(f, now);
    this.blows = now - this.last < 20 ? this.blows + 1 : 1; this.last = now;
  }
  over(f: object) { const s = this.since.get(f); return s !== undefined && (this.wanted >= 4 || this.ctx.time - s > 60); }
  report(f: object, ped: Ped, o: MeleeOutcome) {
    if (!peacefulStarts()) return false;
    const now = this.ctx.time, was = this.told.get(f);
    if (was !== undefined && o !== 'ko') return false;
    this.told.set(f, now);
    const { x, y, z } = ped.position;
    this.ctx.events.emit('ped:hit', { ped, byPlayer: true, x, y, z, cause: 'punch', speed: 3.2 });
    this.ctx.services.pedestrians?.alarm?.(x, z, was === undefined ? 16 : 10);
    return true;
  }
}
