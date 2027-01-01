import type { Area, Building, Business, Entrance, Prop, TransitStop, WorldData, XZ } from '../../core/data.ts';
import { customRole, houseRole, Houses, teamRole } from './people-pdata9/members.ts';
import { boundsOf, inPolygon, ringArea, yawForward, yawFromDir } from '../../core/geo.ts';
import { makeRng } from '../../core/load.ts';
import type { Anim } from '../characters/api.ts';
import type { PropAnchor } from '../world/api.ts';
import { CH, businessChannel, type Channel, type Demand } from './density.ts';
import type { Custom, Gathering } from './flavor.ts';
import { walkEdge, type NetHit, type WalkNet, type WEdge } from './network.ts';
import { isSeat, type Obstacles } from './obstacles.ts';
import { Grid, cellKey, range } from './util.ts';

export type SpotKind = 'seat' | 'lawn' | 'chat' | 'phone' | 'bus' | 'queue' | 'party' | 'play';

export interface Slot {
  x: number; z: number; yaw: number; taken: boolean;
  y?: number;
}

export interface Spot {
  kind: SpotKind;
  x: number; z: number;
  ch: Channel;
  slots: Slot[];
  appeal: number;
  ax: number; az: number;
  prop?: string;
  anchor?: Anchor['kind'];
  stop?: TransitStop;
  place?: string;
  business?: string;
  custom?: Custom;
  mode?: Gathering['kind'];
  role?: string;
}

export interface Door { x: number; z: number; yaw: number; ax: number; az: number; building: Building }

export interface StopSite { stop: TransitStop; at: XZ;   yaw?: number }

export interface Placed extends Prop { site?: boolean }

export interface Surroundings {
  props?(x: number, z: number, r: number): Placed[];
  anchors?(x: number, z: number, r: number): PropAnchor[];
  seatHeight?(): number;
  floorY?(x: number, z: number): number;
  trees?(x: number, z: number, r: number): { x: number; z: number; trunk: number }[];
  front?(b: Business): { at: XZ; kind: string } | undefined;
  open?(id: string): boolean;
  surfaceAt?(x: number, z: number): string;
}

type Anchor = PropAnchor & { kind: 'seat' | 'use' | 'view' };
const TILE = 64;
const MAX_SEATS = 24, MAX_VISITS = 3, PER_PROP = 6, GROUP = 3, SPRAWL = 12;
const isQuad = (a: Area) => /quad/i.test(a.name ?? '') || /quad/i.test(a.tags?.kind ?? '');
const groundEdge = (e: WEdge) => walkEdge(e) && !e.deck;

export class Spots {
  private tiles = new Map<number, { spots: Spot[]; doors: Door[] }>();
  private half?: { k: number; job: Generator<void, { spots: Spot[]; doors: Door[] }> };
  private props = new Grid<Prop>(TILE);
  private biz = new Grid<Business>(TILE);
  private stops = new Grid<StopSite>(TILE);
  private blds = new Grid<Building>(TILE);
  private areas = new Grid<Area>(TILE);
  private customs = new Grid<{ g: Gathering; at: XZ; h: NetHit; door: boolean }>(TILE);
  around: Surroundings = {};
  readonly houses: Houses;
  private net: WalkNet; private obs: Obstacles; private demand: Demand;
  private entrances: (b: Building) => Entrance[];

  constructor(data: WorldData, net: WalkNet, obs: Obstacles, demand: Demand, entrances: (b: Building) => Entrance[]) {
    this.net = net; this.obs = obs; this.demand = demand; this.entrances = entrances;
    this.houses = new Houses(data);
    for (const p of data.props ?? []) if (p.at && !p.landmark && isSeat(p)) this.props.insert(p, p.at[0], p.at[1]);
    for (const b of data.businesses ?? []) if (b.at && (b.level ?? 0) === 0 && !/interior|upper|basement/.test(b.storefront ?? '')) this.biz.insert(b, b.at[0], b.at[1]);
    for (const g of demand.customs.gatherings) {
      const site = this.siteOf(g);
      if (site) this.customs.insert(site, site.h.x, site.h.z);
    }
    this.setStops((data.transit?.stops ?? []).map((stop) => ({ stop, at: stop.at })));
    for (const b of data.buildings ?? []) if (b.polygon?.[0]?.length && b.kind !== 'utility' && b.kind !== 'house') {
      const bb = boundsOf(b.polygon[0]); this.blds.insert(b, bb.minX - 5, bb.minZ - 5, bb.maxX + 5, bb.maxZ + 5);
    }
    for (const a of data.areas ?? []) if (a.polygon?.[0]?.length && ['grass', 'park', 'plaza', 'pitch'].includes(a.kind)) {
      const bb = boundsOf(a.polygon[0]); this.areas.insert(a, bb.minX, bb.minZ, bb.maxX, bb.maxZ);
    }
  }

