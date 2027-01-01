import type * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { EyeView } from './api.ts';

interface Sitter { character?: { object?: THREE.Object3D; m?: { anim?: { anim?: string } } }; performing?: string | null; mode?: string; dead?: boolean; wipingOut?: boolean }
export interface Newer { cabin?: { view?: string | null }; hood?: { on?: boolean };   lead?: unknown }

const SITS = /^(sit|seated|lounge|recline)(_|$)/;
const NEAR = 1.2;

export const twoWheels = (v: Pick<Vehicle, 'kind'>) => v.kind === 'bike' || v.kind === 'scooter';

export function sitting(ctx: Ctx) {
  const P = ctx.services.player as Sitter | undefined;
  if (!P || P.dead || (P.mode !== 'locked' && !P.performing)) return false;
  const a = P.character?.m?.anim?.anim ?? P.performing ?? '';
  return SITS.test(a);
}

export function aboard(v: Vehicle, mode: string, view: number, seated: boolean, blend: number, r: Newer): EyeView {
  if (seated) return 'drive';
  if (mode !== 'drive' || view !== 1 || !twoWheels(v)) return 'off';
  return blend < 0.5 || r.hood?.on ? 'off' : 'ride';
}

export const inCabin = (r: Newer & { subject: Vehicle | null }): EyeView => (r.subject && (r.cabin?.view ?? 'seat') === 'seat' ? 'seat' : 'off');

export function shown(ctx: Ctx, view: EyeView, at: THREE.Vector3): EyeView {
  if (view === 'off') return view;
  const P = ctx.services.player as Sitter | undefined;
  if (!P) return view;
  if (P.dead || P.wipingOut) return 'off';
  if (view !== 'foot' && view !== 'seat') return view;
  const o = P.character?.object, c = ctx.camera.position;
  if (o?.visible) return 'off';
  if (Math.hypot(c.x - at.x, c.z - at.z) < NEAR) return view;
  return view === 'seat' && o && Math.hypot(c.x - o.position.x, c.z - o.position.z) < NEAR ? view : 'off';
}
