import './travelui.css';
import type { XZ } from '../../../core/data.ts';
import { inPolygon } from '../../../core/geo.ts';
import { portalsFor, type Crossing } from '../../../core/portals.ts';
import { streamFor } from '../../../core/stream.ts';
import type { Ctx } from '../../../core/types.ts';
import type {} from '../../activities/api.ts';
import type {} from '../../homes/api.ts';
import type {} from '../../interiors/api.ts';
import type {} from '../../police/api.ts';
import type { App } from '../app.ts';
import { h, ICONS, kindStyle } from '../dom.ts';
import { activityEmblem } from '../nhome/emblems.ts';
import { gist, titleTips, type Tip } from '../flavor.ts';
import type { Spot } from '../places.ts';
import { dist, edgeDist, isMinorName, isXZ, plainName, shortAddress } from '../util.ts';
import { indoorAt, measures, settleAt } from './measured.ts';
import { Meter } from './meter.ts';
import { Motion, type Moves } from './motion.ts';
import { TripScreen, type Scene } from './screen.ts';
import { Skip } from './skip.ts';
import { arc, cruise, dash, DOOR_PATIENCE, FAR, Gauge, GIVE_UP, holdFor, isBrisk, lengths, NEAR, overdue, PATIENCE, PAUSE, sensible, WORDS, type Pt, type Trip, type TripCover, type Words } from './trip.ts';

type Fade = (to: number, sec?: number) => Promise<void>;
interface Badge { el: HTMLElement; g: Moves; meter: Meter; since: number;   load?: { gauge: Gauge; read: () => number | null; poll: number } }
type Described = Trip & { spot?: Spot;   guessed?: boolean };
interface Held {
  trip: Described; from: XZ; fromName: string;
  linger: boolean;
  brisk: boolean; later: XZ | null; due: number; shown: number;
  skipped: boolean;
  cancelled: boolean;
  since: number; changed: number;
  started: number;
  gauge: Gauge; screen: TripScreen | null; badge: Badge | null;
  release: (() => void) | null; until: number;
  lifting: boolean;
  lifted: Promise<void>; lifts: () => void;
}

const painted = () => new Promise<void>((r) => { const t = setTimeout(r, 60); requestAnimationFrame(() => setTimeout(() => { clearTimeout(t); r(); }, 0)); });

const missionIcon = (k = '') => { if (Object.hasOwn(ICONS, k)) return k; const i = activityEmblem(k) ?? kindStyle(k).icon; return i === 'dot' || i === 'home' ? 'star' : i; };

const spotEnd = (app: App, s: Spot): XZ => { try { const a = app.places.arrival(s, false).at; return isXZ(a) ? a : s.at; } catch { return s.at; } };

const safely = <T>(f: () => T, or: T): T => { try { return f(); } catch (e) { console.warn('[hud] travel screen', e); return or; } };

export function covers(app: App, host: HTMLElement, where: () => string): Covers | null {
  const { capture, params } = app.ctx.config;
  return capture && !params.has('travelui') ? null : new Covers(app, host, where);
}

export class Covers {
  private app: App;
  private ctx: Ctx;
  private host: HTMLElement;
  private where: () => string;
  private m: Motion;
  private waits: boolean;
  private ready = false;
  private next: Held | null = null;
  private now: Held | null = null;
  private raw: Fade = async () => {};
  private door: Badge | null = null;
  private crossing = false;
  private loose: Badge | null = null;
  private poll = 0;
  private full = false;
  private dodge = 0;
  private beat = 0;
  private guard: ReturnType<typeof setInterval> | 0 = 0;
  private seq = 0;
  private floating: Badge[] = [];
  private tips?: Tip[];
  private seen = { bust: -99 };
  private skip: Skip;

