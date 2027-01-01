

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const FREE = 6;
export const MOST = 40;
export const SAME_CRASH = 1.5;
const ECHO = 0.15;

export const crashCost = (speed: number, tough = 1) => Math.min(MOST, Math.max(0, speed - FREE) * 1.1 * tough);

const GIVE = {
  solid: [1, MOST],
  sturdy: [0.6, 15],
  light: [0.25, 3],
  flimsy: [0.1, 1],
  ground: [0.3, 5],
} as const satisfies Record<string, readonly [number, number]>;
export type Give = keyof typeof GIVE;

const FLIMSY = /(^|_)(sign|meter|bin|trash|recycl\w*|cone|barrel|drum|mailbox|chair|barricade|sawhorse)($|_)|bike_repair|notice_board/;
const LIGHT = /(^|_)(hedge|shrub|bush|bench|picnic|chain|wood|rack|shelter|seat|canopy|tent|umbrella)($|_)/;
const STURDY = /(^|_)(lamp|lamppost|light|hydrant|bollard|flagpole|post|fence|gate|railing|phone|charger|charging|cabinet|kiosk|drinking|dumpster|crossbuck|bus_stop|prop|planter|urn|construction)($|_)/;

export function giveOf(kind: string | undefined, thin = false, loose = false): Give {
  const k = (kind ?? 'static').toLowerCase();
  if (k === 'ground') return 'ground';
  if (loose || FLIMSY.test(k)) return 'flimsy';
  if (LIGHT.test(k)) return 'light';
  if (/^(utility_pole|floodlight|signal_pole)$/.test(k) || /build|wall|tree(?!t)|guard|landmark/.test(k)) return 'solid';
  if (STURDY.test(k)) return 'sturdy';
  return thin ? 'light' : 'solid';
}

export function squareShare(into: number, slide: number) {
  const all = Math.hypot(into, slide);
  return all < 1e-6 ? 1 : smooth(0.15, 0.6, Math.max(0, into) / all);
}

export interface Hit {
  speed: number;
  give: Give;
  square: number;
  into: number;
  share: number;
}

export function fixedHit(give: Give, dv: number, into: number, slide: number, lost: number): Hit {
  into = Math.max(0, into);
  const stopped = smooth(0.5, 0.8, lost / Math.max(1e-6, Math.hypot(into, slide)));
  const speed = Math.min(dv, Math.max(into, lost * stopped));
  const square = Math.max(squareShare(into, slide), stopped);
  return { speed: give === 'ground' ? dv * 0.6 : speed, give, square: give === 'ground' ? 1 : square, into: speed, share: 1 };
}

export function carHit(taken: number | null, dv: number, into: number, slide: number, share: number, cycle = false, lost = 0): Hit {
  if (taken === null) into = Math.max(into, lost * smooth(0.5, 0.8, lost / Math.max(1e-6, Math.hypot(into, slide))));

  const jolt = taken === null ? Math.min(dv, Math.max(0, into) * share) : Math.min(taken, dv * 1.3 + 1.5);
  const even = Math.max(0, jolt) / Math.max(0.2, share);
  return { speed: even * (0.45 + 0.5 * share), give: cycle ? 'light' : 'solid', square: squareShare(into, slide), into: Math.min(Math.max(0, into), even * 1.25), share };
}

export function costOf(h: Hit, tough = 1) {
  const [k, most] = GIVE[h.give];
  return Math.min(most, crashCost(h.speed, tough) * k * h.square);
}

export const driverCost = (h: Hit) => Math.min(15, Math.max(0, h.speed * h.square * (h.give === 'solid' || h.give === 'sturdy' ? 1 : 0) - 18) * 0.8);

export class Aftermath {
  private car: object | null = null;
  private since = -Infinity;
  private paid = 0;
  private hurt = 0;

  mark(car: object, now: number) {
    const had = car !== this.car || now - this.since > SAME_CRASH || now < this.since ? -1 : this.paid;
    return (cost: number) => had < 0 || cost > had * 2;
  }
  charge(car: object, now: number, cost: number, harm = 0) {
    if (car !== this.car || now - this.since > SAME_CRASH || now < this.since) {
      if (cost <= 0 && harm <= 0) return { cost: 0, harm: 0 };
      this.car = car; this.since = now; this.paid = cost; this.hurt = harm;
      return { cost, harm };
    }
    const more = (had: number, next: number) => Math.max(0, next - had) + ECHO * Math.min(had, next);
    const c = more(this.paid, cost), h = more(this.hurt, harm);
    if (cost > this.paid * 2) this.since = now;
    this.paid = Math.max(this.paid, cost); this.hurt = Math.max(this.hurt, harm);
    return { cost: c, harm: h };
  }
}


const struck = new WeakMap<object, number>();
export const noteWorn = (v: object, cost: number) => { struck.set(v, cost); };
export const wornCost = (v: object): number | null => struck.get(v) ?? null;
export function wornDent(v: object): number | null {
  const cost = struck.get(v);
  if (cost === undefined) return null;
  struck.delete(v);
  return dentFor(cost);
}
export const dentFor = (cost: number) => (cost <= 1 ? 0 : Math.sqrt(clamp((cost - 0.5) / 80, 0, 1)));

export const severityOf = (cost: number) => clamp(cost / MOST, 0, 1);

const MPH = 0.44704;
export const EJECT_MPH = 60, EJECT_CAR_MPH = 70;
export function veryHard(h: Hit) {
  if (h.give !== 'solid' || h.square < 1) return false;
  const give = clamp((0.9 - h.share) / 0.4, 0, 1);
  return h.into >= (EJECT_MPH + (EJECT_CAR_MPH - EJECT_MPH) * give) * MPH;
}
