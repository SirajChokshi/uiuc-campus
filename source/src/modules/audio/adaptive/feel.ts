import { clamp, smoothstep } from '../dsp.ts';
import type { Cue, Situation } from './director.ts';
import type { Flavor } from './kinds.ts';
import type { Genre } from './pack.ts';

export interface Motion {
    drift: number;
    air: number;
  boost: boolean;
    top: number;
    pursuer: number;
    arrest: number;
    crowd?: number;
    shake?: number;
    sheltered?: boolean;
    sight?: number;
}

export interface Stance { urgent: boolean; counting: boolean; manual: boolean; clockLeft: number }

export interface Want { genre: Genre | null; intensity: number; level: number; variant: number; flavor?: Flavor;   surge: boolean; searching: boolean;   ending?: number }

export type Thrill = 'near_miss' | 'landing' | 'crash' | 'tactic' | 'checkpoint' | 'trick' | 'warning' | 'hit';
const KICK: Record<Thrill, number> = { near_miss: 0.45, landing: 0.6, crash: 0.5, tactic: 0.7, checkpoint: 0.25, trick: 0.4, warning: 0.8, hit: 0.3 };

const HEAT = [0, 0.32, 0.5, 0.66, 0.8, 0.92];

export class Feel {
  readonly want: Want = { genre: null, intensity: 0, level: 1, variant: 0, surge: false, searching: false };
  thrill = 0;
  private pace = 0;
  private value = 0;
  private lost = 0;
  private wasCounting = false;
  private hunting = false;

  kick(kind: Thrill, strength = 0.6) { this.thrill = clamp(this.thrill + KICK[kind] * clamp(strength) * (1 - this.thrill * 0.5)); }

  update(dt: number, cue: Cue, s: Situation, m: Motion, st: Stance): Want {
    const w = this.want;
    const moving = s.driving ? smoothstep(4, clamp(m.top * 0.55 || 26, 14, 28), s.speed) : smoothstep(1.5, 6.5, s.speed);
    this.pace += (moving - this.pace) * (1 - Math.exp(-dt / (moving > this.pace ? 1.5 : 7)));
    const held = s.driving ? Math.max(m.drift > 0.25 ? 0.35 + 0.5 * clamp(m.drift) : 0, m.air > 0.35 ? 0.5 + 0.5 * clamp(m.air / 1.5) : 0, m.boost ? 0.55 : 0) : 0;
    this.thrill = this.thrill < held ? held : Math.max(held, this.thrill - dt * (this.thrill > 0.5 ? 0.12 : 0.08));
    this.lost = s.wanted > 0 && s.searching ? this.lost + dt : 0;

    let genre: Genre | null = null, v = 0;
    const life = this.pace, fire = this.thrill;
    const late = s.timeLeft === undefined ? 0 : clamp(0.7 * clamp((0.6 - st.clockLeft) / 0.6) + 0.5 * clamp((20 - s.timeLeft) / 15));
    switch (cue.mood) {
      case 'silent': break;
      case 'chase': {
        genre = 'chase';
        if (s.wanted > 0) {
          const base = HEAT[clamp(Math.round(s.wanted), 1, 5)];
          const near = m.sight || 50;
          if (s.searching) { genre = 'search'; v = 0.8 - 0.25 * smoothstep(0, 12, this.lost) - 0.3 * clamp(s.escape) + 0.02 * s.wanted + 0.1 * fire + 0.08 * (1 - smoothstep(near * 0.6, near * 1.6, m.pursuer)) - (m.sheltered ? 0.1 : 0); }
          else {
            const close = 1 - smoothstep(12, 90, m.pursuer);
            if (w.searching && !st.manual) this.kick('tactic', 0.8);
            v = base - 0.06 + 0.12 * life + 0.14 * this.thrill + (s.pursuing ? 0.08 * close + 0.015 * clamp((m.crowd ?? 1) - 1, 0, 3) : 0.03) + 0.03 * clamp(m.shake ?? 0) + 0.12 * clamp(m.arrest * 2);
          }
        } else if (this.chaseRun(cue, s)) v = 0.52 + 0.18 * life + 0.14 * fire + 0.14 * clamp(s.progress) + 0.16 * late;
        else v = cue.intensity * 0.9 + 0.1 * fire;
        break;
      }
      case 'drive':
        if (st.urgent || s.activity === null) {
          genre = 'drive';
          v = 0.5 + 0.2 * life + 0.16 * fire + 0.16 * clamp(s.progress) + 0.14 * late + ((s.place ?? 0) > 1 ? 0.06 : 0);
        } else {
          genre = 'mission';
          v = 0.36 + 0.1 * clamp((cue.intensity - 0.35) / 0.3) + 0.18 * life + 0.14 * fire + 0.12 * clamp(s.progress) + 0.22 * late;
        }
        if (st.counting) v = 0.15;
        break;
      case 'quest':
        genre = 'mission';
        v = 0.12 + 0.2 * clamp((cue.intensity - 0.35) / 0.25) + 0.14 * life + 0.1 * fire + 0.06 * clamp(s.progress);
        break;
      case 'explore':
        genre = cue.night ? 'roam_night' : 'roam';
        v = (s.driving ? 0.5 + 0.32 * life : 0.2 + 0.32 * life) + 0.12 * fire;
        break;
      default: { const never: never = cue.mood; throw new Error(`mood ${never}`); }
    }
    if (st.manual && genre) v = cue.intensity;
    v = clamp(v);

    const go = this.wasCounting && !st.counting && genre === w.genre && !st.manual;
    if (go) { this.thrill = 1; this.pace = Math.max(this.pace, 0.6); v = clamp(v + 0.16 * (1 - fire) + 0.2 * Math.max(0, this.pace - life)); }
    w.surge = genre === w.genre && v > this.value && (go || (st.manual && v - this.value > 0.3));
    const snap = genre !== w.genre || w.surge || (st.counting && !this.wasCounting);
    this.wasCounting = st.counting;
    const calm = genre === 'roam' || genre === 'roam_night' || genre === 'search';
    if (snap) this.value = v;
    else {
      const tau = st.manual ? 0.25 : v > this.value ? (calm ? 2.5 : 0.5) : calm ? 6 : 3.5;
      this.value += (v - this.value) * (1 - Math.exp(-dt / tau));
    }
    w.genre = genre; w.searching = genre === 'search'; w.intensity = this.value; w.level = cue.level; w.variant = cue.variant; w.flavor = cue.flavor;
    return w;
  }

