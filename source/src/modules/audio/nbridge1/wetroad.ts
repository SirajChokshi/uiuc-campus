
import type { Vehicle } from '../../vehicles/api.ts';
import type { Ride } from '../action/cockpit.ts';
import { groundOf, throughCabin } from '../action/model.ts';
import { Bed } from '../action/voicing.ts';
import { carFxOf } from '../carfx/index.ts';
import { clamp, lerp, smoothstep } from '../dsp.ts';
import { SOUNDS } from '../library.ts';
import type { Mixer, PlayOpts } from '../mixer.ts';

function hash(i: number, j: number) {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x: number, z: number) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return lerp(lerp(hash(i, j), hash(i + 1, j), a), lerp(hash(i, j + 1), hash(i + 1, j + 1), a), b);
}

export const lie = (x: number, z: number) => 0.6 * noise(x / 11, z / 11) + 0.4 * noise(x / 4.5 + 31.7, z / 4.5 + 17.3);
export const poolAt = (x: number, z: number, wet: number) => smoothstep(0.64, 0.8, lie(x, z) + (wet - 1) * 0.3) * smoothstep(0.35, 0.8, wet);

export const washOf = (speed: number) => smoothstep(1, 9, speed) * (0.28 + 0.72 * clamp((speed - 6) / 24));

interface Side { bed: Bed; level: number; pool: number; inside: boolean }

export class WetRoad {
  sides: Side[] = [];
  private m!: Mixer;
  private car: Vehicle | null = null;
  private clock = 0; private splashed = -9;
  private held: Bed | null = null; private holding = false;


  private hold(spray: Bed) {
    this.held = spray;
    const set = spray.set.bind(spray);
    spray.set = (name, volume, pitch, dt, cutoff, at) => set(name, this.holding ? 0 : volume, pitch, dt, cutoff, at);
  }

  static owns(v: Vehicle, r: Ride) { return r.closed && v.kind !== 'bike' && v.kind !== 'scooter' && groundOf(r.surface) === 'hard'; }

  update(m: Mixer, dt: number, v: Vehicle, r: Ride, spray: Bed, beds: Bed[]) {
    this.clock += dt;
    const on = r.wet > 0.05 && WetRoad.owns(v, r);
    this.holding = on;
    if (!on && !this.sides.some((S) => S.bed.loop)) return;
    if (this.held !== spray) {
      this.m = m; this.hold(spray);
      this.sides = [0, 1].map(() => ({ bed: new Bed(m), level: 0, pool: 0, inside: false }));
      for (const S of this.sides) { S.bed.pan = 0; beds.push(S.bed); }
    }
    if (v !== this.car) { this.stop(); this.car = v; }
    if (on && spray.loop) spray.set('', 0, 1, dt);
    const sp = r.speed, base = on && !r.air ? washOf(sp) * r.wet : 0;

    const heavy = v.kind === 'bus' || v.kind === 'truck' || v.kind === 'firetruck', cab = r.ear.cabin;
    const half = (v.size?.x ?? 1.8) * 0.42, axle = (v.size?.z ?? 4.6) * 0.3 * (r.forward < 0 ? -1 : 1);
    const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
    const f = this.m.facing ?? { x: -s, z: -c }, lean = clamp(-f.z * c - f.x * s, -1, 1);
    const scale = (heavy ? 1.15 : 1) * lerp(1, 0.75, cab), deep = heavy ? 0.85 : 1;
    const cut = throughCabin(cab, 16000, 1600);
    for (let i = 0; i < 2; i++) {
      const S = this.sides[i], o = i ? half : -half;
      const x = v.position.x + o * c - axle * s, z = v.position.z - o * s - axle * c;
      const depth = lie(x, z), pool = on ? poolAt(x, z, r.wet) : 0;
      S.pool += (pool - S.pool) * (1 - Math.exp(-dt * (pool > S.pool ? 18 : 5)));
      const want = base * scale * (0.3 + 1.1 * smoothstep(0.25, 0.75, depth) + 0.5 * S.pool) * 0.5;
      S.level += (want - S.level) * (1 - Math.exp(-dt * (want > S.level ? 12 : 6)));
      const pan = (i ? 0.7 : -0.7) * lean;
      S.bed.pan = pan;
      S.bed.set('road_wet', want > 0.01 || S.level > 0.02 ? S.level : 0, (0.8 + clamp(sp / 50) * 0.45 - 0.08 * S.pool) * deep * (i ? 1.03 : 1), dt, cut * (1 - 0.35 * S.pool));
      if (!S.inside && pool > 0.55) {
        S.inside = true;
        if (base > 0 && sp > 4 && this.clock - this.splashed > 3.5) {
          this.splashed = this.clock;
          const both = poolAt(v.position.x - o * c - axle * s, v.position.z + o * s - axle * c, r.wet) > 0.4;
          this.splash(sp, scale * (both ? 1.15 : 1), deep, cab, both ? 0 : pan, (2 * Math.abs(axle)) / sp);
        }
      } else if (pool < 0.2) S.inside = false;
    }
  }

  private splash(sp: number, scale: number, deep: number, cab: number, pan: number, gap: number) {
    const k = smoothstep(4, 28, sp), vol = (0.4 + 0.6 * k) * scale, pitch = deep * (0.88 + 0.17 * k);
    const cutoff = cab > 0.3 ? throughCabin(cab, 14000, 2000) : undefined;
    this.hit({ volume: vol, pitch, pan, cutoff, force: true });
    if (this.m.maxVoices > 20) this.hit({ volume: vol * 0.55, pitch: pitch * 0.94, pan, cutoff, delay: clamp(gap, 0.08, 0.6), force: true });
  }
  private hit(o: PlayOpts) {
    if (!carFxOf(this.m)?.bank.play('puddle_hit', o)) this.m.play(SOUNDS.get('puddle_splash')!, { ...o, pitch: (o.pitch ?? 1) * 0.75 });
  }

  private stop() { for (const S of this.sides) { S.bed.stop(); S.level = S.pool = 0; S.inside = false; } }
}
