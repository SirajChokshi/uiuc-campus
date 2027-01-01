
import type { Road, XZ } from '../../../../core/data.ts';
import { yawForward } from '../../../../core/geo.ts';
import { dist } from '../../nav.ts';
import { through } from '../../npolice/cover.ts';
import { Hiding } from '../../people-search/hide.ts';
import { type Chase, type ChaseMark, type Layer, type MakeLayer, type Unit } from '../../pursuit/api.ts';
import type { Cruiser, Officer } from '../../tactics/host.ts';
import { Errands, looking, NAME, posOf } from './check.ts';
import { Places, type Ground, type Place, type Suspect } from './places.ts';
import { coolRate, hiddenReach, PLACES, suspicionGain, TUNE, type Mode } from './rules.ts';

export { PLACES, TUNE } from './rules.ts';

export interface Stay {
  place: Place;
  mode: Mode;
  home: XZ;
  still: number;
  settled: boolean;
  was: boolean;
  inside: boolean;
  suspicion: number;
  burnt: boolean;
  asked: boolean;
  brush: number;
  passed: number;
}

const LINES = {
  watched: { garage: '{She} pulled into that garage! Check it.', other: 'I saw {him} duck in there. Going to look.' },
  near: { garage: 'Lost {him} by the garage. I will take a look inside.', other: 'Lost {him} right by that spot. Checking it now.' },
  curious: ['Hold on, something moved over there.', 'Did you catch that? Going to take a closer look.', 'Movement nearby. Checking it out.'],
};

interface Parked { x: number; y: number; z: number; fx: number; fz: number; hw: number; hl: number; h: number; tall: boolean }

export class Hide implements Layer {
  readonly name = NAME;
  readonly places: Places;
  readonly errands: Errands;
  stay: Stay | null = null;
  suspect: Suspect | null = null;
  private c: Chase;
  private old: Hiding | undefined;
  private live = false;
  private beat = 0;
  private here: Place | null = null;
  private hereAt: XZ = [Infinity, 0];
  private hereMode: Mode = 'foot';
  private judged = false;
  private knownN = 0;
  private pending = false;
  private checking: 'doubt' | 'curious' | null = null;
  private watcher: Unit | null = null;
  private watcherD = Infinity;
  private watcherSeen = false;
  private closest = Infinity;
  private marks: ChaseMark[] = [];
  private marksAt: XZ = [Infinity, 0];
  private markT = 0;
  private markMode: Mode = 'foot';
  private ring = 0;
  private nooks: Place[] = [];
  private creditAt = -99;
  private leadAt = -99;
  private exposed: { place: Place; until: number } | null = null;
  private parked: Parked[] = [];
  private before = 0;
  private radioAt = 0;
  private radioLine = '';
  private said = 0;
  private curiousAt = -99;
  private warned = -99;
  private warnUntil = -99;

  constructor(c: Chase, places: Places) {
    this.c = c; this.places = places; this.errands = new Errands(c);
    this.old = Hiding.of(c.tac);
    const deck = c.tac.deck;
    if (deck) {
      deck.allow = () => !this.live || this.mayTuck();
      deck.entered = () => { if (this.live) this.tucked(); };
    }
  }

  private get mode(): Mode | null { return this.c.car ? 'car' : this.c.ctx.services.player.mode === 'foot' ? 'foot' : null; }
  private get P() { return this.c.ctx.services.player.position; }

  reset() {
    this.stand();
    this.marks = []; this.marksAt = [Infinity, 0]; this.markT = 0; this.nooks = []; this.ring = 0;
    this.creditAt = this.leadAt = this.warned = this.curiousAt = -99;
  }

  private stand() {
    this.end();
    this.errands.drop();
    this.suspect = this.exposed = this.here = this.watcher = null;
    this.checking = null; this.pending = false; this.live = false; this.beat = 0; this.hereAt = [Infinity, 0]; this.judged = false; this.radioLine = ''; this.warnUntil = -99;
  }

  private end() {
    this.stay = null; this.parked = []; this.watcher = null; this.watcherD = this.closest = Infinity;
    if (this.old) this.old.governed = false;
  }

  private moment(kind: string, at: XZ, text?: string) { this.c.ctx.events.emit('police:moment', { kind, at: [at[0], at[1]], text }); }


