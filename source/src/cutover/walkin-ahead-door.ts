
import { door } from './door.ts';

type Any = any;

export interface DoorHold {
  ready: Promise<boolean>; hurry(): void; release(): void;
  targets?(on: boolean): Promise<boolean> | void;
  readonly left?: number;
}
export interface DoorAsk { hurry?: boolean; targets?: boolean; grace?: number }
export interface DoorTargets { bytes: number; held: number; grace?: number }

export interface DoorOwed { pipeline: Any; gpu?: Any; chars: number; colors: (string | null)[]; depth?: string; samples?: number; rank: number }
export interface DoorBinds {
  known(p: Any): boolean; take(p: Any): void; mark(p: Any): void; pause?(on: boolean): void;
  owed(): DoorOwed[];
  fit?(p: Any): DoorOwed | null;
  readonly busy?: boolean;
  readonly compiling?: number;
}

export interface DoorView { state: Any; lights: Any; lamps: Any[]; clip: Any }
export interface DoorShadow extends DoorView { camera: Any; override: Any }

export interface DoorRoom {
  view: DoorView | null;
  target: Any;
  env?: Any;
  post?: Any;
  within?<T>(fn: () => T): T;
  noting?(on: boolean): void;
  shadow?: DoorShadow | null;
  binds?: DoorBinds;
}

export interface Door {
  readonly usable: boolean;
  readonly why?: 'starting' | 'disabled' | 'unavailable' | null;
  readonly state: 'off' | 'idle' | 'preparing' | 'ready' | 'drawing';
  prepare(o?: DoorAsk): DoorHold;
  room(): DoorRoom | null;
  onRoom(fn: (r: DoorRoom) => void): () => void;
  targets?(): DoorTargets;
  readonly view?: Shown | null;
  onView?(fn: (v: Shown | null) => void): () => void;
}

interface Shown { spec: { waits?(o: Any): boolean } }

interface Instep { readonly usable: boolean; targets(): DoorTargets; hold(o?: DoorAsk): DoorHold }

const found = ((): Record<string, Any> => { try { return import.meta.glob(['./instep.ts', './doorprep.ts', './doorview.ts'], { eager: true }); } catch { return {}; } })();
export const viewPasses = (): Promise<unknown> | null => { const v = found['./doorview.ts']?.doorview ?? G.__doorview; return v?.usable !== false && typeof v?.ready === 'function' ? Promise.resolve(v.ready()).catch(() => {}) : null; };
const G = globalThis as Any;

export const doorOf = (): Door | null => (door as unknown as Door) ?? null;
export const instepOf = (): Instep | null => { const i = found['./instep.ts']?.instep ?? G.__instep; return i?.usable ? i : null; };
export function bindsOf(room: DoorRoom): DoorBinds | null {
  const p = found['./doorprep.ts']?.doorprep ?? G.__doorprep;
  if (p && p.usable === false) return null;
  const b = room.binds ?? p?.binds;
  return b && typeof b.known === 'function' && typeof b.owed === 'function' && typeof b.take === 'function' && typeof b.mark === 'function' ? b : null;
}
