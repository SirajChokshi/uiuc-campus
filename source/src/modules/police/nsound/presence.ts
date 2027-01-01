import { allows } from '../../../core/peaceful.ts';

import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { loudnessOf } from '../../audio/adaptive/meter.ts';
import { clamp, lerp, mulberry, smoothstep, type Rng } from '../../audio/dsp.ts';
import type { Engines } from '../../audio/engines.ts';
import { SOUNDS, surfaceOf } from '../../audio/library.ts';
import type { Loop, Mixer, Voice } from '../../audio/mixer.ts';
import { withSlice } from '../../audio/samples.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { OfficerInfo } from '../api.ts';

export type Pattern = 'siren' | 'siren_yelp' | 'siren_phaser';
export interface Stance { level: number; searching: boolean; chasing: boolean; losing: boolean; warn: boolean; escape: number; riding: boolean }

const PANNED = 3;
const known = new WeakMap<AudioBuffer, number>();
function fullOf(v: Voice) {
  const b = v.src?.buffer;
  if (!b) return -20;
  let l = known.get(b);
  if (l === undefined) known.set(b, (l = withSlice(b, 0, 0, Math.min(b.length, b.sampleRate * 5), (x) => loudnessOf([x], b.sampleRate).integrated)));
  return l + 20 * Math.log10(Math.max(v.base, 1e-3)) - PANNED;
}
export const CEILING = { riding: -22.5, foot: -23.5 };

export const reach = (d: number) => -23.5 - 8 * Math.log10(clamp(d, 6, 60) / 10) - 12 * Math.log10(Math.max(d, 60) / 60);
const panned = (d: number, ref: number) => (d <= ref ? 1 : ref / (ref + 1.3 * (d - ref)));

export function patternFor(s: Stance, d: number, closing: number, lead: boolean, clock: number, held?: Pattern): Pattern {
  if (s.searching || s.losing || !s.chasing) return 'siren';
  const slack = held && held !== 'siren' ? 8 : 0;
  if (lead && (s.warn || d < 14 + slack / 2 || (closing > 8 && d < 45))) {
    return s.warn || (s.level >= 2 && clock % 9 < 3) ? 'siren_phaser' : 'siren_yelp';
  }
  if (d < (s.level >= 3 ? 55 : 35) + slack && (lead || clock % 14 < 6)) return 'siren_yelp';
  return 'siren';
}

export function bearing(l: V3, f: { x: number; z: number }, p: V3) {
  const dx = p.x - l.x, dz = p.z - l.z, d = Math.hypot(dx, dz) || 1;
  return { ahead: (dx * f.x + dz * f.z) / d, side: (dz * f.x - dx * f.z) / d };
}

export function toneFor(s: Stance, d: number, ahead: number) {
  const air = 8000 * (1500 / 8000) ** smoothstep(15, 220, d);
  return Math.max(1000, air * lerp(0.22, 1, smoothstep(-0.9, 0.3, ahead)) * (s.searching ? 0.6 : 1));
}

export const stanceDb = (s: Stance, ahead: number) => (s.searching ? -3 - 2 * clamp(s.escape) : s.losing ? -2 : 0) + (s.riding ? 0 : -1) + (s.warn ? 1 : 0) + ahead;

export function widen(l: V3, f: { x: number; z: number }, p: V3, out: V3): V3 {
  const dx = p.x - l.x, dz = p.z - l.z, h = Math.hypot(dx, dz);
  let a = dx * f.x + dz * f.z;
  const s = (dz * f.x - dx * f.z) * 1.4;
  a += (a < 0 ? -1 : 1) * Math.abs(s) * 0.2;
  const k = h / (Math.hypot(a, s) || 1);
  out.x = l.x + (a * f.x - s * f.z) * k; out.y = p.y; out.z = l.z + (a * f.z + s * f.x) * k;
  return out;
}

interface Track { v: Vehicle; siren: Loop | null; lastDist: number; close: number; mine: boolean }
interface Fleet { tracks: Map<Vehicle, unknown>; update: Engines['update']; siren(t: Track, name: string, mine?: boolean): void }
interface Held { t: Track; pattern: Pattern; since: number; db: number; cut: number; voice: Voice | null; asked: number }

export const strideAt = (speed: number) => clamp(0.55 + speed * 0.2, 0.7, 2.3);
const EARSHOT = 24;

