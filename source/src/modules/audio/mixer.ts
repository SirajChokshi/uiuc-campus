import type { V3 } from '../../core/physics.ts';
import type { SoundHandle } from './api.ts';
import type { Bus } from './catalog.ts';
import { clamp, loudness, mulberry, peakOf, type Pcm, type Rng } from './dsp.ts';
import { guardMixer, heardDef, heardVoice } from './peaceful-audio/guard.ts';
import { bedOf, type BedPlayer } from './hillclimb/stpeak-beds.ts';
import { packed, playable } from './hillclimb/mem-sfx-pack.ts';
import { ListenerPose, VoiceGlides } from './slim/gather-glide.ts';
import { glidesFor } from './move-foot/panning.ts';
import { SOUNDS, renderSound, type SoundDef } from './library.ts';
import { runJob, type Done, type Job } from './jobs.ts';
import { Ducking, DUCK_BUSES, sustainFor, type DuckBus } from './space/duck.ts';
import { eachChannel } from './samples.ts';
import { SpaceFx } from './space/reverb.ts';
import type { Reverb } from './space/scene.ts';
import { SynthQueue } from './synthq.ts';
import { Ahead } from './ahead.ts';
import type { DriveMix } from './nsound/drivemix.ts';
import type { Tuning } from './recorded/tuning.ts';
import { isGender, voiceGender, type Gender } from '../characters/api.ts';
import { fits, fitting, genderOfRegister, hasVoices, isSolo, registerOf, type Register } from './voice/register.ts';

export type { Register };
export interface Clip { buffer: AudioBuffer; gain: number; voice?: Register;   impact?: boolean; rpm?: number; speed?: number; title?: string }
export interface ClipSource {
  has(name: string): boolean;
  get(def: SoundDef, ready?: () => void): Clip[] | null;
}

export interface Takes {
  tuning(name: string): Tuning | null;
  bare(name: string): boolean;
  standIn(name: string): string | null;
  pick(list: Clip[], rng: Rng, voice?: Register): Clip | null;
}

export interface Variant extends Clip { authored: boolean }
export interface PlayOpts { at?: V3 | null; volume?: number; pitch?: number; delay?: number; range?: number; bus?: Bus; cutoff?: number;   outside?: boolean;   force?: boolean;   carry?: number;   voice?: Register;   gender?: Gender;   cheap?: boolean;   pan?: number }

export interface Occluder { occlude(p: V3, name: string): number;   outside?(p: V3): boolean }

