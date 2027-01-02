import { isIndoor, isSeatActivity } from './climb/indoor/names.ts';
import { keepSteady, steadied } from './animcrowd/steady.ts';
import { riseFade } from './animcrowd/rise.ts';
import { SEATS, gaitFor, type Baked } from './anims.ts';
import { modestOf } from './animdeform/modest.ts';
import type { Anim, OneShotOptions } from './api.ts';
import { Controls, WORLD } from './motionfx/controls.ts';
import type { PlayerSet } from './climb/motion/clips.ts';
import { Shifts, isRecorded, shiftsFor } from './climb/idle/recorded.ts';
import { QuietFidget } from './climb/idle/quiet.ts';
import { PlayerStride } from './climb/motion/stride.ts';
import { Flight } from './motionfx/air.ts';
import type { Carry } from './animcarry/carry.ts';
import { crossesDoor } from './animcarin/handoff.ts';
import { restartsFade } from '../player/entry-slide/doorfade.ts';
import { homeStandIn, isHome } from './climb/home/names.ts';
import { heldInParade, performing } from './climb/parade/holds.ts';
import { pickReact, reactFade } from './climb/react/pick.ts';
import { DANCE_CHANGE, danceFor, nextDance } from './animcrowd/dances.ts';
import { varyGreeting } from './animcrowd/greets.ts';
import { Fidget, cheerFor, idleFor } from './motionfx/variety.ts';
import { joinAt, tempoOf } from './animcrowd/tempo.ts';
import { onGround } from './traverse/grounded.ts';
import { carriedWeight, carryOn, givesWay, type Carried } from './animplayer/carryon.ts';
import { floorFor } from './climb/sit/floor.ts';
import { postureOf, resettle, shared } from './climb/sit/postures.ts';
import { IdleTurn, hasIdles, idleClip, idlePace, idleStart, isIdleClip, isListening } from './climb/npcidle/clips.ts';

const fit = (c: Baked) => (c.clip.name === 'drive' || c.clip.door || c.clip.name.startsWith('ride') ? 1 : 0);
const inCar = (c: Baked) => c.clip.name === 'drive' || !!c.clip.door;
const onSeat = (c: Baked) => c.clip.name === 'sit_down' || c.clip.name === 'stand_up';
const pivotOf = (c: Baked) => SEATS[c.clip.name] ?? (onSeat(c) ? SEATS.sit : 0);
const runs = (speed: number) => (speed >= 2.4 ? 1 : 0);
let easedFor = -1, easePush = 0, easeVel = 0;
interface Rungs { of: Baked[]; n: number; at: [number[], number[]]; speed: [number[], number[]] }
const rungs = new WeakMap<Baked[], Rungs>();
function rungsOf(G: Baked[]) {
  let R = rungs.get(G);
  if (R?.n !== G.length) {
    R = { of: G, n: G.length, at: [[], []], speed: [[], []] };
    for (let k = 0; k < G.length; k++) { const sp = G[k].clip.speed!, kind = runs(sp); R.at[kind].push(k); R.speed[kind].push(sp); }
    rungs.set(G, R);
  }
  return R;
}
const afoot = (a: Anim) => a === 'idle' || a === 'interact' || isGait(a);

const NOMINAL: Partial<Record<Anim, number>> = { walk: 1.4, run: 4, sprint: 7 };
export const isGait = (a: Anim) => a === 'walk' || a === 'run' || a === 'sprint';

const rooted = (c: Baked) => c.clip.name === 'down' || !!c.clip.door || c.clip.name in SEATS || c.clip.name.startsWith('sit_ground');
const GESTURES = new Set<string>(['wave', 'talk', 'interact', 'cheer', 'hit', 'punch', 'punch2']);
export interface Layer { clip: Baked; at: number; row: number; w: number; rate: number; length: number; carried?: Carried }

export interface ClipSet { clips: Map<string, Baked>; gaits: Baked[];   player?: PlayerSet }

export interface GaitMix { a: Baked; b: Baked; k: number; stride: number }

