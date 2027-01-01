
import { keepLatest } from '../backlog.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Vehicle, VehicleKind } from '../../vehicles/api.ts';
import type { Part, Pending, Stage } from '../action/stage.ts';
import { clamp, lerp, mulberry, type Rng } from '../dsp.ts';
import { hornOf } from '../engines.ts';
import { SOUNDS, renderSound, type SoundDef } from '../library.ts';
import { audible, type Clip, type Mixer, type PlayOpts, type Variant, type Voice } from '../mixer.ts';
import { doppler } from '../model.ts';
import { withChannel } from '../samples.ts';
import { bake, edges, gate, lengthOf, toneOf, type Horn, type Pattern, type Tone } from './horn-sound.ts';

export type Style = 'tap' | 'double' | 'long';
const STYLE: Record<string, Style> = { horn: 'tap', horn_truck: 'tap', horn_double: 'double', horn_long: 'long' };

const CAR: Record<Style, Pattern[]> = {
  tap: [[[0, 0.16]], [[0, 0.24]], [[0, 0.34]], [[0, 0.5]]],
  double: [[[0, 0.11], [0.21, 0.13]], [[0, 0.13], [0.25, 0.3]], [[0, 0.09], [0.18, 0.09], [0.36, 0.16]], [[0, 0.18], [0.32, 0.2]]],
  long: [[[0, 1.15]], [[0, 1.6]], [[0, 0.14], [0.26, 1.2]], [[0, 0.9], [1.02, 0.6]]],
};
const BIG: Record<Style, Pattern[]> = {
  tap: [[[0, 0.3]], [[0, 0.45]], [[0, 0.65]]],
  double: [[[0, 0.2], [0.34, 0.3]], [[0, 0.25], [0.42, 0.45]]],
  long: [[[0, 1.3]], [[0, 1.8]], [[0, 0.25], [0.4, 1.3]]],
};
const LEVEL: Record<Style, number> = { tap: 0.8, double: 0.88, long: 0.95 };

const SIZE: Partial<Record<VehicleKind, number>> = { hatchback: 1.1, sports: 1.05, taxi: 1.02, sedan: 1, police: 0.97, suv: 0.93, pickup: 0.9, van: 0.88, ambulance: 0.88, bus: 1.06, truck: 0.95, firetruck: 0.88 };

const hash = (n: number) => { let h = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return (h ^ (h >>> 16)) >>> 0; };

export const beam = (facing: number) => lerp(0.62, 1.1, (clamp(facing, -1, 1) + 1) / 2);
const beamCut = (facing: number) => 3500 * 5 ** ((clamp(facing, -1, 1) + 1) / 2);

interface Kit { horns: Horn[]; sounds: Variant[]; authored: boolean; level: number }

export function carKit(tones: Tone[]): Horn[] {
  const out: Horn[] = tones.map((tone) => ({ reeds: [{ tone, pitch: 1, gain: 1 }], air: false, low: 250, high: 9000 }));
  const [a, b = a] = tones;
  out.push({ reeds: [{ tone: a, pitch: 1, gain: 0.8 }, { tone: b, pitch: b === a ? 1.26 : 1.12, gain: 0.6 }], air: false, low: 250, high: 7000 });
  out.push({ reeds: [{ tone: b, pitch: 0.94, gain: 0.8 }, { tone: b, pitch: 1.18, gain: 0.55 }], air: false, low: 300, high: 5500 });
  return out;
}
export function airKit(tone: Tone, lower: number): Horn[] {
  return [
    { reeds: [{ tone, pitch: lower, gain: 1 }], air: true, low: 120, high: 6000 },
    { reeds: [{ tone, pitch: lower * 0.94, gain: 0.8 }, { tone, pitch: lower * 1.12, gain: 0.5 }], air: true, low: 120, high: 5000 },
  ];
}

interface Sounding { voice: Voice; v: Vehicle; at: { x: number; y: number; z: number }; pitch: number; level: number; until: number }

export class Horns implements Part {
  private m: Mixer; private s: Stage; private rng: Rng;
  private car: Kit | null = null; private big: Kit | null = null;
  private todo: (() => void)[] = [];
  private live: Sounding[] = [];
  private asked: Vehicle[] = [];
  private temper = new Map<number, { n: number; t: number }>();
  private last = -9;
  private waiting: { v: Vehicle; style: Style; o: PlayOpts; meant: boolean; until: number }[] = [];
  private lastAuto = -9;

