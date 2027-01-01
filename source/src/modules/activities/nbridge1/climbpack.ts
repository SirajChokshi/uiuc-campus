import * as THREE from 'three/webgpu';
import type { PlayerService } from '../../player/api.ts';

type Climber = PlayerService & {   climbAt?: number };

const BACK = new THREE.Vector3(0, 1.17, 0.225);
const STOW = 0.1, STOWED = 0.4;

const straps = new WeakMap<THREE.Object3D, THREE.Group>();
const easing = new WeakMap<THREE.Object3D, { by: THREE.Vector3; t: number; fresh: boolean }>();
const EASE = 0.25;

const ease = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

export const shownAt = (seated: number) => 1 - ease((seated - STOW) / (STOWED - STOW));

export function packOnClimb(pack: THREE.Object3D, P: Climber) {
  const ch = P.character, body = ch?.object, way = P.boarding;
  let strap = straps.get(pack);
  if (!way || !body || !ch.wear || (P.vehicle && (P.vehicle.kind === 'bike' || P.vehicle.kind === 'scooter'))) {
    if (strap) {
      const by = strap.position.clone();
      const keep = !P.vehicle && strap.parent === body && pack.visible;
      unstrap(pack);
      if (keep) easing.set(pack, { by, t: 0, fresh: true });
    }
    return false;
  }
  if (!strap || strap.parent !== body) {
    strap?.removeFromParent(); easing.delete(pack);
    strap = new THREE.Group();
    strap.position.copy(BACK);
    body.add(strap); strap.add(pack);
    pack.position.set(0, 0, 0); pack.rotation.set(0, 0, 0);
    ch.wear(strap, BACK);
    straps.set(pack, strap);
  }
  const at = Math.min(1, Math.max(0, P.climbAt ?? 1)), k = shownAt(way === 'enter' ? at : 1 - at);
  pack.visible = k > 0.02;
  pack.scale.setScalar(Math.max(0.01, 0.78 * ((ch.height || 1.75) / 1.78) * k));
  return true;
}

export function unstrap(pack: THREE.Object3D | undefined) {
  const strap = pack && straps.get(pack);
  if (!pack || !strap) return;
  straps.delete(pack); pack.removeFromParent(); strap.removeFromParent(); pack.visible = true;
}

export function settlePack(pack: THREE.Object3D, dt: number) {
  const e = easing.get(pack);
  if (!e) return;
  if (e.fresh) { e.fresh = false; e.by.sub(pack.position); if (e.by.length() > 0.6) e.by.set(0, 0, 0); }
  e.t += dt;
  if (e.t >= EASE) { easing.delete(pack); return; }
  pack.position.addScaledVector(e.by, 1 - ease(e.t / EASE));
}
