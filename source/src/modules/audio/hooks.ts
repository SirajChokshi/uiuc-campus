import { underfoot } from '../../core/paved-floors.ts';
import { allows } from '../../core/peaceful.ts';
import { friendlyNow } from './peaceful-audio/friendly.ts';
import { hearing } from './peaceful-audio/events.ts';
import { guardQueue } from './peaceful-audio/guard.ts';
import { BINDINGS } from '../../core/input.ts';
import { indoorFloor } from './nsound/floors.ts';
import { ringArea } from '../../core/geo.ts';
import { Passages } from './nsound/passages.ts';
import type { V3 } from '../../core/physics.ts';
import { keepHours } from './nsound/hours.ts';
import type { Ctx, GameEvents, Quality } from '../../core/types.ts';
import type { InteriorLayout, InteriorRoom } from '../interiors/api.ts';
import { unfail } from './nsound/swaps.ts';
import type { Vehicle } from '../vehicles/api.ts';
import { Action } from './action/index.ts';
import { enqueue, MOST_HELD, MOST_QUEUED } from './backlog.ts';
import { pedalOf } from './nfurn/pull.ts';
import { crashLevel } from './action/model.ts';
import { Ambience } from './ambience.ts';
import { fitCarDoors } from './entry-jackfeel/doorless.ts';
import { dropForcedLatch } from './entry-jackfeel/forcing.ts';
import { airflowFor } from './nroad/airflow.ts';
import { Layers, layReels } from './action/layers.ts';
import { followClimb } from './bugenter/climbsound.ts';
import { CHIME_RANGE, CONCERT_AT, ringChimes, ringConcert } from './chimes.ts';
import { routeCue } from './nsound/arrival.ts';
import { clamp, smoothstep, type Rng } from './dsp.ts';
import { holdHorn, readyHorn } from './ncol1/horn.ts';
import { Rewards } from './score/rewards.ts';
import { treadSkids } from './nport2/tread.ts';
import { Engines, hornOf, isCart, isElectric, isEmergency, isHeavy, isMoped, isOpen, isOpenAir } from './engines.ts';
import { turnedBack, watchTurnBack } from './nsound/turnback.ts';
import { SOUNDS, familyOf, surfaceOf, type SoundDef, type Surface } from './library.ts';
import type { Loop, Mixer, PlayOpts, Voice } from './mixer.ts';
import { roomProfile } from './nsound/rooms.ts';
import { crashSeverity, defaultFloor, doppler, indoorProfile, type IndoorProfile, type Surroundings } from './model.ts';
import { linkPropFx } from './propfxaudio/index.ts';
import { Places, findCrosswalk, findTower } from './surroundings.ts';
import { fitDoorways } from './nsound/doorways.ts';
import { cabSound } from './entry-jackfeel/cabsound.ts';
import { Director } from './space/director.ts';
import { coverFor } from './nroad/cover.ts';
import { spacing, spoken } from './recorded/voice.ts';
import type { Gender } from '../characters/api.ts';
import { asked, heroSpeaker, lineSpeaker, speakerOf, unnamed } from './voice/speakers.ts';

export const LIMITS: Record<Quality, { voices: number; engines: number; sirens: number; reverb: boolean; hrtf: boolean }> = {
  low: { voices: 20, engines: 3, sirens: 2, reverb: false, hrtf: false },
  medium: { voices: 28, engines: 5, sirens: 2, reverb: true, hrtf: false },
  high: { voices: 40, engines: 7, sirens: 3, reverb: true, hrtf: true },
  ultra: { voices: 56, engines: 10, sirens: 4, reverb: true, hrtf: true },
};

const HOOK_WINS = new Set(['door', 'car_door', 'start', 'money', 'hit', 'crash', 'horn', 'bus', 'stinger', 'swing', 'cue', 'collect', 'land', 'jump']);
const hornPitch = (v: Vehicle) => 0.92 + (((v.id * 7919) % 9) + 9) % 9 * 0.02 + (v.kind === 'pickup' || v.kind === 'suv' ? -0.08 : isCart(v) ? -0.4 : 0);
const doorFor = (kind = '') => (/dorm|house|residential/.test(kind) ? 'door' : 'door_heavy');
interface Queued { fam: string; def: SoundDef; o: PlayOpts }
export function shadowsVehicle(ctx: Ctx, name: string, at?: V3) {
  if (!at && treadSkids(ctx, name)) return true;
  if (!at || !/^(siren|skid|engine_)/.test(name)) return false;
  const near = ctx.services.vehicles?.near(at.x, at.z, 2.5) ?? [];
  return near.some((v) => (name.startsWith('siren') ? v.siren : v.driver !== 'none'));
}
const up = (p: V3, h = 1): V3 => ({ x: p.x, y: p.y + h, z: p.z });