export class Presence {
  private ctx: Ctx;
  private m: Mixer;
  private e: Fleet;
  private rng: Rng;
  private held = new Map<Track, Held>();
  private feet = new Map<number, { x: number; z: number; gone: number; n: number }>();
  private on = false;
  private acc = 0;
  private clock = 0;
  private warnedAt = -1;
  private share = 1;
  private errors = 0;
  private spot: V3 = { x: 0, y: 0, z: 0 };
  private s: Stance = { level: 0, searching: false, chasing: false, losing: false, warn: false, escape: 0, riding: false };
  steps = 0;

  constructor(ctx: Ctx, m: Mixer, e: Engines) { this.ctx = ctx; this.m = m; this.e = e as unknown as Fleet; this.rng = mulberry(ctx.config?.seed ?? 1, 'police-presence'); }

  bind() {
    this.ctx.events.on('police:level', (ev) => { if (ev?.level > 0) this.guard(() => this.open()); });
    if ((this.ctx.services.police?.level ?? 0) > 0) this.open();
  }
  private guard(f: () => void) { try { f(); } catch (err) { if (this.errors++ < 3) console.warn('[audio] presence', err); } }

  get patterns() { return [...this.held.values()].map((h) => ({ id: h.t.v.id, pattern: h.pattern, d: h.t.lastDist, db: h.db, cut: h.cut })); }

  private open() {
    if (this.on || typeof this.e.siren !== 'function') return;
    this.on = true; this.acc = 1; this.share = 1;
    const e = this.e, siren = e.siren, update = e.update;
    const pick = (t: Track, name: string, mine = false) => {
      let want = name;
      if (this.on && name && !mine && (t.v.kind === 'police' || (name !== 'siren_fire' && t.v.kind !== 'ambulance' && this.ctx.services.police?.units?.includes(t.v)))) this.guard(() => { want = this.choose(t); });
      else if (this.held.size) this.held.delete(t);
      siren.call(e, t, want, mine);
    };
    const tick: Engines['update'] = (dt, all, inp) => {
      update.call(e, dt, all, inp);
      this.guard(() => this.step(dt));
      if (!this.on) {
        const own = e as Partial<Fleet>, proto = Object.getPrototypeOf(e) as Fleet;
        if (e.siren === pick) { if (siren === proto.siren) delete own.siren; else e.siren = siren; }
        if (e.update === tick) { if (update === proto.update) delete own.update; else e.update = update; }
      }
    };
    e.siren = pick; e.update = tick;
    this.read();
  }

  private read() {
    const f = this.ctx.services.police, s = this.s;
    s.level = f?.level ?? 0;
    if (!f || !s.level) return;
    const st = f.status;
    s.searching = !!f.searching; s.losing = !s.searching && st?.state === 'losing';
    s.chasing = !s.searching && (st ? st.state === 'chasing' : f.pursuing !== false);
    if (!st?.warn) this.warnedAt = -1; else if (this.warnedAt < 0) this.warnedAt = this.clock;
    s.warn = this.warnedAt >= 0 && this.clock - this.warnedAt < 2.5; s.escape = f.escape || 0; s.riding = !!this.ctx.services.player?.vehicle;
  }

  private choose(t: Track): Pattern {
    let h = this.held.get(t);
    let lead = true;
    for (const o of this.held.values()) if (o.t !== t && o.t.siren && o.t.lastDist < t.lastDist) { lead = false; break; }
    const want = patternFor(this.s, t.lastDist, t.close, lead, this.clock + t.v.id * 3.7, h?.pattern);
    if (!h) this.held.set(t, (h = { t, pattern: want, since: this.clock, db: 0, cut: 16000, voice: null, asked: 1 }));
    else if (want !== h.pattern && (this.clock - h.since > 2.5 || this.s.warn || this.s.searching)) { h.pattern = want; h.since = this.clock; }
    return h.pattern;
  }

  step(dt: number) {
    this.clock += dt;
    if (!((this.ctx.services.police?.level ?? 0) > 0)) return this.close();
    this.walk(dt);
    let fresh = false;
    for (const h of this.held.values()) if ((h.t.siren?.voice ?? null) !== h.voice) fresh = true;
    if ((this.acc += dt) < 0.1 && !fresh) return;
    const span = Math.min(this.acc, 0.5); this.acc = 0;
    this.read();
    let power = 0;
    for (const [t, h] of this.held) {
      if (!t.siren || !this.e.tracks.has(t.v)) { this.held.delete(t); continue; }
      const { ahead } = bearing(this.m.listener, this.m.facing, t.v.position);
      h.db = reach(t.lastDist) + stanceDb(this.s, ahead);
      h.cut = toneFor(this.s, t.lastDist, ahead);
      power += 10 ** (h.db / 10);
    }
    if (!power) return;
    const over = 10 * Math.log10(power) - (this.s.riding ? CEILING.riding : CEILING.foot);
    const k = over > 0 ? 10 ** ((-over * 0.85) / 20) : 1;
    this.share = k < this.share ? k : this.share + (k - this.share) * (1 - Math.exp(-span * 2));
    for (const h of this.held.values()) this.voice(h);
  }

