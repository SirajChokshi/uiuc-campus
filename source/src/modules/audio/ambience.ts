import type { V3 } from '../../core/physics.ts';
import type { Gender } from '../characters/api.ts';
import { clamp, pick, type Rng } from './dsp.ts';
import { SOUNDS } from './library.ts';
import type { Loop, Mixer } from './mixer.ts';
import { bedLevel, crowdLevel, stirring } from './nsound/hours.ts';
import { OUTDOOR_BEDS, outdoorMix, rainOf, windOf, type Surroundings } from './model.ts';
import type { Director } from './space/director.ts';
import { standIn } from './recorded/tuning.ts';
import { hasVoices, isSolo } from './voice/register.ts';
import { unseenSpeaker } from './voice/speakers.ts';

interface Bed { loop: Loop | null; level: number; target: number; outside: boolean; idle: number; gender?: Gender }

export class Ambience {
  readonly beds = new Map<string, Bed>();
  thunderIn = 4;
  private lastThunder = -9;
  externalThunder = false;
  private scatterIn = 2;
  private m: Mixer;
  private rng: Rng;
  constructor(m: Mixer, rng: Rng) { this.m = m; this.rng = rng; }
  space: Director | null = null;

  private target(key: string, level: number, outside: boolean) {
    let b = this.beds.get(key);
    if (!b) { if (level <= 0.05) return; this.beds.set(key, (b = { loop: null, level: 0, target: 0, outside, idle: 0 })); }
    b.target = level;
  }

  update(dt: number, s: Surroundings, instant = false) {
    this.space?.update(dt, s);
    const mix = this.space ? this.space.mix(s) : outdoorMix(s);
    for (const k of this.space ? Object.keys(mix) : OUTDOOR_BEDS) this.target(k, mix[k], true);
    for (const b of this.beds.values()) if (!b.outside) b.target = 0;
    if (this.space) for (const [k, v] of Object.entries(this.space.local(s))) this.target(`in:${k}`, v, false);
    if (s.indoor) {
      this.target(`in:${s.indoor.bed}`, bedLevel(s.indoor, s.hour), false);
      if (s.indoor.crowd) this.target('in:amb_crowd', crowdLevel(s.indoor, s.hour), false);
      if (s.indoor.bed === 'amb_office') this.target('in:typing_loop', s.night > 0.5 ? 0 : 0.25, false);
    }
    this.space?.murmur?.shape(this.beds, s);
    if (!this.space) this.m.setSpace(s.indoor?.muffle ?? this.cabin, s.indoor?.reverb ?? this.street);
    for (const [k, b] of this.beds) {
      const rate = instant ? 1 : 1 - Math.exp(-dt * (b.outside ? 0.8 : this.space ? 1.8 : 2.5));
      if (instant || !b.target || !b.loop?.waiting || !this.m.takes) b.level += (b.target - b.level) * rate;
      const name = k.replace('in:', ''), gender = !b.outside && !name.startsWith('tv_') && hasVoices({ name }) ? this.space?.roomVoice ?? undefined : undefined;
      if (b.loop && b.gender !== gender && b.target > 0.01) { b.loop.stop(0.5); b.loop = null; }
      if (b.target > 0.01 && !b.loop) { b.gender = gender; b.loop = this.m.loop(SOUNDS.get(name)!, { volume: b.level, outside: b.outside, bus: 'ambience', ...(gender && { gender }) }); }
      b.loop?.setVolume(b.level);
      b.idle = b.target <= 0.01 && b.level < 0.02 ? b.idle + dt : 0;
      if (b.idle > 3) { b.loop?.stop(0.5); this.beds.delete(k); }
    }
    if (!instant) this.scatter(dt, s);
  }
  cabin = 0; street = 0.05;

  levels() { const o: Record<string, number> = {}; for (const [k, b] of this.beds) if (b.target > 0.01) o[k] = +b.target.toFixed(2); return o; }

