
import type * as THREE from 'three/webgpu';
import { onEarly, watchLater } from '../../../core/hillclimb/load/ldmods-later.ts';
import type { Mat } from '../mesher.ts';
import { calm, matte, plaster } from '../v2/finishfix-ceiling.ts';

type Node = THREE.MeshStandardNodeMaterial;
interface Held { m: THREE.Material; meshes: THREE.Mesh[]; matte?: boolean; calm?: boolean }
interface Watch { owner: object; held: Map<Mat, Held>; making: boolean; early: boolean; spoiled: boolean; quiet: number; touch?: 'matte' | 'calm' }

let now: Watch | null = null;

export const remaking = (owner: object) => now?.owner === owner;

export function watchedGet(k: Mat, had: THREE.Material | undefined, make: () => THREE.Material): THREE.Material {
  const w = now!;
  let m = had, h = w.held.get(k);
  if (!m) {
    w.making = true; w.early = false;
    try { m = make(); } finally { w.making = false; }
    if (w.early) w.held.set(k, (h = { m, meshes: [] }));
  }
  if (h) {
    if (w.touch) h[w.touch] = true;
    else if (!w.quiet) w.spoiled = true;
  }
  return m;
}

export function forMeshes<T>(fn: () => T): T {
  const w = now;
  if (!w) return fn();
  w.quiet++;
  try { return fn(); } finally { w.quiet--; }
}

export function wears(k: Mat, mesh: THREE.Mesh) { now?.held.get(k)?.meshes.push(mesh); }

export function toTouch(kind: 'matte' | 'calm', get: () => THREE.Material): THREE.Material | undefined {
  const w = now;
  if (!w) return get();
  w.touch = kind;
  try {
    const m = get();
    for (const h of w.held.values()) if (h.m === m) return undefined;
    return m;
  } finally { w.touch = undefined; }
}

export function watchRemaking<T>(key: object, owner: object, make: () => T, again: (k: Mat, old: THREE.Material) => THREE.Material): { made: T; missing?: Promise<void>; remake?: () => void } {
  const w: Watch = { owner, held: new Map(), making: false, early: false, spoiled: false, quiet: 0 };
  const was = now;
  now = w;
  onEarly(() => { if (w.making) w.early = true; else w.spoiled = true; });
  let got: { made: T; missing?: Promise<void> };
  try { got = watchLater(key, make); } finally { now = was; onEarly(null); }
  if (!got.missing || w.spoiled || !w.held.size) return got;
  return {
    ...got,
    remake() {
      for (const [k, h] of w.held) {
        const m = again(k, h.m) as Node;
        if (h.matte && plaster(k)) matte(m);
        if (h.calm) calm(k, () => m);
        for (const mesh of h.meshes) mesh.material = m;
      }
    },
  };
}

export function watchPieces(key: object, owner: object, again: (k: Mat, old: THREE.Material) => THREE.Material) {
  const w: Watch = { owner, held: new Map(), making: false, early: false, spoiled: false, quiet: 0 }, missing: Promise<void>[] = [];
  return {
    run<T>(fn: () => T): T {
      const was = now;
      now = w;
      onEarly(() => { if (w.making) w.early = true; else w.spoiled = true; });
      try { const got = watchLater(key, fn); if (got.missing) missing.push(got.missing); return got.made; } finally { now = was; onEarly(null); }
    },
    end(): { missing?: Promise<void>; remake?: () => void } {
      if (!missing.length) return {};
      const all = Promise.all(missing).then(() => {});
      if (w.spoiled || !w.held.size) return { missing: all };
      return { missing: all, remake: () => {
        for (const [k, h] of w.held) {
          const m = again(k, h.m) as Node;
          if (h.matte && plaster(k)) matte(m);
          if (h.calm) calm(k, () => m);
          for (const mesh of h.meshes) mesh.material = m;
        }
      } };
    },
  };
}
