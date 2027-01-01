
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { clamp, lerp, smoothstep, type Rng } from '../dsp.ts';
import { SOUNDS } from '../library.ts';
import type { Mixer } from '../mixer.ts';
import { rainOf, type Surroundings } from '../model.ts';
import type { CrowdState, Person } from '../space/crowd.ts';
import type { Cue, DetailWorld } from '../space/detail.ts';
import { gameOn, type Placed, type Scene } from '../space/scene.ts';

export function openness(speed: number) { return (1 - 0.25 * smoothstep(4, 16, speed)) * (1 - smoothstep(18, 32, speed)); }

export function sealThrough(seal: number, open: number) { return seal * (1 - 0.5 * open); }

export const leadOf = (speed: number) => Math.min(16, Math.max(0, speed - 2) * 1.2);

const BEDS: Record<string, number> = { amb_traffic: 0.7, amb_footfall: 0.6, amb_street: 0.9, amb_throng: 1.1, amb_dorms: 1.5, amb_suburb: 1.2, amb_highstreet: 1.2, amb_quad: 1.2 };
const BED_KEYS = Object.keys(BEDS);

const PLACED: Record<string, number> = { group: 1.5, bar: 1.5, patio: 1.5, creek: 1.3, pond: 1.3, food: 1.1 };

const CALLS: [RegExp, number][] = [
  [/^train_horn$/, 1.8],
  [/^train_horn_crossing$/, 1.3],
  [/^life_(talk|laugh|whoop|call)$/, 1.6],
  [/^(dog_bark|crow|owl|bowl_)/, 1.3],
  [/^(campus_peepers|frog|sport_|quad_strum)/, 1.2],
  [/^(bird|bird_cardinal|dove|campus_(robin|song|sparrows|pigeon|chickadee|blackbird))$/, 0.9],
];
const SMALL = /^(life_passer|city_manhole|city_rolling|squirrel|city_clatter)$/;
export const callGain = (name: string) => CALLS.find(([re]) => re.test(name))?.[1] ?? 0;

type Choose = (s: Surroundings, sc: Scene, crowd: CrowdState | null, rng: Rng, w: DetailWorld) => Cue | null;
interface Emitter { level: number; target: number; loop: { waiting: boolean } }
interface Pool { readonly live: Map<string, Emitter>; set(list: Placed[]): void }

export class Roadside {
  open = 0;
  private ctx: Ctx; private m: Mixer;
  private seal: Mixer['seal'] | null = null;
  private asked = 0; private sfx = 0; private through = 0;
  private car: V3 = { x: 0, y: 0, z: 0 };
  private ahead: V3 = { x: 0, y: 0, z: 0 };
  private fx = 0; private fz = -1; private speed = 0; private lead = 0;
  private roar = 0;

  constructor(ctx: Ctx, m: Mixer) { this.ctx = ctx; this.m = m; }

  scan(s: Surroundings, sc: Scene, v: Vehicle | null | undefined, l: V3 = this.m.listener): V3 {
    const sv = this.ctx.services, c = sc.cabin;
    const driving = !!v && !!c && !s.indoor && !c.inside && !c.doors && sv.player?.mode === 'drive';
    let want = 0;
    this.lead = 0; this.speed = 0;
    if (driving) {
      this.speed = c.speed;
      const busy = (sv.police?.level ?? 0) > 0 || sv.activities?.objective?.timeLeft !== undefined;
      const radio = !!sv.audio?.station && sv.audio.getBusVolume('music') > 0.05;
      want = openness(c.speed) * (radio ? 1 : 0.8) * (1 - smoothstep(0.05, 0.4, s.rain ?? rainOf(s.weather))) * (busy ? 0.4 : 1);
      const yaw = (v.yaw || 0) + (v.speed < 0 ? Math.PI : 0);
      this.fx = -Math.sin(yaw); this.fz = -Math.cos(yaw);
      this.lead = leadOf(c.speed);
      const a = sc.at.venue;
      this.roar = a && !a.indoor ? a.size * gameOn(s) * (1 - smoothstep(60, 250, a.dist)) : 0;
    }
    this.car.x = l.x; this.car.y = l.y; this.car.z = l.z;
    this.ahead.x = l.x + this.fx * this.lead; this.ahead.y = l.y; this.ahead.z = l.z + this.fz * this.lead;
    this.open = driving ? this.open + (want - this.open) * 0.5 : 0;
    if (Math.abs(this.open - want) < 0.02) this.open = want;
    if (driving && !this.seal) {
      const seal = (this.seal = this.m.seal.bind(this.m));
      this.m.seal = (amb, sfx, tau) => { this.asked = amb; this.sfx = sfx; seal(sealThrough(amb, this.through), sfx, tau); };
    }
    this.apply();
    return this.lead > 0 ? this.ahead : l;
  }

