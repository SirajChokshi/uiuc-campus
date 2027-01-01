import { awakeTimeout } from '../../core/awake.ts';
import * as THREE from 'three/webgpu';
import { boundsOf } from '../../core/geo.ts';
import type { Ctx } from '../../core/types.ts';
import type { EstateSpec } from './estate.ts';
import type { LightMap } from './hifi-bake.ts';
import type { FieldLamp, FieldWindow } from './hifi-field.ts';
import { LAYERS, sharesMapExposure, type Bake, type BakeSpec, type HifiLight, type HifiSpec, type Layer } from './hifi-spec.ts';
import type { P3 } from './meta.ts';
import { lightOnPage, upLight, watchLight } from './seamless/near-homes-light.ts';
import { lightSteps, reviveLight, type Channel, type LightDone, type LightJob, type LightPart, type LightSource, type MapPixels } from './preload-light.ts';

interface Part { mesh: THREE.Mesh; mat: THREE.Material; floor: number; bake: Bake | null; vertex: BakeSpec['vertex'] }
type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

const PATIENCE = 10000;

const rgb = (c: string): P3 => { const k = new THREE.Color(c), L = 0.2126 * k.r + 0.7152 * k.g + 0.0722 * k.b || 1; return [k.r / L, k.g / L, k.b / L].map((v) => 1 + (Math.min(v, 2.5) - 1) * 0.6) as P3; };
const kindOf = (p: Part, B: BakeSpec) => (sharesMapExposure(p.mat.userData?.vertexSharesExposure, B.vertexJoined) ? 'joined' : 'attr');

const SCALE = new Map<unknown, number>([[Uint32Array, 4294967295], [Uint16Array, 65535], [Uint8Array, 255], [Int32Array, 2147483647], [Int16Array, 32767], [Int8Array, 127], [Float32Array, 0]]);

function channel(A: Attr, n: number): Channel {
  const I = A as THREE.InterleavedBufferAttribute, array = A.array as THREE.TypedArray, scale = SCALE.get(array.constructor);
  if (scale === undefined || (A as unknown as { isFloat16BufferAttribute?: boolean }).isFloat16BufferAttribute) {
    const out = new Float64Array(A.count * n);
    for (let i = 0; i < A.count; i++) for (let k = 0; k < n; k++) out[i * n + k] = A.getComponent(i, k);
    return { array: out, count: A.count, stride: n, offset: 0, norm: 0 };
  }
  const own = array.byteLength < array.buffer.byteLength / 2 ? array.slice() : array;
  return { array: own, count: A.count, stride: I.isInterleavedBufferAttribute ? I.data.stride : A.itemSize, offset: I.isInterleavedBufferAttribute ? I.offset : 0, norm: A.normalized ? scale : 0 };
}

function gather(B: BakeSpec, parts: Part[], maps: Map<string, LightMap>, out: LightPart[], pixels: MapPixels[]) {
  const index = new Map<LightMap, number>(), uvName = B.texCoord ? `uv${B.texCoord}` : 'uv';
  for (const p of parts) {
    const g = p.mesh.geometry, src: LightSource[] = [];
    if (p.bake) for (const k of LAYERS) {
      const m = maps.get(p.bake.maps[k] ?? '');
      if (!m?.pixels) continue;
      let at = index.get(m);
      if (at === undefined) { index.set(m, (at = pixels.length)); pixels.push(m.pixels); }
      src.push({ k, kind: 'map', map: at, scale: p.bake.scale });
    }
    const mapped = src.length > 0;
    if (!mapped && p.vertex && p.vertex !== 'ao') {
      const add = (k: Layer, V: Attr) => src.push({ k, kind: kindOf(p, B), rgb: channel(V, 3), scale: B.vertexScale });
      add(p.vertex, g.attributes.color);
      if (p.vertex === 'daylight' && g.attributes._lightmap) add('lamps', g.attributes._lightmap);
    }
    if (!src.length) continue;
    const ix = g.index?.array as THREE.TypedArray | undefined;
    out.push({ floor: p.floor, m: p.mesh.matrixWorld.elements.slice(), pos: channel(g.attributes.position, 3), index: ix ? (ix.byteLength < ix.buffer.byteLength / 2 ? ix.slice() : ix) : null, uv: mapped ? channel(g.attributes[uvName], 2) : undefined, src });
  }
}

