import { keepFacing, noteFacing, takeFacing } from '../render/features/roomsbounce/bakes.ts';
import { DAY_LEVEL, FloorField, Grid, LAMP_LEVEL, type FieldBox, type FieldLamp, type FieldRoom, type FieldSample, type FieldWindow } from './hifi-field.ts';
import { LAYERS, srgbToLinear, type BakeSpec, type Encoding, type Layer } from './hifi-spec.ts';
import type { P3 } from './meta.ts';
import { atOnce } from './seamless/near-homes-steps.ts';
import { sumSteps } from './seamless/weston-light.ts';

export interface MapPixels { px: Uint8Array | Uint8ClampedArray; w: number; h: number; enc: Encoding; flip: boolean }

const LUT = Float32Array.from({ length: 256 }, (_, i) => srgbToLinear(i / 255));
export function samplerOf({ px, w, h, enc, flip }: MapPixels) {
  return (u: number, v: number): P3 => {
    const x = Math.min(w - 1, Math.max(0, Math.floor(u * w))); let y = Math.min(h - 1, Math.max(0, Math.floor(v * h)));
    if (flip) y = h - 1 - y;
    const i = (y * w + x) * 4, k = enc === 'rgbm' ? px[i + 3] / 255 : 1, f = (c: number) => (enc === 'linear' ? c / 255 : LUT[c] * k);
    return [f(px[i]), f(px[i + 1]), f(px[i + 2])];
  };
}

export interface Channel { array: ArrayLike<number>; count: number; stride: number; offset: number; norm: number }

function read(c: Channel, i: number, k: number) {
  const v = c.array[i * c.stride + c.offset + k];
  return c.norm ? Math.max(v / c.norm, -1) : v;
}

export type LightSource =
  | { k: Layer; kind: 'map'; map: number; scale: number }
  | { k: Layer; kind: string; rgb: Channel; scale: number };

export interface LightPart {
  floor: number; m: number[];
  pos: Channel; index: ArrayLike<number> | null;
  uv?: Channel;
  src: LightSource[];
}

export interface LightFloor { y: number; rooms: FieldRoom[]; boxes: FieldBox[]; lamps: FieldLamp[]; fills: FieldLamp[]; windows: FieldWindow[] }

export interface LightJob {
  grid: [number, number, number, number, number];
  floors: LightFloor[];
  bake: Pick<BakeSpec, 'normalize' | 'shared' | 'gain' | 'daylightGain' | 'lampsGain'>;
  maps: MapPixels[];
  parts: LightPart[];
}

export interface LightDone {
  grid: object; fields: object[];
  gains: [string, number][]; mapped: string[];
  baked: number[];
  facing?: Float32Array[];
}

const TARGET: Record<Layer, number> = { daylight: DAY_LEVEL * 1.3, lamps: LAMP_LEVEL, combined: LAMP_LEVEL * 1.25 };
const lum = (c: P3) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
const sc = (c: P3, k: number): P3 => [c[0] * k, c[1] * k, c[2] * k];

function gainOf(B: LightJob['bake'], gains: Map<string, number>, mapped: Set<string>) {
  const group = (k: Layer, kind: string, f: number) => `${k}${kind}${B.shared ? -1 : f}`;
  const source = (k: Layer, kind: string, f: number) => (kind !== 'joined' ? kind : mapped.has(group(k, 'map', f)) ? 'map' : 'attr');
  const gain = (k: Layer, kind: string, floor: number) => (gains.get(group(k, source(k, kind, floor), floor)) ?? 1) * B.gain * (k === 'daylight' ? B.daylightGain : k === 'lamps' ? B.lampsGain : 1);
  return { group, source, gain };
}

export const computeLight = (job: LightJob): LightDone => atOnce(lightSteps(job));

