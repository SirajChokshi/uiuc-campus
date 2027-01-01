import * as THREE from 'three/webgpu';
import type { Ctx } from '../core/types.ts';
import type { Any } from './api.ts';
import { BODIES } from './compose-wgsl.ts';
import { Limbs } from './compose-limbs.ts';
import { limbRows, sendLimbs } from './compose-limbs-wgsl.ts';
import { Gait } from './compose-gait.ts';


interface Pose { x: number; y: number; z: number; yaw: number; seen: number }

const REACH = 80;

export class Bodies {
  private ctx: Ctx;
  private past = new Map<Any, Pose>();
  private pick: Any[] = [];
  private rank: number[] = [];
  private n = 0;
  private frame = 0;
  private now = new THREE.Matrix4();
  private was = new THREE.Matrix4();
  private inv = new THREE.Matrix4();
  private m = new THREE.Matrix4();
  private U!: Float32Array;
  private at = 0;
  private prev!: THREE.Matrix4;
  private gait = new Gait();
  walker: Float32Array | null = null;
  strides = false;

  private limbs: Limbs | null;
  parts = 0;

  constructor(ctx: Ctx) { this.ctx = ctx; this.limbs = ctx.config?.params?.get('limbs') === 'off' ? null : new Limbs(); }

  private pose(o: THREE.Matrix4, x: number, y: number, z: number, yaw: number) { return o.makeRotationY(yaw).setPosition(x, y, z); }

  private row(k: number, m: THREE.Matrix4, r: number) { const e = m.elements, o = this.at + k * 4, U = this.U; U[o] = e[r]; U[o + 1] = e[4 + r]; U[o + 2] = e[8 + r]; U[o + 3] = e[12 + r]; }

  private add(key: Any, x: number, y: number, z: number, yaw: number, ex: number, ey: number, ez: number) {
    let p = this.past.get(key);
    if (!p) this.past.set(key, (p = { x, y, z, yaw, seen: -9 }));
    const known = p.seen === this.frame - 1 && Math.hypot(p.x - x, p.z - z) < 4;
    if (known && this.n < BODIES) {
      this.pose(this.now, x, y, z, yaw); this.pose(this.was, p.x, p.y, p.z, p.yaw);
      this.inv.copy(this.now).invert();
      this.inv.elements[13] -= ey;
      this.row(0, this.inv, 0); this.row(1, this.inv, 1); this.row(2, this.inv, 2);
      this.U[this.at + 12] = ex; this.U[this.at + 13] = ey; this.U[this.at + 14] = ez;
      this.m.copy(this.now).invert().premultiply(this.was).premultiply(this.prev);
      this.row(4, this.m, 0); this.row(5, this.m, 1); this.row(6, this.m, 3);
      this.at += 28; this.n++;
    }
    p.x = x; p.y = y; p.z = z; p.yaw = yaw; p.seen = this.frame;
  }

  fill(U: Float32Array, at: number, prev: THREE.Matrix4, view: THREE.Matrix4): number {
    this.U = U; this.at = at; this.prev = prev; this.n = 0; this.frame++; this.walker = null;
    const had = this.parts; this.parts = 0;
    const S: Any = this.ctx.services, V = S.vehicles, eye = this.ctx.camera.matrixWorld.elements, v = view.elements;
    const own = V?.current ?? S.player?.vehicle ?? null;
    const put = (c: Any) => this.add(c, c.position.x, c.position.y, c.position.z, c.yaw, c.size.x / 2 + 0.25, c.size.y / 2 + 0.3, c.size.z / 2 + 0.3);
    if (own?.size) put(own);
    else if (S.player?.position) {
      const p = S.player.position, limbs = this.strides ? this.gait.follow(p.x, p.y, p.z, S.player.yaw ?? 0, this.ctx.time) : 0, r = limbs > 0 ? 0.9 : 0.6;
      const L = this.limbs?.follow(S.player.character, this.frame) ? this.limbs : null, B = L?.box;
      const wide = B ? Math.min(1.6, Math.max(r, Math.max(p.x - B.min.x, B.max.x - p.x, p.z - B.min.z, B.max.z - p.z) + 0.2)) : r;
      this.add(S.player, p.x, p.y, p.z, 0, wide, B ? Math.min(1.5, Math.max(1.1, (B.max.y - p.y + 0.25) / 2)) : 1.1, wide);
      if (L && this.n) this.parts = L.write(limbRows, 4, prev);
      if (this.n && limbs > 0) this.walker = this.gait.place(U, at, v, limbs);
    }
    if (this.parts || had) sendLimbs(this.parts);
    const all: Any[] = V?.all ?? [];
    let k = 0;
    const room = BODIES - 1;
    for (let i = 0; i < all.length; i++) {
      const c = all[i];
      if (c === own || !c.size || c.object?.visible === false) continue;
      const x = c.position.x, y = c.position.y, z = c.position.z, d2 = (x - eye[12]) ** 2 + (z - eye[14]) ** 2;
      if (d2 > REACH * REACH) continue;
      const ahead = -(v[2] * x + v[6] * y + v[10] * z + v[14]), across = Math.abs(v[0] * x + v[4] * y + v[8] * z + v[12]);
      if (ahead < -4 || across - 4 > ahead * 1.2 + 4) continue;
      if (k === room && d2 >= this.rank[k - 1]) continue;
      let j = k < room ? k++ : k - 1;
      for (; j > 0 && this.rank[j - 1] > d2; j--) { this.rank[j] = this.rank[j - 1]; this.pick[j] = this.pick[j - 1]; }
      this.rank[j] = d2; this.pick[j] = c;
    }
    for (let i = 0; i < k; i++) { put(this.pick[i]); this.pick[i] = null; }
    if (this.frame % 300 === 0) for (const [key, p] of this.past) if (p.seen < this.frame - 60) this.past.delete(key);
    return this.n;
  }
}
