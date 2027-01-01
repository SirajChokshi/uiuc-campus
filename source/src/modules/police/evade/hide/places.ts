import type { Road, XZ } from '../../../../core/data.ts';
import { isDrivable, type RoadHit } from '../../../../core/geo.ts';
import { dist, isStreet, type Obstacles, type RoadGraph } from '../../nav.ts';
import { along, fits, local, under, type Cover, type Covers, type Lane } from '../../ncarin1/covers.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { isLane, nookAt, walled, type Nook } from '../../people-search/nooks.ts';
import { isAlley, type Hideouts } from '../../tactics/shelter.ts';
import { judgeEntry, TUNE, type Mode, type PlaceKind } from './rules.ts';

export interface Place {
  kind: PlaceKind;
  id: string;
  at: XZ;
  door: XZ;
  text: string;
  cover?: Cover;
  road?: Road;
}

export type Why = 'watched' | 'near';
export interface Suspect { place: Place; why: Why;   from: XZ }

export interface Ground {
  obs: Pick<Obstacles, 'sees' | 'inBuilding' | 'free' | 'nearestFree'>;
  roads: Pick<RoadGraph, 'snap'>;
  hideouts: Pick<Hideouts, 'at'>;
  covers: Pick<Covers, 'within' | 'warm'> | null;
  roadAt(x: number, z: number, r: number, f: (r: Road) => boolean): Pick<RoadHit, 'road' | 'x' | 'z' | 'dist' | 'dx' | 'dz'> | null | undefined;
  roadsNear(x: number, z: number, r: number, f: (r: Road) => boolean): Pick<RoadHit, 'road' | 'x' | 'z' | 'dist'>[];
}

type Body = Pick<Vehicle, 'size'>;

const TEXT: Record<PlaceKind, string> = { garage: 'Hiding in a garage', covered: 'Hiding under cover', alley: 'Hiding in an alley', nook: 'Tucked out of sight', cover: 'Hiding behind cover', lot: 'Lying low in a lot' };
const NOOK: Record<Nook, string> = { gap: 'Hiding between buildings', corner: 'Tucked into a corner', lane: 'Hiding in an alley', back: 'Keeping still behind a building' };

const lane = (r: Road) => isDrivable(r) && r.kind === 'service' && !/drive-through|parking_aisle|driveway/.test(r.tags?.service ?? '');
const gap = (a: XZ, b: XZ) => dist(a[0], a[1], b[0], b[1]);

export function laneNear(c: Cover, x: number, z: number): Lane {
  let best = c.lane, bd = Infinity;
  for (const l of c.lanes) { const d = dist(l.way.at[0], l.way.at[1], x, z); if (d < bd) { bd = d; best = l; } }
  return best;
}

export class Places {
  private m: Ground;
  private known: Cover[] = [];
  private knownAt: XZ = [Infinity, 0];
  private ready = false;
  private memo = new Map<Road, XZ | null>();

  constructor(m: Ground) { this.m = m; }

  warm(x: number, z: number) {
    const C = this.m.covers;
    if (!C) return;
    const moved = dist(x, z, this.knownAt[0], this.knownAt[1]);
    if (this.ready && moved < 120) return;
    if (!C.warm(x, z, 450)) { this.ready = false; return; }
    this.ready = true; this.knownAt = [x, z];
    this.known = C.within(x, z, 480).filter((c) => !c.spray);
  }

  get covers(): readonly Cover[] { return this.known; }

  private outside(x: number, z: number): XZ { return this.m.obs.free(x, z, 0.5, false) ? [x, z] : this.m.obs.nearestFree(x, z, 0.6, 15); }

  ofCover(c: Cover, x: number, z: number): Place {
    const l = laneNear(c, x, z), o = along(l.way, -Math.min(5, Math.max(2, l.way.run - 1)));
    return { kind: 'garage', id: c.id, at: l.at, door: this.outside(o[0], o[1]), text: TEXT.garage, cover: c };
  }

  at(x: number, z: number, mode: Mode, y = -Infinity): Place | null {
    for (const c of this.known) if (y < c.space.top - 0.5 && under(c, x, z)) return this.ofCover(c, x, z);
    const m = this.m, car = mode === 'car', here: XZ = [x, z];
    const s = m.hideouts.at(x, z, car);
    if (s && s.kind !== 'lot' && s.kind !== 'nook') {
      const road = s.kind === 'garage' ? undefined : m.roadAt(x, z, 8, isDrivable)?.road;
      return { kind: s.kind, id: s.id, at: here, door: this.outside(x, z), text: TEXT[s.kind], road };
    }
    const n = nookAt(m.obs, m.roads, x, z, car, car ? (a, b) => m.roadAt(a, b, 8, isLane) : undefined);
    if (n) {
      const kind = n === 'lane' ? 'alley' : 'nook', road = car ? m.roadAt(x, z, 8, isLane)?.road : undefined;
      return { kind, id: road?.id ?? `nook${Math.round(x / 12)},${Math.round(z / 12)}`, at: here, door: here, text: car && n === 'corner' ? 'Tucked away between buildings' : NOOK[n], road };
    }
    if (s) return { kind: s.kind, id: s.id, at: here, door: here, text: TEXT[s.kind] };
    return null;
  }

