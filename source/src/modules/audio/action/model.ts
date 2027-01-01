import type { Vehicle, VehicleKind } from '../../vehicles/api.ts';
import { clamp, lerp, smoothstep } from '../dsp.ts';
import type { EngineSpec, Surface } from '../library.ts';

export interface Handling { airborne?: boolean; airTime?: number; drift?: number; load?: number; wheelspin?: number; scrape?: number; boosting?: boolean; handbrake?: boolean }
export const handlingOf = (v: Vehicle): Handling | undefined => (v as Vehicle & { handling?: Handling }).handling;

export interface Character {
  sport: number;
  turbo: number;
  pop: string; pops: number;
  shift: string;
  cut: number;
  intake: number;
  tune: number; heft: number;
  diesel?: boolean;
}
const ch = (o: Partial<Character>): Character => ({ sport: 0.2, turbo: 0, pop: '', pops: 0, shift: 'gear_shift', cut: 0.22, intake: 0.5, tune: 1, heft: 0, ...o });
export const CHARACTERS: Partial<Record<VehicleKind | 'moped', Character>> = {
  sedan: ch({}),
  taxi: ch({ tune: 0.95, heft: 1.5, cut: 0.26, intake: 0.4 }),
  hatchback: ch({ sport: 0.35, tune: 1.08, heft: -2, turbo: 0.3, intake: 0.6 }),
  suv: ch({ heft: 2, tune: 0.97 }),
  van: ch({ heft: 2.5, tune: 0.93, cut: 0.3, intake: 0.4 }),
  pickup: ch({ sport: 0.4, heft: 3, tune: 0.94, pop: 'exhaust_burble', pops: 0.6, cut: 0.26, intake: 0.6 }),
  police: ch({ sport: 0.8, pop: 'exhaust_burble', pops: 0.8, shift: 'gear_shift_hard', cut: 0.16, intake: 0.8 }),
  sports: ch({ sport: 1, turbo: 0.8, pop: 'exhaust_crackle', pops: 1, shift: 'gear_shift_hard', cut: 0.11, intake: 0.9, tune: 0.92 }),
  ambulance: ch({ turbo: 0.7, diesel: true, shift: 'gear_shift_heavy', cut: 0.28, tune: 1.1, heft: 1 }),
  firetruck: ch({ turbo: 1, diesel: true, shift: 'gear_shift_heavy', cut: 0.36, heft: 3, sport: 0.5, intake: 0.7 }),
  bus: ch({ turbo: 0.7, diesel: true, shift: 'gear_shift_heavy', cut: 0.4, heft: 1.5 }),
  truck: ch({ turbo: 0.8, diesel: true, shift: 'gear_shift_heavy', cut: 0.38, tune: 1.05, heft: 2 }),
  moped: ch({ intake: 0.3, cut: 0.1 }),
};
export const characterOf = (k: string): Character => CHARACTERS[k as VehicleKind] ?? CHARACTERS.sedan!;

export type Shift = 'up' | 'down' | null;
export interface DriveIn {
  speed: number; throttle: number;
  rpm?: number; gear?: number;
  spin?: number; air?: boolean; boost?: boolean; damage?: number;
}

export class Gearbox {
  rpm = 0; gear = 0; load = 0;
  rev = 0;
  cut = 0; blip = 0;
  boost = 0;
  lifted = false;
  pull = 0;
  power = 0;
  limit = 0;
  wobble = 1;
  stumbled = false;
  private clock = 0; private stumble = 0; private nextStumble = 1;
  surge = 0;
  readonly spec: EngineSpec; readonly char: Character;
  private hold = 0; private heat = 0; private over = 0; private first = true;

  constructor(spec: EngineSpec, char: Character) { this.spec = spec; this.char = char; }

