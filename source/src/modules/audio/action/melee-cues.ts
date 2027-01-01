import { clamp } from '../dsp.ts';
import type { Surface } from '../library.ts';
import { groundOf, scuffOf, type Cue } from './model.ts';

export type MeleeMoment = 'swing' | 'windup' | 'hit' | 'block' | 'dodge' | 'evade' | 'miss' | 'stagger' | 'knockdown';
export interface MeleeBeat {
  move: MeleeMoment; weight: number; heavy: boolean;
  lead?: number;
  body?: boolean;
  taken?: boolean;
  accent?: boolean;
  tone?: number;
}
export interface MeleePayload {
  by?: string; strength?: number; move?: string; heavy?: boolean; impact?: number; seconds?: number;
  outcome?: string; zone?: string; counter?: boolean; clean?: boolean; ko?: boolean;
}
export const MELEE_EVENTS: Record<string, MeleeMoment> = {
  'melee:swing': 'swing', 'melee:windup': 'windup', 'melee:hit': 'hit', 'melee:miss': 'miss', 'melee:dodge': 'dodge',
  'melee:evade': 'evade', 'melee:knockdown': 'knockdown', 'melee:ko': 'knockdown',
};

const BLOWS: Record<string, readonly [number, number, boolean]> = {
  jab: [0.35, 1.08, false], cross: [0.45, 1, false], hook: [0.55, 0.95, false], body: [0.5, 0.95, true],
  uppercut: [0.9, 0.98, false], overhand: [0.9, 0.94, false], haymaker: [1, 0.9, false],
};
export const heavyAt = (weight: number) => weight >= 0.7;
export const FALL = 0.58;
const SWISH = 0.06, HEAVE = 0.13;

export function beatOf(event: string, p: MeleePayload): MeleeBeat | null {
  if (!Object.hasOwn(MELEE_EVENTS, event)) return null;
  const blow = p.move && Object.hasOwn(BLOWS, p.move) ? BLOWS[p.move] : undefined, fought = event === 'melee:swing' || event === 'melee:hit' || event === 'melee:windup';
  let move = MELEE_EVENTS[event];
  const weight = Number.isFinite(p.strength) ? clamp(p.strength!) : typeof p.heavy === 'boolean' ? (p.heavy ? 0.85 : 0.35) : (fought && blow?.[0]) || 0.5;
  const heavy = typeof p.heavy === 'boolean' ? p.heavy : heavyAt(weight);
  const b: MeleeBeat = { move, weight, heavy, taken: p.by === 'opponent' && (fought || move === 'miss') };
  if (move === 'hit' && /^block/.test(p.outcome ?? '')) move = b.move = 'block';
  if (fought) { b.tone = blow?.[1] ?? 1; b.body = p.zone ? p.zone === 'body' : !!blow?.[2]; }
  if (move === 'swing') b.lead = clamp(Number.isFinite(p.impact) ? p.impact! : 0.1, 0, 1.5);
  if (move === 'windup') b.lead = clamp(Number.isFinite(p.seconds) ? p.seconds! : 0.45, 0.2, 1.5);
  if (move === 'knockdown') { b.lead = FALL; b.accent = !!p.ko || event === 'melee:ko'; b.taken = p.by === 'opponent'; }
  if (move === 'hit') b.accent = !!p.counter || /^(ko|knock)/.test(p.outcome ?? '');
  if (move === 'evade') b.accent = !!p.clean;
  return b;
}

const some = (l: (Cue | false | undefined)[]) => l.filter((c): c is Cue => !!c && c.volume > 0.03 && !!c.name);

