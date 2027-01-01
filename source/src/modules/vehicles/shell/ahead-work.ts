import type * as THREE from 'three';
import type { SteeringWheel } from '../../characters/api.ts';
import type { DriverSight } from '../cabinfit/api.ts';
import { eyeOf, sightIn } from '../cabinfit/drive-sight.ts';
import { seeWheel, type SeenWheel } from '../cabinfit/drive-wheel.ts';
import type { Layout } from '../cabinfit/layout.ts';
import { vehicleGeometry, type P3 } from '../mesh.ts';
import type { Part } from '../model.ts';
import { cleared } from './clear.ts';
import { crude, hollow, holds, lining } from './lining.ts';
import { survey, type Survey } from './survey.ts';

export const OPEN_TOP = /roadster|convertible|cabrio|spyder|spider/i;
const CARS = new Set(['sedan', 'hatchback', 'suv', 'pickup', 'van', 'sports', 'taxi', 'police']);

export function worthy(parts: readonly Part[], s: Survey, wheel: string | undefined, kind: string, key: string) {
  if (!holds(s) || wheel === 'none' || wheel === 'broken') return false;
  return !CARS.has(kind) || !(hollow(s) || (!OPEN_TOP.test(key) && crude(parts, s)));
}

type Index = Uint16Array | Uint32Array;
export interface Shape { buf: Float32Array; index: Index; glass: boolean; double: boolean; cut: boolean }
export interface Ask { shapes: Shape[]; seat: P3; eye?: P3; wheel?: SteeringWheel; kind: string; key: string; width: number }
export interface Made {
  wheel: SeenWheel | null; sight: DriverSight; survey: Survey; fit: boolean;
  cut: (Index | null)[];
  trim: { buf: Float32Array; index: Index; bounds: number[] } | null;
}

const bufOf = (g: THREE.BufferGeometry) => (g.attributes.position as THREE.InterleavedBufferAttribute).data.array as Float32Array;
const indexOf = (g: THREE.BufferGeometry) => g.index!.array as Index;

export const portable = (parts: readonly Part[]) => parts.every((q) => !!q.geo.index && (q.geo.attributes.position as THREE.InterleavedBufferAttribute | undefined)?.data?.stride === 19);

const SLICE = 19 * 12000;
export function* asking(parts: readonly Part[], L: Layout, kind: string, key: string, width: number): Generator<void, Ask, void> {
  const shapes: Shape[] = [];
  for (const q of parts) {
    const src = bufOf(q.geo), buf = new Float32Array(src.length);
    for (let i = 0; i < src.length; i += SLICE) { buf.set(src.subarray(i, i + SLICE), i); yield; }
    shapes.push({ buf, index: indexOf(q.geo).slice(), glass: !!q.glass, double: !!q.skin?.double, cut: !!q.skin?.alphaTest });
  }
  return { shapes, seat: L.seats[0].at, eye: L.eye, wheel: L.wheel, kind, key, width };
}

export function work(a: Ask): Made {
  const parts = a.shapes.map((s) => ({ geo: vehicleGeometry(s.buf, s.index), glass: s.glass, skin: s.double || s.cut ? { double: s.double, alphaTest: s.cut ? 0.5 : 0 } : null })) as unknown as Part[];
  const L = { seats: [{ at: a.seat, yaw: 0, driver: true }], eye: a.eye, wheel: a.wheel }, e = eyeOf(L);
  const wheel = seeWheel(parts, a.wheel, a.seat, e), sight = sightIn(parts, L), s = survey(parts, e);
  const fit = worthy(parts, s, wheel?.kind ?? 'none', a.kind, a.key);
  if (!fit) return { wheel, sight, survey: s, fit, cut: [], trim: null };
  const seen = cleared(parts, e), g = lining(seen, { eye: e, turned: 0 }, s, a.width, OPEN_TOP.test(a.key));
  let trim: Made['trim'] = null;
  if (g) {
    const b = g.boundingBox!, c = g.boundingSphere!;
    trim = { buf: bufOf(g), index: indexOf(g), bounds: [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z, c.center.x, c.center.y, c.center.z, c.radius] };
  }
  return { wheel, sight, survey: s, fit, cut: seen.map((q, i) => (q === parts[i] ? null : indexOf(q.geo))), trim };
}

export const moved = (x: Ask | Made): ArrayBuffer[] => ('shapes' in x
  ? x.shapes.flatMap((s) => [s.buf.buffer, s.index.buffer])
  : [...x.sight.ahead, ...x.sight.astern, ...x.cut, ...(x.trim ? [x.trim.buf, x.trim.index] : [])].flatMap((b) => (b ? [b.buffer] : []))) as ArrayBuffer[];
