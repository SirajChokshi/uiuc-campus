




import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { HeroLightmap } from '../api.ts';
import { clamp } from '../geom.ts';
import type { HeroLamp, HeroLevel, HeroSpec, Place } from '../hero-spec.ts';
import { ownerOf } from '../climb/wing-spec.ts';
import { readBarCrowd } from './bar-crowd.ts';

export type When = 'night' | 'day';
export interface Timed { when?: When }
export interface NightLayer { map?: string; attribute?: string; scale?: number }
export interface NightLook {
  lampsGain?: number;
  color?: string;
  glow?: string[];
}

declare module '../api.ts' {
  interface HeroLightmap { night?: NightLayer }
  interface HeroPlace {   when?: When }
}
declare module '../hero-spec.ts' {
  interface Place { when?: When }
  interface HeroSpec { afterDark?: AfterDark }
}

export type RGB = [number, number, number];
export interface AfterDark {
  lamps: (HeroLamp & { when: When })[];
  keep: RGB;
  tinted: boolean;
  glow: Set<string>;
  layered: boolean;
  lit: boolean;
  folk: { at: [number, number]; when: When | undefined }[] | null;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const HEX = /^#([0-9a-f]{3}){1,2}$/i;
export const lum = (c: ArrayLike<number>) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;

export const whenOf = (v: unknown): When | undefined => (v === 'night' || v === 'day' ? v : undefined);

export function nightLayer(m: Obj, vertex: boolean, scale: number): NightLayer | undefined {
  const n = typeof m.night === 'string' ? { map: m.night } : obj(m.night), k = Math.max(0, fin(n.scale) ? n.scale : scale);
  if (vertex) return m.night ? { attribute: str(n.attribute) || '_NIGHT', scale: k } : undefined;
  return str(n.map) ? { map: str(n.map), scale: k } : undefined;
}

export function readAfterDark(spec: HeroSpec, s: Obj, place: (v: unknown, o?: { dy?: number }) => Place | null) {
  readBarCrowd(spec, s);
  const lamps: AfterDark['lamps'] = [];
  for (const q of list(s.lights)) {
    const when = whenOf(q.when), p = when && q.intensity !== 0 ? place(q, { dy: 2.6 }) : null;
    if (!when || !p) continue;
    const l = spec.levels.find((v) => v.level === p.level)!;
    lamps.push({ at: { x: p.at[0], y: clamp(p.y, l.y - 0.4, l.y + l.floor.height + 0.4), z: p.at[1] }, level: p.level, color: str(q.color) || '#ffe6c4', power: fin(q.intensity) ? q.intensity : 3, range: fin(q.range) ? q.range : 10, when, ...(spec.parts?.some((k) => k.wing) && ownerOf(q)) });
  }
  const folk = list(s.people).flatMap((q) => { const p = place(q); return p ? [{ at: p.at as [number, number], when: whenOf(q.when) }] : []; });
  const timed = folk.some((f) => f.when);

  const look = obj(obj(s.look).night), gain = clamp(fin(look.lampsGain) ? look.lampsGain : 1, 0, 8);
  let keep: RGB = [gain, gain, gain], tinted = false;
  if (HEX.test(str(look.color))) {
    const c = new THREE.Color(str(look.color)), L = lum([c.r, c.g, c.b]);
    if (L > 1e-3) { keep = [(c.r / L) * gain, (c.g / L) * gain, (c.b / L) * gain]; tinted = true; }
  }
  const glow = new Set((Array.isArray(look.glow) ? look.glow : []).filter((n): n is string => typeof n === 'string' && !!n));
  const all: HeroLightmap[] = [spec, ...(spec.parts ?? [])].flatMap((o) => [...o.lightmaps, ...Object.values(o.lightmapsLod).flat()]);
  const layered = all.some((m) => m.night), lit = layered || tinted || gain !== 1;
  if (lamps.length || timed || lit || glow.size) spec.afterDark = { lamps, keep, tinted, glow, layered, lit, folk: timed ? folk : null };
}

export function stampFolk(spec: HeroSpec) {
  const d = spec.afterDark;
  if (d?.folk) {
    let i = 0;
    for (const p of spec.people) {
      const f = d.folk[i];
      if (!f || Math.abs(f.at[0] - p.at[0]) + Math.abs(f.at[1] - p.at[1]) > 1e-6) continue;
      i++;
      if (f.when) p.when = f.when;
    }
    d.folk = null;
  }
  return spec.people.some((p) => p.when);
}

type Clock = { night?: number; time?: number } | undefined;
const dark = (env: Clock) => (fin(env?.night) ? env.night : 0);
export const isNight = (env: Clock) => dark(env) >= 0.5;
export const due = (when: When | undefined, night: boolean) => !when || (when === 'night') === night;
export function duskOf(env: Clock) { const t = clamp((dark(env) - 0.25) / 0.5, 0, 1); return t * t * (3 - 2 * t); }

export function dimmed(d: Pick<AfterDark, 'keep' | 'tinted'>, c: ArrayLike<number>, k: number, out: RGB = [0, 0, 0]): RGB {
  const L = d.tinted ? lum(c) : 0;
  for (let i = 0; i < 3; i++) out[i] = c[i] + ((d.tinted ? L : c[i]) * d.keep[i] - c[i]) * k;
  return out;
}

const MOST = 200;
export class TimedLamps {
  private ctx: Ctx; private all: AfterDark['lamps'];
  private here: AfterDark['lamps'] = []; private level: HeroLevel | null = null; private night = false;
  private off: (() => void)[] = [];
  constructor(ctx: Ctx, all: AfterDark['lamps']) { this.ctx = ctx; this.all = all; }
  get count() { return this.off.length; }
  keep: ((q: HeroLamp) => boolean) | null = null;