  holds(p: Place, x: number, z: number, mode: Mode) {
    if (p.cover) return under(p.cover, x, z);
    if (dist(p.at[0], p.at[1], x, z) < (mode === 'car' ? 8 : 5)) return true;
    if (p.road) { const r = this.m.roadAt(x, z, 8, (o) => o === p.road); return !!r && r.dist < Math.max(3.5, p.road.width / 2 + 2); }
    return false;
  }

  private spotOn(r: Road): XZ | null {
    let s = this.memo.get(r);
    if (s !== undefined) return s;
    s = null;
    let best = -1, tries = 0;
    for (let i = 1; i < r.points.length && tries < 6; i++) {
      const a = r.points[i - 1], b = r.points[i], l = gap(a, b);
      if (l < 12) continue;
      for (const f of l > 60 ? [0.5, 0.25, 0.75] : [0.5]) {
        if (tries++ >= 6) break;
        const x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f;
        if (this.m.obs.inBuilding(x, z)) continue;
        const st = this.m.roads.snap(x, z, 80, (e) => isStreet(e.road)), depth = st ? st.dist : 80;
        if (depth < 22) continue;
        const k = this.m.hideouts.at(x, z, true)?.kind;
        if (k !== 'alley' && k !== 'covered') continue;
        const ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
        const score = Math.min(depth, 50) + (walled(this.m.obs, x, z, x - uz * 14, z + ux * 14) ? 15 : 0) + (walled(this.m.obs, x, z, x + uz * 14, z - ux * 14) ? 15 : 0) + (isAlley(r) ? 10 : 0);
        if (score > best) { best = score; s = [x, z]; }
      }
    }
    this.memo.set(r, s);
    return s;
  }

  nearby(x: number, z: number, mode: Mode, avoid: (p: Place) => boolean, body?: Body | null, n = TUNE.marks, budget = 6): Place[] {
    const R = TUNE.markRange[mode], apart = mode === 'car' ? 70 : 35, out: Place[] = [];
    const take = (p: Place) => { if (out.length < n && !avoid(p) && !out.some((o) => gap(o.at, p.at) < apart)) out.push(p); };
    const d = (p: XZ) => dist(p[0], p[1], x, z);
    const garages = this.known.filter((c) => d(c.lane.at) < (mode === 'car' ? 450 : R) && (mode === 'car' ? !body || fits(c, body) : c.space.kind !== 'undercroft'))
      .sort((a, b) => d(a.lane.at) - (a.space.kind === 'hall' ? 200 : 0) - (d(b.lane.at) - (b.space.kind === 'hall' ? 200 : 0)));
    for (const c of garages) { if (out.length >= (mode === 'car' ? 2 : 1)) break; take(this.ofCover(c, x, z)); }
    const seen = new Set<Road>(), found: Place[] = [];
    for (const h of this.m.roadsNear(x, z, R, lane)) {
      if (found.length >= n + 2) break;
      if (seen.has(h.road)) continue;
      seen.add(h.road);
      if (!this.memo.has(h.road) && budget-- <= 0) break;
      const s = this.spotOn(h.road);
      if (!s || d(s) > R || found.some((o) => gap(o.at, s) < apart)) continue;
      const k = this.m.hideouts.at(s[0], s[1], true)?.kind === 'covered' ? 'covered' : 'alley';
      found.push({ kind: k, id: h.road.id, at: s, door: s, text: TEXT[k], road: h.road });
    }
    for (const p of found) take(p);
    return out;
  }

  nooksOn(x: number, z: number, r: number, turn: number): Place | null {
    for (let i = 0; i < 8; i++) {
      const a = i * 0.785 + turn, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (!this.m.obs.free(px, pz, 0.7)) continue;
      const n = nookAt(this.m.obs, this.m.roads, px, pz, false);
      if (n === 'gap' || n === 'corner') return { kind: 'nook', id: `nook${Math.round(px / 12)},${Math.round(pz / 12)}`, at: [px, pz], door: [px, pz], text: NOOK[n] };
    }
    return null;
  }

