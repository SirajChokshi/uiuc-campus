
import { apart, keepLatest } from '../backlog.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { GENDERS, type Gender } from '../../characters/api.ts';
import type { Ped } from '../../pedestrians/api.ts';
import type { Fighter } from '../../player/api.ts';
import { HERO } from '../action/fight-voices.ts';
import { FALL, beatOf, type MeleeBeat, type MeleeMoment } from '../action/melee-cues.ts';
import type { Cue } from '../action/model.ts';
import type { On, Out, Part, Pending, Stage } from '../action/stage.ts';
import { clamp, mulberry, type Rng } from '../dsp.ts';
import type { Mixer, PlayOpts, Register } from '../mixer.ts';
import { registerOf } from '../voice/register.ts';
import { speakerOf } from '../voice/speakers.ts';
import { Bank } from './bank.ts';
import { controlOf, holdSound, type Control } from './holds.ts';
import { Crowd, bearing, lean, momentOf, unseen, warnPan, type Bearing } from './mix.ts';
import { Room, indoors } from './room.ts';
import { Strikes } from './strikes.ts';
import { DRILL, TIMBRES, type Cry } from './sounds.ts';

interface Told { gender?: Gender; voice?: unknown; appearance?: unknown; by?: string; ped?: Ped; fighter?: Fighter; x?: number; y?: number; z?: number; strength?: number; move?: string; heavy?: boolean; impact?: number; seconds?: number; outcome?: string; officer?: boolean; combo?: number; counter?: boolean; guardBroken?: boolean }
interface Member { told?: Pick<Told, 'gender' | 'voice' | 'appearance'>; key: object; f?: Fighter; at: V3; cop: boolean; reg: Register; slot: number; cast: boolean; said: number; rattled: number; held?: number; x: number; z: number; strode: number }
interface Moment { e: Told; beat: MeleeBeat; who: Member | null; used: boolean; warned: boolean; hold?: Control;   chained?: boolean; reeled?: boolean;   by?: Fighter; t: number }

const EVENTS = ['melee:windup', 'melee:swing', 'melee:hit', 'melee:miss', 'melee:dodge', 'melee:evade', 'melee:knockdown', 'melee:ko'];
const CRY: Record<string, Cry> = { grunt_effort: 'effort', grunt: 'hurt', grunt_heavy: 'heavy' };
const NEAR = 9;
const LINGER = 1.5;

const OF = new WeakMap<Mixer, FraySound>();
export const takesGrunt = (m: Mixer, name: string, o: PlayOpts) => !!OF.get(m)?.grunt(name, o);
export const fraySoundOf = (m: Mixer) => OF.get(m) ?? null;

export class FraySound {
  readonly bank: Bank;
  readonly strikes: Strikes;
  private ctx: Ctx; private m: Mixer; private rng: Rng; private queue: Pending[];
  private crowd = new Crowd();
  private room: Room;
  private cast = new Map<object, Member>();
  private now: Moment[] = [];
  private falls: Moment[] = [];
  private grouped = -9; private sweep = 5; private echoed = -9; private late = 0;
  private inside = false; private fighting = false;
  private swung = -9; private wound = -9; private rattled = -9; private busted = -9; private hushed = false;
  private struck: { f: Fighter; t: number } | null = null;

  constructor({ ctx, m, queue }: Stage) {
    this.ctx = ctx; this.m = m; this.queue = queue ?? [];
    this.rng = mulberry(ctx.config?.seed ?? 1, 'fray-sound');
    this.bank = new Bank(m, ctx.assets, this.rng);
    this.room = new Room(ctx, this.bank);
    this.strikes = new Strikes(ctx, m);
  }

  private get hostile(): readonly Fighter[] { return this.ctx.services.player?.melee?.hostile ?? []; }
  private bearing(p: V3): Bearing { return bearing(this.ctx.services.player.position, this.m.facing ?? { x: 0, z: -1 }, p); }
  get group() { return this.ctx.time - this.grouped < LINGER; }

  private survey() {
    const list = this.hostile, me = this.ctx.services.player?.position;
    this.inside = indoors(this.ctx);
    let n = 0;
    if (me) for (const f of list) if (Math.hypot(f.position.x - me.x, f.position.z - me.z) < NEAR) n++;
    this.fighting = n > 0;
    if (n >= 2) {
      const fresh = !this.group;
      this.grouped = this.ctx.time;
      if (fresh) { this.bank.want('group'); for (const f of list) this.member(f, f.ped); }
    }
  }

