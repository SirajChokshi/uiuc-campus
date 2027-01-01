import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { CueName } from '../../feedback/api.ts';
import type { ChaseGauge, Crime, Tactic } from '../api.ts';
import type { DriveGoal } from '../driver.ts';
import { clamp } from '../nav.ts';
import { credit as creditMove } from '../nhome/gauge.ts';
import { again, due, follow, meant, outranks, room, sayClear, unsay, urgent, type Lesson } from '../people-readout/readout.ts';
import type { Jink } from '../tactics/footwork.ts';
import type { Cruiser, Host, Officer } from '../tactics/host.ts';
import { SHAKE } from '../tactics/pressure.ts';
import { sayAs } from '../people-cops/speakers.ts';
import { callsign } from '../tactics/radio.ts';
import type { Tactics } from '../tactics/tactics.ts';
import { RESPONSE } from '../wanted.ts';
import { isCar, type Belief, type Chase, type ChaseMark, type Concealment, type Force, type Layer, type MakeLayer, type PursuitView, type SearchZone, type Threat, type Unit } from './api.ts';
import { onMission } from '../people-soak/mission.ts';
import { refused } from '../peaceful-cops/seal.ts';

interface Inner {
  holding: boolean; shaken: boolean; blind: number; dark: number; rate: number; tackler: Officer | null; scrambleOn: boolean; nextFront: number;
  decoy: { at: XZ; dir: XZ } | null; cling: { left: number };
  spokeAt?: number; taught?: { has?(k: string): boolean };
  toast(t: string, s?: number): void; teach(k: string, t: string, s?: number): boolean; speak(who: string, t: string): void;
  cue(n: CueName, k: number): void; dropTrail(): void; shakeOff(lead: number, arrange?: boolean): void; jink(m: Jink | null): void;
}

export const AIR = { radio: 2, radioWait: 3, lesson: 3.5, lessonWait: 12, lessons: 3, repeat: 6 };

const hubs = new WeakMap<object, Hub>();
export const hubOf = (tac: object) => hubs.get(tac);

export function attachPursuit(tac: Tactics, ctx: Ctx, host: Host, makers: readonly MakeLayer[]) {
  if (makers.length) hubs.set(tac, new Hub(tac, ctx, host as Force, makers));
}

export class Hub implements Chase {
  readonly ctx: Ctx; readonly h: Force; readonly tac: Tactics;
  readonly belief: Belief = { seenAt: [0, 0], seenVel: [0, 0], seenTime: -99, dark: 0, leads: [] };
  readonly cover: Concealment = { hidden: 0, why: '', suspicion: 0, wanted: '', roofed: false };
  zone: SearchZone | null = null;
  readonly marks: ChaseMark[] = [];
  private I: Inner;
  private layers: Layer[] = [];
  private claims = new Map<Unit, { by: string; rank: number }>();
  private circle: SearchZone = { at: [0, 0], radius: 0, outline: [], swept: [] };
  private was = false;
  private on = false;
  private line = '';
  private aside = '';
  private aired = -99;
  private waiting: { who: string; text: string; at: number; search: boolean; by?: object | null } | null = null;
  private shownAt = -99;
  private lastToast = '';
  private tapped: object | null = null;
  private lessons: Lesson[] = [];
  private threat: Threat | string | null = null;
  private spotted: Unit | true | null = null;

  constructor(tac: Tactics, ctx: Ctx, h: Force, makers: readonly MakeLayer[]) {
    this.tac = tac; this.ctx = ctx; this.h = h; this.I = tac as unknown as Inner;
    for (const m of makers) { const l = refused('pursuit layer') ? null : m(this); if (l) this.layers.push(l); }
    const L = this.layers, self = this, w = h.wanted;
    const view: PursuitView = {
      belief: this.belief, marks: this.marks, cover: this.cover,
      get zone() { return w.searching && w.level ? self.area() : null; },
      get hint() { return self.line; },
      get cooldown() { return w.searching ? w.escape : 0; },
      get rate() { return self.I.rate; },
    };
    tac.status.pursuit = view;
    const stock = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(h), 'searchArea')?.get;
    if (stock) Object.defineProperty(h, 'searchArea', { configurable: true, get: () => { const s = stock.call(h); return s && this.zoned ? { at: this.zone!.at, radius: this.zone!.radius } : s; } });

