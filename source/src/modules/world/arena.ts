import * as THREE from 'three/webgpu';
import { runsOf } from '../../core/hillclimb/mips-pin-runs.ts';
import type { Occlusion } from '../../core/occlusion.ts';
import { fillsFor } from '../../core/seamless/leave-ahead.ts';
import { farCascade } from './bake.ts';
import { Held } from './ewperf/inoutside-ground.ts';
import { innerWalls } from './ewperf/inoutside.ts';
import { Lent, lend } from './hillclimb/mem-wgeo-lend.ts';
import { indexRoom, resizeIndex, vertexRoom } from './hillclimb/mem-wgeo-room.ts';
import type { MeshData } from './mesh.ts';

interface Slot { at: number; n: number; idx: Uint32Array; box: THREE.Box3; cast: [number, number] | null; lent?: Lent }

const GROW = 1.3;

export class Arena {
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry>;
  private reach: number;
  private viewN = 0; private nearN = 0; private farN = 0;
  private slots = new Set<Slot>();
  private free: { at: number; n: number }[] = [];
  private pos = new Float32Array(0); private nor = new Int8Array(0); private uv = new Float32Array(0); private col = new Uint8Array(0);
  private index = new Uint32Array(0);
  private dirty = true;
  private seen: Slot[] = [];
  private cam = new THREE.Matrix4();
  private rev = -1;
  private walled = false;
  private held: Held<Slot> | null = null;
  private show: () => void;

  constructor(name: string, mat: THREE.Material, reach = 0) {
    this.reach = reach;
    const m = (this.mesh = new THREE.Mesh(new THREE.InstancedBufferGeometry(), mat));
    Object.assign(m, { name, receiveShadow: true, castShadow: reach > 0, frustumCulled: false, matrixAutoUpdate: false, visible: false });
    m.userData.tris = 0;
    fillsFor(m, (view, walls) => { const w = this.walled ? walls : null; for (const { box: b } of this.slots) if (view.intersectsBox(b) && !w?.hidesBox(b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z)) return true; return false; });
    const range = (from: number, n: number) => { m.geometry.setDrawRange(from, n); m.geometry.instanceCount = n ? 1 : 0; };
    this.show = () => range(0, this.viewN);
    runsOf.set(m, () => ({ index: this.index, runs: this.seen, count: this.viewN }));
    if (reach) {
      m.onBeforeShadow = (_r, _o, cam) => (farCascade(cam) ? range(this.viewN + this.nearN, this.farN) : range(this.viewN, this.nearN));
      m.onAfterShadow = this.show;
    }
  }

  add(d: MeshData, cast?: [number, number], shared = false) {
    const n = d.pos.length / 3, at = this.alloc(n), { pos, nor, uv, col } = this;
    const box = new THREE.Box3();
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0, k = at * 3; i < d.pos.length; i += 3, k += 3) {
      const x = d.pos[i], y = d.pos[i + 1], z = d.pos[i + 2];
      pos[k] = x; pos[k + 1] = y; pos[k + 2] = z;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    box.min.set(x0, y0, z0); box.max.set(x1, y1, z1); box.expandByScalar(4);
    nor.set(d.nor, at * 3); uv.set(d.uv, at * 2); col.set(d.col, at * 4);
    const g = this.mesh.geometry;
    for (const k in g.attributes) { const a = g.attributes[k] as THREE.BufferAttribute; a.addUpdateRange(at * a.itemSize, n * a.itemSize); a.needsUpdate = true; }
    const idx = new Uint32Array(d.idx.length);
    for (let i = 0; i < idx.length; i++) idx[i] = d.idx[i] + at;
    const s: Slot = { at, n, idx, box, cast: this.reach > 0 && cast?.[1] ? cast : null };
    if (shared) s.lent = lend(d, new Lent(pos, col, idx, at, n));
    this.slots.add(s); this.dirty = true;
    return () => { if (this.slots.has(s)) s.lent?.end(); this.slots.delete(s); this.release(s); this.dirty = true; };
  }

  fold(pos: Float32Array): (() => void) | null {
    const n = pos.length / 3, at = new THREE.Vector3(pos[0], pos[1], pos[2]);
    const write = (s: Slot, k: number, open: boolean) => {
      if (!this.slots.has(s)) return;
      const o = (s.at + k) * 3;
      if (open) this.pos.set(pos, o); else for (let i = 0; i < pos.length; i += 3) this.pos.set(pos.subarray(0, 3), o + i);
      const a = this.mesh.geometry.attributes.position as THREE.BufferAttribute;
      a.addUpdateRange(o, pos.length); a.needsUpdate = true;
    };
    for (const s of this.slots) {
      if (!s.box.containsPoint(at)) continue;
      for (let k = 0; k + n <= s.n; k++) {
        const o = (s.at + k) * 3;
        let i = 0;
        while (i < pos.length && Math.abs(this.pos[o + i] - pos[i]) < 0.005) i++;
        if (i < pos.length) continue;
        write(s, k, false);
        return () => write(s, k, true);
      }
    }
    return null;
  }