  constructor(s: Stage) {
    this.s = s; this.m = s.m; this.rng = mulberry(s.ctx.config?.seed ?? 1, 'nfence.horns');
    const note = ({ vehicle: v }: { vehicle: Vehicle }) => { if (v?.position && !this.asked.includes(v)) keepLatest(this.asked, v); };
    s.on('vehicle:horn', note);
    s.on('traffic:honk', note);
  }

  private begun = false;
  prepare() {
    if (this.begun) return;
    this.begun = true;
    this.gather(['horn', 'horn_hold'], (t) => (this.car = this.kit(carKit(t.length ? t : [synth('horn_hold')]), false, t.length > 0)));
    const own = ['horn_truck', 'horn_truck_hold'].filter((n) => this.m.clips?.has(n));
    this.gather(own.length ? own : ['train_horn'], (t) => {
      const best = t.sort((a, b) => b.held - a.held)[0];
      this.big = this.kit(best ? airKit(best, own.length ? 1 : 0.72) : airKit(synth('horn_truck_hold'), 1), true, !!best);
    });
  }

  private kit(horns: Horn[], air: boolean, authored: boolean): Kit {
    const k: Kit = { horns, sounds: [], authored, level: SOUNDS.get(air ? 'horn_truck' : 'horn')!.level };
    horns.forEach((_, i) => this.todo.push(() => this.sound(k, i)));
    return k;
  }
  private sound(k: Kit, i: number) { return (k.sounds[i] ??= { buffer: this.m.buffer(bake(k.horns[i], k.level)), gain: 1, authored: k.authored }); }

  private gather(names: string[], done: (t: Tone[]) => void) {
    const c = this.m.clips, want = names.filter((n) => c?.has(n)), got: Tone[][] = want.map(() => []);
    let left = want.length;
    if (!c || !left) { done([]); return; }
    want.forEach((n, i) => {
      const def = SOUNDS.get(n)!;
      const take = (list: Clip[] | null) => {
        for (const k of (list ?? []).slice(0, 3)) this.todo.push(() => {
          try { const t = withChannel(k.buffer, 0, (x) => toneOf(x, k.buffer.sampleRate, !!def.loop)); if (t) got[i].push(t); } catch {   }
        });
        this.todo.push(() => { if (--left === 0) done(got[0].length ? got[0] : got.flat()); });
      };
      const now = c.get(def, () => take(c.get(def)));
      if (now) take(now);
    });
  }

  private owner(p: V3): Vehicle | null {
    let best: Vehicle | null = null, d = 4;
    const look = (v: Vehicle) => { if (!v?.position) return; const e = Math.hypot(v.position.x - p.x, v.position.z - p.z); if (e < d) { d = e; best = v; } };
    this.asked.forEach(look);
    if (!best) for (const v of this.s.ctx.services.vehicles?.near?.(p.x, p.z, 3) ?? []) if (v.driver === 'ai') look(v);
    return best;
  }

  settle(queue: Pending[], held: Pending[]) {
    try {
      if (queue.length) this.take(queue, false);
      if (held.length) this.take(held, true);
    } finally { this.asked.length = 0; }
  }

  private take(list: Pending[], asked: boolean) {
    for (let i = list.length - 1; i >= 0; i--) {
      const q = list[i], style = STYLE[q.def.name];
      if (!style || !q.o.at) continue;
      const v = this.owner(q.o.at);
      if (!v || v === this.s.ctx.services.player?.vehicle) continue;
      const now = this.m.ac.currentTime;
      if (asked && now - this.lastAuto < 0.25) { list.splice(i, 1); continue; }
      if (this.honk(v, style, q.o, asked)) { list.splice(i, 1); if (!asked) this.lastAuto = now; }
    }
  }

