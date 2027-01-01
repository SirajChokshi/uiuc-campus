
import { refreshQueries, type Physics, type RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Traversal } from '../moves/parkour.ts';
import { withCarried } from '../../heroes/int-landmarks/carried.ts';
import stored from './rails.json' with { type: 'json' };

export interface Baked { revision: string;   solid: number[];   held: number[] }
export type Table = Record<string, Baked>;
export const STRIDE = 8;

export function sheets(seg: ArrayLike<number>) {
  const n = Math.floor(seg.length / STRIDE), pos = new Float32Array(n * 12), idx = new Uint32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const k = i * STRIDE, s = seg;
    pos.set([s[k], s[k + 2], s[k + 1], s[k + 4], s[k + 6], s[k + 5], s[k + 4], s[k + 7], s[k + 5], s[k], s[k + 3], s[k + 1]], i * 12);
    const b = i * 4;
    idx.set([b, b + 1, b + 2, b, b + 2, b + 3], i * 6);
  }
  return { pos, idx };
}

export function crosses(seg: ArrayLike<number>, m: Pick<Traversal, 'from' | 'dx' | 'dz' | 'length' | 'top' | 'kind'>) {
  const ox = m.from.x, oz = m.from.z, far = m.length + (m.kind === 'mantle' ? 0.35 : 0.2);
  for (let k = 0; k + STRIDE <= seg.length; k += STRIDE) {
    const ax = seg[k] - ox, az = seg[k + 1] - oz, bx = seg[k + 4] - ox, bz = seg[k + 5] - oz;
    const va = az * m.dx - ax * m.dz, vb = bz * m.dx - bx * m.dz;
    if ((va > 0.25 && vb > 0.25) || (va < -0.25 && vb < -0.25)) continue;
    const ua = ax * m.dx + az * m.dz, ub = bx * m.dx + bz * m.dz;
    const t = va === vb ? 0 : Math.min(1, Math.max(0, va / (va - vb))), u = ua + (ub - ua) * t;
    if (u < -0.1 || u > far) continue;
    const bottom = seg[k + 2] + (seg[k + 6] - seg[k + 2]) * t, top = seg[k + 3] + (seg[k + 7] - seg[k + 3]) * t;
    if (top > m.top - 0.15 && bottom < m.top + 1.2) return true;
  }
  return false;
}

interface Site { seg: Float32Array; minX: number; minZ: number; maxX: number; maxZ: number; hidden: () => boolean; col: RAPIER.Collider | null }

export class Rails {
  private sites: Site[] = [];
  private physics: Physics;
  constructor(physics: Physics) { this.physics = physics; }

  add(id: string, b: Baked, [ox, oy, oz]: readonly number[], hidden: () => boolean) {
    const seg = Float32Array.from([...b.solid, ...b.held], (v, i) => v + [ox, oz, oy, oy][i % 4]);
    const site: Site = { seg, minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity, hidden, col: null };
    for (let k = 0; k < seg.length; k += 4) {
      site.minX = Math.min(site.minX, seg[k]); site.maxX = Math.max(site.maxX, seg[k]);
      site.minZ = Math.min(site.minZ, seg[k + 1]); site.maxZ = Math.max(site.maxZ, seg[k + 1]);
    }
    if (b.solid.length >= STRIDE) {
      const { pos, idx } = sheets(seg.subarray(0, b.solid.length));
      site.col = this.physics.addTrimesh(pos, idx, { kind: 'handrail', id });
    }
    this.sites.push(site);
  }

  sync() {
    let changed = false;
    for (const s of this.sites) if (s.col && s.col.isEnabled() === s.hidden()) { s.col.setEnabled(!s.col.isEnabled()); changed = true; }
    if (changed) refreshQueries(this.physics);
  }

  bars(m: Traversal) {
    for (const s of this.sites) {
      if (m.from.x < s.minX - 5 || m.from.x > s.maxX + 5 || m.from.z < s.minZ - 5 || m.from.z > s.maxZ + 5) continue;
      if (crosses(s.seg, m) && !s.hidden()) return true;
    }
    return false;
  }
}

const live = new WeakMap<Ctx, Rails>();

export function raiseRails(ctx: Ctx, table: Table = stored) {
  const { heroes, landmarks } = ctx.services, ph = ctx.physics;
  table = withCarried(table, 'rails', heroes?.list ?? [], (id) => ctx.assets?.get?.(id));
  const found = (heroes?.list ?? []).filter((h) => h.ownsCollision && Object.hasOwn(table, h.id) && ctx.assets.get(h.id)?.extra?.revision === table[h.id].revision);
  if (!found.length) return;
  const hosts = new Map<string, RAPIER.Collider>();
  ph.world.forEachCollider((c) => {
    const t = ph.tagOf(c);
    if (t?.id && (t.kind === 'building' || t.kind === 'landmark') && c.shapeType() === ph.R.ShapeType.TriMesh) hosts.set(t.id, c);
  });
  const rails = new Rails(ph);
  for (const h of found) {
    const l = h.landmark ? landmarks?.get(h.landmark) : undefined;
    const host = hosts.get(l?.buildingId ?? h.spec.buildings?.[0] ?? h.landmark ?? h.id);
    if (host) rails.add(h.id, table[h.id], h.spec.origin, () => !host.isValid() || !host.isEnabled());
  }
  live.set(ctx, rails);
  refreshQueries(ph);
  rails.sync();
  const sync = () => rails.sync();
  ctx.events.on('interior:enter', sync);
  ctx.events.on('interior:exit', sync);
  ph.beforeStep.add(sync);
}
export const railed = (ctx: Ctx, m: Traversal) => live.get(ctx)?.bars(m) ?? false;