export class Hooks {
  readonly amb: Ambience;
  readonly engines: Engines;
  readonly action: Action;
  private layers: Layers | null = null;
  readonly env: Surroundings = { night: 0, hour: 12, weather: 'clear', crowd: 0, traffic: 0, green: 0, urban: 0, water: 0, works: 0, indoor: null };

  private ctx: Ctx;
  private m: Mixer;
  private rng: Rng;
  private queue: Queued[] = [];
  private held: Queued[] = [];
  private lastAuto = new Map<string, number>();
  private lastManual = new Map<string, number>();
  private places: Places | null = null;
  private tower: V3 | null = null;
  private scanT = 0;
  private lastCrash = new Map<number, number>();
  private combo = 0;
  private attackT = -9;
  readonly rewards = new Rewards(() => this.ctx.time);
  private wanted = 0;
  private hour = -1;
  private chimes: Voice[] = [];
  private horn: Loop | null = null;
  private hornT = 0;
  private fountain: { id: string; loop: Loop } | null = null;
  private crosswalk: { id: string; loop: Loop } | null = null;
  private passages = new Passages();
  private insideKey: unknown[] = [];
  private indoor: IndoorProfile | null = null;
  private blocked = false;
  private objTick = -1;
  private beatT = 0;
  private health = 100;
  private ride: Vehicle | null = null;
  private chatted = -9;
  private loose = 0.5;
  private warned = 0;

  constructor(ctx: Ctx, m: Mixer) {
    this.ctx = ctx; this.m = m; this.rng = ctx.rng('audio');
    this.amb = new Ambience(m, ctx.rng('audio.ambience'));
    this.guard(() => { this.amb.space = new Director(ctx, m, ctx.rng('audio.space')); });
    this.guard(() => layReels(m, ctx.assets));
    this.engines = new Engines(m, (n, o) => this.auto(n, o));
    airflowFor(m, ctx);
    this.action = new Action(ctx, m, this.engines, (n, o) => this.auto(n, o), (n) => this.surface(n), (f) => this.guard(f));
    if (this.amb.space) this.amb.space.seated = () => this.action.view === 'cabin';
    if (this.amb.space) this.amb.space.ear = this.engines.ear;
    const l = LIMITS[ctx.config.quality] ?? LIMITS.high;
    this.engines.max = l.engines; this.engines.maxSirens = l.sirens;
    m.onFault = (e) => this.guard(() => { throw e; });
    this.guard(() => { this.layers = new Layers(ctx, m, this.engines, (n, o) => this.auto(n, o), () => this.surface(), (f) => this.guard(f), this.queue, () => this.held); });
    guardQueue(this);
    if (this.amb.space) this.guard(() => { this.amb.space!.cover = coverFor(ctx, m, this.engines.ear); });
    this.bind();
    linkPropFx(ctx, m, () => this.engines.ear.cabin);
  }

  private guard(f: () => void) {
    try { f(); } catch (e) { if (this.warned++ < 3) console.warn('[audio]', e); }
  }
  get errors() { return this.warned; }
  private on<K extends keyof GameEvents>(k: K, f: (p: GameEvents[K]) => void) { for (const n of k === 'ped:hit' ? [k, 'ped:struck' as K] : [k]) hearing(this.ctx.events).on(n, (p) => this.guard(() => f(p ?? ({} as GameEvents[K])))); }

  request(def: SoundDef, o: PlayOpts) {
    let took = false;
    if (this.layers) { this.guard(() => { took = this.layers!.request(def, o); }); if (took) return; }
    if (this.action.request(def, o)) return;
    const fam = familyOf(def.name), now = this.m.ac.currentTime;
    this.passages.heard(def.name, !!o.at, !!this.s.interiors?.inside, this.ctx.time);
    if (HOOK_WINS.has(fam) || fam === 'ui' || (def.name === 'bell' && o.at)) {
      if (fam !== 'ui' && now - (this.lastAuto.get(fam) ?? -9) < 0.25) return;
      enqueue(this.held, { fam, def, o }, MOST_HELD);
      return;
    }
    this.lastManual.set(fam, now);
    this.m.play(def, o);
    if (def.name === 'elevator_ding' && this.s.interiors?.inside) this.auto('elevator_door', { ...o, delay: 0.3 });
  }

