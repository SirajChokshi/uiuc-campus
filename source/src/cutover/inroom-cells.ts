import * as THREE from 'three/webgpu';
import type { Any } from './api.ts';




const plain = THREE.Object3D.prototype.onBeforeRender;

let hook: Any = null;
const watched = new WeakSet<object>();

export function watchCells(pipe: Any) {
  const C = pipe?.cellCulling;
  if (hook || !C || watched.has(C) || typeof C.sift !== 'function') return;
  watched.add(C);
  const sift = C.sift, own = Object.hasOwn(C, 'sift');
  C.sift = function (L: Any[], ...rest: Any[]) {
    const fresh: Any[] = [];
    for (let i = 0; i < L.length; i++) { const o = L[i].object; if (o._cells && o.onBeforeRender === plain) fresh.push(o); }
    const out = sift.call(this, L, ...rest);
    const o = fresh.find((m) => m.onBeforeRender !== plain);
    if (o) { hook = o.onBeforeRender; if (own) C.sift = sift; else delete C.sift; }
    return out;
  };
}

function bare<T>(meshes: readonly Any[], f: () => T): T {
  const off: Any[] = [];
  for (const o of meshes) if (o.onBeforeRender === hook && o._cells) { o.onBeforeRender = plain; off.push(o); }
  try { return f(); } finally { for (const o of off) o.onBeforeRender = hook; }
}

const followed = new WeakSet<object>();

function follow(F: Any) {
  if (!F || followed.has(F) || typeof F.current !== 'function' || !Array.isArray(F.pieces)) return;
  followed.add(F);
  const cut = F.pieces.filter((p: Any) => p.mesh?._cells);
  if (!cut.length) return;
  const current = F.current, meshes = cut.map((p: Any) => p.mesh);
  F.current = function () {
    for (let i = 0; i < cut.length; i++) if (cut[i].mesh.geometry !== cut[i].g) return bare(meshes, () => current.call(this));
    return current.call(this);
  };
}

export function gatherCutCells(cover: Any): boolean {
  if (!cover || typeof cover.work !== 'function' || typeof cover.pick !== 'function' || !('parts' in cover)) return false;
  const { work, pick } = cover;
  cover.work = function (all?: boolean) {
    if (hook && this.root && !this.full && !this.job && Array.isArray(this.parts)) return bare(this.parts, () => work.call(this, all));
    return work.call(this, all);
  };
  cover.pick = function (shell: Any) {
    if (hook && this.full) follow(this.full);
    return pick.call(this, shell);
  };
  return true;
}
