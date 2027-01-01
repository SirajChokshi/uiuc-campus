import { rekindle } from '../../traffic/nchase/scene.ts';

interface Burning { burn: number; scorched: boolean }
interface Wreckable { health: number }

const burnt = new WeakSet<object>();
const mended = new WeakSet<object>();

export function markRepaired(v: Wreckable, health: number) {
  if (health <= 0) return;
  rekindle(v);
  if (burnt.has(v)) mended.add(v);
}

export function startsOver(v: Wreckable) {
  if (v.health > 0) {
    if (!burnt.has(v)) return false;
    burnt.delete(v); mended.delete(v);
    rekindle(v);
    return true;
  }
  const again = mended.has(v);
  mended.delete(v); burnt.add(v);
  return again;
}

export function restartBurn(c: Burning | undefined | null) {
  if (!c) return;
  c.burn = 0; c.scorched = false;
}
