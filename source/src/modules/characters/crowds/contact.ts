import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Anim } from '../api.ts';
import type { SeatFloor } from '../lanes/floor/seated.ts';
import { wide } from '../roster.ts';
import { blobTaker } from '../r-daycar-ground.ts';

const { attribute, length, positionGeometry, smoothstep, vec2, vec3, vec4 }: any = TSL;

const OFF = new Set<Anim>(['drive', 'ride', 'ride_stand', 'jump', 'fall', 'vault', 'mantle', 'car_enter', 'car_exit']);
const shape = (a: Anim) => (OFF.has(a) ? 0 : a === 'sit_ground' ? 0.85 : a === 'walk' || a === 'run' || a === 'sprint' ? 0.7 : 0.62);

export interface Grounding { k: number; long: number; dx: number; dz: number }

let material: THREE.MeshBasicNodeMaterial | null = null, quad: THREE.PlaneGeometry | null = null;
function make() {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  const at = attribute('aAt', 'vec4'), ext = attribute('aExt', 'vec4'), c = positionGeometry.xz;

  const along = ext.zw, across = vec2(along.y, along.x.negate());
  const o = across.mul(c.x.mul(ext.x)).add(along.mul(c.y.mul(ext.y).add(ext.y.sub(ext.x).mul(0.7))));
  m.positionNode = vec3(o.x, 0.04, o.y).add(at.xyz);
  m.colorNode = vec4(0, 0, 0, 1);
  m.opacityNode = smoothstep(0.15, 1, length(c.toVarying())).oneMinus().mul(at.w.toVarying());
  return m;
}

export class Contact {
  private at: THREE.InstancedBufferAttribute; private ext: THREE.InstancedBufferAttribute;
  private g = new THREE.InstancedBufferGeometry(); private mesh: THREE.Mesh; private n = 0; private cap: number; private seat: SeatFloor | null;
  constructor(parent: THREE.Object3D, cap: number, seat: SeatFloor | null = null) {
    this.cap = Math.max(1, cap); this.seat = seat;
    quad ??= new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.g.setAttribute('position', quad.attributes.position); this.g.setIndex(quad.index);
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.ext = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.g.setAttribute('aAt', this.at); this.g.setAttribute('aExt', this.ext); this.g.instanceCount = 0; wide(this.g);
    this.mesh = new THREE.Mesh(this.g, (material ??= make()));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.visible = false;
    parent.add(this.mesh); this.mesh.updateMatrixWorld(true);
  }
  push(anim: Anim, x: number, y: number, z: number, size: number, g: Grounding) {
    const r = shape(anim) * size;
    if (!r || g.k < 0.02 || this.n >= this.cap) return;
    if (blobTaker.take?.(x, y, z, r, this.mesh)) return;
    if (this.seat && anim === 'sit') y = this.seat(x, y, z);
    this.at.setXYZW(this.n, x, y, z, g.k); this.ext.setXYZW(this.n++, r, r + g.long * size, g.dx, g.dz);
  }
  end() {
    if (this.n) for (const a of [this.at, this.ext]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); a.needsUpdate = true; }
    this.g.instanceCount = this.n; this.mesh.visible = this.n > 0; this.n = 0;
  }
}
