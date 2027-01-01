import type { XZ } from '../../core/data.ts';
import { inPolygon } from '../../core/geo.ts';
import { makeRng } from '../../core/load.ts';
import { GROUP } from '../../core/physics.ts';
import type { Ctx } from '../../core/types.ts';
import type { Anim } from '../characters/api.ts';
import { Activities } from '../characters/climb/indoor/choose.ts';
import { isSeated } from '../characters/climb/indoor/names.ts';
import { Lingerers } from '../interiors/climb/pop-strollers.ts';
import type { Figure, HeroCrowd, Lively } from '../interiors/hero-crowd.ts';
import { roomIn, type HeroLevel, type HeroRoom, type HeroSpec } from '../interiors/hero-spec.ts';
import { stepsOf } from '../interiors/hero-stacked.ts';
import { isCirculation, normKind, type Kind } from '../interiors/kinds.ts';
import { below } from '../interiors/hillclimb/walkin-dh-ground-body.ts';
import type { Actor, NpcOptions } from '../pedestrians/api.ts';
import type { Dweller } from './api.ts';
import { CrowdScuffles } from './entry-lend/crowd.ts';
import { beside, dist, segGap, yawTo } from './grid.ts';
import { greetings } from './lines.ts';
import { tradeIn, venueOf, type Venue } from './rooms.ts';
import { uniform, wardrobeOf, type Wardrobe } from './wardrobe.ts';
import { canLeave, nextStop, sent, stay, walkOf } from '../interiors/int-interiors/walk-bounds.ts';

const CLOSED = /^(pool|swimming_pool|ice_rink|stage|bowling_alley|suite|climbing_wall)$/;
const SHUT = new Set<Kind>(['stairs', 'elevator', 'restroom', 'bathroom', 'storage', 'mechanical', 'stands', 'reserved', 'kitchen_pro', 'counter']);
const QUIET = new Set<Kind>(['library', 'worship', 'lecture', 'theater', 'computer_lab']);
const FREE = new Set<string>(['idle', 'phone', 'talk']);
const RESTS: Anim[] = ['idle', 'phone', 'check_watch', 'idle'];
const DRAWS = /counter|shelf|shelv|stack|vending|atm|board|display|case|art|painting|statue|sculpture|kiosk|arcade|pool_table|foosball|dart|rack|cooler|fridge|piano|fountain|\bbar\b/;
const WALLS = GROUP.static | GROUP.prop, FLOOR = GROUP.ground | WALLS;
const LEASH = 12, NEAR = 26;

interface Stroller {
  f: Figure; actor: Actor; y: number; pace: number; anim: Anim;
  wait: number; goal: XZ | null; late: number; span: number; trip: number;
  met: number; facing: boolean;
  stop: Stop;
}
interface Stop { at: XZ; look: XZ; act: Anim }
interface Block { at: XZ; y: number; c: number; s: number; w: number; d: number }

export let strolling: Strollers | null = null;

export class Strollers implements Lively {
  private ctx: Ctx; private crowd: HeroCrowd; private spec: HeroSpec;
  private rnd: () => number;
  private max: number;
  private level: HeroLevel | null = null;
  private list: Stroller[] = [];
  private left: Lingerers<Stroller>;
  private unfit = new Set<Figure>();
  private kinds = new Map<HeroRoom, Kind | null>();
  private blocks: Block[] = [];
  private doors: XZ[] = [];
  private due = false; private fresh = false;
  private tick = 0; private again = 0; private time = 0; private hush = 0;
  private broken = false;
  private things: { at: XZ; y: number; r: number }[] = [];
  private venue: Venue; private wardrobe: Wardrobe | null = null;
  private acts: Activities | null = null;

