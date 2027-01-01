
export const VERSION = 1;

export type Throw = [ax: number, ay: number, az: number, bx: number, by: number, bz: number, rise: number, w0: number, w1: number];

export interface Pattern { r: number; h: number; sway: number; froth: number; alpha: number; throws: Throw[] }

export interface Site {
  id: string;
  x: number; y: number; z: number; c: number; s: number; sx: number; sy: number; sz: number;
  pond?: number;
  of?: { id: string; x: number; y: number; z: number; c: number; s: number };
}

export interface Mesh {
  top: number; floor: number;
  color: [number, number, number, number];
  verts: string;
  idx: string;
  image: string;
}

export type Mark =
  | { loop: [x: number, z: number, hx: number, hz: number, round: number]; width: number }
  | { bar: [ax: number, az: number, bx: number, bz: number]; width: number; step?: [x: number, z: number, gap: number, n: number] };

export interface SheetData {
  y: number; look: number; depth: number; flow: [number, number];
  box: [number, number, number, number]; nx: number; nz: number;
  pos: string; idx: string; field: string;
  marks?: Mark[];
}

export interface Basin { id: string; x: number; y: number; z: number; c: number; s: number; sx: number; sy: number; sz: number }

export type Plume = [x: number, y: number, z: number, r: number];

export interface Patch { x0: number; z0: number; cell: number; cols: number; rows: number; base: number; cm: number[] }

export interface Fall { kind: 'weir' | 'step' | 'riffle'; line: number[]; n: number[]; run: number; d: number; sA: number; sB: number }

export interface BodyData {
  poly: number[][];
  reach?: { course: number[]; falls?: Fall[]; gone?: number[] };
  kind?: number;
  runs?: 1;
  level?: number;
  ground?: Patch; lift?: number;
  laid?: number[][];
}

export interface SprayData {
  v: number;
  patterns: Record<string, Pattern>;
  sites: Site[];
  meshes?: Record<string, Mesh>;
  sheets?: Record<string, SheetData[]>;
  basins?: Basin[];
  plumes: Plume[];
  water: BodyData[];
  cleared: number[][];
}
