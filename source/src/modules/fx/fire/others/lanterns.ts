import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../../core/types.ts';
import { fireOf, type Fire, type FireService } from '../api.ts';
import { shownIn } from './indoor.ts';
import { otherFire } from './light.ts';

interface Lamp { o: THREE.Object3D; lamp?: THREE.MeshStandardNodeMaterial }
interface Kit<K extends string, A extends unknown[]> { make(kind: K, ...a: A): Lamp }
interface Wick { o: THREE.Object3D; glass: THREE.Mesh; held: THREE.Mesh | null; lamp: THREE.MeshStandardNodeMaterial; fire: Fire | null; full: number; away: number; seen: boolean }

const wicks = new Set<Wick>(), byLamp = new WeakMap<THREE.Material, Wick>(), v = new THREE.Vector3(), size = new THREE.Vector3();
const GUST = { x: 3, y: 0, z: 1 };
let watching = false;

export function watchLanterns<K extends string, A extends unknown[]>(kit: Kit<K, A>) {
  if (watching) return;
  watching = true;
  const make = kit.make;
  kit.make = function (kind, ...a) {
    const p = make.call(this, kind, ...a);
    if (p.lamp && (kind === 'hand' || kind === 'post' || kind === 'shrine')) addWick(p.o, p.lamp, kind === 'hand' ? 2.5 : 5);
    return p;
  };
}

function addWick(o: THREE.Object3D, lamp: THREE.MeshStandardNodeMaterial, full: number) {
  const glass = o.children.find((c) => (c as THREE.Mesh).material === lamp) as THREE.Mesh | undefined;
  if (!glass) return;
  lamp.transparent = true; lamp.opacity = 0.55; lamp.depthWrite = false; lamp.needsUpdate = true;
  const w: Wick = { o, glass, held: null, lamp, fire: null, full, away: 0, seen: false };
  wicks.add(w);
  byLamp.set(lamp, w);
  o.addEventListener('added', () => { w.away = 0; wicks.add(w); });
  lamp.addEventListener('dispose', () => { w.fire?.stop(true); wicks.delete(w); });
}

export function heldLantern(lamp: THREE.Material, held: THREE.Object3D) {
  const w = byLamp.get(lamp);
  if (w) w.held = (held.children.find((c) => (c as THREE.Mesh).material === lamp) as THREE.Mesh | undefined) ?? null;
}

const glassOf = (w: Wick) => (w.glass.visible || !w.held ? w.glass : w.held);
function footOf(g: THREE.Mesh) {
  if (!g.geometry.boundingBox) g.geometry.computeBoundingBox();
  const b = g.geometry.boundingBox!;
  b.getSize(size);
  return b.getCenter(v).setY(b.min.y + size.y * 0.15).applyMatrix4(g.matrixWorld);
}

export function stepLanterns(fire: FireService, scene: THREE.Object3D, cam: { x: number; z: number }, dt: number) {
  let lit = 0;
  for (const w of wicks) {
    const shown = shownIn(w.o, scene), k = w.lamp.emissiveIntensity / w.full, g = glassOf(w);
    if (shown) { w.seen = true; w.away = 0; } else if (w.seen && (w.away += dt) > 20 && !w.o.parent) { w.fire?.stop(true); w.fire = null; wicks.delete(w); continue; }
    if (shown) g.updateWorldMatrix(true, false);
    footOf(g);
    const on = k > 0.05 && shown && g.visible && Math.hypot(v.x - cam.x, v.z - cam.z) < 40 && ++lit <= 24;
    if (!on) { w.fire?.stop(true); w.fire = null; continue; }
    if (!w.fire?.burning) {
      const wide = size.x * 0.25, tall = size.y * 0.65;
      w.fire = otherFire(fire, 'lantern', (p) => {
        const now = glassOf(w);
        footOf(now);
        p.x = v.x; p.y = v.y; p.z = v.z; p.yaw = 0;
        return w.o.visible && now.visible;
      }, { width: wide, length: wide, height: tall }, { owner: w, floor: v.y - 0.1 });
    }
    w.fire.spec.floor = v.y - 0.1;
    w.fire.heat = Math.min(1, 0.3 + k * 0.8);
  }
}

export function gustEmbers(ctx: Ctx, lantern: THREE.Object3D) {
  const fire = fireOf(ctx);
  if (!fire) return false;
  const f = otherFire(fire, 'ember', (p) => {
    lantern.getWorldPosition(v);
    p.x = v.x; p.y = v.y + 0.1; p.z = v.z; p.yaw = 0;
    return lantern.visible;
  }, { width: 0.04, length: 0.04, height: 0.05 }, { owner: lantern, lease: 0.2, embers: 2.5, lean: GUST, floor: lantern.position.y - 0.5 });
  f.keep();
  return true;
}

export function emberPickup(ctx: Ctx, owner: object, x: number, y: number, z: number) {
  const fire = fireOf(ctx);
  if (!fire) return false;
  let f = fire.of(owner);
  if (!f) f = otherFire(fire, 'ember', { x, y: y - 0.1, z }, { width: 0.08, length: 0.08, height: 0.22 }, { owner, lease: 0.2, floor: y - 1 });
  if (typeof f.spec.pose !== 'function') f.spec.pose.y = y - 0.1;
  f.keep();
  return true;
}

export function clearLanterns() { for (const w of wicks) w.fire = null; }