  private dropStandIns(names: string[], p: V3, r = 4) {
    this.held = this.held.filter((q) => !(q.o.at && names.includes(q.def.name) && Math.hypot(q.o.at.x - p.x, q.o.at.z - p.z) < r));
  }
  auto(name: string, o: PlayOpts = {}) { const def = SOUNDS.get(name); if (def) enqueue(this.queue, { fam: familyOf(name), def, o }, MOST_QUEUED); }
  private flush() {
    try { this.drain(); } finally { this.queue.length = this.held.length = 0; }
  }
  private drain() {
    this.guard(() => this.action.settle(this.queue));
    const now = this.m.ac.currentTime;
    if (this.layers) this.guard(() => { dropForcedLatch(this.ctx, this.queue); this.layers!.settle(this.queue, this.held); });
    const explicit = this.held.some((q) => q.fam === 'ui' && !/^(click|tab|toggle)$/.test(q.def.name));
    const panel = explicit || this.queue.some((q) => q.fam === 'ui' && q.def.name !== 'click');
    this.guard(() => this.rewards.arrange(this.held, this.queue, now));
    const stinger = this.queue.some((q) => q.fam === 'stinger');
    this.guard(() => followClimb(this.ctx, this.queue, this.held, this.engines));
    this.guard(() => fitCarDoors(this.ctx, this.queue));
    this.guard(() => cabSound(this.ctx, this.queue, this.m));
    const grave = this.queue.some((q) => q.def.name === 'death' || q.def.name === 'busted');
    if (grave) this.queue.sort((a, b) => +(a.def.name === 'activity_fail') - +(b.def.name === 'activity_fail'));
    this.guard(() => fitDoorways(this, this.ctx, this.m, this.queue, this.held, () => this.surface(), (k, f) => this.on(k, f)));
    let covered = false;
    for (const q of this.held) {
      if (q.fam === 'ui') { if (panel && /^(click|tab)$/.test(q.def.name)) continue; covered = true; }
      else {
        const twin = this.queue.find((a) => a.fam === q.fam);
        if (twin) { if (Number.isFinite(q.o.volume)) twin.o = { ...twin.o, volume: (twin.o.volume ?? 1) * clamp(q.o.volume!, 0.7, 1.2) }; continue; }
      }
      this.guard(() => this.m.play(q.def, q.o));
    }
    for (const q of this.queue) {
      if ((covered && q.fam === 'ui') || now - (this.lastManual.get(q.fam) ?? -9) < 0.4) continue;
      if (stinger && (q.fam === 'cue' || (q.def.name === 'activity_fail' && grave))) continue;
      const o = stinger && q.fam === 'money' ? { ...q.o, delay: 0.9, volume: 0.7 } : q.o;
      this.guard(() => { if (this.m.play(q.def, o)) this.lastAuto.set(q.fam, now); });
    }
  }

  private get s() { return this.ctx.services; }
  private get me() { return this.s.player; }
  private from(p: V3, self = false): PlayOpts { return self ? {} : { at: p, outside: !this.indoor || !this.within(p) }; }
  private within(p: V3) { const b = this.s.interiors?.inside?.building; return !!b && this.ctx.geo.buildingAt(p.x, p.z) === b; }
  private isMine(v?: Vehicle | null) { return !!v && v === this.me?.vehicle; }

  private surface(name?: string): Surface {
    const inside = this.s.interiors?.inside, p = this.me.position;
    if (!inside && this.indoor) return 'carpet';
    if (inside) {
      const room: InteriorRoom | null = inside.room, finish = room?.finish;
      const given = room?.floorMaterial || (finish && (inside.interior as InteriorLayout).finishes?.[finish]?.floor);
      if (given) return indoorFloor(name, given, surfaceOf);
      if (name && name !== 'floor_tile') { const s = surfaceOf(name); if (s && s !== 'grass') return s; }
      const kind = (room && this.s.interiors.room?.(room.id)?.kind) || '';
      return surfaceOf(defaultFloor(`${room?.kind ?? ''} ${inside.interior?.kind ?? inside.building?.kind ?? ''}`, kind)) ?? 'tile';
    }
    const under = surfaceOf(name) ? name : this.s.world?.surfaceAt(p.x, p.z);
    let s = surfaceOf(this.s.homes?.footing?.(p.x, p.y, p.z, under) ?? under);
    if (!s) { const r = this.ctx.geo.nearestRoad(p.x, p.z, 12, () => true); s = r && r.dist < r.road.width / 2 ? (surfaceOf(r.road.surface) ?? 'concrete') : 'grass'; }
    const snow = this.s.env?.snow ?? (this.env.weather === 'snow' ? 1 : 0);
    if (snow > 0.4 && /grass|dirt|gravel|sand|leaves/.test(s)) s = 'snow';
    return s;
  }