  step(dt: number, i: DriveIn): Shift {
    const e = this.spec, v = Math.abs(i.speed), gas = clamp(i.throttle);
    this.load += (gas - this.load) * (1 - Math.exp(-dt * (gas > this.load ? 14 : 7)));
    this.lifted = false;
    if (gas > 0.6) this.heat = Math.min(1.5, this.heat + dt * (0.6 + this.rev));
    else if (gas < 0.3) {
      if (this.heat > 0.6 && this.rev > 0.4) { this.lifted = true; this.pull = this.rev * Math.min(1, this.heat); }
      this.heat = 0;
    }
    this.cut = Math.max(0, this.cut - dt); this.blip = Math.max(0, this.blip - dt); this.hold -= dt;

    const reported = !e.cvt && typeof i.rpm === 'number' && typeof i.gear === 'number' && (i.rpm > 0 || i.gear !== 0);
    let shift: Shift = null, target: number;
    if (e.cvt) {
      target = (0.05 + 0.4 * clamp(v / e.gears[0])) * Math.min(1, v / 3) + 0.5 * this.load;
      this.gear = 1;
    } else if (reported) {
      const g = i.gear!;
      if (!this.first && this.hold <= 0) { if (g > this.gear && this.gear > 0) shift = 'up'; else if (g < this.gear && g > 0) shift = 'down'; }
      this.gear = g;
      target = clamp((i.rpm! - 0.15) / 0.78) * 0.93;
      if (g > 0) target = clamp(target + 0.08 * (this.load - 0.4) - (this.gear === 1 ? 0 : 0.06 * (1 - this.load)));
    } else {
      const G = e.gears, reach = (k: number) => G[k] * lerp(0.6, 1, this.load);
      if (i.speed < -0.8) this.gear = -1;
      else {
        if (this.gear < 1) this.gear = 1;
        if (this.hold <= 0 && this.gear < G.length && v > reach(this.gear - 1) * 0.97) { this.gear++; shift = 'up'; }
        else if (this.hold <= 0 && this.gear > 1 && v < reach(this.gear - 2) * 0.62) { this.gear--; shift = 'down'; }
      }
      target = this.gear < 0 ? clamp(v / 13) * 0.8 : clamp(((v / G[this.gear - 1]) - 0.1) / 0.9) * 0.92;
      if (v < 4 && this.gear === 1) target = Math.max(target, 0.4 * this.load * (1 - v / 6));
      else target = clamp(target + 0.06 * this.load);
    }
    if (shift === 'up') { this.cut = this.char.cut; this.hold = 0.25; this.surge = 0; }
    if (shift === 'down') { this.blip = 0.16; this.hold = 0.2; }
    if (this.blip > 0) target += 0.1 * this.char.sport + 0.04;

    const free = i.air ? 0.5 : clamp(i.spin ?? 0) * 0.35 * (1 - this.rev * 0.6);
    this.over += (free * gas - this.over) * (1 - Math.exp(-dt * 6));
    target = clamp(target + this.over + (i.boost ? 0.06 : 0));
    if (i.damage) target = clamp(target - i.damage * 0.05);

    const rising = target > this.rev;
    this.rev = this.first ? target : this.rev + (target - this.rev) * (1 - Math.exp(-dt * (rising ? 11 : this.cut > 0 ? 14 + 10 * this.char.sport : 8)));
    this.first = false;

    this.limit = this.rev > 0.95 && gas > 0.8 ? this.limit + dt : 0;
    const chop = this.limit > 0 ? Math.sin(this.limit * 75) : 0;
    this.rpm = lerp(e.idle, e.redline, clamp(this.rev - (chop > 0 ? 0.02 : 0)));

    this.clock += dt; this.stumbled = false;
    const dmg = i.damage ?? 0;
    this.stumble = Math.max(0, this.stumble - dt);
    if (dmg > 0 && (this.nextStumble -= dt) <= 0) { this.stumbled = true; this.stumble = 0.12; this.nextStumble = (0.6 + 3 * (1 - dmg)) * (1 + 0.4 * Math.sin(this.clock * 12.9898)); }
    this.wobble = 1 + 0.004 * Math.sin(this.clock * 5.3) * Math.sin(this.clock * 1.7) + dmg * 0.03 * Math.sin(this.clock * 23) * Math.sin(this.clock * 7.1) - (this.stumble > 0 ? 0.08 : 0);
    this.surge = this.cut > 0 ? 0 : Math.min(1, this.surge + dt * 8);
    this.power = this.cut > 0 ? 0.05 : Math.max(this.load * lerp(0.4, 1, this.surge), this.blip > 0 ? 0.3 + 0.5 * this.char.sport : 0) * (chop > 0 || this.stumble > 0 ? 0.35 : 1);

    const want = clamp(this.load * 1.1 - 0.1) * smoothstep(0.1, 0.55, this.rev);
    if (this.cut <= 0 && !this.lifted) this.boost += (want - this.boost) * (1 - Math.exp(-dt * (want > this.boost ? 2.8 : 7)));
    return shift;
  }
}