  private around(min: number, max: number, up = 0): V3 {
    const a = this.rng() * Math.PI * 2, d = min + this.rng() * (max - min), l = this.m.listener;
    return { x: l.x + Math.cos(a) * d, y: l.y + up, z: l.z + Math.sin(a) * d };
  }
  private shot(name: string, at: V3 | null, volume = 1, outside = true, delay = 0) {
    const def = SOUNDS.get(name)!;
    const who = isSolo(def) ? unseenSpeaker(Math.floor(this.rng() * 64), this.space?.roomVoice) : {};
    return this.m.play(def, { at, volume, outside, delay, ...who });
  }

  thunder(distance: number, at?: V3) {
    const now = this.m.ac.currentTime;
    if (now - this.lastThunder < 1) return;
    this.lastThunder = now;
    const d = clamp(distance, 100, 4000);
    const name = d < 1100 ? 'thunder_close' : d < 1800 ? 'thunder' : 'thunder_far';
    const l = this.m.listener, src = at ?? this.around(d, d);
    const dx = src.x - l.x, dz = src.z - l.z, n = Math.hypot(dx, dz) || 1, r = 250 + d * 0.2;
    this.shot(name, { x: l.x + (dx / n) * r, y: l.y + 150, z: l.z + (dz / n) * r }, 1, true, Math.min(6, d / 343));
  }

  private scatter(dt: number, s: Surroundings) {
    if (s.weather === 'storm' && !this.externalThunder && (this.thunderIn -= dt) <= 0) { this.thunder(600 + this.rng() * 1800); this.thunderIn = 7 + this.rng() * 16; }
    if ((this.scatterIn -= dt) > 0) return;
    this.scatterIn = 1.5 + this.rng() * 4;
    const r = this.rng(), day = s.night < 0.5, rain = (s.rain ?? rainOf(s.weather)) > 0.15;
    if (s.indoor) {
      if (!stirring(s.indoor, s.hour, (r * 7.31) % 1)) return;
      if (s.indoor.bed === 'amb_library' && r < 0.5) this.shot('paper', this.around(4, 10), 0.5, false);
      else if (s.indoor.bed === 'amb_cafe' && r < 0.6) this.shot(pick(this.rng, ['dishes', 'glass_clink', 'chatter']), this.around(4, 12), 0.5, false);
      else if (s.indoor.bed === 'amb_office' && r < 0.25) {
        let t = 0;
        const at = this.around(4, 10);
        for (let i = 0; i < 8; i++, t += 0.09 + this.rng() * 0.14) this.shot('type', at, 0.6, false, t);
      }
      else if (s.indoor.bed === 'amb_office' && r < 0.4) this.shot(r < 0.35 ? 'typing' : 'door_close', this.around(6, 15), 0.4, false);
      else if (s.indoor.crowd > 0.3 && r < 0.5 && (this.space?.murmur?.full ?? null) === null) this.shot('chatter', this.around(6, 15), 0.4, false);
      return;
    }
    if (this.space) return;
    if ((s.wind ?? windOf(s.weather)) > 0.45 && r < 0.25) { this.shot('gust', this.around(8, 20, 3), 0.8); return; }
    if (r < 0.07 && (s.urban > 0.3 || !day)) { this.shot(s.urban > 0.3 ? pick(this.rng, ['distant_horn', 'distant_horn', 'distant_siren']) : 'dog_bark', this.around(100, 200)); return; }
    if (r > 0.97) { this.shot(this.rng() < 0.4 ? 'train_horn_crossing' : 'train_horn', this.around(500, 900), 0.7); return; }
    if (rain || s.weather === 'snow' && r < 0.8) return;
    if (s.water > 0.2 && r < 0.4) { this.shot(day ? 'duck' : 'frog', this.around(15, 40), 0.7); return; }
    if (day) {
      if (r < 0.3 + s.green * 0.6) this.shot(pick(this.rng, ['bird', 'bird', 'bird', 'bird', 'bird_cardinal', 'crow', s.hour < 11 ? 'dove' : 'squirrel'].map((n) => (this.m.takes && standIn(n, (k) => this.m.hasClip(k)) ? 'bird' : n))), this.around(12, 45, 8), 0.5 + this.rng() * 0.5);
    } else if (r < 0.1) this.shot('owl', this.around(50, 90, 10), 0.8);
  }
}
