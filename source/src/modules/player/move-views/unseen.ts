import { eyesOf } from '../firstperson/index.ts';
import { nextWhileHeld } from '../move-keep/held.ts';

interface P3 { x: number; y: number; z: number }
interface Rig {
  ctx: { camera: { position: P3 }; services: { player?: { dead?: boolean; mode?: string } } };
  director: { active: boolean; weight: number };
  zoom: { foot: number };
  indoors: boolean;
  indoorCam?: { first: boolean };
}

const AWAY = 1;
const left = new WeakMap<object, P3>();

export function noteLens(rig: object) {
  const p = (rig as Rig).ctx.camera.position, at = left.get(rig);
  if (at) { at.x = p.x; at.y = p.y; at.z = p.z; } else left.set(rig, { x: p.x, y: p.y, z: p.z });
}

function taken(r: Rig) {
  const at = left.get(r), p = r.ctx.camera.position;
  return !!at && r.ctx.services.player?.mode === 'locked' && Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z) > AWAY;
}

export function spentUnseen(rig: object, mode: string) {
  if (mode !== 'foot') return false;
  const r = rig as Rig, filmed = r.director.active || r.director.weight > 0.5;
  if (r.indoors && r.indoorCam) return !r.indoorCam.first && (filmed || !!r.ctx.services.player?.dead);
  const { choice } = eyesOf(rig);
  if (choice.outdoors || !(filmed || taken(r))) return false;
  r.zoom.foot = nextWhileHeld(choice, r.zoom.foot, true);
  return true;
}