export class Animator {
  anim: Anim = 'idle';
  speed = 0;
  time = 0;
  rowA = 0; rowB = 0; mix = 0;
  scale = 1;
  pivot = 0;
  size = 1;
  alighting = false;
  vel = 0;
  phase: number;
  gaits: GaitMix | null = null;
  cut = 0;
  cutDur = 0.25;
  reverse = false;
  cur: Baked;
  private fitted: Baked | null = null;
  private set: ClipSet;
  private seed: number;
  private gait = -1;
  private rungs: Rungs | null = null;
  private seen: Baked | null = null; private seenPivot = 0; private seenFit = 0;
  private running = 0;
  private from: Baked;
  private fromAt = 0;
  private fromRate = 0;
  private fade = 1;
  private fresh = true;
  private carried = false;
  private combo = 0;
  private quiet = 1;
  private fadeDur = 0.25;
  private cling = 0;
  private meant = 0;
  private push = 0;
  private last = 0;
  private lead = false;
  get close() { return this.near === true || this.near === this; }
  set close(on) { this.near = !on ? false : this.lively ? this : true; }
  private near: boolean | Animator = false;
  private linger = 0; private haste = 1;
  get crossing() { return this.lead && !this.shot && onSeat(this.cur) ? Math.min(1, this.time / this.cur.clip.dur) : -1; }
  private lively: boolean;
  ctl: Controls | null = null;
  flight: Flight | null = null;
  private shot = 0;
  private shotRate = 1;
  clock: (() => number | null) | null = null;
  private leaves: number | undefined;
  layer: Layer | null = null;
  carry: Carry | null = null;
  private fidget: Fidget | null = null;
  private fidgeting = false;
  private loose = false;
  private stance: Baked | null = null;
  private own: PlayerStride | null = null;
  private shifts: Shifts | null = null;
  private turns = 0; private hears = 0; private heeds = 0; private idleTurn: IdleTurn | null = null;

  constructor(set: ClipSet, seed: number, lively = true) {
    this.set = set; this.seed = seed; this.phase = seed; this.lively = lively;
    this.cur = this.from = this.clipFor('idle');
    this.time = isIdleClip(this.cur) ? idleStart(this.cur, seed, 0) : seed * 6;
    this.update(0);
  }

  adopt(o: Animator, carried = true) { Object.assign(this, { ...o, scale: this.scale, fitted: this.fitted, gaits: null, layer: o.layer && { ...o.layer }, ctl: null, own: null, shifts: null, reverse: false, carried, cut: 0 }); if (this.fidget instanceof QuietFidget) this.fidget.body = this; }
  dropOwn() {
    const end = this.set.player?.from ?? Infinity;
    if (this.cur.start < end && this.from.start < end) return;
    this.own = null; this.gaits = null;
    if (this.cur.start >= end) {
      if (this.cur.clip.stride) { this.cur = this.gaitNear(this.cur.clip.speed!); this.gait = this.set.gaits.indexOf(this.cur); }
      else { this.cur = this.clipFor('idle'); this.time = 0; }
    }
    this.cutIn();
  }
  flying() { return (this.flight ??= new Flight()); }
  clip(name: string) { return this.set.clips.get(name); }
  standing() { return this.clipFor('idle'); }
  gaitNear(speed: number) { const G = this.own?.ladder(this.scale) ?? this.set.gaits; let best = G[0]; for (const g of G) if (g.clip.speed! <= speed + 0.3) best = g; return best; }
  get faded() { return this.from; }
  controls() { return (this.ctl ??= new Controls()); }

  get shown(): Anim { return this.shot ? this.shotAnim : this.anim; }
  private shotAnim: Anim = 'idle';

