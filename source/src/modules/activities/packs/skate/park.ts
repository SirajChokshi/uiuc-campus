import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { XZ } from '../../../../core/data.ts';
import { GROUP, type RAPIER } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import { local, offsets, type Venue } from './venues.ts';

export type PieceKind = 'ledge' | 'rail' | 'pad';
export interface Piece { kind: PieceKind; at: XZ; yaw: number; len: number; wid: number; h: number; top: number }

const SOLID = GROUP.ground | GROUP.static | GROUP.prop | GROUP.vehicle;
const DOWN = { x: 0, y: -1, z: 0 };
const LOOK: Record<PieceKind, { wid: number; h: number; tag: string }> = {
  ledge: { wid: 0.6, h: 0.46, tag: 'skate ledge' }, rail: { wid: 0.2, h: 0.5, tag: 'skate rail' }, pad: { wid: 1.5, h: 0.42, tag: 'skate ledge' },
};

export class Ground {
  private ctx: Ctx;
  private y: number;
  constructor(ctx: Ctx, at: XZ) { this.ctx = ctx; this.y = ctx.services.world?.groundY(at[0], at[1]) ?? ctx.geo.height(at[0], at[1]); }
  floor(p: XZ) {
    const W = this.ctx.services.world, hit = this.ctx.physics.raycast({ x: p[0], y: this.y + 2.5, z: p[1] }, DOWN, 5, SOLID);
    if (!hit || hit.normal.y < 0.97) return NaN;
    const g = W?.groundY(p[0], p[1], this.y) ?? this.y;
    if (Math.abs(hit.point.y - g) > 0.12) return NaN;
    return /grass|dirt|gravel|mulch|water|sand|soil/.test(W?.surfaceAt(p[0], p[1], hit.point.y) ?? '') ? NaN : hit.point.y;
  }
  clear(a: XZ, b: XZ, y: number) {
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
    return l < 0.01 || !this.ctx.physics.raycast({ x: a[0], y, z: a[1] }, { x: dx / l, y: 0, z: dz / l }, l, SOLID);
  }
}

type Slot = [PieceKind, number, number, number];
export const LAYOUTS: Record<'school' | 'jam', Slot[]> = {
  school: [['ledge', 0.05, 0.6, 7], ['rail', 0.05, -0.6, 6]],
  jam: [['ledge', -0.35, 0.62, 9], ['rail', 0.4, 0.62, 7], ['pad', 0, 0, 6], ['rail', -0.4, -0.62, 7], ['ledge', 0.35, -0.62, 9]],
};

export function lay(g: Ground, v: Venue, slots: Slot[], keep: XZ[]): Piece[] {
  const out: Piece[] = [];
  for (const [kind, u, w, len0] of slots) {
    const L = LOOK[kind];
    search: for (const shrink of [1, 0.7]) for (const [du, dw] of [[0, 0], [2, 0], [-2, 0], [0, 1.5], [0, -1.5], [4, 0], [-4, 0], [0, 3], [0, -3], [3, 2], [-3, -2], [3, -2], [-3, 2]]) {
      const len = Math.max(4, Math.min(len0, v.len * 0.32) * shrink), at = local(v.at, v.yaw, (u * v.len) / 2 + du, (w * v.wid) / 2 + dw);
      const top = room(g, at, v.yaw, len + 8, L.wid + 2.6);
      if (Number.isNaN(top)) continue;
      const rel = (p: XZ) => offsets(at, v.yaw, p[0], p[1]).map(Math.abs);
      if (keep.some((p) => { const [a, c] = rel(p); return a < len / 2 + 3 && c < L.wid / 2 + 1.5; })) continue;
      if (out.some((o) => { const [a, c] = rel(o.at); return a < (len + o.len) / 2 + 4 && c < (L.wid + o.wid) / 2 + 3; })) continue;
      out.push({ kind, at, yaw: v.yaw, len, wid: L.wid, h: L.h, top: top + L.h });
      break search;
    }
  }
  return out;
}

function room(g: Ground, at: XZ, yaw: number, len: number, wid: number) {
  let lo = Infinity, hi = -Infinity;
  const mid = g.floor(at);
  if (Number.isNaN(mid)) return NaN;
  for (const c of [-0.5, 0, 0.5]) {
    const a = local(at, yaw, -len / 2, c * wid), b = local(at, yaw, len / 2, c * wid);
    for (let k = 0; k <= 4; k++) {
      const y = g.floor(local(at, yaw, (k / 4 - 0.5) * len, c * wid));
      if (Number.isNaN(y) || Math.abs(y - mid) > 0.35) return NaN;
      if (k > 0 && k < 4) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
    }
    if (!g.clear(a, b, mid + 0.4)) return NaN;
  }
  return hi - lo > 0.25 ? NaN : (hi + lo) / 2;
}

