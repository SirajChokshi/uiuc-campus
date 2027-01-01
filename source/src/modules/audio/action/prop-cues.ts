import { clamp, lerp, smoothstep } from '../dsp.ts';
import type { Surface } from '../library.ts';
import { groundOf, scuffOf, type Cue } from './model.ts';

export type PropVoice = 'sign' | 'board' | 'post' | 'iron' | 'box' | 'frame' | 'plastic' | 'timber' | 'chain' | 'stone';
export interface PropLook { id?: string; kind?: string; material?: string; mass?: number; post?: boolean }
export interface Toppling { voice: PropVoice;   k: number; weight: number; post: boolean; fall: number }

const wood = /wood|timber|plank/, chain = /chain|wire|fence/;
const usual = (kind: string) => (wood.test(kind) || /picnic|chair|library/.test(kind) ? 'wood' : /(^|_)(bin|cone)(_|$)|trash/.test(kind) ? 'plastic' : 'metal');

export function voiceOf({ kind = '', material, mass = 80, post }: PropLook): PropVoice {
  kind = String(kind).toLowerCase();
  const made = material || usual(kind);
  if (made === 'plastic') return 'plastic';
  if (made === 'wood') return 'timber';
  if (made === 'stone') return 'stone';
  if (chain.test(kind)) return 'chain';
  if (/guide_sign|building_sign|notice|board|kiosk/.test(kind)) return 'board';
  if (/sign/.test(kind)) return 'sign';
  if (/hydrant|drinking|bollard/.test(kind)) return 'iron';
  if (/mail|bin|box|drop|pay_station|cabinet|container/.test(kind)) return 'box';
  if (/meter|post|pole/.test(kind)) return 'post';
  if (/bench|table|picnic|chair|rack|grill|repair/.test(kind)) return 'frame';
  if (mass >= 150) return 'iron';
  return post ? (mass >= 100 ? 'box' : 'post') : mass >= 100 ? 'box' : 'frame';
}

const BLOW: Record<PropVoice, [string, number]> = {
  sign: ['prop_sign', 1], board: ['prop_sign', 0.78], post: ['prop_post', 1], iron: ['prop_iron', 1], box: ['prop_box', 1], frame: ['prop_frame', 1],
  plastic: ['prop_bin', 1], timber: ['prop_timber', 1], chain: ['prop_chain', 1], stone: ['hit_masonry', 1.1],
};
const DOWN: Record<PropVoice, [string, number]> = {
  sign: ['topple_plate', 1], board: ['topple_plate', 0.8], post: ['topple_clang', 1.1], iron: ['topple_iron', 1], box: ['topple_clang', 0.85], frame: ['topple_clang', 1],
  plastic: ['topple_bin', 1], timber: ['topple_planks', 1], chain: ['topple_clang', 1.2], stone: ['topple_iron', 1.15],
};
export const PROP_SOUNDS = [...new Set([...Object.values(BLOW), ...Object.values(DOWN)].map((v) => v[0]).concat(['prop_snap', 'hit_plastic', 'hit_mass', 'hit_cabin', 'touchdown_soft']))];

export function toppling(p: PropLook, speed: number): Toppling {
  const voice = voiceOf(p), mass = clamp(p.mass || 80, 25, 190), weight = (mass - 25) / 165;
  const post = p.post ?? (voice === 'sign' || voice === 'board' || voice === 'post' || voice === 'chain');
  const sp = clamp(speed || 8, 3, 60);
  const fall = post ? clamp(2.4 / sp, 0.15, 0.5) : 0.15 + (2 * clamp(sp * 0.14, 0.8, 3)) / 9.81;
  return { voice, weight, post, fall, k: clamp(smoothstep(3, 24, sp) * 0.75 + weight * 0.35) };
}

const some = (l: (Cue | false)[]) => l.filter((c): c is Cue => !!c && c.volume > 0.05 && !!c.name);
export function blowCues({ voice, k, weight, post }: Toppling, car: boolean, cabin: number, detail: boolean): Cue[] {
  const [name, p] = BLOW[voice], pitch = p * lerp(1.08, 0.9, weight);
  return some([{ name, volume: 0.65 + k * 0.6, pitch, force: true },
    post && voice !== 'timber' && detail && { name: 'prop_snap', volume: 0.3 + k * 0.5 },
    car && detail && voice !== 'plastic' && { name: 'hit_plastic', volume: 0.3 + k * 0.4, pitch: 1.05, delay: 0.01 },
    weight > 0.4 && { name: 'hit_mass', volume: k * weight * 1.2, pitch: 1.15 },
    { name: 'hit_cabin', volume: cabin * k * 0.6 }]);
}
export function downCues({ voice, k, weight }: Toppling, floor: Surface, detail: boolean): Cue[] {
  const g = groundOf(floor), [name, p] = DOWN[voice];
  if (g === 'water') return [{ name: 'splash_big', volume: 0.5 + k * 0.5 }];
  const hard = g === 'hard';
  return some([{ name, volume: (0.6 + k * 0.6) * (hard ? 1 : 0.7), pitch: p * lerp(1.06, 0.92, weight) * (hard ? 1 : 0.92), force: true },
    !hard && { name: 'touchdown_soft', volume: 0.6 + weight, pitch: 0.8 },
    detail && k > 0.3 && { name: scuffOf(floor), volume: 0.5 + k * 0.6, pitch: 0.7, delay: 0.08 }]);
}
