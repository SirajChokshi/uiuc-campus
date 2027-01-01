import type * as THREE from 'three/webgpu';
import { seated } from './walkin-dh-seat-state.ts';
import { Opening } from './walkin-dh-steps-cut.ts';
import type { Block } from './walkin-dh-steps-hook.ts';
import type { Layout } from './walkin-dh-steps-plan.ts';
import { FILLS, fillOf, unrailed, type Fill } from './walkin-rest-authored-plan.ts';
import { Soup, toFrame, type Frame } from './walkin-sill-probe.ts';

export function filledSoup<T extends { v: Float32Array; i: Uint32Array }>(spec: object, soup: T): T {
  const exits = seated(spec).exits, id = (spec as { id?: string }).id;
  if (!exits || !id) return soup;
  for (const k in FILLS) {
    const [of, exit] = k.split(':'), F = of === id ? fillOf(id, exit, exits[exit]) : undefined;
    if (F) soup = unrailed(F, soup);
  }
  return soup;
}

export function hideRails(F: Fill, S: Soup, floor: number) {
  const only = new Soup();
  only.srcs = S.srcs;
  for (let t = 0; t < S.n; t++) if (F.rails.wears.test((S.srcs[S.src[t]].mesh.material as THREE.Material).name)) only.add(S.t.subarray(t * 9, t * 9 + 9), S.k[t], S.src[t], S.at[t]);
  const B = F.rails.box;
  return new Opening(only, [B[0], B[1] + floor, B[2], B[3], B[4] + floor, F.rails.upTo]);
}

export const fillBlocks = (F: Fill, L: Layout): Block[] => L.treads.map((t) => [L.s0, L.inY - F.sunk - 0.3, t.a0, L.s1, t.y, t.a1]);

export function overFill(f: Frame, L: Layout, p: { x: number; y: number; z: number }): number | undefined {
  const [s, y, a] = toFrame(f, p.x, p.y, p.z);
  if (s < L.s0 || s > L.s1) return undefined;
  const t = L.treads.find((q) => a >= q.a0 && a <= q.a1);
  return t && y < t.y - 0.3 && y > t.y - 1.5 ? f.y + t.y : undefined;
}

export function coveredAt(spec: { id: string } | undefined, exit: string | undefined, root: THREE.Object3D): Set<THREE.Object3D> | undefined {
  const F = spec && exit ? fillOf(spec.id, exit, seated(spec).exits?.[exit]) : undefined;
  if (!F) return undefined;
  const out = new Set<THREE.Object3D>();
  root.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m && F.rails.wears.test(m.name)) out.add(o); });
  return out;
}
