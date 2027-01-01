import { clamp, lerp, smoothstep } from '../dsp.ts';
import type { Cue, Stuff } from './model.ts';

export interface Touch { stuff?: string; material?: string; kind?: string; intensity?: number; jolt?: number; glancing?: boolean; slide?: number; zone?: string; otherZone?: string; nx?: number; nz?: number; x?: number; z?: number }

const THUMP: Record<Stuff, [string, string]> = {
  car: ['nudge_bumper', 'grazed_paint'], wall: ['nudge_stone', 'grazed_stone'], pole: ['nudge_post', 'grazed_post'], hollow: ['nudge_box', 'grazed_paint'],
  tree: ['nudge_trunk', 'grazed_wood'], hedge: ['nudge_brush', 'nudge_brush'], wood: ['nudge_wood', 'grazed_wood'], fence: ['nudge_fence', 'grazed_fence'],
};
export const KNOCKS = [...new Set(['nudge_body', ...Object.values(THUMP).flat()])];

export function reportedStuff(t: Touch): Stuff | null {
  if (!t.stuff || !Object.hasOwn(THUMP, t.stuff)) return null;
  if (t.stuff !== 'wall') return t.stuff as Stuff;
  return t.material === 'wood' ? 'wood' : t.material === 'metal' ? 'hollow' : t.material === 'foliage' ? 'hedge' : 'wall';
}

export const facadeOf = (m: string | undefined) => (!m ? '' : /wood|siding|clapboard|timber/.test(m) ? 'wood' : /metal|corrugated|steel/.test(m) ? 'metal' : '');
export const brushed = (jolt: number, slide: number) => slide > 4 && slide > jolt * 2;

const slim = (s: Stuff) => s === 'pole' || s === 'tree';
export const reportedGlance = (t: Touch, s: Stuff): boolean | null => (typeof t.glancing === 'boolean' ? t.glancing && !slim(s) && s !== 'hedge' && t.kind !== 'ground' : null);
export const strengthOf = (t: Touch, force: number | undefined, full: number) => (Number.isFinite(t.intensity) ? clamp(t.intensity!) : clamp(Math.abs(force || 0) / full, 0.1, 1));
export const joltOf = (t: Touch, k: number) => (Number.isFinite(t.jolt) && t.jolt! > 0 ? lerp(k, clamp((t.jolt! - 1) / 16), 0.6) : k);

export function zoneCues(zone: string | undefined, k: number): Cue[] {
  if (!zone || k < 0.1) return [];
  const g = Math.min(k, 0.6);
  if (zone === 'left' || zone === 'right') return [{ name: 'hit_hollow', volume: 0.2 + g * 0.35, pitch: 0.8, delay: 0.02 }];
  if (zone.startsWith('rear')) return [{ name: 'hit_plastic', volume: 0.3 + g * 0.3, pitch: 0.9, delay: 0.04 }];
  return [];
}

export function knockCues(s: Stuff, k: number, glance: boolean, slide: number, heavy: boolean, cabin: number, zone = ''): Cue[] {
  const [name, rub] = THUMP[s], low = heavy ? 0.8 : 1, a = 0.4 + k * 0.45, soft = s === 'hedge';
  const door = s === 'car' && (zone === 'left' || zone === 'right');
  const out: Cue[] = [{ name: door ? 'nudge_box' : name, volume: a * (glance && !soft ? 0.55 : 1), pitch: low * (door ? 0.85 : 1) }];
  if (glance && !soft) out.push({ name: rub, volume: 0.35 + smoothstep(3, 22, slide) * 0.5 + k * 0.15, pitch: low * (0.9 + smoothstep(3, 22, slide) * 0.2) });
  if (soft || glance) return out;
  if (s !== 'car' && s !== 'fence' && k > 0.25) out.push({ name: 'nudge_bumper', volume: 0.2 + k * 0.35, pitch: low, delay: 0.02 });
  out.push({ name: 'nudge_body', volume: (0.3 + k * 0.7) * (1 + cabin * 0.4), pitch: low, delay: 0.012, lean: 0.4 });
  return out;
}

export interface Spot { x: number; z: number }
const ZONES: Record<string, [number, number]> = { front: [0, 1], rear: [0, -1], left: [-1, 0], right: [1, 0], frontLeft: [-0.7, 1], frontRight: [0.7, 1], rearLeft: [-0.7, -1], rearRight: [0.7, -1] };

export function spotOf(v: { position: { x: number; z: number }; yaw: number; size?: { x: number; z: number } }, t: Touch, second = false, out: Spot = { x: 0, z: 0 }): Spot {
  const zone = second ? t.otherZone : t.zone, z = zone && Object.hasOwn(ZONES, zone) ? ZONES[zone] : null;
  if (z) { out.x = z[0]; out.z = z[1]; return out; }
  out.x = out.z = 0;
  const w = (v.size?.x ?? 1.8) / 2, l = (v.size?.z ?? 4.6) / 2;
  let dx = (t.x ?? NaN) - v.position.x, dz = (t.z ?? NaN) - v.position.z, kw = w, kl = l;
  if (!(Math.hypot(dx, dz) > 0.2)) {
    const f = second ? 1 : -1;
    dx = f * (t.nx || 0); dz = f * (t.nz || 0); kw = kl = 1;
    if (Math.hypot(dx, dz) < 0.2) return out;
  }
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
  out.x = clamp((dx * c - dz * s) / kw, -1, 1); out.z = clamp(-(dx * s + dz * c) / kl, -1, 1);
  return out;
}

export function zoneOf(o: Spot) {
  const side = o.x < 0 ? 'left' : 'right', wide = Math.abs(o.x) > 0.45;
  if (Math.abs(o.z) < 0.7) return Math.abs(o.x) > 0.6 ? side : '';
  const end = o.z > 0 ? 'front' : 'rear';
  return wide ? end + (o.x < 0 ? 'Left' : 'Right') : end;
}

export function leanOf(o: Spot, yaw: number, fx: number, fz: number, reach = 0.6) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const back = -o.z * 0.8, dx = o.x * c + back * s, dz = -o.x * s + back * c;
  return clamp(dz * fx - dx * fz, -1, 1) * reach;
}

export const rubOf = (intensity: number) => (intensity > 0 ? 0.2 + 0.8 * smoothstep(0.12, 0.8, intensity) : 0);

export class Rub {
  stuff: Stuff = 'wall';
  readonly spot: Spot = { x: 0, z: 0 };
  private car: object | null = null; private level = 0; private until = -9; private speed = 0;
  take(car: object, phase: string | undefined, level: number, stuff: Stuff, speed: number, now: number) {
    if (phase === 'end') { if (car === this.car) this.level = 0; return; }
    this.car = car; this.level = level; this.stuff = stuff; this.speed = speed; this.until = now + 0.6;
  }
  at(car: object, now: number) { return car === this.car && now <= this.until ? this.level : 0; }
  get pace() { return this.speed; }
}
