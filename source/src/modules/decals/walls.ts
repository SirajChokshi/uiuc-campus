import type { BuildingShell, Cladding } from '../buildings/api.ts';
import { surveyWalls } from './slim/gather-survey.ts';

export const EMPTY = 0, MASONRY = 1, OTHER = 2, OPENING = 3, BLOCKED = 4;

export const REACH = 14, CELL = 0.2;

export interface Opening { s0: number; s1: number;   y0: number; y1: number; garage: boolean; continuous: boolean }

export class Wall {
  x: number; z: number; nx: number; nz: number;
  s0: number; y0: number; cols: number; rows: number;
  cells: Uint8Array;
  openings: Opening[] = [];
  ground: Float32Array;
  cladding: Cladding = 'none';

  constructor(x: number, z: number, nx: number, nz: number, s0: number, s1: number, y0: number, y1: number) {
    this.x = x; this.z = z; this.nx = nx; this.nz = nz; this.s0 = s0; this.y0 = y0;
    this.cols = Math.max(1, Math.ceil((s1 - s0) / CELL - 0.05)); this.rows = Math.max(1, Math.ceil((y1 - y0) / CELL - 0.05));
    this.cells = new Uint8Array(this.cols * this.rows); this.ground = new Float32Array(this.cols);
  }
  get s1() { return this.s0 + this.cols * CELL; }
  get len() { return this.cols * CELL; }
  at(s: number, y: number, o = 0): [number, number, number] { return [this.x + this.nz * s + this.nx * o, y, this.z - this.nx * s + this.nz * o]; }
  col(s: number) { return Math.floor((s - this.s0) / CELL); }
  row(y: number) { return Math.floor((y - this.y0) / CELL); }
  get(i: number, j: number) { return i < 0 || j < 0 || i >= this.cols || j >= this.rows ? EMPTY : this.cells[j * this.cols + i]; }
  foot(s: number) { return this.ground[Math.min(this.cols - 1, Math.max(0, this.col(s)))]; }

  mark(a: number, b: number, c: number, d: number, code: number) {
    const i0 = Math.max(0, this.col(a + 0.04)), i1 = Math.min(this.cols - 1, this.col(b - 0.04)), j0 = Math.max(0, this.row(c + 0.04)), j1 = Math.min(this.rows - 1, this.row(d - 0.04));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * this.cols + i; if (this.cells[k] !== BLOCKED) this.cells[k] = code; }
  }
  clear(a: number, b: number, c: number, d: number, masonry = false) {
    const i0 = this.col(a + 0.02), i1 = this.col(b - 0.02), j0 = this.row(c + 0.02), j1 = this.row(d - 0.02), top = masonry ? MASONRY : OTHER;
    if (i0 < 0 || j0 < 0 || i1 >= this.cols || j1 >= this.rows) return false;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const v = this.cells[j * this.cols + i]; if (v < MASONRY || v > top) return false; }
    return true;
  }
  drop(a: number, b: number, y: number, floor: number) {
    const i0 = this.col(a + 0.02), i1 = this.col(b - 0.02);
    let j = this.row(y - 0.02);
    for (; j >= 0 && this.y0 + j * CELL >= floor - CELL; j--) for (let i = i0; i <= i1; i++) { const v = this.get(i, j); if (v !== MASONRY && v !== OTHER) return Math.max(0, y - Math.max(floor, this.y0 + (j + 1) * CELL)); }
    return Math.max(0, y - Math.max(floor, this.y0 + (j + 1) * CELL));
  }
}

export const survey = (sh: BuildingShell, groundY: (x: number, z: number) => number, baseY: number): Generator<void, Wall[]> => surveyWalls(Wall, sh, groundY, baseY);
