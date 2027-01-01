import type { PropBand, PropMaterial, PropOutcome, PropProfile } from './api.ts';
import { lampStriker } from './nport1/streetlamp.ts';

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const G = 9.81;

export const RIDEABLE = 25;

const BOUNCE: Record<PropMaterial, number> = { metal: 0.2, wood: 0.18, plastic: 0.3, rubber: 0.35, stone: 0.08, glass: 0.15 };
export const bounceOf = (p: PropProfile) => p.restitution ?? BOUNCE[p.material] ?? 0.2;

export interface Verdict {
  outcome: PropOutcome;
  blow: number; energy: number; absorbed: number;
  intensity: number;
  fractured: boolean;
  flat?: boolean;
  band?: PropBand['outcome'];
}

function inBand(p: PropProfile, b: PropBand, speed: number): PropOutcome {
  const fixed = p.fixing === 'fixed';
  switch (b.outcome) {
    case 'hold': return 'hold';
    case 'shove': return !fixed && p.mass <= 25 && speed >= flingSpeed(p) * 1.6 ? 'fling' : 'shove';
    case 'tip': return !fixed && speed >= flingSpeed(p) ? 'fling' : 'tip';
    case 'fling': return 'fling';
    case 'topple': return fixed ? 'bend' : 'tip';
    case 'bend': return fixed ? 'bend' : 'tip';
    case 'snap': return fixed ? 'snap' : 'fling';
    case 'shatter': return fixed ? 'snap' : speed >= flingSpeed(p) * 0.8 ? 'fling' : 'tip';
    default: { const never: never = b.outcome; void never; return 'hold'; }
  }
}

export const strength = (joules: number) => clamp(Math.sqrt(Math.max(0, joules) / 9000), 0.03, 1);

export const rideable = (p: PropProfile) => p.fixing !== 'solid' && (p.bikes ?? (p.fixing === 'loose' && p.mass <= RIDEABLE));

export const shiftSpeed = (p: PropProfile) => p.minSpeed ?? clamp(0.1 + p.mass / 300, 0.1, 1.5);

export const flingSpeed = (p: PropProfile) => 5.5 + p.mass / 12 + (p.outcome === 'shove' ? 3 : 0);

export function tipSpeed(p: PropProfile, half: number, high: number, contact: number) {
  const hc = high / 2, b = Math.max(0.08, half), rise = Math.hypot(hc, b) - hc;
  const lever = Math.abs(contact - hc) / Math.max(hc, 0.2);
  let need = 0.7 + 2.6 * Math.sqrt(2 * G * rise) * (1.25 - 0.5 * clamp(lever, 0, 1)) + p.mass / 60;
  if (p.outcome === 'tip') need *= 0.45;
  if (p.outcome === 'shove') need = need * 2 + 2;
  if (high < b * 1.6) need += 4;
  return need;
}

export function decide(p: PropProfile, speed: number, M: number, bike: boolean, half: number, high: number, contact = 0.55): Verdict {
  const v = Math.max(0, speed), blow = 0.5 * lampStriker(p, M) * v * v, mu = (p.mass * M) / (p.mass + M), shared = 0.5 * mu * v * v;
  const say = (outcome: PropOutcome, absorbed = 0, energy = shared + absorbed): Verdict =>
    ({ outcome, blow, energy, absorbed, intensity: strength(energy), fractured: outcome !== 'hold' && outcome !== 'shove' && p.fractureAt !== undefined && energy >= p.fractureAt });
  if (p.fixing === 'solid' || (bike && !rideable(p))) return say('hold', 0, Math.min(blow, shared));
  if (p.bands?.length) {
    const fixed = p.fixing === 'fixed', pace = fixed ? v : v * clamp(Math.sqrt((mu / p.mass) / (1400 / (p.mass + 1400))) * (bike ? 0.85 : 1), 0.4, 1.1);
    let band: PropBand | undefined;
    for (const b of p.bands) if (fixed ? blow >= b.energy * 0.9999 && v >= 0.5 : pace >= b.speed * 0.9999) band = b;
    if (!band) return say('hold', 0, fixed ? Math.min(blow, shared + 0.25 * blow) : shared);
    const outcome = inBand(p, band, pace), torn = outcome === 'snap' || outcome === 'tip' || outcome === 'shove' || outcome === 'fling';
    const d = say(outcome, fixed ? p.threshold * (torn ? 1 : 0.6) : 0);
    d.band = band.outcome;
    if (band.outcome === 'shatter') d.fractured = true;
    if (band.outcome === 'topple' && fixed) d.flat = true;
    return d;
  }
  if (p.fixing === 'fixed') {
    if (blow < p.threshold || v < 0.5) return say('hold', 0, Math.min(blow, shared + 0.25 * blow));
    const snaps = p.outcome === 'snap' || blow >= (p.snapAt ?? p.threshold * 6);
    return say(snaps ? 'snap' : 'bend', p.threshold * (snaps ? 1 : 0.6));
  }
  if (v < shiftSpeed(p)) return say('hold');
  if (v >= flingSpeed(p) * (bike ? 1.6 : 1)) return say('fling');
  return say(v >= tipSpeed(p, half, high, contact) ? 'tip' : 'shove');
}

