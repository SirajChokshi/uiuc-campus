import type { Ctx, GameEvents } from '../../../core/types.ts';
import { clamp, mulberry } from '../dsp.ts';
import { hearing } from '../peaceful-audio/events.ts';
import { calmGenre, calmPack } from '../peaceful-audio/music.ts';
import type { Mixer } from '../mixer.ts';
import { ScoreSeat } from '../nsound/scoreseat.ts';
import { tierOf } from '../score/compose.ts';
import type { Cue as PlainCue, Director, Mood, Situation as PlainSituation } from '../score/director.ts';
import type { ScorePlayer } from '../score/player.ts';
import { produced } from '../score/rewards.ts';
import { Producer, lead, type Cue, type Situation } from './director.ts';
import { Feel, Passing, type Motion, type Stance, type Thrill, type Want } from './feel.ts';
import { actionStep, placeOf, profileOf, progressOf } from './kinds.ts';
import { readPack, type Files, type Genre, type Pack, type StingEvent } from './pack.ts';
import { LayerPlayer } from './player.ts';
import { Stings, type Context } from './stings.ts';
import { Store, inWorker, type Host } from './store.ts';

export interface AdaptiveDebug {
  cue: string; title: string; genre: string; intensity: number; thrill: number; layers: string[]; bar: number;
  thrills: number; stinger: string; failed: string[]; rejected: string[]; marks: { what: string; cue: string; at: number; off: number }[];
}

const SILENT: Cue = { mood: 'silent', intensity: 0, night: false, level: 0, variant: 0 };
const SILENT_WANT: Want = { genre: null, intensity: 0, level: 0, variant: 0, surge: false, searching: false };
const TAKEOVER = 0.6;
const PREFETCH = 12;

type Status = { readonly shake?: number; readonly help?: string; readonly sight?: number };

export function adaptive(ctx: Ctx, m: Mixer, fallback: ScorePlayer, director: Director, s: PlainSituation, held: () => boolean = () => true, host?: Host): ScorePlayer | Conductor {
  const files = ctx.assets as unknown as Files | undefined;
  if (!files?.entries?.size) return fallback;
  const pack = calmPack(readPack(files.entries.values()));
  if (!pack.cues.length && !pack.stings.length) return fallback;
  if (!host && typeof Worker === 'undefined') return fallback;
  const h = host ?? inWorker(m.ac.sampleRate);
  return h ? new Conductor(ctx, m, fallback, director, s, held, new Store(files, h, m.ac.sampleRate, () => m.ac.currentTime), pack) : fallback;
}

export class Conductor implements Pick<ScorePlayer, 'set' | 'pump' | 'info'> {
  readonly layers: LayerPlayer;
  private seat: ScoreSeat;
  readonly stings: Stings;
  readonly feel = new Feel();
  private ctx: Ctx;
  private m: Mixer;
  private old: ScorePlayer;
  readonly director: Producer;
  private held: () => boolean;
  private steps = 0;
  private s: Situation;
  private store: Store;
  private rejected: string[];
  private beat?: ReturnType<typeof setInterval>;
  private passing = new Passing();
  private readonly motion: Motion = { drift: 0, air: 0, boost: false, top: 0, pursuer: Infinity, arrest: 0 };
  private readonly stance: Stance = { urgent: false, counting: false, manual: false, clockLeft: 1 };
  private side: 'none' | 'old' | 'new' = 'none';
  private mood: Mood = 'silent';
  private dead = false;
  private time = 0;
  private ahead = PREFETCH;
  private thrills = 0;
  private seen: Context = { genre: null, cue: null };
  private seenAt = -Infinity;
  private started: Genre | null = null;
  private owned: () => boolean;

  constructor(ctx: Ctx, m: Mixer, old: ScorePlayer, plain: Director, given: PlainSituation, held: () => boolean, store: Store, pack: Pack) {
    const director = new Producer(ctx.rng?.('audio.adaptive') ?? mulberry(1));
    this.ctx = ctx; this.m = m; this.old = old; this.director = director; this.held = held; this.s = { ...given }; this.store = store; this.rejected = pack.rejected;
    this.layers = new LayerPlayer(m, store, pack.cues);
    this.seat = new ScoreSeat(m, this.layers.output);
    this.stings = new Stings(m, store, pack.stings, (e) => this.context(e));
    this.layers.mayClose = () => !this.stings.closing && !this.s.radio && !this.s.down && this.director.override === null;
    this.layers.covered = () => this.stings.covered;
    this.stings.hushed = this.owned = () => !this.dead && (store.proven || !store.bad.size) && pack.cues.some((c) => store.usable(c));
    director.offers = (mood) => !this.owned() || (mood !== 'chase' && mood !== 'drive') || this.layers.serves(mood);
    produced.timing = (name) => this.stings.upcoming(name);
    produced.silent = (name) => this.stings.silent(name);
    lead(plain, director, this.s, this.owned, held, (s) => this.read(s), (e) => this.fail(e));
    this.stings.onChime = () => this.kick('trick', 0.4);
    store.host.onfail = () => this.fail();
    if (typeof AudioContext !== 'undefined' && m.ac instanceof AudioContext) this.beat = setInterval(() => { if (!this.layers.idle && m.ac.state === 'running') this.layers.pump(); }, 150);
    this.listen();
  }