  private voice(h: Held) {
    const l = h.t.siren!, v = l.voice;
    if (!v) { h.voice = null; return; }
    if (h.voice !== v) {
      h.voice = v;
      const m = this.m, refresh = v.refresh.bind(v), set = v.setVolume.bind(v);
      v.setVolume = (x) => { if (this.on && this.held.get(h.t) === h) h.asked = x; else set(x); };
      v.refresh = (now) => {
        if (!this.on) return refresh(now);
        const own = Object.hasOwn(m, 'spread'), was = m.spread;
        m.spread = (p) => widen(m.listener, m.facing, p, this.spot);
        try { refresh(now); } finally { if (own) m.spread = was; else delete (m as Partial<Mixer>).spread; }
      };
    }
    const now = fullOf(v) + (h.cut < 4000 ? 0.8 : 0) + 20 * Math.log10(panned(h.t.lastDist, v.range));
    const vol = clamp(10 ** ((h.db - now) / 20) * this.share, 0.1, 2.5);
    v.cutoff = h.cut;
    v.volume = vol;
    v.refresh();
  }

  private walk(dt: number) {
    const S = this.ctx.services, list = S.police?.officers;
    if (!list?.length || S.player?.vehicle) { if (this.feet.size) this.feet.clear(); return; }
    const l = this.m.listener;
    const near: [number, OfficerInfo][] = [];
    for (const o of list) {
      if (o.state === 'down') continue;
      const d = Math.hypot(o.position.x - l.x, o.position.z - l.z);
      if (d < EARSHOT && Math.abs(o.position.y + 1.6 - l.y) < 4) near.push([d, o]);
    }
    if (this.feet.size > near.length) for (const id of this.feet.keys()) if (!near.some(([, o]) => o.id === id)) this.feet.delete(id);
    near.sort((a, b) => a[0] - b[0]);
    for (const [d, o] of near.slice(0, 3)) {
      const p = o.position, f = this.feet.get(o.id);
      if (!f) { this.feet.set(o.id, { x: p.x, z: p.z, gone: this.rng(), n: 0 }); continue; }
      const moved = Math.hypot(p.x - f.x, p.z - f.z);
      f.x = p.x; f.z = p.z;
      if (moved > 2 || dt <= 0) continue;
      const speed = moved / dt;
      if (speed < 0.6) continue;
      f.gone += moved;
      const stride = strideAt(speed);
      if (f.gone < stride) continue;
      f.gone = Math.min(f.gone - stride, stride * 0.5);
      this.tread(p, speed, d, f.n++);
    }
  }

  private tread(p: V3, speed: number, d: number, n: number) {
    const S = this.ctx.services, inside = !!S.interiors?.inside;
    const ground = inside ? 'tile' : (S.env?.snow ?? 0) > 0.4 ? 'snow' : surfaceOf(S.world?.surfaceAt(p.x, p.z, p.y)) ?? 'concrete';
    const run = smoothstep(1.5, 7, speed), fade = 1 - smoothstep(EARSHOT * 0.7, EARSHOT, d);
    const o = { at: { x: p.x, y: p.y + 0.3, z: p.z }, range: 7, force: true, outside: !inside, volume: (1.1 + run * 1.3) * fade, pitch: 0.92 + this.rng() * 0.08 };
    const def = SOUNDS.get(`step_${ground}`) ?? SOUNDS.get('step_concrete');
    if (!def) return;
    this.m.play(def, o); this.steps++;
    const kit = SOUNDS.get('stride_rattle');
    if (kit && run > 0.3 && n % 2 === 0 && this.m.hasClip(kit.name)) this.m.play(kit, { ...o, volume: 4 * fade, delay: 0.03 });
  }

  private close() {
    this.on = false;
    for (const h of this.held.values()) if (h.voice?.alive) { h.voice.cutoff = 22000; h.voice.volume = h.asked; h.voice.refresh(); }
    this.held.clear(); this.feet.clear();
  }
}

const hosts = new WeakMap<object, Presence>();
export const presenceOf = (service: object | undefined) => (service && hosts.get(service)) || null;
export function chasePresence(ctx: Ctx, m: Mixer, e: Engines) {
  if (!allows('police')) return null;
  const p = new Presence(ctx, m, e);
  p.bind();
  if (ctx.services.audio) hosts.set(ctx.services.audio, p);
  return p;
}