export function again(p: PropProfile, speed: number, upright: boolean, half: number, high: number): PropOutcome {
  if (speed >= flingSpeed(p) * 1.2 && p.mass < (p.fixing === 'fixed' ? 50 : 100)) return 'fling';
  return upright && speed >= tipSpeed(p, half, high, 0.55) ? 'tip' : 'shove';
}

export const leanFor = (p: PropProfile, blow: number) => {
  const k = Math.log(Math.max(1, blow / Math.max(1, p.threshold))) / Math.log(Math.max(2, (Number.isFinite(p.snapAt ?? 0) && p.snapAt ? p.snapAt : p.threshold * 10) / Math.max(1, p.threshold)));
  return 0.45 + 0.85 * clamp(k, 0, 1);
};

export interface Launch { vx: number; vy: number; vz: number; wx: number; wy: number; wz: number }

export interface Swing {
  outcome: PropOutcome; mass: number; striker: number; speed: number; bounce: number;
  dx: number; dz: number;
  side: number;
  high: number; half: number;
  contact: number;
  panel?: boolean;
  bike?: boolean;
  clear?: number;
}

export function launch(s: Swing, r: () => number): Launch {
  const share = s.striker / (s.striker + s.mass), hc = Math.max(0.15, s.high / 2), j = (r() - 0.5) * 2;
  const away = Math.abs(s.side) > 0.12 ? Math.sign(s.side) : j < 0 ? -1 : 1;
  const spread = s.panel ? j * 0.12 : s.outcome === 'shove' ? away * (0.08 + 0.5 * Math.abs(s.side)) : away * ((s.bike ? 0.55 : s.outcome === 'tip' ? 0.2 : 0.3) + 0.45 * Math.abs(s.side) + 0.08 * j);
  let ux = s.dx - s.dz * spread, uz = s.dz + s.dx * spread;
  const n = Math.hypot(ux, uz) || 1; ux /= n; uz /= n;
  const arm = hc - clamp(s.contact, 0.1, s.high), inertia = (s.high * s.high + 4 * s.half * s.half) / 12 + 0.02;
  const passed = s.speed * share;
  let go: number, lift = 0, tip: number, yaw: number;
  switch (s.outcome) {
    case 'shove':
      go = Math.min(passed * (1.02 + s.bounce * 0.2), 6 + passed * 0.3); tip = 0.3; yaw = s.side * Math.min(3, s.speed * 0.8);
      break;
    case 'tip':
      go = Math.min(passed * 0.85, 5 + passed * 0.2); lift = Math.min(1, s.speed * 0.12);
      tip = Math.max(Math.sqrt((2.6 * G * (Math.hypot(hc, s.half) - hc)) / (hc * hc + s.half * s.half + 0.02)) + 1.2, Math.min(6, s.speed / (hc * 1.6)));
      tip = Math.min(tip, 7); yaw = s.side * 2 + j * 0.6;
      break;
    case 'snap':
      go = s.panel ? Math.min(passed * 0.5, 9) : Math.max(1, Math.min(passed * 0.75, 8 + passed * 0.15 - s.mass / 25)); lift = s.panel ? 0.5 : clamp(s.speed * 0.08, 0.5, 1.8);
      tip = clamp(s.speed / (hc * 2.2), 2.5, 8); yaw = s.panel ? j : s.side * 3 + j;
      break;
    case 'fling':
      go = Math.min(passed * (0.8 + s.bounce * 0.4), 9 + passed * 0.3);
      lift = clamp(1 + s.speed * 0.16 * (1.2 - clamp(s.mass / 100, 0, 0.8)), 1.2, 4.2) * (0.85 + 0.3 * r());
      tip = clamp((Math.abs(arm) + 0.15) * passed / inertia * 0.12, 3, 11) * (arm > hc * 0.25 && s.mass < 40 && r() < 0.5 ? -0.8 : 1);
      yaw = clamp(s.side * s.speed * 0.4, -7, 7) + j * 2.5;
      break;
    case 'bend':
    case 'hold':
      return { vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 };
    default: { const never: never = s.outcome; return never; }
  }
  let vx = ux * go, vz = uz * go;
  if (s.clear !== undefined && !s.panel && s.outcome !== 'shove' && s.speed > 5) {
    const lead = Math.min(28, s.speed * (s.outcome === 'fling' ? 0.95 : 0.7) + 0.8 + (s.outcome === 'fling' ? s.bounce * 4 : 0));
    const out = clamp(Math.max(0.3, s.clear) / 0.22, 2.5, 7);
    const run = Math.max(go * (ux * s.dx + uz * s.dz), lead);
    vx = s.dx * run - s.dz * out * away; vz = s.dz * run + s.dx * out * away;
    const n2 = Math.hypot(vx, vz); ux = vx / n2; uz = vz / n2;
  }
  return { vx, vy: lift, vz, wx: uz * tip, wy: -yaw, wz: -ux * tip };
}

export const hopLimit = (mass: number) => clamp(3.6 - Math.sqrt(mass) * 0.28, 1, 3);