  private bind() {
    const ctx = this.ctx;
    this.on('ped:say', (e) => {
      if (this.m.takes?.tuning('chatter')) {
        if (!e.text || e.kind === 'pain' || ctx.time - this.chatted < spacing(e.kind, this.loose) || this.m.dist(e) > 30) return;
        this.chatted = ctx.time; this.loose = this.rng();
        const { name, ...o } = spoken(e.text, e.kind, lineSpeaker(ctx.services, e, e, e.ped?.id ?? e.name ?? Math.floor(this.rng() * 64)), this.rng());
        this.auto(name, { ...this.from(e), ...o });
        return;
      }
      if (!e.text || e.kind === 'pain' || ctx.time - this.chatted < 0.8 || this.m.dist(e) > 30) return;
      this.chatted = ctx.time;
      const id = e.ped?.id ?? Math.floor(this.rng() * 8), who = lineSpeaker(ctx.services, e, e, e.ped?.id ?? e.name ?? id);
      const loud = e.kind === 'panic' || e.kind === 'annoyed';
      this.auto(e.kind === 'panic' && id % 3 === 0 ? 'scream' : 'chatter', { ...this.from(e), volume: loud ? 1.3 : e.kind === 'chatter' ? 0.5 : 0.9, ...who });
    });
    this.amb.externalThunder = !!this.s.env?.uniforms;
    this.blocked = ctx.input.blocked;
    this.wanted = allows('police') ? this.s.police?.level ?? 0 : 0; this.health = ctx.state.health;

    this.on('player:jump', () => this.auto('jump'));
    this.on('player:land', (e) => {
      const s = this.surface(e.surface), k = clamp((e.speed || 4) / 10, 0.3, 1.4);
      if (s === 'water') this.auto('splash_big', { volume: k });
      else { this.auto('land', { volume: k }); this.auto(`step_${s}`, { volume: 1.3 }); }
    });
    this.on('player:attack', (e) => { this.combo = e.combo ?? 0; this.attackT = ctx.time; this.auto('swing', { volume: 0.8 + this.combo * 0.15, pitch: 1.05 - this.combo * 0.08 }); });
    this.on('ped:hit', (e) => {
      const at = Number.isFinite(e.x) ? e : e.ped?.position;
      if (!at) return;
      const byCar = e.cause ? e.cause === 'vehicle' : e.byPlayer && this.me?.mode === 'drive';
      if (byCar && (e.speed ?? 10) < 3) { this.auto('impact_soft', this.from(up(at), e.byPlayer)); return; }
      const name = byCar ? 'crash_body' : e.byPlayer && this.combo >= 2 && ctx.time - this.attackT < 0.6 ? 'punch_heavy' : 'punch';
      this.auto(name, this.from(up(at, 1.2), e.byPlayer));
      this.auto('grunt', { ...this.from(up(at, 1.6)), delay: 0.04, ...speakerOf(ctx.services, e, at, e.ped?.id ?? 0) });
      if (byCar) this.auto('body_fall', { ...this.from(at), delay: 0.6 });
    });
    this.on('player:damaged', (e) => { if ((e.amount ?? 1) >= 1 && !/drown|fire|burn/i.test(e.source ?? '')) this.auto('hurt', { volume: 0.6 + clamp(e.amount / 30) * 0.5, ...heroSpeaker(ctx.services) }); });
    this.on('player:died', () => { this.quietT = ctx.time; this.setTv(null); this.auto('death'); });
    this.on('player:respawn', () => this.auto('heal', { volume: 0.7 }));
    this.on('player:teleport', () => { this.scanT = 0; });

    const generic = ['door', 'click', 'car_door', 'car_door_open'];
    watchTurnBack(ctx);
    this.on('vehicle:wrecked', ({ vehicle: v }) => { if (v && !isOpenAir(v)) this.auto('glass_break', { ...this.from(up(v.position), this.isMine(v)), delay: 0.1 }); });
    this.on('vehicle:siren', ({ vehicle: v, on }) => { if (this.isMine(v)) this.auto(on && (allows('police') || friendlyNow() === 'rescue') ? 'siren_blip' : 'light_switch', { volume: 0.5 }); });
    this.on('vehicle:enter', ({ vehicle: v, stolen }) => {
      if (!v) return;
      this.dropStandIns(generic, v.position);
      if (v.kind === 'bike') return this.auto('bike_mount');
      if (isMoped(v)) {
        this.auto('bike_mount', { volume: 0.6 });
        if (!stolen) { this.auto('engine_start_small', { delay: 0.3 }); this.engines.delayStart(0.9); }
        return;
      }
      if (isCart(v)) return this.auto('bike_mount', { volume: 0.6, pitch: 0.8 });
      if (v.kind === 'scooter') return this.auto('scooter_on');
      if (v.kind === 'bus') return;
      this.auto('car_door_open'); this.auto('car_door', { delay: 0.5 });
      if (!stolen && !isElectric(v)) {
        const sport = v.kind === 'sports';
        this.auto(isHeavy(v.kind) ? 'engine_start_heavy' : sport ? 'engine_start_sport' : 'engine_start', { delay: 0.75 });
        this.engines.delayStart(1.4);
      }
    });
    this.on('vehicle:exit', ({ vehicle: v }) => {
      if (v) this.dropStandIns(generic, v.position);
      if (turnedBack(ctx, v, this.queue, this.engines)) return;
      if (!v || v.kind === 'bus') return;
      if (isMoped(v) && Math.abs(v.speed) < 2) this.auto('engine_stop', { volume: 0.6, pitch: 1.6 });
      if (isOpenAir(v)) return this.auto('bike_mount', { volume: 0.7 });
      if (Math.abs(v.speed) < 2 && !isElectric(v)) this.auto(v.kind === 'sports' ? 'engine_stop_sport' : 'engine_stop', { volume: 0.8 });
      this.auto('car_door_open'); this.auto('car_door', { delay: 0.6 });
    });
    this.on('vehicle:horn', ({ vehicle: v }) => {
      if (!v) return;
      this.dropStandIns(['bell', 'horn'], v.position);
      if (this.isMine(v) && this.me.mode === 'drive' && (ctx.input.held('horn') || this.horn)) return;
      const base = hornOf(v), name = base === 'horn' && this.rng() < 0.35 ? 'horn_double' : base;
      this.auto(name, { ...this.from(up(v.position), this.isMine(v)), pitch: hornPitch(v) });
    });
    this.on('vehicle:crash', (e) => {
      const v = e.vehicle;
      if (!v) return;
      const at = Number.isFinite(e.x) ? { x: e.x, y: e.y, z: e.z } : v.position;
      this.dropStandIns(['crash'], at, 10);
      if (ctx.time - (this.lastCrash.get(v.id) ?? -9) < 0.25 && !e.weighed?.harder) return;
      if (this.lastCrash.size > 200) this.lastCrash.clear();
      this.lastCrash.set(v.id, ctx.time); if (e.other) this.lastCrash.set(e.other.id, ctx.time);
      const k = Math.max(0.05, crashSeverity(e.force));
      const mine = this.isMine(v) || this.isMine(e.other), o = this.from(up(at, 0.6), mine);
      if (!(Math.abs(e.force) > 0)) return;
      const name = isOpen(v.kind) ? 'crash_bike' : k > 0.7 ? 'crash_heavy' : k > 0.25 ? 'crash' : 'crash_light';
      this.auto(name, { ...o, volume: name === 'crash_bike' ? 0.6 + k * 0.5 : crashLevel(k) });
    });

    const busAt = (v: Vehicle) => this.s.transit?.riding?.vehicle === v || this.isMine(v);
    this.on('transit:board', () => this.auto('fare_beep', { delay: 0.4 }));
    this.on('transit:request', (e) => { if (e.stop) this.auto('bus_chime'); });
    this.on('transit:arrive', ({ bus }) => {
      const v = bus?.vehicle;
      if (!v) return;
      const o = this.from(up(v.position), busAt(v));
      this.auto('bus_door', o);
      if (this.me?.mode === 'foot' && this.m.dist(v.position) < 30 && this.rng() < 0.4) this.auto('bus_kneel', { ...o, volume: 0.6, delay: 0.3 });
    });
    this.on('transit:depart', ({ bus }) => {
      const v = bus?.vehicle;
      if (!v) return;
      const o = this.from(up(v.position), busAt(v));
      this.auto('bus_door_close', { ...o });
      this.auto('bus_brake', { ...o, delay: 0.8, volume: 0.7 });
    });

    this.on('interior:enter', (e) => { this.scanT = 0; if (!this.passages.entered(ctx.time)) this.auto(doorFor(e.building?.kind)); });
    this.on('player:teleport', () => { this.passages.moved(); });
    this.on('interior:exit', (e) => { this.scanT = 0; if (!this.passages.left(ctx.time) && ctx.time - this.quietT > 8) this.auto(doorFor(e.building?.kind)); });
    this.on('interior:room', (e) => { if (e.room && /elevator|lift/i.test(e.room.kind ?? '')) this.auto('elevator_ding'); });
    this.on('home:enter', () => { this.scanT = 0; if (ctx.time - this.quietT > 8 && ctx.time > 2) this.auto('home', { volume: 0.7 }); });
    this.on('home:respawn', () => { this.quietT = ctx.time; });
    this.on('home:sleep', () => { this.skipT = ctx.time; this.auto('sleep'); });
    this.on('home:media', (e) => { if (e.kind === 'tv') this.setTv(e.channel); });

    this.on('money:change', (e) => { if (e.delta && !/fine/i.test(e.reason ?? '')) this.auto(e.delta > 0 ? 'cash' : 'pay', { volume: 0.8 + clamp(Math.abs(e.delta) / 200) * 0.3 }); });
    this.on('activity:start', (e) => this.auto(/race/i.test(e.activity?.kind ?? '') ? 'race_start' : 'activity_start'));
    this.on('activity:end', (e) => this.auto(e.success ? 'activity_success' : 'activity_fail'));
    this.on('activity:result', (e) => this.rewards.result(e.medal));
    this.on('activity:levelup', () => this.rewards.levelUp());
    this.on('activity:tip', (e) => this.rewards.tipped(e.stars, e.tip));
    this.on('activity:checkpoint', (e) => { if (e.index + 1 < e.total) this.auto('checkpoint'); });
    this.on('activity:collected', () => this.auto('collect'));
    this.on('hud:waypoint', (e) => this.auto(routeCue(e), { volume: 0.8 }));

    this.on('police:level', (e) => this.setWanted(e.level));
    this.on('police:escaped', () => this.auto('wanted_clear'));
    this.on('police:search', (e) => { if (e.searching) this.auto('police_radio', { volume: 0.8, gender: unnamed(ctx.services, { name: 'police_radio' }, null), ...asked(ctx.services, { gender: (e as { gender?: Gender }).gender, voice: (e as { voice?: unknown }).voice }) }); });
    this.on('police:busted', (e) => { if (!e?.staged) this.auto('handcuffs'); this.auto('busted', { delay: 0.2 }); this.quietT = ctx.time; });
    this.on('game:pause', (e) => { this.pauseT = ctx.time; this.auto(e.paused ? 'pause' : 'unpause'); });
    this.on('env:hour', (e) => {
      const t = this.s.env?.time ?? e.hour;
      if (!ctx.input.pressed('time') && this.hour >= 0 && (Math.round(e.hour) - this.hour + 24) % 24 <= 1 && t - Math.floor(t) < 0.1) this.chime(e.hour);
    });
    this.on('env:lightning', (e) => { this.amb.externalThunder = true; this.amb.thunder(e.distance || this.m.dist(e), e); });
    this.on('activity:end', (e) => unfail(e, this.queue));
  }
  private quietT = -99;
  private canopy = 0;
  private tv: Loop | null = null;