  constructor(app: App, host: HTMLElement, where: () => string) {
    this.app = app; this.ctx = app.ctx; this.host = host; this.where = where;
    const { capture, params } = this.ctx.config, ev = this.ctx.events;
    this.m = new Motion(capture);
    this.waits = !params.has('perf');
    this.skip = new Skip(this.ctx.input);
    ev.on('game:ready', () => { this.ready = true; this.watch(); });
    ev.on('activity:end', ({ success }) => { const c = this.now; if (!success && c?.trip.kind === 'mission' && !c.trip.guessed) { c.cancelled = true; this.skip.disarm(); c.release?.(); } });
    ev.on('police:busted', () => { this.seen.bust = this.ctx.time; });
    ev.on('police:released', () => { this.seen.bust = -99; });
    ev.on('portal:start', (c) => { this.crossing = true; safely(() => this.enter(c), undefined); });
    ev.on('portal:swap', () => { this.crossing = false; this.leave(); });
    ev.on('portal:end', () => this.leave());
  }


  trip(t: Described): TripCover | null {
    if (!this.ready || !t) return null;
    return safely<TripCover | null>(() => {
      const held = (this.next = this.make(t, !isBrisk(t) && t.kind !== 'rest'));
      setTimeout(() => { if (this.next === held) { this.next = null; held.lifts(); } }, 250);
      return { progress: (f) => { held.gauge.set(f); held.changed = this.m.now(); }, cancel: () => { held.cancelled = true; if (this.now === held) this.skip.disarm(); held.release?.(); }, lifting: held.lifted };
    }, null);
  }

  travel(s: Spot, arrives?: number) {
    return this.trip({ kind: s.home ? 'home' : 'travel', arrives, title: s.name, to: spotEnd(this.app, s), detail: s.detail, icon: s.icon, color: s.home ? s.color : undefined, spot: s });
  }

  wrap(raw: Fade): Fade {
    this.raw = raw;
    return (to, sec = 0.4) => {
      const v = Number(to) || 0, len = Math.max(0, Number(sec) || 0), id = ++this.seq;
      const prev = this.now;
      prev?.release?.();
      if (v >= 0.9) {
        safely(() => this.close(len), undefined);
        const p = raw(to, sec);
        return this.now && !this.now.brisk && len > 0 && this.waits && !this.m.stepped ? p.then(() => (this.seq === id ? painted() : undefined)) : p;
      }
      this.next = null;
      if (!prev) return raw(to, sec);
      const wait = safely(() => this.open(prev, len), 0);
      if (wait <= 0) { prev.lifts(); return raw(to, sec); }
      return new Promise<void>((res) => {
        let gone = false;
        const go = () => {
          if (gone) return;
          gone = true; clearTimeout(backstop);
          prev.release = null; prev.lifting = true;
          this.skip.disarm();
          prev.lifts();
          if (this.seq === id) void raw(to, sec).then(res); else res();
        };
        const backstop = this.m.stepped ? 0 : setTimeout(go, wait * 1000);
        prev.release = go; prev.until = this.m.now() + wait;
      });
    };
  }

  tick(dt: number) {
    this.m.step(dt);
    if (this.floating.length) {
      if (this.door && portalsFor(this.ctx).state.phase === 'through') this.leave();
      else if (this.m.now() - this.floating[0].since > GIVE_UP) { this.leave(); if (this.loose) { this.drop(this.loose); this.loose = null; } }
      else {
        if ((this.dodge = (this.dodge + 1) % 10) === 0) for (const b of this.floating) this.place(b);
        for (const b of this.floating) if (b.load) {
          const L = b.load;
          if (this.m.now() >= L.poll) { L.poll = this.m.now() + 0.05; const f = L.read(); if (f !== null) L.gauge.set(f); }
          b.meter.update(L.gauge, dt);
        }
      }
    }
    const c = this.now;
    if (!c) return;
    try {
      if (c.gauge.exact && !c.lifting && !c.release) this.sample(c);
      if ((this.poll -= dt) <= 0) { this.poll = 0.2; if (!c.lifting && !c.gauge.exact) this.sample(c); if (this.m.stepped) this.watchdog(); }
      const full = !!c.screen && !c.lifting && !this.host.hidden && Number(this.host.style.opacity) >= 0.99;
      if (full !== this.full) { this.full = full; this.ctx.ui.classList.toggle('gct-covering', full); }
      if (c.release) { if (this.m.now() >= c.until) c.release(); }
      else if (!c.lifting) {
        if (c.later && this.m.now() >= c.due) { const to = c.later; c.later = null; this.show(c, to, 0, true); }
        (c.screen?.meter ?? c.badge?.meter)?.update(c.gauge, dt);
        c.screen?.paint(4);
      }
      if (c.lifting && this.host.hidden) this.clear();
    } catch (e) { console.warn('[hud] travel screen', e); this.clear(); }
  }


