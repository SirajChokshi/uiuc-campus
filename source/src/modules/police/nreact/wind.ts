
import type { Ctx } from '../../../core/types.ts';
import type { Anim } from '../../characters/api.ts';
import { clamp } from '../nav.ts';
import { Footwork, type Jink } from '../tactics/footwork.ts';
import type { Host, Officer } from '../tactics/host.ts';
import { onMission } from '../people-soak/mission.ts';

export const RUSH = 2;
export const PACED = 5, OPENING = 8;
export const REFUND: Record<Jink, number> = { cut: 3, duck: 8, vault: 10, dodge: 12 };
export const PANT = 1.6;

export const lungs = (id: number) => 0.75 + (((id * 0.618034) % 1) * 0.5);

export interface WindHooks { teach(key: string, text: string, s?: number): boolean; winded(gap: number): void }

export class Wind {
  private ctx: Ctx;
  private h: Host;
  private k: WindHooks;
  private last = 100;
  private blown = false;
  private live = false;
  private rest = 0;
  private panting = new WeakSet<Officer>();
  private paid = -99;
  private worn = 0;
  private diving = false;
  private moves = new Footwork();

  constructor(ctx: Ctx, h: Host, k: WindHooks) { this.ctx = ctx; this.h = h; this.k = k;
    ctx.events.on('player:traverse', () => this.moved('vault'));
  }

  reset() { this.blown = this.live = false; this.rest = 0; this.last = this.ctx.state?.stamina ?? 100; this.panting = new WeakSet(); this.moves.reset(); this.diving = false; this.worn = 0; }

  private get bar() { return this.ctx.state; }
  private give(n: number) { const s = this.bar; s.stamina = this.last = Math.min(100, s.stamina + n); }

  update(dt: number, speed: number, lazy: boolean, opening: boolean) {
    const h = this.h, w = h.wanted, S = this.ctx.services, s = this.bar;
    this.live = !!s && Number.isFinite(s.stamina) && S.player.mode === 'foot' && h.everSeen && !h.indoors && !w.searching && !w.gaveUp && !h.bust && !onMission(S.activities);
    if (!this.live) { this.last = s?.stamina ?? 100; this.blown = false; return; }
    const sprinting = s.stamina < this.last - 1e-6;
    this.last = s.stamina;
    if (s.stamina <= 0.5) {
      if (!this.blown) this.k.teach('blown', 'Out of breath! Ease off before the bar empties to recover faster', 4);
      this.blown = true;
    } else if (this.blown && (sprinting || s.stamina >= 30)) this.blown = false;
    this.rest = sprinting ? 0 : this.rest + dt;
    if (lazy) return;
    const v = S.player.velocity;
    this.moved(this.moves.tick(dt, 3, v.x, v.z, h.seen));
    this.moves.score = 0; this.moves.off = -1;
    if (speed < 2) return;
    if (sprinting) this.give(RUSH * dt);
    else if (opening) this.give(OPENING * dt);
    else if (!this.blown && this.rest > 0.5) this.give(PACED * dt);
  }

  tackles(coming: boolean, worn: number) {
    if (this.diving && !coming && worn <= this.worn) this.moved('dodge');
    this.diving = coming; this.worn = worn;
  }

  moved(m: Jink | null) {
    if (!m || !this.live || this.ctx.time - this.paid < 1.5) return;
    this.paid = this.ctx.time;
    this.give(REFUND[m]);
    if (m !== 'cut') this.k.teach('refund', 'Good moves give you a second wind', 3);
  }

  stride(c: Officer, share: number, spent: number, gap: number, pace: number, resting: boolean, dt: number) {
    if (!this.live) return share;
    const L = this.h.wanted.level;
    if (!resting) {
      const burn = (spent * clamp(0.5 + (share - 0.7) * 1.6, 0.5, 1.6) * (L >= 3 ? 1.8 : 1.1)) / lungs(c.id);
      c.stamina += spent - burn;
      if (spent === 0 && c.speed < this.h.sprint * 0.7) c.stamina = Math.min(1, c.stamina + dt / 20);
      if (c.stamina <= 0 && gap > 4 && gap < 45) {
        c.stamina = 0.7; c.timer = L <= 2 ? 6 : 4; c.wait = PANT;
        this.panting.add(c); this.k.winded(gap);
        return 0;
      }
    }
    const heavy = resting ? 1 : 0.9 + 0.1 * clamp(c.stamina / 0.35, 0, 1);
    const press = pace > 0.85 && gap < 8 && !resting ? Math.min(share, Math.max(0.85, pace - 0.08 + (gap - 3) * 0.03)) : share;
    return press * heavy;
  }

  pose(c: Officer, otherwise: Anim): Anim {
    if (!this.panting.has(c)) return otherwise;
    if (c.wait <= 0.05) this.panting.delete(c);
    return 'catch_breath';
  }
}
