import { kit } from '../../../plan.ts';
import { CLEAN, clamp, HOW_NOTE, type How } from '../rules.ts';
import { blow, Grudge, ramp } from '../temper.ts';

export type Way = 'solo' | 'together';

const DENT: Record<string, number> = { rear: 0.09, side: 0.12, tbone: 0.2, headon: 0.24, pit: 0.16 };

export class Bodywork {
  value = 1;
  private wear: number;
  private rest = 0;
  constructor(wear = 1) { this.wear = wear; }

  tick(dt: number) { this.rest -= dt; }
  knock(kind: string, speed: number) {
    if (kind !== 'pit' && this.rest > 0) return 0;
    this.rest = 0.8;
    const cost = (DENT[kind] ?? 0.08) * clamp(speed / 7, 0.5, 1.5) * this.wear;
    this.value = clamp(this.value - cost, 0.1);
    return cost;
  }
  rub(dt: number) { this.value = clamp(this.value - dt * 0.025 * this.wear, 0.1); }
}

const SKILL: Record<How, number> = { pin: 0.45, box: 0.45, block: 0.45, yield: 0.45, pit: 0.33, wreck: 0.1 };
const TIP: Record<How, number> = { pin: 0.3, box: 0.3, block: 0.3, yield: 0.3, pit: 0.1, wreck: 0 };

export interface Payout { score: number; pay: number; bonus: number; body: number; note: string }

export function payout(how: How, body: number, seconds: number, way: Way, base: number, par = 45, note = HOW_NOTE[how]): Payout {
  const kept = how === 'wreck' ? Math.min(body, 0.3) : clamp(body);
  const quick = clamp(1 - (seconds - par * 0.7) / (par * 1.1));
  const pal = way === 'together' && how !== 'wreck' ? 1 : 0;
  const score = clamp(SKILL[how] + 0.4 * kept + 0.15 * quick + 0.05 + 0.03 * pal, 0, kept < 0.7 ? 0.78 : 1);
  const pay = kit.five(base * (0.55 + 0.45 * kept));
  const tip = base * (TIP[how] * (0.5 + 0.5 * kept) + 0.45 * pal);
  return { score, pay, bonus: tip > 0 ? kit.five(tip) : 0, body: kept, note: `${note} · ${Math.round(kept * 100)}% intact` };
}

export const isClean = (how: How) => CLEAN.has(how);

export const PICKUP = {
    near: 15,
    slow: 3,
    dwell: 0.5,
    past: 28,
    open: 20,
};

export class Pickup {
  private armed: boolean;
  private still = 0;
  private t = 0;
  constructor(inside: boolean, speed: number) { this.armed = !inside || Math.abs(speed) > 5; }

  tick(dt: number, gap: number, past: number, speed: number, clear = true): Way | null {
    this.t += dt;
    const v = Math.abs(speed);
    if (v > 6) this.armed = true;
    this.still = this.armed && clear && gap < PICKUP.near && v < PICKUP.slow ? this.still + dt : 0;
    if (this.still >= PICKUP.dwell) return 'together';
    if ((past > PICKUP.past && gap > PICKUP.past) || (gap > 110) || (this.t > PICKUP.open && gap > PICKUP.near)) return 'solo';
    return null;
  }
}

export class Header {
  held = 0;
  on = false;
  tick(dt: number, fore: number, side: number, mine: number, theirs: number, easy: boolean, same = 1) {
    const reach = easy ? 26 : 20, wide = easy ? 4 : 3.2;
    const there = fore > 3 && fore < reach && Math.abs(side) < wide && mine < (easy ? 10 : 8) && mine < Math.max(theirs, 0) + 3;
    this.on = there && (this.on || (theirs > 3 && fore > 5 && (easy || same > 0.5)));
    this.held = this.on ? this.held + dt : Math.max(0, this.held - dt * 1.5);
    return this.held > (easy ? 0.9 : 1.5);
  }
}

export const yieldSpeed = (fore: number) => Math.max(0, (fore - 7) * 0.8);

const TRICK = { sputter: [52, 80], fob: [36, 55], shortcut: [52, 80] } as const;

export class Resolve {
  readonly g: Grudge;
  private span: readonly [number, number];
  constructor(twist: keyof typeof TRICK, rng?: () => number) { this.span = TRICK[twist]; this.g = new Grudge(rng, { settle: 14, recover: 0.8 }, 100); }
  press(gap: number, now: number, caught = false) {
    const [lo, hi] = this.span;
    return this.g.note(Math.min(hi, ramp(gap, 55, 12, lo, hi) * (caught ? 1.25 : 1)), now);
  }
  rattle(kind: string, speed: number, now: number) { this.g.note(ramp(blow(kind, speed), 0.2, 1, 4, 14), now, 1, 70); }
  left(now: number) { return this.g.left(now); }
}

export class Fretting {
  readonly g: Grudge;
  constructor(rng?: () => number) { this.g = new Grudge(rng, { settle: 6, recover: 2.5 }); }
  hit(cost: number, now: number, seen = 1) { return this.g.note(ramp(cost, 0.04, 0.3, 18, 60), now, seen); }
}
