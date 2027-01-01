import * as THREE from 'three/webgpu';
import type { Character } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';

const SCALE = 0.78;
const BACK = new THREE.Vector3(0, 1.22, 0.235);

export function wearOnRide(pack: THREE.Object3D, v: Vehicle) {
  const rider = (v as Vehicle & { rider?: Character | null }).rider, body = rider?.object;
  if (!rider?.wear || !body || body.parent !== v.object) return false;
  if (pack.parent !== body) {
    body.add(pack);
    pack.position.set(0, (v.seat?.y ?? 0.95) - body.position.y + 0.32, 0.2);
    pack.rotation.set(0, 0, 0);
    rider.wear(pack, BACK);
  }
  pack.scale.setScalar(SCALE);
  return true;
}
