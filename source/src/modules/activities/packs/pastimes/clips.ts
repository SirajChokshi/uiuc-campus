import type * as THREE from 'three/webgpu';
import type { V3 } from '../../../../core/physics.ts';
import type { Anim, Character, CharactersService } from '../../../characters/api.ts';

export interface Clip { a: Anim; len: number; hit: number }
type Hands = 'left' | 'right' | 'both';
export type Holder = Character & {
  grab?(point: V3 | (() => V3 | null | undefined) | null, hands?: Hands): void;
  handAnchor?(hands?: Hands): THREE.Object3D;
};

function findClip(chars: CharactersService | undefined, name: string): Clip | null {
  const i = chars?.clipInfo?.(name as Anim);
  return i && i.duration > 0 && !i.loop ? { a: name as Anim, len: i.duration, hit: i.impact ?? i.duration * 0.35 } : null;
}
export const jumpShot = (c?: CharactersService) => findClip(c, 'jump_shot');
export const placeKick = (c?: CharactersService) => findClip(c, 'kick');

export function swing(who: Character, c: Clip, rate = 1) {
  return who.oneShot?.(c.a, { seconds: c.len / rate, upper: false }) ? c.hit / rate : -1;
}
