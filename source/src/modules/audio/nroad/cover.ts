import type { Building, Road } from '../../../core/data.ts';
import type { Geo } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Ear } from '../action/model.ts';
import { clamp, lerp, smoothstep } from '../dsp.ts';
import { SOUNDS } from '../library.ts';
import type { Mixer } from '../mixer.ts';
import type { Reverb } from '../space/scene.ts';

export type CoverKind = 'bridge' | 'passage' | 'garage';
export const KINDS: CoverKind[] = ['bridge', 'passage', 'garage'];

export interface Cover { kind: CoverKind;   amount: number;   height: number;   left: number; right: number }

export type Cast = (from: V3, dir: V3, max: number) => number;
export interface Ground { geo: Pick<Geo, 'buildingAt' | 'buildingsNear' | 'roadsNear' | 'nearestRoad' | 'height'>; ground?: (x: number, z: number, y?: number) => number; cast?: Cast }

const FAR = 24;
const through = (r: Road) => !!r.tunnel || (r.tags?.covered === 'yes' && !r.bridge && r.tags.indoor !== 'yes');
const spanned = (r: Road) => (!!r.bridge && (r.width >= 3 || r.kind === 'rail')) || through(r);
const hollow = (b: Building) => b.kind === 'parking' || !!b.openings?.length;
const UP = { x: 0, y: 1, z: 0 };

export function coverNear(g: Ground, x: number, z: number, r = 30) {
  return !!g.geo.nearestRoad(x, z, r, spanned) || g.geo.buildingsNear(x, z, r).some(hollow);
}

export const kindIn = (left: number, right: number, passage: boolean): CoverKind => (passage && Math.min(left, FAR) + Math.min(right, FAR) < 30 ? 'passage' : 'garage');

export function coverAt(g: Ground, p: V3, rx: number, rz: number, out: Cover): Cover {
  out.amount = 0;
  const o = { x: p.x, y: p.y + 1.2, z: p.z };
  const sides = () => {
    out.right = g.cast ? Math.min(FAR, g.cast(o, { x: rx, y: 0, z: rz }, FAR)) : 6;
    out.left = g.cast ? Math.min(FAR, g.cast(o, { x: -rx, y: 0, z: -rz }, FAR)) : 6;
  };
  const b = g.geo.buildingAt(p.x, p.z);
  if (b && b.kind !== 'canopy' && b.kind !== 'greenhouse' && p.y < (b.baseY || 0) + (b.height || 0) - 2) {
    const way = g.geo.nearestRoad(p.x, p.z, 6, through);
    if (way || hollow(b)) {
      const sky = g.cast ? g.cast(o, UP, 30) + 1.2 : Infinity;
      const height = sky < 10 ? sky : b.kind === 'parking' ? 3.2 : g.cast ? 0 : (b.openings?.[0]?.height ?? 3.5);
      if (height > 1.8) {
        sides();
        out.kind = kindIn(out.left, out.right, !!way || !!b.openings?.some((q) => q.kind === 'passage'));
        out.height = height; out.amount = 1;
        return out;
      }
    }
  }
  for (const h of g.geo.roadsNear(p.x, p.z, 20, spanned)) {
    if (!h.road.bridge) continue;
    const half = Math.max(h.road.width / 2, h.road.kind === 'rail' ? 4 : 1.5), edge = h.dist - half;
    if (edge > 4) continue;
    const pts = h.road.points, a = pts[0], z = pts[pts.length - 1];
    const deck = g.ground ? g.ground(h.x, h.z, p.y + 60) : Math.max(g.geo.height(a[0], a[1]), g.geo.height(z[0], z[1]));
    const clear = deck - p.y;
    if (clear < 2.4 || clear > 20) continue;
    const k = (1 - smoothstep(0, 4, edge)) * lerp(1, 0.5, smoothstep(8, 20, clear));
    if (k > out.amount) { out.amount = k; out.height = Math.max(2.5, clear - 0.8); out.kind = 'bridge'; }
  }
  if (out.amount > 0) sides();
  return out;
}