  setStops(list: StopSite[]) {
    this.stops = new Grid<StopSite>(TILE);
    for (const s of list) if (s.at) this.stops.insert(s, s.at[0], s.at[1]);
  }

  *prepare(x: number, z: number, r: number): Generator<void> {
    for (let i = Math.floor((x - r) / TILE); i <= Math.floor((x + r) / TILE); i++)
      for (let j = Math.floor((z - r) / TILE); j <= Math.floor((z + r) / TILE); j++) {
        const k = cellKey(i, j);
        if (this.tiles.has(k)) continue;
        if (this.half?.k !== k) { this.finish(); this.half = { k, job: this.build(i, j) }; }
        while (this.half?.k === k) {
          const r = this.half.job.next();
          if (r.done) { this.tiles.set(k, r.value); this.half = undefined; break; }
          yield;
        }
        yield;
      }
  }

  private finish() {
    if (!this.half) return;
    for (;;) { const r = this.half.job.next(); if (r.done) { this.tiles.set(this.half.k, r.value); break; } }
    this.half = undefined;
  }

  near(x: number, z: number, r: number, built = false) {
    this.finish();
    const spots: Spot[] = [], doors: Door[] = [];
    for (let i = Math.floor((x - r) / TILE); i <= Math.floor((x + r) / TILE); i++)
      for (let j = Math.floor((z - r) / TILE); j <= Math.floor((z + r) / TILE); j++) {
        const k = cellKey(i, j);
        let t = this.tiles.get(k);
        if (!t && built) continue;
        if (!t) { this.half = { k, job: this.build(i, j) }; this.finish(); t = this.tiles.get(k)!; }
        for (const s of t.spots) if (Math.hypot(s.x - x, s.z - z) < r) spots.push(s);
        for (const d of t.doors) if (Math.hypot(d.x - x, d.z - z) < r) doors.push(d);
      }
    return { spots, doors };
  }

  appeal(s: Spot) {
    const d = this.demand;
    if (s.custom) {
      if (!s.custom.on) return 0;
      if (s.kind === 'lawn') return d.lawn() * s.appeal;
      const w = s.custom.lore.weather === 'snow' ? 1 : s.mode === 'crowd' ? d.weather ** 3 : s.ch === 'food' || s.ch === 'night' ? 0.5 + d.weather / 2 : d.weather;
      return Math.min(1, s.appeal * (s.custom.hours ? 1 : d.now[CH[s.ch]]) * (s.ch === 'food' ? 1 : d.customs.term) * w);
    }
    if (s.kind === 'lawn') return d.lawn() * s.appeal * (0.5 + 0.5 * d.customs.term);
    if (s.ch === 'night' && d.customs.closing) return 0;
    if (s.business && this.around.open && !this.around.open(s.business)) return 0;
    let act = s.kind === 'bus' ? Math.max(d.now[CH.campus], d.now[CH.shop], d.now[CH.home] * 0.6) : d.now[CH[s.ch]];
    if (s.kind === 'bus' && act < 0.6 && d.customs.nightBus(s.x, s.z)) act = 0.6;
    const w = s.kind === 'bus' ? 1 : s.kind === 'seat' || s.kind === 'play' ? d.weather ** 3 : d.weather;
    return Math.min(1, s.appeal * act * w);
  }

  private siteOf(g: Gathering) {
    const inside = this.obs.buildingAt(g.x, g.z), b = g.building ?? inside, here: XZ = [g.x, g.z];
    if (b && (inside || !/street|kiosk|mobile/.test(g.business?.storefront ?? ''))) {
      const cost = (e: Entrance) => Math.hypot(e.at[0] - g.x, e.at[1] - g.z) - (e.main ? 30 : 0);
      for (const e of (this.entrances(b) ?? []).filter((e) => e?.at).sort((p, q) => cost(p) - cost(q)).slice(0, 6)) {
        const h = this.net.nearest(e.at[0], e.at[1], 40, groundEdge);
        if (h) return { g, at: e.at, h, door: true };
      }
    }
    const h = this.net.nearest(g.x, g.z, 90, groundEdge);
    return h ? { g, at: here, h, door: !!b } : undefined;
  }

  private ok(x: number, z: number, r = 0.45) { return this.obs.free(x, z, r) && !this.obs.onSite(x, z, r) && !this.net.roadAt(x, z, 0.6, false); }

