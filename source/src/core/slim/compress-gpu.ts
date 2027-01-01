export { KernelEncoder as GpuEncoder } from './kernel-gpu.ts';


type Any = any;

export interface Shape { width: number; height: number; layers: number; levels: number; srgb: boolean }
export interface Use {
  mask: number;
  apart: number;
  covered: boolean;
}

export const FAITHFUL = 36;

const BATCH = 1 << 16, JOBS = 512;

export interface Encoded {
  texture: Any; db: number;
  each?: number[];
}
export interface Pace {
  hurried?(): boolean;
  most?(): number;
  timed?(): boolean;
  guard(f: () => void): void;
  pause(blocks: number): Promise<boolean>;
}
const side = (n: number, l: number) => Math.max(1, n >> l);
const cells = (n: number, l: number) => Math.ceil(side(n, l) / 4);

export function bytesOf({ width, height, layers, levels }: Shape, blocks: boolean) {
  let n = 0;
  for (let l = 0; l < levels; l++) n += blocks ? cells(width, l) * cells(height, l) * 16 : side(width, l) * side(height, l) * 4;
  return n * layers;
}

export function fidelity(err: ArrayLike<number>, texels: number, mask: number) {
  let worst = 0;
  for (let c = 0; c < 4; c++) if (mask & (1 << c)) worst = Math.max(worst, err[c]);
  const mse = worst / Math.max(1, texels);
  return mse > 0 ? 10 * Math.log10(65025 / mse) : 99;
}

interface Part { layer: number; level: number; row: number; rows: number; across: number; pitch: number; at: number }

export function* plan(s: Shape, most: () => number = () => BATCH, jobs = JOBS): Generator<Part[]> {
  let now: Part[] = [], at = 0, cap = Math.min(BATCH, most());
  for (let layer = 0; layer < s.layers; layer++) for (let level = 0; level < s.levels; level++) {
    const across = cells(s.width, level), down = cells(s.height, level), pitch = Math.ceil(across / 16) * 16;
    for (let row = 0; row < down;) {
      let rows = Math.min(down - row, Math.floor((cap - at) / pitch));
      if (!now.length) rows = Math.max(rows, 1);
      if (rows < 1 || now.length === jobs) { yield now; now = []; at = 0; cap = Math.min(BATCH, most()); continue; }
      now.push({ layer, level, row, rows, across, pitch, at });
      at += rows * pitch; row += rows;
    }
  }
  if (now.length) yield now;
}