export function bandWeights(rpms: readonly number[], rpm: number, out: number[], width = 0.7) {
  const n = rpms.length;
  out.length = n; out.fill(0);
  if (!n) return out;
  if (rpm <= rpms[0]) { out[0] = 1; return out; }
  for (let i = 1; i < n; i++) {
    if (rpm > rpms[i]) continue;
    const t = Math.log(rpm / rpms[i - 1]) / Math.log(rpms[i] / rpms[i - 1] || 2), x = clamp((t - 0.5) / width + 0.5);
    out[i - 1] = Math.cos(x * 1.5708); out[i] = Math.sin(x * 1.5708);
    return out;
  }
  out[n - 1] = 1;
  return out;
}

export interface Ear { cabin: number;   behind: number;   far: number;   hood?: number }

export function earOf(length: number, cam: { x: number; z: number } | null, out: Ear = { cabin: 0, behind: 1, far: 0.4 }): Ear {
  out.cabin = 0; out.behind = 1; out.far = 0.4;
  if (!cam) return out;
  const d = Math.hypot(cam.x, cam.z);
  out.behind = d > 0.5 ? cam.z / d : 1;
  out.far = clamp((d - length / 2 - 2) / 8);
  return out;
}
export const throughCabin = (cabin: number, open = 18000, shut = 1600) => open * (shut / open) ** cabin;

export type Ground = 'hard' | 'soft' | 'loose' | 'carpet' | 'water';
export function groundOf(s: Surface): Ground {
  switch (s) {
    case 'grass': case 'leaves': return 'soft';
    case 'dirt': case 'gravel': case 'sand': case 'snow': return 'loose';
    case 'carpet': return 'carpet';
    case 'water': return 'water';
    default: return 'hard';
  }
}
const ROLL: Partial<Record<Surface, string>> = { concrete: 'road_concrete', tile: 'road_concrete', brick: 'road_pavers', gravel: 'road_gravel', grass: 'road_grass', leaves: 'road_grass', dirt: 'road_rough', sand: 'road_sand', snow: 'road_snow', wood: 'road_planks', metal: 'road_planks', water: 'road_wade', stairs: 'road_pavers' };
export const rollOf = (s: Surface) => ROLL[s] ?? 'road_noise';
export function skidOf(s: Surface) {
  if (s === 'snow') return 'skid_snow';
  const g = groundOf(s);
  return g === 'soft' ? 'skid_grass' : g === 'loose' ? 'skid_dirt' : g === 'water' ? '' : 'skid';
}
export const rollLevel = (s: Surface, sp: number) => (groundOf(s) === 'hard' ? (s === 'brick' || s === 'wood' ? smoothstep(0.5, 18, sp) : smoothstep(1, 30, sp) * 1.1) : clamp((sp - 0.3) / 16) ** 0.7);
export const windLevel = (sp: number, open: boolean) => (open ? clamp((sp - 3) / 14) ** 1.3 * 0.8 : clamp((sp - 10) / 40) ** 1.5);

export interface Pass { t: number; gap: number; rel: number }
export function approach(dx: number, dz: number, vx: number, vz: number, out: Pass = { t: 0, gap: 0, rel: 0 }): Pass | null {
  const r2 = vx * vx + vz * vz;
  if (r2 < 1) return null;
  const t = -(dx * vx + dz * vz) / r2;
  if (t <= 0) return null;
  out.t = t; out.gap = Math.hypot(dx + vx * t, dz + vz * t); out.rel = Math.sqrt(r2);
  return out;
}
export const whooshOf = (rel: number, clear: number, min = 11) => (clear < -0.3 ? 0 : smoothstep(min, min + 22, rel) * (1 - smoothstep(0.6, 3.5, clear)));

export type Stuff = 'car' | 'wall' | 'pole' | 'hollow' | 'tree' | 'hedge' | 'wood' | 'fence';
export function stuffOf(kind: string | undefined): Stuff {
  const k = (kind ?? '').toLowerCase();
  if (k === 'vehicle') return 'car';
  if (/tree/.test(k)) return 'tree';
  if (/hedge|shrub|bush/.test(k)) return 'hedge';
  if (/utility_pole|wood|notice|picnic|bench|porch/.test(k)) return 'wood';
  if (/fence|chain|rail|guard|gate/.test(k)) return 'fence';
  if (/bin|bus_stop|dumpster|mailbox|cabinet|shelter|kiosk|charger|shed/.test(k)) return 'hollow';
  if (/lamp|light|pole|signal|sign|stop|bollard|hydrant|post|rack|phone|meter|crossbuck|drinking|repair/.test(k)) return 'pole';
  return 'wall';
}
const STRUCK: Record<Stuff, string> = { car: 'hit_crumple', wall: 'hit_masonry', pole: 'hit_pole', hollow: 'hit_hollow', tree: 'hit_tree', hedge: 'hit_hedge', wood: 'impact_wood', fence: 'hit_fence' };
export const scrapeOf = (s: Stuff) => (s === 'fence' ? 'fence_rake' : s === 'car' || s === 'pole' || s === 'hollow' ? 'scrape_loop' : s === 'hedge' ? 'skid_grass' : 'grind_wall');

