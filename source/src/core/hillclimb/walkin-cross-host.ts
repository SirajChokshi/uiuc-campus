

export interface Host {
  readonly ids: readonly string[];
  readonly keys: readonly string[];
  readonly inside: boolean;
  readonly hidden: boolean;
  readonly shell: unknown;
  draw(hidden: boolean, o?: { keepShadows?: boolean }): void;
  also(keys: readonly string[]): void;
  release(): void;
}

export interface Held extends Host {
  turn(inside: boolean): void;
  end(inside: boolean): void;
}

type XZ = [number, number];
export interface BakedSide { at: XZ; y: number; yaw: number; width?: number; ways?: XZ[]; id?: string; kind?: string; guessed?: boolean; rec?: XZ; rough?: boolean }
export interface BakedSurvey {
  street: XZ; outside: BakedSide; inside: BakedSide; source: 'model' | 'storefront' | 'shell' | 'record';
  facts: { along: number; through: number; rise: number; turn: number; width?: number; span?: number; kind?: string; authored?: boolean; sealed?: boolean; shifted?: boolean };
}
export interface BakedExit { street?: XZ; survey?: BakedSurvey; also?: BakedSurvey[]; row?: number[] }
export interface Baked {
  exit(spec: string, exit: string): BakedExit | undefined;
  keys(spec: string): readonly string[];
}

export interface Apart {
  swap: boolean;
  covers(x: number, z: number): boolean;
  known(id: string): boolean;
  ground(x: number, z: number): boolean;
  ready(): boolean;
  facts?(): Baked | null;
  hold(ids: string[], inside: boolean, spec?: string): Held | null;
}

let apart: Apart | null = null;
export const useApart = (a: Apart | null) => { apart = a; };
export const apartNow = () => apart;

export const bakedExit = (spec: string, exit: string) => apart?.facts?.()?.exit(spec, exit);
