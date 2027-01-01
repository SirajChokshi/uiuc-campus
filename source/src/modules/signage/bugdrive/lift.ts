import * as THREE from 'three/webgpu';
import type { Spot } from '../fixtures.ts';
import type { Merged, Mode } from '../kit/merge.ts';
import { STRIDE } from '../kit/retained.ts';

interface Part { geo: THREE.BufferGeometry; mat: THREE.Material; local: THREE.Matrix4; tint?: THREE.Color }
interface Model { parts: Part[]; tris: number; list: Spot[]; merged?: Merged; box: THREE.Box3 }
interface Level { model?: Model; seen: { x: number; z: number };   lent?: number }

export interface Batches {
  group: THREE.Object3D;
  sets: Set<Spot[]>;
  pairs: Map<string, { near?: Model; far?: Model }>;
  chains: Map<string, { levels: Level[]; base: Model }>;
  shared?: THREE.Object3D;
  shown(s: Spot): boolean;
  tint(p: Part, s: Spot): THREE.Color | undefined;
  redraw(): void;
}

export interface Lifted { view: THREE.Group; keep(): void; drop(back: boolean): void }

const ONE = new THREE.Color(1, 1, 1);

function alone(of: Merged, mode: Mode, s: Spot, color: (i: number) => THREE.Color | undefined) {
  const [sx, sy, sz] = s.scale, list = of.pieces.map((q, i) => ({ q, i })).filter(({ q }) => q.mode === mode);
  const nv = list.reduce((n, { q }) => n + q.v.length / STRIDE, 0), ni = list.reduce((n, { q }) => n + q.ix.length, 0);
  const out = new Float32Array(nv * STRIDE), index = new Uint32Array(ni);
  let o = 0, j = 0;
  for (const { q, i } of list) {
    const k = (q.tinted && color(i)) || ONE, base = o / STRIDE;
    out.set(q.v, o);
    for (let a = 0; a < q.v.length; a += STRIDE, o += STRIDE) {
      out[o] *= sx; out[o + 1] *= sy; out[o + 2] *= sz;
      const nx = out[o + 3] / sx, ny = out[o + 4] / sy, nz = out[o + 5] / sz, l = 1 / (Math.hypot(nx, ny, nz) || 1);
      out[o + 3] = nx * l; out[o + 4] = ny * l; out[o + 5] = nz * l;
      out[o + 8] *= k.r; out[o + 9] *= k.g; out[o + 10] *= k.b;
    }
    for (let a = 0; a < q.ix.length; a++) index[j++] = q.ix[a] + base;
  }
  const g = new THREE.BufferGeometry(), buf = new THREE.InterleavedBuffer(out, STRIDE);
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(buf, 3, 0));
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(buf, 3, 3));
  g.setAttribute('uv', new THREE.InterleavedBufferAttribute(buf, 2, 6));
  g.setAttribute('tint', new THREE.InterleavedBufferAttribute(buf, 4, 8));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

export function lift(B: Batches, set: Spot[], s: Spot): Lifted | null {
  if (!B.sets.has(set) || !B.shown(s) || !set.includes(s)) return null;
  const c = B.chains.get(s.fx.id), p = B.pairs.get(s.fx.id);
  const have: { m: Model; l?: Level }[] = c ? [...c.levels.flatMap((l) => (l.model && (!c.base.merged || l.model.merged) ? [{ m: l.model, l }] : [])), { m: c.base }]
    : [p?.near, p?.far].flatMap((m) => (m ? [{ m }] : []));
  const from = have.findIndex(({ m }) => m.list.includes(s));
  if (from < 0) return null;
  const { m, l } = have.slice(from).find(({ m }) => m.tris <= 8000) ?? have[have.length - 1];
  const view = new THREE.Group(), inner = new THREE.Group(), own: { dispose(): void }[] = [];
  view.name = `signage-knocked-${s.fx.type}`; view.userData.static = false;
  view.add(inner);
  if (m.merged) {
    for (const mode of new Set(m.merged.pieces.map((q) => q.mode))) {
      const mat = (B.shared?.children as THREE.Mesh[] | undefined)?.map((o) => o.material as THREE.Material).find((q) => q?.name === `signage.merged.${mode}`);
      if (!mat) { for (const t of own) t.dispose(); return null; }
      const g = alone(m.merged, mode, s, (i) => B.tint(m.parts[i], s)), o = new THREE.Mesh(g, mat);
      o.castShadow = o.receiveShadow = true;
      own.push(g); inner.add(o);
    }
  } else {
    inner.scale.fromArray(s.scale);
    for (const q of m.parts) {
      const o = new THREE.InstancedMesh(q.geo, q.mat, 1), tint = B.tint(q, s);
      o.setMatrixAt(0, q.local);
      if (tint) o.setColorAt(0, tint);
      o.computeBoundingSphere();
      o.castShadow = !q.mat.transparent; o.receiveShadow = true;
      if (s.fx.scope.hifi && q.mat.transparent) o.renderOrder = 1;
      own.push(o); inner.add(o);
    }
  }
  set.splice(set.indexOf(s), 1);
  if (l) l.lent = (l.lent ?? 0) + 1;
  B.redraw();
  B.group.add(view);
  return {
    view,
    keep: () => { if (l) l.seen = { x: view.position.x, z: view.position.z }; },
    drop: (back) => {
      if (l && view.parent) l.lent!--;
      view.removeFromParent();
      for (const t of own.splice(0)) t.dispose();
      if (back && B.sets.has(set)) { set.push(s); B.redraw(); }
    },
  };
}