export interface Hit {   k: number;   shove?: number; stuff: Stuff; glance: boolean; heavy: boolean; mine: boolean; cabin: number; small: boolean }
export interface Cue {
  name: string; volume: number; pitch?: number; delay?: number; force?: boolean;
    lean?: number;
}
export const panOf = (c: Cue, pan: number | undefined) => (pan ? pan * (c.lean ?? 1) : undefined);

export const crashName = (k: number) => (k > 0.7 ? 'crash_heavy' : k > 0.25 ? 'crash' : 'crash_light');

export const crashLevel = (k: number) => (k > 0.7 ? lerp(0.66, 0.86, (k - 0.7) / 0.3) : k > 0.25 ? lerp(0.52, 0.8, (k - 0.25) / 0.45) : 0.62 + k * 0.8);

export function crashCues(h: Hit, detail: boolean, rand: () => number): Cue[] {
  const out: Cue[] = [], { k } = h, low = h.heavy ? 0.78 : 1;
  const trim = lerp(1, 0.62, smoothstep(0.3, 1, k));
  const cue = (name: string, volume: number, pitch = 1, delay = 0, lean?: number) => { if (volume > 0.05) out.push({ name, volume: volume * trim, pitch, delay, lean }); };
  if (h.small) { cue('bump_bike', 0.6 + k * 0.6); cue('scuff_hard', 0.8, 0.8, 0.15); return out; }
  if (h.glance) cue('hit_sideswipe', 0.7 + k * 0.6, low, 0.01);
  if (h.stuff !== 'car' || k > 0.25) cue(STRUCK[h.stuff], (h.stuff === 'hedge' ? 1.1 : 0.6) + k * 0.7, h.stuff === 'car' ? low * (0.9 + rand() * 0.2) : h.stuff === 'wood' ? 0.7 : 1, h.stuff === 'car' ? 0.03 + rand() * 0.05 : k > 0.15 ? 0.015 : 0);
  if (h.stuff === 'wood') cue('hit_masonry', 0.3, 1.1, 0.03);
  if (k < 0.4 && h.stuff !== 'hedge') cue('hit_plastic', 1 - k, low, 0.02 + rand() * 0.04);
  const felt = h.shove ?? k;
  if (k > 0.2) cue('hit_mass', 0.4 + felt * 0.9, low, 0, 0.3);
  if (h.mine) cue('hit_cabin', (0.3 + felt * 0.6) * (0.6 + 0.5 * h.cabin), low, k > 0.4 ? 0.03 : 0, 0.3);
  if (detail && k > 0.35 && h.stuff !== 'hedge') cue('hit_debris', 0.3 + k * 0.9, 1, 0.2 + rand() * 0.2, 0.6);
  if (detail && k > 0.45 && k <= 0.7 && rand() < 0.6) cue('glass_break', 0.35 + k * 0.3, 1.1, 0.05);
  return out;
}

export function glancing(v: Pick<Vehicle, 'position' | 'yaw'> & { size?: { x: number; z: number } }, at: { x: number; z: number }, kept: number, lost: number) {
  if (kept < 5 || kept < lost * 1.2) return false;
  const dx = at.x - v.position.x, dz = at.z - v.position.z, c = Math.cos(v.yaw), s = Math.sin(v.yaw);
  const side = Math.abs(dx * c - dz * s) / ((v.size?.x ?? 1.8) / 2), end = Math.abs(dx * s + dz * c) / ((v.size?.z ?? 4.6) / 2);
  return side > 0.8 && side > end + 0.05;
}

const STRIDE: Partial<Record<Ground, string>> = { hard: 'stride_push', soft: 'stride_soft', loose: 'stride_loose', carpet: 'stride_push' };
const SCUFF: Partial<Record<Ground, string>> = { hard: 'scuff_hard', soft: 'scuff_soft', loose: 'scuff_loose', carpet: 'scuff_soft' };
export const scuffOf = (s: Surface) => SCUFF[groundOf(s)] ?? '';

export function puddleAt(x: number, z: number, wet: number) {
  if (wet < 0.55) return false;
  const h = Math.sin(Math.floor(x / 2.5) * 127.1 + Math.floor(z / 2.5) * 311.7) * 43758.5453;
  return h - Math.floor(h) < (wet - 0.5) * 0.5;
}