  private setWanted(level: number) {
    if (!Number.isFinite(level) || level === this.wanted) return;
    if (level > this.wanted) { this.auto('wanted'); if (!this.wanted) this.auto('siren_chirp', { volume: 0.5, delay: 0.3 }); }
    this.wanted = level;
  }

  private setTv(channel: string | null) {
    this.tv?.stop(0.2); this.tv = null;
    if (!channel) return;
    const name = /sport|ball|game|match/i.test(channel) ? 'tv_sports' : /nature/i.test(channel) ? 'tv_nature' : 'tv_talk';
    const spot = this.s.homes?.spots?.().filter((q) => q.kind === 'tv').sort((a, b) => this.m.dist(a) - this.m.dist(b))[0];
    this.tv = this.m.loop(SOUNDS.get(name)!, { at: spot ? up(spot, 0.5) : null, volume: spot ? 1 : 0.6 });
  }

  private chime(hour: number) {
    const h = ((Math.floor(hour + 1e-3) % 24) + 24) % 24;
    if (h < 7 || h > 22 || this.ctx.time - this.rungT < 90 || this.ctx.time - this.skipT < 2) return;
    if (this.ctx.time < this.concertEnd) return;
    this.rungT = this.ctx.time;
    this.tower ??= findTower(this.ctx.data, this.ctx.geo);
    for (const c of this.chimes) c.stop(0.5);
    const scale = this.s.env?.timeScale || 60;
    ringChimes(this.m, h, this.tower, 3600 / scale, (v) => { this.chimes = v; });
  }
  private rungT = -999;
  private clock = -1;
  private concertEnd = -999;