  private make(trip: Described, linger: boolean): Held {
    const from = isXZ(trip.from) ? trip.from : this.app.me();
    let lifts = () => {};
    const lifted = new Promise<void>((ok) => { lifts = ok; });
    return { lifted, lifts, trip, from, fromName: trip.fromName ?? (String(this.where() || '').split(' · ')[0] || ''), linger: linger && this.waits, brisk: isBrisk(trip), later: null, due: 0, shown: 0, skipped: false, cancelled: false, since: 0, changed: 0, release: null, until: 0, started: 0, gauge: new Gauge(), screen: null, badge: null, lifting: false };
  }

  private close(len: number) {
    if (!this.ready) return;
    const asked = this.next;
    this.next = null;
    if (this.now && !this.now.lifting && !asked) return;
    this.clear();
    const c = (this.now = asked ?? this.make(this.guess(), false));
    c.since = c.changed = this.beat = this.m.now();
    c.gauge.exact = measures(streamFor(this.ctx), this.ctx.chunks);
    this.poll = 0;
    if (c.trip.kind !== 'rest') {
      c.due = c.since + len + PATIENCE;
      if (isXZ(c.trip.to) && dist(c.from, c.trip.to) > NEAR) {
        if (c.brisk) c.later = c.trip.to;
        else {
          this.show(c, c.trip.to, len);
          if (c.linger && !c.cancelled) this.skip.arm(() => this.skipHold(c));
        }
      }
      if (!c.screen && !c.later) {
        c.badge = this.badge(labelFor(c.trip), len + PATIENCE);
        this.host.append(c.badge.el);
      }
    }
    if (!this.m.stepped) this.guard ||= setInterval(() => this.watchdog(), 1000);
  }

  private skipHold(c: Held) {
    c.skipped = true;
    c.release?.();
  }

  private open(c: Held, len: number) {
    const now = this.m.now();
    c.lifting = true;
    c.later = null;
    if (c.cancelled || len <= 0) this.skip.disarm();
    if (c.brisk && c.screen && now - c.shown < 0.15) { c.screen.dispose(); c.screen = null; }
    if (!c.screen) { if (c.badge && now < c.badge.since) { this.drop(c.badge); c.badge = null; } return 0; }
    if (c.cancelled || len <= 0) return 0;
    if (!c.linger || c.skipped) { this.skip.disarm(); c.screen.arrive(Math.min(0.3, len)); return 0; }
    const { hold, move } = holdFor(now - c.since, c.screen.progress);
    c.screen.arrive(move);
    c.lifting = false;
    if (c.trip.kind === 'travel') safely(() => { this.ctx.services.audio?.play('objective', { volume: 0.3 }); if (this.ctx.input.usingPad) this.ctx.input.rumble(0.15, 80); }, undefined);
    return hold;
  }

  private clear() {
    const c = this.now;
    if (!c) return;
    this.now = null;
    this.skip.disarm();
    c.release?.(); c.lifts();
    c.screen?.dispose();
    this.full = false; this.ctx.ui.classList.remove('gct-covering');
    if (c.badge) { c.badge.g.stop(); c.badge.el.remove(); }
    if (this.guard) { clearInterval(this.guard); this.guard = 0; }
  }

