import type { Vehicle } from '../../vehicles/api.ts';
import { carFxOf } from '../carfx/index.ts';
import { LAYERS } from '../carfx/sounds.ts';
import { clamp, smoothstep } from '../dsp.ts';
import { SOUNDS, type SoundDef } from '../library.ts';
import type { Loop, Mixer, PlayOpts, Voice } from '../mixer.ts';

const heavy = (v: Vehicle) => v.kind === 'bus' || v.kind === 'truck' || v.kind === 'firetruck';
const panner = (range: number, d: number) => (d <= range ? 1 : range / (range + 1.3 * (d - range)));

export const spread = (d: number, near = 3.5) => (near / Math.max(d, near * 0.8)) ** 1.1;
export const tireLevel = (sp: number) => (sp <= 1 ? 0 : smoothstep(1, 5, sp) * (Math.min(sp, 30) / 15) ** 0.9);
export const rushLevel = (rel: number, clear: number) => smoothstep(6, 32, rel) * (1 - smoothstep(1, 7, clear));
export const shiftOf = (closing: number) => clamp(300 / (300 - clamp(closing, -70, 70)), 0.82, 1.22);

const RANGE = 12, REACH = 50, WHOOSH = 0.85;
interface Tune { tires: number; rush: number; deep: number; near: number }
const CAR: Tune = { tires: 1.45, rush: 0.95, deep: 1, near: 3.5 };
const BIG: Tune = { tires: 1.35, rush: 0.95, deep: 0.78, near: 4.5 };

class Passer {
  readonly at = { x: 0, y: 0, z: 0 };
  readonly tune: Tune;
  readonly quirk: number;
  readonly v: Vehicle;
  d = 0; closing = 0; rel = 0; shift = 1; fresh = true; owed = 0; air = false;
  tires: Loop | null = null; rush: Loop | null = null; def: SoundDef | null = null;
  constructor(v: Vehicle) { this.v = v; this.tune = heavy(v) ? BIG : CAR; this.quirk = 0.94 + ((((v.id || 0) * 2654435761) >>> 8) % 13) / 100; }
  stop() { this.tires?.stop(0.35); this.rush?.stop(0.25); this.tires = this.rush = null; this.def = null; }
}

interface Follower { voice: Voice; v: Vehicle; at: { x: number; y: number; z: number }; y: number; until: number }

export class Street {
  private m: Mixer;
  private all = new Map<Vehicle, Passer>();
  private best: Vehicle[] = [];
  private ranks: number[] = [];
  private follow: Follower[] = [];
  private pickT = 0;
  private share = 1;
  private vx = 0; private vz = 0; private lx = 0; private lz = 0; private half = 0.4; private seated = false;

  constructor(m: Mixer) { this.m = m; }

  update(dt: number, all: readonly Vehicle[], self: Vehicle | null, wet: number, max: number) {
    const l = this.m.listener;
    if (!l) return;
    this.seated = !!self; this.half = self ? (self.size?.x ?? 1.8) / 2 : 0.4;
    if (self) { this.vx = -Math.sin(self.yaw) * (self.speed || 0); this.vz = -Math.cos(self.yaw) * (self.speed || 0); }
    else {
      const dx = l.x - this.lx, dz = l.z - this.lz, ok = Math.abs(dx) + Math.abs(dz) < 3, k = Math.min(1, dt * 10);
      this.vx += ((ok ? dx / dt : 0) - this.vx) * k; this.vz += ((ok ? dz / dt : 0) - this.vz) * k;
    }
    this.lx = l.x; this.lz = l.z;
    for (let i = this.follow.length - 1; i >= 0; i--) {
      const f = this.follow[i], p = f.v.position;
      if (!f.voice.alive || this.m.ac.currentTime > f.until) { this.follow.splice(i, 1); continue; }
      f.at.x = p.x; f.at.y = p.y + f.y; f.at.z = p.z; f.voice.setPosition(f.at);
    }
    if ((this.pickT -= dt) <= 0) { this.pickT = 0.1; this.pick(all, self, max > 3 ? 3 : 1); }
    for (const p of this.all.values()) this.step(p, dt, wet > 0.4);
  }

  private pick(all: readonly Vehicle[], self: Vehicle | null, most: number) {
    const l = this.m.listener, best = this.best, ranks = this.ranks;
    best.length = ranks.length = 0;
    let crowd = 0;
    for (const v of all) {
      if (!v?.position || v === self || !(Math.abs(v.speed) > 2) || v.kind === 'bike' || v.kind === 'scooter') continue;
      const cx = v.position.x - l.x, cz = v.position.z - l.z;
      if (Math.abs(cx) > REACH || Math.abs(cz) > REACH) continue;
      const d = Math.hypot(cx, cz) || 1;
      if (d > REACH) continue;
      const rx = -Math.sin(v.yaw) * v.speed - this.vx, rz = -Math.cos(v.yaw) * v.speed - this.vz;
      const r = d - clamp(-(cx * rx + cz * rz) / d, -20, 30) * 0.5 - (this.all.has(v) ? 6 : 0) - (heavy(v) ? 6 : 0);
      if (d < 25) crowd++;
      let i = best.length;
      if (i === most) { if (r >= ranks[i - 1]) continue; i--; }
      while (i > 0 && ranks[i - 1] > r) { best[i] = best[i - 1]; ranks[i] = ranks[i - 1]; i--; }
      best[i] = v; ranks[i] = r;
    }
    for (const [v, p] of this.all) if (!best.includes(v)) { p.stop(); this.all.delete(v); }
    this.share = crowd > 2 ? 1 / Math.sqrt(1 + (crowd - 2) * 0.5) : 1;
    let air = most > 1 ? 2 : 0;
    for (const v of best) {
      let p = this.all.get(v);
      if (!p) { this.all.set(v, (p = new Passer(v))); this.place(p, 0); }
      p.air = air > 0 && p.rel > 8 && p.d < Math.max(14, p.rel * 0.7);
      if (p.air) air--;
    }
  }

