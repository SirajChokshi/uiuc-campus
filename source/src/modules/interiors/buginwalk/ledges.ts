import { yawForward } from '../../../core/geo.ts';
import type { Physics, RAPIER } from '../../../core/physics.ts';
import { ledges } from '../../player/buginwalk/ledge.ts';
import { locate, type HeroSpec } from '../hero-spec.ts';

export function doorway(spec: HeroSpec, x: number, y: number, z: number) {
  for (const e of spec.exits) {
    const dx = x - e.at.at[0], dz = z - e.at.at[1];
    if (Math.abs(dx) + Math.abs(dz) > 12 + e.width || Math.abs(y - e.at.y) > 1) continue;
    const [fx, fz] = yawForward(e.at.yaw), out = dx * fx + dz * fz;
    if (out > -1 && out < 4 && Math.abs(dz * fx - dx * fz) < e.width / 2 + 1 && !locate(spec, x, y, z).r) return true;
  }
  return false;
}

export function keepOffLedges(ph: Physics, spec: HeroSpec): () => void {
  const mine = { own: (c: RAPIER.Collider) => { const t = ph.tagOf(c); return t?.kind === 'interior' && t.id === spec.b.id; }, out: (x: number, y: number, z: number) => doorway(spec, x, y, z) };
  ledges.set(ph, mine);
  return () => { if (ledges.get(ph) === mine) ledges.delete(ph); };
}
