import { Vector3, type Object3D } from 'three';
import type { Character } from '../../characters/api.ts';
import { RIG, type Rig } from '../mesh.ts';

const TAU = Math.PI * 2;
const SLOT = 10;

export const crankRig = (y: number, z: number): Rig => [0, y, z, RIG.crank];
export const pedalRig = (dy: number, dz: number): Rig => [dy, dz, 0, RIG.pedal];

export const drawnTurn = (dy: number, dz: number) => (1.5 + Math.atan2(-dz, dy) / TAU) % 1;

export function crankRigs(scene: Object3D): { rigs: Map<string, Rig>; rest: number } | null {
  const crank = scene.getObjectByName('crank');
  if (!crank) return null;
  scene.updateMatrixWorld(true);
  const c = crank.getWorldPosition(new Vector3()), rigs = new Map<string, Rig>([['crank', crankRig(c.y, c.z)]]);
  let rest = NaN;
  crank.traverse((o) => {
    if (o.name !== 'pedal_r' && o.name !== 'pedal_l') return;
    const p = o.getWorldPosition(new Vector3()).sub(c);
    if (Math.hypot(p.y, p.z) < 0.05) return;
    rigs.set(o.name, pedalRig(p.y, p.z));
    if (o.name === 'pedal_r') rest = drawnTurn(p.y, p.z);
    else if (Number.isNaN(rest)) rest = drawnTurn(-p.y, -p.z);
  });
  return Number.isNaN(rest) ? null : { rigs, rest };
}

const turned = new WeakMap<object, number>();

export function turnCranks(v: { model: { cranks?: number }; rider: Character | null }, batches: readonly { amend(slot: number, value: number): void }[]) {
  const rest = v.model.cranks;
  if (rest === undefined) return;
  const now = v.rider?.crankTurn?.() ?? -1;
  if (now >= 0) turned.set(v, ((now - rest + 2) % 1) * TAU);
  const a = turned.get(v);
  if (a) for (const b of batches) b.amend(SLOT, a);
}
