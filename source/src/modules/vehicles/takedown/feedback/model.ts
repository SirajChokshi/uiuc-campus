import type { Vehicle } from '../../api.ts';
import type { Flank, HitKind, TakedownCause } from '../api.ts';
import { clamp, type Body } from '../core.ts';

export const ramp = (a: number, b: number, v: number) => clamp((v - a) / (b - a));
export type Role = 'hunter' | 'hunted' | null;

export const isTwo = (v: Vehicle) => v.kind === 'bike' || v.kind === 'scooter';
export const isHeavy = (v: Vehicle) => v.kind === 'bus' || v.kind === 'truck' || v.kind === 'firetruck' || v.kind === 'ambulance';
export const isElectric = (v: Vehicle) => !!v.object?.userData?.electric;

const HEFT: Record<HitKind, number> = { rear: 0.1, side: 0.15, tbone: 0.4, headon: 0.4, pit: 0.35 };

export function force(kind: HitKind, speed: number, damage: number) {
  return clamp((HEFT[kind] ?? 0.15) + 0.45 * ramp(2, 18, speed || 0) + 0.25 * ramp(0.03, 0.3, damage || 0));
}

export interface Seam { x: number; z: number; nx: number; nz: number; half: number;   side: number; along: number }

export function seam(t: Body, a: Body, kind: HitKind, out: Seam = {} as Seam): Seam {
  const rx = -t.fz, rz = t.fx, dx = a.x - t.x, dz = a.z - t.z;
  const along = (dx * t.fx + dz * t.fz) / t.hl, across = (dx * rx + dz * rz) / t.hw;
  const end = kind === 'rear' || kind === 'headon' || (kind !== 'pit' && kind !== 'tbone' && kind !== 'side' && Math.abs(along) > Math.abs(across));
  const side = across < 0 ? -1 : 1;
  let l: number, w: number;
  if (end) {
    const e = along < 0 ? -1 : 1;
    l = e * t.hl; w = clamp(across * 0.5, -0.6, 0.6) * t.hw;
    out.nx = -e * t.fx; out.nz = -e * t.fz; out.half = t.hw * 0.95;
  } else {
    l = (kind === 'pit' ? clamp(along * 0.6, -0.85, -0.5) : clamp(along * 0.7, -0.7, 0.7)) * t.hl; w = side * t.hw;
    out.nx = -side * rx; out.nz = -side * rz; out.half = Math.min(1.3, t.hl * (kind === 'pit' ? 0.3 : 0.5));
  }
  out.x = t.x + t.fx * l + rx * w; out.z = t.z + t.fz * l + rz * w;
  out.side = side; out.along = along;
  return out;
}

export interface Plume { steam: number; grey: number; dark: number }

export function plume(integrity: number, electric = false, out: Plume = { steam: 0, grey: 0, dark: 0 }): Plume {
  const i = clamp(integrity);
  out.steam = electric ? 0 : ramp(0.85, 0.55, i) * (1 - ramp(0.45, 0.25, i));
  out.grey = ramp(electric ? 0.8 : 0.62, 0.4, i) * (1 - ramp(0.3, 0.12, i));
  out.dark = ramp(0.35, 0.05, i);
  return out;
}

export function covered(health: number, electric = false, out: Plume = { steam: 0, grey: 0, dark: 0 }): Plume {
  const hp = (Number.isFinite(health) ? health : 100) / 100;
  out.steam = electric || hp >= 0.5 ? 0 : (0.5 + 0.5 * ramp(0.5, 0.42, hp)) * (1 - ramp(0.36, 0.2, hp));
  const smoke = hp >= 0.5 || (!electric && hp > 0.44) ? 0 : 0.3 + 0.7 * ramp(0.45, 0.05, hp);
  out.grey = smoke; out.dark = smoke * ramp(0.4, 0.15, hp);
  return out;
}

export function scrub(t: Body, spin: number) {
  const cross = Math.abs(t.vz * t.fx - t.vx * t.fz), swing = Math.abs(spin) * t.hl * 0.62;
  return ramp(1.2, 7, Math.max(cross, swing));
}

