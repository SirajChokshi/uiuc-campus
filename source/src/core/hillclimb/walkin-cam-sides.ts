

type Any = any;

export interface SideView { state: Any; lights: Any; lamps: Any[]; clip: Any }
export interface ShadeView extends SideView { camera: Any; override: Any }
interface Root { parent: unknown; userData: Record<string, Any> }

export interface SideHost {
  housed(): boolean;
  view(): SideView | null;
  shadow(): ShadeView | null;
  hold(): () => void;
  noting(on: boolean): void;
  bind?(ro: Any, done: Promise<unknown>, near: boolean): void;
  people?(meshes: Any[]): void;
  coming?(): boolean | undefined;
  splitting?(): boolean;
  walls?(): unknown;
}

const owned = new Set<Root>();
let outer: Root | null = null;

export const sides = {
  host: null as SideHost | null,
  apart: false,
  view: null as ((renderer: Any) => SideView | null | undefined) | null,
  outdoors: false,
  get split() { const shown = !!sides.host?.splitting?.(); return sides.apart || shown; },
  owns(root: object) { return owned.has(root as Root); },
  side(_o: object, root: object): 'inside' | 'outside' | undefined {
    return owned.has(root as Root) ? 'inside' : root === outer ? 'outside' : undefined;
  },
  roots<T extends object = Root>(): T[] { return [...owned] as unknown as T[]; },
  outer<T extends object = Root>(): T | null { return outer as unknown as T | null; },
  among: null as ((x: number, y: number, z: number) => boolean) | null,
  claim(root: Root, on: boolean) {
    if (on) { owned.add(root); root.userData.walkinInside = true; } else if (owned.delete(root)) delete root.userData.walkinInside;
  },
  leave(root: Root | null) {
    if (outer) delete outer.userData.walkinOutside;
    outer = root;
    if (root) root.userData.walkinOutside = true;
  },
};