  private judge() {
    const c = this.c, B = c.belief, mode = this.mode;
    this.suspect = null;
    if (!mode || B.seenTime < 0 || !c.h.everSeen || c.tac.disguised) return;
    this.suspect = this.places.suspect([B.seenAt[0], B.seenAt[1]], [B.seenVel[0], B.seenVel[1]], mode, c.shaken);
  }

  private burntAt(p: Place | null, x: number, z: number, mode: Mode) { return !!this.suspect && this.places.implicates(this.suspect, p, x, z, mode); }

  lost() {
    if (!this.live) return;
    this.judge();
    this.pending = !!this.suspect;
    if (this.stay) this.stay.burnt = this.burntAt(this.stay.place, this.P.x, this.P.z, this.stay.mode);
  }

  found() {
    this.errands.drop(); this.checking = null; this.pending = false; this.suspect = null;
    this.end();
  }


  private mayTuck() {
    const { x, z, y } = this.P, p = this.places.at(x, z, 'car', y);
    if (!p) return true;
    if (this.exposed?.place.id === p.id) return false;
    if (!this.c.h.wanted.searching) this.judge();
    return !this.burntAt(p, x, z, 'car');
  }

  private tucked() {
    const w = this.c.h.wanted;
    if (w.escape <= 0.35) w.escape = Math.min(w.escape, Math.max(this.before, TUNE.lead));
  }


  update(dt: number) {
    const c = this.c, h = c.h, w = h.wanted, mode = this.mode, T = c.tac;
    if (!mode || c.idle || c.scripted || T.respray?.busy || T.disguised) { if (this.live) this.stand(); return; }
    this.live = true;
    const { x, y, z } = this.P, now = c.ctx.time;
    this.before = w.escape;
    const tick = (this.beat -= dt) <= 0;
    if (tick) {
      this.beat = 0.2;
      this.places.warm(x, z);
      if (mode !== this.hereMode || dist(x, z, this.hereAt[0], this.hereAt[1]) > 1.5 || (this.here?.cover && !this.places.holds(this.here, x, z, mode)) || (!this.here && this.places.covers.length && this.stale())) {
        this.here = this.places.at(x, z, mode, y); this.hereAt = [x, z]; this.hereMode = mode;
      }
      if (this.stay && this.stay.mode !== mode) this.end();
    }
    if (T.deck?.tucked && this.here?.cover !== T.deck.tucked.cover) this.here = this.places.ofCover(T.deck.tucked.cover, x, z);

    if (this.here && PLACES[this.here.kind].roofed) c.cover.roofed = true;
    if (h.seen) { this.watched(tick); return; }
    const ex = this.exposed;
    if (ex && (now > ex.until || dist(x, z, ex.place.at[0], ex.place.at[1]) > 60 || (this.here && this.here.id !== ex.place.id && dist(x, z, ex.place.at[0], ex.place.at[1]) > TUNE.leash[mode]))) this.exposed = null;
    if (!h.everSeen && !w.searching) return;

    if (!w.searching && !this.judged && c.belief.dark > 0.3 && this.here) { this.judged = true; this.judge(); }
    if (this.pending && w.searching) this.dispatchCheck();
    if (this.errands.now && !this.errands.update(dt)) this.checking = null;

    this.dwell(dt, mode, tick);
    if (this.checking === 'doubt') this.inspect();
    this.govern();
    if (tick) this.choose(mode, 0.2);
    if (!this.stay?.settled || this.stay.burnt) for (const m of this.marks) c.marks.push(m);
    this.show();
  }
  private stale() { const n = this.places.covers.length; if (n === this.knownN) return false; this.knownN = n; return true; }

  private watched(tick: boolean) {
    const c = this.c, p = this.here, now = c.ctx.time;
    this.judged = this.pending = false; this.suspect = null;
    if (this.errands.now) { this.errands.drop(); this.checking = null; }
    if (this.stay) this.end();
    if (this.old) this.old.governed = !!this.exposed;
    if (tick && p && (p.kind === 'garage' || p.kind === 'alley') && c.speed < TUNE.slow[this.hereMode] && now - this.warned > 25 && !c.status.warn && !this.exposed) {
      this.warned = now; this.warnUntil = now + 2.5;
    }
    if (now < this.warnUntil && !c.status.warn) c.warn('They can see you. Lose them first');
  }

