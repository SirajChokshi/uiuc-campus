import * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../core/assets.ts';
import type { Prop } from '../../core/data.ts';
import { cutGeometry } from '../../core/inset-mesh.ts';
import { clipTriangles, grow, type InsetCut, type Insets } from '../../core/insets.ts';
import type { Collider } from './build.ts';
import type { Spot } from './fixtures.ts';
import type { Copy, Merged } from './kit/merge.ts';
import { STRIDE } from './kit/retained.ts';
import { sliceX, sliceY, slid } from './kit/spec.ts';
import type { Soup } from './mesh.ts';

export function withoutInset<E extends AssetEntry>(entries: E[], all: Insets, props: readonly Prop[], ground: (x: number, z: number) => number): E[] {
  if (!all.any) return entries;
  let byProp: Map<string, Prop> | undefined;
  return entries.flatMap((e) => {
    const list = e.extra?.placements;
    if (!Array.isArray(list) || !list.length || !(e.extra?.storefront || e.category === 'storefronts')) return [e];
    const kept = (list as { business_id?: string; prop_id?: string; at?: number[]; y?: number; y_offset?: number }[]).filter((p) => {
      if (!p) return true;
      if (all.owns(p.business_id)) return false;
      if (p.business_id) return true;
      const at = p.at ?? (p.prop_id ? (byProp ??= new Map(props.map((q) => [q.id, q]))).get(p.prop_id)?.at : undefined);
      return !at || !all.cuts(at[0], ground(at[0], at[1]) + (Number(p.y) || Number(p.y_offset) || 0) + 0.3, at[1]);
    });
    return kept.length === list.length ? [e] : kept.length ? [{ ...e, extra: { ...e.extra, placements: kept } }] : [];
  });
}

export function cutSoup(g: THREE.BufferGeometry, cuts: readonly InsetCut[]) {
  const old = (g.userData.ranges ?? []) as Soup['ranges'], ranges: [number, number][] = [], at: number[] = [];
  let end = 0;
  for (const r of old) {
    if (r.start > end) ranges.push([end, r.start]);
    at.push(ranges.length); ranges.push([r.start, (end = r.start + r.count)]);
  }
  if (end < g.index!.count) ranges.push([end, g.index!.count]);
  const c = cutGeometry(g, cuts, { ranges, final: true, inPlace: true, flat: { surf: 0b100, glow: 0b1100, cell: 0b1111, room: 0b1111 } });
  if (!c) return g;
  g.userData.ranges = old.map((r, i) => ({ owner: r.owner, start: c.ranges[at[i]][0], count: c.ranges[at[i]][1] - c.ranges[at[i]][0] })).filter((r) => r.count);
  return c.geometry.index!.count ? g : null;
}

export function buried(s: Spot, cuts: readonly InsetCut[]) {
  const { min, max } = s.fx, x = ((min[0] + max[0]) / 2) * s.scale[0], y = ((min[1] + max[1]) / 2) * s.scale[1], z = ((min[2] + max[2]) / 2) * s.scale[2], c = Math.cos(s.yaw), n = Math.sin(s.yaw);
  return cuts.some((q) => q.has(s.x + x * c + z * n, s.y + y, s.z - x * n + z * c));
}

export function trimCollider(k: Collider, cuts: readonly InsetCut[]): Collider[] {
  const alongX = k.s.x >= k.s.z, len = alongX ? k.s.x : k.s.z, co = Math.cos(k.yaw), si = Math.sin(k.yaw);
  const ax = alongX ? co : si, az = alongX ? -si : co, n = Math.max(1, Math.min(60, Math.ceil(len / 0.4)));
  if (!cuts.some((c) => c.touches([k.c.x - len, k.c.y - k.s.y / 2, k.c.z - len, k.c.x + len, k.c.y + k.s.y / 2, k.c.z + len]))) return [k];
  const out: Collider[] = [];
  let from = -1, hit = false;
  for (let i = 0; i <= n; i++) {
    const t = ((i + 0.5) / n - 0.5) * len, free = i < n && !cuts.some((c) => c.has(k.c.x + ax * t, k.c.y, k.c.z + az * t));
    if (!free && i < n) hit = true;
    if (free && from < 0) from = i;
    if (!free && from >= 0) {
      const m = ((from + i) / 2 / n - 0.5) * len, l = ((i - from) / n) * len;
      out.push({ ...k, c: { x: k.c.x + ax * m, y: k.c.y, z: k.c.z + az * m }, s: { ...k.s, [alongX ? 'x' : 'z']: l } });
      from = -1;
    }
  }
  return hit ? out : [k];
}

const M4 = new THREE.Matrix4(), AT = new THREE.Vector3(), TURN = new THREE.Quaternion(), SIZE = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const trimmed = new WeakMap<Spot, { from: Merged; of: Merged | null; color?: Copy['color'] }>();

export function trimCopy(c: Copy, cuts: readonly InsetCut[]): Copy | null {
  let t = trimmed.get(c.s);
  if (!t || t.from !== c.of) {
    const { s, margins: K } = c, [sx, sy, sz] = s.scale, O = c.box, box = [O.min.x, O.min.y, O.min.z, O.max.x, O.max.y, O.max.z];
    t = { from: c.of, of: c.of };
    if (sx && sy && cuts.some((k) => k.touches(box, 1))) {
      const e = M4.compose(AT.set(s.x, s.y, s.z), TURN.setFromAxisAngle(UP, s.yaw), SIZE.fromArray(s.scale)).elements;
      let hit = false;
      const all = c.of.pieces.map((q, i) => {
        let v = q.v;
        if (K?.border) {
          v = v.slice();
          for (let a = 0; a < v.length; a += STRIDE) { v[a] = sliceX(K, v[a], sx) / sx; v[a + 1] = slid(K, sy, sliceY(K, v[a + 1], sy), s.slide) / sy; }
        }
        const r = clipTriangles(cuts, v, STRIDE, q.ix, [[0, q.ix.length]], e);
        if (!r) return { i, q: { ...q, v } };
        hit = true;
        return { i, q: { ...q, v: grow(v, STRIDE, r, 1 << 11), ix: Uint32Array.from(r.idx.slice(0, r.runs[0].start)) } };
      }).filter((o) => o.q.ix.length);
      if (hit) t = { from: c.of, of: all.length ? { tier: c.of.tier, pieces: all.map((o) => o.q), free: () => {} } : null, color: (i) => c.color(all[i].i) };
    }
    trimmed.set(s, t);
  }
  return t.of === c.of ? c : t.of && { ...c, of: t.of, margins: undefined, color: t.color! };
}
