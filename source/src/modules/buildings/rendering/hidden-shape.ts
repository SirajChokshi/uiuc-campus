import type * as THREE from 'three/webgpu';
import type { Slice } from '../scene.ts';

export function hiddenShape(scene: THREE.Object3D, slices: Set<Slice> | undefined) {
  if (!slices) return undefined;
  const mine = new Map<THREE.BufferAttribute, Slice>();
  for (const s of slices) if (s.saved && !s.replaced) mine.set(s.attr, s);
  let best: { g: THREE.BufferGeometry; s: Slice } | undefined;
  for (const group of scene.children) {
    if (!group.name.startsWith('buildings:')) continue;
    for (const o of group.children) {
      const g = (o as THREE.Mesh).geometry, s = g?.index ? mine.get(g.index) : undefined;
      if (s && g.attributes.aFace && g.attributes.position?.array && (!best || s.saved!.length > best.s.saved!.length)) best = { g, s };
    }
  }
  if (!best) return undefined;
  const P = best.g.attributes.position, src = best.s.saved!, map = new Map<number, number>(), idx = new Uint32Array(src.length), pos: number[] = [];
  for (let i = 0; i < src.length; i++) {
    let k = map.get(src[i]);
    if (k === undefined) { map.set(src[i], (k = map.size)); pos.push(P.getX(src[i]), P.getY(src[i]), P.getZ(src[i])); }
    idx[i] = k;
  }
  return { pos: Float32Array.from(pos), idx };
}

export function hiddenParts(scene: THREE.Object3D, slices: Set<Slice> | undefined): { mesh: THREE.Mesh; idx: ArrayLike<number> }[] {
  const out: { mesh: THREE.Mesh; idx: ArrayLike<number> }[] = [];
  if (!slices) return out;
  const mine = new Map<THREE.BufferAttribute, Slice[]>();
  for (const s of slices) if (s.saved && !s.replaced) { const l = mine.get(s.attr); if (l) l.push(s); else mine.set(s.attr, [s]); }
  if (!mine.size) return out;
  for (const group of scene.children) {
    if (!group.visible || !/^(buildings:|roofwork|balcony)/.test(group.name)) continue;
    for (const o of group.children) {
      const m = o as THREE.Mesh, g = m.geometry, l = g?.index ? mine.get(g.index) : undefined;
      if (!l || !m.visible) continue;
      if (l.length === 1) { out.push({ mesh: m, idx: l[0].saved! }); continue; }
      const idx = new Uint32Array(l.reduce((n, s) => n + s.saved!.length, 0));
      let at = 0;
      for (const s of l) { idx.set(s.saved!, at); at += s.saved!.length; }
      out.push({ mesh: m, idx });
    }
  }
  return out;
}
