import { LOWEST } from './levels.ts';

interface Ground { surfaceAt(x: number, z: number, y?: number): string; concreteRoadAt?(x: number, z: number, y?: number): boolean }

export function walkSurface(world: Ground | undefined, x: number, z: number) {
  const s = world?.surfaceAt(x, z, LOWEST) ?? '';
  return s === 'concrete' && world?.concreteRoadAt?.(x, z, LOWEST) ? 'road' : s;
}