interface Voicing {   len: number; pre: number; build: number;   bright: number; dark: number; flutter: number; tail: number; early: number;   boom: number; ring: number; low: number; top: number; feedback: number }
export const VOICING: Record<CoverKind, Voicing> = {
  bridge: { len: 0.7, pre: 0.004, build: 0.004, bright: 0.75, dark: 0.25, flutter: 0.028, tail: 0.55, early: 0.55, boom: 6, ring: 220, low: 110, top: 4500, feedback: 0.3 },
  passage: { len: 1.3, pre: 0.003, build: 0.006, bright: 0.65, dark: 0.18, flutter: 0.021, tail: 0.55, early: 0.45, boom: 7, ring: 480, low: 140, top: 3500, feedback: 0.45 },
  garage: { len: 2.2, pre: 0.012, build: 0.03, bright: 0.8, dark: 0.2, flutter: 0, tail: 0.85, early: 0.3, boom: 5, ring: 1100, low: 220, top: 7000, feedback: 0.2 },
};

export function channel(kind: CoverKind, rate: number, c: number): Float32Array {
  const V = VOICING[kind], n = Math.round(rate * V.len), pre = Math.round(V.pre * rate);
  let seed = (c + 1) * 7919 + KINDS.indexOf(kind) * 104729;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 1073741823.5) - 1;
  const k = (q: number) => 1 - (1 - q) ** (48000 / rate);
  const d = new Float32Array(n), fall = Math.exp(-6.9 / n), rise = V.build * rate, fade = n * 0.05;
  let z = 0, env = 1, coef = 0, norm = 0;
  for (let i = 0; i < pre; i++) env *= fall;
  for (let i = pre; i < n; i++) {
    if (((i - pre) & 63) === 0) { coef = k(lerp(V.bright, V.dark, Math.sqrt(i / n))); norm = 1 / Math.sqrt(coef); }
    z += (r() - z) * coef;
    env *= fall;
    d[i] = z * env * norm * (i - pre < rise ? (i - pre) / rise : 1) * (n - i < fade ? (n - i) / fade : 1);
  }
  if (V.flutter) {
    const gap = V.flutter * (c ? 1.09 : 1), w = Math.round(rate * 0.0015);
    for (let j = 1; j < 20; j++) { const i = Math.round(j * gap * rate) + pre; for (let q = 0; q < w && i + q < n; q++) d[i + q] += r() * 3 * 0.85 ** j; }
  }
  let e = 0; for (let i = 0; i < n; i++) e += d[i] * d[i];
  const s = 1 / Math.sqrt(e || 1); for (let i = 0; i < n; i++) d[i] *= s;
  return d;
}

export const LEVEL = 0.42;

interface Tail { verb: ConvolverNode; out: GainNode }
interface Wall { delay: DelayNode; fb: GainNode; level: GainNode }

export class Shelter {
  private ac: BaseAudioContext; private src: AudioNode[];
  private send: GainNode; private hp: BiquadFilterNode; private boom: BiquadFilterNode; private tone: BiquadFilterNode; private out: GainNode;
  private walls: Wall[] = [];
  private tails = new Map<CoverKind, Tail>();
  private diffuse: boolean;
  live = false;
  private kind: CoverKind = 'bridge';

  constructor(ac: BaseAudioContext, src: AudioNode[], dest: AudioNode, diffuse: boolean) {
    this.ac = ac; this.src = src; this.diffuse = diffuse && typeof ac.createConvolver === 'function' && typeof ac.createBuffer === 'function';
    const gain = (v: number) => { const g = ac.createGain(); g.gain.value = v; return g; };
    const filt = (type: BiquadFilterType, f: number, q = 0.6) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
    this.send = gain(0); this.out = gain(1); this.out.connect(dest);
    const hp = (this.hp = filt('highpass', 110)); this.boom = filt('peaking', 260, 1.2); this.tone = filt('lowpass', 5000, 0.5);
    this.send.connect(hp).connect(this.boom).connect(this.tone);
    for (const side of this.diffuse ? [-1, 1] : [-1, 1, -0.6, 0.6]) {
      const delay = ac.createDelay(0.3), fb = gain(0), level = gain(0), damp = filt('lowpass', 2500), pan = ac.createStereoPanner();
      delay.delayTime.value = side < 0 ? 0.03 : 0.037; pan.pan.value = side * 0.9;
      this.tone.connect(delay); delay.connect(damp).connect(fb).connect(delay); delay.connect(level).connect(pan).connect(this.out);
      this.walls.push({ delay, fb, level });
    }
  }