  private member(f: Fighter | undefined, ped: Ped | undefined, cop = false, e?: Told): Member | null {
    const key: object | undefined = f ?? ped;
    if (!key) return null;
    let w = this.cast.get(key);
    if (!w) {
      const p = f?.position ?? ped?.position;
      if (!p) return null;
      const police = cop || !!f?.body?.officer;
      const told = e && { gender: e.gender, voice: e.voice, appearance: e.appearance };
      w = { told, key, f, at: p, cop: police, reg: speakerOf(this.ctx.services, { fighter: f, ped, ...told }, p, ped?.id ?? 0).voice, slot: 0, cast: false, said: -9, rattled: -9, x: p.x, z: p.z, strode: 0 };
      this.cast.set(key, w);
    } else {
      if (e) w.told = { gender: e.gender ?? w.told?.gender, voice: e.voice ?? w.told?.voice, appearance: e.appearance ?? w.told?.appearance };
      const reg = speakerOf(this.ctx.services, { fighter: f, ped: ped ?? f?.ped, ...w.told }, w.at, ped?.id ?? f?.ped?.id ?? 0).voice;
      if (reg !== w.reg) { w.reg = reg; w.cast = false; }
    }
    if (!w.cast && (w.cop || this.group)) this.seat(w);
    return w;
  }
  private seat(w: Member) {
    const n = (w.cop ? DRILL : TIMBRES).length, taken = new Set<number>();
    for (const o of this.cast.values()) if (o !== w && o.cast && o.cop === w.cop && o.reg === w.reg) taken.add(o.slot);
    let s = 0;
    while (s < n && taken.has(s)) s++;
    w.slot = s % n; w.cast = true;
    this.bank.cast(w.reg, w.slot, w.cop);
    if (w.cop) { this.bank.want('holds'); this.bank.want('police'); }
  }

  listen(on: On) {
    const hear = on as unknown as (k: string, f: (e: Told) => void) => void;
    hear('melee:engage', (e) => {
      this.strikes.want();
      this.busted = -9;
      this.survey();
      if (this.inside) this.bank.want('room');
      if (this.group || e.fighter?.body?.officer) this.member(e.fighter, e.ped, false, e);
    });
    hear('melee:fall', (e) => { this.late = clamp((e as { late?: number }).late || 0, -0.3, 0.5); });
    hear('melee:slip', (e) => { const w = e.fighter && this.cast.get(e.fighter); if (w?.cop) this.rattle(w, false, 0.9); });
    for (const k of EVENTS) hear(k, (e) => this.tell(k, e));
    hear('player:attack', () => { this.swung = this.ctx.time; });
    hear('player:teleport', () => { this.room.stop(); this.falls.length = 0; this.now.length = 0; });
    hear('police:busted', () => this.arrest());
  }

  private arrest() {
    this.busted = this.ctx.time; this.hushed = this.now.length > 0;
    this.bank.hush(false);
    this.room.stop();
    this.cast.clear(); this.falls.length = 0; this.struck = null; this.grouped = -9; this.fighting = false;
    this.crowd = new Crowd();
  }

  private bumper(e: Told) {
    const s = this.struck, f = e.fighter, t = this.ctx.time;
    if (!f || !s || s.f === f || this.swung === t || !!s.f.body?.officer !== !!f.body?.officer || t - s.t > 1.3 || e.counter || (e.combo ?? 1) !== 1) return undefined;
    return Math.hypot(s.f.position.x - f.position.x, s.f.position.z - f.position.z) < 1.6 ? s.f : undefined;
  }

