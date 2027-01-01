import type { XZ } from '../../core/data.ts';
import type { Ctx } from '../../core/types.ts';
import type { AuthoredWay } from '../interiors/api.ts';
import type { Authored, Claim, Placed } from './authored.ts';
import type { Anchor, AnchorPlace, Guidance } from './api.ts';
import type { Footing } from './footing.ts';
import { dist, segGap, type Walks } from './grid.ts';
import { tradeOfShop, type Trade } from './wardrobe.ts';
import { authoredHost } from './people-hours9/gender-host.ts';
import { standKept } from './people-hours9/wcs-stand.ts';

const SOLID = 2;
const SLICE = 2;

interface Held { a: Anchor; c: Claim }

export class Visit {
  readonly au: Authored;
  level: number;
  private ctx: Ctx;
  private floors = new Map<number, Footing | null>();
  private job: { level: number; it: Generator<void, Footing> } | null = null;
  private places = new Map<string, AnchorPlace | null>();
  private held = new WeakMap<AnchorPlace, Held>();
  private taken = new Map<number, XZ[]>();
  private spots = new Map<string, Placed>();
  private part = 0;
  private watch = 0;
  private hosts: (() => void)[] = [];
  private staff: { p: AnchorPlace; come: () => () => void; off: (() => void) | null }[] = [];
  private route: { goal: XZ; way: AuthoredWay | null; place: AnchorPlace; from: XZ; path: XZ[]; t: number; job: ReturnType<Walks['routing']> | null; tried: number } | null = null;
  private sight: { p: AnchorPlace; at: XZ; ok: boolean } | null = null;

  constructor(ctx: Ctx, au: Authored, level: number) { this.ctx = ctx; this.au = au; this.level = level; }
  get preparing() { return !!this.job; }
  get kept(): XZ[] { return [...this.places.values()].flatMap((p) => (p?.spot ? (p.spot.host ? [p.spot.at, p.spot.host.at] : [p.spot.at]) : [])); }
  private get me(): XZ { const p = this.ctx.services.player.position; return [p.x, p.z]; }

  private cast = (from: XZ, y: number, dir: XZ, max: number) => this.ctx.physics?.raycast({ x: from[0], y, z: from[1] }, { x: dir[0], y: 0, z: dir[1] }, max, SOLID)?.dist ?? max;

  move(level: number) {
    if (level === this.level) return;
    this.clear();
    this.level = level; this.part = 0;
  }
  clear() {
    this.job = null; for (const off of this.hosts.splice(0)) off();
    for (const k of this.staff.splice(0)) k.off?.();
    this.places.clear(); this.route = null; this.sight = null;
  }
  jumped() { this.route = null; this.follow(); }

  private follow() {
    const F = this.floors.get(this.level);
    if (!F) return;
    const part = this.au.stretch(F, this.me);
    if (!part || part === this.part) return;
    if (this.part || this.places.size) { this.clear(); for (const id of [...this.spots.keys()]) if (id.startsWith(`${this.level}:`)) this.spots.delete(id); this.taken.delete(this.level); }
    this.part = part;
  }

  private floor(): Footing | null | undefined {
    const f = this.floors.get(this.level);
    if (f !== undefined) return f;
    if (this.job?.level !== this.level) {
      try {
        const solid = this.au.s.solid();
        if (!solid) { this.floors.set(this.level, null); return null; }
        this.job = { level: this.level, it: this.au.footing(this.level, solid) };
      } catch (e) { console.warn('[indoorlife]', e); this.floors.set(this.level, null); return null; }
    }
    this.work(SLICE);
    return this.floors.get(this.level);
  }
  private work(ms: number) {
    const j = this.job;
    if (!j) return;
    if (j.level !== this.level) { this.job = null; return; }
    try {
      const end = performance.now() + ms;
      do { const r = j.it.next(); if (r.done) { this.floors.set(j.level, r.value); this.job = null; return; } } while (performance.now() < end);
    } catch (e) { console.warn('[indoorlife]', e); this.floors.set(j.level, null); this.job = null; }
  }

  footing() { return this.floor(); }

  warm(a: Anchor) { try { if (this.au.claim(a).side !== 'none') this.floor(); } catch (e) { console.warn('[indoorlife]', e); } }