  private chaseRun(cue: Cue, s: Situation) {
    this.hunting = s.activity !== null && cue.intensity > (this.hunting ? 0.32 : 0.45);
    return this.hunting;
  }
}

export interface Body { position: { x: number; y: number; z: number }; speed: number; yaw: number; size: { x: number; y: number; z: number } }

export class Passing {
  private seen = new WeakMap<Body, number>();
  private latest = -9;

  check(me: Body, all: readonly Body[], now: number) {
    const sp = Math.abs(me.speed);
    if (sp < 10 || now - this.latest < 0.6) return 0;
    const p = me.position, vx = -Math.sin(me.yaw) * me.speed, vz = -Math.cos(me.yaw) * me.speed;
    for (let i = 0; i < all.length; i++) {
      const o = all[i];
      if (o === me || !o.position) continue;
      const dx = o.position.x - p.x, dz = o.position.z - p.z;
      if (dx > 20 || dx < -20 || dz > 20 || dz < -20 || Math.abs(o.position.y - p.y) > 3) continue;
      const os = o.speed || 0;
      if ((o.size?.x ?? 1.8) < 1.2 || (Math.abs(os) < 1 && sp < 20)) continue;
      const rx = -Math.sin(o.yaw) * os - vx, rz = -Math.cos(o.yaw) * os - vz, r2 = rx * rx + rz * rz;
      if (r2 < 144) continue;
      const t = -(dx * rx + dz * rz) / r2;
      if (t < -0.1 || t > 0.35) continue;
      const clear = Math.hypot(dx + rx * t, dz + rz * t) - ((me.size?.x ?? 1.8) + (o.size?.x ?? 1.8)) / 2;
      if (clear < -0.4 || clear > 1.8 || now - (this.seen.get(o) ?? -9) < 4) continue;
      this.seen.set(o, now); this.latest = now;
      return clamp(0.4 + (1 - clear / 1.8) * 0.4 + (Math.sqrt(r2) - 12) / 60);
    }
    return 0;
  }
}
