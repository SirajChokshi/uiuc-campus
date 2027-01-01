import type { Object3D, Scene } from 'three/webgpu';
import { throwFrom } from '../../characters/animseat/thrown.ts';
import type { Character } from '../../characters/api.ts';
import { coverTheftOff } from '../peaceful-cover/off.ts';

const SETTLE = 0.22;

const shoved = new WeakSet<Character>();

export function shove(c: Character) { if (!coverTheftOff()) shoved.add(c); }

export function shovedAlong(c: Character, u: number, usual: number) {
  if (coverTheftOff()) return usual;
  if (!shoved.has(c)) return usual;
  return 0.65 * u * u * (3 - 2 * u) + 0.35 * usual;
}

export function stumbleOn(c: Character, t: number, total: number, dt: number) {
  if (coverTheftOff()) return false;
  if (!shoved.has(c)) return false;
  if (t >= total - SETTLE) c.play('idle');
  c.update(dt);
  return true;
}

export const keepsPose = (c: Character) => !coverTheftOff() && shoved.has(c);

export function handOn(c: Character, scene: Scene, at: { x: number; z: number }) {
  if (coverTheftOff()) return;
  if (!shoved.has(c)) return;
  const next = scene.children.find((b: Object3D) => b !== c.object && b.name === 'character' && Math.abs(b.position.x - at.x) < 0.05 && Math.abs(b.position.z - at.z) < 0.05);
  if (next) { c.object.updateWorldMatrix(true, false); throwFrom(next, c.object); }
}