  locate(a: Anchor): AnchorPlace | null {
    const key = `${a.type}:${a.id}`, had = this.places.get(key);
    if (had !== undefined) return had;
    let p: AnchorPlace | null = null;
    try {
      const c = this.au.claim(a);
      if (c.side !== 'none' && this.floor() === undefined) return null;
      p = this.find(a, c, key);
    } catch (e) { console.warn('[indoorlife]', e); }
    this.places.set(key, p);
    return p;
  }
  private find(a: Anchor, c: Claim, key: string): AnchorPlace | null {
    const au = this.au, s = au.s;
    let p: AnchorPlace | null = null;
    if (c.side === 'none') { if (au.shuns(a)) p = { level: this.level, floor: '', roomId: '', room: '', near: a.type === 'shop' ? a.at : this.me, absent: true }; }
    else {
      const F = this.floors.get(this.level) ?? null;
      if (!this.part) this.part = au.stretch(F, this.me);
      const away = c.side === 'beyond' || c.level !== this.level;
      const lost = away && !this.way(c.level, c.near, { a, c }, this.me, (w) => au.canUse(F, this.part, w));
      if (lost) c = au.instead(a, c, this.level);
      if (c.side === 'beyond') p = { level: c.level, floor: s.floorName(c.level), roomId: c.roomId, room: c.room, near: c.near, elsewhere: true };
      else if (c.side === 'here') {
        const lv = c.level, y = c.mark?.y ?? c.room?.spot.y ?? s.levels.find((l) => l.level === lv)?.y;
        p = { level: c.level, floor: s.floorName(c.level), roomId: c.room?.room.id ?? '', room: c.room?.room.name ?? '', near: c.near, ...(y !== undefined && { y }) };
        if (c.level === this.level) {
          const taken = this.taken.get(c.level) ?? standKept(this.au.s.id, c.level), id = `${c.level}:${+lost}:${key}`;
          this.taken.set(c.level, taken);
          const was = this.spots.get(id), k = was && F && this.part ? F.W.near(was.spot.at, 1) : -1;
          const mine = (was && (k < 0 || F!.W.part[k] === this.part) ? was : null) ?? au.spot(a, c, F, taken, this.cast, this.part);
          if (!mine) p = null;
          else {
            if (mine !== was && a.type === 'shop') taken.push(mine.spot.at);
            this.spots.set(id, mine);
            const { spot, room } = mine;
            p = { ...p, roomId: room?.room.id ?? p.roomId, room: room?.room.name ?? p.room, near: spot.at, y: spot.y, spot, authored: true, ...((lost || mine.fallback) && { fallback: true }) };
            if (spot.host) {
              const host = spot.host, y0 = spot.y, trade = tradeOfShop(a) ?? 'plain';
              if (s.loaded) this.staff.push({ p, come: () => this.hire(host, y0, trade), off: null });
              else this.hosts.push(this.hire(host, y0, trade));
            }
          }
        }
      }
    }
    if (p) this.held.set(p, { a, c });
    this.tend();
    return p;
  }
  private hire(h: { at: XZ; yaw: number; room?: string }, y: number, trade: Trade) {
    const peds = this.ctx.services.pedestrians, seed = Math.abs(Math.floor(h.at[0] * 7919 + h.at[1] * 104729)) % 1e9;
    return peds?.spawnNpc ? peds.spawnNpc({ x: h.at[0], y, z: h.at[1] }, h.yaw, { indoor: true, anim: 'idle', greet: false, appearance: authoredHost(this.ctx, this.au.s, this.level, h, y, seed, trade) }) : () => {};
  }
  private loaded(p: AnchorPlace) {
    const s = this.au.s;
    if (!s.loaded) return true;
    const c = this.held.get(p)?.c;
    return s.loaded(c?.side === 'here' && c.mark && c.mark.level === p.level ? c.mark : { level: p.level, at: p.spot?.at ?? p.near, roomId: p.roomId });
  }
  private tend() {
    for (const k of this.staff) {
      const on = this.loaded(k.p);
      if (on && !k.off) k.off = k.come();
      else if (!on && k.off) { k.off(); k.off = null; }
    }
  }

