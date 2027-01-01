import type { Shape } from '../shapes.ts';
import { Field, type Around } from './field.ts';
import { compose } from './look.ts';
import { Voxels } from './voxels.ts';

export interface Scene {
  lo: number[]; hi: number[]; size: number;
  ground: Float32Array;
  shapes: Shape[];
  placed: { shape: number; m: number[]; mat: number }[];
  around: Around; rgb: Float32Array;
  min: number[]; dims: number[]; cell: number;
}

export interface Sun { L: number[]; ratio: number; occluded: boolean }

export interface Solved { field: object; work: Float32Array; spare: Float32Array; half: Uint16Array }

function run<T>(it: Generator<void, T>): T {
  for (;;) { const r = it.next(); if (r.done) return r.value; }
}

function moved(pos: ArrayLike<number>, e: ArrayLike<number>) {
  const out = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    out[i] = e[0] * x + e[4] * y + e[8] * z + e[12]; out[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; out[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  }
  return out;
}

function* trace(s: Scene): Generator<void, Field> {
  const V = new Voxels(s.lo, s.hi, s.size);
  V.ground.set(s.ground);
  for (const p of s.placed) {
    const { pos, idx } = s.shapes[p.shape];
    yield* V.fill({ pos: moved(pos, p.m), idx, mat: p.mat });
    yield;
  }
  V.close(0);
  yield;
  const F = new Field(V, s.around, { rgb: s.rgb, ground: 0, wall: 1 }, s.min, s.dims, s.cell);
  yield* F.trace();
  return F;
}

export function revive(f: object): Field {
  Object.setPrototypeOf((f as { V: object }).V, Voxels.prototype);
  return Object.setPrototypeOf(f, Field.prototype) as Field;
}

export function fieldBuffers(f: object) {
  const out = new Set<ArrayBuffer>();
  const walk = (o: object) => { for (const v of Object.values(o)) { if (ArrayBuffer.isView(v)) out.add(v.buffer as ArrayBuffer); else if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Map)) walk(v); } };
  walk(f);
  return [...out];
}

const ONE = new Float32Array(1), BITS = new Uint32Array(ONE.buffer), BASE = new Uint32Array(512), SHIFT = new Uint32Array(512);
for (let i = 0; i < 256; i++) {
  const e = i - 127;
  const [b, s] = e < -27 ? [0, 24] : e < -14 ? [0x400 >> (-e - 14), -e - 1] : e <= 15 ? [(e + 15) << 10, 13] : [0x7c00, e < 128 ? 24 : 13];
  BASE[i] = b; BASE[i | 0x100] = b | 0x8000; SHIFT[i] = SHIFT[i | 0x100] = s;
}
export function halves(src: Float32Array) {
  const out = new Uint16Array(src.length);
  for (let i = 0; i < src.length; i++) {
    ONE[0] = Math.max(-65504, Math.min(65504, src[i]));
    const f = BITS[0], e = (f >> 23) & 0x1ff;
    out[i] = BASE[e] + ((f & 0x7fffff) >> SHIFT[e]);
  }
  return out;
}

export interface Job { scene: Scene; sun: Sun }

export function work({ scene, sun: { L, ratio, occluded } }: Job): Solved {
  const F = run(trace(scene)), got = F.blank(), w = new Float32Array(F.n * 24);
  run(F.gather(ratio > 0 ? L : null, got));
  run(compose(F, got, ratio, w, occluded));
  return { field: F, work: w, spare: w.slice(), half: halves(w) };
}