  private scuffles: CrowdScuffles<Stroller>;
  constructor(ctx: Ctx, crowd: HeroCrowd, spec: HeroSpec) {
    this.ctx = ctx; this.crowd = crowd; this.spec = spec;
    this.scuffles = new CrowdScuffles<Stroller>(this.ctx, this.crowd, this.spec, {
      walkers: () => this.list,
      taken: (s) => { s.trip++; s.goal = null; s.facing = false; s.met = this.time; s.actor.stop(); },
      back: (s) => { s.met = this.time; if (s.actor.state !== 'removed' && this.level) this.rest(s); },
    });
    const gone = this.gone.bind(this); this.gone = () => { this.scuffles.gone(); gone(); };
    this.rnd = makeRng(ctx.config.seed ?? 1, `strollers:${spec.id}`);
    this.max = ctx.config.quality === 'low' ? 1 : 2;
    this.venue = venueOf(spec.layout.kind, spec.b.kind ?? '', spec.layout.name || spec.b.name || '');
    this.left = new Lingerers(ctx, (f) => crowd.restore(f));
  }

  private kind(r: HeroRoom | null) { return r ? normKind(r.room.kind, this.spec.layout.kind) : ''; }
  private open(r: HeroRoom | null): Kind | null {
    if (!r) return null;
    let k = this.kinds.get(r);
    if (k === undefined) {
      const n = normKind(r.room.kind, this.spec.layout.kind);
      this.kinds.set(r, (k = CLOSED.test((r.room.kind ?? '').toLowerCase()) || SHUT.has(n) || r.room.home ? null : n));
    }
    return k;
  }
  private get me(): XZ { const p = this.ctx.services.player.position; return [p.x, p.z]; }
  private pos(s: Stroller): XZ { return [s.actor.position.x, s.actor.position.z]; }

  dress(f: Figure, o: NpcOptions) {
    const staff = o.appearance?.outfit === 'staff', kind = this.kind(f.room);
    if (staff && !f.p.occupation && !f.p.shirt) {
      this.wardrobe ??= wardrobeOf(this.ctx.services.characters?.models?.(), (id) => this.ctx.assets?.get(id));
      const about = `${f.room?.room.kind ?? ''} ${f.room?.room.name ?? ''}`.toLowerCase();
      let trade = tradeIn(kind, this.venue, about);
      if (trade === 'plain' && /\bbar\b|tavern|pub/.test(this.spec.layout.kind)) trade = 'food';
      if (trade === 'works') trade = 'plain';
      o.appearance = uniform(trade, f.seed, makeRng(f.seed, 'dress'), this.wardrobe);
    }
    (this.acts ??= new Activities(this.ctx, this.spec)).dress(f, o, kind);
    if (isSeated(o.anim ?? '')) return;
    if (staff) o.lines = greetings(kind, true, this.venue.setting);
    else {
      o.reserved = true;
      if (!QUIET.has(kind as Kind)) o.lines = greetings(kind, false);
    }
  }

  shown(l: HeroLevel, fresh: boolean) {
    strolling = this; this.due = true;
    if (l !== this.level) {
      this.scuffles.gone();
      for (const s of [...this.list]) if (this.scuffles.has(s.actor)) this.crowd.restore(s.f);
      const was = this.list.splice(0);
      if (!fresh) for (const s of was) if (s.goal) { s.trip++; s.actor.stop(); this.rest(s); }
      this.list = this.left.move(l.level, was, fresh, this.max);
      this.level = l; this.fresh = true; this.unfit.clear();
      this.survey(l);
    } else if (fresh) {
      this.fresh = true; this.left.sendHome();
      for (const s of [...this.list]) if (dist(this.pos(s), this.me) > NEAR) this.crowd.restore(s.f);
    }
    this.scuffles.shown(l);
  }
  gone() { this.level = null; this.list = []; this.left.sendHome(); if (strolling === this) strolling = null; }

