import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { SoundHandle } from '../../audio/api.ts';
import type { FxKind, FxOpts } from '../../fx/api.ts';
import { Plume } from '../move-feel/stir.ts';
import { FLOORS, clamp, type Cue, type Ground } from './feel-ground.ts';

export const VOICES = 6;
const SPAN = 0.35;
const TEXTURE = 2, GRAIN = 0.2;
export const PARTICLES = 48;

type Soft = FxOpts & { alpha?: number; stream?: boolean; film?: boolean; power?: number; floor?: number; linger?: number };

export class Voices {
  private ctx: Ctx;
  private rng: () => number;
  private ends: number[] = [];
  private grains: number[] = [];
  private due: { t: number; c: Cue }[] = [];
  constructor(ctx: Ctx, name: string) { this.ctx = ctx; this.rng = ctx.rng(name); }

  get live() { const t = this.ctx.time; this.ends = this.ends.filter((e) => e > t); return this.ends.length; }
  get waiting() { return this.due.length; }

  play(cues: readonly Cue[], spare = 0) {
    for (const c of cues) {
      if (!(c[1] > 0.04)) continue;
      if (c[3]) { if (this.due.length < VOICES) this.due.push({ t: c[3], c }); } else this.one(c, spare);
    }
  }
  private one([name, volume, pitch = 1]: Cue, spare: number) {
    const A = this.ctx.services.audio;
    if (!A) return;
    if (spare) {
      const t = this.ctx.time;
      this.grains = this.grains.filter((e) => e > t);
      if (this.grains.length >= TEXTURE) return;
      this.grains.push(t + GRAIN);
    } else {
      if (this.live >= VOICES) return;
      this.ends.push(this.ctx.time + SPAN);
    }
    A.play(name, { volume: Math.min(2.5, volume * (0.93 + this.rng() * 0.14)), pitch: pitch * (0.95 + this.rng() * 0.1) });
  }
  tick(dt: number) {
    if (!this.due.length) return;
    const now: Cue[] = [];
    this.due = this.due.filter((d) => ((d.t -= dt) > 0 ? true : (now.push(d.c), false)));
    for (const c of now) this.one(c, 0);
  }
  clear() { this.due.length = 0; }
}

export class Scrape {
  private ctx: Ctx;
  private h: SoundHandle | null = null;
  name = '';
  level = 0;
  constructor(ctx: Ctx) { this.ctx = ctx; }
  get on() { return !!this.h; }

  set(name: string, level: number, pitch: number, dt: number) {
    const A = this.ctx.services.audio;
    if (!A?.ready) { this.stop(); return; }
    if (this.h && name !== this.name) this.stop();
    if (!this.h) {
      if (level < 0.03) return;
      this.name = name; this.level = level * 0.8;
      this.h = A.loop(name, { volume: this.level });
    } else this.level += (level - this.level) * (1 - Math.exp(-dt * 12));
    this.h.setVolume(this.level);
    this.h.setPitch(pitch);
  }
  stop() { this.h?.stop(); this.h = null; this.name = ''; this.level = 0; }
}

export class Stir {
  private ctx: Ctx;
  private left = PARTICLES;
  private at = 0;
  private plume: Plume;
  constructor(ctx: Ctx) { this.ctx = ctx; this.plume = new Plume(ctx); }

  private take = (count: number) => {
    const t = this.ctx.time;
    this.left = Math.min(PARTICLES, this.left + Math.max(0, t - this.at) * PARTICLES); this.at = t;
    const n = Math.min(Math.round(count), Math.floor(this.left));
    if (n < 1) return 0;
    this.left -= n;
    return n;
  };

  private burst(kind: FxKind, p: V3, count: number, o: Soft) {
    const fx = this.ctx.services.fx;
    if (!fx) return;
    const n = this.take(count);
    if (!n) return;
    fx.burst(kind, { x: p.x, y: p.y + 0.05, z: p.z }, { ...o, count: n });
  }

  kick(g: Ground, p: V3, k: number, vx: number, vz: number, big = false) {
    const f = FLOORS[g], sp = Math.hypot(vx, vz) || 1, dx = vx / sp, dz = vz / sp;
    k = clamp(k);
    if (g === 'wet' || g === 'water') {
      this.burst('splash', p, (big ? 8 : 3) + k * 5, { scale: g === 'water' ? 0.5 + k * 0.3 : 0.45 + k * 0.25, alpha: 0.9, film: g === 'wet', stream: !big, floor: p.y, dir: { x: dx, y: 0.8, z: dz }, velocity: { x: vx * 0.5, y: 0, z: vz * 0.5 } });
      return;
    }
    if (this.plume.kick(g, p, k, vx, vz, big, this.take)) return;
    if (f.dust && (big || f.dusty >= 0.8 || k > 0.45)) {
      const n = f.dusty >= 0.8 ? (big ? 3 : 1 + Math.round(k)) : big ? 1 + Math.round(k) : 1;
      this.burst('dust', p, n, { color: f.dust, scale: (big ? 0.26 : 0.16) + k * 0.12 * (0.5 + f.dusty), alpha: 0.3 + f.dusty * 0.35, linger: 0.5, radius: 0.25, floor: p.y, dir: { x: dx, y: 0.3, z: dz }, velocity: { x: vx * 0.25, y: 0.1, z: vz * 0.25 } });
    }
    if (f.bits) this.burst('debris', p, (big ? 5 : 2) + k * 3, { color: f.bits, scale: 0.5, power: 0.45, floor: p.y, radius: 0.2, dir: { x: dx, y: 0.5, z: dz }, velocity: { x: vx * 0.5, y: 0, z: vz * 0.5 } });
  }
}

export class Hum {
  private ctx: Ctx;
  private until = 0;
  private held = 0;
  constructor(ctx: Ctx) { this.ctx = ctx; }
  pulse(k: number, ms: number) {
    if (this.ctx.time < this.until && k < this.held * 0.7) return;
    this.hold(k, ms); this.ctx.input.rumble(clamp(k), ms);
  }
  hold(k: number, ms: number) {
    if (this.ctx.time < this.until && k < this.held) return;
    this.held = k; this.until = this.ctx.time + ms / 1000;
  }
  get free() { return this.ctx.time >= this.until; }
  hum(k: number, ms: number) { if (this.free) this.ctx.input.rumble(clamp(k, 0, 0.2), ms); }
}