  present(p: AnchorPlace) {
    const s = p.spot, v = this.ctx.services.player.position;
    if (!s || p.level !== this.level || Math.abs(v.y - s.y) > 1.5 || !this.loaded(p)) return false;
    const me = this.me, d = dist(me, s.at);
    if (d > s.radius) return false;
    if (d < 0.6) return true;
    if (this.sight?.p === p && dist(this.sight.at, me) < 0.2) return this.sight.ok;
    const F = this.floors.get(this.level);
    const ok = (!!F && F.W.clear(me, s.at)) || this.cast(me, Math.max(v.y, s.y) + 1.6, [(s.at[0] - me[0]) / d, (s.at[1] - me[1]) / d], d) >= d - 0.3;
    this.sight = { p, at: me, ok };
    return ok;
  }

  ground(x: number, z: number) {
    const v = this.ctx.services.player.position, F = this.floors.get(this.level);
    return F ? F.heightAt([x, z], v.y) : v.y;
  }

  guide(p: AnchorPlace): Guidance | null {
    const h = this.held.get(p);
    if (!h) return null;
    if (p.absent || (p.spot && p.level !== this.level)) return null;
    const F = this.floor();
    const me = this.me, base = { arrived: this.present(p), floor: p.floor }, y0 = this.ctx.services.player.position.y;
    const headroom = this.au.roomAt(this.level, me, y0)?.height ?? this.au.s.levels.find((l) => l.level === this.level)?.height;
    if (F === undefined) {
      if (p.spot) return { ...base, at: p.spot.at, y: p.spot.y, here: true, path: [], pending: true, headroom };
      const w = this.way(p.level, p.near, h, me, null);
      return w && { ...base, at: w.at, y: w.y, here: false, path: [], pending: true, ...(w.beyond && { through: w.label }) };
    }
    let r = this.route;
    const part = F?.W.partAt(me) ?? 0, mine = r && r.place === p;
    const fresh = !r || (!mine && !(p.spot && r.goal === p.spot.at)) || (!r.job && this.ctx.time > r.t && dist(r.from, me) > 3 && strayed(me, r.path) > 2.5);
    if (fresh) {
      const reach = (w: AuthoredWay) => !F || !part || F.W.near(w.at, 2.5, (k) => F.W.part[k] === part) >= 0;
      const way = p.spot ? null : (mine && r!.way) || this.way(p.level, p.near, h, me, reach);
      const goal = p.spot?.at ?? way?.at;
      if (!goal) return null;
      r = this.route = { goal, way, place: p, from: me, path: mine ? r!.path : [], t: this.ctx.time + 2, job: F ? F.W.routing(me, goal, { limit: 90000, avoid: this.au.s.people.filter((o) => o.level === this.level).map((o) => o.at), careful: true }) : null, tried: 0 };
      this.step(SLICE);
    }
    r = r!;
    const w = r.way, y = p.spot?.y ?? w?.y ?? y0;
    return { ...base, at: r.goal, y, here: !!p.spot, path: r.path, ...(r.job && { pending: true }), headroom: Math.max(2.2, headroom ?? 3), ...(w?.beyond && { through: w.label }) };
  }
  private way(level: number, near: XZ, h: Held, me: XZ, ok: ((w: AuthoredWay) => boolean) | null) {
    const pick = (f?: (w: AuthoredWay) => boolean) => (h.c.side === 'beyond' ? this.au.onward(h.c, h.a, this.level, me, f) : this.au.toward(this.level, level, me, near, f));
    return (ok && pick(ok)) ?? pick(this.part ? (w) => this.au.canUse(this.floors.get(this.level) ?? null, this.part, w) : undefined);
  }
  private step(ms: number) {
    const r = this.route, end = performance.now() + ms;
    while (r?.job && performance.now() < end) {
      const q = r.job.next();
      if (!q.done) continue;
      const F = this.floors.get(this.level);
      if (!q.value && F && !r.tried++) { r.job = F.W.routing(r.from, r.goal, { limit: 90000 }); continue; }
      r.path = q.value ?? []; r.job = null;
    }
  }
  update() { this.tend(); this.work(SLICE); if (++this.watch % 15 === 0 && !this.job) this.follow(); if (this.route?.job) this.step(1); }
}

function strayed(p: XZ, path: XZ[]) {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) best = Math.min(best, segGap(p, path[i - 1], path[i]));
  return best;
}