  private survey(l: HeroLevel) {
    const S = this.spec, on = (q: { level: number }) => q.level === l.level;
    this.doors = [...S.exits.flatMap((e) => [e.at, e.inside]), ...S.hops.map((h) => h.at), ...[...S.stairs, ...stepsOf(S)].flatMap((k) => [k.at, k.to]), ...(S.marks ?? [])].filter(on).map((q) => q.at);
    this.blocks = []; this.things = [];
    for (const q of S.furniture) {
      if (!on(q)) continue;
      const e = this.ctx.assets?.get(q.asset), box = e?.scale?.size_m;
      if (box && box[1] * q.scale > 0.5 && DRAWS.test(`${e?.subcategory ?? ''} ${q.asset}`.toLowerCase())) this.things.push({ at: q.at, y: q.y, r: (Math.max(box[0], box[2]) * q.scale) / 2 });
      if (q.solid) continue;
      const a = this.ctx.assets?.get(q.asset)?.scale, size = a?.size_m;
      if (!size || a?.origin === 'wall' || a?.origin === 'ceiling' || size[1] * q.scale < 0.3) continue;
      this.blocks.push({ at: q.at, y: q.y, c: Math.cos(q.yaw), s: Math.sin(q.yaw), w: (size[0] * q.scale) / 2 + 0.35, d: (size[2] * q.scale) / 2 + 0.35 });
    }
  }

  update(dt: number, kept: () => XZ[] = () => []) {
    const L = this.level, st = this.ctx.services.interiors?.inside;
    if (!L || this.broken || !st || st.level !== L.level || st.building.id !== this.spec.b.id) return;
    try {
      this.time += dt;
      this.left.update(dt);
      if ((this.again -= dt) <= 0) this.due = true;
      if (this.due) { this.due = false; this.again = 2; this.recruit(L); this.fresh = false; }
      if (!this.list.length || (this.tick += dt) < 0.25) return;
      const step = this.tick; this.tick = 0;
      let walks = 0;
      for (const s of [...this.list]) if (this.think(s, step, kept, walks < 1)) walks++;
    } catch (e) {
      console.warn('[indoorlife]', e);
      this.broken = true;
      for (const s of [...this.list]) this.crowd.restore(s.f);
      this.left.sendHome();
    }
  }

  private recruit(L: HeroLevel) {
    const peds = this.ctx.services.pedestrians;
    if (this.list.length >= this.max || !peds?.spawnActor) return;
    const me = this.me, here = this.crowd.all.filter((f) => f.off && f.p.level === L.level);
    for (const f of sent(here, L, me, this.unfit)) if (this.list.length < this.max && !this.take(f)) this.unfit.add(f);
    const mated = (f: Figure) => here.some((o) => o !== f && !isSeated(o.p.anim) && dist(o.p.at, f.p.at) < 2.2);
    const cands = here.filter((f) => !f.now && !this.unfit.has(f) && f.opts && FREE.has(f.opts.anim ?? '') && f.opts.appearance?.outfit !== 'staff' && !f.p.occupation && this.open(f.room))
      .map((f) => ({ f, d: dist(f.p.at, me), paired: mated(f) }))
      .filter((c) => c.d < NEAR && c.d > 1.5 && !c.paired)
      .sort((a, b) => +(a.f.p.anim === 'talk') - +(b.f.p.anim === 'talk') || a.d - b.d);
    for (const { f } of cands) {
      if (walkOf(f.p, L) === false) continue;
      if (this.list.length >= this.max) break;
      if (!this.fresh && this.seen(f.p.at)) continue;
      if (!this.take(f)) this.unfit.add(f);
    }
  }

  private seen(q: XZ) {
    const e = this.ctx.camera?.matrixWorld?.elements;
    if (!e) return false;
    const dx = q[0] - e[12], dz = q[1] - e[14], d = Math.hypot(dx, dz) || 1;
    return d < 6 || -(dx * e[8] + dz * e[10]) / (d * (Math.hypot(e[8], e[10]) || 1)) > 0.3;
  }

  private stands(q: XZ, y: number) {
    if (!inPolygon(this.spec.b.polygon, q[0], q[1])) return false;
    const s = this.ctx.services.interiors.freeSpot(q);
    return !!s && dist(s.at, q) < 0.05 && Math.abs(s.y - y) < 0.12;
  }

