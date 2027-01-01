
import * as THREE from 'three/webgpu';
import type { Opening } from './door-geom.ts';
import type { Side, View } from './door-view.ts';

const PAST = 0.35;
const NEAR = 8;

export const tagged = (o: THREE.Object3D) => {
  for (let n: THREE.Object3D | null = o, i = 0; n && i < 4; n = n.parent, i++) if (n.userData?.walkinSteps === true) return true;
  return false;
};

export type Gate = Opening & { flight?: number };

const box = new THREE.Box3();

export function sideFor(o: THREE.Object3D, g: Gate | undefined): Side | undefined {
  const geo = (o as THREE.Mesh).geometry;
  if (!g || !geo) return undefined;
  if (!geo.boundingBox) geo.computeBoundingBox();
  box.copy(geo.boundingBox!).applyMatrix4(o.matrixWorld);
  if (box.isEmpty()) return undefined;
  const cx = (box.min.x + box.max.x) / 2 - g.x, cz = (box.min.z + box.max.z) / 2 - g.z, hx = (box.max.x - box.min.x) / 2, hz = (box.max.z - box.min.z) / 2;
  const mid = cx * g.nx + cz * g.nz, s = cz * g.nx - cx * g.nz, c = Math.abs(g.nx), n = Math.abs(g.nz);
  const k = c * c - n * n, half = Math.abs(k) > 0.3 ? Math.max(0, (c * hx - n * hz) / k) : Math.min(hx, hz);
  if (Math.abs(mid) > NEAR || Math.abs(s) > NEAR) return undefined;
  if (g.flight !== undefined && g.flight < 0 && mid < PAST) return 'inside';
  if (o.userData.walkinLook === 'in') return 'inside';
  if (o.userData.walkinLook !== 'out' && mid < 0.05 && mid + half <= PAST + 0.15) return 'inside';
  return 'twice';
}

export function drawSteps(v: View, gate: () => Gate | null | undefined = () => null, street?: Street | null) {
  const S = v.spec, seen = new WeakMap<THREE.Object3D, { g: THREE.BufferGeometry; at: Gate; side: Side | undefined }>();
  const count = { inside: 0, twice: 0 };
  let fixed: Gate | null = null;
  const where = (o: THREE.Object3D): Side | undefined => {
    const geo = (o as THREE.Mesh).geometry, had = seen.get(o);
    let g = gate() ?? fixed;
    if (!g) { const q = S.openings?.[0]; if (!q) return undefined; g = { x: q.x, y: q.y, z: q.z, nx: q.nx, nz: q.nz, hw: q.hw, hh: q.hh, deep: q.deep }; }
    fixed = g;
    if (had && had.g === geo && had.at === g) return had.side;
    const side = sideFor(o, g);
    seen.set(o, { g: geo, at: g, side });
    if (side === 'inside' || side === 'twice') { count[side]++; o.userData.walkinRest = true; }
    if (side === 'twice' && o.visible) street?.add(o);
    return side;
  };
  const elsewhere = (root: THREE.Object3D): Side | undefined => (S.interior === root || (Array.isArray(S.interior) && S.interior.includes(root)) ? 'inside' : undefined);
  const was = S.side;
  S.side = (o: THREE.Object3D, root: THREE.Object3D, clear: boolean): Side | undefined => (street && root === street.root ? 'none' : root.name === 'world:under' ? 'inside' : tagged(o) ? where(o) ?? elsewhere(root) : undefined) ?? was?.(o, root, clear);
  return count;
}

type Any = any;

interface Frame { view: View; eye: string; split: boolean; onto: unknown; movers: ((root: THREE.Object3D) => boolean) | null }

const shown = (o: THREE.Object3D | null, scene: THREE.Object3D) => { for (; o; o = o.parent) { if (!o.visible) return false; if (o === scene) return true; } return false; };

export class Street {
  readonly root = new THREE.Group();
  private twins = new Map<THREE.Mesh, THREE.Mesh>();
  private scene: THREE.Object3D;
  private on = false;
  readonly stats = { twins: 0, frames: 0 };

  constructor(scene: THREE.Object3D) {
    this.scene = scene;
    this.root.name = 'doorsteps:street'; this.root.userData.walkinOutside = true; this.root.visible = false;
    this.root.matrixAutoUpdate = false;
  }

  add(o: THREE.Object3D) {
    const m = o as THREE.Mesh, mat = m.material as THREE.Material;
    if (!m.isMesh || this.twins.has(m) || !mat || mat.transparent || !m.geometry.attributes.normal) return;
    const t = new THREE.Mesh(m.geometry, mat);
    t.name = m.name; t.matrixAutoUpdate = false; t.matrix.copy(m.matrixWorld); t.matrixWorld.copy(m.matrixWorld);
    t.castShadow = false; t.receiveShadow = m.receiveShadow; t.raycast = () => {};
    t.userData.noOcclude = true;
    this.twins.set(m, t); this.root.add(t); t.updateMatrixWorld(true);
    if (!this.root.parent) this.scene.add(this.root);
    this.stats.twins = this.twins.size;
  }

  readonly hook = {
    begin: (f: Frame) => {
      this.on = false;
      if (!this.twins.size) return;
      const S = f.view.spec as Any;
      this.on = f.eye === 'outside' && f.split && !!f.onto && (S.fade ?? 1) < 1;
      if (this.on) {
        for (const [m, t] of this.twins) { t.visible = shown(m, this.scene); if (t.material !== m.material) t.material = m.material; }
        const was = f.movers;
        f.movers = (r) => r === this.root || !!was?.(r);
        this.stats.frames++;
      }
      this.root.visible = this.on;
    },
    end: () => { this.root.visible = false; this.on = false; },
  };

  clear() { this.root.clear(); this.root.removeFromParent(); this.root.visible = false; this.twins.clear(); this.on = false; }
}
