import type { Ctx, GameEvents } from '../../../core/types.ts';
import { hearing } from '../peaceful-audio/events.ts';
import { calmScene } from '../peaceful-audio/music.ts';
import { adaptive, Conductor } from '../adaptive/index.ts';
import type { AudioService, ScoreDebug, StationInfo } from '../api.ts';
import { isOpenAir } from '../engines.ts';
import { SOUNDS, type SoundDef } from '../library.ts';
import type { Mixer } from '../mixer.ts';
import type { Radio } from '../radio.ts';
import { Checkout, spendingOf } from './checkout.ts';
import { Director, actionStep, type Situation } from './director.ts';
import { RadioOverlay } from './overlay.ts';
import { ScorePlayer } from './player.ts';
import { Shelf } from './tracks.ts';

export interface ScoreHost {
  service: AudioService; radio(): Radio | null; stations: readonly StationInfo[];
  retune?(): void;
}

const WARM = ['race_start', 'wanted', 'wanted_clear', 'checkpoint', 'collect', 'countdown', 'countdown_go', 'timer_tick'];

export class Score {
  readonly director: Director;
  private ctx: Ctx;
  private host: ScoreHost;
  private overlay: RadioOverlay;
  private player: ScorePlayer | Conductor | null = null;
  private m: Mixer | null = null;
  private till: Checkout | null = null;
  private paid: { amount: number; reason: string } | null = null;
  private acc = 0;
  private errors = 0;
  private tv = false;
  private progress = 0;
  private startedId: string | null = null;
  private runKind: string | null = null;
  private settled = 0;
  private held: string | null = null;
  private shifting = false;
  private readonly s: Situation = { wanted: 0, pursuing: false, searching: false, escape: 0, activity: null, approach: false, progress: 0, speed: 0, driving: false, night: 0, indoors: false, home: false, radio: false, masked: false, down: false };

  constructor(ctx: Ctx, host: ScoreHost) {
    this.ctx = ctx; this.host = host;
    this.director = new Director(ctx.rng('audio.score'));
    this.overlay = new RadioOverlay(ctx.ui, host.stations);
    const svc = host.service, play = svc.play.bind(svc);
    svc.setIntensity = (v, mood) => this.guard(() => {
      this.director.setIntensity(v, mood);
      if (this.director.override !== null) this.director.bind(this.running());
    });
    svc.play = (name, opts) => { this.guard(() => this.cued(name)); play(name, opts); };
    const setStation = svc.setStation?.bind(svc), nextStation = svc.nextStation?.bind(svc);
    if (setStation) svc.setStation = (id) => { this.guard(() => { if (id === null || host.stations.some((s) => s.id === id || s.name === id)) this.choose(); }); setStation(id); };
    if (nextStation) svc.nextStation = () => { const back = this.held; this.guard(() => this.choose()); if (back) setStation(back); else nextStation(); };
  }

  private choose() { this.held = null; this.director.chose(); }

  admit(dial: string | null): string | null {
    this.held = this.guard(() => {
      if (!this.shifting && this.player && (this.m!.ac as AudioContext).state === 'running' && this.sense()) this.director.update(0, this.s);
      return this.director.holding && this.player ? dial : null;
    }) ?? null;
    return this.held ? null : dial;
  }

  private guard<T>(f: () => T): T | undefined { try { return f(); } catch (e) { if (this.errors++ < 3) console.warn('[audio] score', e); return undefined; } }
  private on<K extends keyof GameEvents>(k: K, f: (e: GameEvents[K]) => void) { hearing(this.ctx.events).on(k, (e) => this.guard(() => f(e ?? ({} as GameEvents[K])))); }

  private running() {
    const a = this.ctx.services.activities?.active;
    return a === undefined ? this.startedId : a?.id ?? a?.kind ?? null;
  }

  private cued(name: string) {
    if (name === 'countdown' || name === 'tick') this.director.count(false);
    else if (name === 'countdown_go' || name === 'go') this.director.count(true);
  }

  attach(m: Mixer) {
    this.guard(() => {
      this.m = m;
      this.player = adaptive(this.ctx, m, new ScorePlayer(m, this.ctx.config.quality === 'low'), this.director, this.s, () => this.held !== null);
      const shelf = new Shelf(this.ctx.assets, this.ctx.config.quality === 'low' ? 24000 : 32000, m.ac);
      if (shelf.stations.size) this.host.radio()?.setShelf(shelf);
      m.clips = this.till = new Checkout(m, m.clips, this.ctx.rng('audio.checkout'));
      m.prewarm(WARM.map((n) => SOUNDS.get(n)).filter((d): d is SoundDef => !!d));
    });
  }