  oneShot(anim: Anim | null, opts: OneShotOptions = {}) {
    if (anim === null) { this.endShot(); if (this.layer) this.layer.length = Math.min(this.layer.length, this.layer.at + 0.2); return 0; }
    const c = isGait(anim) ? undefined : this.set.clips.get(anim);
    if (c && this.crossing >= 0) {
      if (anim === 'idle' && this.cur.clip.name === 'stand_up') return (this.linger = Math.min(Math.max(opts.seconds ?? 0.3, 0), 1));
      if (!rooted(c)) { this.lead = false; this.start('idle'); }
    }
    if (!c || rooted(c) || onSeat(c) || (this.lead && !this.shot)) return 0;
    const clip = anim === 'punch' ? this.clipFor(anim) : (this.lively && idleClip(this.set.clips, anim, this.seed, this.turns)) || c, { dur, loop } = clip.clip;
    const length = opts.seconds !== undefined && opts.seconds > 0 && Number.isFinite(opts.seconds) ? Math.min(opts.seconds, 60) : dur;
    const rate = loop ? 1 : dur / length;
    const upper = opts.upper ?? (isGait(this.anim) && this.speed > 0.3 && (!!clip.clip.upper || GESTURES.has(clip.clip.name)));
    if (upper) {
      this.endShot();
      if (clip.clip.name === 'react_dodge' && this.fade < 1) this.fadeDur = this.cutDur = Math.max(this.cutDur, 0.3);
      this.layer = { clip, at: 0, row: clip.start, w: 0, rate, length };
      return length;
    }
    this.layer = null;
    this.beginShot(this.lively ? onGround(clip) : clip, anim, length, rate, Math.min(clip.clip.fade ?? 0.2, length * 0.3), false);
    this.loose = this.hero && opts.upper === undefined && givesWay(clip, !!clip.clip.upper || GESTURES.has(clip.clip.name));
    return length;
  }
  track(at: () => number | null, exit?: number) { if (this.shot) { this.clock = at; this.leaves = exit; this.shotRate = 1e3; } }
  get shotLength() { return this.shot; }
  private beginShot(clip: Baked, anim: Anim, length: number, rate: number, fade: number, idle: boolean) {
    this.fresh = false; this.clock = null;
    this.enter(clip, fade);
    this.lead = true; this.shot = length; this.shotRate = rate; this.shotAnim = anim; this.fidgeting = idle; this.loose = false;
    this.time = 0; this.gaits = null; this.gait = -1;
  }
  private endShot(prev = this.anim) { if (this.shot) { const exit = this.clock && this.clock() === null ? this.leaves : undefined; this.clock = null; this.shot = 0; this.lead = this.fidgeting = false; this.start(prev); if (exit !== undefined && this.gaits) this.phase = exit; } }
  enliven() { this.fidget ??= this.lively ? new Fidget(this.seed, false) : new QuietFidget(this.seed, this); }
  get breakDue() { return this.fidget && !this.ctl?.look ? this.fidget.due : Infinity; }
  private idleBreak(f: Fidget, dt: number) {
    const still = this.anim === 'idle' && !this.lead && !this.layer && !this.ctl?.look && this.hears <= 0;
    const next = this.lively && hasIdles(this.set.clips) ? (this.idleTurn ??= new IdleTurn(this.seed)).update(dt, still, this.cur, this.set.clips, this.time) : f.update(dt, still, this.moving ? this.speed : 0, this.set.clips);
    if (!next) return;
    if (next.seconds) this.beginShot(next.clip, 'idle', next.seconds, 1, 0.4, true);
    else if (next.clip !== this.cur) { this.stance = next.clip; this.enter(next.clip, 0.7); this.time = isIdleClip(next.clip) ? idleStart(next.clip, this.seed, ++this.turns) : 0; }
  }
  private listen(dt: number) {
    if (this.anim !== 'idle' || this.lead) { this.heeds = 0; if (this.anim !== 'idle') this.hears = 0; return; }
    const was = this.hears > 0;
    if (this.ctl?.near && (this.ctl.look || this.ctl.partner)) { this.heeds += dt; if (this.heeds > 0.4) this.hears = 2.5; } else this.heeds = 0;
    if (this.hears > 0) this.hears -= dt;
    const now = this.hears > 0;
    if (now === was && now === isListening(this.cur)) return;
    if (!idleClip(this.set.clips, 'listen', this.seed)) { this.hears = 0; return; }
    const next = this.clipFor('idle');
    if (next !== this.cur) { this.enter(next, 0.6); this.time = idleStart(next, this.seed, this.turns); }
  }
  play(anim: Anim, speed?: number) {
    if (!isGait(anim) && !this.set.clips.has(anim)) anim = isSeatActivity(anim) ? 'sit' : isIndoor(anim) ? 'interact' : isHome(anim) ? homeStandIn(anim) : 'idle';
    this.speed = Math.abs(speed ?? NOMINAL[anim] ?? (anim === 'ride' ? 4 : 0)) || 0;
    const quiet = this.quiet; this.quiet = 0;
    if (this.lively) anim = steadied(this, anim, !this.fresh && !this.lead);
    if (anim === this.anim) {
      if (!(anim === 'punch' && quiet > 0.1 && this.time > 0.25)) return;
    } else if ((isGait(anim) && isGait(this.anim)) || this.lead) {
      const c = this.shot && !isGait(anim) ? this.set.clips.get(anim) : undefined, was = this.anim;
      this.anim = anim;
      if ((this.crossing >= 0 && anim !== 'sit' && !afoot(anim)) || (this.lead && !this.shot && this.cur.clip.name.startsWith('sit_floor') && this.cur.clip.name.startsWith('sit_floor_down') !== (anim === 'sit_ground'))) { this.lead = false; this.start('idle'); }
      else if (this.fidgeting) this.endShot(was); else if (c && rooted(c)) this.endShot();
      return;
    }
    if (this.layer && !isGait(anim) && rooted(this.set.clips.get(anim)!)) this.layer = null;
    const prev = this.anim;
    this.anim = anim;
    const rise = prev === 'down' && !this.fresh && this.time > 0.8 && (anim === 'idle' || isGait(anim)) ? this.set.clips.get('get_up') : undefined;
    if (rise) { this.enter(rise, 0.2); this.time = 0; this.lead = true; return; }
    const way = (!this.lively || shared(this.set.clips.get('sit_down'))) && this.close && !this.fresh ? (anim === 'sit' && afoot(prev) ? 'sit_down' : prev === 'sit' && afoot(anim) ? 'stand_up' : '') : '';
    const seat = way ? this.set.clips.get(way) : undefined;
    if (seat) { this.enter(seat, this.lively ? 0.3 : 0.15); this.time = this.linger = 0; this.haste = 1; this.lead = true; this.gaits = null; this.gait = -1; return; }
    const floor = this.lively && this.close && !this.fresh ? (anim === 'sit_ground' && afoot(prev) ? 'sit_floor_down' : prev === 'sit_ground' && afoot(anim) ? 'sit_floor_up' : '') : '';
    const onto = floor ? floorFor(this.set.clips, floor, this.clipFor('sit_ground')) : undefined;
    if (onto) { const f = floor === 'sit_floor_down' ? 0.35 : 0.2; this.enter(onto, f); this.cutDur = this.fadeDur = f; this.time = 0; this.lead = true; this.gaits = null; this.gait = -1; return; }
    this.start(prev);
  }