  private take(f: Figure) {
    const p = f.p, o = f.opts!;
    if (!this.stands(p.at, p.y)) return false;
    let ways = 0;
    const w = walkOf(p, this.level!);
    if (w) ways = +canLeave(w, p, this.ground());
    else for (let i = 0; i < 8 && ways < 2; i++) { const to = beside(p.at, i * 0.785, 3.5); if (this.fits(f.room!, to, p.y) && this.passable(p.at, to, p.y)) ways++; }
    if (!ways) return false;
    const kind = this.kind(f.room), lines = greetings(kind, false);
    const actor = this.ctx.services.pedestrians.spawnActor!({ x: p.at[0], y: p.y, z: p.at[1] }, p.yaw, { appearance: { ...o.appearance! }, indoor: true, greet: true, lines });
    if (!actor) return false;
    if (Math.abs(actor.position.y - p.y) > 0.15 || dist([actor.position.x, actor.position.z], p.at) > 0.1) { actor.remove(); return false; }
    f.off!();
    const s: Stroller = { f, actor, y: actor.position.y, pace: 1 + this.rnd() * 0.3, anim: o.anim ?? 'idle', wait: 1 + this.rnd() * 4 + this.list.length * 12, goal: null, late: 0, span: 0, trip: 0, met: -100, facing: false, stop: this.homeStop(f) };
    f.now = () => this.pos(s);
    f.off = () => { s.trip++; f.now = undefined; this.list = this.list.filter((q) => q !== s); actor.remove(); };
    this.list.push(s);
    this.show(s, s.stop.act);
    actor.face(beside(p.at, p.yaw, 3));
    return true;
  }

  private show(s: Stroller, a: Anim) {
    const c = this.ctx.services.characters;
    s.anim = !c?.clipInfo || c.clipInfo(a) ? a : 'idle';
    s.actor.play(s.anim);
  }

  private fits(home: HeroRoom, to: XZ, y?: number) {
    const r = roomIn(this.level!, to[0], to[1], y), k = this.open(r), h = this.open(home);
    return !!k && !!h && (r === home || (isCirculation(k) && isCirculation(h)));
  }

  private floor(q: XZ, y: number) {
    const hit = this.ctx.physics.raycast({ x: q[0], y: y + 0.4, z: q[1] }, { x: 0, y: -1, z: 0 }, 0.7, below(this.ctx.physics, q[0], y, q[1]) ? WALLS : FLOOR);
    return hit ? hit.point.y : NaN;
  }
  private passable(a: XZ, b: XZ, y: number) {
    const d = dist(a, b), ph = this.ctx.physics;
    if (d < 0.1) return true;
    const keepAt = this.crowd.keepAt, level = this.level?.level;
    if (keepAt && level !== undefined) for (let i = 1, n = Math.ceil(d); i <= n; i++) if (!keepAt(level, [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n])) return false;
    const dir = { x: (b[0] - a[0]) / d, y: 0, z: (b[1] - a[1]) / d };
    for (const side of [0, 0.3, -0.3]) {
      const o = { x: a[0] - dir.z * side, y: y + 0.55, z: a[1] + dir.x * side };
      if (ph.raycast(o, dir, d + 0.3, WALLS) || ph.raycast({ ...o, y: y + 1.3 }, dir, d + 0.3, WALLS)) return false;
      if (!side && ph.raycast({ ...o, y: y + 0.25 }, dir, d, WALLS)) return false;
    }
    const near = this.blocks.filter((k) => Math.abs(k.y - y) < 1 && segGap(k.at, a, b) < Math.hypot(k.w, k.d));
    const n = Math.ceil(d / 0.6);
    for (let i = 1; i <= n; i++) {
      const q: XZ = [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n];
      if (!(Math.abs(this.floor(q, y) - y) < 0.1)) return false;
      for (const k of near) {
        const dx = q[0] - k.at[0], dz = q[1] - k.at[1];
        if (Math.abs(dx * k.c - dz * k.s) < k.w && Math.abs(dx * k.s + dz * k.c) < k.d) return false;
      }
    }
    return true;
  }

