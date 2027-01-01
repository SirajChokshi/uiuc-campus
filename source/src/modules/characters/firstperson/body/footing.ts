import * as THREE from 'three/webgpu';
import { GROUP } from '../../../../core/physics.ts';
import type { Contact, Ground } from '../../live.ts';

interface P3 { x: number; y: number; z: number }
export interface Cast { raycast(o: P3, d: P3, most: number, mask: number): { dist: number; normal: P3; tag?: { kind: string } } | null }

export interface Footing {
  limit: number;
  at(s: number, x: number, z: number, k: number): number;
  grade: number;
  on: number;
}

const SOLID = GROUP.ground | GROUP.static | GROUP.vehicle | GROUP.prop;
const SOFT = /hedge|shrub|bush|foliage|leaves|water/i;
const TOE = 0.3;
const FAR = 0.75, STEP = 0.12;
const UP = 0.2, DOWN = 0.12;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const o = { x: 0, y: 0, z: 0 }, d = { x: 0, y: 0, z: 0 }, hit: Contact = { y: 0, nx: 0, ny: 1, nz: 0 };
const v = new THREE.Vector3(), w = new THREE.Vector3();

export class Probe implements Footing {
  limit = -9; on = 1; grade = 0;
  private M = new THREE.Matrix4();
  private ground: Ground | null = null;
  private y = 0; private size = 1; private base = 0;
  private room = FAR;
  private live = false;
  private last = new THREE.Vector3(1e9, 0, 0); private face = 0; private age = 0; private want = FAR;
  private kept = [0, 1, 2, 3].map(() => ({ x: 1e9, z: 0, y: 0, g: 0, age: 0 }));
  private dt = 0; private fx = 0; private fz = 0;

  reset() { this.live = false; this.last.x = 1e9; for (const k of this.kept) k.x = 1e9; }

  look(M: THREE.Matrix4, at: P3, size: number, ground: Ground | null, cast: Cast | null | undefined, grounded: boolean, dt: number): Footing | undefined {
    if (!ground) return undefined;
    this.M.copy(M); this.ground = ground; this.size = size; this.dt = dt; this.y = at.y;
    this.on = this.live ? clamp(this.on + (grounded ? dt * 5 : -dt * 8), 0, 1) : +grounded;
    w.set(0, 0, -1).transformDirection(M); w.y = 0;
    if (w.lengthSq() < 1e-6) return undefined;
    w.normalize(); this.fx = w.x; this.fz = w.z;
    const face = Math.atan2(w.x, w.z), moved = Math.abs(at.x - this.last.x) + Math.abs(at.y - this.last.y) + Math.abs(at.z - this.last.z);
    this.age += dt;
    if (moved > 0.04 || Math.abs(Math.sin((face - this.face) / 2)) > 0.03 || this.age > 0.7) {
      this.last.set(at.x, at.y, at.z); this.face = face; this.age = 0;
      this.base = ground(at.x, at.y, at.z, hit) ? hit.y : at.y;
      this.want = grounded ? this.scan(at, ground, cast) : FAR;
    }
    if (!this.live) this.room = this.want;
    else this.room += (this.want - this.room) * (1 - Math.exp(-dt * (this.want < this.room ? 18 : 5)));
    this.live = true;
    v.set(at.x + w.x * this.room, at.y, at.z + w.z * this.room);
    const e = M.elements;
    this.limit = this.room >= FAR - 0.01 ? -9 : -((v.x - e[12]) * w.x + (v.z - e[14]) * w.z) / size;
    return this;
  }

  private scan(at: P3, ground: Ground, cast: Cast | null | undefined) {
    let room = FAR;
    if (cast) for (let i = 0; i < 4; i++) {
      const side = i & 1 ? 0.2 : -0.2;
      o.x = at.x - w.z * side; o.z = at.z + w.x * side; o.y = this.base + (i & 2 ? 0.6 : 0.28);
      d.x = w.x; d.y = 0; d.z = w.z;
      const r = cast.raycast(o, d, FAR + TOE, SOLID);
      if (r && r.normal.y < 0.6 && !(r.tag && SOFT.test(r.tag.kind))) room = Math.min(room, r.dist - TOE);
    }
    let ok = 0;
    for (let s = STEP; s <= FAR + TOE; s += STEP) {
      if (s - TOE > room) break;
      let fine = true;
      for (let i = -1; i <= 1 && fine; i += 2) {
        const x = at.x + w.x * s - w.z * 0.13 * i, z = at.z + w.z * s + w.x * 0.13 * i;
        fine = ground(x, this.y, z, hit) && hit.y - this.base < UP && this.base - hit.y < DOWN;
      }
      if (!fine) { room = Math.min(room, ok - TOE * 0.8); break; }
      ok = s;
    }
    return Math.max(0, room);
  }

  at(s: number, x: number, z: number, slot: number) {
    v.set(x, 0, z).applyMatrix4(this.M);
    const k = this.kept[s * 2 + slot];
    k.age += this.dt;
    if (Math.abs(v.x - k.x) + Math.abs(v.z - k.z) > 0.03 || k.age > 0.7) {
      k.x = v.x; k.z = v.z; k.age = 0;
      const ok = this.ground!(v.x, this.y, v.z, hit);
      k.y = ok ? clamp(hit.y - this.base, -DOWN * 1.5, UP * 1.5) + this.base : this.base;
      k.g = ok ? clamp(-(hit.nx * this.fx + hit.nz * this.fz) / hit.ny, -0.5, 0.5) : 0;
    }
    this.grade = k.g;
    return (k.y - this.M.elements[13]) / this.size;
  }
}