  again(l: HeroLevel, from: [number, number]) {
    const keep = this.keep;
    if (!keep || l !== this.level) return;
    const d = (q: HeroLamp) => Math.hypot(q.at.x - from[0], q.at.z - from[1]);
    const here = this.all.filter((q) => q.level === l.level && keep(q)).sort((a, b) => d(a) - d(b));
    if (here.length === this.here.length && here.every((q) => this.here.includes(q))) return;
    this.here = here; this.light();
  }
  at(l: HeroLevel, from: [number, number]) {
    if (l !== this.level) {
      const d = (q: HeroLamp) => Math.hypot(q.at.x - from[0], q.at.z - from[1]);
      this.here = this.all.filter((q) => q.level === l.level && (!this.keep || this.keep(q))).sort((a, b) => d(a) - d(b));
      this.level = l; this.light();
    } else { this.again(l, from); this.update(); }
  }
  update() { if (this.level && isNight(this.ctx.services.env) !== this.night) this.light(); }
  clear() { for (const f of this.off) f(); this.off = []; this.level = null; this.here = []; }
  private light() {
    for (const f of this.off) f();
    const env = this.ctx.services.env;
    this.night = isNight(env);
    this.off = env?.addLamp ? this.here.filter((q) => due(q.when, this.night)).slice(0, MOST).map((q) => env.addLamp(q.at, q.color, q.power, q.range)) : [];
  }
}
const lit = new WeakMap<object, TimedLamps>();
export function timeLamps(owner: object, ctx: Ctx, spec: HeroSpec, l: HeroLevel, from: [number, number], off: (() => void)[], keep?: (q: HeroLamp) => boolean) {
  const all = spec.afterDark?.lamps;
  if (!all?.length) return;
  let t = lit.get(owner);
  if (!t) { const made = (t = new TimedLamps(ctx, all)); lit.set(owner, made); off.push(() => { made.clear(); lit.delete(owner); }); }
  t.keep = keep ?? null;
  t.at(l, from);
}
export const retime = (owner: object, l: HeroLevel, from: [number, number]) => lit.get(owner)?.again(l, from);
export const followLamps = (owner: object) => lit.get(owner)?.update();

export function nightGlow(ctx: Ctx, spec: HeroSpec, meshes: THREE.Mesh[], made: { dispose(): void }[]): (() => void) | null {
  const names = spec.afterDark?.glow;
  if (!names?.size) return null;
  const got = new Map<THREE.Material, { m: THREE.MeshStandardMaterial; full: number }>();
  for (const o of meshes) {
    const src = o.material as THREE.MeshStandardMaterial;
    if (Array.isArray(src) || !src?.emissive || !names.has(src.name)) continue;
    let g = got.get(src);
    if (!g) {
      const mine = (src as unknown as { look?: unknown }).look !== undefined, m = mine ? src : src.clone();
      if (!mine) made.push(m);
      got.set(src, (g = { m, full: m.emissiveIntensity }));
    }
    o.material = g.m;
  }
  if (!got.size) return null;
  const update = () => { const k = duskOf(ctx.services.env); for (const { m, full } of got.values()) m.emissiveIntensity = full * k; };
  update();
  return update;
}
