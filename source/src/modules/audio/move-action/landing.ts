
import { apart, keepLatest } from '../backlog.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { BrawlPose } from '../../characters/api.ts';
import type { Ped } from '../../pedestrians/api.ts';
import type { MeleeBeat } from '../action/melee-cues.ts';
import type { Cue } from '../action/model.ts';
import type { Out } from '../action/stage.ts';
import { clamp } from '../dsp.ts';
import { SOUNDS } from '../library.ts';
import type { Clip, Mixer, PlayOpts } from '../mixer.ts';
import { withSlice } from '../samples.ts';

type Pose = Pick<BrawlPose, 'point' | 'scale' | 'clip'>;

const LATEST = 1.2;
const AHEAD = 0.025;
const PREROLL = 0.012;
const DOWN_AT = 0.32;

export class Descent {
  private top: number;
  private last: number;
  private held = 0;
  private fastest = 0;
  private age = 0;
  constructor(h: number) { this.top = this.last = h; }

  get falling() { return this.top - this.last > 0.15; }

  step(h: number, dt: number) {
    this.age += dt; this.held += dt;
    if (this.age >= LATEST) return true;
    if (Math.abs(h - this.last) < 1e-4) return this.falling && h < 0.75 && this.held > 0.08;
    const speed = (this.last - h) / this.held;
    this.held = 0; this.last = h;
    if (h > this.top) this.top = h;
    if (!this.falling) return false;
    if (speed > this.fastest) this.fastest = speed;
    return h - Math.max(0, speed) * AHEAD < 0.26 || (h < 0.75 && this.fastest > 0.8 && speed < this.fastest * 0.4);
  }
}

export function thudAt(x: Float32Array, rate: number) {
  const w = Math.max(1, Math.round(rate * 0.005)), n = Math.floor(x.length / w), env = new Float32Array(n);
  let peak = 0;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = i * w; j < (i + 1) * w; j++) s += x[j] * x[j];
    env[i] = Math.sqrt(s / w);
    if (env[i] > peak) peak = env[i];
  }
  let i = 0;
  while (i < n && env[i] < peak * 0.5) i++;
  const hit = i;
  while (i > 0 && hit - i < 4 && env[i - 1] > peak * 0.25) i--;
  return (i * w) / rate;
}

export class Thuds {
  private m: Mixer;
  private cut = new WeakMap<AudioBuffer, AudioBuffer>();
  private last: AudioBuffer | null = null;
  constructor(m: Mixer) { this.m = m; }

  warm() {
    const d = SOUNDS.get('body_fall');
    if (d && this.m.clips?.has(d.name)) this.m.clips.get(d, () => {});
  }

  private trimmed(b: AudioBuffer) {
    let t = this.cut.get(b);
    if (t) return t;
    const at = withSlice(b, 0, 0, Math.min(b.length, b.sampleRate * 2), (x) => thudAt(x, b.sampleRate));
    const from = Math.round((at - PREROLL) * b.sampleRate);
    if (from < b.sampleRate * 0.02) t = b;
    else {
      const n = b.length - from, up = Math.max(1, Math.round(PREROLL * b.sampleRate)), out = this.m.ac.createBuffer(b.numberOfChannels, n, b.sampleRate);
      for (let c = 0; c < b.numberOfChannels; c++) withSlice(b, c, from, n, (x) => {
        for (let i = 0; i < up && i < n; i++) x[i] *= i / up;
        out.copyToChannel(x, c);
      });
      t = out;
    }
    this.cut.set(b, t);
    return t;
  }

