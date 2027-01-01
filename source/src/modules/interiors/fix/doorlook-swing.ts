import * as THREE from 'three/webgpu';
import { yawForward } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { InteriorLayout } from '../api.ts';
import type { Stair } from '../furnish.ts';
import { Mesher, type Mat } from '../mesher.ts';
import type { Door, Plan } from '../plan.ts';
import { buildLeaf } from './doorlook-leaves.ts';
import { advance, pose, shutDoor, shutDoors, type Hinge, type ShutDoor, type Walker } from './doorlook-shut.ts';

interface Piece { m: Mat; i0: number; pos: Float32Array; nor: Float32Array }
interface Hung { s: ShutDoor; leaves: { l: Hinge; parts: Piece[] }[] }
interface Opts { ctx: Ctx; plan: Plan; y?: number; layout?: InteriorLayout; stairs?: Stair[]; homes?: unknown[]; surf: { meshes(M: Mesher, into: THREE.Object3D): void } }


export class ShutLeaves {
  private hung: Hung[] = [];
  private M = new Mesher();
  private attrs = new Map<Mat, { pos: THREE.BufferAttribute; nor: THREE.BufferAttribute }>();
  private o: Opts; private group: THREE.Object3D; private started = false;
  private last = 0; private poll = 0;
  private me: Walker = { x: Infinity, z: Infinity, vx: 0, vz: 0, fx: 0, fz: 0 };
  private others: Walker[] = [];
  private seen = new Map<number, [number, number]>();

  constructor(o: Opts, group: THREE.Object3D) {
    this.o = o; this.group = group;
    const id = o.layout?.buildingId;
    if (o.layout && !o.homes?.length && !o.ctx.data?.homes?.some((q) => q.buildingId === id)) shutDoors(o.plan, o.stairs);
  }

  hang(d: Door, col: number) {
    const p = this.o.plan, s = shutDoor(p, d);
    if (!s) return false;
    const r = p.rooms[s.room], steel = r.kind === 'mechanical' || r.kind === 'storage' || r.kind === 'kitchen_pro';
    s.open = s.want = s.rest;
    this.hung.push({ s, leaves: s.leaves.map((l) => {
      const got = new Mesher(), parts: Piece[] = [];
      buildLeaf(got, steel, l.len, l.h, steel ? 0x7d858b : col === 0x6a7078 ? 0x8a6040 : col, this.o.ctx.config?.quality === 'low');
      for (const [m, b] of got.bufs) {
        const to = this.M.buf(m), i0 = to.n;
        for (const i of b.idx) to.idx.push(i0 + i);
        for (const v of b.pos) to.pos.push(v);
        for (const v of b.nor) to.nor.push(v);
        for (const v of b.uv) to.uv.push(v);
        for (const v of b.col) to.col.push(v);
        parts.push({ m, i0, pos: Float32Array.from(b.pos), nor: Float32Array.from(b.nor) });
      }
      for (const q of parts) this.write(q, pose(l, s.open), this.M.buf(q.m).pos, this.M.buf(q.m).nor);
      return { l, parts };
    }) });
    return true;
  }

  private write(q: Piece, [x, z, yaw]: [number, number, number], P: ArrayLike<number> & { [i: number]: number }, N: { [i: number]: number }) {
    const c = Math.cos(yaw), s = Math.sin(yaw), o = q.i0 * 3;
    for (let i = 0; i < q.pos.length; i += 3) {
      const a = q.pos[i], b = q.pos[i + 2], u = q.nor[i], v = q.nor[i + 2];
      P[o + i] = x + a * c + b * s; P[o + i + 1] = q.pos[i + 1]; P[o + i + 2] = z - a * s + b * c;
      N[o + i] = u * c + v * s; N[o + i + 1] = q.nor[i + 1]; N[o + i + 2] = -u * s + v * c;
    }
  }

