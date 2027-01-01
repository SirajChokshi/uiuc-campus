import { boundsOf } from '../../core/geo.ts';
import type { XZ } from '../../core/data.ts';
import { makeRng } from '../../core/load.ts';
import type { Ctx } from '../../core/types.ts';
import { noteSurface } from '../characters/animcrowd/ontable.ts';
import { noteBackrest } from '../characters/climb/sit/lounge.ts';
import type { Anim } from '../characters/api.ts';
import type { FloorSurvey, RoomInfo } from '../interiors/api.ts';
import type { Dweller, HomeFloor, HomeUse, Residence, Residences, Resident } from './api.ts';
import { dress, type Part } from './casting.ts';
import { cushions } from './cushions.ts';
import { beside, dist, yawTo } from './grid.ts';
import { COOKING, pastime, tableBefore } from './pastimes.ts';
import { Populace } from './people.ts';
import { nameHall, residentLook } from './people-hours9/gender-cast.ts';
import { steady } from './regulars.ts';
import { busyness, Hall, seatsOf, USES, venueOf, type Seat, type Station, type Use } from './rooms.ts';
import { screensBefore } from './screens.ts';
import { chosen, type Member } from './stream.ts';

const LIKE: Record<HomeUse, [kind: string, use: string]> = {
  living: ['lounge', 'lounge'], bedroom: ['library', 'library'], kitchen: ['kitchen', 'kitchen'], lounge: ['lounge', 'lounge'],
  study: ['library', 'library'], laundry: ['laundry', 'laundry'], corridor: ['corridor', 'corridor'],
};
const JUMP = 0.1;
const SHARED = 0.5;
const SLICE = 1;

interface Read { fitted: boolean; fitting?: Generator<void, void>; hall: Hall; floor: HomeFloor; seats: Seat[]; tables: ReturnType<typeof tableBefore>[]; screens: Set<Seat>; posts: Station[][]; bounds: XZ[][] }
interface Cast { list: Resident[]; sign: string; rooms: Map<number, Member[]> }

const signOf = (l: Resident[]) => l.map((r) => `${r.who}@${r.room}:${'seat' in r ? `s${r.seat}${r.eats ? 'e' : ''}` : `p${r.post}${r.does}`}`).join(' ');

export class Residents {
  private homes: Residences | null = null;
  private ahead: Generator<void, void> | null = null;
  private read = new WeakMap<Residence, Read | 'broken'>();
  private now: Residence | null = null;
  private people: Populace | null = null;
  private cast: Cast | null = null;
  private taken = new Set<number>();
  private hour = 0;
  private wait = 0;
  private off = false;
  private ctx!: Ctx;

  house(homes: Residences) { this.homes = homes; this.ahead = this.prepare(homes.ahead); }
  list(): Dweller[] | null { return this.people?.list() ?? null; }

  update(ctx: Ctx, dt: number, elsewhere: boolean) {
    if (!this.homes || this.off) return;
    try { this.step(ctx, dt, elsewhere); } catch (e) {
      console.warn('[indoorlife]', e);
      if (this.now) this.read.set(this.now, 'broken'); else this.off = true;
      this.leave();
    }
  }

  private leave() { this.people?.clear(); this.people = null; this.cast = null; this.now = null; this.taken.clear(); }