  fit(c: Baked | null) {
    this.fitted = c;
    if (this.anim.startsWith('ride')) { this.cur = this.clipFor(this.anim); this.from = this.cur; this.fade = 1; this.update(0); }
  }
  swap(c: Baked) { this.cur = c; this.update(0); }
  cutIn() { this.from = this.cur; this.fade = 1; this.update(0); }
  get hero() { return !this.lively; }
  get ownClips() { return !!this.own && !(this.gaits && this.running); }
  get leaving() { return this.fade < 1 ? this.from : null; }
  holdSeat(on: boolean) {
    if (on === this.alighting || (!on && !inCar(this.cur))) return;
    this.alighting = on; this.update(0);
  }
  get whim() { return this.seed; }
  get moving() { return !!this.cur.clip.stride; }
  get held() { if (performing(this)) return heldInParade(this); if (this.carry?.live) return this.carry.shown; const L = this.layer; return (L && L.w > 0.5 && (!this.lively || this.anim === 'sit') ? L.clip.clip.held : undefined) ?? this.cur.clip.held ?? null; }

  private clipFor(anim: Anim) {
    if (this.hears > 0 && anim === 'idle') { const l = idleClip(this.set.clips, 'listen', this.seed, this.turns); if (l) return l; }
    if (this.fitted?.clip.name === anim) return this.fitted;
    if (anim === 'idle' && this.own?.set.idle) return this.own.set.idle;
    if (anim === 'idle' && this.stance) return this.stance;
    let name: string = anim;
    if (this.lively && (anim === 'sit' || anim === 'sit_ground')) { const own = this.set.clips.get(anim); if (own && postureOf(own, this.seed) !== own) return postureOf(own, this.seed); }
    if (anim === 'dance' && this.lively) { const d = danceFor(this.set.clips); if (d) return d; }
    if (anim === 'punch' && this.combo++ % 2) name = 'punch2';
    else if (anim === 'phone' && this.lively && (this.seed * 331) % 1 < 0.3) name = 'phone_call';
    if (this.lively) { const idle = idleClip(this.set.clips, name, this.seed, anim === 'talk' ? this.turns : 0); if (idle) return idle; }
    if (anim === 'sit_ground' && this.lively) name = ['sit_ground', 'sit_ground2', 'sit_ground3'][Math.floor(this.seed * 613) % 3];
    else if (anim === 'idle' && this.lively) name = idleFor(this.seed);
    else if (anim === 'cheer' && this.lively) name = cheerFor(this.seed);
    const c = pickReact(this.set.clips, name, !this.lively, this.cur?.clip.name ?? '') ?? this.set.clips.get(name) ?? this.set.clips.get(anim)!;
    return c && this.lively ? onGround(c) : c;
  }