const PAINT = 0x1f9d66, STEEL = 0xc3c8ce, DARK = 0x2c3036, CONCRETE = [0x9c978f, 0x928d85, 0x97928a], SLAB = 0xaaa59c, PLY = 0x8a6a48;
const FEET = 0.3;

class Batch {
  private list: THREE.BufferGeometry[] = [];
  private c = new THREE.Color();
  at = new THREE.Matrix4();
  box(col: number, w: number, h: number, l: number, x: number, y: number, z: number) { this.add(new THREE.BoxGeometry(w, h, l).translate(x, y, z), col); }
  tube(col: number, r: number, l: number, x: number, y: number, z: number) { this.add(new THREE.CylinderGeometry(r, r, l, 12).rotateX(Math.PI / 2).translate(x, y, z), col); }
  private add(g: THREE.BufferGeometry, col: number) {
    g.deleteAttribute('uv');
    this.c.setHex(col);
    const n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) this.c.toArray(a, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    this.list.push(g.applyMatrix4(this.at));
  }
  build(m: THREE.Material) {
    if (!this.list.length) { m.dispose(); return null; }
    const mesh = new THREE.Mesh(mergeGeometries(this.list), m);
    for (const g of this.list) g.dispose();
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}

export class Park {
  readonly root = new THREE.Group();
  readonly pieces: Piece[];
  private ctx: Ctx;
  private boxes: RAPIER.Collider[] = [];
  private meshes: THREE.Mesh[] = [];

  constructor(ctx: Ctx, pieces: Piece[]) {
    this.ctx = ctx; this.pieces = pieces;
    this.root.name = 'skate-park';
    const body = new Batch(), metal = new Batch();
    for (const p of pieces) {
      const H = p.h + FEET;
      for (const b of [body, metal]) b.at.makeRotationY(p.yaw).setPosition(p.at[0], p.top, p.at[1]);
      if (p.kind === 'rail') {
        metal.tube(STEEL, 0.034, p.len, 0, -0.034, 0);
        const n = Math.max(3, Math.round(p.len / 2.4) + 1);
        for (let i = 0; i < n; i++) {
          const z = (i / (n - 1) - 0.5) * (p.len - 1);
          body.box(PAINT, 0.06, H, 0.06, 0, -H / 2 - 0.05, z);
          body.box(DARK, 0.55, 0.05 + FEET, 0.12, 0, -p.h + 0.05 - (0.05 + FEET) / 2, z);
        }
      } else {
        const pad = p.kind === 'pad', n = Math.max(2, Math.round(p.len / 1.8)), seg = p.len / n;
        body.box(DARK, p.wid - 0.06, H - 0.04, p.len - 0.06, 0, -H / 2 - 0.02, 0);
        for (let i = 0; i < n; i++) {
          const z = (i + 0.5) * seg - p.len / 2, w = p.wid - 0.03;
          body.box(pad ? (i % 2 ? PLY : 0x82643f) : CONCRETE[i % 3], w, H - 0.08, seg - 0.012, 0, -H / 2 - 0.04, z);
          body.box(pad ? 0x6d6f72 : SLAB, w - 0.1, 0.08, seg - 0.008, 0, -0.043, z);
        }
        for (const s of [-1, 1]) {
          metal.box(STEEL, 0.07, 0.09, p.len + 0.01, (s * (p.wid - 0.06)) / 2, -0.045, 0);
          body.box(PAINT, 0.02, 0.08, p.len - 0.5, (s * (p.wid - 0.02)) / 2, -0.2, 0);
        }
      }
      this.boxes.push(ctx.physics.addBox({ x: p.at[0], y: p.top - H / 2, z: p.at[1] }, { x: p.wid, y: H, z: p.len }, p.yaw, { kind: LOOK[p.kind].tag, id: 'skate-pack' }));
    }
    const all = [body.build(new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.85 })), metal.build(new THREE.MeshStandardNodeMaterial({ vertexColors: true, metalness: 0.6, roughness: 0.35 }))];
    for (const m of all) if (m) { this.meshes.push(m); this.root.add(m); }
    ctx.scene.add(this.root);
  }

  remove() {
    for (const c of this.boxes) this.ctx.physics.remove(c);
    this.boxes = [];
    this.clear();
  }
  private clear() {
    this.root.removeFromParent();
    for (const m of this.meshes) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    this.meshes = [];
  }
}
