import type { Any } from './api.ts';
import type { Gate } from './peek-door.ts';

export interface Shown {
  interior: string; hero: string; share: number; windows: number;
  level: number; large: boolean; look: { day?: number; night?: number };
  takes: boolean;
}
export interface Handoff {
  interior: string; hero: string; level: number; large: boolean;
  takes: boolean;
  open: boolean;
  dim: number;
  gates: Gate[];
}
export interface Way { spec: { id: string }; at: { x: number; z: number }; exit?: { at?: { level: number } } }
export interface Host {
  open(): Shown[]; usable(): boolean;
  handoff(interior: string, level: number | undefined, at?: { x: number; z: number }): Handoff | null;
  windowsFor(d: Way, level: number): { level: number; large: boolean; windows: { c: number[]; n: number[]; hw: number; hh: number; depth: number }[] } | undefined;
  fit(d: Way, level: number, gates: Gate[]): void;
}

const held = new Map<string, number>();
let host: Host | null = null;

export const peek = {
  get usable() { return !!host?.usable(); },
  open: (): Shown[] => host?.open() ?? [],
  yield(hero: string, on: boolean) {
    const n = (held.get(hero) ?? 0) + (on ? 1 : -1);
    if (n > 0) held.set(hero, n); else held.delete(hero);
  },
  handoff: (interior: string, level?: number, at?: { x: number; z: number }): Handoff | null => host?.handoff(interior, level, at) ?? null,
  windowsFor: (d: Way, level: number) => host?.windowsFor(d, level),
  fit: (d: Way, level: number, gates: Gate[]) => host?.fit(d, level, gates),
  wide: (d: Way) => (host?.handoff(d.spec.id, d.exit?.at?.level)?.takes ? 6 : 0),
  tune: { day: 0.4, night: 1, mirror: 0.35, graze: 0.8, pass: 0.9, debug: 0 },
};
(globalThis as Any).__peek = peek;

export const attach = (h: Host | null) => { host = h; };
export const yielded = (hero: string) => held.has(hero);
