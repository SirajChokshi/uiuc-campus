

export interface OutsideDoor {
  x: number; z: number;
  nx: number; nz: number;
  width: number;
  y: number;
  source: 'shell' | 'storefront';
}
export interface OutsidePit { ring: [number, number][]; holes?: [number, number][][]; lo: number; hi: number }

export const outside = {
  apart: false,
  known: null as ((id: string) => boolean) | null,
  door: null as ((id: string, at: readonly [number, number]) => OutsideDoor | null | undefined) | null,
  surface: null as ((x: number, z: number, near: number) => number | undefined) | null,
  clear: null as ((pits: OutsidePit[], take: 'ground' | 'all') => (() => void) | null) | null,
};