  private concert() {
    if (this.ctx.time < this.concertEnd) return;
    this.concertEnd = this.ctx.time + 30;
    this.tower ??= findTower(this.ctx.data, this.ctx.geo);
    if (this.m.dist(this.tower) > CHIME_RANGE * 14) { this.concertEnd = -999; return; }
    for (const c of this.chimes) c.stop(1);
    this.chimes = [];
    ringConcert(this.m, this.tower, (v) => { this.chimes = v; this.concertEnd = this.ctx.time + (v[0].src.buffer?.duration ?? 30); });
  }

  private rotor: { loop: Loop; dist: number; close: number } | null = null;
  private helicopter(dt: number) {
    const at = this.s.police?.chopper?.pos;
    if (!at) { this.rotor?.loop.stop(1.5); this.rotor = null; return; }
    const d = this.m.dist(at);
    const r = (this.rotor ??= { loop: this.m.loop(SOUNDS.get('helicopter')!, { at, volume: 0.9, outside: true }), dist: d, close: 0 });
    r.close += (clamp((r.dist - d) / dt, -60, 60) - r.close) * Math.min(1, dt * 4);
    r.dist = d;
    r.loop.setPosition(at); r.loop.setPitch(doppler(r.close)); r.loop.setVolume(0.9 * (1 - smoothstep(280, 440, d)));
  }
  private skipT = -9;

