import type { Ctx } from '../../../core/types.ts';
import type { Character } from '../../characters/api.ts';

export interface Stroll { x: number; y: number; on: () => boolean }
const strolls = new WeakMap<object, Stroll>();

export const strollOf = (input: object) => { const s = strolls.get(input); return s?.on() ? s : undefined; };
export function setStroll(input: object, s: Stroll | null) { if (s) strolls.set(input, s); else strolls.delete(input); }
export const strolled = (input: { blocked: boolean }, v: number, axis: 'x' | 'y') => (input.blocked ? strollOf(input)?.[axis] ?? v : v);

export function canStroll(ctx: Ctx) {
  const S = ctx.services as Ctx['services'] & { skate?: { riding?: boolean } };
  const P = S.player as (Ctx['services']['player'] & { swimming?: boolean; wipingOut?: boolean; melee?: { target?: unknown } }) | undefined;
  return !!P && P.mode === 'foot' && !P.dead && ctx.state.health > 0 && !P.boarding && !P.cameraShotActive && !P.swimming && !P.wipingOut && !P.melee?.target && !S.skate?.riding;
}

interface Layer { at: number; length: number; clip: { clip: { name: string } } }
const HOLD = 60;
const layerOf = (c: Character) => (c as unknown as { m?: { anim?: { layer?: Layer | null; shotLength?: number } } }).m?.anim;

export class PhoneInHand {
  private c: Character | null = null;
  private mine: Layer | null = null;
  private left = 0;
  private wait = 0;

  update(c: Character, able: boolean, dt: number) {
    if (this.c && (this.c !== c || !able)) this.stop();
    if (!able || !c.oneShot) return;
    this.c = c;
    const A = layerOf(c);
    if (this.mine && A?.layer === this.mine) { this.mine.length = this.mine.at + HOLD; return; }
    if (this.mine) { this.mine = null; this.wait = 0.3; }
    if (!A && (this.left -= dt) > 0) return;
    if (A?.layer || A?.shotLength) { this.wait = 0.3; return; }
    if ((this.wait -= dt) > 0) return;
    const secs = c.oneShot('phone', { upper: true, seconds: HOLD });
    if (secs > 0) { this.mine = layerOf(c)?.layer ?? null; this.left = secs; } else this.wait = 0.5;
  }

  stop() {
    const c = this.c;
    if (c && ((this.mine && layerOf(c)?.layer === this.mine) || (!layerOf(c) && this.left > 0))) c.oneShot?.(null);
    this.c = this.mine = null; this.left = this.wait = 0;
  }
}