export const BUSES: Bus[] = ['sfx', 'ambience', 'ui', 'stinger', 'music'];
const TRIM: Record<Bus, number> = { sfx: 1, ambience: 0.75, music: 1, ui: 0.95, stinger: 1 };
const BORROW: Record<string, string> = { amb_throng: 'amb_classroom', amb_crowd_group: 'amb_classroom', bowl_roar: 'cheer' };
const CARRY: [RegExp, number][] = [[/^thunder|chimes|^bell$/, 0.7], [/^helicopter|^train_horn|distant_/, 0.6], [/^(siren|explosion)/, 0.3]];
const recipe = (def: SoundDef, bare: boolean, voice?: Register) => (bare ? `${def.name}#bare` : def.name) + (voice ? `#${voice}` : '');
const synthJob = (def: SoundDef, variant: number, bare: boolean, voice?: Register): Job => ({ kind: 'sound', name: def.name, variant, ...(bare && { bare }), ...(voice && { gender: genderOfRegister(voice) }) });
const fin = (v: number | undefined, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const valid = (p?: V3 | null): p is V3 => !!p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
export const audible = (range: number) => range * 14;

function toBuffer(ac: BaseAudioContext, p: Pcm) {
  const b = ac.createBuffer(p.ch.length, p.ch[0].length, p.rate);
  p.ch.forEach((c, i) => b.copyToChannel(c as Float32Array<ArrayBuffer>, i));
  return b;
}

export function matchGain(b: AudioBuffer, level: number, whole: boolean) {
  let l = 0, pk = 0;
  eachChannel(b, Math.min(2, b.numberOfChannels), Math.min(b.length, Math.trunc(b.sampleRate * 20)), (c) => {
    l = Math.max(l, loudness({ rate: b.sampleRate, ch: [c] }, whole)); pk = Math.max(pk, peakOf(c));
  });
  return l < 1e-5 ? 0 : clamp(Math.min(level / l, 1.2 / pk), 0.05, 6);
}

export class Voice implements SoundHandle {
  readonly src: AudioBufferSourceNode;
  readonly out: GainNode;
  private pan: PannerNode | null = null;
  private filt: BiquadFilterNode | null = null;
  private side: StereoPannerNode | null = null;
  private m: Mixer;
  volume: number; pitch: number; base: number; cutoff: number;
  pos: V3 | null;
  range: number;
  alive = true;
  readonly name: string;
  readonly authored: boolean;
  readonly rpm?: number;
  readonly speed?: number;
  readonly start: number;
  readonly loop: boolean;
  blocked = 0;
  blockedTo = 0;
  readonly carry: number;
  outside: boolean;
  private glides = new VoiceGlides();
  private bed: BedPlayer | null = null;

  constructor(m: Mixer, name: string, v: Variant, o: PlayOpts, loop: boolean, dest: AudioNode) {
    const ac = m.ac;
    this.m = m; this.name = name; this.loop = loop; this.authored = v.authored; this.rpm = v.rpm; this.speed = v.speed;
    this.base = v.gain; this.volume = clamp(fin(o.volume, 1), 0, 4); this.pitch = clamp(fin(o.pitch, 1), 0.1, 6);
    this.cutoff = fin(o.cutoff, 22000); this.range = fin(o.range, 6);
    this.pos = valid(o.at) ? { x: o.at.x, y: o.at.y, z: o.at.z } : null;
    this.start = ac.currentTime + clamp(fin(o.delay, 0), 0, 120);
    this.outside = !!o.outside;
    this.carry = fin(o.carry, CARRY.find(([re]) => re.test(name))?.[1] ?? 0);
    if (this.pos && m.occluder && this.carry < 1) this.blocked = this.blockedTo = m.measureBlock(this);
    const src = (this.src = ac.createBufferSource()), bed = bedOf(v.buffer);
    if (!bed) { src.buffer = playable(v.buffer); src.loop = loop; src.playbackRate.value = this.pitch; }
    this.out = ac.createGain();
    let node: AudioNode = this.out;
    if (this.pos || o.cutoff) {
      this.filt = ac.createBiquadFilter(); this.filt.type = 'lowpass'; this.filt.Q.value = 0.5;
      node.connect(this.filt); node = this.filt;
    }
    if (this.pos) {
      const p = (this.pan = ac.createPanner());
      p.panningModel = m.hrtf && loop && !o.cheap ? 'HRTF' : 'equalpower';
      p.distanceModel = 'inverse'; p.refDistance = this.range; p.rolloffFactor = 1.3; p.maxDistance = 10000;
      setPos(p, m.spread(this.pos));
      this.glides = glidesFor();
      node.connect(p); node = p;
    } else if (o.pan !== undefined && ac.createStereoPanner) {
      const p = (this.side = ac.createStereoPanner());
      p.pan.value = clamp(fin(o.pan, 0), -1, 1);
      if (v.buffer.numberOfChannels === 1) this.base *= Math.SQRT2;
      node.connect(p); node = p;
    }
    if (heardVoice(name)) node.connect(dest);
    if (!bed) src.connect(this.out);
    this.refresh(true);
    src.onended = () => this.dispose();
    const offset = loop ? m.rng() * v.buffer.duration * 0.95 : 0;
    if (bed) this.bed = bed.play(this.out, this.start, loop, this.pitch, () => this.dispose());
    else src.start(this.start, offset);
  }

  refresh(now = false) {
    let g = this.base * this.volume, cut = this.cutoff;
    if (this.pos) {
      const d = this.m.dist(this.pos), lim = audible(this.range);
      g *= clamp(1 - (d - lim * 0.6) / (lim * 0.4));
      cut = Math.min(cut, 20000 * Math.exp(-Math.max(0, d - this.range) / (this.range * 5 + 30)) + 700);
      if (this.blocked > 0.01) { g *= 1 - 0.68 * this.blocked; cut = Math.min(cut, 20000 * (500 / 20000) ** this.blocked); }
    }
    const t = this.m.ac.currentTime;
    cut = Math.min(cut, this.m.ac.sampleRate / 2);
    if (now) {
      if (this.loop) { this.out.gain.setValueAtTime(0, this.start); this.out.gain.linearRampToValueAtTime(g, this.start + 0.04); }
      else this.out.gain.value = g;
      if (this.filt) this.filt.frequency.value = cut;
    } else {
      if (this.pan && this.pos) { const at = this.m.spread(this.pos); if (this.pan.positionX) this.glides.move(this.pan, at, t, 0.03); else setPos(this.pan, at, t); }
      const glide = Math.abs(this.blocked - this.blockedTo) > 0.02;
      this.glides.gain.set(this.out.gain, g, Math.max(t, this.start + 0.05), glide ? 0.15 : 0.04);
      if (this.filt) this.glides.cut.set(this.filt.frequency, cut, t, glide ? 0.15 : 0.06);
    }
  }
  setVolume(v: number) { v = clamp(fin(v, this.volume), 0, 4); if (!this.alive || Math.abs(v - this.volume) < 0.002) return; this.volume = v; this.refresh(); }
  setPitch(p: number) { p = clamp(fin(p, this.pitch), 0.1, 6); if (!this.alive || Math.abs(p - this.pitch) < 0.001) return; this.pitch = p; if (this.bed) this.bed.setPitch(p); else this.src.playbackRate.setTargetAtTime(p, this.m.ac.currentTime, 0.04); }
  setCutoff(c: number) { if (!this.alive || !this.filt || Math.abs(c - this.cutoff) < this.cutoff * 0.03) return; this.cutoff = clamp(c, 60, 22000); this.refresh(); }
  setPosition(p: V3) {
    if (!this.alive || !this.pan || !this.pos || !valid(p)) return;
    if (this.pos.x === p.x && this.pos.y === p.y && this.pos.z === p.z) return;
    this.pos.x = p.x; this.pos.y = p.y; this.pos.z = p.z;
    this.refresh();
  }
  setPan(x: number) { if (this.alive && this.side) this.side.pan.setTargetAtTime(clamp(fin(x, 0), -1, 1), this.m.ac.currentTime, 0.08); }
  stop(fade = 0.08) {
    if (!this.alive) return;
    this.alive = false; this.m.voices.delete(this);
    const t = Math.max(this.m.ac.currentTime, this.start);
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setTargetAtTime(0, t, fade / 3);
    if (this.bed) { this.bed.stop(t + fade * 1.6); return; }
    try { this.src.stop(t + fade * 1.6); } catch { this.dispose(); }
  }
  private dispose() {
    this.alive = false; this.m.voices.delete(this);
    this.src.disconnect(); this.out.disconnect(); this.filt?.disconnect(); this.pan?.disconnect(); this.side?.disconnect();
  }
}

function setPos(p: PannerNode, v: V3, t?: number) {
  if (p.positionX) {
    if (t === undefined) { p.positionX.value = v.x; p.positionY.value = v.y; p.positionZ.value = v.z; }
    else { p.positionX.setTargetAtTime(v.x, t, 0.03); p.positionY.setTargetAtTime(v.y, t, 0.03); p.positionZ.setTargetAtTime(v.z, t, 0.03); }
  } else p.setPosition(v.x, v.y, v.z);
}

export class Loop implements SoundHandle {
  voice: Voice | null = null;
  volume = 1; pitch = 1; cutoff = 22000;
  at: V3 | null;
  stopped = false;
  waiting = false;
  readonly def: SoundDef;
  readonly opts: PlayOpts;
  readonly range: number;
  private m: Mixer;
  constructor(m: Mixer, def: SoundDef, o: PlayOpts) {
    this.m = m; this.def = def; this.opts = o;
    this.volume = clamp(fin(o.volume, 1), 0, 4); this.pitch = clamp(fin(o.pitch, 1), 0.1, 6);
    this.range = fin(o.range, def.range); this.cutoff = fin(o.cutoff, 22000);
    this.at = valid(o.at) ? { x: o.at.x, y: o.at.y, z: o.at.z } : null;
    if (heardDef(def, o.at) !== def) { this.stopped = true; return; }
    m.loops.add(this);
    this.sync();
  }
  sync() {
    if (this.stopped) return;
    const near = !this.at || this.m.dist(this.at) < audible(this.range) * (this.voice ? 1.1 : 1);
    if (!near) { this.voice?.stop(0.3); this.voice = null; return; }
    if (this.voice) return;
    if (this.waiting) return;
    this.waiting = true;
    this.m.load(this.def, (v) => {
      this.waiting = false;
      if (this.stopped || this.voice) return;
      this.voice = this.m.start(this.def, v, { ...this.opts, pan: this.panTo ?? this.opts.pan, at: this.at, volume: this.volume, pitch: this.pitch, range: this.range, delay: 0, cutoff: this.opts.cutoff ? this.cutoff : undefined }, true);
    }, true, this.opts.voice, this.opts.gender);
  }
  setVolume(v: number) { this.volume = clamp(fin(v, this.volume), 0, 4); this.voice?.setVolume(this.volume); }
  setPitch(p: number) { this.pitch = clamp(fin(p, this.pitch), 0.1, 6); this.voice?.setPitch(this.pitch); }
  setCutoff(c: number) { this.cutoff = fin(c, this.cutoff); this.voice?.setCutoff(this.cutoff); }
  setPosition(p: V3) { if (!valid(p)) return; this.at = { x: p.x, y: p.y, z: p.z }; this.voice?.setPosition(p); }
  private panTo?: number;
  setPan(x: number) { this.panTo = x; this.voice?.setPan(x); }
  stop(fade = 0.15) { this.stopped = true; this.voice?.stop(fade); this.voice = null; this.m.loops.delete(this); }
}

export class Mixer {
  readonly ac: BaseAudioContext;
  readonly input = {} as Record<Bus, GainNode>;
  readonly voices = new Set<Voice>();
  readonly loops = new Set<Loop>();
  readonly listener = { x: 0, y: 0, z: 0 };
  private fwd = { x: 0, z: -1 };
  private tmp = { x: 0, y: 0, z: 0 };
  private pose = new ListenerPose();

  spread(p: V3): V3 {
    const l = this.listener, f = this.fwd, t = this.tmp;
    const dx = p.x - l.x, dy = p.y - l.y, dz = p.z - l.z;
    let a = dx * f.x + dz * f.z, s = dz * f.x - dx * f.z;
    const h = Math.hypot(a, s);
    s *= 0.75; a += (a < 0 ? -1 : 1) * Math.abs(s) * 0.6;
    const k = h / (Math.hypot(a, s) || 1);
    t.x = l.x + (a * f.x - s * f.z) * k; t.y = l.y + dy; t.z = l.z + (a * f.z + s * f.x) * k;
    return t;
  }
  readonly rng: Rng;
  readonly analyser: AnalyserNode;
  private outdoor: Record<'sfx' | 'ambience', GainNode>;
  private muffles: Record<'sfx' | 'ambience', BiquadFilterNode> = {} as Record<'sfx' | 'ambience', BiquadFilterNode>;
  readonly ducking: Ducking;
  readonly space: SpaceFx;
  private sealed = { ambience: 0, sfx: 0 };
  occluder: Occluder | null = null;
  readonly emphasis: Record<DuckBus, number> = { ambience: 0, music: 0, traffic: 0 };
  private blockBudget = 6;
  private cursor = 0;
  hrtf = false;
  maxVoices = 40;
  clips: ClipSource | null = null;
  takes: Takes | null = null;
  private master: GainNode;
  private world: GainNode;
  private synth = new Map<string, Variant[]>();
  private pending = new Map<string, ((v: Variant) => void)[]>();
  private last = new Map<string, number>();
  private lastVar = new Map<string, number>();
  private q: SynthQueue | null;
  private syncT = 0;
  drive: DriveMix | null = null;
  onPlay?: (name: string, authored: boolean) => void;
  onFault?: (e: unknown) => void;

  constructor(ac: BaseAudioContext, opts: { threaded?: boolean; seed?: number; maxVoices?: number; reverb?: boolean; hrtf?: boolean } = {}) {
    this.ac = ac; this.rng = mulberry(opts.seed ?? 1, 'mixer');
    this.maxVoices = opts.maxVoices ?? 40; this.hrtf = !!opts.hrtf;
    this.q = opts.threaded ? new SynthQueue(true) : null;
    const gain = (v = 1) => { const g = ac.createGain(); g.gain.value = v; return g; };
    this.master = gain();
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.25;
    const pre = gain(0.5), clip = ac.createWaveShaper(), curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) { const x = (i / 1024 - 1) * 2, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28)); }
    clip.curve = curve;
    this.analyser = ac.createAnalyser(); this.analyser.fftSize = 1024;
    this.master.connect(comp).connect(pre).connect(clip).connect(this.analyser).connect(ac.destination);

    this.world = gain(); this.world.connect(this.master);
    for (const b of BUSES) { this.input[b] = gain(TRIM[b]); if (b === 'ui' || b === 'stinger') this.input[b].connect(this.master); }
    const dk = (this.ducking = new Ducking(ac));
    this.input.sfx.connect(this.world);
    dk.onDaze = (k, t, hold) => {
      const open = Math.min(20000, ac.sampleRate / 2);
      for (const b of ['sfx', 'ambience'] as const) {
        const f = this.muffles[b].frequency, rest = Math.min(open, 20000 * (450 / 20000) ** this.sealed[b]);
        f.cancelScheduledValues(ac.currentTime);
        f.setTargetAtTime(Math.min(rest, 20000 * 0.05 ** k), t + 0.05, 0.05);
        f.setTargetAtTime(rest, t + hold, 0.5);
      }
    };
    this.input.music.connect(dk.out.music).connect(this.world);
    const rumble = ac.createBiquadFilter(), mud = ac.createBiquadFilter();
    rumble.type = 'highpass'; rumble.frequency.value = 45; rumble.Q.value = 0.5;
    mud.type = 'peaking'; mud.frequency.value = 280; mud.Q.value = 0.9; mud.gain.value = -2;
    this.input.ambience.connect(rumble).connect(mud).connect(dk.out.ambience).connect(this.world);
    const out = (b: 'sfx' | 'ambience') => {
      const g = gain(), f = ac.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = 20000; f.Q.value = 0.5;
      if (b === 'sfx') g.connect(f).connect(dk.out.traffic).connect(this.input.sfx); else g.connect(f).connect(this.input[b]);
      this.muffles[b] = f;
      return g;
    };
    this.outdoor = { sfx: out('sfx'), ambience: out('ambience') };
    guardMixer(this, silentVoice, silentLoop);
    this.space = new SpaceFx(ac, this.input.sfx, this.world, opts.reverb !== false);
    if (opts.reverb !== false) this.space.set({ kind: 'street', wet: 0.08, taps: [], feedback: 0, tone: 3200 }, 0);
  }

  measureBlock(v: { pos: V3 | null; name: string; carry: number }) {
    if (!this.occluder || !v.pos || this.dist(v.pos) < 4) return 0;
    try { return clamp(this.occluder.occlude(v.pos, v.name) * (1 - v.carry)); } catch { return 0; }
  }
  get facing() { return this.fwd; }


  dist(p: V3) { const l = this.listener; return Math.hypot(p.x - l.x, p.y - l.y, p.z - l.z); }

  setListener(p: V3, f: V3) {
    if (!valid(p) || !valid(f)) return;
    this.listener.x = p.x; this.listener.y = p.y; this.listener.z = p.z;
    const n = Math.hypot(f.x, f.z);
    if (n > 1e-3) { this.fwd.x = f.x / n; this.fwd.z = f.z / n; }
    const l = this.ac.listener;
    if (l.positionX) this.pose.set(l, p, f);
    else { l.setPosition(p.x, p.y, p.z); l.setOrientation(f.x, f.y, f.z, 0, 1, 0); }
  }

  setVolume(v: number) { this.master.gain.setTargetAtTime(v * 0.85, this.ac.currentTime, 0.03); }
  setBus(b: Bus, v: number) { this.input[b].gain.setTargetAtTime(v * TRIM[b], this.ac.currentTime, 0.03); if (b === 'sfx') this.drive?.front.gain.setTargetAtTime(v * TRIM[b], this.ac.currentTime, 0.03); }
  setPaused(p: boolean) { this.world.gain.setTargetAtTime(p ? 0.25 : 1, this.ac.currentTime, 0.1); }
  setSpace(muffle: number, reverb: number) {
    this.seal(muffle, muffle, 0.25);
    this.space.set({ kind: muffle > 0.5 ? (reverb >= 0.6 ? 'hall' : 'room') : 'street', wet: reverb + 0.06, taps: [], feedback: 0, tone: 3200 }, 0.25);
  }
  seal(amb: number, sfx: number, tau: number) {
    const t = this.ac.currentTime;
    for (const [b, k] of [['ambience', amb], ['sfx', sfx]] as const) {
      const f = Math.min(this.ac.sampleRate / 2, 20000 * (450 / 20000) ** k), g = 1 - 0.7 * k;
      this.sealed[b] = k;
      if (tau <= 0) { this.muffles[b].frequency.setValueAtTime(f, t); this.outdoor[b].gain.setValueAtTime(g, t); }
      else { this.muffles[b].frequency.setTargetAtTime(f, t, tau); this.outdoor[b].gain.setTargetAtTime(g, t, tau); }
    }
  }
  reflect(r: Reverb, tau = 0.35) {
    this.space.set(r, tau);
    this.space.face(this.fwd.x, this.fwd.z);
  }
  insert(first: AudioNode, last: AudioNode) {
    const from: AudioNode = (this as { drive?: { car: AudioNode } | null }).drive?.car ?? this.input.sfx;
    try { from.disconnect(this.world); } catch { return false; }
    from.connect(first); last.connect(this.world);
    return true;
  }
  hasClip(name: string) { return !!this.clips?.has(name); }

  job(j: Job, cb: (d: Done) => void, urgent = true) { if (this.q) this.q.add(j, cb, urgent); else cb(runJob(j)); }
  buffer(p: Pcm) { return toBuffer(this.ac, p); }

  private bare(def: SoundDef) { return !!this.takes?.bare(def.name); }
  private store(def: SoundDef, pcm: Pcm, bare: boolean): Variant {
    const v = { buffer: packed(this.ac, this.buffer(pcm), def), gain: 1, authored: false }, key = recipe(def, bare);
    const list = this.synth.get(key);
    if (list) list.push(v); else this.synth.set(key, [v]);
    return v;
  }
  private choose<T>(name: string, list: T[]): T {
    let i = Math.floor(this.rng() * list.length);
    if (list.length > 1 && i === this.lastVar.get(name)) i = (i + 1) % list.length;
    this.lastVar.set(name, i);
    return list[i];
  }
  speakerAt: ((def: SoundDef, at: V3 | null | undefined) => Gender) | null = null;
  private voiceFor(def: SoundDef, o: PlayOpts): Register | undefined {
    if (!hasVoices(def)) return undefined;
    if (isGender(o.gender)) return registerOf(o.gender);
    if (o.voice) { const g = voiceGender(o.voice); if (g) return registerOf(g); }
    return isSolo(def) && this.speakerAt ? registerOf(this.speakerAt(def, o.at)) : undefined;
  }
  private keep(def: SoundDef, pcm: Pcm, bare: boolean, voice?: Register): Variant {
    if (!voice) return this.store(def, pcm, bare);
    const from = recipe(def, bare), had = this.synth.get(from);
    this.synth.delete(from);
    const v = this.store(def, pcm, bare);
    if (had) this.synth.set(from, had); else this.synth.delete(from);
    v.voice = voice;
    const key = recipe(def, bare, voice), list = this.synth.get(key);
    if (list) list.push(v); else this.synth.set(key, [v]);
    return v;
  }
  private authored(def: SoundDef, c = this.clips?.get(def), voice?: Register): Variant | null {
    if (!c?.length) return null;
    if (voice) {
      const own = fitting(c, voice);
      c = own.length ? own : c.filter((k) => fits(def, k, voice));
      if (!c.length) return null;
    }
    const k = this.takes?.tuning(def.name) ? this.takes.pick(c, this.rng, voice) : this.choose(def.name, c);
    return k && { ...k, authored: true };
  }

  load(def: SoundDef, cb: (v: Variant) => void, urgent = true, reg?: Register, gender?: Gender) {
    const voice = hasVoices(def) ? (isGender(gender) ? registerOf(gender) : reg) : undefined;
    const from = this.borrowed(def);
    const c = this.clips ? this.clips.get(from, () => this.load(def, cb, urgent, voice)) : [];
    if (!c) return;
    const a = this.authored(def, c, voice);
    if (a) return cb(a);
    if (voice && def.group === 'Assets') return;
    this.loadSynth(def, cb, urgent, voice);
  }
  private borrowed(def: SoundDef) {
    const alt = BORROW[def.name];
    return alt && this.clips && !this.clips.has(def.name) && this.clips.has(alt) ? SOUNDS.get(alt) ?? def : def;
  }
  loadLayers(def: SoundDef, cb: (v: Variant[]) => void) {
    const c = this.clips ? this.clips.get(def, () => this.loadLayers(def, cb)) : [];
    if (!c) return;
    const bands = c.filter((x) => x.rpm);
    if (bands.length) return cb(bands.map((x) => ({ ...x, authored: true })));
    this.load(def, (v) => cb([v]));
  }
  private loadSynth(def: SoundDef, cb: (v: Variant) => void, urgent: boolean, voice?: Register) {
    const bare = !voice && this.bare(def), key = recipe(def, bare, voice), have = this.synth.get(key);
    if (have?.length) return cb(this.choose(key, have));
    const wait = this.pending.get(key);
    if (wait) { wait.push(cb); return; }
    this.pending.set(key, [cb]);
    this.job(synthJob(def, 0, bare, voice), (d) => {
      const v = this.synth.get(key)?.[0] ?? this.keep(def, d.pcm, bare, voice);
      const cbs = this.pending.get(key) ?? []; this.pending.delete(key);
      for (const f of cbs) f(v);
    }, urgent);
  }
  private now(def: SoundDef, voice?: Register): Variant {
    const bare = !voice && this.bare(def), key = recipe(def, bare, voice), have = this.synth.get(key);
    if (have?.length) { if ((voice || this.ahead?.first(def.name)) && have.length === 1 && !this.filled.has(key)) this.fill(def, bare, voice); return this.choose(key, have); }
    const v = this.keep(def, renderSound(def, 0, bare, voice && genderOfRegister(voice)), bare, voice);
    this.fill(def, bare, voice);
    return v;
  }
  private filled = new Set<string>();
  private fill(def: SoundDef, bare: boolean, voice?: Register) {
    if (!this.q) return;
    if (voice) this.filled.add(recipe(def, bare, voice));
    for (let i = 1; i < def.vars; i++) this.q.add(synthJob(def, i, bare, voice), (d) => this.keep(def, d.pcm, bare, voice));
  }
  prewarm(defs: SoundDef[]) {
    if (!this.q) return;
    for (const d of defs) {
      if (this.takes?.standIn(d.name)) continue;
      if (!this.clips?.has(this.borrowed(d).name)) this.load(d, () => { const bare = this.bare(d); if (this.synth.get(recipe(d, bare))?.length === 1) this.fill(d, bare); }, false);
      else if (this.takes?.tuning(d.name) && !d.loop) this.clips!.get(d, () => { if (!this.clips?.has(d.name)) this.prewarm([d]); });
    }
  }
  private ahead: Ahead | null = null;
  prepareAhead(fetch?: (name: string) => Promise<unknown>) { if (this.q) this.ahead ??= new Ahead(SOUNDS.values(), fetch); }
  private prepare() {
    const a = this.ahead;
    if (!a || !this.q?.idle) return;
    const d = a.next((c) => {
      const key = recipe(c, this.bare(c));
      return !this.synth.has(key) && !this.pending.has(key) && !this.takes?.tuning(c.name) && (!!a.fetch || !this.clips?.has(this.borrowed(c).name));
    });
    if (!d) return;
    const recorded = this.borrowed(d).name;
    if (a.fetch && this.clips?.has(recorded)) void a.fetch(recorded).finally(() => { a.done(d, false); this.prepare(); });
    else this.loadSynth(d, () => { a.done(d); this.prepare(); }, false);
  }

  start(def: SoundDef, v: Variant, o: PlayOpts, loop = false): Voice {
    if (heardDef(def, o.at) !== def) return silentVoice(this, def);
    const bus = o.bus ?? def.bus;
    if (o.outside === undefined && valid(o.at) && this.occluder?.outside && this.occluder.outside(o.at)) o = { ...o, outside: true };
    let dest: AudioNode = o.outside && (bus === 'sfx' || bus === 'ambience') ? this.outdoor[bus] : this.input[bus];
    if (this.drive) { dest = this.drive.route(def, o, loop, dest); if (!loop) o = this.drive.cue(def, v, o, bus); }
    const voice = new Voice(this, def.name, v, o, loop, dest);
    this.voices.add(voice);
    this.onPlay?.(def.name, v.authored);
    return voice;
  }

  play(def: SoundDef, o: PlayOpts = {}): Voice | null {
    const ok = heardDef(def, o.at);
    if (!ok) return null;
    if (ok !== def) return this.play(ok, isSolo(def) && hasVoices(ok) ? { ...o, voice: this.voiceFor(def, o) } : o);
    const other = this.takes?.standIn(def.name);
    if (other) return this.play(SOUNDS.get(other)!, o);
    const take = this.takes?.tuning(def.name), mix = take ?? def;
    if (def.name === 'door' && this.clips && !this.clips.has('door') && this.clips.has('door_open') && this.clips.has('door_close')) {
      this.play(SOUNDS.get('door_open')!, o);
      return this.play(SOUNDS.get('door_close')!, { ...o, delay: fin(o.delay, 0) + 0.7 });
    }
    const range = fin(o.range, mix.range);
    if (o.at && (!valid(o.at) || this.dist(o.at) > audible(range))) return null;
    const now = this.ac.currentTime + (o.delay ?? 0), gap = Math.max(mix.gap, 0.02);
    const prev = this.last.get(def.name);
    if (!o.force && prev !== undefined && Math.abs(now - prev) < gap) return null;
    let live = 0, oldest: Voice | null = null;
    for (const v of this.voices) if (!v.loop) { live++; if (!oldest && v.start <= now) oldest = v; }
    if (live >= this.maxVoices) { if (!oldest || (o.volume ?? 1) < 0.5) return null; oldest.stop(0.05); }
    this.last.set(def.name, now);
    this.ducking.event({ name: def.name, bus: o.bus ?? def.bus, dur: def.dur, level: this.presence(o.at, range, fin(o.volume, 1)) }, clamp(fin(o.delay, 0), 0, 120));
    const voice = this.voiceFor(def, o), spread = this.rng() * 2 - 1;
    const pitch = (voice ? clamp(fin(o.pitch, 1), 0.9, 1.1) : fin(o.pitch, 1)) * (1 + spread * def.jitter);
    if (take) {
      const opts = { ...o, range, pitch: clamp(fin(o.pitch, 1), 0.9, 1.1) * (1 + spread * take.jitter), volume: fin(o.volume, 1) * (0.9 + this.rng() * 0.2) };
      const ready = this.clips?.get(def), v = this.authored(def, ready, voice);
      if (v) return this.start(def, v, opts);
      if (voice && ready?.length) return this.start(def, this.now(def, voice), { ...o, range: fin(o.range, def.range), pitch });
      this.clips?.get(def, () => {
        if (this.ac.currentTime - now >= (def.bus === 'ambience' || def.dur >= 1.5 ? 1.5 : 0.5)) return;
        const late = this.authored(def, undefined, voice);
        if (late) this.start(def, late, opts);
        else this.load(def, (s) => { if (this.ac.currentTime - now < 1.5) this.start(def, s, { ...o, range: fin(o.range, def.range), pitch }); }, true, voice);
      });
      return null;
    }
    if (def.group === 'Assets') {
      if (!this.clips?.has(def.name)) return null;
      this.load(def, (v) => { if (v.authored && this.ac.currentTime - now < 1) this.start(def, v, { ...o, range, pitch }); }, true, voice);
      return null;
    }
    const from = this.borrowed(def);
    if (this.q && def.dur >= 4 && !this.synth.has(recipe(def, !voice && this.bare(def), voice)) && !this.authored(from, undefined, voice)) {
      this.load(def, (v) => { if (this.ac.currentTime - now < 1.5) this.start(def, v, { ...o, range, pitch }); }, true, voice);
      return null;
    }
    return this.start(def, this.authored(from, undefined, voice) ?? this.now(def, voice), { ...o, range, pitch });
  }
  presence(at: V3 | null | undefined, range: number, volume: number) {
    if (!at) return clamp(volume);
    const d = Math.max(0, this.dist(at) - range);
    return clamp((volume * range) / (range + 1.3 * d) * 1.3);
  }

  loop(def: SoundDef, o: PlayOpts = {}) {
    const ok = heardDef(def, o.at);
    if (!ok) return silentLoop(this, def);
    const voice = this.voiceFor(ok, o);
    return new Loop(this, ok, voice ? { ...o, voice } : o);
  }

  update(dt: number) {
    this.q?.tick();
    if ((this.syncT -= dt) > 0) return;
    this.syncT = 0.15;
    this.prepare();
    for (const l of this.loops) if (l.at) l.sync();
    this.space.update(0.15);
    const held = { ...this.emphasis }, moving: Voice[] = [];
    for (const v of this.voices) {
      if (!v.loop) continue;
      if (v.pos) moving.push(v);
      const prio = sustainFor(v.name);
      if (prio) { const k = this.presence(v.pos, v.range, v.volume) * (1 - 0.5 * v.blocked); for (const b of DUCK_BUSES) if (prio[b]) held[b] = Math.max(held[b], prio[b]! * Math.min(1, k * 1.5)); }
    }
    for (const b of DUCK_BUSES) this.ducking.hold(b, held[b]);
    this.drive?.update(0.15);
    if (this.occluder && moving.length) {
      for (let i = 0; i < Math.min(this.blockBudget, moving.length); i++) {
        const v = moving[(this.cursor = (this.cursor + 1) % moving.length)];
        if (v.carry < 1) v.blockedTo = this.measureBlock(v);
      }
    }
    for (const v of moving) { v.blocked += (v.blockedTo - v.blocked) * 0.6; v.refresh(); }
  }
  splice(sfx: AudioNode, front: GainNode, music: AudioNode) {
    const ac = this.ac, dk = this.ducking.out, hp = ac.createBiquadFilter();
    this.input.sfx.disconnect(this.world); this.input.sfx.connect(sfx).connect(this.world);
    dk.music.disconnect(); dk.music.connect(music).connect(this.world);
    dk.traffic.disconnect(); dk.traffic.connect(front);
    hp.type = 'highpass'; hp.frequency.value = 160; hp.Q.value = 0.5;
    front.gain.value = this.input.sfx.gain.value;
    front.connect(this.world); front.connect(hp).connect(this.space.send);
  }
  setBlockBudget(n: number) { this.blockBudget = n; }

  meter() {
    const d = new Float32Array(this.analyser.fftSize);
    this.analyser.getFloatTimeDomainData(d);
    let s = 0; for (const v of d) s += v * v;
    return Math.sqrt(s / d.length);
  }
}

function silentVoice(m: Mixer, d: SoundDef) {
  const v = new Voice(m, d.name, { buffer: m.ac.createBuffer(1, 1, 8000), gain: 0, authored: false }, { volume: 0 }, false, m.ac.createGain());
  v.stop(0);
  return v;
}
const silentLoop = (m: Mixer, d: SoundDef) => { const l = new Loop(m, d, { volume: 0 }); l.stop(0); return l; };