  ringAt(at: V3 | null, volume: number) { ringChimes(this.m, this.env.hour, at, 0, () => {}, volume); }

  update(dt: number) {
    try { this.step(dt); } finally { this.flush(); }
  }
  private step(dt: number) {
    const { ctx } = this, i = ctx.input, st = ctx.state, me = this.me;
    if (!me) return;
    this.listen();

    if (i.blocked !== this.blocked) {
      const opened = (this.blocked = i.blocked);
      const kind = opened ? (i.keyPressed('KeyM') ? 'map' : BINDINGS.phone.some((c) => i.keyPressed(c)) ? 'phone' : '') : this.panel;
      this.panel = opened ? kind : '';
      if (!st.paused && ctx.time - this.pauseT > 0.1) this.auto(kind ? `${kind}_${opened ? 'open' : 'close'}` : opened ? 'open' : 'close', { volume: 0.8 });
    }
    if (dt <= 0) { if (st.paused) this.stopHorn(); return; }

    const v = me.vehicle, driving = !!v && me.mode === 'drive';
    if (v !== this.ride) { this.ride = v; this.stopHorn(); readyHorn(this.m, v); }

    if (allows('harm') && st.health > 0 && st.health < 25 && (this.beatT -= dt) <= 0) { this.beatT = 0.7 + st.health / 40; this.auto('heartbeat', { volume: 1.2 - st.health / 40 }); }
    if (st.health - this.health > 10 && this.health > 0) this.auto('heal', { volume: 0.7 });
    this.health = st.health;

    if (driving) {
      if (i.pressed('lights') && !isOpen(v.kind)) this.auto('light_switch', { volume: 0.6 });
      if (i.pressed('jump') && Math.abs(v.speed) > 2 && !isOpen(v.kind)) this.auto('handbrake');
      if (i.pressed('horn') && !isEmergency(v.kind)) {
        const h = hornOf(v);
        if (h === 'horn' || h === 'horn_truck') {
          this.stopHorn(); this.horn = holdHorn(this.m, v, `${h}_hold`, hornPitch(v)); this.hornT = 0; this.lastAuto.set('horn', this.m.ac.currentTime);
        } else this.auto(h);
      }
    }
    if (this.horn) { this.hornT += dt; this.lastAuto.set('horn', this.m.ac.currentTime); if (!i.held('horn') && this.hornT > 0.12) this.stopHorn(); }
    if (i.pressed('camera') && !i.blocked) this.auto('camera');
    if (i.pressed('time')) this.skipT = ctx.time;

    if (this.layers) this.guard(() => this.layers!.update(dt));
    const thr = driving ? pedalOf(i, v.speed) : 0;
    this.guard(() => this.action.update(dt));
    this.guard(() => this.engines.update(dt, this.s.vehicles?.all ?? (v ? [v] : []), {
      vehicle: v, driving, throttle: thr, handbrake: driving && i.held('jump'),
      wet: this.s.env?.wetness || 0, surfaceAt: (x, z, y) => underfoot(this.s, this.s.world?.surfaceAt(x, z, y) ?? 'asphalt', x, y, z),
    }));
    this.guard(() => this.world(dt));
  }
  private panel = '';
  private pauseT = -1;
  private stopHorn() { this.horn?.stop(0.06); this.horn = null; }

  listen() {
    const me = this.me, cam = this.ctx.camera;
    if (!me) return;
    const p = me.position, e = cam?.matrixWorld?.elements;
    let fx = e ? -e[8] : 0, fy = e ? -e[9] : 0, fz = e ? -e[10] : 0;
    if (Math.hypot(fx, fy, fz) < 0.5) { fx = -Math.sin(me.cameraYaw || 0); fy = 0; fz = -Math.cos(me.cameraYaw || 0); }
    fy = clamp(fy, -0.7, 0.7);
    const n = Math.hypot(fx, fy, fz) || 1;
    this.m.setListener({ x: p.x, y: p.y + 1.6, z: p.z }, { x: fx / n, y: fy / n, z: fz / n });
  }

