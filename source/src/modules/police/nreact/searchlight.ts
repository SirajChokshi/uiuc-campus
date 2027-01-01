import { tap } from '../../../cutover/envlink-tap.ts';
import * as THREE from 'three/webgpu';
import { abs, dot, float, length, normalView, positionView, positionViewDirection, pow, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import type { P3 } from '../air/flight.ts';

const UP = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
const GRID = 5;
export const PATCH = 5;

export interface Lit {
  reach(a: P3, b: P3): number;
  ground(x: number, z: number, near: number): number;
}

export class Searchlight {
  readonly group = new THREE.Group();
  readonly end = new THREE.Vector3();
  on = 0;
  private beam: THREE.Mesh;
  private pool: THREE.Mesh;
  private glow = uniform(0);
  private wash = uniform(0);
  private cut = 1;
  private probe = 0;
  private laid = new THREE.Vector3(Infinity, 0, 0);

  constructor() {
    const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false } as const;
    const cone = new THREE.CylinderGeometry(1, 0.03, 1, 32, 1, true).translate(0, 0.5, 0);
    const bm = new THREE.MeshBasicNodeMaterial({ ...add, side: THREE.DoubleSide });
    const core = pow(abs(dot(normalView, positionViewDirection)), float(2));
    const along = float(1).sub(uv().y.mul(0.65)).mul(smoothstep(float(1), float(0.8), uv().y));
    const near = smoothstep(float(4), float(30), length(positionView)).mul(0.7).add(0.3);
    bm.colorNode = vec3(0.92, 0.95, 1).mul(core).mul(along).mul(near).mul(this.glow);
    this.beam = new THREE.Mesh(cone, bm);

    const pm = new THREE.MeshBasicNodeMaterial({ ...add, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    const r = length(uv().sub(0.5)).mul(2);
    const disc = smoothstep(float(0.78), float(0.55), r).mul(float(1).sub(r.mul(0.35))).add(smoothstep(float(1), float(0.3), r).mul(0.25));
    pm.colorNode = vec3(0.95, 0.96, 1).mul(disc).mul(this.wash);
    this.pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, GRID, GRID).rotateX(-Math.PI / 2), pm);
    for (const m of [this.beam, this.pool]) { m.frustumCulled = false; m.renderOrder = 4; this.group.add(m); }
  }

  update(dt: number, lit: boolean, from: P3, to: P3, night: number, world?: Lit) {
    this.on = Math.min(1, Math.max(0, this.on + (lit ? dt : -dt) * 2.5));
    this.group.visible = this.on > 0;
    if (!this.group.visible) return;
    if (world && (this.probe -= dt) <= 0) { this.probe = 0.1; this.cut = world.reach(from, to); }
    this.end.set(from.x + (to.x - from.x) * this.cut, from.y + (to.y - from.y) * this.cut, from.z + (to.z - from.z) * this.cut);
    dir.set(this.end.x - from.x, this.end.y - from.y, this.end.z - from.z);
    const len = Math.max(1, dir.length()), full = len / Math.max(0.05, this.cut), r = PATCH * 0.7 * this.cut;
    dir.normalize();
    tap.to?.beam('search', 0, from.x, from.y, from.z, this.end.x, this.end.y, this.end.z, PATCH * this.cut, this.on);
    this.beam.position.set(from.x, from.y, from.z);
    this.beam.quaternion.setFromUnitVectors(UP, dir);
    this.beam.scale.set(r, len, r);
    this.glow.value = (0.04 + night * 0.4) * this.on;
    this.wash.value = (0.02 + night * 0.11) * this.on;
    this.pool.visible = this.cut > 0.97 && full > 5;
    if (this.pool.visible && (this.laid.distanceToSquared(this.end) > 0.25)) this.lay(dir, world);
  }

  private lay(d: THREE.Vector3, world?: Lit) {
    const e = this.end, h = Math.hypot(d.x, d.z) || 1, ux = d.x / h, uz = d.z / h, stretch = Math.min(1.5, 1 / Math.max(0.3, -d.y));
    this.laid.copy(e);
    this.pool.position.set(e.x, e.y, e.z);
    const P = this.pool.geometry.attributes.position as THREE.BufferAttribute, U = this.pool.geometry.attributes.uv;
    for (let i = 0; i < P.count; i++) {
      const a = (U.getX(i) - 0.5) * 2 * PATCH * stretch, b = (U.getY(i) - 0.5) * 2 * PATCH;
      const x = ux * a - uz * b, z = uz * a + ux * b;
      const y = world ? Math.min(1.5, Math.max(-1.5, world.ground(e.x + x, e.z + z, e.y + 1) - e.y)) : 0;
      P.setXYZ(i, x, y + 0.12, z);
    }
    P.needsUpdate = true;
  }
}
