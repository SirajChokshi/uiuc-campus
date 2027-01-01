import type { AssetEntry } from '../../core/assets.ts';
import { obj, point, type P3 } from './meta.ts';

type Obj = Record<string, unknown>;
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown) => (typeof v === 'string' ? v : '');

export type Role = 'surface' | 'glass' | 'frosted' | 'mirror' | 'lamp' | 'window' | 'screen' | 'view' | 'glow';
const ROLES = new Set<string>(['glass', 'frosted', 'mirror', 'lamp', 'window', 'screen', 'view']);

export function roleOf(name: string, o: { clear: boolean; extras?: unknown }): Role {
  const said = str(obj(o.extras).role);
  if (said === 'plain' || said === 'surface') return 'surface';
  if (ROLES.has(said)) return said as Role;
  const n = name.toLowerCase();
  if (/frost/.test(n) && /glass|^frost/.test(n)) return 'frosted';
  if (/^mirror/.test(n)) return 'mirror';
  if (/^window_view/.test(n)) return 'view';
  if (/^emissive_(lamp|light)/.test(n)) return 'lamp';
  if (/^emissive_window/.test(n)) return 'window';
  if (/^emissive_screen/.test(n)) return 'screen';
  if (/^emissive_/.test(n)) return 'glow';
  if (/^glass/.test(n) && !/^glass_(dark|black)/.test(n) && o.clear) return 'glass';
  return 'surface';
}

export type Layer = 'daylight' | 'lamps' | 'combined';
export const LAYERS: Layer[] = ['daylight', 'lamps', 'combined'];
const isLayer = (v: unknown): v is Layer => LAYERS.includes(v as Layer);
export type Encoding = 'srgb' | 'linear' | 'rgbm';

export interface Bake { maps: Partial<Record<Layer, string>>; scale: number }
export interface BakeSpec {
  encoding: Encoding; texCoord: number; scale: number; content: Layer;
  normalize: boolean; shared: boolean; gain: number; daylightGain: number; lampsGain: number;
  vertex: Layer | 'ao' | null; vertexScale: number; vertexJoined: boolean;
  by: Record<string, unknown>;
  files: Record<string, string>;
  controls: Controls;
}

export const CONTROLS = { adapt: [0, 1], contrastEase: [0, 1], ambientFloor: [0, 0.1], gloss: [1, 4] } as const;
export type Controls = Partial<Record<keyof typeof CONTROLS, number>> & {
  daytimeLamps?: Record<string, number>;
};

export function readControls(x: unknown): Controls {
  const o = obj(x), out: Controls = {}, held = (v: unknown, [lo, hi]: readonly [number, number]) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined);
  for (const k of Object.keys(CONTROLS) as (keyof typeof CONTROLS)[]) { const v = held(o[k], CONTROLS[k]); if (v !== undefined) out[k] = v; }
  const given = typeof o.daytimeLamps === 'number' ? { '*': o.daytimeLamps } : obj(o.daytimeLamps), lamps: [string, number][] = [];
  for (const [id, v] of Object.entries(given)) { const f = held(v, [0, 1]); if (f !== undefined) lamps.push([id, f]); }
  if (lamps.some(([, f]) => f < 1)) out.daytimeLamps = Object.fromEntries(lamps);
  return out;
}

export function vertexMode(v: unknown, d: BakeSpec['vertex']): BakeSpec['vertex'] {
  return v === 'ao' || isLayer(v) ? v : v === 'color' || v === 'albedo' || v === 'tint' ? null : d;
}

export function sharesMapExposure(v: unknown, d: boolean) { return typeof v === 'boolean' ? v : d; }