  private apply() {
    const want = this.open * (1 - 0.6 * this.roar);
    if (!this.seal || (Math.abs(want - this.through) < 0.03 && (want > 0 || this.through === 0))) return;
    this.through = want;
    if (this.asked > 0) this.seal(sealThrough(this.asked, want), this.sfx, 0.35);
  }

  beds(mix: Record<string, number>) {
    if (this.open > 0) for (const k of BED_KEYS) if (mix[k]) mix[k] *= lerp(1, BEDS[k], this.open);
    return mix;
  }

  private along(p: V3) { return (p.x - this.car.x) * this.fx + (p.z - this.car.z) * this.fz; }

  coming(people: Person[]): Person[] { return this.lead > 0 ? people.filter((p) => this.along(p.position) > -this.lead) : people; }

  place(pool: Pool, list: Placed[]) {
    if (this.open <= 0 && this.lead <= 0) { pool.set(list); return; }
    const k = this.open * (1 - 0.6 * this.roar);
    for (const p of list) {
      const g = PLACED[p.key.startsWith('group') ? 'group' : p.key.split(':')[0]];
      if (g) p.level *= lerp(1, g, k);
    }
    pool.set(list);
    if (this.lead <= 0) return;
    const start = 0.7 * smoothstep(3, 10, this.speed);
    for (const p of list) {
      if (this.along(p.at) < 15) continue;
      const e = pool.live.get(`${p.key}|${p.name}`);
      if (e && !e.loop.waiting && e.level < e.target * start) e.level = e.target * start;
    }
  }

  choose(pick: Choose, s: Surroundings, sc: Scene, crowd: CrowdState | null, rng: Rng, w: DetailWorld): Cue | null {
    if (this.lead <= 0) return pick(s, sc, crowd, rng, w);
    const l = w.l, at = { x: l.x + this.fx * this.lead, y: l.y, z: l.z + this.fz * this.lead };
    const front = (p: V3) => (p.x - l.x) * this.fx + (p.z - l.z) * this.fz;
    const tree = w.tree && (() => { let t = w.tree!(); for (let i = 0; i < 3 && t && front(t) < 0; i++) t = w.tree!(); return t; });
    const world = { ...w, l: at, tree };
    const near = crowd && { ...crowd, groups: crowd.groups.filter((g) => front(g) > 0), near: [] };
    for (let i = 0; i < 4; i++) {
      const c = pick(s, sc, near, rng, world);
      if (!c) return null;
      if (this.speed > 6 && SMALL.test(c.name)) continue;
      const d = Math.hypot(c.at.x - l.x, c.at.z - l.z);
      if (d < 60 && front(c.at) < -4 && callGain(c.name)) continue;
      return c;
    }
    return null;
  }

  gain(c: Cue, k: number) {
    const g = this.open > 0 ? callGain(c.name) : 0;
    if (!g) return k;
    const def = SOUNDS.get(c.name), range = c.range ?? this.m.takes?.tuning(c.name)?.range ?? def?.range ?? 10;
    const d = Math.max(0, this.m.dist(c.at) - range), lost = 1 + (1.3 * d) / range;
    return lerp(k, Math.min(g * clamp(Math.sqrt(lost), 1, 1.5), 4 / Math.max(0.1, c.volume)), clamp(this.open * 1.5));
  }
}
