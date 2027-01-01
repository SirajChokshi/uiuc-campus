import type { Building, Entrance, XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim } from '../../characters/api.ts';
import { dist, type Obstacles, type RoadGraph } from '../nav.ts';
import type { Host } from '../tactics/host.ts';
import type { Hideouts } from '../tactics/shelter.ts';

export type SpotKind = 'alley' | 'door' | 'car' | 'nook' | 'corner' | 'exit';
export interface Spot { kind: SpotKind; at: XZ; look: XZ; taken: boolean }

export interface Ground {
  obs: Pick<Obstacles, 'free' | 'sees' | 'inBuilding' | 'clear'>;
  roads: Pick<RoadGraph, 'snap'>;
  walks: Pick<RoadGraph, 'snap'>;
  buildings(x: number, z: number, r: number): Iterable<Building>;
  entrances(b: Building): Entrance[];
  parked(x: number, z: number, r: number): { x: number; z: number; yaw: number; w: number; l: number }[];
  hideout(x: number, z: number): string | null;
}

const WORTH: Record<SpotKind, number> = { alley: -12, nook: -8, car: -3, door: 0, corner: 2, exit: 0 };

export function survey(g: Ground, x: number, z: number, r: number): Spot[] {
  const out: Spot[] = [];
  const add = (kind: SpotKind, px: number, pz: number, look: XZ, gap = 7) => {
    if (dist(px, pz, x, z) > r + 10 || !g.obs.free(px, pz, 0.6) || out.some((s) => dist(s.at[0], s.at[1], px, pz) < gap)) return false;
    out.push({ kind, at: [px, pz], look, taken: false });
    return true;
  };
  for (const k of [0.35, 0.65, 0.95]) for (let i = 0; i < 12; i++) {
    const a = i * 0.5236 + k * 3, px = x + Math.cos(a) * r * k, pz = z + Math.sin(a) * r * k;
    if (g.obs.inBuilding(px, pz)) continue;
    const h = g.hideout(px, pz);
    if (h === 'alley' || h === 'covered' || h === 'nook') add(h === 'nook' ? 'nook' : 'alley', px, pz, [px + Math.cos(a) * 8, pz + Math.sin(a) * 8], 14);
  }
  let cars = 0;
  for (const v of g.parked(x, z, r)) {
    if (cars >= 6) break;
    const [fx, fz] = yawForward(v.yaw), side = (x - v.x) * -fz + (z - v.z) * fx > 0 ? -1 : 1, o = (v.w / 2 + 1.3) * side;
    if (add('car', v.x - fz * o, v.z + fx * o, [v.x + fx * v.l, v.z + fz * v.l], 10)) cars++;
  }
  const doors: { e: Entrance; d: number }[] = [];
  for (const b of g.buildings(x, z, r)) for (const e of g.entrances(b) ?? []) { const d = dist(e.at[0], e.at[1], x, z); if (d < r) doors.push({ e, d }); }
  doors.sort((a, b) => a.d - b.d);
  let n = 0;
  for (const { e } of doors) {
    if (n >= 8) break;
    const [fx, fz] = yawForward(e.yaw), o = e.steps || e.treatment === 'porch' || e.treatment === 'stoop' ? 5 : 3.5;
    if (add('door', e.at[0] + fx * o, e.at[1] + fz * o, [e.at[0], e.at[1]], 10)) n++;
  }
  let corners = 0;
  for (const b of g.buildings(x, z, r)) {
    const ring = b.polygon?.[0];
    if (!ring || ring.length < 3 || b.height < 2.5) continue;
    let mx = 0, mz = 0;
    for (const [px, pz] of ring) { mx += px / ring.length; mz += pz / ring.length; }
    for (const [px, pz] of ring) {
      const d = dist(px, pz, x, z), l = dist(px, pz, mx, mz) || 1;
      if (corners >= 6 || d > r || d < 6) continue;
      const ox = (px - mx) / l, oz = (pz - mz) / l, sx = px + ox * 2.5, sz = pz + oz * 2.5;
      if (g.obs.sees(x, z, sx, sz) && add('corner', sx, sz, [sx + (sx - x) / d * 8 - ox * 6, sz + (sz - z) / d * 8 - oz * 6], 14)) corners++;
    }
  }
  const e = Math.min(r, 28);
  for (let i = 0; i < 8; i++) {
    const a = i * 0.7854, px = x + Math.cos(a) * e, pz = z + Math.sin(a) * e;
    let s = g.walks.snap(px, pz, 10), ox = 0, oz = 0;
    if (!s) { s = g.roads.snap(px, pz, 10); if (s) { ox = -s.dz * (s.edge.road.width / 2 + 1.5); oz = s.dx * (s.edge.road.width / 2 + 1.5); } }
    if (s && dist(s.x + ox, s.z + oz, x, z) > e * 0.6) add('exit', s.x + ox, s.z + oz, [x, z], 16);
  }
  return out;
}