  private step(ctx: Ctx, dt: number, elsewhere: boolean) {
    const R = elsewhere ? null : this.homes!.here();
    if (this.ahead && !elsewhere && this.homes!.quiet()) this.readAhead();
    if (R !== this.now) {
      this.leave();
      if (!this.ctx) ctx.events.on('player:teleport', () => this.people?.jumped());
      this.ctx = ctx; this.now = R;
    }
    if (!R) return;
    const F = this.read.get(R);
    if (!F || F === 'broken') return;
    if (!F.fitted) {
      const end = performance.now() + SLICE;
      F.fitting ??= this.fit(R, F);
      try { do { if (F.fitting.next().done) { F.fitted = true; F.fitting = undefined; break; } } while (performance.now() < end); } catch (e) {
        console.warn('[indoorlife]', e);
        F.fitted = true; F.fitting = undefined;
      }
      if (!F.fitted) return;
    }
    const hour = ctx.services.env?.time ?? 12, moved = Math.abs(hour - this.hour);
    this.hour = hour;
    const jumped = Math.min(moved, 24 - moved) > JUMP, yielded = this.yield(F);
    if (!this.people || jumped || yielded || (this.wait -= dt) <= 0) {
      this.wait = 2;
      const list = R.plan(hour, F.floor, this.taken), sign = signOf(list);
      if (!this.cast || (sign !== this.cast.sign && (jumped || yielded || this.unseen(F, list)))) {
        this.people?.clear();
        this.cast = this.make(R, F, list, sign);
        this.people = new Populace(ctx, F.hall, R.y, R.key, F.bounds);
      }
    }
    this.people!.update(dt);
  }

  private readAhead() {
    const end = performance.now() + SLICE;
    try { do { if (this.ahead!.next().done) { this.ahead = null; return; } } while (performance.now() < end); } catch (e) { console.warn('[indoorlife]', e); this.ahead = null; }
  }

  private *prepare(floors: Generator<Residence | void, void>): Generator<void, void> {
    for (const R of floors) {
      yield;
      if (!R) continue;
      try {
        const F = this.open(R);
        yield;
        if (F.hall.job) { yield* F.hall.job; F.hall.job = null; }
        yield;
        yield* this.furnish(R, F);
        this.read.set(R, F);
      } catch (e) { console.warn('[indoorlife]', e); this.read.set(R, 'broken'); }
      yield;
    }
  }

