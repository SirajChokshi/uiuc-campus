import type { Holds, Moves } from './table.ts';
import type { Band, Basis, Debris, Material, Outcome, Profile, Stuff, Tendency } from './types.ts';

export const CAR = 1400;
export const CRUISE = 17.9;
export const MOST_FELT = 160;

export const kinetic = (speed: number, mass = CAR) => 0.5 * mass * speed * speed;
export const exchanged = (speed: number, m: number, M = CAR) => kinetic(speed, (m * M) / (m + M));

const FOLDED: Record<Stuff, Material> = {
  metal: 'metal', wood: 'wood', plastic: 'plastic', rubber: 'rubber', stone: 'stone', glass: 'glass',
  cardboard: 'wood', cloth: 'rubber', foliage: 'rubber',
};
const GRIP: Record<Stuff, [friction: number, bounce: number]> = {
  metal: [0.6, 0.15], wood: [0.7, 0.15], plastic: [0.6, 0.3], rubber: [0.9, 0.4], stone: [0.8, 0.05],
  glass: [0.5, 0.1], cardboard: [0.75, 0.05], cloth: [0.9, 0.02], foliage: [0.9, 0.02],
};
const NONE = Object.freeze([] as Band[]);

export function bandAt(p: Pick<Profile, 'fixing' | 'bands'>, speed: number, striker = CAR): Band | null {
  if (!(speed > 0) || p.fixing === 'solid') return null;
  const fixed = p.fixing === 'fixed', force = fixed ? kinetic(speed, striker) : speed;
  let hit: Band | null = null;
  for (const b of p.bands) {
    if (force < (fixed ? b.energy : b.speed) * 0.9999) break;
    hit = b;
  }
  return hit;
}
export const outcomeAt = (p: Pick<Profile, 'fixing' | 'bands'>, speed: number, striker = CAR): Outcome => bandAt(p, speed, striker)?.outcome ?? 'hold';

export interface Tweak { mass?: number; stuff?: Stuff; color?: number; lit?: boolean; scale?: number }

function scatter(style: Debris, amount: number, color?: number) {
  return Object.freeze(color === undefined ? { style, amount } : { style, amount, color });
}

export function holding(id: string, h: Holds, basis: Basis, why = h.why): Profile {
  const debris = scatter('none', 0);
  return Object.freeze({
    id, family: h.family, fixing: 'solid' as const, mass: h.mass, material: FOLDED[h.stuff], stuff: h.stuff, anchor: 'structural' as const,
    outcome: 'auto' as const, threshold: Infinity, friction: GRIP[h.stuff][0], restitution: GRIP[h.stuff][1],
    breakable: false, speed: Infinity, bands: NONE, typical: 'hold' as const, debris, effective: h.mass, basis, why,
    fx: Object.freeze({ profile: id, stuff: h.stuff, debris: 'none', amount: 0, bands: NONE }),
  });
}

function tendencyOf(fixed: boolean, bands: readonly Band[]): Tendency {
  const has = (o: Outcome) => bands.some((b) => b.outcome === o), first = bands[0].outcome;
  if (!fixed) return first === 'tip' ? 'tip' : has('tip') ? 'auto' : 'shove';
  return first === 'bend' || first === 'topple' ? 'bend' : 'snap';
}

export function moving(id: string, m: Moves, basis: Basis, t: Tweak = {}): Profile {
  const mass = Math.round((t.mass ?? m.mass * (t.scale ?? 1)) * 10) / 10, stuff = t.stuff ?? m.stuff;
  const loose = m.anchor === 'free' || m.anchor === 'wheeled';
  const bands = Object.freeze(m.bands.map(([outcome, speed]): Band => Object.freeze({ outcome, speed, energy: Math.round(kinetic(speed)) })));
  const first = bands[0], outcome = m.tendency ?? tendencyOf(!loose, bands);
  const [style, amount, own] = m.debris ?? (stuff === 'wood' && !loose ? ['splinters', 0.3] : ['none', 0]);
  const debris = scatter(style, amount, own ?? (style === 'none' ? undefined : t.color));
  const effective = Math.min(MOST_FELT, Math.round(mass + (m.hold ?? 0)));
  const lit = m.lit || t.lit, material = FOLDED[stuff];

  const extra: Record<string, unknown> = {};
  if (m.water) extra.water = m.water;
  if (lit) extra.lightsOut = true;
  if (m.glass || (t.lit && !m.lit)) extra.glass = true;
  if (m.sparks) extra.sparks = true;

  const core: { minSpeed?: number; snapAt?: number; fractureAt?: number; gush?: boolean; bikes?: boolean } = {};
  if (loose) { core.minSpeed = first.speed; core.bikes = mass <= 25; }
  else if (outcome === 'bend') {
    core.snapAt = bands.find((b) => b.outcome !== 'bend' && b.outcome !== 'topple')?.energy ?? Infinity;
  }
  const at = bands.findIndex((b) => b.outcome === 'shatter');
  if (at >= 0) {
    const took = (b: Band, share: number) => exchanged(b.speed, mass) + (loose ? 0 : first.energy * share);
    const now = took(bands[at], 1), lean = at > 0 && (bands[at - 1].outcome === 'bend' || bands[at - 1].outcome === 'topple');
    core.fractureAt = Math.round(loose || !at ? now : now - Math.min(now * 0.1, Math.max(1, (now - took(bands[at], lean ? 0.6 : 1)) / 2)));
  }
  if (m.water) core.gush = true;

  return Object.freeze({
    id, family: m.family, fixing: loose ? 'loose' as const : 'fixed' as const, mass, material, stuff, anchor: m.anchor, outcome,
    threshold: loose ? 0 : first.energy, ...core,
    friction: m.friction ?? GRIP[stuff][0], restitution: GRIP[stuff][1],
    breakable: true, speed: first.speed, bands, typical: outcomeAt({ fixing: loose ? 'loose' : 'fixed', bands }, CRUISE),
    debris, ...extra, effective, basis,
    fx: Object.freeze({ profile: id, stuff, debris: style, amount, ...(debris.color === undefined ? {} : { color: debris.color }), ...extra, bands, effective }),
  }) as Profile;
}