    const reset = tac.reset.bind(tac), track = tac.track.bind(tac), trace = tac.trace.bind(tac);
    const sight = tac.sight.bind(tac), limit = tac.limit.bind(tac), air = tac.airSight.bind(tac), cool = tac.escapeRate.bind(tac);
    const steer = tac.steer.bind(tac), aim = tac.aim.bind(tac), tune = tac.tune.bind(tac), foot = tac.aimFoot.bind(tac), spot = tac.searchSpot.bind(tac);
    const grip = tac.grip.bind(tac), braced = tac.braced.bind(tac), clear = tac.veil.clear.bind(tac.veil);
    follow(this, () => this.on);
    tac.reset = () => { reset(); this.reset(); };
    tac.track = (dt) => { track(dt); this.track(dt); };
    tac.trace = (dt, tracking) => {
      if (this.on && tracking && !h.seen) {
        for (const l of L) {
          const g = l.guess?.(dt);
          if (!g) continue;
          this.I.dark += dt; h.known = g.at; h.knownVel = g.vel;
          return false;
        }
      }
      return trace(dt, tracking);
    };
    tac.sight = (r) => { r = sight(r); if (this.on && r > 0) for (const l of L) if (l.sight) r = l.sight(r); return r; };
    tac.limit = (had) => { let c = limit(had); if (this.on) for (const l of L) if (l.limit) c = l.limit(c, had); return c; };
    tac.airSight = () => air() && !(this.on && (this.cover.roofed || L.some((l) => l.airSight && !l.airSight())));
    tac.veil.clear = (x, y, z, r) => clear(x, y, z, r) && !(this.on && L.some((l) => l.clear && !l.clear(x, y, z, r)));
    tac.escapeRate = (r) => {
      r = cool(r);
      if (!this.on || r <= 0 || !w.searching || tac.quit.on) return r;
      for (const l of L) if (l.cool) r = l.cool(r);
      return (this.I.rate = r);
    };
    tac.steer = (c, dt) => (this.on && !tac.overruns.any && this.drives(c, dt)) || steer(c, dt);
    tac.aim = (c) => (this.on ? this.first(c, (l) => l.aim?.(c)) : null) ?? aim(c);
    tac.tune = (c, g: DriveGoal) => { tune(c, g); if (this.on) for (const l of L) l.tune?.(c, g); };
    tac.aimFoot = (c) => (this.on && !this.busy(c) ? this.first(c, (l) => l.aimFoot?.(c)) : null) ?? foot(c);
    tac.searchSpot = (c, x, z, r) => (this.on && !w.gaveUp ? this.first(c, (l) => l.searchSpot?.(c, x, z, r)) : null) ?? spot(c, x, z, r);
    tac.grip = (f) => { f = grip(f); if (this.on) for (const l of L) if (l.grip) f = l.grip(f); return f; };
    tac.braced = (c) => braced(c) || (this.on && L.some((l) => l.braced?.(c)));
  }

  get status() { return this.tac.status; }
  get level() { return this.h.wanted.level; }
  get opts() { return this.tac.opts; }
  get car() { const p = this.ctx.services.player, v = p.mode === 'drive' ? p.vehicle : null; return v && v.size.x >= 1.2 ? v : null; }
  get speed() { const v = this.ctx.services.player.velocity; return Math.hypot(v.x, v.z); }
  get scripted() { return this.I.holding || onMission(this.ctx.services.activities); }
  get idle() { const w = this.h.wanted; return w.gaveUp || w.spent || this.tac.quit.on || !!this.h.bust; }
  get shaken() { return this.I.shaken; }
  allows(t: Tactic) { return !this.tac.opts.without?.includes(t); }
  layer<T extends Layer>(name: string) { return this.layers.find((l) => l.name === name) as T | undefined; }

  area(): SearchZone {
    if (this.zone && this.on) return this.zone;
    this.circle.at = this.h.known; this.circle.radius = RESPONSE[this.level].radius;
    return this.circle;
  }
  get zoned() { return this.on && !!this.zone; }
  private beyond() { const p = this.ctx.services.player.position; return this.zoned && this.h.wanted.searching ? this.outside(p.x, p.z) : null; }
  outside(x: number, z: number) {
    const { at, radius, outline: o } = this.area();
    if (!o || o.length < 6 || !o.every(Number.isFinite)) return Math.hypot(x - at[0], z - at[1]) > radius;
    let inside = false;
    for (let i = 0, j = o.length - 2; i + 1 < o.length; j = i, i += 2) {
      if ((o[i + 1] > z) !== (o[j + 1] > z) && x < o[j] + ((z - o[j + 1]) / (o[i + 1] - o[j + 1])) * (o[i] - o[j])) inside = !inside;
    }
    return !inside;
  }
  sees() {
    const s = this.spotted; this.spotted = null;
    if (!s || !this.on) return false;
    if (s !== true) s.sees = true;
    return true;
  }
  hush(crime: Crime, x: number, z: number) { return this.on && this.layers.some((l) => l.hush?.(crime, x, z)); }
  shown(cap: number) {
    if (this.on && cap <= 0) for (const l of this.layers) { const r = l.mapReach?.(); if (r) return r; }
    return cap;
  }
  cuts(x: number, y: number, z: number) { return this.on && this.layers.some((l) => l.cuts?.(x, y, z)); }
  drives(c: Cruiser, dt: number) {
    if (!this.on) return false;
    const by = this.claims.get(c)?.by;
    for (const l of this.layers) if (l.steer && (!by || by === l.name) && l.steer(c, dt)) return true;
    return false;
  }
  searchGoal(c: Cruiser) { return this.on ? this.first(c, (l) => l.searchGoal?.(c)) : null; }
  private first<T>(u: Unit, f: (l: Layer) => T | null | undefined): T | null {
    const by = this.claims.get(u)?.by;
    for (const l of this.layers) { if (by && by !== l.name) continue; const r = f(l); if (r) return r; }
    return null;
  }

  private reset() {
    for (const l of this.layers) l.reset?.();
    this.waiting = null; this.lessons.length = 0; this.lastToast = '';
    this.claims.clear(); this.zone = null; this.marks.length = 0; this.was = this.on = false; this.spotted = null;
    Object.assign(this.belief, { seenAt: [0, 0], seenVel: [0, 0], seenTime: -99, dark: 0, leads: [] });
    this.wipe();
  }
  private wipe() { const c = this.cover; c.hidden = c.suspicion = 0; c.why = c.wanted = ''; c.roofed = false; this.marks.length = 0; this.line = this.aside = ''; this.threat = null; }

  private track(dt: number) {
    const h = this.h, w = h.wanted, B = this.belief, p = this.ctx.services.player;
    this.on = w.level > 0 && !h.indoors;
    this.wipe();
    if (h.seen) { B.seenAt = [p.position.x, p.position.z]; B.seenVel = [p.velocity.x, p.velocity.z]; B.seenTime = this.ctx.time; B.dark = 0; B.leads.length = 0; }
    else B.dark += dt;
    if (w.searching !== this.was) { this.was = w.searching; for (const l of this.layers) if (this.was) l.lost?.(); else l.found?.(); }
    if (!this.on) return;
    if (this.claims.size) for (const u of this.claims.keys()) if (isCar(u) ? !h.cars.includes(u) : !h.cops.includes(u)) this.claims.delete(u);
    if (this.ctx.services.hud && this.tapped !== this.ctx.services.hud) this.tap();
    unsay(this, this.beyond());
    for (const l of this.layers) l.update?.(dt);
    this.line ||= this.aside;
    this.air();
    const s = this.status, g = s.gauge as ChaseGauge | undefined, t = this.threat;
    if (this.line) s.help = this.line;
    else sayClear(this, this.beyond());
    if (typeof t === 'string') { if (outranks(t, g)) s.warn = t; }
    else if (t) { s.warn = t.text; if (g) { g.threat = t.kind; g.side = t.side; g.fuse = t.fuse; } }
    if (g) for (const l of this.layers) l.gauge?.(g);
  }

  claim(u: Unit, by: string, rank = 0) {
    const c = this.claims.get(u);
    if (c && c.by !== by && c.rank >= rank) return false;
    this.claims.set(u, { by, rank });
    return true;
  }
  free(u: Unit, by: string) { if (this.claims.get(u)?.by === by) this.claims.delete(u); }
  holder(u: Unit) { return this.claims.get(u)?.by ?? null; }
  busy(u: Unit) {
    const t = this.tac;
    if (!isCar(u)) return u === this.I.tackler || u === t.tackle.now?.c || u.state === 'down';
    return t.bumper.unit === u || t.box.has(u) || t.pacer.unit === u || t.team.has(u) || t.cuts.cut.has(u) || t.cutoff.posts.has(u) || u.pulling || u.v.kinematic === false;
  }
  release(c: Cruiser) {
    const t = this.tac;
    if (t.pacer.unit === c) t.pacer.drop(4);
    if (t.bumper.unit === c) t.bumper.end(4);
    if (t.box.has(c)) t.box.reset();
    t.team.release(c);
    if (t.cutoff.posts.delete(c)) c.repath = 0;
  }
  quiet(s: number) {
    const t = this.tac;
    t.bumper.rest = Math.max(t.bumper.rest, s); t.box.rest = Math.max(t.box.rest, s); t.cuts.cut.rest = Math.max(t.cuts.cut.rest, s);
  }

  credit(name: string, share: number) {
    const t = this.tac, h = this.h, w = h.wanted, L = w.level, I = this.I, p = this.ctx.services.player;
    if (!L || share <= 0) return;
    if (w.searching) {
      if (I.holding || this.idle) return;
      w.escape = Math.max(w.escape, Math.min(0.95, w.escape + share));
      this.ctx.events.emit('police:evade', { name, share, at: [p.position.x, p.position.z] });
      return;
    }
    const v = this.car;
    if (v) {
      const E = t.evasion, full = SHAKE[L] * E.ease;
      if (E.off >= 0 || !Number.isFinite(full)) return;
      if (E.score + share * full >= full - 0.05 && !I.holding) {
        const sp = this.speed || 1, d: XZ = [p.velocity.x / sp, p.velocity.z / sp];
        E.score = full; E.off = 0;
        I.decoy = { at: [v.position.x, v.position.z], dir: [d[0] * 15, d[1] * 15] };
        t.overruns.start(v.position.x, v.position.z, d, p.velocity.x, p.velocity.z, L, (o) => this.release(o as unknown as Cruiser));
        I.toast('They overshot! Keep going', 2.5);
        I.cue('near_miss', 0.8);
      } else E.gain(L, share * full);
    } else if (I.scrambleOn) {
      const F = t.footwork;
      if (F.off >= 0) return;
      F.score += share * F.need(L);
      if (F.score >= F.need(L) - 1e-6) { F.off = 0; I.jink('dodge'); }
    } else if (t.quit.applies && !t.quit.on) t.quit.meter.share = Math.min(1, t.quit.meter.share + share);
    else return;
    creditMove(t, null, name);
    I.cue('trick', clamp(0.4 + share * 2, 0, 1));
    this.ctx.events.emit('police:evade', { name, share, at: [p.position.x, p.position.z] });
  }
  loosen(share: number) {
    const w = this.h.wanted;
    if (this.h.seen || w.searching) return;
    if (this.car) { this.I.cling.left = clamp(this.I.cling.left - share, 0, 1); if (this.I.cling.left <= 0) this.tac.clinging = false; }
    w.unseen = Math.max(0, w.unseen + share * w.memory);
  }
  lose(o: { blind?: number; lead?: number; at?: XZ; vel?: XZ; shaken?: boolean } = {}) {
    const h = this.h, w = h.wanted, I = this.I;
    if (!w.level || I.holding) return;
    I.dropTrail();
    for (const c of h.cops) c.sees = false;
    I.blind = Math.max(I.blind, o.blind ?? 0);
    if (o.shaken) { I.shaken = true; I.nextFront = this.ctx.time + 15; }
    w.escape = Math.max(w.escape, o.lead ?? 0);
    if (o.at) h.known = o.at;
    if (o.vel) h.knownVel = o.vel;
  }
  tip(at: XZ, vel: XZ = [0, 0]) {
    const h = this.h;
    if (!h.wanted.searching || h.seen) return;
    h.known = at; h.knownVel = vel; h.lostTrail = true;
    for (const c of h.cars) if (c.mode === 'search') { (c as Cruiser & { goal: XZ }).goal = at; c.age = 0; c.repath = 0; if (!this.claims.has(c)) c.d?.setPath?.([]); }
    for (const c of h.cops) if (c.state === 'search') { (c as Officer & { fresh: boolean }).fresh = true; c.path = null; c.timer = 0; }
    this.ctx.events.emit('police:moment', { kind: 'tip', at });
  }
  spot(u?: Unit) { if (this.on && !this.idle) this.spotted = u ?? true; }
  disguise(lead = 0.2) { if (this.level && !this.h.seen) this.I.shakeOff(lead, true); }

  help(text: string, aside = false) { if (aside) this.aside ||= text; else this.line ||= text; }
  warn(t: Threat | string) { this.threat = urgent(this.threat, t); }
  toast(text: string, s = 3) {
    if (text === this.lastToast && this.within(this.shownAt, AIR.repeat)) return;
    this.lastToast = text; this.shownAt = this.ctx.time;
    this.I.toast(text, s);
  }
  teach(key: string, text: string, s = 3.5) {
    const known = this.I.taught;
    if ((typeof known?.has === 'function' && known.has(key)) || again(this, this.lessons, key, text)) return false;
    if (!this.lessons.length && !this.within(this.shownAt, AIR.lesson)) return this.lesson(key, text, s);
    if (!room(this, this.lessons, AIR.lessons)) return false;
    this.lessons.push(meant(this, key, text, s));
    return true;
  }
  radio(text: string, u?: Unit | null, now = false) {
    const who = !u ? 'Dispatch' : isCar(u) ? callsign(u.v.id) : 'Officer';
    if (!now && this.onAir()) { this.waiting = { who, text, at: this.ctx.time, search: this.h.wanted.searching, by: u }; return; }
    this.waiting = null;
    sayAs(this.h, u, () => this.speak(who, text));
  }
  private tap() {
    const hud = (this.tapped = this.ctx.services.hud), ctx = this.ctx;
    if (typeof hud.toast === 'function') { const toast = hud.toast.bind(hud); hud.toast = (t, s) => { if (this.on) this.shownAt = ctx.time; return toast(t, s); }; }
    if (typeof hud.subtitle === 'function') { const sub = hud.subtitle.bind(hud); hud.subtitle = (w, t, s) => { if (this.on) this.aired = ctx.time; return sub(w, t, s); }; }
  }
  private within(t: number, s: number) { const d = this.ctx.time - t; return d >= 0 && d < s; }
  private onAir() { return this.within(Math.max(this.aired, this.I.spokeAt ?? -99), AIR.radio); }
  private speak(who: string, text: string) { this.aired = this.ctx.time; this.I.speak(who, text); }
  private lesson(key: string, text: string, s: number) {
    const ok = this.I.teach(key, text, s);
    if (ok) this.shownAt = this.ctx.time;
    return ok;
  }
  private air() {
    const q = this.waiting;
    if (q) {
      if (q.search !== this.h.wanted.searching || !this.within(q.at, AIR.radioWait)) this.waiting = null;
      else if (!this.onAir()) { this.waiting = null; sayAs(this.h, q.by, () => this.speak(q.who, q.text)); }
    }
    if (!this.lessons.length) return;
    const l = due(this, this.lessons, this.within(this.shownAt, AIR.lesson) ? this.ctx.time - this.shownAt : Infinity, AIR.lesson, AIR.lessonWait);
    if (l) this.lesson(l.key, l.text, l.s);
  }
  cue(name: CueName, k = 0.6) { this.I.cue(name, k); }
}