  private start() {
    const { o, group } = this;
    this.started = true;
    const g = new THREE.Group(); g.name = 'swing-doors';
    o.surf.meshes(this.M, g);
    for (const k of g.children as THREE.Mesh[]) {
      const pos = k.geometry.getAttribute('position') as THREE.BufferAttribute, nor = k.geometry.getAttribute('normal') as THREE.BufferAttribute;
      pos.setUsage(THREE.DynamicDrawUsage); nor.setUsage(THREE.DynamicDrawUsage);
      k.geometry.boundingSphere!.radius += 2;
      this.attrs.set(k.name as Mat, { pos, nor });
    }
    this.M = new Mesher();
    group.add(g);
    group.userData.doors = this.hung.map((q) => q.s);
  }

  update() {
    if (!this.hung.length) return;
    if (!this.started) this.start();
    const { ctx, plan, y = 0 } = this.o, S = ctx.services, pl = S.player;
    if (!pl) return;
    const now = ctx.time, dt = Math.min(0.1, Math.max(0, now - this.last)), F = plan.frame, me = this.me;
    const [x, z] = F.toLocal(pl.position.x, pl.position.z), step = Math.hypot(x - me.x, z - me.z), snap = !(step < 4);
    if (!snap && dt <= 0) return;
    this.last = now;
    if (snap) { me.vx = me.vz = 0; } else { const k = Math.min(1, dt * 12); me.vx += ((x - me.x) / dt - me.vx) * k; me.vz += ((z - me.z) / dt - me.vz) * k; }
    me.x = x; me.z = z;
    [me.fx, me.fz] = yawForward(pl.yaw - F.angle);
    const cam = ctx.camera.position, eye = F.toLocal(cam.x, cam.z);
    if ((this.poll -= dt) <= 0 || snap) {
      const span = 0.2 - this.poll, seen = new Map<number, [number, number]>();
      this.poll = 0.2; this.others = [];
      const add = (ox: number, oz: number, vx: number, vz: number) => { const v = Math.hypot(vx, vz); if (v > 0.45 && v < 8) this.others.push({ x: ox, z: oz, vx, vz, fx: vx / v, fz: vz / v }); };
      if (S.indoorlife?.active) S.indoorlife.dwellers().forEach((q, i) => {
        if (!q.moving) return;
        const id = q.id ?? -1 - i, at = F.toLocal(q.x, q.z), was = this.seen.get(id);
        seen.set(id, at);
        if (was && span > 0) add(at[0], at[1], (at[0] - was[0]) / span, (at[1] - was[1]) / span);
      });
      this.seen = seen;
      for (const q of S.pedestrians?.near?.(pl.position.x, pl.position.z, 25) ?? []) {
        const v = q.velocity;
        if (!v || Math.abs(q.position.y - y) > 1.5) continue;
        const a = F.toLocal(q.position.x, q.position.z), b = F.toLocal(q.position.x + v.x, q.position.z + v.z);
        add(a[0], a[1], b[0] - a[0], b[1] - a[1]);
      }
    }
    for (const { s, leaves } of this.hung) {
      if (!snap && s.open === s.rest && s.want === s.rest && !this.others.length && (Math.abs(s.d.at[0] - x) > 6 || Math.abs(s.d.at[1] - z) > 6)) continue;
      const was = s.want;
      if (!advance(s, me, eye, this.others, dt, snap)) continue;
      if (!snap && Math.abs(s.d.at[0] - x) + Math.abs(s.d.at[1] - z) < 4 && ((was !== 1 && s.want === 1) || (s.open === 0 && s.want === 0))) {
        const [wx, wz] = F.toWorld(s.d.at[0], s.d.at[1]);
        S.audio?.play(s.want === 1 ? 'door_open' : 'door_close', { at: { x: wx, y: y + 1, z: wz }, volume: 0.35 });
      }
      for (const q of leaves) {
        const at = pose(q.l, s.open);
        for (const part of q.parts) { const a = this.attrs.get(part.m); if (!a) continue; this.write(part, at, a.pos.array as Float32Array, a.nor.array as Float32Array); for (const b of [a.pos, a.nor]) { b.addUpdateRange(part.i0 * 3, part.pos.length); b.needsUpdate = true; } }
      }
    }
  }
}