  private watchdog() {
    const c = this.now;
    if (!c || c.lifting) return;
    const t = this.m.now();
    if (!this.m.stepped && (t - this.beat > 10 || document.hidden)) { c.since += t - this.beat; c.changed += t - this.beat; }
    this.beat = t;
    if (!overdue(t - c.since, t - c.changed)) return;
    console.warn('[hud] lifting a cover that was never lifted');
    this.seq++; this.skip.disarm(); c.later = null; c.release?.(); c.lifting = true;
    void this.raw(0, 0.4);
  }


  private guess(): Described {
    const S = this.ctx.services, t = this.ctx.time, s = this.seen;
    if (S.player?.dead) return { kind: 'recover', icon: 'cross', color: '#ef7d7d' };
    if (t - s.bust < 8 && (S.police?.level ?? 0) === 0) return { kind: 'arrest', icon: 'shield', color: '#6f9bff'};
    const a = S.activities?.active;
    if (a && a.kind !== 'intro') return { kind: 'mission', title: S.activities.objective?.title || a.name, color: a.color, icon: a.kind, guessed: true };
    return { kind: 'travel', kicker: 'Travelling', guessed: true };
  }

  private nameAt([x, z]: XZ) {
    const { geo, services } = this.ctx;
    let best = 30, name = '';
    for (const b of geo.buildingsNear(x, z, 30)) {
      if (!b.name || !b.polygon?.[0] || isMinorName(b.name)) continue;
      const d = inPolygon(b.polygon, x, z) ? 0 : edgeDist(b.polygon[0], x, z);
      if (d < best) { best = d; name = plainName(b.name); }
    }
    const street = services.world?.streetName?.(x, z) ?? '';
    if (!name) { let r = 400; for (const l of this.app.places.labels) if (l.region) { const d = dist(l.at, [x, z]); if (d < r) { r = d; name = l.name; } } }
    return { name: name || street, street };
  }

  private route(a: XZ, b: XZ): { route: Pt[]; direct: boolean } {
    const known = [this.app.nav, this.app.goal].find((r) => r.target && !r.direct && dist(r.target, b) < 40)?.line();
    if (known && known.length > 2 && dist(known[0], a) < 30 && sensible(known, a, b)) return { route: [...known as Pt[]], direct: false };
    const W = this.ctx.services.world, end = (p: XZ): XZ => {
      const B = this.ctx.geo.buildingAt(p[0], p[1]), es = B?.entrances?.filter((e) => isXZ(e?.at)) ?? [];
      return (es.find((e) => e.main) ?? es[0])?.at ?? p;
    };
    let r: XZ[] = [];
    try { r = (W?.route(end(a), end(b), dist(a, b) > 700 ? 'drive' : 'walk') ?? []).filter(isXZ); if (!sensible(r, a, b) && dist(a, b) > 700) r = (W?.route(end(a), end(b), 'walk') ?? []).filter(isXZ); } catch { r = []; }
    return sensible(r, a, b) ? { route: [a, ...r, b] as Pt[], direct: false } : { route: arc(a, b), direct: true };
  }

