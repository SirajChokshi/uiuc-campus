

type Any = any;

export interface AheadView { state: Any; lights: Any; lamps: Any[]; clip: Any }

export type Haste = 'later' | 'soon' | 'now';

export interface AheadRun {
  readonly ready: boolean;
  readonly over: boolean;
  readonly finished: Promise<void>;
  readonly costly: boolean;
  readonly left: number | null;
  readonly sent: number;
  haste: Haste;
  due: number;
  paused: boolean;
  waits(mesh: object): boolean;
  more(meshes: readonly Any[], waited?: boolean): void;
  waive(): void;
  stop(): void;
  release(): void;
}

export interface AheadOrder {
  first: readonly Any[];
  own?: readonly Any[];
  later?: readonly Any[];
  kinds?: boolean;
  indoors?: boolean;
  shadows?: boolean;
}

export interface AheadPipe { colors: (string | null)[]; depth?: string; samples?: number; chars?: number;   of?: Any }

export interface AheadMemory {
  read(): { cpu: number; gpu: number; cpuSoft: number; cpuHard: number; gpuSoft: number; gpuHard: number };
  owed(): number;
  pressure(): number;
}

export interface AheadNet {
  busy(): boolean;
  requests(): number;
  own: number; all: number;
}

export interface Approach { at: 'away' | 'maybe' | 'come' | 'wait' | 'open' | 'inside';   due: number; far: number;   of?: object;   still?: boolean }

export interface AheadHost {
  readonly usable: boolean;
  view(): AheadView | null;
  readonly housed: boolean;
  approach(a: Approach): void;
  wake(owner: object): () => void;
  readonly awake: boolean;
  readonly left: number;
  readonly backlog?: number;
  readonly samples?: boolean;
  people?(meshes: readonly Any[]): void;
  sample?(meshes: readonly Any[]): void;
  run(root: Any, o: AheadOrder): AheadRun | null;
  prepare(root: Any, meshes?: readonly Any[], o?: { first?: boolean }): Promise<void>;
  bind(pipeline: Any, o: AheadPipe, haste?: Haste): Promise<void>;
  memory: AheadMemory;
  net: AheadNet;
  tick(dt: number): void;
  rest(): void;
  stats(): Record<string, unknown>;
}

export interface AheadShared {
  host: AheadHost | null;
  pending(): boolean;
  waits(mesh: object): boolean;
  ready(load: object): boolean;
  weights(load: object): Map<Any, number> | null;
  view?: (() => AheadView | null | undefined) | null;
  extra?: ((door: Any, load: Any) => readonly Any[]) | null;
  levels?: ((door: Any, load: Any) => readonly number[] | null | undefined) | null;
  keepAwake?: (() => boolean) | null;
}

export const ahead: AheadShared = { host: null, pending: () => false, waits: () => false, ready: () => true, weights: () => null };

export const aheadHost = (): AheadHost | null => (ahead.host?.usable ? ahead.host : null);
