import type { V3 } from '../../core/physics.ts';
import { cueSound, mayCue } from '../audio/peaceful-audio/events.ts';
import type { Ctx } from '../../core/types.ts';
import type { CueChannel, CueName, CueOpts, FeedbackStats, PlayedCue } from './api.ts';
import { CUES, gainOf, isCue, type Lens } from './cues.ts';
import { Haptics, listenIn, type Pattern } from './haptics.ts';
import { asksSolo, registerOf } from '../audio/voice/register.ts';
import { asked, unnamed } from '../audio/voice/speakers.ts';
import { clamp01 } from './sense.ts';

export interface AutoOpts extends CueOpts {
  pattern?: Pattern;
  when?: () => boolean;
  gesture?: (typeof CUES)[CueName]['gesture'];
  apart?: boolean;
  tail?: boolean;
}
interface Queued { name: CueName; o: AutoOpts; strength: number; auto: boolean; due: number; from: number }

const ALL: readonly CueChannel[] = ['sound', 'fx', 'rumble', 'shake', 'camera', 'gesture'];

type Cam = { cameraAccent?(a: Lens & { strength?: number; kick?: boolean }): void; cameraShotActive?: boolean };
const HOLD = 0.3;

export class Director {
  readonly haptics: Haptics;
  private ctx: Ctx;
  private queue: Queued[] = [];
  private later: { due: number; f: () => void }[] = [];
  private last = new Map<CueName, number>();
  private groups = new Map<string, { w: number; t: number }>();
  private counts: Partial<Record<CueName, number>> = {};
  private recent: PlayedCue[] = [];
  private clock = 0;
  private gestured = -9;
  private leaned = -9;
  private density: number;
  private out: (s: number, ms: number) => void;

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    this.out = (s, ms) => ctx.input.rumble?.(s, ms);
    this.haptics = new Haptics((s, ms) => this.out(s, ms));
    this.density = { low: 0.5, medium: 0.75, high: 1, ultra: 1.2 }[ctx.config.quality] ?? 1;
  }

  listen() { if (!this.haptics.sees) this.out = listenIn(this.haptics, this.ctx.input, this.ctx.services.player); }

  cue(name: CueName, o: AutoOpts = {}, auto = false): boolean {
    if (!isCue(name) || this.queue.length > 48) return false;
    const d = CUES[name];
    o ??= {};
    const delay = typeof o.delay === 'number' && o.delay > 0 ? Math.min(o.delay, 10) : 0;
    const due = this.clock + delay;
    if (due - (this.last.get(name) ?? -99) < d.gap) return false;
    const twin = this.queue.findIndex((q) => q.name === name && Math.abs(q.due - due) < d.gap);
    if (twin >= 0) {
      if (auto || !this.queue[twin].auto) return false;
      this.queue.splice(twin, 1);
    }
    const at = o.at && Number.isFinite(o.at.x + o.at.y + o.at.z) ? { x: o.at.x, y: o.at.y, z: o.at.z } : undefined;
    const strength = typeof o.strength === 'number' && !Number.isNaN(o.strength) ? clamp01(o.strength) : 0.5;
    const opts: AutoOpts = auto ? { ...o, at } : { at, color: o.color, sound: o.sound, pitch: o.pitch, skip: o.skip, only: o.only, radius: o.radius, dir: o.dir, who: o.who, appearance: o.appearance, gender: o.gender, voice: o.voice };
    const from = this.haptics.time - 0.2 + (delay > 0.6 ? delay : 0);
    this.queue.push({ name, o: opts, strength, auto, due, from });
    return true;
  }

  after(seconds: number, f: () => void) { if (this.later.length < 32) this.later.push({ due: this.clock + seconds, f }); }
  since(name: CueName) { return this.clock - (this.last.get(name) ?? -99); }

  update(dt: number) {
    this.clock += dt;
    this.haptics.update(dt);
    if (this.later.length) {
      const due = this.later.filter((l) => l.due <= this.clock);
      if (due.length) { this.later = this.later.filter((l) => l.due > this.clock); for (const l of due) l.f(); }
    }
    if (this.queue.length) this.flush();
  }

  reset() { this.queue.length = 0; this.later = []; this.haptics.stop(); }

  stats(): FeedbackStats {
    const h = this.haptics;
    return { cues: { ...this.counts }, recent: this.recent.map((c) => ({ ...c })), rumble: { sent: h.sent, dropped: h.dropped, last: h.last }, drawCalls: 0 };
  }

  private flush() {
    const now = this.clock, ready: Queued[] = [], wait: Queued[] = [];
    for (const q of this.queue) {
      if (q.due > now + 1e-6) wait.push(q);
      else if (now - (this.last.get(q.name) ?? -99) >= CUES[q.name].gap && (!q.o.when || q.o.when())) ready.push(q);
    }
    this.queue = wait;
    if (ready.length > 1) ready.sort((a, b) => (CUES[b.name].weight ?? 0) - (CUES[a.name].weight ?? 0));
    for (const q of ready) {
      const d = CUES[q.name];
      let ch = ALL.filter((c) => (!q.o.skip || !q.o.skip.includes(c)) && (!q.o.only || q.o.only.includes(c)));
      if (d.group && !q.o.apart) {
        const w = d.weight ?? 0, g = this.groups.get(d.group);
        if (g && w <= g.w && now - g.t < HOLD) {
          if (q.auto) continue;
          ch = ch.filter((c) => c !== 'rumble');
        } else this.groups.set(d.group, { w, t: now });
      }
      if (q.auto && !q.o.tail && this.haptics.answered(q.from)) ch = ch.filter((c) => c !== 'rumble');
      this.last.set(q.name, now);
      const played = this.play(q, ch);
      if (!played.length) continue;
      this.counts[q.name] = (this.counts[q.name] ?? 0) + 1;
      this.recent.push({ name: q.name, t: this.ctx.time, strength: q.strength, auto: q.auto, channels: played });
      if (this.recent.length > 32) this.recent.shift();
    }
  }

  private play(q: Queued, ch: CueChannel[]): CueChannel[] {
    const { ctx } = this, S = ctx.services, P = S.player, d = CUES[q.name], o = q.o, k = q.strength, gain = gainOf(k);
    const out: CueChannel[] = [], paused = ctx.state.paused;
    for (const c of ch) switch (c) {
      case 'sound': {
        const A = S.audio;
        let name = o.sound === false ? undefined : o.sound || cueSound(q.name) || d.sound;
        if (!A || !name || !mayCue(q.name)) break;
        if (!o.sound && d.backup && !A.has(name)) name = d.backup;
        const at = d.placed && o.at && P && Math.hypot(o.at.x - P.position.x, o.at.z - P.position.z) > 3 ? o.at : undefined;
        const said = asked(S, o), gender = said.gender ?? (o.sound && asksSolo(name) ? unnamed(S, { name }, o.at) : undefined);
        A.play(name, { at, volume: (d.volume ?? 1) * (0.75 + k * 0.5), pitch: typeof o.pitch === 'number' && o.pitch > 0 ? Math.min(2, Math.max(0.5, o.pitch)) : undefined, ...(gender && { gender, voice: o.voice ?? said.voice ?? registerOf(gender), ...(o.who ? { who: o.who } : {}), ...(o.appearance && { appearance: o.appearance }) }) });
        out.push(c);
        break;
      }
      case 'rumble': {
        if (d.shake && !o.pattern && ch.includes('shake') && P) break;
        if (this.haptics.play(o.pattern ?? d.rumble, gain, d.rank, q.name)) out.push(c);
        break;
      }
      case 'shake':
        if (d.shake && P && !paused) {
          const a = Math.min(1, d.shake * gain);
          P.shake(a);
          this.haptics.yieldTo(Math.min(1, a * 1.3), 100 + a * 300);
          out.push(c);
          if (ch.includes('rumble')) out.push('rumble');
        }
        break;
      case 'fx':
        if (!paused && this.effect(q)) out.push(c);
        break;
      case 'camera': {
        const cam = P as (typeof P & Cam) | undefined;
        if (!d.lens || !cam?.cameraAccent || paused || (q.auto && (cam.cameraShotActive || this.clock - this.leaned < 0.6))) break;
        this.leaned = this.clock;
        const a: Lens & { strength?: number; kick?: boolean } = { ...d.lens, strength: Math.min(1.2, 0.4 + k), kick: d.group === 'contact' || !!d.shake };
        if (a.side && o.dir && P) {
          const y = P.cameraYaw ?? P.yaw, across = o.dir.x * Math.cos(y) - o.dir.z * Math.sin(y);
          a.side *= across < 0 ? -1 : 1;
        }
        cam.cameraAccent(a);
        out.push(c);
        break;
      }
      case 'gesture':
        if (d.gesture && !paused) {
          const anim = o.gesture ?? d.gesture, secs = anim === 'cheer_pump' ? 1.4 : 1.1;
          if (q.auto) {
            this.after(1.1, () => { if (this.canGesture() && Math.hypot(P.velocity.x, P.velocity.z) < 5 && !S.activities?.active) this.gesture(anim, secs); });
          } else if (!this.canGesture() || !this.gesture(anim, secs)) break;
          out.push(c);
        }
        break;
      default: { const never: never = c; void never; }
    }
    return out;
  }

  holdGesture() { this.gestured = Math.max(this.gestured, this.clock - 1); }

  private canGesture() {
    const S = this.ctx.services, P = S.player as (typeof S.player & { performing?: unknown; traversing?: unknown; melee?: { isFighting?(): boolean } }) | undefined;
    const skate = (S as { skate?: { riding?: boolean } }).skate;
    return !!P?.character?.oneShot && P.mode === 'foot' && !P.dead && P.grounded !== false && !P.performing && !P.traversing && !skate?.riding && !P.melee?.isFighting?.() && this.clock - this.gestured > 3;
  }
  private gesture(anim: NonNullable<(typeof CUES)[CueName]['gesture']>, seconds: number) {
    const ok = (this.ctx.services.player.character.oneShot?.(anim, { seconds, upper: true }) ?? 0) > 0;
    if (ok) this.gestured = this.clock;
    return ok;
  }

  private effect(q: Queued): boolean {
    const S = this.ctx.services, F = S.fx, P = S.player, d = CUES[q.name], o = q.o, k = q.strength;
    const pieces = d.confetti ?? 0;
    if (!F || (!d.fx && !pieces && !d.dust)) return false;
    const inside = !!(S.interiors?.inside || S.env?.indoors);
    const car = !o.at ? P?.vehicle : null, base: V3 | undefined = o.at ?? P?.position;
    if (!base) return false;
    const wide = o.radius ?? (car ? Math.max(0.8, car.size.x * 0.75) : undefined);
    const vel = !o.at && car && P?.velocity ? { x: P.velocity.x, y: 0, z: P.velocity.z } : undefined;
    const color = o.color ?? d.color;
    let any = false;
    if (d.fx && F.accent) {
      const up = d.fx === 'glint' && !o.at ? (car ? car.size.y * 0.8 : 1.25) : 0;
      const radius = d.fx === 'pulse' ? o.radius ?? (car ? car.size.z * 0.8 + 1 : 1.5 + k * 1.4)
        : d.fx === 'glint' ? o.radius ?? (car ? 1.4 : 0.7)
        : d.fx === 'crown' && car && !o.radius ? car.size.z * 0.5 : wide;
      F.accent(d.fx, { x: base.x, y: base.y + up, z: base.z }, { strength: k, color, radius, velocity: vel, height: car ? Math.max(1.6, car.size.y + 0.3) : undefined });
      any = true;
    }
    if (pieces > 0) {
      F.burst('confetti', { x: base.x, y: base.y + (car ? car.size.y : 1) + 0.2, z: base.z }, { count: Math.max(6, Math.round(pieces * (0.6 + k * 0.8) * this.density)), scale: inside ? 0.5 : 0.8, color: o.color, velocity: vel, radius: wide });
      any = true;
    }
    if (d.dust && !inside) {
      F.burst('dust', { x: base.x, y: base.y, z: base.z }, { count: Math.max(2, Math.round((3 + k * 7) * this.density)), scale: 0.35 + k * 0.5, radius: wide, velocity: vel });
      any = true;
    }
    return any;
  }
}