  private dispatchCheck() {
    const s = this.suspect!, c = this.c;
    this.pending = false;
    const e = this.errands.send(s.place.door, s.place.at);
    if (!e) return;
    this.checking = 'doubt';
    const kind = s.place.kind === 'garage' ? 'garage' : 'other';
    this.radioAt = c.ctx.time + 2.2; this.radioLine = LINES[s.why][kind];
    this.moment('check', s.place.at, s.why === 'watched' ? 'Police saw where you went' : 'Police are checking nearby');
  }

  private inspect() {
    const e = this.errands.now, s = this.suspect, c = this.c, mode = this.mode!;
    if (!e || !s) return;
    if (this.radioLine && c.ctx.time >= this.radioAt) { c.radio(this.radioLine, e.u); this.radioLine = ''; }
    if (!e.here || e.looked < (s.why === 'watched' ? 0.4 : 1)) return;
    const { x, z } = this.P;
    if (!this.burntAt(this.here, x, z, mode)) return;
    const [ux, uz] = posOf(e.u), d = dist(ux, uz, x, z);
    if (s.place.cover ? dist(ux, uz, e.to[0], e.to[1]) < 30 : d < (mode === 'car' ? 45 : 25) && c.h.obs.sees(ux, uz, x, z)) this.reveal(e.u);
  }

  private reveal(u: Unit) {
    const c = this.c, { x, z } = this.P, p = this.here ?? this.stay?.place;
    if (c.tac.sight(10) <= 0) return;
    if (c.tac.deck?.tucked) c.tac.deck.leave();
    if (!this.exposed) this.moment('uncovered', [x, z]);
    this.exposed = p ? { place: p, until: c.ctx.time + TUNE.exposed } : null;
    c.spot(u);
    if (this.stay) { this.stay.suspicion = 1; this.stay.burnt = true; }
  }

  private govern() {
    if (!this.old) return;
    const s = this.stay, e = this.exposed;
    this.old.governed = !!e || (!!s && (s.burnt || s.place.kind !== 'lot')) || (!s && this.passingThrough);
  }

  private get passingThrough() { const k = this.here?.kind; return this.c.h.wanted.searching && (k === 'alley' || k === 'garage' || k === 'covered'); }