  pump(ahead?: number) { this.old.pump(ahead); this.layers.pump(); }

  private read(s: Situation) {
    const obj = this.ctx.services.activities?.objective ?? null, on = s.activity !== null;
    s.approach = !!obj && /starting grid|meeting point|head to the start|to start$/i.test(obj.text ?? '');
    if (on && this.steps <= 1) s.progress = progressOf(obj?.progress) ?? s.progress;
    s.action = on && obj ? actionStep(obj.text ?? '', obj.progress ?? '') : null;
    s.course = on && !!obj?.course?.length;
    s.place = on ? placeOf(obj?.progress) : 0;
  }

  set(cue: PlainCue, dt = 0.1) {
    this.time += dt;
    if (this.dead) { this.old.set(cue); return; }
    try { this.drive(cue, dt); } catch (e) { this.fail(e); this.old.set(cue); }
  }

  private fail(e?: unknown) {
    if (this.dead) return;
    if (e !== undefined) console.warn('[audio] layered score', e);
    this.dead = true; clearInterval(this.beat); this.layers.dispose(); this.stings.off = true;
  }

  private drive(cue: Cue, dt: number) {
    const d = this.director, st = this.stance;
    this.sense(cue);
    st.urgent = d.urgent; st.counting = d.counting; st.manual = d.override !== null; st.clockLeft = d.clockLeft;
    const w = this.feel.update(dt, cue, this.s, this.motion, st);
    w.ending = cue.mood === 'explore' ? d.ending : 0;
    if (w.genre) w.genre = calmGenre(w.genre);
    this.seat.update(dt, this.ctx.services.player?.vehicle, w.genre);
    const act = this.s.activity === null ? null : this.s.activityId ?? this.s.activity;
    this.layers.within(act);
    const piece = this.layers.find(w), own = this.owned();
    if (piece && w.genre) {
      if (this.side === 'none' && d.holding && this.held()) this.layers.crossIn(TAKEOVER);
      this.layers.set(w, dt);
      this.old.set(SILENT);
      this.side = 'new';
    } else if (cue.mood === 'silent' || own) {
      this.layers.set(w, dt); this.old.set(SILENT);
      this.side = 'none';
    } else {
      this.layers.set(SILENT_WANT, dt);
      this.old.set(cue);
      this.side = 'old';
    }
    this.mood = cue.mood;
    if (w.genre) {
      const turned = (piece?.id ?? null) !== this.seen.cue;
      this.seen.genre = w.genre; this.seen.cue = piece?.id ?? null; this.seenAt = this.time;
      if (turned && this.s.wanted > 0) this.stings.warm('escaped', 'busted');
    }
    if (this.time > this.ahead) { this.ahead = this.time + 10; this.lookAhead(w, cue.variant + 1); }
  }

  private lookAhead(w: Want, variant: number) {
    const s = this.s;
    if (s.down) return;
    this.stings.rest();
    if (s.wanted > 0) { this.layers.prepare('search', variant); this.stings.warm('spotted', 'escaped', 'busted'); }
    if (s.activity !== null) {
      this.stings.warm('unlock', 'fail', 'success', 'checkpoint', 'countdown', 'go');
      this.stings.fetch('big_success');
      if (s.approach) this.layers.prepare('drive', variant, profileOf(s.activity).flavor);
    }
    else if (!s.indoors) { if (w.genre !== 'chase') this.layers.prepare('chase', variant); this.stings.warm('unlock', 'start', 'spotted'); }
  }

  private sense(cue: Cue) {
    const S = this.ctx.services, me = S.player, v = me?.vehicle, o = this.motion, h = v?.handling;
    o.drift = h ? h.drift || 0 : (v?.slip ?? 0) * 0.7;
    o.air = h?.airborne ? h.airTime || 0 : 0;
    o.boost = !!h?.boosting;
    o.top = v ? v.topSpeed || 0 : 0;
    o.pursuer = Infinity; o.arrest = o.crowd = o.shake = o.sight = 0; o.sheltered = false;
    if (!me || cue.mood === 'silent') return;
    const p = me.position;
    if (this.s.wanted > 0 && p) {
      const pol = S.police, st = (pol as { status?: Status } | undefined)?.status, near = v ? 60 : 30;
      o.arrest = pol?.arrest || 0;
      const see = (u: { position: { x: number; z: number } }) => {
        const far = Math.hypot(u.position.x - p.x, u.position.z - p.z);
        o.pursuer = Math.min(o.pursuer, far); if (far < near) o.crowd!++;
      };
      for (const u of pol?.units ?? []) see(u);
      for (const u of pol?.officers ?? []) see(u);
      if (st) { o.shake = st.shake || 0; o.sight = st.sight || 0; o.sheltered = !!st.help; }
    }
    const all = S.vehicles?.all;
    if (v && all && v.position) { const k = this.passing.check(v, all, this.time); if (k > 0) this.kick('near_miss', k); }
  }