  private world(dt: number) {
    const { env } = this, s = this.s, e = s.env, p = this.me.position;
    if (e) {
      env.hour = Number.isFinite(e.time) ? e.time : 12;
      if (this.clock < CONCERT_AT && env.hour >= CONCERT_AT && env.hour < CONCERT_AT + 0.1) {
        const ran = env.hour - this.clock <= ((dt * Math.max(0, e.timeScale || 0)) / 3600) * 2 + 0.002;
        if (this.clock < 0 || ran) this.concert();
      }
      this.clock = env.hour;
      env.night = clamp(Number.isFinite(e.night) ? e.night : 0);
      env.weather = e.weather ?? 'clear';
      if (typeof e.rain === 'number' && Number.isFinite(e.rain)) env.rain = clamp(e.rain);
      const w = e.wind ? Math.hypot(e.wind.x, e.wind.z) : NaN;
      if (Number.isFinite(w)) env.wind = clamp(w / 12);
      this.hour = Math.floor(env.hour);
    }
    if (s.police && allows('police')) { this.setWanted(s.police.level); this.helicopter(dt); }

    const ins = s.interiors?.inside ?? null, home = s.homes?.current ?? null, shut = !!e?.indoors;
    if (ins !== this.insideKey[0] || ins?.room !== this.insideKey[1] || home !== this.insideKey[2] || shut !== this.insideKey[3]) {
      this.insideKey = [ins, ins?.room, home, shut];
      const room: InteriorRoom | null | undefined = ins?.room, info = room && s.interiors.room?.(room.id);
      const ring = room?.polygon?.[0] ?? ins?.building?.polygon?.[0];
      const flat = !!room?.home || (!!room?.unit && /^(kitchen|dining|dining_room|storage|lounge)$/.test(info?.kind ?? '') && !!s.interiors.unitRooms?.(room.unit).some((q) => /^(bedroom|living)$/.test(q.kind)));
      this.indoor = home || (!ins && shut) ? { bed: 'amb_room', crowd: 0, reverb: 0.12, muffle: 0.9 }
        : ins ? roomProfile(indoorProfile, room?.kind, info?.kind || room?.kind || '', flat ? 'apartment' : ins?.interior?.kind ?? '', ins.building?.kind ?? '', `${ins.interior?.name ?? ''} ${room?.name ?? ''} ${room?.use ?? ''}`, info?.area || (ring?.length ? Math.abs(ringArea(ring)) : 100)) : null;
      env.indoor = this.indoor;
    }

    if (env.indoor) keepHours(env.indoor, s);
    const obj = s.activities?.objective;
    const left = obj?.timeLeft !== undefined ? Math.ceil(obj.timeLeft) : -1;
    if (left !== this.objTick) { if (left > 0 && left <= 10 && this.objTick > left) this.auto('timer_tick'); this.objTick = left; }

    if ((this.scanT -= dt) <= 0) { this.scanT = 0.5; this.scan(p.x, p.z); }

    const v = this.me.vehicle;
    this.amb.cabin = v && !isOpenAir(v) ? 0.35 : 0;
    this.amb.street = 0.04 + env.urban * 0.12;
    this.amb.update(dt, env);
  }

  private scan(x: number, z: number) {
    const { env, s } = this;
    this.places ??= Places.of(this.ctx.data, this.ctx.geo);
    const pl = this.places.at(x, z, env.indoor ? [] : s.world?.anchorsNear?.(x, z, 50, 'water'));
    const peds = s.pedestrians, traffic = s.traffic;
    const awake = env.hour > 8 && env.hour < 22 ? 1 : env.hour >= 22 || env.hour < 1 ? 0.5 : 0.1;
    const crowdLive = peds?.count ? clamp((Math.sqrt(peds.near(x, z, 35)?.length ?? 0) - 1) / 6) : 0;
    env.crowd = peds?.count ? Math.max(crowdLive * 0.9, pl.busy * awake * 0.25) : pl.busy * awake * 0.7;
    env.traffic = traffic?.count ? clamp(this.engines.traffic * 0.8 + pl.roads * 0.4) : pl.roads * (0.4 + awake * 0.5);
    const nat = s.nature;
    this.canopy = clamp(nat?.canopyAt?.(x, z) || 0);
    env.cicadas = true;
    env.green = Math.max(pl.green, this.canopy); env.urban = pl.urban; env.water = pl.water; env.works = pl.works;
    const f = env.indoor ? null : pl.fountain;
    const w = s.world, c = w?.walkSignal && !env.indoor && this.me.mode === 'foot' ? findCrosswalk(this.ctx.geo, (n, r) => w.walkSignal!(n, r), x, z) : null;
    if ((c?.id ?? null) !== (this.crosswalk?.id ?? null)) {
      this.crosswalk?.loop.stop(0.1);
      this.crosswalk = c && { id: c.id, loop: this.m.loop(SOUNDS.get(c.sound)!, { at: c.at, volume: 0.8, outside: true }) };
    }
    if ((f?.id ?? null) !== (this.fountain?.id ?? null)) {
      this.fountain?.loop.stop(0.8);
      this.fountain = f ? { id: f.id, loop: this.m.loop(SOUNDS.get('fountain')!, { at: f, volume: 1, outside: true }) } : null;
    } else if (f) this.fountain?.loop.setPosition(f);
  }
}
