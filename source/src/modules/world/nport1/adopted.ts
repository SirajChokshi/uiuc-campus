import * as THREE from 'three/webgpu';
import type { RAPIER } from '../../../core/physics.ts';
import type { Breakables } from '../api.ts';
import type { Give } from '../breakable.ts';
import type { Item, Kind } from '../props.ts';
import type { Fallen, Hull, Piece, Stage, Topple } from '../topple.ts';

export interface Adoption {
  id: string; kind: string; x: number; y: number; z: number; yaw: number;
  give: Give;
  like?: string;
  model?: string;
  take(p: Piece): Fallen;
}
export interface Adopted {
  hold(c: RAPIER.Collider): void;
  readonly down: boolean;
  restore(): void;
}

type Host = Stage & { topple: Topple };
interface Query { source: string; id: string; kind: string }
interface Judge { profile(q: Query): unknown }
const adopted = new WeakMap<object, Adoption>();
export const adoptedGive = (it: object) => adopted.get(it)?.give;
const hosts = new WeakMap<Breakables, { add(a: Adoption): Adopted }>();

export function hostAdopted(stage: Host, judge?: () => unknown) {
  const T = stage.topple, model = stage.model?.bind(stage), lift = stage.take?.bind(stage);
  const alike = new Map<string, string>();
  let taught = !judge;
  const teach = () => {
    const j = judge?.() as Judge | undefined;
    if (!j) return;
    taught = true;
    if (typeof j.profile !== 'function') return;
    const profile = j.profile.bind(j);
    j.profile = (q) => { const like = q.source === 'world' ? alike.get(q.id) : undefined; return profile(like ? { ...q, kind: like } : q); };
  };
  stage.model = (o) => { const a = adopted.get(o); return a ? a.model : model?.(o); };
  stage.take = (p) => { const a = adopted.get(p.owner); return a ? a.take(p) : lift?.(p) ?? { restore() {} }; };
  hosts.set(T, {
    add(a) {
      const { id, x, y, z, yaw } = a, it: Item = { id, kind: a.kind as Kind, x, y, z, yaw, inferred: false };
      adopted.set(it, a);
      if (a.like) alike.set(id, a.like);
      let p: Piece | undefined;
      return {
        hold(c) { if (!taught) teach(); T.made(it, c); p ??= T.of(c); },
        get down() { return !!p?.down; },
        restore() { if (p?.down) T.restore(p); },
      };
    },
  });
}

export const adopt = (set: Breakables | undefined, a: Adoption): Adopted | null => (set && hosts.get(set)?.add(a)) ?? null;

export function postHull(box: THREE.Box3, trim = 0.5): Hull | undefined {
  if (box.isEmpty()) return undefined;
  const lo = Math.max(0, box.min.y), s = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  return { x: c.x, y: (lo + box.max.y) / 2, z: c.z, w: Math.min(s.x * trim, 1), h: Math.max(0.3, box.max.y - lo), d: Math.min(s.z * trim, 1) };
}