const spawn = () => upLight(new Worker(new URL('./preload-light-worker.ts', import.meta.url), { type: 'module' }));
let spare: Worker | undefined;
export function warmLight() {
  if (spare || typeof Worker === 'undefined') return;
  try { spare = spawn(); spare.onerror = (e) => { e.preventDefault(); coolLight(); }; } catch { spare = undefined; }
}
export function coolLight() { spare?.terminate(); spare = undefined; }

function away(job: LightJob): Promise<LightDone | null> {
  if (typeof Worker === 'undefined') return Promise.resolve(null);
  return new Promise((ok) => {
    let w: Worker | undefined, timer: (() => void) | undefined, unwatch: (() => void) | undefined;
    const end = (d: LightDone | null, err?: unknown) => {
      timer?.(); unwatch?.(); w?.terminate();
      if (err) console.warn('[homes] light worker', err);
      ok(d);
    };
    try {
      w = spare ?? spawn(); spare = undefined;
      w.onmessage = (e: MessageEvent<{ up?: boolean; done?: LightDone; err?: string }>) => { if (!e.data.up) end(e.data.done ?? null, e.data.err); };
      w.onerror = (e) => { e.preventDefault(); end(null, e.message || 'failed'); };
      w.onmessageerror = () => end(null, 'unreadable');
      timer = awakeTimeout(() => end(null, 'timed out'), PATIENCE);
      unwatch = watchLight(w, () => end(null, 'not started'));
      w.postMessage(job);
    } catch (err) { end(null, err); }
  });
}

const known = new WeakMap<object, { key: string; done: LightDone }>();

export const lightKnown = (es: object) => known.has(es);

export async function lightFloors(ctx: Ctx, es: EstateSpec, spec: HifiSpec, parts: Part[], maps: Map<string, LightMap>, wins: FieldWindow[][]) {
  const key = `${ctx.config.quality}|${parts.length}|${[...maps.keys()].sort().join()}|${es.boxes.length}`, had = known.get(es);
  const B = spec.bake, bb = boundsOf(es.rooms.flatMap((r) => r.poly[0]));
  const conv = (l: HifiLight): FieldLamp => ({ x: l.p[0], z: l.p[2], rgb: rgb(l.color), range: l.range, power: l.power, switchable: l.switchable });
  const job: LightJob = {
    grid: [bb.minX, bb.minZ, bb.maxX, bb.maxZ, ctx.config.quality === 'low' ? 15000 : 40000],
    floors: es.floors.map((f, i) => {
      const lamps = spec.lights.filter((l) => l.level === f.level && !l.outdoor);
      return {
        y: f.y, rooms: es.rooms.filter((r) => r.level === f.level),
        boxes: es.boxes.filter((b) => b.c[1] + b.s[1] / 2 > f.y && b.c[1] - b.s[1] / 2 < f.y + 1.5),
        lamps: lamps.filter((l) => !l.daylight).map(conv), fills: lamps.filter((l) => l.daylight).map(conv), windows: wins[i],
      };
    }),
    bake: { normalize: B.normalize, shared: B.shared, gain: B.gain, daylightGain: B.daylightGain, lampsGain: B.lampsGain },
    maps: [], parts: [],
  };
  if (had?.key === key) return reviveLight(job.bake, had.done);
  gather(B, parts, maps, job.parts, job.maps);
  const done = (await away(job)) ?? (await lightOnPage(lightSteps(job)));
  known.set(es, { key, done });
  return reviveLight(job.bake, done);
}
