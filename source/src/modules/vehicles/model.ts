import type { Dense } from './dense.ts';
import * as THREE from 'three';
import type { RideFit } from '../characters/api.ts';
import type { VehicleKind } from './api.ts';
import { buildBike, type BikeFrame } from './bikes.ts';
import type { Layout } from './cabinfit/layout.ts';
import { buildCar, carLook } from './cars.ts';
import type { DoorNotes } from './dooranim/layout.ts';
import { buildHeavy, BUS_SIGNS } from './heavy.ts';
import type { Skin } from './material.ts';
import { MeshBuilder, RIG, vehicleGeometry, type P3 } from './mesh.ts';
import type { Joint } from './trailer.ts';
import { halfTrack, SPECS, type Spec } from './specs.ts';
import { wheel, type WheelStyle } from './wheels.ts';

export interface WheelSlot { x: number; y: number; z: number; front: boolean }
export interface SignSlot { at: P3; w: number; h: number; yaw: number }
export interface Part { geo: THREE.BufferGeometry; skin: Skin | null; glass?: boolean }
export interface SignPreset { route: string; dir: string; text: string; load: () => Promise<THREE.Texture | null> }
export interface Sign {
  geo: THREE.BufferGeometry; w: number; h: number;
  panels: { rect: [number, number, number, number]; aspect: number; role: 'front' | 'side' | 'rear' }[];
  presets?: SignPreset[];
  rear?: THREE.BufferGeometry;
}

export interface Model {
  key: string;
  spec: Spec;
  detail: number;
  dense?: Dense;
  rare?: boolean;
  lods: Part[][];
  stream?: { load: () => Promise<Part[] | null>; state: 'idle' | 'loading' | 'ready' | 'failed'; seen: number;
    need: number; mb: number };
  wheels: WheelSlot[];
  wheelR: number;
  forkShift: number;
  rake: number;
  sign: Sign | null;
  head: P3; tail: P3;
  beacon: P3;
  work?: { color: 'amber' | 'white'; lamps: P3[]; split: number };
  shared?: boolean;
  utility?: boolean;
  cranks?: number;
  season?: string;
  exit?: P3;
  seat: P3;
  anim: 'drive' | 'ride' | 'ride_stand';
  surface: P3;
  fit?: RideFit;
  cabin?: Layout;
  glazed: boolean;
  trailer?: Joint;
  label?: string;
  electric: boolean;
  exhaust: [string, P3][];
  doorTime?: number;
  doorNotes?: DoorNotes;
  palette?: string[];
  finished?: boolean;
}

const RARE_SHARE = 0.08;

export function drawModel<T extends { rare?: boolean }>(m: readonly T[], r: number): T {
  const i = Math.floor(r * 7919) % m.length;
  if (!m[i].rare) return m[i];
  const common = m.filter((q) => !q.rare);
  if (!common.length) return m[i];
  const u = (r * 1048573) % 1, share = Math.min(1, RARE_SHARE * m.length);
  return u < share ? m[i] : common[Math.floor(u * 997) % common.length];
}

export interface Steering { pivot: P3; rake: number }
export function steeringThrough([, y, z]: P3, slope: number, hub: WheelSlot): Steering {
  return { pivot: [hub.x, hub.y, z + (hub.y - y) * slope], rake: Math.atan(slope) };
}

export const HIP = 0.03;

