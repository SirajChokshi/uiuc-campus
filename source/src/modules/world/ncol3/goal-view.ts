import * as THREE from 'three/webgpu';
import * as kit from '../realism/trails-kit.ts';
import { Buf, Kit, type Geo } from '../realism/trails-mesh.ts';
import type { Goal } from './goal-survey.ts';

interface Slot { d: Geo; at: number; idx: Uint32Array; box: THREE.Box3 }
interface Batch { mesh: THREE.Mesh; slots: Slot[]; stale: boolean }
type Layer = 'solid' | 'wire';
const LAYERS: Layer[] = ['solid', 'wire'];

export function goalShape(g: Goal, lod: number) {
  const k = new Kit(new Buf(), new Buf(), lod).frame(0, 0, 0, 0);
  kit.goal(k, g.w, g.h, g.top, g.depth, g.hockey);
  return { solid: k.s.data(), wire: k.w.data() };
}

function geometry(d: Geo) {
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(d.nor, 3, true));
  out.setAttribute('uv', new THREE.BufferAttribute(d.uv, 2));
  out.setAttribute('tcol', new THREE.BufferAttribute(d.col, 4, true));
  out.setAttribute('taux', new THREE.BufferAttribute(d.aux, 4));
  out.setIndex(new THREE.BufferAttribute(d.idx, 1));
  out.computeBoundingBox(); out.computeBoundingSphere();
  return out;
}

export function trianglesOf(d: Geo, g: Goal) {
  const P = d.pos, I = d.idx, c = Math.cos(g.yaw), s = Math.sin(g.yaw), R = g.w / 2 + g.depth + 1;
  const inside = (v: number) => {
    const dx = P[v * 3] - g.x, y = P[v * 3 + 1] - g.y, dz = P[v * 3 + 2] - g.z;
    if (dx > R || dx < -R || dz > R || dz < -R || y < -0.3 || y > g.h + 0.5) return false;
    const x = dx * c - dz * s, z = dx * s + dz * c;
    return Math.abs(x) < g.w / 2 + 0.5 && z < 0.2 && z > -g.depth - 0.4;
  };
  const out: number[] = [];
  for (let t = 0; t + 2 < I.length; t += 3) if (inside(I[t]) && inside(I[t + 1]) && inside(I[t + 2])) out.push(t);
  return out;
}

interface Held { b: Batch; s: Slot; tris: number[]; was: number[] }

export class GoalView {
  private b: Record<Layer, Batch> | undefined;
  private into: THREE.Object3D; private lod: number;
  private open = new Map<Goal, { held: Held[]; seen: Set<Slot> }>();
  private at = new THREE.Vector3();

  constructor(view: object | null, into: THREE.Object3D, lod: number) {
    this.b = (view as { b?: Record<Layer, Batch> } | null)?.b;
    this.into = into; this.lod = lod;
  }

  private cut(g: Goal, o: { held: Held[]; seen: Set<Slot> }) {
    if (!this.b) return;
    for (const l of LAYERS) {
      const b = this.b[l];
      for (const s of b.slots) {
        if (o.seen.has(s)) continue;
        o.seen.add(s);
        if (!s.box.containsPoint(this.at.set(g.x, g.y + 1, g.z))) continue;
        const tris = trianglesOf(s.d, g), was: number[] = [], I = s.d.idx;
        if (!tris.length) continue;
        for (const t of tris) { was.push(I[t + 1], I[t + 2]); I[t + 1] = I[t + 2] = I[t]; s.idx[t + 1] = s.idx[t + 2] = s.idx[t]; }
        b.stale = true;
        o.held.push({ b, s, tris, was });
      }
    }
  }

  refill() { for (const [g, o] of this.open) this.cut(g, o); }

  take(g: Goal) {
    const o = { held: [] as Held[], seen: new Set<Slot>() }, view = new THREE.Group();
    view.name = 'world.goal';
    this.cut(g, o); this.open.set(g, o);
    if (this.b) {
      const shape = goalShape(g, this.lod);
      for (const l of LAYERS) {
        const d = shape[l];
        if (!d) continue;
        const m = new THREE.Mesh(geometry(d), this.b[l].mesh.material);
        m.castShadow = l === 'solid'; m.receiveShadow = true; m.renderOrder = this.b[l].mesh.renderOrder;
        view.add(m);
      }
    }
    this.into.add(view);
    return { view, free: () => {
      this.open.delete(g);
      for (const { b, s, tris, was } of o.held) {
        tris.forEach((t, i) => {
          s.d.idx[t + 1] = was[i * 2]; s.d.idx[t + 2] = was[i * 2 + 1];
          s.idx[t + 1] = was[i * 2] + s.at; s.idx[t + 2] = was[i * 2 + 1] + s.at;
        });
        b.stale = true;
      }
      view.removeFromParent();
      for (const m of view.children as THREE.Mesh[]) m.geometry.dispose();
    } };
  }
}