export function readBake(e: AssetEntry): BakeSpec {
  const x = obj(obj(e.extra).bakedLight), encoding: Encoding = x.encoding === 'rgbm' || x.encoding === 'linear' ? x.encoding : 'srgb';
  const files: Record<string, string> = { ...e.lods?.find((l) => l.level === 0)?.maps, ...e.maps };
  return {
    encoding, texCoord: Math.min(3, Math.max(0, Math.round(num(x.texCoord, 1)))), scale: num(x.scale, encoding === 'rgbm' ? 8 : 1),
    content: isLayer(x.content) ? x.content : 'combined', normalize: x.normalize !== false, shared: x.sharedExposure === true, gain: num(x.gain, 1),
    daylightGain: num(x.daylightGain, 1), lampsGain: num(x.lampsGain, 1),
    vertex: vertexMode(x.vertexColor, null), vertexScale: num(x.vertexScale, 1), vertexJoined: x.vertexSharesExposure === true, by: obj(x.maps), files, controls: readControls(x),
  };
}

export function resolveBake(s: BakeSpec, v: unknown): Bake | null {
  const o = typeof v === 'string' ? { [s.content]: v } : obj(v), maps: Bake['maps'] = {};
  for (const l of LAYERS) { const f = s.files[str(o[l])]; if (f) maps[l] = f; }
  return Object.keys(maps).length ? { maps, scale: num(o.scale, s.scale) } : null;
}

export function findBake(s: BakeSpec, chain: { name: string; extras?: unknown }[], mat: { name: string; extras?: unknown }): Bake | null {
  for (const c of [...chain, mat]) { const b = resolveBake(s, obj(c.extras).bakedLight ?? s.by[c.name]); if (b) return b; }
  return resolveBake(s, s.by['*']);
}

export interface HifiLight { p: P3; level: number; room: string; color: string; range: number; power: number; switchable: boolean; daylight: boolean; outdoor: boolean }
export interface HifiWindow { p: P3; level: number; room: string; yaw: number; w: number; h: number }
export interface HifiSpec { bake: BakeSpec; lights: HifiLight[]; windows: HifiWindow[]; probes: { room: string; p: P3 }[]; collider: string }

export const isHifi = (e: AssetEntry) => obj(e.extra).hifi === true;

export function readHifi(e: AssetEntry): HifiSpec {
  const x = obj(e.extra), o = point(obj(x.placement).position) ?? [0, 0, 0], yaw = num(obj(x.placement).yaw), c = Math.cos(yaw), s = Math.sin(yaw);
  const at = (v: Obj): P3 | null => {
    const l = point(v.local); if (l) return l;
    const w = point(v.position); if (!w) return null;
    const dx = w[0] - o[0], dz = w[2] - o[2];
    return [dx * c - dz * s, w[1] - o[1], dx * s + dz * c];
  };
  const home = new Set(list(x.rooms).filter((r) => r.inHome === true).map((r) => str(r.id)));
  return {
    bake: readBake(e),
    lights: list(x.lights).flatMap((l) => {
      const p = at(l); if (!p) return [];
      const room = str(l.roomId), outdoor = l.outdoor === true, daylight = l.daylight === true;
      return [{ p, level: num(l.level), room, color: str(l.color) || '#ffe2bd', range: Math.max(1, num(l.range, 7)), power: Math.min(8, Math.max(0, num(l.intensity, 1))),
        switchable: typeof l.switchable === 'boolean' ? l.switchable : home.has(room), daylight, outdoor }];
    }),
    windows: list(x.windows).flatMap((w) => { const p = at(w); return p ? [{ p, level: num(w.level), room: str(w.roomId), yaw: num(w.yaw), w: num(w.width, 1.2), h: num(w.height, 1.4) }] : []; }),
    probes: list(x.probes).flatMap((q) => { const p = at(q); return p ? [{ room: str(q.roomId), p }] : []; }),
    collider: str(e.maps?.collider),
  };
}

export function lampUnits(power: number, base = 4) {
  const e = 0.32 * Math.log2(1 + base * 2.5) * power;
  return Math.max(0, (2 ** (e / 0.32) - 1) / 2.5);
}

export const srgbToLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