  private place(p: Passer, dt: number) {
    const v = p.v, l = this.m.listener, sp = v.speed || 0, fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw);
    const cx = v.position.x - l.x, cz = v.position.z - l.z;
    const len = (v.size?.z ?? 4.6) * 0.36, s = clamp(-(cx * fx + cz * fz), -len, len);
    p.at.x = v.position.x + fx * s; p.at.y = v.position.y + 0.8; p.at.z = v.position.z + fz * s;
    const rx = fx * sp - this.vx, rz = fz * sp - this.vz;
    const closing = -(cx * rx + cz * rz) / Math.max(Math.hypot(cx, cz), 2.5);
    p.d = Math.hypot(p.at.x - l.x, (p.at.y - l.y) * 0.5, p.at.z - l.z);
    p.rel = Math.hypot(rx, rz);
    p.closing += (closing - p.closing) * (p.fresh ? 1 : 1 - Math.exp(-dt * 30));
    p.shift = shiftOf(p.closing); p.fresh = false;
  }

  private step(p: Passer, dt: number, wet: boolean) {
    p.owed += dt;
    if (p.tires && p.d > 30 && p.owed < 0.06) return;
    this.place(p, p.owed); p.owed = 0;
    const v = p.v, a = Math.abs(v.speed) || 0, T = p.tune;
    const g = (spread(p.d, T.near) / panner(RANGE, this.m.dist(p.at))) * (1 - smoothstep(REACH - 18, REACH - 4, p.d)) * (this.seated ? 1.25 : 1.2) * this.share;

    const def = this.tireSound(wet, T === BIG), bright = def === LAYERS.roll_fast;
    const cut = Math.min(14000 * Math.exp(-Math.max(0, p.d - 4) / 24) + 900, 2500 + a * 500);
    if (def !== p.def) { p.tires?.stop(0.3); p.def = def; p.tires = this.m.loop(def, { at: p.at, volume: 0, range: RANGE, cutoff: cut, outside: true }); }
    const t = p.tires!;
    const trim = bright ? 1.5 : t.voice?.authored === false ? 0.75 : 1;
    t.setVolume(tireLevel(a) * T.tires * trim * g);
    t.setPitch(clamp((bright ? 0.8 : 0.95) + a / 70, 0.8, 1.35) * T.deep * p.quirk * p.shift);
    t.setCutoff(cut);
    t.setPosition(p.at);

    if (p.air) {
      const r = rushLevel(p.rel, Math.max(0, p.d - this.half - (v.size?.x ?? 1.8) / 2));
      if (!p.rush && r > 0.02) p.rush = this.m.loop(this.rushSound(), { at: p.at, volume: 0, range: RANGE, cutoff: 6000, outside: true });
      if (p.rush) {
        p.rush.setVolume(r * T.rush * g * (this.seated ? 1 : 1.5));
        p.rush.setPitch((0.8 + clamp(p.rel / 60) * 0.4) * T.deep * p.shift);
        p.rush.setCutoff(1800 + 7000 * r);
        p.rush.setPosition(p.at);
      }
    } else if (p.rush) { p.rush.stop(0.25); p.rush = null; }
  }

  private tireSound(wet: boolean, big: boolean): SoundDef {
    if (wet) return SOUNDS.get('road_wet')!;
    return !big && carFxOf(this.m)?.bank.ready('roll_fast') ? LAYERS.roll_fast : SOUNDS.get('road_noise')!;
  }
  private rushSound(): SoundDef { return LAYERS.air_rush && carFxOf(this.m)?.bank.ready('air_rush') ? LAYERS.air_rush : SOUNDS.get('speed_wind')!; }

  carry(name: string, v: Vehicle, o: PlayOpts) {
    const def = SOUNDS.get(name), q = v.position, y = o.at ? o.at.y - q.y : 1;
    if (!def) return;
    const at = { x: q.x, y: q.y + y, z: q.z }, voice = this.m.play(def, { ...o, at, volume: (o.volume ?? 1) * WHOOSH });
    if (voice) this.follow.push({ voice, v, at, y, until: this.m.ac.currentTime + 2.5 });
  }

  clear() { for (const p of this.all.values()) p.stop(); this.all.clear(); this.follow.length = 0; this.pickT = 0; }
  get(v: Vehicle): Readonly<Passer> | undefined { return this.all.get(v); }
}

type Shot = (name: string, o: PlayOpts) => void;
export const sweep = (s: Street | undefined, v: Vehicle, shot: Shot): Shot => (s ? (n, o) => s.carry(n, v, o) : shot);