  private start(prev: Anim) {
    const anim = this.anim;
    if (isGait(anim)) {
      this.vel = this.last = Math.min(this.speed, 12); this.gait = -1;
      this.push = 0; this.time = 0; this.reverse = false;
      const s = this.phase < 0.5 ? 1 : 0;
      this.phase = this.fresh ? this.seed : 0.22;
      this.meant = !this.lively && this.anim !== 'walk' ? (this.anim === 'sprint' ? 5.8 : 3.7) : 0;
      this.cling = 0;
      this.pickGait(prev);
      const c = this.cur.feet, fl = this.flight;
      if (c && !this.fresh) this.phase = (c.start[s] + c.len[s] * 0.4) % 1;
      if (c && fl && (prev === 'jump' || prev === 'fall')) this.phase = (c.start[fl.side] + c.len[fl.side] * 0.15) % 1;
    } else {
      const soft = !this.lively && anim === 'jump_land' && this.flight?.on && this.flight.fall < 9.5;
      if (this.lively) { if (anim === 'talk') this.turns++; if (prev === 'talk' && anim === 'idle' && !this.fresh && idleClip(this.set.clips, 'listen', this.seed)) this.hears = 4; else if (anim !== 'idle') this.hears = 0; }
      const next = this.clipFor(soft ? 'idle' : anim), brisk = !this.lively;
      this.meant = 0; this.cling = 0;
      if (brisk && prev !== 'down' && (/^(idle|jump|fall|jump_land|walk|run|sprint)$/.test(prev) && /^(idle|jump|fall|jump_land)$/.test(anim))) this.enter(next, anim === 'jump' ? 0.07 : prev === 'jump' || prev === 'fall' ? (soft ? 0.14 : 0.1) : anim === 'idle' && (isGait(prev) || prev === 'jump_land') ? (isGait(prev) && this.running ? 0.22 : 0.18) : next.clip.fade ?? 0.25);
      else this.enter(next, prev === 'down' ? 0.9 : isGait(prev) && anim === 'idle' ? this.running && this.cur.clip.stride ? 0.36 : 0.28 : next.clip.fade ?? 0.25);
      this.time = next === this.own?.set.idle ? this.own.begin(next) : next.clip.loop && next.clip.dur > 2 ? this.seed * 6 : 0;
      if (next === this.own?.set.idle && isGait(prev)) this.cutDur = Math.max(this.cutDur, 0.38);
      this.gaits = null;
      if (isIdleClip(next)) this.time = idleStart(next, this.seed, this.turns);
    }
    if (this.lively && !isGait(anim) && this.cur.clip.dur <= 2) this.time = joinAt(this.cur.clip, this.seed);
    if (this.fresh) this.update(0);
  }