  play(volume: number, o: PlayOpts): boolean {
    const d = SOUNDS.get('body_fall'), list: Clip[] | null | undefined = d && this.m.clips?.has(d.name) ? this.m.clips.get(d) : null;
    if (!d || !list?.length) return false;
    const pool = list.length > 1 ? list.filter((c) => c.buffer !== this.last) : list, c = pool[Math.floor(this.m.rng() * pool.length)];
    this.last = c.buffer;
    this.m.start(d, { buffer: this.trimmed(c.buffer), gain: c.gain, authored: true }, { range: d.range, ...o, volume: volume * (0.9 + this.m.rng() * 0.2), pitch: (o.pitch ?? 1) * (1 + (this.m.rng() * 2 - 1) * d.jitter) });
    return true;
  }
}

export interface Blow { by?: string; outcome?: string; health?: number; damage?: number; guardBroken?: boolean; brokeGuard?: boolean }
export const floorsPlayer = (e: Blow) => e.by === 'opponent' && e.outcome !== 'blocked' && e.health !== undefined && e.health <= 0 && (e.damage ?? 0) > 0;
export const breaksGuard = (e: Blow) => !!(e.guardBroken || e.brokeGuard);

export function weigh(b: MeleeBeat, e: Blow): MeleeBeat {
  if (b.move !== 'hit') return b;
  if (floorsPlayer(e)) return { ...b, heavy: true, accent: true, weight: Math.max(b.weight, 0.9) };
  if (breaksGuard(e)) return { ...b, heavy: true, weight: Math.max(b.weight, 0.8) };
  return b;
}
export const guardGives = (e: Blow): Cue[] => (breaksGuard(e) ? [{ name: 'melee_guard', volume: 1.3, pitch: 0.82 }] : []);

interface Watched { pose: () => Pose | null; feet: V3; fall: Descent; age: number; due: number; land: () => void }

export class Landings {
  private ctx: Ctx; private out: Out;
  private thuds: Thuds;
  private watched: Watched[] = [];
  private at: V3 = { x: 0, y: 0, z: 0 };
  constructor(ctx: Ctx, m: Mixer, out: Out) { this.ctx = ctx; this.out = out; this.thuds = new Thuds(m); }

  warm() { this.thuds.warm(); }

  plain() {
    const c = this.ctx.services.characters?.clipInfo?.('down');
    return c ? clamp(c.impact ?? c.duration * DOWN_AT, 0.3, 1.2) : 0.5;
  }

  private height(p: Pose, feet: V3) { return (p.point('body', this.at).y - feet.y) / (p.scale || 1); }

  voice(cues: Cue[], due: number, ped: object | undefined, o: PlayOpts, scale: number) {
    const rest = (l: Cue[]) => { if (l.length) this.out.play(l, o, scale); };
    const sound = (l: Cue[]) => rest(l.filter((c) => c.name !== 'body_fall' || !this.thuds.play(c.volume * scale * 0.8, { ...o, pitch: c.pitch, delay: c.delay || undefined })));
    const S = this.ctx.services.player?.melee, who = ped as Ped | undefined;
    const pose = () => (who && S?.poseOf?.(who)) || null, p = pose();
    if (!who?.position || !p?.clip?.startsWith('knockdown_')) { sound(cues); return; }
    const now = cues.filter((c) => (c.delay ?? 0) >= due - 1e-6).map((c) => ({ ...c, delay: Math.max(0, (c.delay ?? 0) - due) }));
    rest(cues.filter((c) => (c.delay ?? 0) < due - 1e-6));
    keepLatest(this.watched, { pose, feet: who.position, fall: new Descent(this.height(p, who.position)), age: 0, due, land: () => sound(now) });
  }

  update(dt: number) {
    if (!this.watched.length || dt <= 0) return;
    for (let i = this.watched.length - 1; i >= 0; i--) {
      const w = this.watched[i], p = w.pose();
      w.age += dt;
      const down = p ? w.fall.step(this.height(p, w.feet), dt) || (!w.fall.falling && w.age > w.due + 0.25) : w.age >= w.due;
      if (down) { this.watched.splice(i, 1); apart(() => w.land()); }
    }
  }
  clear() { this.watched.length = 0; }
}
