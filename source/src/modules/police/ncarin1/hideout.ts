import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { dist } from '../nav.ts';
import type { Door } from '../tactics/shelter.ts';
import { along, fits, local, shelters, type Cover, type Covers, type Lane } from './covers.ts';

export interface Guide { show(l: Lane | null): void }

export const NEAR = 70;
const PARKED = 1.5, SETTLE = 0.4;

const stalls = new WeakMap<Lane, Lane>();
export function stallOf(c: Cover): Lane {
  const l = c.lane;
  if (!c.space.stalls.length) return l;
  let s = stalls.get(l);
  if (!s) {
    let best = Infinity;
    s = l;
    for (const t of c.space.stalls) {
      const [o, x] = local(l.way, t.at[0], t.at[1]);
      if (o < 8 || Math.abs(x) > 9) continue;
      const post = Math.min(12, ...c.space.posts.map((p) => dist(p[0], p[1], t.at[0], t.at[1])));
      const k = Math.abs(o - 18) + Math.abs(x) + post;
      if (k < best) { best = k; s = { ...l, way: { ...l.way, at: along(t, -4), dir: t.dir }, at: t.at, yaw: yawFromDir(t.dir[0], t.dir[1]) }; }
    }
    stalls.set(l, s);
  }
  return s;
}

export const driven = (ctx: Ctx): Vehicle | null => { const p = ctx.services.player; return p.mode === 'drive' ? p.vehicle : null; };

export class Hideout {
  tucked: { door: Door; at: XZ; cover: Cover } | null = null;
  marked: { cover: Cover; off?: () => void }[] = [];
  private ctx: Ctx;
  private covers: Covers;
  private can: () => boolean;
  private run: (d: Door) => void;
  private guide: () => Guide;
  private view: Guide | null = null;
  private still = 0;
  private spent: Cover | null = null;
  private told = false;
  private retry = 0;
  private shut = new Set<Cover>();
  private last = 0;
  private beat = 0;
  private on = false;
  private from: XZ = [0, 0];

  constructor(ctx: Ctx, covers: Covers, can: () => boolean, run: (d: Door) => void, guide: () => Guide) {
    this.ctx = ctx; this.covers = covers; this.can = can; this.run = run; this.guide = guide;
  }

  start() {}

  show(on: boolean) {
    const v = driven(this.ctx);
    if (!on || !v) { this.hide(); return; }
    const { x, z } = v.position, hud = this.ctx.services.hud;
    if (this.marked.length && dist(this.from[0], this.from[1], x, z) > 250 && !this.marked.some((m) => dist(m.cover.lane.at[0], m.cover.lane.at[1], x, z) < 250)) this.hide();
    this.on = true;
    if (this.marked.length || this.ctx.time < this.retry) return;
    const found = this.covers.hideouts(v, this.shut);
    this.from = [x, z];
    if (!found.length) this.retry = this.ctx.time + 4;
    this.marked = found.map((c, i) => {
      this.covers.offer(c, x, z);
      return { cover: c, off: hud?.addMarker({ id: `police:deck${i}`, at: () => c.lane.at, kind: 'parking', icon: 'parking', color: '#3fbf7f', label: 'Garage hideout' }) };
    });
  }
  get shown() { return this.marked.length > 0; }
  hide() { for (const m of this.marked) m.off?.(); this.marked = []; this.on = false; this.still = 0; this.view?.show(null); }
  update() {
    const dt = Math.min(0.1, Math.max(0, this.ctx.time - this.last));
    this.last = this.ctx.time;
    const t = this.tucked, p = this.ctx.services.player;
    if (t) {
      if (p.mode !== 'drive' || dist(t.at[0], t.at[1], p.position.x, p.position.z) > 6) this.leave();
      return !!this.tucked;
    }
    const v = driven(this.ctx);
    if (this.spent && v && !shelters(this.spent, v)) this.spent = null;
    if (!v) return false;
    const { x, z } = v.position;
    if ((this.beat -= dt) <= 0) this.beat = this.covers.warm(x, z) ? 2 : 0.1;
    if (!this.on && !this.marked.length) return false;
    const here = Math.abs(v.speed) < PARKED ? this.covers.over(v) : null;
    if (here && !here.spray && here !== this.spent && fits(here, v) && !this.marked.some((m) => m.cover === here)) {
      this.view?.show(null);
      this.settle(here, v, dt);
      return !!this.tucked;
    }
    let near: Cover | null = null, nd = NEAR;
    for (const m of this.marked) {
      const d = dist(m.cover.lane.at[0], m.cover.lane.at[1], x, z);
      if (d < nd || shelters(m.cover, v)) { nd = Math.min(d, nd); near = m.cover; }
    }
    if (near && !near.checked && !this.covers.check(near)) {
      const gone = near;
      this.shut.add(gone);
      for (const m of this.marked) if (m.cover === gone) m.off?.();
      this.marked = this.marked.filter((m) => m.cover !== gone);
      near = null;
    }
    if (near) (this.view ??= this.guide()).show(stallOf(near)); else this.view?.show(null);
    if (!near) { this.still = 0; return false; }
    const within = shelters(near, v);
    if (!this.told && nd < 45) { this.told = true; if (!within) this.ctx.services.hud?.toast('Drive inside and stop to hide', 3); }
    this.settle(within ? near : null, v, dt);
    return !!this.tucked;
  }

  private settle(c: Cover | null, v: Vehicle, dt: number) {
    const inside = !!c && c !== this.spent && fits(c, v) && Math.abs(v.speed) < PARKED && this.can();
    this.still = inside ? this.still + dt : 0;
    if (c && this.still >= SETTLE) this.enter(c, v);
  }

  private enter(c: Cover, v: Vehicle) {
    const at: XZ = [v.position.x, v.position.z], door: Door = { at: c.lane.at, yaw: c.lane.yaw, garage: c.space.building };
    this.tucked = { door, at, cover: c };
    this.hide();
    this.ctx.services.audio?.play('car_lock', { volume: 0.6 });
    this.run(door);
  }

  leave() {
    if (!this.tucked) return;
    this.spent = this.tucked.cover;
    this.tucked = null;
  }
  reset() { this.tucked = null; this.spent = null; this.retry = 0; this.shut.clear(); this.hide(); }
}
