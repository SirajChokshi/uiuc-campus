import * as THREE from 'three/webgpu';
import type { RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Give } from '../../world/breakable.ts';
import { adopt, postHull, type Adopted } from '../../world/nport1/adopted.ts';
import type { Fallen, Hull } from '../../world/topple.ts';
import type { Site } from '../layout.ts';
import { drawPlate, drawRoutes } from '../realism/art.ts';
import type { Authored, Tier } from '../realism/hifi.ts';
import type { Lod, Shape } from '../realism/kit.ts';
import type { Look } from '../realism/material.ts';
import { benchModel, postModel, type Solid } from '../realism/models.ts';
import { cutSpan, findFaces, findShape, hideSpan, type Span } from './cutout.ts';

const SIGN: Give = { mass: 60, material: 'metal', post: true };
const BENCH: Give = { mass: 120, material: 'metal', post: false };
const NONE = new THREE.Matrix4().makeScale(0, 0, 0);

export interface StopParts {
  ctx: Pick<Ctx, 'services' | 'scene'>;
  look: { look: Pick<Look, 'solid' | 'sign'>; sign: Pick<Authored, 'entry' | 'pick' | 'tier'> | null };
}
interface Drawn { y: number; solid?: Span & { y: number }; face?: Span; model?: { i: number; list: THREE.InstancedMesh[]; n: number; m: THREE.Matrix4 } }
interface Part { s: Site; bench: boolean; x: number; y: number; z: number; dx: number; dz: number; yaw: number; piece?: Adopted; now: Drawn | null; dress?: () => void }
interface Made { s: Site; bench: boolean; c: RAPIER.Collider; ground: number }

const shapes = new Map<string, Shape>();
const shapeOf = (bench: boolean, l: Lod) => {
  const k = `${bench}${l}`;
  let s = shapes.get(k);
  if (!s) shapes.set(k, (s = bench ? benchModel(l) : postModel(l)));
  return s;
};

export function lightPart(s: Site, x: number, z: number, b: Solid): 'sign' | 'bench' | null {
  if (x === s.x && z === s.z && b.w < 0.2 && b.d < 0.2 && b.h > 2) return 'sign';
  if (!s.shelter && s.bench && x === s.sx && z === s.sz) return 'bench';
  return null;
}

export class LooseStops {
  private o: StopParts;
  private parts = new Map<string, Part>();
  private made: Made[] = [];
  private drawn: Part[] = [];
  private meshes: THREE.Object3D[] = [];

  constructor(o: StopParts) { this.o = o; }

  collide(s: Site, x: number, y: number, z: number, b: Solid, c: RAPIER.Collider) {
    const k = lightPart(s, x, z, b);
    if (k) this.made.push({ s, bench: k === 'bench', c, ground: y });
  }

  built(meshes: THREE.Object3D[]) {
    for (const p of this.drawn) p.now = null;
    this.drawn = []; this.meshes = meshes;
    const set = this.o.ctx.services.world?.breakables;
    for (const { s, bench, c, ground } of this.made.splice(0)) {
      const id = `${s.stop.data.id}:${bench ? 'bench' : 'sign'}`;
      const x = bench ? s.sx - 0.1 * s.sdz : s.x, z = bench ? s.sz + 0.1 * s.sdx : s.z, dx = bench ? s.sdx : s.dz, dz = bench ? s.sdz : -s.dx;
      let p = this.parts.get(id);
      if (p && (Math.abs(p.x - x) > 0.05 || Math.abs(p.z - z) > 0.05)) { p.piece!.restore(); p = undefined; }
      if (!p) {
        const q: Part = { s, bench, x, y: ground, z, dx, dz, yaw: Math.atan2(-dz, dx), now: null };
        q.piece = adopt(set, { id, kind: bench ? 'bus_bench' : 'bus_stop_sign', x, y: ground, z, yaw: q.yaw, give: bench ? BENCH : SIGN, take: () => this.take(q) }) ?? undefined;
        if (!q.piece) continue;
        this.parts.set(id, (p = q));
      }
      p.s = s;
      p.piece!.hold(c);
      this.drawn.push(p);
      if (p.piece!.down) { p.now = this.find(p); this.show(p, false); }
    }
    for (const p of this.parts.values()) p.dress?.();
  }