interface Job { spot: Spot; t: number; here: boolean }

export class Sweep {
  spots: Spot[] = [];
  private jobs = new Map<object, Job>();
  private at: XZ | null = null;
  private dir: XZ = [0, 0];
  readonly g: Ground;
  constructor(g: Ground) { this.g = g; }

  static of(ctx: Ctx, h: Host, hideouts: Hideouts) {
    const S = ctx.services, s = new Sweep({
      obs: h.obs, roads: h.roads, walks: h.walks,
      buildings: (x, z, r) => ctx.geo?.buildingsNear?.(x, z, r) ?? [],
      entrances: (b) => S.buildings?.entrances(b) ?? b.entrances ?? [],
      parked: (x, z, r) => (S.vehicles?.near(x, z, r) ?? []).filter((v) => v.driver === 'none' && v.size.x > 1.4 && v.owner !== 'police').map((v) => ({ x: v.position.x, z: v.position.z, yaw: v.yaw, w: v.size.x, l: v.size.z })),
      hideout: (x, z) => hideouts.at(x, z, false)?.kind ?? null,
    });
    ctx.events.on('police:search', (e) => { if (!e.searching) s.reset(); });
    return s;
  }

  reset() { this.spots = []; this.jobs.clear(); this.at = null; }
  job(c: object) { return this.jobs.get(c)?.spot ?? null; }

  next(c: object, cx: number, cz: number, x: number, z: number, vx: number, vz: number, r: number, crew: number): XZ | null {
    if (!this.at || dist(this.at[0], this.at[1], x, z) > 20) {
      this.reset(); this.at = [x, z];
      const sp = Math.hypot(vx, vz); this.dir = sp > 1.5 ? [vx / sp, vz / sp] : [0, 0];
      this.spots = survey(this.g, x, z, r);
    }
    const old = this.jobs.get(c);
    if (old?.spot.kind === 'exit') { old.here = false; old.t = 0; return old.spot.at; }
    let guards = 0;
    for (const j of this.jobs.values()) if (j.spot.kind === 'exit') guards++;
    const guard = !old && crew >= 3 && this.jobs.size >= 1 && guards < Math.floor(crew / 3);
    const best = (guard && this.pick(cx, cz, true)) || this.pick(cx, cz, false);
    if (!best) { this.jobs.delete(c); return null; }
    best.taken = true;
    this.jobs.set(c, { spot: best, t: 0, here: false });
    return best.at;
  }

  private pick(cx: number, cz: number, exit: boolean) {
    const [x, z] = this.at!;
    let best: Spot | null = null, bc = Infinity;
    for (const s of this.spots) {
      if (s.taken || (s.kind === 'exit') !== exit) continue;
      const ox = s.at[0] - x, oz = s.at[1] - z, d = Math.hypot(ox, oz) || 1, ahead = (ox * this.dir[0] + oz * this.dir[1]) / d;
      let cost = dist(cx, cz, s.at[0], s.at[1]) + WORTH[s.kind] - ahead * 12 + d * 0.3;
      for (const j of this.jobs.values()) if (dist(j.spot.at[0], j.spot.at[1], s.at[0], s.at[1]) < 12) cost += 15;
      if (cost >= bc + 20) continue;
      if (!this.g.obs.clear(cx, cz, s.at[0], s.at[1])) cost += 20;
      if (cost < bc) { bc = cost; best = s; }
    }
    return best;
  }

  pace(c: object, left: number, usual: number) { return this.jobs.has(c) && left > 5 ? Math.max(usual, 4.2) : usual; }

  arrive(c: object, cx: number, cz: number): number {
    const j = this.jobs.get(c);
    if (!j || j.here) return 0;
    if (dist(cx, cz, j.spot.at[0], j.spot.at[1]) > 6) { if (j.spot.kind === 'exit') this.jobs.delete(c); return 0; }
    j.here = true; j.t = 0;
    return j.spot.kind === 'exit' ? 2 : j.spot.kind === 'alley' ? 3.2 : 2.6;
  }

  guarding(c: object) { const j = this.jobs.get(c); return !!j?.here && j.spot.kind === 'exit'; }

  pose(c: object, cx: number, cz: number, dt: number): { face: number; anim: Anim } | null {
    const j = this.jobs.get(c);
    if (!j?.here) return null;
    j.t += dt;
    const s = j.spot, base = yawFromDir(s.look[0] - cx, s.look[1] - cz);
    if (s.kind === 'exit') return { face: base + Math.sin(j.t * 0.7) * 0.9, anim: 'hands_on_hips' };
    const face = base + (j.t < 1 ? 0 : Math.sin((j.t - 1) * 2.4) * 0.8);
    return { face, anim: s.kind === 'car' && j.t < 1.4 ? 'interact' : 'look_around' };
  }
}