export type Ground = 'hard' | 'soft' | 'water' | 'snow';
export function groundOf(key: string | undefined, snow = 0): Ground {
  if (key === 'water') return 'water';
  if (snow > 0.4 || key === 'snow') return 'snow';
  return key && /^(grass|dirt|ground|earth|soil|mud|gravel|unpaved|sand|mulch|woodchips|bark)$/.test(key) ? 'soft' : 'hard';
}

export const notch = (hold: number) => Math.min(3, Math.floor(clamp(hold) * 4 + 1e-6));

export function title(name: string | undefined, v: Vehicle) {
  const n = (typeof name === 'string' ? name.trim() : '').replace(/^the\s+/i, '');
  const s = n || v.name || v.kind || 'Suspect';
  return s[0].toUpperCase() + s.slice(1);
}

export type Tone = 'good' | 'gold' | 'cool' | 'bad' | 'plain';
export interface Call { text: string; note: string; tone: Tone;   rank: number }

const HIT_WORD: Record<HitKind, string> = { rear: 'Rear-ended', side: 'Sideswipe', tbone: 'T-bone!', headon: 'Head-on!', pit: 'PIT!' };
const loss = (d: number) => (d >= 0.01 ? `−${Math.round(d * 100)}%` : '');

export function hitCall(role: Role, kind: HitKind, damage: number): Call {
  const big = kind === 'tbone' || kind === 'headon';
  return { text: HIT_WORD[kind] ?? 'Hit', note: loss(damage), tone: role === 'hunted' ? 'bad' : big ? 'gold' : 'plain', rank: 0 };
}
export function pitCall(role: Role, quality: number, damage = 0): Call {
  if (role === 'hunted') return { text: 'Spun out!', note: 'Steer into the slide', tone: 'bad', rank: 1 };
  return { text: quality >= 0.85 ? 'Perfect PIT!' : 'PIT maneuver!', note: loss(damage) || 'Spun them out', tone: 'gold', rank: 1 };
}
export function recoveredCall(role: Role): Call {
  return role === 'hunted' ? { text: 'Recovered', note: '', tone: 'good', rank: 0 } : { text: 'Back on the run', note: '', tone: 'plain', rank: 0 };
}
export function escapedCall(role: Role): Call {
  return role === 'hunted' ? { text: 'Broke free!', note: '', tone: 'good', rank: 1 } : { text: 'Slipped away', note: '', tone: 'bad', rank: 1 };
}
export function catchCall(role: Role, kind: 'pin' | 'box', note = ''): Call {
  return { text: kind === 'pin' ? 'Pinned!' : 'Boxed in!', note, tone: role === 'hunted' ? 'bad' : 'good', rank: 2 };
}
export function endCall(role: Role, cause: TakedownCause, who: string): Call {
  const hunted = role === 'hunted', tone: Tone = hunted ? 'bad' : 'good';
  switch (cause) {
    case 'pin': case 'box': return catchCall(role, cause, hunted ? 'Nowhere left to go' : `${who} stopped`);
    case 'pit': return { text: 'Disabled', note: hunted ? 'Spun out for good' : 'PIT takedown', tone, rank: 2 };
    case 'wreck': return { text: 'Disabled', note: hunted ? 'Your car has had it' : `${who} stopped`, tone, rank: 2 };
    case 'surrender': return { text: 'Pulled over', note: hunted ? '' : `${who} gave up`, tone, rank: 2 };
    default: { const never: never = cause; void never; return { text: 'Disabled', note: '', tone, rank: 2 }; }
  }
}

export function holdWord(role: Role, kind: 'pin' | 'box', slipping: boolean, done: boolean) {
  if (done) return kind === 'pin' ? 'Pinned' : 'Boxed in';
  if (role === 'hunted') return slipping ? 'Breaking free' : kind === 'pin' ? 'Being pinned' : 'Being boxed in';
  return slipping ? 'Slipping' : kind === 'pin' ? 'Pinning' : 'Boxing in';
}

export const steerFor = (flank: Flank): -1 | 1 => (flank === 'left' ? 1 : -1);