  honk(v: Vehicle, style: Style, o: PlayOpts = {}, meant = true): boolean {
    const base = hornOf(v), big = base === 'horn_truck';
    if (!big && base !== 'horn') return false;
    this.prepare();
    while (!(big ? this.big : this.car) && this.todo.length) this.todo.shift()!();
    const kit = big ? this.big : this.car;
    if (!kit) {
      if (this.waiting.length < 2) this.waiting.push({ v, style, o, meant, until: this.m.ac.currentTime + 0.6 });
      return true;
    }
    const m = this.m, now = m.ac.currentTime, def: SoundDef = SOUNDS.get(base)!;
    const at = { x: v.position.x, y: v.position.y + 1, z: v.position.z };
    if (m.dist(at) > audible(def.range) || now - this.last < 0.12 || this.live.length >= 4) return true;

    const was = this.temper.get(v.id), n = was && now - was.t < 25 ? was.n + 1 : 0;
    if (this.temper.size > 64) this.temper.clear();
    this.temper.set(v.id, { n, t: now });
    let how = style;
    if (!meant) {
      if (n >= 2) how = 'long';
      else if (n === 1) how = 'double';
      else if (Math.abs(v.speed) > 8) how = this.rng() < 0.5 ? 'long' : 'double';
    }

    const h = hash(v.id), which = h % kit.horns.length, set = (big ? BIG : CAR)[how];
    const pick = (h >>> 8) % set.length + (this.rng() < 0.3 ? 1 : 0), i = pick % set.length;
    const sound = this.sound(kit, which), pattern = set[i];
    const named = big || how === 'tap' ? def : SOUNDS.get(`horn_${how}`)!;
    for (const l of this.live) if (l.v === v) l.voice.stop(0.03);
    const pitch = (SIZE[v.kind] ?? 1) * (0.95 + ((h >>> 16) % 11) / 100);
    const level = LEVEL[how] * clamp(o.volume ?? 1, 0.3, 1.5);
    const f = this.facing(v), dur = lengthOf(pattern) + edges(big).down;
    const voice = m.start(named, sound, { at, range: def.range, outside: o.outside, delay: o.delay, volume: level * beam(f), pitch: pitch * this.shift(v), cutoff: beamCut(f) });
    voice.src.loop = true;
    const key = m.ac.createGain();
    voice.src.disconnect(); voice.src.connect(key).connect(voice.out);
    gate(key.gain, voice.src.playbackRate, voice.pitch, pattern, big, voice.start);
    voice.src.stop(voice.start + dur + 0.02);
    m.ducking?.event({ name: named.name, bus: 'sfx', dur, level: m.presence(at, def.range, level) });
    this.live.push({ voice, v, at, pitch, level, until: voice.start + dur }); this.last = now;
    return true;
  }

  private facing(v: Vehicle) {
    const l = this.m.listener, dx = l.x - v.position.x, dz = l.z - v.position.z;
    return (-Math.sin(v.yaw) * dx - Math.cos(v.yaw) * dz) / (Math.hypot(dx, dz) || 1);
  }
  private shift(v: Vehicle) {
    const l = this.m.listener, me = this.s.ctx.services.player?.vehicle, sp = v.speed || 0, own = me?.speed || 0;
    const rx = -Math.sin(v.yaw) * sp + (me ? Math.sin(me.yaw) * own : 0), rz = -Math.cos(v.yaw) * sp + (me ? Math.cos(me.yaw) * own : 0);
    const dx = v.position.x - l.x, dz = v.position.z - l.z;
    return doppler(-(dx * rx + dz * rz) / Math.max(2.5, Math.hypot(dx, dz)));
  }

  finish() { this.prepare(); while (this.todo.length) this.todo.shift()!(); }

  update() {
    if (this.todo.length) this.todo.shift()!();
    if (this.waiting.length) for (const w of this.waiting.splice(0)) {
      if (this.m.ac.currentTime > w.until) continue;
      if (hornOf(w.v) === 'horn_truck' ? this.big : this.car) this.honk(w.v, w.style, w.o, w.meant); else this.waiting.push(w);
    }
    if (!this.begun && this.s.ctx.services.vehicles?.all?.length) this.prepare();
    for (let i = this.live.length - 1; i >= 0; i--) {
      const s = this.live[i], p = s.v.position;
      if (!s.voice.alive || this.m.ac.currentTime > s.until) { s.voice.stop(0.02); this.live.splice(i, 1); continue; }
      const f = this.facing(s.v);
      s.at.x = p.x; s.at.y = p.y + 1; s.at.z = p.z;
      s.voice.setPosition(s.at); s.voice.setPitch(s.pitch * this.shift(s.v));
      s.voice.setVolume(s.level * beam(f)); s.voice.setCutoff(beamCut(f));
    }
  }
}

function synth(name: string): Tone { const p = renderSound(SOUNDS.get(name)!); return toneOf(p.ch[0], p.rate, true)!; }

export const horns = (s: Stage): Part | null => (typeof s.m.ac?.createBuffer === 'function' ? new Horns(s) : null);