  private *build(i: number, j: number): Generator<void, { spots: Spot[]; doors: Door[] }> {
    const spots: Spot[] = [], doors: Door[] = [], claimed: Slot[] = [];
    const x0 = i * TILE, z0 = j * TILE, cx = x0 + TILE / 2, cz = z0 + TILE / 2;
    const inTile = (x: number, z: number) => x >= x0 && x < x0 + TILE && z >= z0 && z < z0 + TILE;
    const rng = makeRng(i * 7919 + j, 'ped-spots');
    const mix = this.demand.mix(cx, cz);
    for (const t of this.around.trees?.(cx, cz, TILE * 0.75) ?? []) if (inTile(t.x, t.z)) this.obs.add(t.x, t.z, t.x, t.z, Math.max(0.2, t.trunk || 0.3), false);
    const local: Channel = mix[CH.campus] + mix[CH.leisure] > 0.5 ? 'leisure' : mix[CH.shop] + mix[CH.food] > 0.5 ? 'shop' : 'home';

    const fixed: Slot[] = [], held = (l: Slot[], d: number) => l.some((s) => fixed.some((q) => Math.abs(q.x - s.x) < d && Math.hypot(q.x - s.x, q.z - s.z) < d));
    const add = (kind: SpotKind, x: number, z: number, ch: Channel, appeal: number, slots: Slot[], extra: Partial<Spot> = {}, reach = 25) => {
      if (!slots.length) return;
      const h = this.net.nearest(x, z, reach, groundEdge);
      if (!extra.custom && kind !== 'seat' && kind !== 'bus' && claimed.some((q) => Math.hypot(q.x - slots[0].x, q.z - slots[0].z) < 1.3)) return;
      if (!extra.anchor && kind !== 'bus' && fixed.length && held(slots, extra.custom ? 0.7 : 1)) return;
      if (!h || this.obs.crossesWall(h.x, h.z, x, z) || this.net.roadAt((h.x + x) / 2, (h.z + z) / 2, 0)) return;
      const role = extra.role ?? (kind === 'seat' || kind === 'lawn' || extra.anchor ? this.houses.at(x, z) : null);
      spots.push({ kind, x, z, ch, slots, appeal, ax: h.x, az: h.z, ...extra, ...(role ? { role } : {}) });
      if (extra.custom) claimed.push(...slots);
      if (extra.anchor) { claimed.push(...slots); fixed.push(...slots); }
    };
    const ring = (x: number, z: number, n: number, rad = 0.55 + n * 0.12) => {
      const out: Slot[] = [], a0 = rng() * 6.28;
      for (let k = 0; k < n; k++) {
        const a = a0 + (k / n) * Math.PI * 2 + range(rng, -0.2, 0.2), sx = x + Math.cos(a) * rad, sz = z + Math.sin(a) * rad;
        if (this.ok(sx, sz, 0.35)) out.push({ x: sx, z: sz, yaw: yawFromDir(x - sx, z - sz), taken: false });
      }
      return out.length >= 2 ? out : [];
    };

    const turf = (x: number, z: number) => {
      if (!this.ok(x, z, 1.4) || this.net.nearest(x, z, 3.5)) return false;
      const at = this.around.surfaceAt;
      if (!at) return true;
      return at(x, z) === 'grass' && at(x + 1.6, z) === 'grass' && at(x - 1.6, z) === 'grass' && at(x, z + 1.6) === 'grass' && at(x, z - 1.6) === 'grass';
    };
    const lounge = (x: number, z: number, most = 4): Slot[] => {
      const roll = rng(), n = Math.min(most, roll < 0.35 ? 1 : roll < 0.75 ? 2 : roll < 0.92 ? 3 : 4), a0 = rng() * 6.28, ux = Math.cos(a0), uz = Math.sin(a0);
      const slot = (sx: number, sz: number, fx: number, fz: number): Slot => ({ x: sx, z: sz, yaw: yawFromDir(fx, fz) + range(rng, -0.15, 0.15), taken: false });
      if (n === 1) return [slot(x, z, ux, uz)];
      if (n === 2 && rng() < 0.6) return [slot(x + ux * 0.5, z + uz * 0.5, -uz - ux * 0.35, ux - uz * 0.35), slot(x - ux * 0.5, z - uz * 0.5, -uz + ux * 0.35, ux + uz * 0.35)];
      const rad = n === 2 ? 0.9 : 1.05;
      return Array.from({ length: n }, (_, k) => { const t = a0 + (k / n) * Math.PI * 2, cx2 = Math.cos(t), cz2 = Math.sin(t); return slot(x + cx2 * rad, z + cz2 * rad, -cx2, -cz2); });
    };

    let seats: Prop[] = this.props.at(cx, cz) ?? [];
    const anchors = (this.around.anchors?.(cx, cz, TILE * 0.75 + SPRAWL) ?? []).filter((a): a is Anchor => a.kind !== 'water');
    const seated = new Set<string>();
    for (const a of anchors) if (a.kind === 'seat') seated.add(a.prop);
    const props: Placed[] = this.around.props?.(cx, cz, TILE * 0.75) ?? [];
    if (this.around.props) {
      seats = [];
      for (const p of props) {
        const [x, z] = p.at;
        if (!inTile(x, z)) continue;
        if (p.site) {
          const r = p.radius ?? 0;
          const open = /gate|shelter|deck/.test(p.kind) || r > (p.kind === 'fountain' ? SPRAWL : 4) || (r > 0.8 && !!this.net.nearest(x, z, r))
            || anchors.some((a) => a.prop === p.id && Math.hypot(a.x - x, a.z - z) < r + 0.3);
          this.obs.addSite(p, !open);
        } else this.obs.addProp(p);
        if (isSeat(p) && !seated.has(p.id)) seats.push(p);
      }
    }
    yield;
    let benches = 0;
    const rest: Channel = local === 'shop' ? 'leisure' : local;

    if (anchors.length) {
      const cushion = this.around.seatHeight?.() ?? 0.45, floor = this.around.floorY;
      const owner = new Map(props.map((p) => [p.id, p]));
      type Group = { a: Anchor; list: Anchor[] };
      const groups: Group[] = [], count = new Map<string, Group[]>(), passed = new Set<string>();
      let visits = 0;
      yield;
      const special = (a: Anchor) => !!owner.get(a.prop)?.site;
      for (const a of anchors.length > MAX_SEATS ? [...anchors.filter(special), ...anchors.filter((a) => !special(a))] : anchors) {
        const seat = a.kind === 'seat', key = a.kind + a.prop, mine = count.get(key) ?? [];
        if (!mine.length && (seat ? benches >= MAX_SEATS * 1.5 : visits >= MAX_VISITS)) continue;
        const g = mine.find((o) => Math.abs(o.a.x - a.x) < GROUP && Math.hypot(o.a.x - a.x, o.a.z - a.z) < GROUP);
        if (g) { if (g.list.length < 6 && g.list.every((o) => Math.hypot(o.x - a.x, o.z - a.z) > 0.45)) g.list.push(a); continue; }
        if (!inTile(a.x, a.z) || (seat ? benches >= MAX_SEATS * 1.5 : visits >= MAX_VISITS)) continue;
        if (mine.length >= (seat ? PER_PROP : 1) || groups.some((o) => Math.hypot(o.a.x - a.x, o.a.z - a.z) < (seat && o.a.kind === 'seat' ? 0.45 : 1))) continue;
        if (!seat) {
          const p = owner.get(a.prop), odds = a.kind === 'view' || p?.site ? 1 : /emergency/.test(p?.kind ?? '') ? 0.04 : 0.6;
          if (passed.has(key) || rng() > odds) { passed.add(key); continue; }
        }
        const made = { a, list: [a] };
        groups.push(made); mine.push(made); count.set(key, mine);
        if (seat) benches++; else visits++;
      }
      benches = 0;
      const stand = (x: number, z: number, id: string) => !this.obs.hits(x, z, 0.3, id) && !this.obs.buildingAt(x, z) && !this.obs.inWater(x, z) && !this.obs.onSite(x, z, 0.2, id) && !this.net.roadAt(x, z, 0.2, false);
      for (const { a, list } of groups) {
        if (a.kind === 'seat' && benches >= MAX_SEATS) continue;
        yield;
        const slots: Slot[] = [];
        for (const q of list) {
          if (this.obs.buildingAt(q.x, q.z)) continue;
          const rise = floor ? q.y - floor(q.x, q.z) : a.kind === 'seat' ? cushion : 0;
          const slot: Slot = { x: q.x, z: q.z, yaw: q.yaw, taken: false };
          if (a.kind === 'seat') {
            if (rise < 0.15 || rise > 2) continue;
            slot.y = q.y - cushion; slots.push(slot);
          } else {
            if (Math.abs(rise) > 0.8) continue;
            const [fx, fz] = yawForward(q.yaw);
            if (!stand(slot.x, slot.z, q.prop)) { slot.x -= fx * 0.35; slot.z -= fz * 0.35; }
            if (stand(slot.x, slot.z, q.prop)) slots.push(slot);
          }
        }
        if (!slots.length) continue;
        const at = slots[0], extra = { prop: a.prop, anchor: a.kind };
        const before = spots.length;
        if (a.kind === 'seat') { add('seat', at.x, at.z, rest, 0.75, slots, extra, 30); benches += spots.length - before; continue; }
        if (slots.length === 1 && rng() < (a.kind === 'view' ? 0.8 : 0.5)) {
          const [fx, fz] = yawForward(at.yaw);
          for (const side of rng() < 0.5 ? [1, -1] : [-1, 1]) {
            const back = a.kind === 'view' ? 0.1 : 0.6, x = at.x - fz * 0.85 * side - fx * back, z = at.z + fx * 0.85 * side - fz * back;
            if (!stand(x, z, a.prop)) continue;
            slots.push({ x, z, yaw: yawFromDir(at.x + fx * 1.5 - x, at.z + fz * 1.5 - z), taken: false });
            break;
          }
        }
        add(slots.length > 1 ? 'chat' : 'phone', at.x, at.z, rest, a.kind === 'view' ? 0.8 : 0.6, slots, extra, 30);
      }
    }

    for (let k = 0; k < Math.min(seats.length, MAX_SEATS * 2) && benches < MAX_SEATS; k++) {
      const p = seats[k];
      if (k % 6 === 5) yield;
      const [x, z] = p.at, h = this.net.nearest(x, z, 30, groundEdge);
      if (!h) continue;
      const yaw = p.yaw ?? yawFromDir(h.x - x, h.z - z), [fx, fz] = yawForward(yaw);
      const seat = (right: number, fwd: number, turn = 0): Slot => ({ x: x - fz * right + fx * fwd, z: z + fx * right + fz * fwd, yaw: yaw + turn, taken: false });
      const slots = p.kind.startsWith('picnic') ? [seat(-0.35, -0.7), seat(0.35, 0.7, Math.PI), seat(0.4, -0.7)] : [seat(-0.42, 0.1), seat(0.42, 0.1)];
      const before = spots.length;
      add('seat', x, z, rest, 0.75, slots, { prop: p.id }, 30);
      benches += spots.length - before;
    }

    for (const s of this.stops.at(cx, cz) ?? []) {
      const h = this.net.nearest(s.at[0], s.at[1], 20, groundEdge);
      if (!h) continue;
      const q = h.edge.line.sample(h.s);
      let nx: number, nz: number, bx = h.x, bz = h.z, back0 = h.edge.hw + 0.5;
      if (s.yaw !== undefined) {
        const [fx, fz] = yawForward(s.yaw);
        nx = fz; nz = -fx; [bx, bz] = s.at; back0 = 0.4;
      } else {
        let side = 1;
        for (const d of [3, 6, 10]) { if (this.net.roadAt(h.x - q.dz * d, h.z + q.dx * d, 0, false)) break; if (this.net.roadAt(h.x + q.dz * d, h.z - q.dx * d, 0, false)) { side = -1; break; } }
        nx = -q.dz * side; nz = q.dx * side;
      }
      const slots: Slot[] = [];
      for (const k of [1, -1, 2, -2, 3]) {
        const along = k * 1.15 + range(rng, -0.25, 0.25), back = back0 + (Math.abs(k) % 2) * 0.6;
        let sx = bx - nz * along - nx * back, sz = bz + nx * along - nz * back;
        if (!this.ok(sx, sz, 0.35)) { sx = h.x + q.dx * along; sz = h.z + q.dz * along; }
        if (this.ok(sx, sz, 0.3) && !(fixed.length && fixed.some((o) => Math.hypot(o.x - sx, o.z - sz) < 0.8))) slots.push({ x: sx, z: sz, yaw: yawFromDir(nx, nz) + range(rng, -0.5, 0.5), taken: false });
      }
      add('bus', h.x, h.z, 'shop', 0.7, slots, { stop: s.stop });
    }

    for (const site of this.customs.at(cx, cz) ?? []) {
      const g = site.g, front = g.business && this.around.front?.(g.business)?.at;
      const [tx, tz] = front ?? site.at, h = (front && this.net.nearest(tx, tz, 40, groundEdge)) || site.h, door = site.door || !!front;
      const wide = g.n > 2 || g.kind === 'play' || g.kind === 'crowd';
      const q = h.edge.line.sample(h.s), l = Math.hypot(tx - h.x, tz - h.z);
      let nx = l < 0.3 ? -q.dz : (tx - h.x) / l, nz = l < 0.3 ? q.dx : (tz - h.z) / l;
      if (l < 0.3 && !this.ok(h.x + nx * (h.edge.hw + 1), h.z + nz * (h.edge.hw + 1))) { nx = -nx; nz = -nz; }
      let open = 0;
      for (; open < Math.min(l, door ? 25 : 60); open += 0.5) {
        const x = h.x + nx * (open + 0.5), z = h.z + nz * (open + 0.5);
        if (!this.ok(x, z) || this.obs.crossesWall(h.x, h.z, x, z)) break;
      }
      const off = front ? Math.min(open, h.edge.hw + 1.2) : Math.max(0, open - 1), ox = h.x + nx * off, oz = h.z + nz * off;
      const push = (kind: SpotKind, x: number, z: number, slots: Slot[], reach: number) => {
        const before = spots.length;
        add(kind, x, z, g.ch, 0.95, slots, { custom: g.custom, mode: g.kind, role: customRole(g.custom.name ?? g.custom.id, kind === 'play', g.building) ?? undefined }, reach);
        return spots.length > before;
      };
      const crowded = (x: number, z: number, d: number) => spots.some((s) => Math.hypot(s.x - x, s.z - z) < d);
      switch (g.kind) {
        case 'queue': {
          const o = h.dist > 1 ? Math.min(off, h.edge.hw + 1) : h.edge.hw + 0.3, x = h.x + nx * o, z = h.z + nz * o;
          const len = g.ch === 'night' ? 10 : 6, sides = (g.ch === 'night' ? [-1, 1] : [1, -1]).flatMap((dir) => [[dir, 1], [dir, 0.3], [dir, -0.8]]);
          let best: Slot[] = [];
          for (const [dir, side] of sides) {
            const line: Slot[] = [];
            for (let k = 0, miss = 0; k < len + 4 && miss < 4 && line.length < len; k++) {
              const d = (1.2 + k * 0.8) * dir, m = Math.max(o, 0.6) * side, sx = h.x + nx * m + q.dx * d, sz = h.z + nz * m + q.dz * d;
              if (!this.ok(sx, sz, 0.25)) { miss++; continue; }
              line.push({ x: sx, z: sz, yaw: yawFromDir(-q.dx * dir, -q.dz * dir) + range(rng, -0.4, 0.4), taken: false });
            }
            if (line.length > best.length) best = line;
            if (best.length >= Math.min(len, 5)) break;
          }
          if (best.length >= 2) push('queue', x, z, best, 25);
          break;
        }
        case 'photo': {
          let made = 0;
          const back = Math.atan2(-nz, -nx), spreadA = g.n > 3 || door ? 3.1 : 2;
          for (let t = 0; t < g.n * 20 && made < g.n; t++) {
            const a = back + range(rng, -spreadA, spreadA), d = 4 + rng() * (wide ? 25 : 10), ux = Math.cos(a), uz = Math.sin(a);
            const [bx, bz] = door ? [ox, oz] : [tx, tz], sx = bx + ux * d, sz = bz + uz * d, px = sx + ux * 2.6, pz = sz + uz * 2.6;
            if (!this.ok(sx, sz, 0.8) || !this.ok(px, pz) || !this.ok(sx - uz * 0.7, sz + ux * 0.7) || this.obs.crossesWall(sx, sz, px, pz) || crowded(sx, sz, 4)) continue;
            const slots = [{ x: sx, z: sz, yaw: yawFromDir(ux, uz), taken: false }, { x: sx - uz * 0.7, z: sz + ux * 0.7, yaw: yawFromDir(ux, uz), taken: false }, { x: px, z: pz, yaw: yawFromDir(-ux, -uz), taken: false }];
            if (push('chat', sx, sz, slots, 40)) made++;
          }
          break;
        }
        case 'wait': {
          let made = 0;
          for (let k = 0; k < 24 && made < g.n; k++) {
            const side = (k % 2 ? 1 : -1) * (2.5 + Math.floor(k / 2) * 1.3), x = ox - nz * side - nx * (k % 3) * 0.8, z = oz + nx * side - nz * (k % 3) * 0.8;
            if (this.ok(x, z, 0.5) && !crowded(x, z, 2) && push('phone', x, z, [{ x, z, yaw: yawFromDir(-nx, -nz) + range(rng, -0.6, 0.6), taken: false }], 60)) made++;
          }
          break;
        }
        case 'meet': case 'pair': case 'crowd': case 'party': case 'play': {
          const kind: SpotKind = g.kind === 'play' ? 'play' : g.kind === 'party' ? 'party' : g.kind === 'crowd' ? 'lawn' : 'chat';
          const spread = wide ? (kind === 'play' || g.kind === 'crowd' ? 50 : 25) : 6, rad = kind === 'play' ? 4 : g.kind === 'pair' ? 0.45 : 0;
          let made = 0;
          for (let t = 0; t < g.n * 25 && made < g.n; t++) {
            const tight = t > g.n * 15 && !wide, a = rng() * 6.28, d = 1.5 + rng() * spread * Math.min(1.5, 0.4 + t / (g.n * 15));
            const along = range(rng, -10, 10), x = tight ? h.x + q.dx * along : ox + Math.cos(a) * d, z = tight ? h.z + q.dz * along : oz + Math.sin(a) * d;
            if (kind === 'lawn' && !turf(x, z)) continue;
            if (!this.ok(x, z, tight && rad < 1 && !wide ? 0.5 : rad || 0.9) || (wide && this.net.nearest(x, z, rad + 1.5)) || crowded(x, z, rad > 1 ? 10 : wide ? 5 : tight ? 1.2 : 3)) continue;
            const n = g.kind === 'pair' ? 2 : g.kind === 'meet' ? 2 + Math.floor(rng() * 3) : 3 + Math.floor(rng() * 3);
            if (push(kind, x, z, kind === 'lawn' ? lounge(x, z) : ring(x, z, n, rad || undefined), wide ? 60 : 45)) made++;
          }
          break;
        }
        default: { const never: never = g.kind; void never; }
      }
    }

    yield;
    for (const b of this.biz.at(cx, cz) ?? []) {
      const fr = this.around.front?.(b), at = fr?.at ?? b.at, listed = businessChannel(b);
      if (this.around.front && !fr && listed !== 'night') continue;
      const ch = fr?.kind && listed !== 'home' && listed !== 'night' ? businessChannel({ ...b, category: fr.kind }) : listed;
      if (ch === 'work' || ch === 'sport' || ch === 'home') continue;
      const h = this.net.nearest(at[0], at[1], 35, groundEdge);
      if (!h) continue;
      const q = h.edge.line.sample(h.s);
      let nx = at[0] - h.x, nz = at[1] - h.z;
      const l = Math.hypot(nx, nz);
      if (l < 0.3) { nx = -q.dz; nz = q.dx; } else { nx /= l; nz /= l; }
      const off = Math.max(0, Math.min(l - (fr ? 1.5 : 2.5), h.edge.hw + 1.3));
      const x = h.x + nx * off, z = h.z + nz * off;
      if (ch === 'night') {
        const queue: Slot[] = [];
        for (let k = 0; k < 6; k++) {
          const sx = x + q.dx * (1.5 + k * 0.85), sz = z + q.dz * (1.5 + k * 0.85);
          if (!this.ok(sx, sz, 0.3)) break;
          queue.push({ x: sx, z: sz, yaw: yawFromDir(-q.dx, -q.dz) + range(rng, -0.4, 0.4), taken: false });
        }
        add('queue', x, z, 'night', 0.9, queue, { place: b.name, business: b.id, role: customRole(b.name ?? '', false) ?? undefined });
        for (const o of [-4, -9, 9, 14]) {
          const gx = h.x + q.dx * o + nx * (off * 0.6), gz = h.z + q.dz * o + nz * (off * 0.6);
          add('party', gx, gz, 'night', 0.85, ring(gx, gz, 3 + Math.floor(rng() * 3)), { place: b.name, role: customRole(b.name ?? '', false) ?? undefined });
        }
      } else {
        const o = range(rng, 2, 4) * (rng() < 0.5 ? -1 : 1), gx = x + q.dx * o, gz = z + q.dz * o;
        if (ch === 'food' || rng() < 0.4) add('chat', gx, gz, ch, ch === 'food' ? 0.5 : 0.3, ring(gx, gz, 2 + Math.floor(rng() * 2)), { place: b.name, business: b.id, role: customRole(b.name ?? '', false) ?? undefined });
      }
    }

    for (const b of this.blds.near(cx, cz, 1)) {
      for (const e of this.entrances(b) ?? []) {
        if (!e?.at || !inTile(e.at[0], e.at[1])) continue;
        const [fx, fz] = yawForward(e.yaw ?? 0);
        let x = e.at[0], z = e.at[1];
        for (let k = 0; k < 8 && (this.obs.buildingAt(x, z) || this.obs.hits(x, z, 0.5)); k++) { x += fx * 0.5; z += fz * 0.5; }
        if (!this.obs.free(x, z, 0.45) || this.net.roadAt(x, z, 0.6, false)) continue;
        const h = this.net.nearest(x, z, 90, groundEdge);
        if (!h || this.obs.crossesWall(x, z, h.x, h.z) || this.obs.inWater((x + h.x) / 2, (z + h.z) / 2)) continue;
        let road = false;
        for (let k = 1; k < 8 && !road; k++) road = !!this.net.roadAt(x + ((h.x - x) * k) / 8, z + ((h.z - z) * k) / 8, 0);
        if (road) continue;
        doors.push({ x, z, yaw: e.yaw ?? 0, ax: h.x, az: h.z, building: b });
        if ((e.main && rng() < 0.7) || rng() < 0.15) {
          const o = (rng() < 0.5 ? -1 : 1) * range(rng, 3, 5), gx = x + fx * 2.5 - fz * o, gz = z + fz * 2.5 + fx * o;
          const ch: Channel = /dorm|resid|apart|greek|frat/.test(b.kind) ? 'home' : /commerc|retail/.test(b.kind) ? 'shop' : /office/.test(b.kind) ? 'work' : 'campus';
          if (this.ok(gx, gz, 1)) add('chat', gx, gz, ch, 0.5, ring(gx, gz, 2 + Math.floor(rng() * 2)), { role: houseRole(b) ?? undefined }, 90);
        }
      }
    }

    yield;
    const greens = (this.areas.at(cx, cz) ?? []).filter((a) => a.kind === 'grass' || a.kind === 'park');
    const quads = greens.filter(isQuad), busy = mix[CH.campus] + mix[CH.home];
    const lawns = quads.length ? quads : busy > 0.5 ? greens.filter((a) => Math.abs(ringArea(a.polygon[0])) > 400) : [];
    if (lawns.length) {
      const tries = quads.length ? 220 : 12, cap = quads.length ? 7 : 2;
      const vast = quads.filter((a) => Math.abs(ringArea(a.polygon[0])) > 30000);
      let made = 0;
      for (let k = 0; k < tries && made < cap; k++) {
        const x = x0 + rng() * TILE, z = z0 + rng() * TILE;
        const lawn = lawns.find((a) => inPolygon(a.polygon, x, z));
        if (!lawn || spots.some((s) => s.kind === 'lawn' ? Math.hypot(s.x - x, s.z - z) < 8 : Math.hypot(s.x - x, s.z - z) < 5)) continue;
        if (vast.includes(lawn) && rng() < 0.6) continue;
        if (!turf(x, z)) continue;
        const before = spots.length;
        add('lawn', x, z, 'leisure', isQuad(lawn) ? 0.75 : 0.5, lounge(x, z), {}, 40);
        if (spots.length > before) made++;
      }
    }

    for (const a of this.areas.at(cx, cz) ?? []) {
      const area = Math.abs(ringArea(a.polygon[0]));
      const quad = /quad/i.test(a.name ?? '');
      const strength = quad || a.kind === 'plaza' ? 1 : a.kind === 'pitch' ? 0.5 : a.kind === 'park' ? 0.5 : mix[CH.campus] > 0.25 ? 0.6 : 0;
      if (!strength || area < 60) continue;
      const tries = Math.round(strength * (a.kind === 'pitch' ? 4 : 9));
      for (let k = 0; k < tries; k++) {
        const x = x0 + rng() * TILE, z = z0 + rng() * TILE;
        if (!inPolygon(a.polygon, x, z) || !this.ok(x, z, 1.4) || this.net.nearest(x, z, 3)) continue;
        if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 8) || (quad && rng() < 0.5)) continue;
        if (a.kind === 'pitch') add('play', x, z, 'sport', 0.6, ring(x, z, 3 + Math.floor(rng() * 3), 3.5), { role: teamRole(a) ?? undefined }, 60);
        else if (rng() < 0.2) add('phone', x, z, 'leisure', 0.6, [{ x, z, yaw: rng() * 6.28, taken: false }], { role: this.houses.at(x, z) ?? undefined }, 45);
        else add('chat', x, z, 'leisure', 0.7 * strength + 0.15, ring(x, z, 2 + Math.floor(rng() * 4)), { role: this.houses.at(x, z) ?? undefined }, 45);
      }
    }

    for (const e of this.net.edgesNear(cx, cz, TILE / 2)) {
      if ((e.kind !== 'path' && e.kind !== 'sidewalk') || e.len < 12 || e.through || e.deck) continue;
      const q = e.line.sample(e.len * range(rng, 0.2, 0.8));
      if (!inTile(q.x, q.z) || rng() > 0.45) continue;
      const side = rng() < 0.5 ? -1 : 1, o = (e.hw + 0.9) * side, x = q.x - q.dz * o, z = q.z + q.dx * o;
      if (!this.ok(x, z, 0.5)) continue;
      if (rng() < 0.5) add('phone', x, z, local === 'leisure' ? 'campus' : local, 0.5, [{ x, z, yaw: yawFromDir(q.dz * side, -q.dx * side) + range(rng, -1, 1), taken: false }]);
      else {
        const gx = x - q.dz * side * 0.6, gz = z + q.dx * side * 0.6;
        if (this.ok(gx, gz, 1)) add('chat', gx, gz, local, 0.4, ring(gx, gz, 2 + (rng() < 0.3 ? 1 : 0)));
      }
    }
    return { spots, doors };
  }
}