  private dwell(dt: number, mode: Mode, tick: boolean) {
    const c = this.c, h = c.h, w = h.wanted, { x, z } = this.P, sp = c.speed;
    let s = this.stay;
    let here = this.here;
    if (!here && mode === 'foot' && w.searching) {
      const why = c.tac.veil?.help || this.old?.screen;
      if (why && !/crowd|people/.test(why)) here = s?.place.kind === 'cover' ? s.place : { kind: 'cover', id: 'cover', at: [x, z], door: [x, z], text: why };
    }
    if (s) {
      const off = dist(x, z, s.home[0], s.home[1]);
      s.inside = s.place.kind === 'cover' ? off < 3 : this.places.holds(s.place, x, z, mode) || (!!here && here.kind !== 'lot' && !here.cover && !s.place.cover && off < TUNE.leash[mode]);
      if (off > TUNE.leash[mode] && !(s.inside && s.place.cover)) { this.end(); s = null; }
      else if (!s.was && !s.inside) { this.end(); s = null; }
      else if (s.was && here && here.kind !== 'lot' && here.kind !== 'cover' && here.id !== s.place.id && sp < TUNE.still[mode] && s.suspicion < 0.1 && off > 6) { this.end(); s = null; }
    }
    if (!s) {
      if (!here || sp > TUNE.slow[mode]) return;
      if (!w.searching && (here.kind === 'lot' || c.belief.dark < 0.5)) return;
      s = this.stay = { place: here, mode, home: [x, z], still: 0, settled: false, was: false, inside: true, suspicion: 0, burnt: this.burntAt(here, x, z, mode), asked: false, brush: 0, passed: -99 };
      this.scan(s);
    } else if (tick) this.scan(s);

    const still = sp < TUNE.still[mode] && s.inside;
    s.still = still ? s.still + dt : 0;
    if (!s.was && !still) s.home = [x, z];
    if (still && s.still >= TUNE.settle && !s.settled) {
      s.settled = true; s.home = [x, z];
      if (!s.was) { s.was = true; if (!s.burnt) this.settleIn(s); }
    } else if (!still) s.settled = false;

    if (!w.searching || !s.was || s.burnt) return;
    let gain = 0;
    if (!still && this.watcher) gain = suspicionGain({ kind: s.place.kind, mode, level: c.level, d: this.watcherD, speed: Math.max(sp, TUNE.still[mode]), seen: this.watcherSeen, outside: !s.inside });
    const was = s.suspicion;
    s.suspicion = gain > 0 ? Math.min(1, was + gain * dt) : Math.max(0, was - TUNE.fall * dt * (still ? 1 : 0.5));
    if (was < 0.15 && s.suspicion >= 0.15) { c.cue('warn', 0.4); this.moment('suspicion', [x, z]); }
    if (s.suspicion >= TUNE.curious && !s.asked && this.watcher) {
      s.asked = true;
      const [ux, uz] = posOf(this.watcher), d = dist(ux, uz, x, z) || 1, back = Math.min(d * 0.4, mode === 'car' ? 12 : 6);
      const to: XZ = s.place.cover ? s.place.door : h.obs.nearestFree(x + ((ux - x) / d) * back, z + ((uz - z) / d) * back, 0.6, 8);
      if (this.checking !== 'doubt' && this.checking !== 'curious' && this.errands.send(to, [x, z], this.watcher, 4)) {
        this.checking = 'curious';
        if (c.ctx.time - this.curiousAt > 8) {
          this.curiousAt = c.ctx.time;
          c.radio(LINES.curious[this.said++ % LINES.curious.length], this.errands.now!.u);
          this.moment('curious', to);
        }
      }
    }
    if (s.suspicion < 0.15) s.asked = false;
    if (s.suspicion >= 1 && this.watcher) {
      const e = this.checking === 'curious' ? this.errands.now : null;
      if (this.watcherSeen) { this.reveal(this.watcher); return; }
      if (e?.here) { this.reveal(e.u); return; }
      if (!e && tick) s.asked = false;
    }

    if (c.tac.deck?.tucked && this.watcher && this.watcherD < hiddenReach('garage', c.level, mode, s.suspicion)) { this.reveal(this.watcher); return; }

    if (s.suspicion > 0.15) s.brush = 0;
    else if (still && this.closest < TUNE.near[mode] * 0.6) s.brush += dt;
    else if (s.brush > 1 && still && this.closest > TUNE.near[mode] * 0.7) {
      s.brush = 0; s.passed = c.ctx.time;
      c.cue('near_miss', 0.4);
      this.moment('passed', [x, z], 'They went right past');
    }
  }

  private settleIn(s: Stay) {
    const c = this.c, w = c.h.wanted, now = c.ctx.time;
    if (s.place.kind === 'lot') return;
    if (!w.searching && !c.tac.deck?.tucked) {
      if (now - this.creditAt > TUNE.creditGap && c.status.shake + TUNE.credit < 0.95) { this.creditAt = now; c.credit('Ducked into cover', TUNE.credit); }
      c.lose({ lead: now - this.leadAt > 30 ? TUNE.lead : 0 });
      this.leadAt = now;
    }
    if (!c.tac.deck?.tucked) c.cue('exit', 0.4);
    c.teach('hide-low', 'Stay put while they search. Moving near police draws suspicion', 4);
    this.moment('hidden', s.home, s.place.text);
  }

  private scan(s: Stay) {
    const c = this.c, h = c.h, { x, y, z } = this.P, R = TUNE.near[s.mode];
    let best = 0;
    this.watcher = null; this.watcherD = this.closest = Infinity; this.watcherSeen = false;
    const look = (u: Unit) => {
      if (!looking(u) || c.holder(u) === 'bait') return;
      const [ux, uz] = posOf(u), d = dist(ux, uz, x, z);
      if (d < this.closest) this.closest = d;
      if (d > R) return;
      const seen = h.obs.sees(ux, uz, x, z), k = (1 - d / R) * (seen ? 1 : TUNE.muffled) + 0.01;
      if (k > best) { best = k; this.watcher = u; this.watcherD = d; this.watcherSeen = seen; }
    };
    for (const u of h.cars) look(u);
    for (const u of h.cops) look(u);
    this.parked = [];
    if (s.mode === 'car') for (const v of c.ctx.services.vehicles?.near(x, z, 9) ?? []) {
      if (v === c.car || v.owner === 'police' || v.size.x < 1.4 || Math.abs(v.speed) > 0.5 || Math.abs(v.position.y - y) > 3) continue;
      const [fx, fz] = yawForward(v.yaw);
      this.parked.push({ x: v.position.x, y: v.position.y, z: v.position.z, fx, fz, hw: v.size.x / 2, hl: v.size.z / 2, h: v.size.y, tall: true });
    }
  }