  private at(c: Baked) {
    if (c.clip.stride) return this.phase * c.frames;
    const u = this.time / c.clip.dur;
    return (c.clip.loop ? u % 1 : Math.min(u, 1)) * c.frames;
  }
  private rate(c: Baked) {
    if (c.clip.stride) return (this.vel / this.scale / c.clip.stride) * c.frames;
    if (this.shot && c === this.cur) return (c.frames / c.clip.dur) * this.shotRate;
    if (isIdleClip(c)) return (c.frames / c.clip.dur) * idlePace(this.seed);
    if (this.haste !== 1 && c === this.cur && onSeat(c)) return (c.frames / c.clip.dur) * this.haste;
    return (c.frames / c.clip.dur) * (c.clip.name === 'ride' && c.clip.dur < 2 ? Math.min(this.speed / 4, 1.6) : this.lively && c.clip.loop ? tempoOf(c.clip, this.seed) : 1);
  }
  private enter(next: Baked, dur: number) {
    if (this.carried && crossesDoor(this.cur, next)) { this.cur = this.from = next; this.fade = 1; this.cut = 0; return; }
    if (this.lively && !this.fresh) dur = riseFade(dur, this.cur, next, this.from, this.fade, this.fadeDur, this.anim);
    dur = reactFade(this.cur.clip.name, next.clip.name, dur);
    const sameKind = !!next.clip.stride && !!this.cur.clip.stride && gaitFor(next.clip.speed!).run === gaitFor(this.cur.clip.speed!).run;
    if (!this.fresh && !sameKind) { this.cut++; this.cutDur = dur; }
    if (!this.fresh && (this.fade > 0.5 || restartsFade(!this.lively, this.from, next))) {
      this.from = this.cur; this.fromAt = this.at(this.cur); this.fromRate = this.rate(this.cur) * (this.cur.clip.stride ? 0.5 : 1); this.fade = 0; this.fadeDur = dur;
    }
    this.cur = modestOf(this, next);
  }
  private pickGait(prev?: Anim) {
    const v = Math.max(this.vel, this.ctl?.intent?.brace ?? 0) / this.scale, G = this.own?.ladder(this.scale) ?? this.set.gaits, was = !!this.cur.clip.stride && this.gait >= 0;
    const brisk = !this.lively && prev !== 'down';
    if (this.meant && (v >= this.meant || this.time > 0.5 || (this.push < 0 && this.time > 0.1))) this.meant = 0;
    const aim = Math.max(this.meant, v + (Math.min(this.speed, 12) / this.scale - v) * 0.8 + Math.max(0, this.push - (brisk ? 18 : 12)) * (brisk ? 0.3 : 0.1));
    let i = -1;
    if (brisk && was && this.running) this.cling = this.push < -10 || aim > 3 ? 0.25 : this.cling;
    const hold = brisk && was && this.running && this.cling > 0;
    if (v > (was ? (hold ? 0 : 0.2) : 0.3)) {

      const kind = !was ? gaitFor(aim).run : this.push < -12 || hold || (this.running && this.ctl?.intent?.keepRun) ? this.running : aim > (this.running ? 2.1 : 2.4) ? 1 : 0;
      let lo = -1, hi = -1;
      let R = this.rungs;
      if (R?.of !== G || R.n !== G.length) R = this.rungs = rungsOf(G);
      const at = R.at[kind], sp = R.speed[kind];
      for (let j = 0; j < at.length; j++) {
        if (sp[j] <= v || lo < 0) lo = at[j];
        if (hi < 0 && sp[j] >= v) hi = at[j];
      }
      if (lo < 0) lo = 0;
      if (hi < lo) hi = lo;
      const a = G[lo], b = G[hi], k = lo === hi ? 0 : Math.min(1, Math.max(0, (v - a.clip.speed!) / (b.clip.speed! - a.clip.speed!)));
      const g = (this.gaits ??= { a, b, k, stride: 1 });
      g.a = a; g.b = b; g.k = k; g.stride = a.clip.stride! + (b.clip.stride! - a.clip.stride!) * k;
      this.running = kind;
      i = k < 0.5 ? lo : hi;
      if (was && ((this.gait === lo && k < 0.65) || (this.gait === hi && k > 0.35))) i = this.gait;
    } else this.gaits = null;
    const next = i < 0 ? this.clipFor('idle') : G[i];
    if (next !== this.cur) {
      if (prev === undefined && was && i >= 0 && this.fade < 0.5 && gaitFor(this.cur.clip.speed!).run === this.running) { this.cur = next; this.gait = i; return; }
      this.enter(next, prev === 'down' || prev === 'sit_ground' ? 0.8 : prev === undefined ? (this.own && !this.running ? 0.36 : 0.24) : !this.lively ? (this.own && this.anim === 'walk' ? 0.25 : 0.12) : 0.18);
    }
    this.gait = i;
  }

