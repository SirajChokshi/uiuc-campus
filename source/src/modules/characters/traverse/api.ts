export interface TraversePose {
  readonly loaded: string[];
  readonly showing: string | null;
  readonly seconds: number;
  cross(c: Crossing): void;
  madeFor(name: string, over: boolean): number;
  drop(): void;
}

interface V3 { x: number; y: number; z: number }
export interface Crossing {
  clip: string;
  over: boolean;
  dx: number; dz: number;
  edge: V3; depth: number;
  ground: number;
  path(u: number, out: V3): V3;
  now?(): number | null;
}