  private tell(k: string, e: Told) {
    if (k === 'melee:swing' || k === 'melee:hit') this.strikes.want();
    if (!e.fighter && !e.officer && !this.group) return;
    if (this.ctx.time - this.busted < 10) return;
    const by = k === 'melee:hit' && e.by === 'player' ? this.bumper(e) : undefined;
    if (k === 'melee:hit' && e.by === 'player' && e.fighter && e.outcome !== 'blocked' && !by) this.struck = { f: e.fighter, t: this.ctx.time };
    this.survey();
    const cop = !!e.officer || !!e.fighter?.body?.officer;
    if (!this.group && !cop && !this.inside && !(e.fighter && this.cast.has(e.fighter))) return;
    const beat = beatOf(k, e);
    if (!beat) return;
    if (this.inside && e.fighter) this.bank.want('room');
    let who = this.member(e.fighter, e.ped, cop, e);
    if (!who && cop && Number.isFinite(e.x)) {
      const at = { x: e.x!, y: (e.y ?? 1.3) - 1.3, z: e.z ?? 0 };
      who = { key: at, at, cop: true, reg: speakerOf(this.ctx.services, e, at, e.ped?.id ?? 0).voice, slot: 0, cast: false, said: -9, rattled: -9, x: at.x, z: at.z, strode: 0 };
      this.seat(who);
    }
    if (beat.move === 'knockdown' && this.now.some((o) => o.beat.move === 'knockdown' && o.who === who)) return;
    const hold = cop && (e.by === 'opponent' || beat.move === 'evade') ? controlOf(e.fighter) : undefined;
    let chained = false;
    if (hold && who) {
      if (beat.move === 'windup') chained = this.ctx.time - (who.held ?? -9) < 0.6;
      else if (beat.move === 'hit' || beat.move === 'block') who.held = this.ctx.time;
    }
    keepLatest(this.now, { e, beat, who, used: false, warned: false, hold, chained, by, t: this.ctx.time });
  }

  private place(w: Member, move: MeleeMoment): PlayOpts { return { pan: lean(move, this.bearing(w.at)) }; }

  private say(w: Member, c: Cry, volume: number, delay: number, rank: number, o?: PlayOpts) {
    const t = this.ctx.time, wait = this.group ? this.crowd.voice(rank, t) : 0;
    if (wait < 0) return true;
    const v = this.bank.cry(w.reg, w.slot, w.cop, c, { ...(o ?? this.place(w, 'windup')), volume: this.group && rank < 3 ? volume * this.crowd.level : volume, delay: delay + wait || undefined });
    if (v) w.said = t;
    return !!v;
  }

  private rattle(w: Member, hard: boolean, volume: number, delay = 0) {
    const t = this.ctx.time;
    if (!hard && (t - w.rattled < 0.3 || t - this.rattled < 0.2)) return;
    if (this.bank.play(hard ? 'fray_gear_hard' : 'fray_gear', { ...this.place(w, 'knockdown'), volume, delay: delay || undefined })) w.rattled = this.rattled = t;
  }

  private echo(k: number, delay = 0) {
    if (this.m.maxVoices <= 20 || this.ctx.time - this.echoed < 0.2) return;
    this.echoed = this.ctx.time;
    this.bank.play('fray_echo', { volume: (0.5 + k * 0.6) * (0.8 + this.room.size * 0.4), pitch: 1.15 - this.room.size * 0.35, delay: delay || undefined });
  }

  apart<E>(e: E): E {
    const t = e as Told | undefined, ped = t?.ped;
    if (!ped || ped.id !== HERO || !t!.fighter || !this.cast.get(t!.fighter)?.cast) return e;
    let twin = this.twins.get(ped);
    if (!twin) this.twins.set(ped, (twin = Object.create(ped, { id: { value: -1000, enumerable: true } }) as Ped));
    return { ...e, ped: twin };
  }
  private twins = new WeakMap<Ped, Ped>();

  before() {
    for (const q of this.now) {
      const { e, beat: b, who: w } = q, t = this.ctx.time, theirs = e.by === 'opponent';
      if (w && b.move === 'windup' && this.group) {
        const at = this.bearing(w.at);
        if (unseen(this.ctx.camera, w.at, at)) {
          const o: PlayOpts = { pan: warnPan(at), cutoff: at.ahead < -0.5 ? 4500 : undefined };
          if (this.bank.play('fray_warn', { ...o, volume: 0.9 + b.weight * 0.3 })) {
            q.warned = true;
            this.crowd.clear(t + Math.min(0.5, b.lead ?? 0.45));
            this.say(w, 'effort', 1.15, 0.03, 3, o);
          }
        }
      }
      if (w?.cop) {
        const fall = b.move === 'hit' && (e.outcome === 'knockdown' || e.outcome === 'ko');
        if (b.move === 'windup') {
          this.rattle(w, false, 0.9);
          if (q.chained && !q.warned) this.say(w, 'effort', 0.8 + b.weight * 0.3, 0.2, 1);
          else if (!q.warned && t - w.said > 0.8 && (b.heavy || this.rng() < 0.75)) this.say(w, 'effort', 0.85 + b.weight * 0.35, 0.06, b.heavy ? 1 : 0);
        } else if (b.move === 'swing' && theirs) { if (!q.hold) this.rattle(w, b.heavy, 0.7, Math.max(0, (b.lead ?? 0.1) - 0.08)); }
        else if ((b.move === 'hit' || b.move === 'block') && !theirs) {
          this.rattle(w, b.heavy || fall, b.move === 'block' ? 0.7 : 1, 0.02);
          if (fall) this.rattle(w, true, 1.1, FALL + this.late + 0.02);
        } else if (b.move === 'hit' && theirs && (b.heavy || q.hold)) this.rattle(w, q.hold === 'takedown', 0.6, 0.03);
        else if (q.hold === 'takedown' && (b.move === 'evade' || b.move === 'miss')) this.rattle(w, false, 0.8, 0.1);
      }
      if (this.inside && (b.move === 'hit' || b.move === 'block') && e.fighter) {
        this.echo(b.move === 'block' ? b.weight * 0.5 : b.weight);
      }
    }
  }