  private choose(mode: Mode, dt: number) {
    const { x, z } = this.P;
    if ((this.markT -= dt) > 0 && mode === this.markMode) return;
    this.markT = 1.5;
    if (mode !== this.markMode || dist(x, z, this.marksAt[0], this.marksAt[1]) > 50) { this.nooks = []; this.ring = 0; this.marksAt = [x, z]; }
    this.markMode = mode;
    const avoid = (p: Place) => this.burntAt(p, p.at[0], p.at[1], mode) || this.exposed?.place.id === p.id;
    const list = this.places.nearby(x, z, mode, avoid, this.c.car);
    if (mode === 'foot' && list.length < TUNE.marks) {
      for (let i = 0; i < 2 && this.ring < 6 && this.nooks.length < 3; i++, this.ring++) {
        const p = this.places.nooksOn(x, z, 25 + this.ring * 12, this.ring * 0.4);
        if (p) this.nooks.push(p);
      }
      for (const p of this.nooks) if (list.length < TUNE.marks && !avoid(p) && !list.some((o) => dist(o.at[0], o.at[1], p.at[0], p.at[1]) < 30)) list.push(p);
    }
    this.marks = list.map((p) => ({ kind: p.kind === 'garage' ? 'garage' : 'hideout', at: p.at, label: p.kind === 'garage' ? p.cover?.space.building.name || 'Covered parking' : p.kind === 'nook' ? 'Hiding spot' : p.kind === 'covered' ? 'Covered way' : 'Alley' }));
  }


  private show() {
    const c = this.c, s = this.stay, K = c.cover, w = c.h.wanted;
    if (!s) {
      if (this.passingThrough && !this.exposed && !this.burntAt(this.here, this.P.x, this.P.z, this.hereMode)) c.help(this.hereMode === 'car' ? 'Pull over and stop to hide' : 'Stop moving to hide');
      else if (w.searching && this.here && this.here.kind !== 'lot' && (this.exposed || this.burntAt(this.here, this.P.x, this.P.z, this.hereMode))) c.help('No hiding here. Find another spot');
      return;
    }
    const rule = PLACES[s.place.kind];
    const hidden = s.burnt ? 0 : (s.settled ? rule.hidden : s.was ? rule.hidden * 0.4 : (rule.hidden * 0.3 * s.still) / TUNE.settle) * (1 - s.suspicion * 0.7);
    if (hidden > K.hidden) { K.hidden = hidden; K.why = s.place.text; }
    K.suspicion = Math.max(K.suspicion, s.burnt && this.checking === 'doubt' ? Math.max(s.suspicion, 0.6) : s.suspicion);
    if (!w.searching) return;
    let line = '';
    if (s.burnt) {
      if (s.suspicion >= 1) line = '';
      else if (this.checking === 'doubt') line = this.suspect?.why === 'watched' ? 'They saw you come in. Move on!' : 'Too close to where they lost you';
      else line = 'No hiding here. Find another spot';
    } else if (s.suspicion >= TUNE.curious) line = 'They are coming to look! Freeze';
    else if (s.suspicion >= 0.15) line = s.settled ? 'Stay still. Let it blow over' : 'Stop! You are drawing attention';
    else if (!s.was) line = s.place.kind === 'lot' ? '' : s.mode === 'car' ? 'Pull over and stop to hide' : 'Stop moving to hide';
    else if (!s.settled) line = this.watcher ? 'Police nearby. Stay put!' : '';
    else if (this.closest < TUNE.near[s.mode] * 0.6) line = `${s.place.text}. Hold still`;
    else if (c.ctx.time - s.passed < 2.5) line = 'They went right past you';
    else line = s.place.text;
    if (line) c.help(line);
  }