  private noteFor(t: Described, to: XZ, name: string): Scene['note'] {
    if (t.kind === 'home') return undefined;
    const P = this.app.places;
    if (t.spot) {
      const a = P.about(t.spot), l = a?.lore[0];
      if (l?.text) return { kicker: 'Local knowledge', title: l.title !== t.title ? l.title : '', text: gist(l.text, 190) };
    }
    const note = t.spot && P.about(t.spot)?.note;
    let best = 260, fact: { name: string; text: string } | undefined, own = false;
    for (const p of this.ctx.data.places ?? []) if (p.fact && isXZ(p.at)) {
      const mine = (!!t.spot?.building && p.buildingId === t.spot.building.id) || name.includes(p.name), d = mine ? -1 : dist(p.at, to);
      if (d < best) { best = d; own = mine; fact = { name: p.name, text: gist(p.fact, 200) }; }
    }
    if (!fact && note) return { kicker: 'About this place', title: '', text: gist(note, 200) };
    if (fact) return { kicker: own ? 'Local knowledge' : 'Nearby', title: own ? '' : fact.name, text: fact.text };
    this.tips ??= titleTips(this.ctx.data.flavor);
    const tip = this.tips[Math.floor(Math.random() * this.tips.length)];
    return tip && { kicker: tip.kind, title: tip.name, text: tip.text };
  }

  private show(c: Held, to: XZ, lead: number, late = false) {
    const t = c.trip, spot = t.spot;
    const given = (t.path ?? []).filter(isXZ) as Pt[];
    const { route, direct } = given.length > 1 ? { route: given, direct: false } : this.route(c.from, to);
    const cum = lengths(route), here = this.nameAt(to);
    const apart = t.kind === 'mission';
    const fromName = c.fromName || this.nameAt(c.from).name;
    const title = t.title || here.name || 'On the move';
    const lively = t.kind === 'travel' || t.kind === 'bus' || t.kind === 'wait';
    const env = this.ctx.services.env;
    let detail = t.detail ?? (!apart && t.kind !== 'bus' && here.street !== title ? here.street : undefined);
    if (t.icon === 'home' && !spot) { const a = shortAddress(t.detail); const bare = (q: string) => q.toLowerCase().replace(/[^a-z0-9]/g, ''); detail = bare(a) !== bare(shortAddress(title)) ? a : undefined; }
    const scene: Scene = {
      ...t, title, from: c.from, to, route, direct, metres: direct ? dist(c.from, to) : cum[cum.length - 1],
      fromName: t.kind === 'wait' ? t.fromName : fromName,
      place: t.place ?? (apart ? here.name : undefined),
      detail,
      arrives: t.arrives ?? (t.kind === 'travel' || t.kind === 'home' ? env?.time : undefined), still: t.arrives === undefined,
      note: t.note ? { ...t.note, text: gist(t.note.text, 190) } : lively ? this.noteFor(t, to, title) : undefined,
      icon: t.kind === 'mission' ? missionIcon(t.icon) : t.icon,
      skippable: c.linger,
      outline: spot?.cat === 'building' || spot?.cat === 'landmark' ? spot.building?.polygon : undefined,
    };
    const pace = c.linger ? cruise(Math.min(lead, 0.2), 1.7) : dash(late ? 0.3 : 0.1, 1.1);
    try { c.screen = new TripScreen(this.app, this.m, scene, pace, this.host, !late ? 0 : c.brisk ? 0.01 : 0.25); c.shown = this.m.now(); }
    catch (e) { this.host.querySelector('.gct')?.remove(); this.host.hidden = !(Number(this.host.style.opacity) > 0.001); throw e; }
    if (c.badge) { c.badge.g.stop(); c.badge.el.remove(); c.badge = null; }
  }


  private watch() {
    const chunks = this.ctx.chunks, inner = chunks.settle.bind(chunks);
    chunks.settle = (x = chunks.focus.x, z = chunks.focus.z, onProgress) => this.settle(inner, x, z, onProgress);
  }

