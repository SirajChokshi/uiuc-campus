
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { loudnessOf } from '../adaptive/meter.ts';
import type { Bus } from '../catalog.ts';
import { clamp, lerp, smoothstep } from '../dsp.ts';
import { tuneOf } from '../engineaudio/classes.ts';
import type { SoundDef } from '../library.ts';
import type { Mixer, PlayOpts, Variant } from '../mixer.ts';
import { fault } from '../move-guard/fault.ts';
import { eachChannel } from '../samples.ts';
import { duckFor, schedule, type Pulse } from '../space/duck.ts';

const amp = (db: number) => 10 ** (db / 20);
const dB = (g: number) => 20 * Math.log10(Math.max(g, 1e-5));
const add = (a: number, b: number) => 10 * Math.log10(10 ** (a / 10) + 10 ** (b / 10));
const SILENT = -90;

export const RADIO = -24.5, SCORE = -25;

const BED = /^(carfx_)?(engine_|bike_chain|road_|roll_fast|speed_wind|air_rush|cabin_whistle|chassis_rattle|reverse_whine|tire_scrub)/;

export interface Going { kind: string; speed: number; gas: number; electric?: boolean }

export function carLevel({ kind, speed, gas, electric }: Going) {
  if (kind === 'bike' || kind === 'scooter') return speed < 1 ? -50 : lerp(-38, -31, clamp(speed / 10));
  const own = dB((tuneOf(kind)?.gain ?? 0.75) / 0.75), moving = smoothstep(0, 8, speed), push = clamp(gas);
  const engine = electric ? lerp(-60, -32 + 4.5 * push, moving) : lerp(-36.4 + own * 1.5, -31.2 + own * 1.2 + 5.4 * push, Math.max(moving, push * 0.8));
  const road = speed < 2 ? SILENT : -33 + 26 * Math.log10(Math.min(speed, 32) / 15) + clamp(speed - 32, 0, 12) * 0.12;
  return add(engine, road);
}

export function radioTrim({ speed, gas }: Going) { return 1 + 1.5 * smoothstep(1, 10, speed) * (1 - 0.5 * smoothstep(20, 34, speed)) + 1.5 * clamp(gas); }

interface Tier {   over: number; lift: number; dip: number; hold: number }
const MAIN: Tier = { over: 4.5, lift: 7, dip: 5, hold: 0.7 };
const RESULT: Tier = { over: 5, lift: 7, dip: 6, hold: 2.2 };
const VOICE: Tier = { over: 3, lift: 11, dip: 5, hold: 1.4 };
const MINOR: Tier = { over: 2, lift: 5, dip: 3, hold: 0.4 };
const TICK: Tier = { over: 0, lift: 5, dip: 1.5, hold: 0.2 };

const TIERS: [RegExp, Tier][] = [
  [/^(activity_|race_start|wanted|unlock_reward|level_up|discover)/, RESULT],
  [/^police_radio$/, VOICE],
  [/^(checkpoint|objective|collect|countdown|notify|message$|handset_(notify|receive)$|medal_|tip_)/, MAIN],
  [/^(cash|coins|pay|buy|no_money|error|waypoint|message_sent|fare_beep|pickup|whistle|bus_chime|heal|handset_pay|handset_send|handset_error)$/, MINOR],
  [/^timer_tick$/, TICK],
];
export const tierOf = (name: string) => TIERS.find(([re]) => re.test(name))?.[1] ?? null;

export function makeRoom(t: Tier, cue: number, bed: number) {
  const short = t.over - (cue - bed);
  if (short <= 0) return { lift: 0, dip: 0 };
  const dip = Math.min(t.dip, short * 0.45), lift = Math.min(t.lift, short - dip);
  return { lift, dip: Math.min(t.dip, short - lift) };
}

interface Heard { lufs: number; peak: number; span: number }
const heard = new WeakMap<AudioBuffer, Heard>();

function hear(b: AudioBuffer): Heard {
  let h = heard.get(b);
  if (h) return h;
  const n = Math.min(b.length, Math.floor(b.sampleRate * 3)), ch: Float32Array[] = [];
  let peak = 0;
  eachChannel(b, Math.min(2, b.numberOfChannels), n, (x) => { ch.push(x.slice()); for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(x[i])); });
  const hop = Math.max(1, Math.floor(b.sampleRate / 20)), env: number[] = [];
  for (let i = 0; i < n; i += hop) { let e = 0; for (let j = i; j < Math.min(n, i + hop); j++) e += ch[0][j] ** 2; env.push(e / hop); }
  const floor = Math.max(0, ...env) / 30;
  let last = env.length - 1; while (last > 0 && env[last] < floor) last--;
  h = { lufs: loudnessOf(ch, b.sampleRate).momentary, peak, span: (last + 1) / 20 };
  heard.set(b, h);
  return h;
}

class Dip {
  readonly node: GainNode;
  private pulses: Pulse[] = [];
  constructor(ac: BaseAudioContext) { this.node = ac.createGain(); }
  push(now: number, start: number, hold: number, db: number, release: number) {
    if (db < 0.3) return;
    this.pulses = this.pulses.filter((p) => p.end > now).slice(-7);
    this.pulses.push({ start, end: start + hold, depth: 1 - amp(-db), attack: 0.03, release });
    schedule(this.node.gain, this.pulses, 0, now, 0.2);
  }
}