  private half: Float32Array | null = null;
  prepare() {
    const k = this.diffuse ? KINDS.find((q) => !this.tails.has(q)) : undefined;
    if (!k) return false;
    if (!this.half) this.half = channel(k, this.ac.sampleRate, 0); else this.tail(k);
    return true;
  }

  private tail(k: CoverKind) {
    let t = this.tails.get(k);
    if (t) return t;
    const first = KINDS.find((q) => !this.tails.has(q)) === k ? this.half : null;
    if (first) this.half = null;
    const ch = [first ?? channel(k, this.ac.sampleRate, 0), channel(k, this.ac.sampleRate, 1)], b = this.ac.createBuffer(2, ch[0].length, this.ac.sampleRate);
    ch.forEach((c, i) => b.copyToChannel(c as Float32Array<ArrayBuffer>, i));
    const verb = this.ac.createConvolver(), out = this.ac.createGain();
    verb.normalize = false; verb.buffer = b; out.gain.value = 0;
    verb.connect(out).connect(this.out);
    if (this.live) this.tone.connect(verb);
    this.tails.set(k, (t = { verb, out }));
    return t;
  }

  wake(on: boolean) {
    if (on === this.live) return;
    this.live = on;
    if (on) { for (const s of this.src) s.connect(this.send); for (const t of this.tails.values()) this.tone.connect(t.verb); }
    else { for (const s of this.src) s.disconnect(this.send); for (const t of this.tails.values()) this.tone.disconnect(t.verb); }
  }

  set(c: Cover, cabin: number, speed = 0) {
    const now = this.ac.currentTime, to = (p: AudioParam, v: number, tau = 0.06) => p.setTargetAtTime(v, now, tau);
    if (c.amount > 0) { this.wake(true); this.kind = c.kind; if (this.diffuse) this.tail(c.kind); }
    if (!this.live) return;
    const V = VOICING[this.kind];
    to(this.send.gain, c.amount * LEVEL * lerp(1, 0.7, cabin) * lerp(1, 0.75, smoothstep(10, 28, speed)), c.amount > 0 ? 0.05 : 0.12);
    if (c.amount <= 0) return;
    to(this.boom.gain, V.boom); to(this.boom.frequency, V.ring * clamp(Math.sqrt(3.5 / c.height), 0.8, 1.2)); to(this.hp.frequency, V.low);
    to(this.tone.frequency, V.top * (1500 / V.top) ** cabin);
    for (const [k, t] of this.tails) to(t.out.gain, k === this.kind ? V.tail : 0, 0.15);
    const boost = this.diffuse ? 1 : 1.6;
    this.walls.forEach((w, i) => {
      if (i > 1) { to(w.delay.delayTime, (0.05 + V.len * 0.04) * (i > 2 ? 1.21 : 1), 0.25); to(w.level.gain, V.tail * 0.7); to(w.fb.gain, clamp(0.35 + V.len * 0.12, 0, 0.6)); return; }
      const d = i ? c.right : c.left, near = 1 - smoothstep(4, FAR, d);
      to(w.delay.delayTime, clamp((2 * d) / 343, 0.012, 0.11) * (i ? 1.13 : 1), 0.25);
      to(w.level.gain, V.early * boost * lerp(0.45, 1, near));
      to(w.fb.gain, clamp(V.feedback * (this.diffuse ? 1 : 1.2), 0, 0.55));
    });
  }
}

const blank = (): Cover => ({ kind: 'bridge', amount: 0, height: 4, left: FAR, right: FAR });
const usable = (ac: BaseAudioContext | undefined) => !!ac && ['createGain', 'createBiquadFilter', 'createDelay', 'createStereoPanner'].every((f) => typeof (ac as unknown as Record<string, unknown>)[f] === 'function');

export class CoverDrive {
  readonly now: Cover = blank();
  private ahead: Cover = blank();
  private here: Cover = blank();
  private fx: Shelter; private m: Mixer; private g: Ground; private ear: Ear | null;
  private look = 0; private probe = 0; private near = false; private idle = 0; private warm = 1;
  private inside = false; private settled = false; private passed = -9; private clock = 0;
  private at = { x: 0, y: 0, z: 0 }; private car: Vehicle | null = null;

