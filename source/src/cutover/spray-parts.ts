
export type V3 = [number, number, number];
export interface Arc { at: V3; v: V3; T: number }
export interface Stand { x: number; y: number; z: number; c: number; s: number; sx: number; sy: number; sz?: number }
export interface Look { w0: number; w1: number; alpha: number; froth: number; clumps?: number; stray?: number; spill?: boolean }

export interface Builder {
  k: number; far: boolean;
  r(a: number, b: number): number;
  stream(q: Arc, L: Look): void;
  foam(at: V3, r: number, alpha: number): void;
  splash(at: V3, r: number, h: number, alpha: number): void;
  rings?(at: V3, r: number, alpha: number): void;
}
export interface Model { r: number; h: number; sway: number; flows?: [number, number]; build(P: Builder): void }

export interface Jets {
  FOUNTAINS: Record<string, Model>;
  arc(a: V3, b: V3, rise: number): Arc;
  piecesAt(id: string, o: Stand, k: number, far?: boolean): Float32Array | null;
  jetReach(x: number, z: number): number;
}

export interface Slot { x: number; y: number; z: number; w: number; set(x: number, y: number, z: number, w: number): unknown }
export interface Trail {
  TRAIL_LIFE: number;
  WakeTrail: new (slots: Slot[]) => { step(dt: number, at: { x: number; z: number } | null): number };
  unpackStretch(w: number): [number, number, number, number];
}

export interface Carried {
  jets: { jets: Jets; texels: { sprayTexels(n: number): Uint8Array } } | null;
  basins: object | null;
  trail: { trail: Trail } | null;
}
