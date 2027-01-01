import type * as THREE from 'three/webgpu';
import type { Business, XZ } from '../../core/data.ts';
import { inPolygon } from '../../core/geo.ts';
import { hasWallCut, openBuilding } from './storefronts/wall-cut-lining.ts';
import { cutGeometry } from '../../core/inset-mesh.ts';
import { grow, openSoup, type InsetCut, type Insets, type Soup } from '../../core/insets.ts';
import { growInPieces } from './lead-facades/pieces.ts';
import { clipSpanSteps } from './storefronts/wall-cut-steps.ts';
import type { Model } from './model.ts';
import { clipSpans, cutsFor } from './storefronts/wall-cut.ts';
import type { TenantCover } from './named.ts';
import type { Packed } from './scene.ts';

const REACH = 20;
export const cutsAt = (all: Insets, m: Model) => (all.any ? cutsFor(all.near(m.box, REACH), m.id) : []);

export function cutPacked(p: Packed, cuts: readonly InsetCut[]): Packed {
  if (!cuts.length || !p.idx.length) return p;
  const c = clipSpans(cuts, p.f, 10, p.idx, p.spans);
  if (!c) return p;
  return { f: grow(p.f, 10, c, 0b11_0000_0000, 3), c: grow(p.c, 4, c, 0b1000), idx: Uint32Array.from(c.idx), spans: p.spans.map(([id], i) => [id, ...c.ranges[i]]), clipped: c };
}

export function* cutSteps(p: Packed, cuts: readonly InsetCut[]): Generator<void, Packed> {
  if (!cuts.length || !p.idx.length) return p;
  const r = yield* clipSpanSteps(cuts, p.f, p.idx, p.spans);
  if (!r) return p;
  const { c, idx } = r;
  yield;
  const f = yield* growInPieces(p.f, 10, c, 0b11_0000_0000, 3);
  yield;
  return { f, c: yield* growInPieces(p.c, 4, c, 0b1000), idx, spans: p.spans.map(([id], i) => [id, ...c.ranges[i]]), clipped: c };
}

export const cutCollision = (s: Soup, all: Insets, m: Model): Soup => {
  if (!all.any) return s;
  const cuts = cutsAt(all, m), host = { id: m.id, inside: (x: number, z: number) => inPolygon(m.b.polygon, x, z), top: m.b.baseY + m.b.height, bottom: m.b.baseY - 3 };
  return hasWallCut(cuts) ? openBuilding(s, cuts, m, host) : openSoup(s, cuts, host);
};

export function cutSigns<T extends { mesh: THREE.Mesh; ranges: number[]; total: number }>(sm: T, all: Insets) {
  const r = all.any ? cutGeometry(sm.mesh.geometry, all.list, { inPlace: true, manual: true, ranges: sm.ranges.map((a, i) => [a, sm.ranges[i + 1] ?? sm.total] as const) }) : null;
  return r ? { ...sm, ranges: r.ranges.map((q) => q[0]), total: r.clipped.idx.length, runs: r.clipped.runs } : { ...sm, runs: undefined };
}

export function insetCovers(all: Insets, list: readonly Business[]) {
  return all.list.flatMap((c) => list.filter((b) => c.tenants.includes(b.id)).map((business) => {
    const center: XZ = business.at ?? [(c.bounds.minX + c.bounds.maxX) / 2, (c.bounds.minZ + c.bounds.maxZ) / 2];
    const cover: Omit<TenantCover, 'own'> = { text: business.sign?.text || business.name, center, yaw: business.yaw ?? 0, width: 0, bottom: 0, top: 0 };
    return { buildingId: business.buildingId ?? c.building, business, cover: [cover] };
  }));
}