export interface Source {
  vehicle(): Vehicle | null;
  radio(): boolean;
  scored(): boolean;
  gas?(): number;
}

export class DriveMix {
  readonly car: GainNode;
  readonly front: GainNode;
  readonly radio: GainNode;
  private carDip: Dip; private musicDip: Dip;
  private m: Mixer; private src: Source;
  private trim = 1; private sent = 1; private gas = 0;

  constructor(m: Mixer, src: Source) {
    this.m = m; this.src = src;
    const ac = m.ac;
    this.carDip = new Dip(ac); this.musicDip = new Dip(ac);
    this.car = this.carDip.node; this.front = ac.createGain();
    m.splice(this.car, this.front, this.musicDip.node);
    this.radio = ac.createGain(); this.radio.gain.value = amp(-this.trim);
    const room = ac.createBiquadFilter(); room.type = 'peaking'; room.frequency.value = 260; room.Q.value = 0.8; room.gain.value = -3;
    this.radio.connect(room).connect(m.input.music);
  }

  get music(): AudioNode { return this.musicDip.node; }
  get riding() { return !!this.src.vehicle(); }

  private going(v: Vehicle): Going {
    const kind = v.kind, e = v.object?.userData?.electric as boolean | undefined;
    return { kind, speed: Math.abs(v.speed) || 0, gas: Math.max(this.gas, this.asked(v)), electric: e === true };
  }
  private asked(v: Vehicle) { return v.braking ? 0 : Math.max(clamp(Math.abs(v.throttle ?? 0)), this.src.gas?.() ?? 0); }

  update(dt: number) {
    const v = this.src.vehicle();
    if (!v) { this.gas = 0; return; }
    this.gas += (this.asked(v) - this.gas) * (1 - Math.exp(-dt * 4));
    if (!this.src.radio()) return;
    const want = radioTrim({ ...this.going(v), gas: this.gas });
    this.trim += (want - this.trim) * (1 - Math.exp(-dt / (want > this.trim ? 0.3 : 1.2)));
    if (Math.abs(this.trim - this.sent) < 0.15) return;
    this.sent = this.trim;
    this.radio.gain.setTargetAtTime(amp(-this.trim), this.m.ac.currentTime, 0.15);
  }

  route(def: SoundDef, o: PlayOpts, loop: boolean, dest: AudioNode): AudioNode {
    if (dest !== this.m.input.sfx) return dest;
    return loop && !o.at && BED.test(def.name) ? dest : this.front;
  }

  cue(def: SoundDef, v: Variant, o: PlayOpts, bus: Bus): PlayOpts {
    try { return this.fit(def, v, o, bus); } catch (e) { fault(this.m, e); return o; }
  }
  private fit(def: SoundDef, v: Variant, o: PlayOpts, bus: Bus): PlayOpts {
    if (o.at || bus === 'ambience' || bus === 'music') return o;
    const t = tierOf(def.name), car = t && this.src.vehicle();
    if (!t || !car) return o;
    const m = this.m, vol = clamp(o.volume ?? 1, 0, 4), sfx = m.input.sfx.gain.value, mus = m.input.music.gain.value, own = m.input[bus].gain.value;
    if (vol < 0.2 || own < 0.02) return o;
    const h = hear(v.buffer);
    if (h.lufs < -70) return o;
    let carDb = carLevel(this.going(car)) + dB(sfx);
    for (const x of m.voices) if (x.loop && x.name.startsWith('siren')) carDb = add(carDb, -21 + dB(m.presence(x.pos, x.range, x.volume) * sfx));
    const musicDb = this.src.radio() ? RADIO - this.trim + dB(mus) : this.src.scored() ? SCORE + dB(mus) : SILENT;
    const cueDb = h.lufs + dB(v.gain * own * (t === VOICE ? vol : Math.max(vol, 0.8)));
    const { lift, dip } = makeRoom(t, cueDb, add(carDb, musicDb));
    const now = m.ac.currentTime, start = now + clamp(o.delay ?? 0, 0, 120), hold = clamp(h.span, 0.2, t.hold), release = t === RESULT ? 0.5 : 0.3;
    this.carDip.push(now, start, hold, dip, release);
    const had = duckFor({ name: def.name, bus, dur: Math.max(def.dur, Math.min(v.buffer.duration, 5)), level: Math.min(1, vol) })?.depth.music ?? 0;
    this.musicDip.push(now, start, hold, Math.max(dip * 0.8, dip + dB(1 - had)), release);
    const up = Math.min(lift, dB(0.9 / Math.max(1e-4, h.peak * v.gain * vol)));
    return up > 0.2 ? { ...o, volume: vol * amp(up) } : o;
  }
}

export function attachDriveMix(m: Mixer, src: Source) { return (m.drive ??= new DriveMix(m, src)); }
export const radioIn = (m: Mixer): AudioNode => (m.drive?.riding ? m.drive.radio : m.input.music);

export function driveMixFor(m: Mixer, ctx: Ctx) {
  const S = ctx.services;
  return attachDriveMix(m, {
    vehicle: () => S.player?.vehicle ?? null,
    radio: () => !!S.audio?.station,
    scored: () => (S.police?.level ?? 0) > 0 || !!S.activities?.active,
    gas: () => (S.player?.mode === 'drive' && ctx.input.held('forward') ? 1 : 0),
  });
}
