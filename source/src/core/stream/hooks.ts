import type * as THREE from 'three/webgpu';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { AssetEntry } from '../assets.ts';
import { fileOf, geometryBytes, texturesOf } from './content.ts';
import { KINDS, zero, type Cost, type PriorityOf, type Resource } from './memory.ts';
import type { Chain, Where } from './plan.ts';
import { Cancelled, Lane, type Priority } from './queue.ts';
import type { Stream } from '../stream.ts';

const FLOOR = 0.5;

export interface TenantOptions {
  want: Partial<Cost>;
  used(): Partial<Cost>;
}

export interface Tenant {
  allowance(): Cost;
  load<T>(work: () => Promise<T>, o?: { priority?: PriorityOf; at?: Where; lane?: Lane; signal?: AbortSignal }): Promise<T | null>;
  take(id: string, lod: number, signal?: AbortSignal): Promise<GLTF | null>;
  give(id: string, lod: number): void;
  close(): void;
}

const full = (c: Partial<Cost>): Cost => ({ texture: c.texture ?? 0, geometry: c.geometry ?? 0 });

export class Tenants {
  private all = new Map<Tenant, () => void>();
  add(t: Tenant, sync: () => void) { this.all.set(t, sync); sync(); }
  delete(t: Tenant) { this.all.delete(t); }
  sync() { for (const f of this.all.values()) f(); }
}

export function join(s: Stream, reg: Tenants, group: string, o: TenantOptions): Tenant {
  const m = s.memory;
  const t: Tenant = {
    allowance: () => {
      const mine = m.pinned(group), others = m.held(), cap = m.limitOf(group) ?? {}, out = zero();
      for (const k of KINDS) {
        const want = Math.min(o.want[k] ?? Infinity, cap[k] ?? Infinity);
        const room = m.budget[k] - (others[k] - mine[k]);
        out[k] = Math.max(Number.isFinite(want) ? want * FLOOR : 0, Math.min(want, room));
      }
      return out;
    },
    load: async (work, q = {}) => {
      const p = q.priority ?? (q.at ? s.priorityAt(q.at, q.lane ?? Lane.refine) : (): Priority => ({ lane: q.lane ?? Lane.refine, score: 0 }));
      try { return await m.queue.run(typeof p === 'function' ? p : () => p, work, { signal: q.signal }); }
      catch (err) { if (err instanceof Cancelled && q.signal?.aborted) return null; throw err; }
    },
    take: (id, lod, signal) => s.content.files.take(id, lod, signal).catch((err) => { if (err instanceof Cancelled && signal?.aborted) return null; throw err; }),
    give: (id, lod) => s.content.files.give(id, lod),
    close: () => { reg.delete(t); m.pin(group, null); },
  };
  reg.add(t, () => m.pin(group, full(o.used())));
  return t;
}

export interface BuiltLevel<B> {
  value: B;
  meshes: Iterable<THREE.Mesh>;
  geometry?: number;
  free(): void;
}

export interface InstanceSpec<B> {
  entry: AssetEntry;
  levels: { level: number; reach: number; startup?: boolean }[];
  at: Where;
  build(g: GLTF, index: number): BuiltLevel<B> | Promise<BuiltLevel<B>>;
  show(levels: { index: number; reach: number; value: B }[]): void;
  fallback?: boolean;
  shareMaterials?: boolean;
  variant?: string;
  group?: string;
  weight?: number;
}

interface Made<B> { b: BuiltLevel<B>; meshes: THREE.Mesh[]; own: THREE.Material[] }

export function instances<B>(s: Stream, spec: InstanceSpec<B>): Chain {
  const { entry: e, group = 'props' } = spec, key = `${group}:${e.id}:${spec.variant ?? ''}`;
  const big = Math.max(...(e.scale?.size_m ?? [1, 1, 1]));
  const levels = spec.levels.map((l, i) => ({
    reach: l.reach, startup: l.startup,
    resource: s.content.derive<Made<B>>(`${key}:${fileOf(e, l.level)}`, e.id, l.level, async (g) => {
      const b = await spec.build(g, i), meshes = [...b.meshes], tex = new Set<THREE.Texture>(), own = meshes.map((m) => m.material as THREE.Material);
      let geometry = b.geometry ?? 0;
      for (const m of meshes) { geometry += geometryBytes(m.geometry); for (const mat of [m.material].flat()) texturesOf(mat, tex); }
      return { value: { b, meshes, own }, cost: { geometry }, textures: tex, free: () => b.free() };
    }, { group, stack: spec.shareMaterials ? { key, rank: i } : undefined }) as Resource<Made<B>>,
  }));
  const chain: { reach: number; resource: Resource<Made<B>> | null; startup?: boolean }[] = [...levels];
  if (spec.fallback) chain.push({ reach: (levels.at(-1)?.reach ?? 0) + 1, resource: null });
  let worn: THREE.Material[] = [];
  return s.add<Made<B>>({
    levels: chain, at: spec.at, together: true, weight: spec.weight ?? Math.min(2, 0.8 + big / 8),
    show: (shown) => {
      const list = [...shown.keys()].sort((a, b) => a - b).map((i) => ({ i, m: shown.get(i)! }));
      if (spec.shareMaterials) {
        const skin = new Map<string, THREE.Material>(), now = new Set<THREE.Material>();
        for (const { m } of list) for (const mat of m.own) if (mat.name && !skin.has(mat.name)) skin.set(mat.name, mat);
        for (const { m } of list) m.meshes.forEach((mesh, k) => { const mat = skin.get(m.own[k].name) ?? m.own[k]; mesh.material = mat; now.add(mat); });
        for (const mat of worn) if (!now.has(mat)) for (const t of texturesOf(mat)) t.dispose();
        worn = [...now];
      }
      spec.show(list.map(({ i, m }) => ({ index: i, reach: spec.levels[i].reach, value: m.b.value })));
    },
  });
}