  private cross(dt: number) {
    const sink = this.cur.clip.name === 'sit_down', going = !sink && isGait(this.anim), hold = this.linger;
    if (going) this.haste = 2;
    this.linger = Math.max(0, hold - dt);
    const turned = sink !== (this.anim === 'sit') && this.time > 0.1, off = going && this.time > 0.44 && hold <= 0;
    if (this.time < this.cur.clip.dur && !turned && !off) return;
    this.lead = false; this.haste = 1; this.start('idle');
    if (this.cur.clip.name === 'sit') this.time = 0;
  }

  private steerOwn() {
    const on = (this.ctl?.intent?.left ?? 0) > 0 && !WORLD.scripted;
    if (on === !!this.own) return;
    this.own = on ? new PlayerStride(this.set.player!, this.seed) : null;
    if (this.lead) return;
    if (this.cur.clip.stride) {
      const G = this.own?.ladder(this.scale) ?? this.set.gaits, v = this.cur.clip.speed!;
      let i = 0;
      for (let k = 1; k < G.length; k++) if (Math.abs(G[k].clip.speed! - v) < Math.abs(G[i].clip.speed! - v)) i = k;
      this.enter(G[i], 0.25); this.cut++; this.cutDur = 0.25; this.gait = i; this.pickGait();
    }
    else if (this.cur.clip.name === 'idle') { const c = this.clipFor('idle'); if (c !== this.cur) { this.enter(c, 0.3); this.time = this.own ? this.own.begin(c) : this.seed * 6; } }
  }
  private shiftWeight(dt: number) {
    const idle = this.own!.set.idle, list = shiftsFor(idle);
    if (!idle || !list?.length) return;
    const S = (this.shifts ??= new Shifts(this.seed));
    if (this.cur !== idle) {
      if (!isRecorded(this.cur) || this.lead) { S.settle(); return; }
      if (this.anim !== 'idle') { this.glide(idle, 0.4, S.back); return; }
      if (this.time >= this.cur.clip.dur - 0.8) this.glide(idle, 0.8, S.back);
      return;
    }
    if (this.anim !== 'idle' || this.lead || this.layer || this.ctl?.look || this.fade < 1) return;
    const c = S.next(list, dt);
    if (c) { S.back = this.time % idle.clip.dur; this.glide(c, 0.8, 0); }
  }
  private glide(next: Baked, dur: number, at: number) {
    this.from = this.cur; this.fromAt = this.at(this.cur); this.fromRate = this.rate(this.cur); this.fade = 0; this.fadeDur = dur;
    this.cur = next; this.time = at;
  }
  get shifting() { return this.fade < 1 && isRecorded(this.cur) && isRecorded(this.from); }
  private nextStride(by: number) {
    const g = this.gaits!, was = this.own!.ladder(this.scale);
    if (!was) return;
    const a = was.indexOf(g.a), b = was.indexOf(g.b);
    if (a < 0 || b < 0) return;
    this.own!.advance(by);
    const G = this.own!.ladder(this.scale)!;
    g.a = G[a]; g.b = G[b];
    if (this.gait >= 0) this.cur = G[this.gait];
  }

