import { Vector3 } from 'three/webgpu';
import type { V3 } from '../../../core/physics.ts';
import { lastPose } from '../../characters/animseat/thrown.ts';
import type { Character } from '../../characters/api.ts';
import { CHEST, HEAD } from '../../characters/rig.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { Car } from '../vehicle.ts';

const j = new Vector3(), o = new Vector3();

export function riderPoint(v: Car, who: Character | null, actor: Actor | undefined, zone: 'head' | 'body', out: V3): V3 {
  if (who?.object) {
    const obj = who.object;
    obj.updateWorldMatrix(true, false);
    const pose = lastPose(obj);
    if (pose) {
      const R = pose.rig, c = Math.cos(pose.yaw), s = Math.sin(pose.yaw);
      switch (zone) {
        case 'head': { const h = R.rest[HEAD]; R.carry(HEAD, 0, h.y + 0.02, h.z - 0.04, j); break; }
        case 'body': { const k = R.rest[CHEST]; R.carry(CHEST, 0, k.y + 0.02, k.z - 0.04, j); break; }
        default: { const never: never = zone; return never; }
      }
      const x = j.x * c + j.z * s, z = j.z * c - j.x * s;
      j.x = x; j.z = z;
      j.applyMatrix4(obj.matrixWorld);
      o.setFromMatrixPosition(obj.matrixWorld);
      if (Math.hypot(j.x - o.x, j.z - o.z) < 0.9 && j.y > o.y + 0.3 && j.y < o.y + 2.2) {
        out.x = j.x; out.y = j.y; out.z = j.z;
        return out;
      }
    }
    const e = obj.matrixWorld.elements, k = (who.height || 1.75) / 1.75, seated = v.model?.anim !== 'ride_stand';
    const ahead = seated ? (zone === 'head' ? 0.25 : 0.15) : 0.08;
    out.x = e[12] - e[8] * ahead; out.z = e[14] - e[10] * ahead;
    out.y = e[13] + (zone === 'head' ? 1.52 : 1.25) * k;
    return out;
  }
  if (actor) {
    const p = actor.position, ahead = zone === 'head' ? 0.2 : 0.12;
    out.x = p.x - Math.sin(actor.yaw) * ahead; out.z = p.z - Math.cos(actor.yaw) * ahead;
    out.y = p.y + (zone === 'head' ? 1.52 : 1.25);
    return out;
  }
  const ahead = -(v.seat?.z ?? 0.2) + (zone === 'head' ? 0.25 : 0.15);
  out.x = v.position.x - Math.sin(v.yaw) * ahead; out.z = v.position.z - Math.cos(v.yaw) * ahead;
  out.y = v.position.y + (zone === 'head' ? 1.55 : 1.28);
  return out;
}

export function frameEdge(v: Car, x: number, z: number, dx: number, dz: number) {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), ox = x - v.position.x, oz = z - v.position.z;
  const lx = ox * c - oz * s, lz = ox * s + oz * c, ux = dx * c - dz * s, uz = dx * s + dz * c;
  const w = v.size.x / 2, l = v.size.z / 2;
  if (Math.abs(lx) > w || Math.abs(lz) > l) return 0;
  const tx = Math.abs(ux) < 1e-5 ? Infinity : (Math.sign(ux) * w - lx) / ux;
  const tz = Math.abs(uz) < 1e-5 ? Infinity : (Math.sign(uz) * l - lz) / uz;
  return Math.max(0, Math.min(tx, tz));
}
