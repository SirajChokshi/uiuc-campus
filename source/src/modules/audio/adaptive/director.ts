
import { clamp } from '../dsp.ts';
import { calmMood, calmScene, calmStir } from '../peaceful-audio/music.ts';
import type { Cue as PlainCue, Director as Plain, Mood, Situation as PlainSituation } from '../score/director.ts';
import { profileOf, type Flavor, type StepMood } from './kinds.ts';

export interface Situation {
  wanted: number;
  pursuing: boolean;
  searching: boolean;
  escape: number;
  activity: string | null;
  activityId?: string;
  approach: boolean;
  timed?: boolean;
  timeLeft?: number;
  progress: number;
  speed: number;
  driving: boolean;
  night: number;
  indoors: boolean;
  home: boolean;
  radio: boolean;
  masked: boolean;
  down: boolean;
  action?: StepMood;
  course?: boolean;
  place?: number;
}

export interface Cue { mood: Mood; intensity: number; night: boolean; level: number; variant: number; flavor?: Flavor }

const SILENT: Cue = { mood: 'silent', intensity: 0, night: false, level: 0, variant: 0 };

const RELEASE = 2.5;

export class Producer {
  override: number | null = null;
  overrideMood: Mood | null = null;
  private overrideFor: string | null = null;
  private overrideBound = false;

  cue: Cue = SILENT;
  holding = false;
  urgent = false;
  get counting() { return this.countdown > 0; }
  get clockLeft() { return this.given > 0 ? clamp(this.lastLeft / this.given) : 1; }
  ending = 0;
  private engaged = false;
  private yielded = false;
  private idle = 0;
  offers: (mood: Mood) => boolean = () => true;
  keep = true;
  private carry: Cue | null = null;
  private brawl = false;
  private racedFor: string | null = null;
  private counted = false;
  private run: string | null = null;
  private step: StepMood = null;
  private stepLeft = 0;
  private spared: string | null = null;
  private smooth = 0;
  private heat = 0;
  private timedFor: string | null = null;
  private given = 0;
  private lastLeft = 0;
  private leftFor: string | null = null;
  private countdown = 0;
  private countFor: string | null = null;
  private rest = 4;
  private playing = 0;
  private span = 70;
  private afterglow = 0;
  private variant: number;
  private rng: () => number;
  private exploreNight = false;

  constructor(rng: () => number) { this.rng = rng; this.variant = Math.floor(rng() * 1000); }

  setIntensity(v: number | null, mood?: Mood | null) {
    if (v === null || v === undefined) { this.override = null; this.overrideMood = null; this.overrideBound = false; return; }
    if (!Number.isFinite(v)) return;
    if (this.override === null) this.overrideBound = false;
    this.override = clamp(v);
    this.overrideMood = mood && mood in MOODS ? calmMood(mood) : null;
  }
  bind(id: string | null) { if (this.override !== null && !this.overrideBound) { this.overrideFor = id; this.overrideBound = true; } }
  activityEnded(id: string | undefined) {
    if (this.override !== null && (id === undefined || !this.overrideBound || this.overrideFor === id)) this.setIntensity(null);
    this.afterglow = 8; this.countdown = 0; this.timedFor = null; this.racedFor = null; this.step = null; this.spared = null;
  }
  stir(amount: number) { if (calmStir()) this.heat = Math.min(1, this.heat + amount); }
  count(go: boolean) { this.countdown = go ? 0 : 1.6; this.counted = true; if (go) this.countFor = null; }
  chose() { if (this.engaged && this.idle === 0) { this.yielded = true; this.holding = false; this.spared = this.run; } }

  wait(seconds: number) { this.afterglow = Math.max(this.afterglow, seconds); }
  hush(seconds: number) { this.afterglow = Math.max(this.afterglow, seconds); this.heat = 0; this.playing = 0; this.rest = Math.max(this.rest, 10); }