  suspect(at: XZ, vel: XZ, mode: Mode, shaken: boolean): Suspect | null {
    const [x, z] = at, sp = Math.hypot(vel[0], vel[1]), fx = sp > 1.5 ? vel[0] / sp : 0, fz = sp > 1.5 ? vel[1] / sp : 0;
    const inside = this.at(x, z, mode);
    if (inside && inside.kind !== 'lot' && (inside.kind !== 'nook' || sp < 5)) {
      let to = inside.at;
      if (!inside.cover) for (let k = 4; k <= (mode === 'car' ? 16 : 8) && sp > 1.5; k += 4) {
        const px = x + fx * k, pz = z + fz * k;
        if (!this.m.obs.free(px, pz, 0.5, false) || !this.holds(inside, px, pz, mode)) break;
        to = [px, pz];
      }
      return { place: inside.cover ? inside : { ...inside, at: to, door: to }, why: 'watched', from: at };
    }
    let best: Suspect | null = null, bc = Infinity;
    const offer = (place: Place, why: Why | null, d: number) => {
      if (!why) return;
      const c = d - (why === 'watched' ? 100 : 0);
      if (c < bc) { bc = c; best = { place, why, from: at }; }
    };
    const R = TUNE.obvious[mode];
    for (const c of this.known) {
      if (x < c.box.minX - R || x > c.box.maxX + R || z < c.box.minZ - R || z > c.box.maxZ + R) continue;
      for (const l of c.lanes) {
        const [o, s] = local(l.way, x, z);
        if (o > 2 || Math.abs(s) > R) continue;
        offer(this.ofCover(c, l.way.at[0], l.way.at[1]), judgeEntry(at, vel, l.way.at, l.way.dir, mode, shaken), gap(at, l.way.at));
      }
    }
    const seen = new Set<Road>();
    for (const h of this.m.roadsNear(x, z, R, lane)) {
      if (seen.size >= 6) break;
      if (seen.has(h.road)) continue;
      seen.add(h.road);
      const way = this.wayIn(h.road, [h.x, h.z], mode);
      if (!way) continue;
      const why = judgeEntry(at, vel, [h.x, h.z], way.dir, mode, shaken);
      if (why === 'near' && h.dist > R * TUNE.alleyMouth) continue;
      offer({ kind: 'alley', id: h.road.id, at: way.to, door: way.to, text: TEXT.alley, road: h.road }, why, h.dist + 5);
    }
    if (!best && mode === 'foot' && sp > 1.5 && sp < 5) {
      for (let k = 3; k <= TUNE.watched.foot; k += 3) {
        const p = this.at(x + fx * k, z + fz * k, mode);
        if (p && p.kind !== 'lot') { offer(p, 'watched', k); break; }
      }
    }
    return best;
  }

  private wayIn(r: Road, from: XZ, mode: Mode): { to: XZ; dir: XZ } | null {
    const P = r.points;
    let bi = 0, bd = Infinity;
    for (let i = 0; i < P.length - 1; i++) {
      const d = gap(from, [(P[i][0] + P[i + 1][0]) / 2, (P[i][1] + P[i + 1][1]) / 2]) - gap(P[i], P[i + 1]) / 2;
      if (d < bd) { bd = d; bi = i; }
    }
    for (const step of [1, -1]) {
      let cur = from, run = 0, first: XZ | null = null, to: XZ | null = null, extra = 0;
      for (let i = step > 0 ? bi + 1 : bi; i >= 0 && i < P.length && run < 50; i += step) {
        const l = gap(cur, P[i]);
        for (let k = 5; k <= l + 4 && run < 50; k += 5) {
          const t = Math.min(1, k / (l || 1)), q: XZ = [cur[0] + (P[i][0] - cur[0]) * t, cur[1] + (P[i][1] - cur[1]) * t];
          run += 5;
          if (!to) {
            const kind = this.m.hideouts.at(q[0], q[1], true)?.kind;
            if (kind === 'alley' || kind === 'covered') { to = first = q; }
            else if (run > 30) break;
          } else if ((extra += 5) <= (mode === 'car' ? 15 : 10)) to = q;
        }
        if (!to && run > 30) break;
        cur = P[i];
      }
      if (to && first) { const l = gap(from, first) || 1; return { to, dir: [(first[0] - from[0]) / l, (first[1] - from[1]) / l] }; }
    }
    return null;
  }

  implicates(s: Suspect, here: Place | null, x: number, z: number, mode: Mode) {
    const p = s.place;
    if (p.cover) return here?.cover === p.cover;
    if (here?.cover) return false;
    const d = Math.min(dist(x, z, p.at[0], p.at[1]), dist(x, z, s.from[0], s.from[1]));
    if (p.road && here && (here.road === p.road || here.id === p.id)) return d < TUNE.stretch[mode];
    if (here && here.id === p.id) return true;
    return !!here && here.kind !== 'lot' && dist(x, z, p.at[0], p.at[1]) < TUNE.stretch[mode] * 0.4 && this.m.obs.sees(p.at[0], p.at[1], x, z);
  }
}