export function carryLettering(meshes: readonly THREE.Mesh[], s: Spot, view: THREE.Object3D) {
  const { min, max } = s.fx, [sx, sy, sz] = s.scale, co = Math.cos(s.yaw), si = Math.sin(s.yaw), pad = 0.04;
  const undo: (() => void)[] = [];
  let found = 0;
  for (const mesh of meshes) {
    if (mesh.name !== 'signage-signs') continue;
    const g = mesh.geometry, idx = g.index, P = g.attributes.position?.array as Float32Array | undefined, glow = g.attributes.glow?.array as Float32Array | undefined;
    if (!idx?.array || !P || !glow) continue;
    const arr = idx.array as Uint16Array | Uint32Array, saved = (g.userData.saved ?? arr) as typeof arr;
    const inside = (i: number) => {
      if (glow[i * 4 + 2] !== s.owner + 1) return false;
      const dx = P[i * 3] - s.x, y = P[i * 3 + 1] - s.y, dz = P[i * 3 + 2] - s.z, x = dx * co - dz * si, z = dx * si + dz * co;
      return x > min[0] * sx - pad && x < max[0] * sx + pad && y > min[1] * sy - pad && y < max[1] * sy + pad && z > min[2] * sz - pad && z < max[2] * sz + pad;
    };
    const at: number[] = [], map = new Map<number, number>();
    for (let i = 0; i + 2 < arr.length; i += 3) {
      if (arr[i] === arr[i + 1] || !inside(arr[i]) || !inside(arr[i + 1]) || !inside(arr[i + 2])) continue;
      at.push(i);
      for (let k = 0; k < 3; k++) if (!map.has(arr[i + k])) map.set(arr[i + k], map.size);
    }
    if (!at.length) continue;
    found += at.length;
    const part = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(g.attributes)) {
      const n = a.itemSize, src = a.array as Float32Array, dst = new Float32Array(map.size * n);
      for (const [i, j] of map) {
        for (let k = 0; k < n; k++) dst[j * n + k] = src[i * n + k];
        if (name !== 'position' && name !== 'normal') continue;
        const moved = name === 'position', dx = dst[j * 3] - (moved ? s.x : 0), dz = dst[j * 3 + 2] - (moved ? s.z : 0);
        dst[j * 3] = dx * co - dz * si; dst[j * 3 + 2] = dx * si + dz * co;
        if (moved) dst[j * 3 + 1] -= s.y;
      }
      part.setAttribute(name, new THREE.BufferAttribute(dst, n));
    }
    const was = at.flatMap((i) => [saved[i], saved[i + 1], saved[i + 2]]);
    part.setIndex(was.map((i) => map.get(i)!));
    part.computeBoundingSphere();
    const o = new THREE.Mesh(part, mesh.material);
    o.receiveShadow = true;
    view.add(o);
    for (const i of at) arr[i + 1] = arr[i + 2] = arr[i];
    idx.needsUpdate = true;
    undo.push(() => {
      at.forEach((i, n) => { arr[i + 1] = was[n * 3 + 1]; arr[i + 2] = was[n * 3 + 2]; });
      idx.needsUpdate = true;
      o.removeFromParent(); part.dispose();
    });
  }
  return { found, undo: () => { for (const f of undo.splice(0)) f(); } };
}