export interface StepIn { surface: Surface; speed: number; foot: number; x: number; z: number; wet: number; detail: boolean }
export function stepCues(i: StepIn): Cue[] {
  const out: Cue[] = [], g = groundOf(i.surface), run = smoothstep(2.6, 7, i.speed), pitch = i.foot ? 0.95 : 1.05;
  if (run <= 0.02) return out;
  const name = STRIDE[g];
  if (name) out.push({ name, volume: (0.3 + 0.6 * run) * (g === 'carpet' ? 0.4 : g === 'hard' ? 0.75 : 1), pitch: g === 'carpet' ? 0.8 : i.surface === 'wood' ? pitch * 0.85 : pitch });
  if (g === 'water' && run > 0.3 && i.foot) out.push({ name: 'puddle_splash', volume: 0.6 + run * 0.4 });
  else if (g === 'hard' && puddleAt(i.x, i.z, i.wet)) out.push({ name: 'puddle_splash', volume: 0.5 + run * 0.6, pitch });
  if (i.detail || i.foot) out.push({ name: 'stride_cloth', volume: 0.4 + 0.8 * run, pitch, delay: 0.06 });
  if (i.detail && run > 0.7 && i.foot) out.push({ name: 'stride_rattle', volume: run, delay: 0.03 });
  return out;
}

export function jumpCues(s: Surface, pace: number): Cue[] {
  const g = groundOf(s), out: Cue[] = [];
  if (g === 'loose' || g === 'soft') out.push({ name: scuffOf(s), volume: 0.5 + clamp(pace / 8) * 0.3, pitch: 1.15 });
  out.push({ name: 'body_rustle', volume: 0.7, delay: 0.05 });
  return out;
}

export function landCues(s: Surface, fall: number, pace: number): Cue[] {
  const g = groundOf(s);
  if (g === 'water') return [];
  const k = smoothstep(3, 14, fall), out: Cue[] = [{ name: `step_${s}`, volume: 1, pitch: 0.93, delay: 0.05, force: true }];
  if (g === 'soft' || g === 'loose' || g === 'carpet') {
    out.push({ name: 'touchdown_soft', volume: 0.5 + k });
    if (fall > 9) out.push({ name: 'touchdown_hard', volume: 0.3 + k * 0.5, pitch: 0.9 });
  } else out.push({ name: 'touchdown_hard', volume: 0.25 + k * 0.9, pitch: 1.1 - k * 0.2 });
  if (pace > 4 && fall < 12) out.push({ name: scuffOf(s), volume: 0.5 + clamp(pace / 8) * 0.4, delay: 0.04 });
  if (fall > 5) out.push({ name: 'body_rustle', volume: 0.6 + k, delay: 0.06 });
  if (fall > 10) out.push({ name: 'stride_rattle', volume: 1.4, delay: 0.02 });
  return out;
}

export type Move = 'start' | 'stop' | 'turn' | null;
export class Footwork {
  pace = 0;
  power = 0;
  private mx = 0; private mz = 0; private cool = 0; private still = 1;

  reset() { this.pace = this.mx = this.mz = this.still = 0; this.cool = 0.4; }
  step(dt: number, vx: number, vz: number, ground: boolean): Move {
    this.cool -= dt;
    const sp = Math.hypot(vx, vz);
    if (!ground || !(sp < 15)) { this.reset(); return null; }
    this.pace = sp;
    const had = Math.hypot(this.mx, this.mz), change = Math.hypot(vx - this.mx, vz - this.mz);
    let m: Move = null;
    if (sp < 0.8) this.still += dt;
    if (this.cool <= 0) {
      if (this.still > 0.4 && sp > 1.2) { m = 'start'; this.power = 0.5; }
      else if (had > 3 && change > 1.2 + had * 0.15) { m = sp < had * 0.75 ? 'stop' : 'turn'; this.power = clamp((had - 3) / 4); }
    }
    if (sp > 1.2) this.still = 0;
    if (m || this.cool > 0 || had < 1) { this.mx = vx; this.mz = vz; }
    else {
      const gain = Math.max(0, Math.min(change, ((vx - this.mx) * this.mx + (vz - this.mz) * this.mz) / had));
      const x = this.mx + (this.mx / had) * gain, z = this.mz + (this.mz / had) * gain, left = Math.hypot(vx - x, vz - z);
      const k = Math.min(1, (dt * 5) / (left || 1));
      this.mx = x + (vx - x) * k; this.mz = z + (vz - z) * k;
    }
    if (m) this.cool = m === 'start' ? 0.35 : 0.5;
    return m;
  }
}