  private think(s: Stroller, dt: number, kept: () => XZ[], may: boolean) {
    const state = s.actor.state;
    if (this.scuffles.has(s.actor) && state !== 'removed') return false;
    if (state === 'removed') { this.unfit.add(s.f); this.crowd.restore(s.f); return false; }
    if (state === 'hurt' || state === 'down') { s.late = s.span; return false; }
    const at = this.pos(s), me = this.me, d = dist(at, me), level = Math.abs(this.ctx.services.player.position.y - s.y) < 1.5;
    if (level && d < 4 && this.time > this.hush && this.time - s.met > 60 && this.ctx.services.player.mode === 'foot' && this.clearSight(at, me, s.y)) {
      const lines = greetings(this.kind(s.f.room), false);
      s.met = this.time; this.hush = this.time + 25;
      if (!s.goal && s.stop.act !== 'talk') { s.facing = true; s.actor.face(me); this.show(s, 'idle'); }
      s.actor.say(lines[Math.floor(this.rnd() * lines.length) % lines.length]);
    }
    if (s.goal && this.crowd.keepAt && !this.crowd.keepAt(this.level!.level, s.goal)) { s.trip++; s.actor.stop(); this.rest(s); return false; }
    if (s.goal) {
      s.late -= dt;
      if (s.late < 0 || ((s.actor.speed ?? 1) < 0.15 && s.late < s.span - 2 && d < 2)) { s.trip++; s.actor.stop(); this.rest(s); }
      return false;
    }
    if (s.facing && this.time - s.met > 2.5) { s.facing = false; s.actor.face(s.stop.look); this.show(s, s.stop.act); }
    if ((s.wait -= dt) > 0 || d > NEAR + 6) return false;
    if (!may || s.facing || this.list.some((o) => o.goal)) { s.wait = 2 + this.rnd() * 3; return false; }
    if (!this.setOff(s, kept())) { this.rest(s); if (!walkOf(s.f.p, this.level!)) s.wait = 10 + this.rnd() * 10; }
    return true;
  }
  private clearSight(a: XZ, b: XZ, y: number) {
    const d = dist(a, b);
    return d < 0.5 || !this.ctx.physics.raycast({ x: a[0], y: y + 1.5, z: a[1] }, { x: (b[0] - a[0]) / d, y: 0, z: (b[1] - a[1]) / d }, d, GROUP.static);
  }

  private homeStop(f: Figure): Stop {
    const a = f.opts?.anim ?? 'idle';
    return { at: f.p.at, look: beside(f.p.at, f.p.yaw, 3), act: a === 'talk' ? 'idle' : a };
  }
  private rest(s: Stroller, ok = false) {
    s.goal = null; s.facing = false; s.wait = ok ? 20 + this.rnd() * 20 : 8 + this.rnd() * 6;
    const at = this.pos(s);
    if (!ok && dist(at, s.stop.at) > 0.8) s.stop = { at, look: beside(at, this.openWay(at, s.actor.yaw || 0, s.y), 3), act: 'phone' };
    s.actor.face(s.stop.look);
    this.show(s, s.stop.act);
    stay(walkOf(s.f.p, this.level!), s, ok, this.rnd);
  }
  private openWay(at: XZ, yaw: number, y: number) {
    for (const t of [0, 1.57, -1.57, 3.14]) {
      const [x, z] = beside([0, 0], yaw + t, 1);
      if (!this.ctx.physics.raycast({ x: at[0], y: y + 1.5, z: at[1] }, { x, y: 0, z }, 2.5, WALLS)) return yaw + t;
    }
    return yaw;
  }