  start() {
    this.guard(() => {
      const d = this.director;
      this.on('activity:start', (e) => { this.startedId = e.activity?.id ?? null; this.runKind = e.activity?.kind ?? 'activity'; this.progress = 0; this.settled = 0.4; });
      this.on('activity:end', (e) => { d.activityEnded(e.activity?.id); this.startedId = this.runKind = null; });
      this.on('activity:checkpoint', (e) => { if (e.total > 0) this.progress = (e.index + 1) / e.total; });
      this.on('ped:hit', (e) => { if (e.byPlayer && e.cause !== 'vehicle' && this.ctx.services.player?.mode === 'foot') d.stir(0.25); });
      this.on('player:died', () => { d.setIntensity(null); d.hush(10); this.tv = false; });
      this.on('police:busted', () => { d.setIntensity(null); d.hush(12); });
      this.on('police:escaped', () => d.hush(8));
      this.on('money:change', (e) => {
        if (!(e.delta < 0)) return;
        this.paid = { amount: -e.delta, reason: e.reason ?? '' };
        this.till?.spent(spendingOf(this.paid.amount, this.paid.reason));
      });
      this.on('shop:purchase', (e) => {
        if (!this.paid) return;
        const shop = this.ctx.services.activities?.shops?.find((q) => q.id === e.businessId);
        if (shop) this.till?.spent(spendingOf(this.paid.amount, '', shop.kind));
      });
      this.on('home:media', (e) => { if (e.kind === 'tv') this.tv = !!e.channel; });
    });
  }

  tuned(id: string | null, chosen: boolean) {
    this.guard(() => {
      const st = this.host.stations.find((x) => x.id === id) ?? null;
      if (!chosen && (!st || this.shifting)) { if (!this.shifting) this.held = null; this.overlay.hide(); return; }
      const pl = this.ctx.services.player;
      if (chosen && !(pl?.vehicle && !isOpenAir(pl.vehicle))) return;
      this.overlay.show(st, this.host.radio()?.title || null);
    });
  }

  update(dt: number) {
    if (this.overlay.visible) this.guard(() => this.overlay.update(dt, this.host.radio()?.title || null, !!this.ctx.state.paused || this.ctx.input.blocked));
    const m = this.m;
    if (!m || !this.player) return;
    if (dt <= 0) { if ((m.ac as AudioContext).state === 'running') this.guard(() => this.player!.pump()); return; }
    this.acc += dt; this.settled -= dt;
    if (this.acc < 0.1) return;
    const step = this.acc; this.acc = 0;
    if ((m.ac as AudioContext).state !== 'running') return;
    this.guard(() => this.tick(step));
  }

  private sense() {
    const S = this.ctx.services, me = S.player, s = this.s;
    if (!me) return false;
    const pol = S.police, act = S.activities, obj = act?.objective ?? null;
    s.wanted = pol?.level || 0; s.searching = !!pol?.searching; s.pursuing = pol?.pursuing ?? !s.searching; s.escape = pol?.escape || 0;
    const a = act?.active;
    const on = a === undefined ? (this.runKind !== null && (!act || !!obj || this.settled > 0)) : !!a;
    s.activity = on ? a?.kind || this.runKind || 'activity' : null;
    s.activityId = on ? a?.id ?? this.startedId ?? undefined : undefined;
    s.approach = !!obj && /starting grid|meeting point|head to the start/i.test(obj.text ?? '');
    s.timeLeft = typeof obj?.timeLeft === 'number' && Number.isFinite(obj.timeLeft) ? obj.timeLeft : undefined;
    s.timed = !!(a as { timed?: boolean } | null | undefined)?.timed;
    s.progress = this.progress;
    s.action = on && obj ? actionStep(obj.text ?? '', obj.progress ?? '') : null;
    const v = me.vehicle;
    s.driving = !!v; s.speed = Math.abs(v ? v.speed || 0 : Math.hypot(me.velocity?.x || 0, me.velocity?.z || 0));
    s.night = S.env?.night || 0;
    s.home = !!S.homes?.current;
    s.indoors = s.home || !!S.interiors?.inside;
    s.radio = this.host.service.station !== null;
    s.down = !!me.dead || this.ctx.state.health <= 0;
    calmScene(s);
    let masked = this.tv && s.home;
    if (!masked) for (const x of this.m!.voices) if ((x.name === 'chimes_concert' || x.name === 'bell') && (!x.pos || this.m!.dist(x.pos) < 350)) { masked = true; break; }
    s.masked = masked;
    return true;
  }

  private tick(dt: number) {
    const s = this.s;
    if (!this.sense()) return;
    let cue = this.director.update(dt, s);
    if (this.director.holding ? s.radio : this.held !== null) {
      this.shifting = true;
      this.host.radio()?.blend(true);
      try { this.host.retune?.(); } finally { this.shifting = false; this.host.radio()?.blend(false); }
      if (!this.director.holding) this.held = null;
      s.radio = this.host.service.station !== null;
      cue = this.director.update(0, s);
    }
    if (this.settled > 0 && s.activity !== null && s.timeLeft === undefined && !s.wanted && this.director.override === null && !s.radio) { this.player!.pump(); return; }
    if (this.player instanceof Conductor) this.player.set(cue, dt); else this.player!.set(cue);
  }

  debug(): ScoreDebug | undefined { return this.guard(() => this.info()); }
  private info(): ScoreDebug {
    const c = this.director.cue, i = this.player?.info;
    const r = this.host.radio();
    return { paid: this.till?.last ?? '', held: this.held !== null, aired: r ? [...r.aired] : [], radioBytes: r?.bytes ?? 0, mood: i?.mood ?? 'silent', intensity: Math.round(c.intensity * 100) / 100, tier: i?.tier ?? -1, manual: this.director.override !== null, errors: this.errors, bars: i?.bars ?? 0, late: i?.late ?? 0, chunks: i?.chunks ?? 0, bytes: i?.bytes ?? 0, readout: this.overlay.visible, ...(this.player instanceof Conductor ? { adaptive: this.player.debug() } : {}) };
  }
}