export function customAnim(s: Spot, slot: Slot, r: number, speaker: boolean): Anim {
  if (s.anchor === 'use') return slot === s.slots[0] ? (r < 0.5 ? 'interact' : 'idle') : speaker ? 'talk' : 'idle';
  if (s.anchor === 'view') return speaker && s.slots.length > 1 ? 'talk' : r < 0.35 ? 'phone' : 'idle';
  if (s.mode !== 'photo') return spotAnim(s.kind, r, speaker);
  return slot === s.slots[s.slots.length - 1] ? 'phone' : r < 0.35 ? 'wave' : r < 0.5 ? 'cheer' : 'idle';
}

export function spotAnim(kind: SpotKind, r: number, speaker: boolean): Anim {
  switch (kind) {
    case 'seat': return 'sit';
    case 'lawn': return 'sit_ground';
    case 'phone': return 'phone';
    case 'chat': return speaker ? 'talk' : r < 0.15 ? 'phone' : 'idle';
    case 'party': return r < 0.1 ? 'cheer' : speaker || r < 0.5 ? 'talk' : 'idle';
    case 'queue': return speaker ? 'talk' : r < 0.4 ? 'phone' : 'idle';
    case 'bus': return r < 0.55 ? 'phone' : 'idle';
    case 'play': return r < 0.3 ? 'cheer' : speaker ? 'talk' : 'idle';
    default: { const never: never = kind; return never; }
  }
}