export function* lightSteps({ grid, floors, bake: B, maps, parts }: LightJob): Generator<void, LightDone> {
  const G = new Grid(...grid);
  const fields: FloorField[] = [];
  for (const f of floors) { fields.push(new FloorField(G, f.y, f.rooms, f.boxes)); yield; }
  if (!B.normalize) {
    for (let i = 0; i < floors.length; i++) { yield* fields[i].lightSteps(floors[i].lamps, floors[i].windows, floors[i].fills); yield; }
    const { gain } = gainOf(B, new Map(), new Set());
    const sums = yield* sumSteps(G, floors, fields, maps, parts, (k) => gain(k, 'map', 0)), baked: number[] = [];
    for (let i = 0; i < fields.length; i++) { yield; yield* fields[i].sumSteps(sums[i].day, 'day'); if (yield* fields[i].sumSteps(sums[i].lamp, 'lamp')) baked.push(i); }
    return { grid: G, fields, gains: [], mapped: [], baked };
  }
  const floorAt = (y: number) => { let i = 0; floors.forEach((f, k) => { if (y > f.y - 0.15) i = k; }); return i; };
  const look = maps.map(samplerOf);
  const raw: { i: number; f: number; x: number; y: number; z: number; w: number; k: Layer; kind: string; c: P3; n: P3 }[] = [];
  const q3 = new Float64Array(9);
  for (const p of parts) {
    const { pos, index: ix, uv: U, m } = p;
    const tris = (ix ? ix.length : pos.count) / 3, stride = Math.max(1, Math.floor(tris / 20000));
    for (let t = 0; t < tris; t += stride) {
      if (t % (stride * 64) === 0) yield;
      const a = ix ? ix[t * 3] : t * 3, b = ix ? ix[t * 3 + 1] : t * 3 + 1, c = ix ? ix[t * 3 + 2] : t * 3 + 2;
      for (let k = 0; k < 3; k++) {
        const v = k === 0 ? a : k === 1 ? b : c, x = read(pos, v, 0), y = read(pos, v, 1), z = read(pos, v, 2), w = 1 / (m[3] * x + m[7] * y + m[11] * z + m[15]);
        q3[k * 3] = (m[0] * x + m[4] * y + m[8] * z + m[12]) * w; q3[k * 3 + 1] = (m[1] * x + m[5] * y + m[9] * z + m[13]) * w; q3[k * 3 + 2] = (m[2] * x + m[6] * y + m[10] * z + m[14]) * w;
      }
      const ax = q3[0], ay = q3[1], az = q3[2], bx = q3[3], by = q3[4], bz = q3[5], cx = q3[6], cy = q3[7], cz = q3[8];
      const ux = cx - bx, uy = cy - by, uz = cz - bz, vx = ax - bx, vy = ay - by, vz = az - bz;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const area = Math.sqrt(nx * nx + ny * ny + nz * nz) / 2; if (area < 1e-6) continue;
      const q = 0.3 / (area * 2); nx *= q; ny *= q; nz *= q;
      const facing: P3 = [nx, ny, nz];
      const n = Math.min(400, Math.max(1, Math.round(area / 0.08))), w = (area * stride) / n, i = p.floor >= 0 ? p.floor : floorAt((ay + by + cy) / 3);
      for (let j = 0; j < n; j++) {
        let s = n === 1 ? 1 / 3 : (j * 0.7548777 + 0.5) % 1, u = n === 1 ? 1 / 3 : (j * 0.5698403 + 0.5) % 1;
        if (s + u > 1) { s = 1 - s; u = 1 - u; }
        const r = 1 - s - u, x = ax * r + bx * s + cx * u + nx, y = ay * r + by * s + cy * u + ny, z = az * r + bz * s + cz * u + nz;
        const cell = G.at(x, z); if (cell < 0 || fields[i].room[cell] < 0) continue;
        for (const src of p.src) {
          let col: P3;
          if ('map' in src) col = sc(look[src.map](read(U!, a, 0) * (1 - s - u) + read(U!, b, 0) * s + read(U!, c, 0) * u, read(U!, a, 1) * (1 - s - u) + read(U!, b, 1) * s + read(U!, c, 1) * u), src.scale);
          else col = [read(src.rgb, a, 0) * src.scale, read(src.rgb, a, 1) * src.scale, read(src.rgb, a, 2) * src.scale];
          raw.push({ i, f: p.floor, x, y, z, w, k: src.k, kind: src.kind, c: col, n: facing });
        }
      }
    }
  }
  const groups = new Map<string, [number, number][]>(), mapped = new Set<string>(), gains = new Map<string, number>();
  const { group, source, gain } = gainOf(B, gains, mapped);
  for (const r of raw) if (r.kind === 'map' && lum(r.c) > 0) mapped.add(group(r.k, 'map', r.f));
  for (const r of raw) r.kind = source(r.k, r.kind, r.f);
  if (B.normalize) for (const r of raw) {
    const L = lum(r.c); if (L <= 0) continue;
    const id = group(r.k, r.kind, r.f); let g = groups.get(id); if (!g) groups.set(id, (g = [])); g.push([L, r.w]);
  }
  for (const [id, g] of groups) {
    const k = LAYERS.find((l) => id.startsWith(l))!, q = k === 'daylight' ? 0.85 : 0.6, total = g.reduce((s, e) => s + e[1], 0);
    let acc = 0; g.sort((a, b) => a[0] - b[0]);
    const at = g.find((e) => (acc += e[1]) >= total * q)![0];
    gains.set(id, TARGET[k] / at);
    yield;
  }
  if (B.normalize) {
    const flat = new Map<string, { sum: number; w: number }>(), cell = (id: string, r: { x: number; z: number }) => `${id}|${Math.floor(r.x)},${Math.floor(r.z)}`;
    for (const r of raw) if (r.kind === 'map' && gains.has(group(r.k, 'attr', r.f))) {
      const key = cell(`${r.k}${B.shared ? -1 : r.f}`, r), e = flat.get(key) ?? { sum: 0, w: 0 };
      e.sum += lum(r.c) * r.w * (gains.get(group(r.k, 'map', r.f)) ?? 1); e.w += r.w; flat.set(key, e);
    }
    const match = new Map<string, { want: number; have: number }>();
    if (flat.size) for (const r of raw) if (r.kind === 'attr') {
      const e = flat.get(cell(`${r.k}${B.shared ? -1 : r.f}`, r)); if (!e) continue;
      const id = group(r.k, r.kind, r.f), m = match.get(id) ?? { want: 0, have: 0 };
      m.want += (e.sum / e.w) * r.w; m.have += lum(r.c) * r.w; match.set(id, m);
    }
    for (const [id, m] of match) if (m.have > 0 && m.want > 0) gains.set(id, m.want / m.have);
  }

  for (let i = 0; i < floors.length; i++) { yield* fields[i].lightSteps(floors[i].lamps, floors[i].windows, floors[i].fills); yield; }
  const samples: FieldSample[][] = floors.map(() => []);
  let seen = 0;
  for (const r of raw) {
    if (++seen % 2000 === 0) yield;
    const c = sc(r.c, gain(r.k, r.kind, r.f)), at = { x: r.x, y: r.y, z: r.z, w: r.w }, k = r.k === 'combined' ? fields[r.i].dayShare(r.x, r.z) : 0;
    if (r.k === 'daylight') noteFacing(fields[r.i], r.x, r.y, r.z, r.n, r.w, c);
    samples[r.i].push(r.k === 'daylight' ? { ...at, day: c } : r.k === 'lamps' ? { ...at, lamp: c } : { ...at, day: sc(c, k), lamp: sc(c, 1 - k), whole: true });
  }
  const baked: number[] = [];
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i], s = samples[i];
    if (!s.length) continue;
    const day = yield* field.measureSteps(s, 'day');
    yield;
    const lamp = yield* field.measureSteps(s, 'lamp');
    yield;
    if (lamp) baked.push(i);
    if (!B.normalize) continue;
    if (lamp) field.balance('lamp');
    yield;
    if (day) { if (lamp && s.some((q) => q.whole)) field.follow(); else field.balance('day'); }
    yield;
  }
  return { grid: G, fields, gains: [...gains], mapped: [...mapped], baked, facing: fields.map(takeFacing) };
}

export function reviveLight(B: LightJob['bake'], d: LightDone) {
  const G = Object.setPrototypeOf(d.grid, Grid.prototype) as Grid;
  const fields = d.fields.map((f) => Object.assign(Object.setPrototypeOf(f, FloorField.prototype), { G }) as FloorField);
  fields.forEach((f, i) => keepFacing(f, d.facing?.[i]));
  return { G, fields, baked: d.baked, gain: gainOf(B, new Map(d.gains), new Set(d.mapped)).gain };
}

export function buffersOf(d: LightDone): ArrayBuffer[] {
  const out = new Set<ArrayBuffer>();
  for (const f of d.fields) for (const v of Object.values(f)) if (ArrayBuffer.isView(v)) out.add(v.buffer as ArrayBuffer);
  for (const v of d.facing ?? []) out.add(v.buffer as ArrayBuffer);
  return [...out];
}
