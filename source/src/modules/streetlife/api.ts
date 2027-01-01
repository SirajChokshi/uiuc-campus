export interface Dressing { readonly kind: string; readonly x: number; readonly y: number; readonly z: number; readonly yaw: number; readonly radius: number; readonly host?: string;   readonly model?: string }

export interface StreetlifeStats { placed: number; drawn: number; calls: number; triangles: number;   shadowTriangles: number; colliders: number;   models: number; byKind: Record<string, number> }

export interface StreetlifeService {
  near(x: number, z: number, r: number): Dressing[];
  laidOut?(x: number, z: number, r: number): Dressing[] | undefined;
  setVisible(on: boolean): void;
  stats(): StreetlifeStats;
}

declare module '../../core/types.ts' {
  interface Services { streetlife?: StreetlifeService; }
}