  private open(R: Residence): Read {
    const rooms = R.rooms.map((r): RoomInfo => {
      const b = boundsOf(r.polygon[0]), center: XZ = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2];
      return { room: { id: r.id, name: r.name, kind: r.use ?? '', polygon: r.polygon }, kind: r.use ? LIKE[r.use][0] : 'reserved', area: r.area, floorY: R.y, height: R.height,
        box: { center, yaw: 0, width: b.maxX - b.minX, depth: b.maxZ - b.minZ }, spot: { at: r.posts[0]?.at ?? center, y: R.y, yaw: 0 }, doors: [], windows: [], walls: [], furniture: [] } as unknown as RoomInfo;
    });
    const survey: FloorSurvey = { grid: R.grid, items: () => R.items, people: [], ways: [], reached: () => true, kindOf: (r) => r.kind, floorName: () => '', dismissCrowd() {} };
    const hall = new Hall(rooms, survey, { ...venueOf('dorm'), quiet: false }, true);
    chosen.set(hall, (p) => (this.cast?.rooms.get(p.i) ?? []).slice());
    this.named(R, hall);
    hall.busy = () => true;
    const g = R.grid, c = Math.cos(g.yaw), s = Math.sin(g.yaw), W = (u: number, v: number): XZ => [g.origin[0] + u * c + v * s, g.origin[1] - u * s + v * c];
    const w = g.w * g.cell, d = g.h * g.cell;
    return { hall, fitted: !R.drawn, seats: [], tables: [], screens: new Set(), posts: [], floor: { seats: [], busy: (use, hour) => busyness(use === 'corridor' ? undefined : USES[LIKE[use][1]].hours, hour) }, bounds: [[W(0, 0), W(w, 0), W(w, d), W(0, d)]] };
  }

  private *furnish(R: Residence, F: Read): Generator<void, void> {
    const H = F.hall;
    for (const [item, it] of R.items.entries()) {
      if (item % 40 === 39) yield;
      if (!R.rooms[it.room]?.use) continue;
      for (const s of seatsOf(it, H.around)) if (H.space.sit(it, s.at, s.yaw)) { F.seats.push(s); F.tables.push(tableBefore(s.at, s.yaw, s.lift, H.around(s.at, 1))); F.floor.seats.push({ at: s.at, yaw: s.yaw, room: it.room, item }); }
    }
    yield;
    for (const p of H.places) {
      const r = R.rooms[p.i], like = r.use && USES[LIKE[r.use][1]];
      p.use = like ? { per: like.per, max: 8, seated: like.seated, roam: like.roam, chat: like.chat, min: 0, acts: like.acts, hours: like.hours, crew: true } : null;
      p.seats = F.seats.filter((s) => s.room === p.i);
      F.posts[p.i] = r.posts.map((q) => ({ ...q }));
      p.stations = F.posts[p.i].filter((q) => H.space.stand(q.at));
    }
  }

  private *fit(R: Residence, F: Read): Generator<void, void> {
    const root = R.drawn?.();
    if (!root) return;
    const items = R.items.map((it) => (R.rooms[it.room]?.use ? it : { ...it, solid: false }));
    const tabled = F.seats.flatMap((s, i) => (F.tables[i] ? [i] : []));
    const lit = screensBefore(root, tabled.map((i) => ({ at: F.seats[i].at, yaw: F.seats[i].yaw, top: R.y + F.seats[i].lift + F.tables[i]!.top })));
    tabled.forEach((i, k) => { if (lit[k]) F.screens.add(F.seats[i]); });
    yield;
    const found = yield* cushions(root, items, R.y, R.kept);
    if (!found.size) return;
    const seats: Seat[] = [], tables: Read['tables'] = [], floor: HomeFloor['seats'] = [];
    for (const [item, it] of items.entries()) {
      const own = F.floor.seats.flatMap((s, i) => (s.item === item ? [i] : []));
      if (!own.length) continue;
      const on = found.get(item);
      if (!on) { for (const i of own) { seats.push(F.seats[i]); tables.push(F.tables[i]); floor.push(F.floor.seats[i]); } continue; }
      for (const c of on) {
        if (!F.hall.space.sit(it, c.at, it.yaw)) continue;
        seats.push({ ...F.seats[own[0]], at: c.at, yaw: it.yaw, lift: c.lift, taken: false });
        noteBackrest(c.at[0], R.y + c.lift, c.at[1], c.back);
        tables.push(null);
        floor.push({ at: c.at, yaw: it.yaw, room: it.room, item });
      }
    }
    F.seats = seats; F.tables = tables; F.floor.seats = floor;
    for (const p of F.hall.places) p.seats = seats.filter((s) => s.room === p.i);
  }

  private yield(F: Read) {
    const pl = this.ctx.services.player, o = pl.character?.object?.position;
    if (pl.mode !== 'locked' || !o || !this.cast) return false;
    const at: XZ = [o.x, o.z];
    if (!this.cast.list.some((r) => 'seat' in r && dist(F.seats[r.seat].at, at) < SHARED)) return false;
    F.seats.forEach((s, i) => { if (dist(s.at, at) < SHARED) this.taken.add(i); });
    return true;
  }

  private unseen(F: Read, next: Resident[]) {
    const cam = this.ctx.camera, e = cam.matrixWorld.elements, eye: XZ = [cam.position.x, cam.position.z], pl = this.ctx.services.player.position, me: XZ = [pl.x, pl.z];
    const f = Math.hypot(e[8], e[10]) || 1;
    const seen = (q: XZ) => {
      const d = dist(eye, q) || 1;
      if (d < 3) return true;
      if (-((q[0] - eye[0]) * e[8] + (q[1] - eye[1]) * e[10]) / (d * f) < 0.3) return false;
      return F.hall.sees(eye, q) || F.hall.sees(me, q);
    };
    return !this.people!.list().some((b) => seen([b.x, b.z])) && !next.some((r) => seen('seat' in r ? F.seats[r.seat].at : F.posts[r.room][r.post].at));
  }

  private named(R: Residence, hall: Hall) {
    const asset = this.ctx?.assets?.get(R.home), home = this.ctx?.data?.homes?.find((h) => h.id === R.home);
    const b = home && this.ctx?.data?.buildings?.find((q) => q.id === home.buildingId);
    nameHall(hall, [R.name, home?.name, asset?.name, b?.name, R.home.replace(/[_-]+/g, ' ')], b?.kind ?? 'house', undefined, undefined, R.y, this.ctx?.services.characters);
  }

  private make(R: Residence, F: Read, list: Resident[], sign: string): Cast {
    this.named(R, F.hall);
    const rooms = new Map<number, Member[]>(), groups = new Map<number, { id: number; at: XZ; lively: boolean }>();
    for (const r of list) {
      if ('seat' in r || r.group === undefined || groups.has(r.group)) continue;
      const all = list.flatMap((o) => (!('seat' in o) && o.group === r.group ? [F.posts[o.room][o.post].at] : []));
      groups.set(r.group, { id: r.group, at: [all.reduce((a, q) => a + q[0], 0) / all.length, all.reduce((a, q) => a + q[1], 0) / all.length], lively: true });
    }
    const sitters = list.flatMap((r) => ('seat' in r ? [F.seats[r.seat]] : []));
    const has = (a: Anim) => a === 'sit' || !!this.ctx.services.characters?.clipInfo?.(a);
    for (const [n, r] of list.entries()) {
      const place = F.hall.places[r.room], home = R.rooms[r.room].use!, use: Use = USES[LIKE[home][1]];
      const rnd = makeRng(this.ctx.config.seed ?? 1, `resident:${R.home}:${r.who}`);
      const look = residentLook(R.home, r, F.hall, place, { ...dress(F.hall, USES.lounge, rnd, false, true), backpack: false }), pace = 1 + rnd() * 0.25;
      if (!look) continue;
      let tpl: Part;
      if ('seat' in r) {
        const seat = F.seats[r.seat];
        const table = F.tables[r.seat], others = sitters.filter((s) => s !== seat && s.room === seat.room).map((s) => s.at);
        const p = pastime(home, R.items[F.floor.seats[r.seat].item].kind, seat.at, seat.yaw, table, others, !!r.eats, n, F.screens.has(seat));
        const acts = p.acts.filter(has), anim: Anim = acts[0] ?? 'sit';
        const at = table && anim !== 'sit' ? beside(seat.at, seat.yaw, table.shift) : seat.at;
        if (table && anim !== 'sit') noteSurface(at[0], R.y + seat.lift, at[1], table);
        tpl = { role: 'seat', at, yaw: p.yaw, lift: seat.lift, look, anim, acts: acts.length ? acts : [anim], busy: acts.length > 1, gestures: p.gestures, company: p.company, pace, seat };
      } else {
        const station = F.posts[r.room][r.post], base = { at: station.at, yaw: station.yaw, lift: 0, look, pace };
        const group = r.group === undefined ? undefined : groups.get(r.group);
        if (r.does === 'chat' && group) tpl = { ...base, role: 'chat', yaw: yawTo(station.at, group.at), anim: 'talk', acts: ['talk', 'idle'], group };
        else if (r.does === 'roam') tpl = { ...base, role: 'roam', anim: 'idle', acts: use.acts, station, wander: false };
        else if (station.kind === 'kitchen_counter') {
          const top = F.hall.around(station.look, 0.1).find((it) => it.kind === 'kitchen_counter');
          if (top) noteSurface(station.at[0], R.y, station.at[1], { top: top.y + top.size[1], edge: dist(station.at, station.look) - top.size[2] / 2 });
          tpl = { ...base, role: 'idle', anim: COOKING[0], acts: COOKING, busy: true, station };
        }
        else tpl = { ...base, role: 'idle', anim: 'idle', acts: use.acts, station };
      }
      steady.add(tpl);
      const l = rooms.get(r.room) ?? [];
      l.push({ tpl, place, extra: false });
      rooms.set(r.room, l);
    }
    return { list, sign, rooms };
  }
}
