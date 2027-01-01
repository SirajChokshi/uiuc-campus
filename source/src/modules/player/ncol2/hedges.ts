
import type { Entrance } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { refreshQueries, type Physics, type RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { decode } from '../../heroes/seals.ts';
import { withCarried } from '../../heroes/int-landmarks/carried.ts';
import stored from './hedges.json' with { type: 'json' };

export interface Baked { revision: string; cores: string }
export type Table = Record<string, Baked>;
export interface Core { ring: number[]; lo: number; hi: number }

export function unpack(s: string, [ox, oy, oz]: readonly number[] = [0, 0, 0]): Core[] {
  const v = decode(s), out: Core[] = [];
  for (let k = 0; k + 3 <= v.length;) {
    const n = Math.round(v[k] / 0.02);
    if (n < 3 || k + 3 + n * 2 > v.length) break;
    const ring: number[] = [];
    for (let i = 0; i < n; i++) ring.push(v[k + 3 + i * 2] + ox, v[k + 4 + i * 2] + oz);
    out.push({ ring, lo: v[k + 1] + oy, hi: v[k + 2] + oy });
    k += 3 + n * 2;
  }
  return out;
}

export function prisms(list: readonly Core[]) {
  const pos: number[] = [], idx: number[] = [];
  for (const { ring, lo, hi } of list) {
    const n = ring.length / 2, b = pos.length / 3;
    for (let i = 0; i < n; i++) pos.push(ring[i * 2], lo, ring[i * 2 + 1], ring[i * 2], hi, ring[i * 2 + 1]);
    for (let i = 0; i < n; i++) {
      const p = b + i * 2, q = b + ((i + 1) % n) * 2;
      idx.push(p, p + 1, q + 1, p, q + 1, q);
      if (i > 0 && i < n - 1) idx.push(b + 1, q + 1, p + 1, b, p, q);
    }
  }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
}

function outline({ ring }: Core) {
  const n = ring.length / 2, out: [number, number][] = [];
  let cx = 0, cz = 0;
  for (let i = 0; i < n; i++) {
    const ax = ring[i * 2], az = ring[i * 2 + 1], j = (i + 1) % n, ex = ring[j * 2] - ax, ez = ring[j * 2 + 1] - az, m = Math.ceil(Math.hypot(ex, ez) / 0.5);
    for (let s = 0; s < m; s++) out.push([ax + (ex * s) / m, az + (ez * s) / m]);
    cx += ax / n; cz += az / n;
  }
  out.push([cx, cz]);
  return out;
}

export function inWay(d: Pick<Entrance, 'at' | 'yaw' | 'width'>, x: number, z: number) {
  const [fx, fz] = yawForward(d.yaw ?? 0), px = x - d.at[0], pz = z - d.at[1], out = px * fx + pz * fz;
  return out > -1 && out < 6 && Math.abs(px * fz - pz * fx) < Math.max(1, Math.min(d.width ?? 1.4, 8) / 2 + 0.6);
}

export function clear(ctx: Ctx, c: Core, doors: readonly Entrance[]) {
  const pts = outline(c), [cx, cz] = pts[pts.length - 1], world = ctx.services.world;
  let r = 0;
  for (const [x, z] of pts) r = Math.max(r, Math.hypot(x - cx, z - cz));
  const near = doors.filter((d) => Math.hypot(d.at[0] - cx, d.at[1] - cz) < r + 12);
  const seats = (world?.anchorsNear?.(cx, cz, r + 1) ?? []).filter((a) => a.y > c.lo - 0.5 && a.y < c.hi + 1);
  const under = world?.surfaceAt(cx, cz, c.lo + 0.4);
  if (under === 'asphalt' || under === 'water') return false;
  return pts.every(([x, z]) => !near.some((d) => inWay(d, x, z)) && !world?.cuts?.clears(x, z, 0.5) && !seats.some((a) => Math.hypot(a.x - x, a.z - z) < 1));
}

interface Site { col: RAPIER.Collider; host: RAPIER.Collider }

export class Hedges {
  readonly sites: Site[] = [];
  private physics: Physics;
  constructor(physics: Physics) { this.physics = physics; }

  add(id: string, list: readonly Core[], host: RAPIER.Collider) {
    if (!list.length) return;
    const { pos, idx } = prisms(list);
    this.sites.push({ col: this.physics.addTrimesh(pos, idx, { kind: 'hedge', id }), host });
  }

  sync() {
    let changed = false;
    for (const { col, host } of this.sites) {
      const on = host.isValid() && host.isEnabled();
      if (col.isEnabled() !== on) { col.setEnabled(on); changed = true; }
    }
    if (changed) refreshQueries(this.physics);
  }
}

export function raiseHedges(ctx: Ctx, table: Table = stored) {
  const { heroes, landmarks, buildings } = ctx.services, ph = ctx.physics;
  table = withCarried(table, 'hedges', heroes?.list ?? [], (id) => ctx.assets?.get?.(id));
  const found = (heroes?.list ?? []).filter((h) => h.ownsCollision && Object.hasOwn(table, h.id) && ctx.assets.get(h.id)?.extra?.revision === table[h.id].revision);
  if (!found.length) return;
  const hosts = new Map<string, RAPIER.Collider>();
  ph.world.forEachCollider((c) => {
    const t = ph.tagOf(c);
    if (t?.id && (t.kind === 'building' || t.kind === 'landmark') && c.shapeType() === ph.R.ShapeType.TriMesh) hosts.set(t.id, c);
  });
  const hedges = new Hedges(ph);
  for (const h of found) {
    const l = h.landmark ? landmarks?.get(h.landmark) : undefined;
    const host = hosts.get(l?.buildingId ?? h.spec.buildings?.[0] ?? h.landmark ?? h.id);
    if (!host) continue;
    const [ox, , oz] = h.spec.origin, doors: Entrance[] = [];
    for (const b of ctx.geo.buildingsNear(ox, oz, (h.spec.radius ?? 80) + 60)) doors.push(...(buildings?.entrances(b) ?? b.entrances ?? []));
    hedges.add(h.id, unpack(table[h.id].cores, h.spec.origin).filter((c) => clear(ctx, c, doors)), host);
  }
  refreshQueries(ph);
  hedges.sync();
  const sync = () => hedges.sync();
  ctx.events.on('interior:enter', sync);
  ctx.events.on('interior:exit', sync);
  ph.beforeStep.add(sync);
  return hedges;
}