  private alloc(n: number) {
    for (let i = 0; i < this.free.length; i++) {
      const f = this.free[i];
      if (f.n < n) continue;
      const at = f.at;
      f.at += n; f.n -= n;
      if (!f.n) this.free.splice(i, 1);
      return at;
    }
    let used = 0;
    for (const s of this.slots) used += s.n;
    const cap = vertexRoom(used + n, GROW, this.pos.length / 3, 16384);
    const pos = new Float32Array(cap * 3), nor = new Int8Array(cap * 3), uv = new Float32Array(cap * 2), col = new Uint8Array(cap * 4);
    let at = 0;
    for (const s of this.slots) {
      pos.set(this.pos.subarray(s.at * 3, (s.at + s.n) * 3), at * 3); nor.set(this.nor.subarray(s.at * 3, (s.at + s.n) * 3), at * 3);
      uv.set(this.uv.subarray(s.at * 2, (s.at + s.n) * 2), at * 2); col.set(this.col.subarray(s.at * 4, (s.at + s.n) * 4), at * 4);
      const shift = at - s.at;
      if (shift) for (let i = 0; i < s.idx.length; i++) s.idx[i] += shift;
      s.lent?.moved(pos, col, at);
      s.at = at; at += s.n;
    }
    Object.assign(this, { pos, nor, uv, col });
    this.free = cap > at + n ? [{ at: at + n, n: cap - at - n }] : [];
    this.dirty = true;
    this.rebuild();
    return at;
  }
  private release(s: Slot) {
    const f = this.free;
    let i = f.findIndex((q) => q.at > s.at);
    if (i < 0) i = f.length;
    f.splice(i, 0, { at: s.at, n: s.n });
    for (const k of [i, i - 1]) if (k >= 0 && k + 1 < f.length && f[k].at + f[k].n === f[k + 1].at) { f[k].n += f[k + 1].n; f.splice(k + 1, 1); }
  }
  private rebuild() {
    const g = new THREE.InstancedBufferGeometry();
    g.instanceCount = 1;
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3, true));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2)); g.setAttribute('wcol', new THREE.BufferAttribute(this.col, 4, true));
    this.index = new Uint32Array(Math.max(indexRoom(0), this.index.length));
    g.setIndex(new THREE.BufferAttribute(this.index, 1));
    this.mesh.geometry.dispose();
    this.mesh.geometry = g;
  }

  update(view: THREE.Frustum, key: THREE.Matrix4, eye: THREE.Vector3, walls: Occlusion | null = null) {
    if (!this.slots.size) { this.mesh.visible = false; return; }
    const rev = walls?.revision ?? -1;
    if (walls) this.walled = true;
    if (!this.dirty && rev === this.rev && key.equals(this.cam)) return;
    this.cam.copy(key); this.rev = rev;
    let now: Slot[] = [];
    let v = 0, n = 0, f = 0;
    for (const s of this.slots) if (view.intersectsBox(s.box) && !walls?.hidesBox(s.box.min.x, s.box.min.y, s.box.min.z, s.box.max.x, s.box.max.y, s.box.max.z)) { now.push(s); v += s.idx.length; }
    let same = 0;
    if (walls && innerWalls(walls)) {
      if (this.dirty || !this.held) this.held = new Held();
      ({ list: now, n: v } = this.held.choose(now, v)); same = this.held.same;
    } else this.held = null;
    const seen = now.length;
    if (this.reach) for (const s of this.slots) {
      const d = s.cast ? s.box.distanceToPoint(eye) : Infinity;
      if (d < 90) { now.push(s); n += s.cast![1]; }
      if (d < this.reach) f += s.cast![0];
    }
    const mid = now.length;
    if (this.reach) for (const s of this.slots) if (s.cast && s.box.distanceToPoint(eye) < this.reach) now.push(s);
    if (!this.dirty && v === this.viewN && n === this.nearN && now.length === this.seen.length && now.every((s, i) => s === this.seen[i])) return;
    this.dirty = false; this.seen = now; this.viewN = v; this.nearN = n; this.farN = f;
    if (v + n + f > this.index.length) {
      let most = 0;
      for (const s of this.slots) most += s.idx.length + (s.cast ? s.cast[0] + s.cast[1] : 0);
      this.index = resizeIndex(this.mesh.geometry, indexRoom(v + n + f, most)); same = 0;
    }
    let o = 0;
    now.forEach((s, i) => {
      const k = i < seen ? s.idx.length : i < mid ? s.cast![1] : s.cast![0];
      if (o < same) { o += k; return; }
      this.index.set(k === s.idx.length ? s.idx : s.idx.subarray(0, k), o); o += k;
    });
    const g = this.mesh.geometry, ix = g.index!;
    this.mesh.userData.tris = v / 3;
    this.mesh.visible = o > 0; this.show();
    if (o) { const from = ix.updateRanges.length || same >= o ? 0 : same; ix.clearUpdateRanges(); ix.addUpdateRange(from, o - from); ix.needsUpdate = true; }
  }
}