  private stops(s: Stroller, from: XZ): Stop[] {
    const out: Stop[] = [], r = this.rnd, home = s.f.p.at, near = (q: XZ) => dist(q, home) < LEASH + 3 && dist(q, from) > 3 && dist(q, from) < 13;
    const rest = () => RESTS[Math.floor(r() * RESTS.length) % RESTS.length];
    for (const o of this.crowd.all) {
      if (o === s.f || o.now || Math.abs(o.p.y - s.y) > 0.3 || isSeated(o.p.anim) || !near(o.p.at)) continue;
      if (!o.off) { if (FREE.has(o.p.anim)) out.push({ at: o.p.at, look: beside(o.p.at, o.p.yaw, 3), act: o.p.anim === 'phone' ? 'phone' : rest() }); continue; }
      if (o.p.outfit === 'staff' || !FREE.has(o.p.anim) || this.crowd.all.some((m) => m !== o && m.off && !isSeated(m.p.anim) && dist(m.p.at, o.p.at) < 2.2)) continue;
      out.push({ at: beside(o.p.at, o.p.yaw, 1.2), look: o.p.at, act: 'talk' });
    }
    for (const t of this.things) if (Math.abs(t.y - s.y) < 1.8 && near(t.at)) out.push({ at: beside(t.at, yawTo(t.at, from), Math.min(t.r, 1.5) + 0.8), look: t.at, act: 'idle' });
    for (const q of this.doors) if (near(q)) {
      const at = beside(q, yawTo(q, from), 2.2);
      out.push({ at, look: beside(at, this.openWay(at, yawTo(from, at), s.y), 3), act: rest() });
    }
    return out.map((q) => ({ q, k: r() + (q.act === 'talk' ? -0.5 : 0) })).sort((a, b) => a.k - b.k).map((o) => o.q);
  }

  private ground() {
    return { me: this.me, rnd: this.rnd, all: this.crowd.all, walkers: this.list, doors: this.doors, passable: this.passable.bind(this), stands: this.stands.bind(this), openWay: this.openWay.bind(this), home: this.homeStop.bind(this) };
  }

  private setOff(s: Stroller, kept: XZ[]) {
    const from = this.pos(s), me = this.me, home = s.f.p.at, r = this.rnd;
    const others: XZ[] = [];
    for (const f of this.crowd.all) if (f.off && !f.now && Math.abs(f.p.y - s.y) < 1.5 && dist(f.p.at, from) < 13) others.push(f.p.at);
    for (const o of this.list) if (o !== s) { others.push(this.pos(o)); if (o.goal) others.push(o.goal); }
    const keep = [...this.doors, ...kept].filter((q) => dist(q, from) < 14);
    const ok = (to: XZ) => {
      const d = dist(from, to);
      if (d < 3 || d > 11 || dist(to, home) > LEASH || dist(to, me) < 2 || segGap(me, from, to) < Math.min(1.1, dist(me, from) - 0.05)) return false;
      if (others.some((q) => segGap(q, from, to) < Math.min(0.7, dist(q, from) - 0.05) || dist(q, to) < 1.1)) return false;
      if (keep.some((q) => dist(q, to) < 1.8)) return false;
      return this.fits(s.f.room!, to, s.y) && this.passable(from, to, s.y) && this.stands(to, s.y);
    };
    const w = walkOf(s.f.p, this.level!);
    let go: Stop | null = w ? nextStop(w, s, this.ground(), kept) : dist(from, home) > 3 && ok(home) ? this.homeStop(s.f) : null;
    if (w && !go) return false;
    if (!go) {
      let tries = 0;
      for (const q of this.stops(s, from)) {
        if (dist(from, q.at) < 3 || dist(from, q.at) > 11) continue;
        if (ok(q.at)) { go = q; break; }
        if (++tries > 10) break;
      }
    }
    const a0 = r() * 6.28;
    for (let i = 0; i < 10 && !go; i++) {
      const yaw = a0 + i * 2.4, q = beside(from, yaw, 6 + r() * 4);
      if (ok(q)) go = { at: q, look: beside(q, this.openWay(q, yaw, s.y), 3), act: 'phone' };
    }
    if (!go) return false;
    const id = ++s.trip, to = go.at;
    s.stop = go; s.goal = to; s.anim = 'walk'; s.facing = false; s.span = s.late = dist(from, to) / s.pace + 4;
    void s.actor.walkTo(to, { speed: s.pace, within: 0.35 }).then((done) => { if (s.trip === id) this.rest(s, done); });
    return true;
  }

  dwellers(): Dweller[] {
    return this.list.map((s) => { const [x, z] = this.pos(s); return { id: s.f.seed, role: 'roam', room: s.f.room!.room.id, kind: this.kind(s.f.room), x, z, moving: !!s.goal, anim: s.anim, outfit: s.f.opts?.appearance?.outfit ?? '' }; });
  }
}