  after() {
    if (this.hushed) { this.hushed = false; this.bank.hush(false); this.now.length = 0; this.late = 0; return; }
    for (const q of this.now) if (q.beat.move === 'knockdown' && !q.used && this.group) { this.falls.push(q); if (this.falls.length > 4) this.falls.shift(); }
    this.now.length = 0; this.late = 0;
  }

  play(out: Out, cues: Cue[], o?: PlayOpts, scale = 1) {
    if (o?.at || (!this.group && !this.now.some((x) => x.hold || x.by))) return out.play(cues, o, scale);
    const move = momentOf(cues);
    if (!move) return out.play(cues, o, scale);
    let q = this.now.find((x) => !x.used && x.beat.move === move);
    if (move === 'stagger') { q = this.now.find((x) => !x.reeled && x.beat.move === 'hit' && x.beat.heavy && x.e.outcome === 'stagger'); if (q) q.reeled = true; }
    else if (q) q.used = true;
    else if (move === 'knockdown') {
      while (this.falls.length && this.ctx.time - this.falls[0].t > 1.5) this.falls.shift();
      q = this.now.find((x) => x.beat.accent && !x.beat.taken) ?? this.falls.shift();
    }
    if (!q) return out.play(cues, o, scale);
    if (q.warned) return;
    if ((q.hold || q.by) && this.instead(q, move, cues, out, o)) return;
    if (!this.group) return out.play(cues, o, scale);
    const theirs = q.e.by === 'opponent', pressing = (theirs && move !== 'miss') || !!q.beat.accent || (q.beat.heavy && move === 'hit');
    const mixed = this.crowd.shape(move, cues, scale, pressing, this.ctx.time);
    if (!mixed.cues.length) return;
    const own = !q.who || ((move === 'swing' || move === 'miss') && !theirs);
    let kept = mixed.cues;
    if (move === 'windup') { if (this.ctx.time - this.wound < 0.35) kept = kept.map((c) => ({ ...c, force: true })); this.wound = this.ctx.time; }
    out.play(kept, own ? o : { ...o, pan: lean(move, this.bearing(q.who!.at)) }, mixed.scale);
  }

  private instead(q: Moment, move: MeleeMoment, cues: Cue[], out: Out, o?: PlayOpts) {
    const t = this.ctx.time, w = q.who, pan = this.group && w ? lean(move, this.bearing(w.at)) : undefined;
    const level = this.group ? this.crowd.shape(move, cues, 1, true, t).scale : 1;
    if (q.by) {
      if (move === 'stagger') { if (!this.group) out.play(cues, o, 0.7); return true; }
      if (move !== 'hit') return false;
      return !!this.bank.play('fray_bump', { pan, volume: Math.max(level, 0.95) * (q.beat.heavy ? 1.1 : 0.95), pitch: q.beat.heavy ? 0.97 : 1.08 });
    }
    const c = q.hold!;
    if (move === 'stagger') return this.bank.has(`fray_${c}`);
    const s = holdSound(c, move);
    if (!s) return false;
    const delay = move === 'swing' ? Math.max(0, (q.beat.lead ?? 0.1) - (c === 'takedown' ? 0.2 : 0.13)) : 0;
    if (!this.bank.play(s.name, { pan, volume: s.volume * level, pitch: s.pitch, delay: delay || undefined })) return false;
    if (move === 'hit' && q.e.guardBroken) out.play([{ name: 'melee_guard', volume: 0.9, pitch: 0.8 }], o);
    return true;
  }