  private async settle(inner: Ctx['chunks']['settle'], x: number, z: number, onProgress: Ctx['chunks']['onProgress']) {
    const c = this.now, chunks = this.ctx.chunks;
    if (onProgress || chunks.onProgress) return inner(x, z, onProgress);
    if (!c || c.lifting || c.release) {
      if (c || this.crossing || dist([x, z], [chunks.focus.x, chunks.focus.z]) < FAR) return inner(x, z);
      const b = (this.loose ??= this.float(this.badge(PAUSE[0], PATIENCE)));
      const st = streamFor(this.ctx);
      if (!b.load && measures(st, chunks)) b.load = { gauge: new Gauge(), read: () => settleAt(st, chunks), poll: 0 };
      try { return await inner(x, z); } finally { if (this.loose === b) { this.drop(b); this.loose = null; } }
    }
    c.gauge.begin();
    c.changed = this.m.now();
    if (!c.screen && c.trip.kind !== 'rest' && !c.trip.to && dist(c.from, [x, z]) > (c.trip.guessed ? FAR : NEAR)) {
      if (c.brisk) { c.later ??= [x, z]; if (c.badge && this.m.now() < c.badge.since) { this.drop(c.badge); c.badge = null; } }
      else safely(() => this.show(c, [x, z], 0, true), undefined);
      if (this.waits && !c.brisk && !this.m.stepped) await painted();
    }
    const report = (f: number) => { c.gauge.settled(f); c.changed = this.m.now(); };
    chunks.onProgress = report;
    c.started++;
    try { await inner(x, z); }
    catch (e) { c.cancelled = true; throw e; }
    finally { c.started--; if (chunks.onProgress === report) chunks.onProgress = undefined; c.gauge.end(); }
  }

  private sample(c: Held) {
    const st = streamFor(this.ctx), g = c.gauge;
    const inside = indoorAt(portalsFor(this.ctx));
    if (inside !== null) g.exact = true;
    if (g.exact) {
      const was = g.value;
      g.follow(inside, c.started ? settleAt(st, this.ctx.chunks) : null);
      if (g.value > was + 0.001) c.changed = this.m.now();
      return;
    }
    if (!st) return;
    const was = c.gauge.value;
    c.gauge.pending(st.memory.pending);
    if (c.gauge.value > was + 0.001) c.changed = this.m.now();
  }


  private badge(label: string | Words, delay: number): Badge {
    const g = this.m.group(), meter = new Meter(this.m, g, label), el = h('div', 'gct-badge bare', meter.el);
    el.setAttribute('role', 'status');
    g.reveal(el, delay);
    return { el, g, meter, since: this.m.now() + delay };
  }
  private float(b: Badge) { this.host.before(b.el); this.floating.push(b); this.place(b); return b; }
  private place(b: Badge) {
    const stack = this.host.parentElement?.querySelector<HTMLElement>('.gc-hud:not([hidden]) .gc-br');
    b.meter.el.style.marginBottom = stack?.offsetHeight ? `${stack.offsetHeight + 10}px` : '';
  }
  private drop(b: Badge) {
    if (this.floating.includes(b)) this.floating = this.floating.filter((q) => q !== b);
    const age = this.m.now() - b.since;
    b.g.stop();
    if (age <= 0.05 || this.m.stepped) { b.el.remove(); return; }
    b.el.animate([{ opacity: Math.min(1, age / 0.3) }, { opacity: 0 }], { duration: 200, fill: 'forwards' }).onfinish = () => b.el.remove();
    setTimeout(() => b.el.remove(), 400);
  }

  private enter(c: Crossing) {
    this.leave();
    if (!this.ready || this.now) return;
    const name = this.ctx.geo.buildings.get(c.buildingId)?.name;
    const label = c.way === 'leave' ? 'Heading outside' : c.door?.climb ? (c.door.climb === 'up' ? 'Going up' : 'Going down') : c.way === 'enter' && name && !isMinorName(name) ? `Entering ${plainName(name)}` : c.way === 'enter' ? 'Going inside' : 'One moment';
    this.door = this.float(this.badge(label, DOOR_PATIENCE));
    this.door.load = { gauge: new Gauge(), read: () => indoorAt(portalsFor(this.ctx)), poll: 0 };
  }
  private leave() { if (this.door) { const b = this.door; this.door = null; this.drop(b); } }
}

const labelFor = (t: Described) => (t.guessed ? PAUSE : WORDS[t.kind]);
