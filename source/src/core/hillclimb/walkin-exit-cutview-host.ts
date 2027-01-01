

export interface Kept {
  keys: string[];
  x0: number; z0: number; cell: number; w: number; h: number;
  data: Float32Array;
  at: [number, number];
  most: number;
}

export interface PorchHost {
  prepare(): void;
  set(k: Kept | null): void;
  follow(ms: number): void;
  keys(id: string, spec: string): string[];
  mouth(door: unknown): { axes: { x: number; y: number; z: number; nx: number; nz: number }; s0: number; s1: number; front: number } | null;
  stats: Record<string, unknown>;
}

export const porchHost: { offer: PorchHost | null } = { offer: null };