  constructor(m: Mixer, g: Ground, ear: Ear | null, diffuse: boolean) {
    this.m = m; this.g = g; this.ear = ear;
    const front = (m as { drive?: { front: AudioNode } | null }).drive?.front;
    this.fx = new Shelter(m.ac, front ? [m.input.sfx, front] : [m.input.sfx], m.space.output, diffuse);
  }

  over(r: Reverb): Reverb {
    if (this.now.amount <= 0.3) return r;
    return { ...r, wet: r.wet * 0.4, taps: [] };
  }

  update(dt: number, v: Vehicle | null | undefined) {
    this.clock += dt;
    if (this.warm >= 0 && v && (this.warm -= dt) <= 0) this.warm = this.fx.prepare() ? 0.5 : -1;
    if (!v) { this.near = false; this.car = null; if (this.fx.live || this.now.amount) this.rest(dt); return; }
    if (v !== this.car) { this.car = v; this.settled = this.inside = false; this.look = this.probe = 0; }
    const p = v.position, sp = v.speed || 0;
    if ((this.look -= dt) <= 0) { this.look = 0.4; this.near = coverNear(this.g, p.x, p.z, 15 + Math.abs(sp) * 0.6); }
    if (!this.near) { this.settled = true; if (this.fx.live || this.now.amount) this.rest(dt); return; }
    if ((this.probe -= dt) > 0) return;
    this.probe = 0.08;
    const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), rx = -fz, rz = fx;
    coverAt(this.g, p, rx, rz, this.here);
    const lead = sp * 0.12;
    this.at.x = p.x + fx * lead; this.at.y = p.y; this.at.z = p.z + fz * lead;
    coverAt(this.g, this.at, rx, rz, this.ahead);
    const c = this.ahead.amount > this.here.amount ? this.ahead : this.here;
    if (this.inside && c.kind !== 'bridge' && this.now.kind !== 'bridge') c.kind = this.now.kind;
    if (c.amount > 0) Object.assign(this.now, c); else this.now.amount = 0;
    const inside = this.inside ? c.amount > 0.2 : c.amount > 0.5;
    if (inside !== this.inside) {
      this.inside = inside;
      const rush = smoothstep(9, 28, Math.abs(sp));
      if (rush > 0.05 && this.settled && this.clock - this.passed > 0.6) {
        this.passed = this.clock;
        const def = SOUNDS.get('whoosh_heavy');
        if (def) this.m.play(def, { volume: (inside ? 0.55 : 0.3) * rush, pitch: 0.75 + rush * 0.2, cutoff: lerp(6000, 1500, this.ear?.cabin ?? 0) });
      }
    }
    this.settled = true;
    this.fx.set(this.now, this.ear?.cabin ?? 0, Math.abs(sp));
    this.sleep(0.08);
  }

  private rest(dt: number) {
    if (this.now.amount > 0) { this.now.amount = 0; this.inside = false; this.fx.set(this.now, 0); }
    this.sleep(dt);
  }
  private sleep(dt: number) {
    this.idle = this.now.amount > 0 ? 0 : this.idle + dt;
    if (this.idle > 3) this.fx.wake(false);
  }
}

export function coverFor(ctx: Ctx, m: Mixer, ear: Ear | null): CoverDrive | null {
  if (!usable(m.ac) || !ctx.geo?.nearestRoad || !m.space?.output) return null;
  const w = ctx.services.world, ph = ctx.physics;
  const cast: Cast | undefined = ph?.raycast ? (from, dir, max) => {
    const h = ph.raycast(from, dir, max, GROUP.static | (dir.y > 0.5 ? GROUP.ground : 0));
    return h && !/tree|prop|trunk|post|lamp|sign|hedge|pole/.test(h.tag?.kind ?? '') ? h.dist : Infinity;
  } : undefined;
  return new CoverDrive(m, { geo: ctx.geo, ground: w?.groundY ? (x, z, y) => w.groundY(x, z, y) : undefined, cast }, ear, m.maxVoices > 20);
}