export function meleeCues(b: MeleeBeat, floor: Surface, bare: boolean, detail = true): Cue[] {
  const { move, weight: w, heavy, accent } = b, sc = scuffOf(floor), g = groundOf(floor);
  const light = 0.6 + w * 0.5, low = (1.08 - w * 0.18) * (b.tone ?? 1);
  switch (move) {
    case 'swing': {
      const at = (peak: number) => Math.max(0, (b.lead ?? 0) - peak);
      return some([bare && { name: 'swing', volume: (b.taken ? 0.6 : 0.7) + w * 0.4, pitch: low, delay: at(SWISH) },
        heavy ? { name: 'melee_heave', volume: light, delay: at(HEAVE) } : bare && detail && { name: 'melee_swish', volume: light * 0.8, pitch: low, delay: at(SWISH) },
        { name: 'body_rustle', volume: 0.7 + w * 0.4, pitch: 1.1 - w * 0.15 }, heavy && detail && { name: sc, volume: 0.6, pitch: 1.1 }]);
    }
    case 'windup': return some([{ name: 'melee_brace', volume: 0.8 + w * 0.5, pitch: clamp(0.42 / (b.lead ?? 0.45), 0.85, 1.2) }]);
    case 'hit': {
      const dull = b.body || b.taken;
      return some([bare && { name: heavy ? 'punch_heavy' : 'punch', volume: heavy ? 0.6 + w * 0.15 : b.taken ? 0.75 : 0.75 + w * 0.4, pitch: (b.tone ?? 1) * (b.taken ? 0.86 : b.body ? 0.92 : 1.03) },
        { name: 'melee_snap', volume: (0.5 + w * 0.4) * (dull ? 0.6 : 1) * (accent ? 1.1 : 1), pitch: low },
        { name: dull ? 'melee_body' : 'melee_knock', volume: 0.6 + w * 0.4, pitch: low },
        (heavy || accent || (detail && w > 0.35)) && { name: 'melee_weight', volume: heavy ? 0.5 + w * 0.4 : accent ? 0.55 : w * 0.65, delay: 0.008 },
        detail && (heavy || accent) && { name: 'body_rustle', volume: 0.8, delay: 0.04 }]);
    }
    case 'block': return some([{ name: 'melee_guard', volume: 0.8 + w * 0.5, pitch: low }, { name: 'melee_knock', volume: 0.4 + w * 0.4, pitch: 0.85, delay: 0.006 },
      heavy && { name: 'melee_weight', volume: w * 0.5 }, heavy && detail && { name: sc, volume: 0.7, pitch: 0.9, delay: 0.05 }]);
    case 'dodge': return some([{ name: 'melee_dodge', volume: light }, { name: sc, volume: 0.5 + w * 0.4 }, heavy && detail && { name: 'body_rustle', volume: 0.8, delay: 0.08 }]);
    case 'evade': return some([accent ? { name: 'melee_slip', volume: 0.9 } : { name: 'melee_swish', volume: 0.8, pitch: 0.85 }]);
    case 'miss': return some([{ name: heavy && sc ? sc : 'body_rustle', volume: 0.4 + w * 0.3, delay: 0.08 }]);
    case 'stagger': return some([{ name: 'stumble_steps', volume: 0.6 + w * 0.5, delay: 0.1 }, { name: sc, volume: 0.5 + w * 0.4, pitch: 0.85, delay: 0.06 }]);
    case 'knockdown': {
      const at = b.lead ?? FALL, dull = g === 'soft' || g === 'carpet' || g === 'water';
      return some([{ name: 'body_rustle', volume: 0.9, delay: 0.08 }, { name: 'melee_floor', volume: (0.7 + w * 0.35) * (dull ? 0.75 : 1), pitch: dull ? 0.9 : 1, delay: at },
        { name: 'body_fall', volume: (0.6 + w * 0.3) * (dull ? 0.7 : 1), delay: at }, accent && { name: 'melee_weight', volume: 0.6, delay: at },
        detail && { name: sc, volume: 0.8, pitch: 0.75, delay: at + 0.05 }]);
    }
    default: { const never: never = move; throw new Error(never); }
  }
}
export const meleeMove = (move: MeleeMoment, weight: number, s: Surface, bare = true, more: Partial<MeleeBeat> = {}) => meleeCues({ move, weight, heavy: heavyAt(weight), ...more }, s, bare);