export function rideFit(o: P3, f: RideFit, axis?: Steering | null): RideFit {
  const rel = (p: readonly number[]): P3 => [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
  return { hand: rel(f.hand), crank: f.crank && rel(f.crank), crankRadius: f.crankRadius, foot: f.foot && rel(f.foot), ...(axis && { steer: { at: rel(axis.pivot), rake: axis.rake, from: o } }) };
}

const STYLE: Partial<Record<VehicleKind, WheelStyle>> = { sports: 'sport', suv: 'suv', pickup: 'suv', police: 'steel', van: 'steel', ambulance: 'truck', firetruck: 'truck', bus: 'truck', truck: 'truck', bike: 'bike', scooter: 'scooter' };

export function slotSign(slots: SignSlot[]): Sign | null {
  if (!slots.length) return null;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], W = 1024, H = 128 * slots.length;
  slots.forEach((s, n) => {
    const rx = (Math.cos(s.yaw) * s.w) / 2, rz = (-Math.sin(s.yaw) * s.w) / 2, [x, y, z] = s.at, h = s.h / 2, i = pos.length / 3, v1 = 1 - n / slots.length, v0 = 1 - (n + 1) / slots.length;
    pos.push(x - rx, y - h, z - rz, x + rx, y - h, z + rz, x + rx, y + h, z + rz, x - rx, y + h, z - rz);
    uv.push(0, v0, 1, v0, 1, v1, 0, v1); idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
  geo.userData.shared = true;
  return { geo, w: W, h: H, panels: slots.map((s, n) => ({ rect: [0, n * 128, W, 128], aspect: s.w / s.h, role: Math.abs(Math.sin(s.yaw)) > 0.7 ? 'side' : Math.cos(s.yaw) > 0 ? 'rear' : 'front' })) };
}

export function buildModel(k: VehicleKind): Model {
  const s = SPECS[k], look = carLook(k), style = STYLE[k] ?? 'alloy', x = halfTrack(s);
  const wheels: WheelSlot[] = s.two
    ? s.axles.map((z, i) => ({ x: 0, y: s.r, z, front: i === 0 }))
    : s.axles.flatMap((z, i) => [-1, 1].map((sd) => ({ x: sd * x, y: s.r, z, front: i === 0 })));
  let axis = steeringThrough([0, 0, wheels[0].z], 0, wheels[0]), bike: BikeFrame | undefined;
  let pipe: P3 = k === 'bus' ? [-1, s.h - 0.15, s.l / 2 - 0.6] : [0.65, 0.45, s.l / 2];
  const lods = [0, 1, 2].map((l) => {
    const b = new MeshBuilder(l), g = new MeshBuilder(l);
    if (s.two) {
      const f = new MeshBuilder(l);
      bike = buildBike(b, f, s, k === 'scooter');
      const [lo, hi] = bike.axis;
      axis = steeringThrough(lo, (hi[2] - lo[2]) / (hi[1] - lo[1]), wheels[0]);
      b.place(f, 0, 0, 0, false, [...axis.pivot, RIG.steer]);
    } else if (look) { const q = buildCar(b, g, k, look), rb = q.bot(q.zr); pipe = [0.5, rb + 0.05, q.ez(0.5, rb + 0.06, 1) + 0.04]; }
    else buildHeavy(b, g, k);
    const w = wheel(style, s.r, s.tw, l);
    for (const q of wheels) b.place(w, q.x, q.y, q.z, q.x < 0, [q.x, q.y, q.z, q.front ? RIG.steerRoll : RIG.roll]);
    const parts: Part[] = [{ geo: b.build(), skin: null }];
    if (g.count) parts.push({ geo: g.build(), skin: null, glass: true });
    return parts;
  });
  const [sx, sy, sz] = s.seat, roof = look?.shell.cab?.roof ?? 9;
  const hy = look ? (look.head[2] + look.head[3]) / 2 : s.two ? 0.75 : 1.0, ty = look ? (look.tail[2] + look.tail[3]) / 2 : s.two ? 0.5 : 1.0;
  const hx = s.two ? 0 : s.w * 0.37;
  return {
    ...(bike?.cranks !== undefined && { cranks: bike.cranks }),
    key: k, spec: s, detail: 1, lods, wheels, wheelR: s.r, forkShift: axis.pivot[2] - wheels[0].z, rake: axis.rake, sign: slotSign(k === 'bus' ? BUS_SIGNS : []),
    head: [hx, hy, -s.l / 2], tail: [hx, ty, s.l / 2], beacon: [0, s.h + 0.1, k === 'police' ? 0 : s.seat[2]],
    seat: s.seat, anim: bike ? 'ride' : 'drive',
    surface: bike ? s.seat : [sx, Math.min(sy - HIP, roof - 0.9), sz], fit: bike && rideFit(s.seat, bike.fit, axis), glazed: lods[0].some((q) => q.glass), electric: k === 'scooter', exhaust: s.two ? [] : [['anchor_exhaust', pipe]],
  };
}

export type Packed = Omit<Model, 'lods' | 'spec' | 'sign'> & { lods: { buf: Float32Array; idx: Uint16Array | Uint32Array; glass?: boolean }[][] };

export function pack({ lods, spec: _spec, sign: _sign, ...rest }: Model): Packed {
  return { ...rest, lods: lods.map((l) => l.map((q) => ({ buf: q.geo.attributes.position.array as Float32Array, idx: q.geo.index!.array as Uint16Array | Uint32Array, glass: q.glass }))) };
}

export function unpack(m: Packed): Model {
  const k = m.key as VehicleKind;
  return { ...m, spec: SPECS[k], sign: slotSign(k === 'bus' ? BUS_SIGNS : []), lods: m.lods.map((l) => l.map((q) => ({ geo: vehicleGeometry(q.buf, q.idx), skin: null, glass: q.glass }))) };
}
