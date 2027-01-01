import { clamp } from '../dsp.ts';
import { calmMood, calmScene, calmStir } from '../peaceful-audio/music.ts';

export type Mood = 'silent' | 'explore' | 'quest' | 'drive' | 'chase';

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
  action?: 'chase' | 'drive' | null;
}

export interface Cue { mood: Mood; intensity: number; night: boolean; level: number; variant: number }

const RACE = /(^|[_-])(race|racing|rally|sprint|dash|drift|stunt|trial|circuit|derby|rush)/i;
const PURSUIT = /(^|[_-])(chase|pursu|escape|getaway|heist|flee|manhunt|evade|fight|brawl)/i;
const CALM = /(^|[_-])(intro|tour|photo|collect|discover|explor|sightsee|relax)/i;

const SILENT: Cue = { mood: 'silent', intensity: 0, night: false, level: 0, variant: 0 };

export const isRace = (kind: string) => RACE.test(kind);
export const isPursuit = (kind: string) => PURSUIT.test(kind);

const HUNT_STEP = /^(chase|pursue|catch up (with|to)|stop (him|her|them|the (car|driver|van|truck|thief|suspect))|escape|lose (the (cops|police)|your tail|them)|shake (off|them)|get away|outrun|evade)\b/i;
const RACE_STEP = /^(race (to|against|him|her|them|back)|beat (him|her|them)\b.* to|win the race|finish (the race|first|ahead))\b/i;
export function actionStep(goal: string, progress = ''): 'chase' | 'drive' | null {
  const t = goal.trim(), p = progress.trim();
  if (HUNT_STEP.test(t) || /^(losing them|catching up)\b/i.test(p) || p === 'Get closer') return 'chase';
  return RACE_STEP.test(t) ? 'drive' : null;
}

const RELEASE = 2.5;

export class Director {
  override: number | null = null;
  overrideMood: Mood | null = null;
  private overrideFor: string | null = null;
  private overrideBound = false;

  cue: Cue = SILENT;
  holding = false;
  private engaged = false;
  private yielded = false;
  private idle = 0;
  private racedFor: string | null = null;
  private counted = false;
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
    this.afterglow = 8; this.countdown = 0; this.timedFor = null; this.racedFor = null;
  }
  stir(amount: number) { if (calmStir()) this.heat = Math.min(1, this.heat + amount); }
  count(go: boolean) { this.countdown = go ? 0 : 1.6; this.counted = true; if (go) this.countFor = null; }
  chose() { if (this.engaged && this.idle === 0) { this.yielded = true; this.holding = false; } }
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

    let mood: Mood = 'explore', target = 0.2, level = 1, action = false;
    const kind = s.activity ?? '';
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
      const timed = this.timedFor === id, race = isRace(kind) || this.racedFor === id || s.action === 'drive', hunt = isPursuit(kind) || s.action === 'chase';
      if (s.approach) { mood = 'quest'; target = 0.35; }
      else if (race || hunt || timed || s.timed) {
        mood = hunt ? 'chase' : 'drive'; action = race || hunt;
        target = race || hunt ? 0.68 : s.timeLeft === undefined ? 0.36 : 0.5;
        target += 0.18 * clamp(s.progress);
        target += (s.driving ? 0.08 * clamp(Math.abs(s.speed) / 25) : 0.05 * clamp(s.speed / 7));
        if (s.timeLeft !== undefined) {
          const left = clamp(s.timeLeft / this.given);
          target += 0.2 * clamp((0.6 - left) / 0.6) + (s.timeLeft < 15 ? 0.12 : 0);
        }
        if (this.countdown > 0) { target = 0.2; level = 0.8; }
      } else { mood = 'quest'; target = CALM.test(kind) ? 0.4 : 0.6; }
    } else if (this.heat > 0.35 || (this.cue.mood === 'chase' && this.heat > 0.1 && this.brawl)) {
      mood = 'chase'; target = 0.2 + this.heat * 0.25;
    }
    this.brawl = mood === 'chase' && s.wanted <= 0 && id === null;

    if (this.override !== null) {
      const v = this.override;
      this.countdown = 0; level = 1;
      mood = this.overrideMood ?? (s.wanted > 0 || isPursuit(kind) ? 'chase' : v < 0.3 ? (id !== null ? 'quest' : 'explore') : 'drive');
      target = v;
      if (v === 0 && !this.overrideMood) mood = 'silent';
      action = mood === 'chase' || mood === 'drive';
    }

    mood = calmMood(mood);
    if (action) { this.engaged = true; this.idle = 0; }
    else if (this.engaged && (this.idle += dt) > RELEASE) { this.engaged = this.yielded = false; this.idle = 0; }
    this.holding = this.engaged && !this.yielded;
    if (this.holding && !action) mood = 'silent';

    if (mood === 'explore' && this.override === null) {
      target = 0.15 + 0.2 * clamp(s.speed / (s.driving ? 20 : 6));
      if (this.cue.mood !== 'explore' && this.cue.mood !== 'silent') this.afterglow = Math.max(this.afterglow, 6);
      if (s.radio || this.afterglow > 0 || s.home) { mood = 'silent'; this.playing = 0; this.rest = Math.min(this.rest, 6); }
      else if (this.playing > 0) {
        this.playing += dt;
        if (this.playing > this.span) { this.playing = 0; this.rest = 45 + this.rng() * 50; mood = 'silent'; }
        else level = clamp((this.span - this.playing) / 6, 0.15, 1);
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
    this.cue = mood === 'silent' ? SILENT : { mood, intensity: clamp(this.smooth), night: mood === 'explore' ? this.exploreNight : s.night > 0.5, level, variant: this.variant };
    return this.cue;
  }
  private brawl = false;
}

const MOODS: Record<Mood, true> = { silent: true, explore: true, quest: true, drive: true, chase: true };
