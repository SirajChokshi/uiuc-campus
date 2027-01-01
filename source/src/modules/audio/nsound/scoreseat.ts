
import type { Vehicle } from '../../vehicles/api.ts';
import { clamp, smoothstep } from '../dsp.ts';
import { tuneOf } from '../engineaudio/classes.ts';
import type { Mixer } from '../mixer.ts';

const REACH: Record<string, number> = { chase: 3, drive: 3.5, mission: 4, search: 2.5, roam: 4, roam_night: 4 };

export function noiseOf(kind: string, speed: number, gas: number) {
  if (kind === 'bike' || kind === 'scooter') return -40 + 8 * smoothstep(1, 10, speed);
  const own = 20 * Math.log10((tuneOf(kind)?.gain ?? 0.8) / 0.75);
  return -34 + 9 * smoothstep(0, 30, speed) + (own * 0.7 + 3 * clamp(gas)) * smoothstep(0, 6, speed);
}

export function liftFor(genre: string | null, noise: number) {
  const most = genre ? REACH[genre] ?? 0 : 0;
  return most * smoothstep(-31, -21, noise);
}

export class ScoreSeat {
  private ac: BaseAudioContext;
  private out: AudioNode; private to: AudioNode;
  private gain: GainNode | null = null;
  private low: BiquadFilterNode | null = null; private high: BiquadFilterNode | null = null;
  private lift = 0; private sent = 0; private gas = 0;

  constructor(m: Mixer, out: AudioNode) { this.ac = m.ac; this.out = out; this.to = m.input.music; }

  private build() {
    const ac = this.ac, eq = (type: BiquadFilterType, hz: number) => { const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = hz; f.Q.value = 0.8; f.gain.value = 0; return f; };
    this.gain = ac.createGain(); this.gain.gain.value = 1;
    this.low = eq('peaking', 220); this.high = eq('highshelf', 2500);
    this.out.disconnect();
    this.out.connect(this.low).connect(this.high).connect(this.gain).connect(this.to);
  }

  update(dt: number, v: Vehicle | null | undefined, genre: string | null) {
    if (!this.gain) { if (!v) return; this.build(); }
    let want = 0;
    if (v) {
      const g = v.braking ? 0 : clamp(Math.abs(v.throttle ?? 0.4));
      this.gas += (g - this.gas) * (1 - Math.exp(-dt * 1.5));
      want = genre ? liftFor(genre, noiseOf(v.kind, Math.abs(v.speed) || 0, this.gas)) : this.lift;
    }
    this.lift += (want - this.lift) * (1 - Math.exp(-dt / (want > this.lift ? 1.5 : 4)));
    if (Math.abs(this.lift - this.sent) < 0.1 && !(want === 0 && this.lift < 0.1 && this.sent !== 0)) return;
    this.sent = want === 0 && this.lift < 0.1 ? 0 : this.lift;
    const t = this.ac.currentTime, k = clamp(this.sent / 3);
    this.gain!.gain.setTargetAtTime(10 ** (this.sent / 20), t, 0.3);
    this.low!.gain.setTargetAtTime(-2.5 * k, t, 0.3);
    this.high!.gain.setTargetAtTime(2 * k, t, 0.3);
  }
}