  private find(p: Part): Drawn | null {
    const named = (n: string) => (this.meshes.find((o) => o.name === n) as THREE.Mesh | undefined)?.geometry;
    const A = this.o.look.sign;
    let d: Drawn | null = null;
    if (!p.bench && A) {
      for (const o of this.meshes as THREE.InstancedMesh[]) {
        if (!o.isInstancedMesh || !o.name.startsWith(`${A.entry.id}:`)) continue;
        const a = o.instanceMatrix.array;
        for (let n = 0; n < o.count; n++) if (Math.abs(a[n * 16 + 12] - p.x) < 0.01 && Math.abs(a[n * 16 + 14] - p.z) < 0.01) {
          const m = new THREE.Matrix4().fromArray(a, n * 16);
          d = { y: m.elements[13], model: { i: Number(o.name.slice(A.entry.id.length + 1)), list: (this.meshes as THREE.InstancedMesh[]).filter((q) => q.name === o.name), n, m } };
          break;
        }
        if (d) break;
      }
    }
    if (!d) for (const [n, lods] of [['near', [0, 1]], ['far', [2]]] as const) {
      const g = named(n);
      if (g) for (const l of lods) { const solid = findShape(g, shapeOf(p.bench, l), p.x, p.z, p.dx, p.dz); if (solid) { d = { y: solid.y, solid }; break; } }
      if (d) break;
    }
    if (d && !p.bench) { const g = named('faces'); d.face = (g && findFaces(g, p.x, p.z)) ?? undefined; }
    return d;
  }

  private show(p: Part, on: boolean) {
    const d = p.now;
    if (!d) return;
    if (d.solid) hideSpan(d.solid, !on);
    if (d.face) hideSpan(d.face, !on);
    if (d.model) for (const im of d.model.list) { im.setMatrixAt(d.model.n, on ? d.model.m : NONE); im.instanceMatrix.needsUpdate = true; }
  }

  private take(p: Part): Fallen {
    const d = (p.now = this.find(p));
    if (!d) return { restore() {} };
    const { look, sign: A } = this.o.look, view = new THREE.Group(), box = new THREE.Box3(), owned: (() => void)[] = [];
    const inv = new THREE.Matrix4().makeRotationY(p.yaw).setPosition(p.x, p.y, p.z).invert();
    view.name = p.bench ? 'transit:bus_bench' : 'transit:bus_stop_sign';
    const put = (g: THREE.BufferGeometry, m: THREE.Material) => { const q = new THREE.Mesh(g, m); q.castShadow = q.receiveShadow = true; view.add(q); return q; };
    const own = (s: Span) => { const g = cutSpan(s, inv); owned.push(() => g.dispose()); return g; };
    if (d.solid) box.union(put(own(d.solid), look.solid).geometry.boundingBox!);
    if (d.model && A) {
      const want = d.model.i, lift = d.y - p.y;
      let shown: Tier | undefined, worn: THREE.Mesh[] = [];
      p.dress = () => {
        const at = A.pick(want), t = at < 0 ? undefined : A.tier(at);
        if (t === shown) return;
        shown = t;
        for (const q of worn) q.removeFromParent();
        worn = t ? t.parts.map((q) => { const o = put(q.geometry, q.material); o.position.y = lift; return o; }) : [];
      };
      p.dress();
      for (const o of worn) box.union(o.geometry.boundingBox!.clone().translate(o.position));
    }
    if (d.face) {
      const g = own(d.face), uv = g.attributes.uv, c = document.createElement('canvas');
      let u0 = 1, v0 = 1, u1 = 0, v1 = 0;
      for (let i = 0; i < uv.count; i++) { u0 = Math.min(u0, uv.getX(i)); u1 = Math.max(u1, uv.getX(i)); v0 = Math.min(v0, uv.getY(i)); v1 = Math.max(v1, uv.getY(i)); }
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) - u0) / (u1 - u0), (uv.getY(i) - v0) / (v1 - v0));
      c.width = 256; c.height = 370;
      (d.model ? drawRoutes : drawPlate)(c.getContext('2d')!, 0, 0, c.width, c.height, p.s);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
      const m = look.sign(t);
      put(g, m).castShadow = false;
      owned.push(() => { m.dispose(); t.dispose(); });
    }
    this.show(p, false);
    this.o.ctx.scene.add(view);
    let hull: Hull | undefined = postHull(box);
    if (p.bench && hull) { const s = box.getSize(new THREE.Vector3()); hull = { ...hull, w: s.x * 0.9, d: s.z * 0.9 }; }
    return { view, hull, restore: () => {
      view.removeFromParent(); p.dress = undefined;
      for (const f of owned) f();
      this.show(p, true); p.now = null;
    } };
  }
}