  private kick(kind: Thrill, k = 0.6) { this.thrills++; this.feel.kick(kind, k); }

  private context(e: StingEvent): Context {
    const now = this.time - this.seenAt < 10 ? this.seen : { genre: null, cue: null };
    if (e === 'start') return { genre: this.started ?? now.genre, cue: null };
    if (e === 'spotted' || e === 'escaped' || e === 'busted') return { genre: now.genre === 'search' ? 'search' : 'chase', cue: now.genre === 'chase' || now.genre === 'search' ? now.cue : null };
    if (e !== 'unlock' && (!now.genre || now.genre === 'roam' || now.genre === 'roam_night')) return { genre: this.started ?? now.genre, cue: now.cue };
    if (e === 'unlock' && !now.genre) return { genre: 'roam', cue: null };
    return now;
  }

  private listen() {
    const on = <K extends keyof GameEvents>(k: K, f: (e: GameEvents[K]) => void) => hearing(this.ctx.events).on(k, (e) => { try { f(e ?? ({} as GameEvents[K])); } catch {   } });
    const mine = (v: unknown) => !!v && v === this.ctx.services.player?.vehicle;
    on('vehicle:land', (e) => { if (mine(e.vehicle) && e.airTime > 0.45) this.kick('landing', clamp(e.airTime / 1.5, 0.3, 1)); });
    on('vehicle:crash', (e) => { if ((mine(e.vehicle) || mine(e.other)) && e.force > 6) this.kick('crash', clamp(e.force / 18)); });
    on('vehicle:enter', (e) => { if (e.stolen) { this.layers.prepare('chase', this.director.cue.variant + 1); this.stings.warm('spotted'); } });
    on('vehicle:weave', () => this.kick('near_miss', 0.4));
    on('traffic:react', (e) => { if (e.kind === 'nearMiss') this.kick('near_miss', 0.5); });
    on('ped:hit', (e) => { if (e.byPlayer && e.cause !== 'vehicle') this.kick('hit', 0.5); });
    on('activity:levelup', () => this.director.wait(11));
    on('police:tactic', (e) => { const t: string = e.tactic; this.kick('tactic', t === 'ram' || t === 'pit' ? 1 : t === 'intercept' ? 0.6 : 0.45); });
    on('police:level', (e) => { if (e.level > 0) { this.stings.warm('escaped', 'busted'); this.kick('tactic', 0.4); } });
    on('police:escaped', () => this.stings.ending('escaped'));
    on('police:busted', () => this.stings.ending('busted'));
    on('player:died', () => this.stings.ending('down'));
    on('activity:start', (e) => {
      const p = profileOf(e.activity?.kind ?? ''), g: Genre = calmGenre(p.style === 'hunt' ? 'chase' : p.style === 'rush' ? 'drive' : 'mission');
      this.started = g; this.steps = 0;
      if (p.style !== 'own') this.layers.prepare(g, this.director.cue.variant + 1, g === 'chase' ? undefined : p.flavor);
      this.stings.warm('start', 'checkpoint', 'countdown', 'go', 'unlock', 'fail', 'success', 'medal'); this.stings.fetch('big_success'); this.stings.ready();
    });
    on('activity:checkpoint', (e) => { if (e.total > 0) this.steps = e.total; if (e.index + 1 < e.total) { this.kick('checkpoint', 0.6); this.stings.stepped(); } });
    on('activity:end', (e) => {
      this.stings.ending(e.success ? 'success' : 'fail');
      if (!e.success) return;
      const style = profileOf(e.activity?.kind ?? '').style;
      if (e.medal === 'gold' || (!e.medal && !e.activity?.done && (style === 'beats' || style === 'rush' || style === 'hunt'))) this.stings.triumph();
    });
    on('activity:result', (e) => { if (e.medal === 'gold') this.stings.triumph(); });
  }

  get info() {
    const a = this.old.info, b = this.layers.info, mine = !this.dead && this.side === 'new';
    return { mood: (mine ? this.mood : a.mood) as Mood, tier: mine ? tierOf(this.feel.want.intensity) : a.tier, bars: a.bars + this.layers.bars, late: a.late + this.layers.late, chunks: a.chunks + b.chunks, bytes: a.bytes + b.bytes + this.stings.bytes };
  }

  debug(): AdaptiveDebug {
    const b = this.layers.info, r = (x: number) => Math.round(x * 100) / 100;
    return { cue: b.cue, title: b.title, genre: b.genre, intensity: r(this.feel.want.intensity), thrill: r(this.feel.thrill), layers: b.layers, bar: b.bar, thrills: this.thrills, stinger: this.stings.last, failed: this.dead ? ['decoder'] : [...this.store.bad], rejected: this.rejected, marks: this.layers.marks.slice(-8) };
  }
}
