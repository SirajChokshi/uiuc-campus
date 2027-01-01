import { ACT } from '../../core/keys/scheme.ts';
import type { Interaction } from '../../core/interactions.ts';
import type { V3 } from '../../core/physics.ts';
import type { Ctx } from '../../core/types.ts';
import type { Anim } from '../characters/api.ts';
import type { PlayerService } from '../player/api.ts';
import { atCounter, onUse, using } from '../characters/climb/sit/use.ts';
import { gestureFor, moveFor, throughDoor, type Clip, type ClipInfo, type Gesture } from './gestures.ts';

export class Reacher {
  private ctx: Ctx;
  private P: PlayerService & { swimming?: boolean; wipingOut?: unknown };
  private known = new Map<Clip, ClipInfo | null>();
  private reached = -10;
  private queued: Gesture | null = null;
  private ran: ReturnType<typeof onUse>;
  private stooping = false;
  private last: string | null = null;
  private until = -Infinity;

  constructor(ctx: Ctx, player: PlayerService) {
    this.ctx = ctx; this.P = player;
    const ch = player.character, play = ch.oneShot?.bind(ch);
    if (play) ch.oneShot = (anim, opts) => {
      const secs = play(anim, opts);
      if (anim === null) { this.until = -Infinity; this.last = null; }
      else if (secs > 0) { this.until = ctx.time + secs; this.last = anim; }
      return secs;
    };
    const ev = ctx.events;
    ev.on('activity:collected', () => { this.queued = 'take'; });
    ev.on('shop:purchase', () => { this.queued = 'accept'; });
    ev.on('player:teleport', () => { this.queued = null; this.stooping = false; });
    this.ran = onUse(ctx.interactions);
  }

  private info = (c: Clip) => {
    let i = this.known.get(c);
    if (i === undefined) this.known.set(c, (i = this.ctx.services.characters?.clipInfo?.(c as Anim) ?? null));
    return i;
  };
  private once(c: Clip, seconds: number, upper: boolean) { return (this.P.character.oneShot?.(c as Anim, { seconds, upper }) ?? 0) > 0; }
  private get acting() { return this.ctx.time < this.until; }

  private used(item: Interaction, label: string) {
    const at = typeof item.at === 'function' ? item.at() : item.at, i = this.ctx.input, v = this.P.velocity;
    const g = gestureFor(label, at ? at.y - this.P.position.y : 0) ?? (at && atCounter(label) ? 'touch' : null);
    const still = this.P.grounded !== false && Math.hypot(v.x, v.z) < 0.5 && Math.hypot(i.axis('back', 'forward'), i.axis('left', 'right')) < 0.3;
    if (g && this.reach(g, still, throughDoor(label))) {
      if (g === 'touch') using(label, at, this.P.position, this.ctx.physics, item.reach ? item.reach.face : undefined, this.P.yaw);
      if (at) this.glance(at);
    }
  }

  private glance(at: V3) {
    const p = this.P.position;
    if (this.ctx.services.activities?.active || Math.hypot(at.x - p.x, at.z - p.z) < 0.3) return;
    const spot = { x: at.x, y: at.y - p.y > 0.5 ? at.y : p.y + 1.05, z: at.z }, until = this.ctx.time + 0.5;
    this.P.character.lookAt?.(() => (this.ctx.time < until ? spot : null));
  }

  private reach(g: Gesture, still = false, hasty = false) {
    const P = this.P, now = this.ctx.time;
    if (now - this.reached < 0.6 || this.acting || P.vehicle || P.dead || P.traversing || P.boarding || P.performing || P.wipingOut || P.swimming) return false;
    if ((this.ctx.services as { skate?: { riding?: boolean } }).skate?.riding) return false;
    const m = moveFor(g, this.info, still, hasty);
    if (this.once(m.clip, m.seconds, m.upper)) this.stooping = !m.upper;
    else if (!this.once('interact', 1, true)) return false;
    this.reached = now;
    return true;
  }

  update() {
    const i = this.ctx.input;
    if (this.stooping) {
      const mine = this.last === 'pick_up' && this.acting;
      if (!mine || i.pressed('jump') || i.pressed('attack') || (i.controls && i.pressed(ACT.heavy)) || Math.hypot(i.axis('back', 'forward'), i.axis('left', 'right')) > 0.3) {
        this.stooping = false;
        if (mine) this.P.character.oneShot?.(null);
      }
    }
    const r = this.ran(); if (r) this.used(r.item, r.label);
    else if (i.pressed('interact')) {
      for (const a of this.ctx.interactions?.active ?? []) if (a.action === 'interact') { this.used(a.item, a.label); break; }
    }
    if (this.queued) { this.reach(this.queued); this.queued = null; }
  }
}