  update(dt: number) {
    if (this.carried && dt > 0) { this.carried = false; if (dt > 0.5) { dt = 0; this.cut = 0; } }
    if (dt > 0) { this.fresh = false; this.quiet += dt; }
    if (this.lively && dt > 0) keepSteady(this, dt, !this.lead);
    if (this.ctl && this.ctl.steered > 0) this.ctl.steered -= dt;
    if (this.set.player && !this.lively) this.steerOwn();
    if (this.ctl?.intent && this.ctl.intent.left > 0) this.ctl.intent.left -= dt;
    if (this.lively && dt > 0 && (this.hears > 0 || this.ctl?.near)) this.listen(dt);
    if (this.fidget && dt > 0) this.idleBreak(this.fidget, dt);
    if (dt > 0) this.carry?.age(dt, this);
    if (this.clock) { const u = this.clock(); if (u === null) this.endShot(); else this.time = Math.min(Math.max(u, 0), 1) * this.cur.clip.dur - dt * this.shotRate; }
    if (this.layer) {
      const L = this.layer, C = L.clip;
      L.at += dt;
      const u = (L.at * L.rate) / C.clip.dur;
      L.row = C.start + (C.clip.loop ? u % 1 : Math.min(u, 1)) * C.frames;
      const edge = Math.min(Math.max(C.clip.fade ?? 0.2, 0.08), L.length / 3), w = Math.max(0, Math.min(1, L.at / edge, (L.length - L.at) / Math.min(0.25, L.length / 3)));
      L.w = L.carried ? carriedWeight(L.carried, L.at, L.length) : w * w * (3 - 2 * w);
      if (L.at >= L.length) this.layer = null;
    }
    if (this.own && dt > 0) this.shiftWeight(dt);
    if (this.lively) varyGreeting(this.set.clips, this, dt);
    if (this.lively && !this.lead && this.anim === 'dance') { const d = nextDance(this.set.clips, this, dt); if (d) this.enter(d, DANCE_CHANGE); }
    if (this.crossing >= 0) this.cross(dt);
    else if (this.shot) {
      if (this.time >= this.shot * this.shotRate) this.endShot();
      else if (this.loose && !this.clock && isGait(this.anim) && this.speed > 0.3 && (this.ctl?.intent?.left ?? 0) > 0) { this.layer = carryOn(this.cur, this.time / this.shotRate, this.shot, this.shotRate, this.fade); this.endShot(); }
    } else if (this.lead && (this.time >= this.cur.clip.dur || (isGait(this.anim) && this.time > 0.6))) { this.lead = false; this.start(this.anim); if (this.cur.clip.name.startsWith('sit_ground')) this.time = 0; }
    if (isGait(this.anim) && !this.lead) {
      if (dt > 0) {
        this.cling = Math.max(0, this.cling - dt);
        const target = Math.min(this.speed, 12), gain = (target - this.last) / dt;
        if (dt !== easedFor) { easedFor = dt; easePush = 1 - Math.exp(-dt * 20); easeVel = 1 - Math.exp(-dt * 14); }
        this.push += (Math.max(-40, Math.min(gain, 40)) - this.push) * easePush;
        this.last = target;
        this.vel += (target - this.vel) * easeVel;
      }
      this.pickGait();
      if (this.gaits) {
        const to = this.phase + ((Math.max(Math.min(this.speed, 12) / this.scale, !this.lively && this.cling > 0 && this.running ? 1.6 : 0)) * dt * (this.reverse ? -1 : 1)) / this.gaits.stride;
        this.phase = (1 + to) % 1;
        if (this.own && Math.floor(to)) this.nextStride(Math.floor(to));
      }
    }
    this.time += this.cur.clip.stride ? dt : (this.rate(this.cur) * dt * this.cur.clip.dur) / this.cur.frames;
    if (this.anim === 'sit' && this.lively && !this.lead && dt > 0 && dt < 0.5) { const n = resettle(this.set.clips.get('sit'), this.cur, this.seed, this.time, dt); if (n) this.enter(n, 1.2); }
    const now = this.cur.start + this.at(this.cur);
    this.rowA = this.rowB = now; this.mix = 0;
    if (this.seen !== this.cur) { this.seen = this.cur; this.seenPivot = pivotOf(this.cur); this.seenFit = fit(this.cur); }
    this.pivot = this.seenPivot;
    let k = this.seenFit;
    if (this.fade < 1) {
      this.fade = Math.min(1, this.fade + dt / this.fadeDur);
      const f = this.from, o = this.fromAt + this.fromRate * dt;
      this.fromAt = f.clip.stride && this.cur.clip.stride ? this.phase * f.frames : f.clip.loop ? o % f.frames : Math.min(o, f.frames);
      if (this.fade < 1) {
        this.rowA = f.start + this.fromAt; this.mix = this.fade * this.fade * (3 - 2 * this.fade);
        const was = pivotOf(f); this.pivot = was + (this.pivot - was) * this.mix;
        const fk = fit(f); k = fk + (k - fk) * this.mix;
      }
    }
    if (this.alighting) { if (inCar(this.cur) || (this.fade < 1 && inCar(this.from))) k = 0; else this.alighting = false; }
    this.size = this.scale + (1 - this.scale) * k;
  }
}