  grunt(name: string, o: PlayOpts) {
    const c = CRY[name];
    if (!c || !this.cast.size) return false;
    const rank = c === 'effort' ? 0 : c === 'hurt' ? 1 : 2;
    if (!o.at) return this.group && this.crowd.voice(rank, this.ctx.time) < 0;
    const at = o.at;
    const reg = o.gender ? registerOf(o.gender) : o.voice;
    const q = this.now.find((x) => x.who?.cast && Math.abs(x.who.at.x - at.x) < 0.05 && Math.abs(x.who.at.z - at.z) < 0.05 && (!reg || x.who.reg === reg));
    const w = q?.who;
    if (!w) return false;
    const done = c === 'effort' && this.ctx.time - w.said < (w.cop ? 1 : 0.7);
    const bumped = !!q!.by && c !== 'effort';
    if (!done && !this.say(w, bumped ? 'hurt' : c, (o.volume ?? 1) * (bumped ? 0.85 : 1), (o.delay ?? 0) + (bumped ? 0.04 : 0), bumped ? 1 : c === 'effort' && q!.beat.move === 'windup' ? 1 : rank)) return false;
    for (let i = this.queue.length - 1; i >= 0; i--) { const p = this.queue[i]; if (p.def.name === 'grunt' && p.o.at && Math.hypot(p.o.at.x - at.x, p.o.at.z - at.z) < 0.6) this.queue.splice(i, 1); }
    return true;
  }

  update(dt: number) {
    if ((this.sweep -= dt) <= 0) {
      this.sweep = 5; this.forget(); this.strikes.trim();
      const S = this.ctx.services;
      if ((S.police?.level ?? 0) > 0 && S.player?.mode === 'foot') { this.bank.want('holds'); for (const g of GENDERS) this.bank.cast(registerOf(g), 0, true); this.bank.want('police'); }
      else this.bank.trim();
    }
    if (this.ctx.time - this.busted < 10 || (!this.hostile.length && !this.cast.size && !this.fighting && this.room.idle)) return;
    this.survey();
    this.room.update(dt, this.inside && this.fighting);
    for (const w of this.cast.values()) {
      if (!w.cop || !w.f) continue;
      const d = Math.hypot(w.at.x - w.x, w.at.z - w.z);
      w.x = w.at.x; w.z = w.at.z;
      if (d > 2 || (w.f.state !== 'approach' && w.f.state !== 'circle')) continue;
      if ((w.strode += d) > (w.f.state === 'approach' ? 1.3 : 2.2)) {
        w.strode = 0;
        const far = this.bearing(w.at).far;
        if (far < 10 && (!this.group || (this.ctx.time - this.rattled > 0.9 && !this.crowd.hushed(this.ctx.time)))) this.rattle(w, false, (this.group ? 0.45 : 0.6) * clamp(1.2 - far / 10, 0.3, 1));
      }
    }
  }
  private forget() {
    if (!this.group) this.falls.length = 0;
    if (this.struck && this.ctx.time - this.struck.t > 2) this.struck = null;
    if (!this.cast.size) return;
    const list = this.hostile;
    for (const [k, w] of this.cast) if (!w.f || !list.includes(w.f)) this.cast.delete(k);
  }
}

export function overFights(s: Stage, make: (s: Stage) => Part | null): Part | null {
  if (typeof s.m?.start !== 'function' || typeof s.m.buffer !== 'function') return make(s);
  const X = new FraySound(s);
  X.listen(s.on);
  const out: Out = { ...s.out, play: (cues, o, scale) => X.strikes.play(s.out, cues, o, scale) };
  const part = make({
    ...s,
    on: ((k: string, f: (e: unknown) => void) => (s.on as unknown as (k: string, f: (e: unknown) => void) => void)(k, k.startsWith('melee:') ? (e) => f(X.apart(e)) : f)) as On,
    out: { ...s.out, play: (cues, o, scale) => X.play(out, cues, o, scale) },
    shot: (name, o) => { if (!X.grunt(name, o)) s.shot(name, o); },
  });
  if (!part) return part;
  OF.set(s.m, X);
  return {
    request: (def, o) => !!part.request?.(def, o),
    update: (dt) => { part.update?.(dt); X.update(dt); },
    settle: (queue, held) => { try { apart(() => X.before()); part.settle?.(queue, held); } finally { X.after(); } },
  };
}