  update(dt: number, s: Situation): Cue {
    calmScene(s);
    const id = s.activity === null ? null : s.activityId ?? s.activity;
    if (this.override !== null) {
      if (!this.overrideBound) this.bind(id);
      else if (this.overrideFor !== null && id !== this.overrideFor) { this.setIntensity(null); }
    }
    this.heat = Math.max(0, this.heat - dt * 0.08);
    if (this.countdown > 0) { this.countFor ??= id; this.countdown -= dt; if (this.countFor !== id) { this.countdown = 0; this.countFor = null; } }
    this.afterglow = Math.max(0, this.afterglow - dt);
    if (this.counted) { this.counted = false; if (id !== null) this.racedFor = id; }
    this.run = id;
    if (this.spared !== id) this.spared = null;
    const prof = profileOf(s.activity ?? '');
    const seen = id === null || !prof.reads ? null : s.action ?? null;
    if (seen && seen !== 'away') { this.step = seen; this.stepLeft = 6; }
    else if (id === null || (seen !== 'away' && (this.stepLeft -= dt) <= 0)) this.step = null;
    let flavor: Flavor | undefined;

    let mood: Mood = 'explore', target = 0.2, level = 1, action = false;
    this.ending = 0;
    if (s.wanted > 0) {
      mood = 'chase'; action = true;
      const base = [0, 0.3, 0.48, 0.66, 0.84, 1][clamp(Math.round(s.wanted), 1, 5)];
      target = s.searching ? base * (0.6 - 0.25 * clamp(s.escape)) : s.pursuing ? base : base * 0.75;
      if (s.pursuing && s.driving) target += 0.05 * clamp(s.speed / 25);
    } else if (id !== null) {
      if (s.timeLeft !== undefined && Number.isFinite(s.timeLeft)) {
        this.timedFor = id;
        if (s.timeLeft > this.given || s.timeLeft > this.lastLeft + 1 || this.leftFor !== id) { this.given = Math.max(s.timeLeft, 1); this.leftFor = id; }
        this.lastLeft = s.timeLeft;
      }
      const beats = prof.style === 'beats', counted = this.racedFor === id;
      const clocked = prof.stepwise ? s.timeLeft !== undefined : this.timedFor === id || !!s.timed;
      const hunt = prof.style === 'hunt' || this.step === 'chase';
      const rush = prof.style === 'rush' || this.step === 'drive' || (counted && !prof.stepwise) || (!!s.course && !!prof.reads && !beats);
      flavor = prof.flavor;
      if (prof.style === 'own') mood = 'silent';
      else if (s.approach) { mood = 'quest'; target = 0.35; }
      else if (this.step === 'sneak' && !hunt) { mood = 'chase'; target = 0.3; }
      else if (rush || hunt || (prof.style !== 'calm' && (clocked || counted))) {
        mood = hunt ? 'chase' : 'drive'; action = rush || hunt;
        target = prof.base;
        if (!rush && !hunt && s.timeLeft === undefined && !counted) target = Math.min(target, 0.36);
        if (rush && prof.style !== 'rush') target = 0.62;
        if (hunt && prof.style !== 'hunt') target = 0.68;
        if (mood === 'chase' || (beats && rush)) flavor = undefined;
        target += 0.18 * clamp(s.progress);
        if ((s.place ?? 0) > 1) target += 0.06;
        target += (s.driving ? 0.08 * clamp(Math.abs(s.speed) / 25) : 0.05 * clamp(s.speed / 7));
        if (s.timeLeft !== undefined) {
          const left = clamp(s.timeLeft / this.given);
          target += 0.2 * clamp((0.6 - left) / 0.6) + (s.timeLeft < 15 ? 0.12 : 0);
        }
        if (prof.flavor === 'sport' && prof.stepwise) target = Math.min(target, prof.base + 0.2);
        if (this.countdown > 0) { target = 0.2; level = 0.8; }
      } else { mood = 'quest'; target = prof.style === 'calm' ? 0.4 : beats ? 0.5 : 0.6; if (beats) level = 0.85; }
    } else if (this.heat > 0.35 || (this.cue.mood === 'chase' && this.heat > 0.1 && this.brawl)) {
      mood = 'chase'; target = 0.2 + this.heat * 0.25;
    }
    this.brawl = mood === 'chase' && s.wanted <= 0 && id === null;

    if (this.override !== null) {
      const v = this.override;
      this.countdown = 0; level = 1;
      mood = this.overrideMood ?? (s.wanted > 0 || prof.style === 'hunt' ? 'chase' : v < 0.3 ? (id !== null ? 'quest' : 'explore') : 'drive');
      target = v;
      if (v === 0 && !this.overrideMood) mood = 'silent';
      action = mood === 'chase' || mood === 'drive';
      if (prof.style === 'beats' && s.wanted <= 0) {
        if (mood === 'chase' && this.step === 'drive') mood = 'drive';
        else if (mood === 'drive' && v <= 0.5 && this.step !== 'drive') action = false;
      }
      flavor = mood === 'chase' || (prof.style === 'beats' && action) ? undefined : prof.flavor;
    }

    mood = calmMood(mood);
    if (s.wanted > 0) flavor = undefined;
    if (action) { this.engaged = true; this.idle = 0; if (this.spared !== null) this.yielded = true; }
    else if (this.engaged && (this.idle += dt) > RELEASE) { this.engaged = this.yielded = false; this.idle = 0; }
    if (action && this.keep && !this.offers(mood)) this.yielded = true;
    this.holding = this.engaged && !this.yielded;
    if (this.holding && !action) {
      this.carry = id !== null && (this.cue.mood === 'chase' || this.cue.mood === 'drive') ? this.cue : null;
      if (this.carry && this.keep) { mood = this.carry.mood; target = Math.min(this.smooth, 0.45); level = this.carry.level; flavor = this.carry.flavor; }
      else if (this.keep || id === null) mood = 'silent';
    } else this.carry = null;
    this.urgent = action || (!!this.carry && this.keep);

    if (mood === 'explore' && this.override === null) {
      target = 0.15 + 0.2 * clamp(s.speed / (s.driving ? 20 : 6));
      if (this.cue.mood !== 'explore' && this.cue.mood !== 'silent') this.afterglow = Math.max(this.afterglow, 6);
      if (s.radio || this.afterglow > 0 || s.home) { mood = 'silent'; this.playing = 0; this.rest = Math.min(this.rest, 6); }
      else if (this.playing > 0) {
        this.playing += dt;
        if (this.playing > this.span) { this.playing = 0; this.rest = 45 + this.rng() * 50; mood = 'silent'; }
        else if (this.span - this.playing < 6) { level = clamp((this.span - this.playing) / 6, 0.15, 1); this.ending = (s.indoors ? 0.55 : 1) * (s.masked ? 0.25 : 1); }
      } else if ((this.rest -= dt) <= 0 && !s.masked && !s.indoors) {
        this.playing = 1e-3; this.span = 60 + this.rng() * 30; this.variant++; this.exploreNight = s.night > 0.5;
      } else mood = 'silent';
      if (s.indoors) level *= 0.55;
    } else if (mood === 'quest' && s.indoors) level = 0.75;

    if ((mood === 'explore' || mood === 'quest') && s.masked) level *= 0.25;

    if (s.down || s.radio) { mood = 'silent'; target = 0; }

    const changed = mood !== this.cue.mood;
    if (changed) {
      this.smooth = target;
      if (mood === 'chase' || mood === 'drive' || mood === 'quest') this.variant++;
      if (mood === 'explore' && this.override !== null) this.exploreNight = s.night > 0.5;
    } else if (target - this.smooth > 0.4) this.smooth = target;
    else this.smooth += (target - this.smooth) * Math.min(1, dt * (target > this.smooth ? 2 : 0.6));
    this.cue = mood === 'silent' ? SILENT : { mood, intensity: clamp(this.smooth), night: mood === 'explore' ? this.exploreNight : s.night > 0.5, level, variant: this.variant, ...(flavor ? { flavor } : {}) };
    return this.cue;
  }
}

const MOODS: Record<Mood, true> = { silent: true, explore: true, quest: true, drive: true, chase: true };

const CALLS = ['setIntensity', 'bind', 'activityEnded', 'stir', 'count', 'chose', 'hush'] as const;
type Calls = Record<string, (...a: unknown[]) => void>;

export function lead(plain: Plain, ours: Producer, s: Situation, owns: () => boolean, held: () => boolean, read: (s: Situation) => void, fail: (e: unknown) => void) {
  if (plain.override !== null) ours.setIntensity(plain.override, plain.overrideMood);
  const a = ours as unknown as Calls, b = plain as unknown as Calls;
  for (const k of CALLS) {
    const also = b[k].bind(plain);
    b[k] = (...args) => { also(...args); a[k](...args); };
  }
  const update = plain.update.bind(plain);
  plain.update = (dt: number, now: PlainSituation): PlainCue => {
    const theirs = update(dt, now);
    if (!owns()) return theirs;
    try {
      Object.assign(s, now);
      ours.keep = s.radio || held();
      read(s);
      const cue = ours.update(dt, s);
      plain.cue = cue; plain.holding = ours.holding;
      return cue;
    } catch (e) { fail(e); return theirs; }
  };
}
