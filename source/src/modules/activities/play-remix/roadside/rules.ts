import type { Vehicle, VehicleKind } from '../../../vehicles/api.ts';

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

export type How = 'pit' | 'pin' | 'box' | 'wreck' | 'block' | 'yield';
export const CLEAN: ReadonlySet<How> = new Set<How>(['pin', 'box', 'block', 'yield']);

export const HOW_NOTE: Record<How, string> = {
  pit: 'Spun them out', pin: 'Pinned', box: 'Boxed in', wreck: 'Worn down', block: 'Cut them off', yield: 'Talked down',
};

const RIDE: Partial<Record<VehicleKind, number>> = { sports: 1.08, sedan: 1, taxi: 1, hatchback: 0.97, suv: 0.95, pickup: 0.93, van: 0.86 };
export const rideScale = (k: VehicleKind | undefined) => (k && RIDE[k]) || 0.95;

export const ordinary = (k: VehicleKind | null | undefined): boolean => !!k && Object.hasOwn(RIDE, k);
export const roadworthy = (v: Pick<Vehicle, 'kind' | 'topSpeed'> | null | undefined): boolean => !!v && ordinary(v.kind) && !(v.topSpeed && v.topSpeed <= 20);

export function scoreFor(how: How, seconds: number, par = 40) {
  const skill = how === 'wreck' ? 0 : how === 'pit' || how === 'block' ? 0.25 : 0.2;
  const quick = clamp(1 - (seconds - par * 0.6) / (par * 1.2));
  return clamp(0.4 + skill + quick * 0.4);
}


export const SHARE = {
  chance: 0.6,
  weight: 1.4,
  rest: 2,
};

export class Gate {
  private key: readonly string[] | null = null;
  private pick: string | null = null;
  private turn = -1;

  open(ids: readonly string[], recent: readonly string[], rng: () => number): string | null {
    if (recent === this.key) return this.pick;
    this.key = recent;
    this.pick = null;
    if (!ids.length || recent.slice(0, SHARE.rest).some((id) => ids.includes(id))) return null;
    if (rng() >= SHARE.chance) return null;
    this.turn = this.turn < 0 ? Math.floor(rng() * ids.length) : (this.turn + 1) % ids.length;
    return (this.pick = ids[this.turn]);
  }
}


export interface NerveOpts {
  seconds: number;
  reach?: number;
  knock?: number;
}

export class Nerve {
  value = 0;
  since = 99;
  readonly reach: number;
  private o: NerveOpts;
  private honked = -9;
  private t = 0;

  constructor(o: NerveOpts) { this.o = o; this.reach = o.reach ?? 26; }
  get broken() { return this.value >= 1; }
  pressing(gap: number) { return gap < this.reach && this.since > 2; }

  tick(dt: number, gap: number) {
    this.t += dt; this.since += dt;
    if (this.broken) return;
    if (this.pressing(gap)) this.value = clamp(this.value + dt / this.o.seconds);
    else if (gap > this.reach * 1.6) this.value = clamp(this.value - dt / (this.o.seconds * 2.5));
  }
  hit(k = 1) { if (this.broken) return; this.since = 0; this.value = clamp(this.value - (this.o.knock ?? 0.35) * k); }
  honk(gap: number) {
    if (this.broken || !this.pressing(gap) || this.t - this.honked < 3) return false;
    this.honked = this.t;
    this.value = clamp(this.value + 1.2 / this.o.seconds);
    return true;
  }
}


export const BLOCK = {
  radius: 16,
  lead: 30,
  see: 55,
};

export function givesUp(ahead: number, across: number, speed: number, playerSpeed: number) {
  if (ahead < -2 || Math.abs(across) > 12 || Math.abs(playerSpeed) > 9) return false;
  return ahead < 14 || (ahead < 30 && speed < 4);
}

export const brakeFor = (ahead: number) => (ahead > BLOCK.see ? Infinity : Math.max(3, Math.sqrt(Math.max(0, 2 * 5 * (ahead - 8)))));