  limit(cap: number, had: boolean) {
    if (!this.live || had || !cap) return cap;
    const s = this.stay;
    if (this.exposed || s?.burnt) return cap;
    if (!s?.was) {
      const p = s?.place ?? (this.passingThrough ? this.here : null);
      return p && p.kind !== 'lot' && this.c.h.wanted.searching ? Math.min(cap, hiddenReach(p.kind, this.c.level, this.hereMode) * TUNE.through) : cap;
    }
    if (s.place.kind === 'lot') return s.settled ? Math.min(cap, hiddenReach('lot', this.c.level, s.mode, s.suspicion) * 1.5) : cap;
    if (!s.inside && s.suspicion < 0.05) return cap;
    return Math.min(cap, hiddenReach(s.place.kind, this.c.level, s.mode, s.suspicion));
  }

  clear(x: number, _y: number, z: number, _range: number) {
    const s = this.stay;
    if (!this.live || !s || s.burnt || !s.settled || s.suspicion > 0.3) return true;
    const p = this.P, d = dist(x, z, p.x, p.z), r = hiddenReach(s.place.kind, this.c.level, s.mode, s.suspicion);
    for (const b of this.parked) if (through(b, x, z, p.x, p.z)) return false;
    if (d > r * TUNE.fromOutside && this.passing(x, z, p.x, p.z, d)) return false;
    if (s.place.kind === 'cover') return d < r;
    return d < r * TUNE.fromOutside || this.places.holds(s.place, x, z, s.mode);
  }

  private passing(x: number, z: number, px: number, pz: number, d: number) {
    const h = this.c.h;
    let yaw = NaN;
    for (const u of h.cars) if (u.d.x === x && u.d.z === z) { if (u.d.speed > 3) yaw = u.d.yaw; break; }
    if (Number.isNaN(yaw)) for (const u of h.cops) if (u.position.x === x && u.position.z === z) { if (u.speed > 1.5) yaw = u.yaw; break; }
    if (Number.isNaN(yaw)) return false;
    const [fx, fz] = yawForward(yaw);
    return ((px - x) * fx + (pz - z) * fz) / d < 0.8;
  }

  cool(rate: number) {
    const s = this.stay;
    if (!this.live || !s) return rate;
    if (s.burnt) return this.checking === 'doubt' ? rate * coolRate(s.place.kind, false, 0, true) : rate;
    if (!s.was || s.place.kind === 'lot') return rate;
    return rate * coolRate(s.place.kind, s.settled || s.still > 0, s.suspicion, false);
  }

  steer(u: Cruiser, dt: number) { return this.live && this.errands.steer(u, dt); }

  searchSpot(u: Officer): XZ | null {
    const e = this.errands.now;
    return this.live && e && e.u === u && !e.here ? e.to : null;
  }
}

function groundOf(c: Chase): Ground {
  const geo = c.ctx.geo, G = c.h.roads;
  const hit = (s: NonNullable<ReturnType<typeof G.snap>>) => ({ road: s.edge.road, x: s.x, z: s.z, dist: s.dist, dx: s.dx, dz: s.dz });
  return {
    obs: c.h.obs, roads: G, hideouts: c.tac.hideouts, covers: c.tac.deck?.places ?? null,
    roadAt: geo?.nearestRoad ? (x, z, r, f) => geo.nearestRoad(x, z, r, f) : (x, z, r, f) => { const s = G.snap(x, z, r, (e) => f(e.road)); return s && hit(s); },
    roadsNear: geo?.roadsNear ? (x, z, r, f) => geo.roadsNear(x, z, r, f) : (x, z, r, f: (r: Road) => boolean) => {
      const out = [];
      for (const e of G.edges) {
        if (!f(e.road)) continue;
        const [px, pz] = e.pts[0], d = dist(px, pz, x, z);
        if (d < r + e.len) { const s = G.snap(x, z, r, (o) => o === e); if (s) out.push(hit(s)); }
      }
      return out.sort((a, b) => a.dist - b.dist);
    },
  };
}

export const make: MakeLayer = (c) => (c.tac.hideouts && c.h.obs && c.h.roads ? new Hide(c, new Places(groundOf(c))) : null);
